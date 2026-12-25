/**
 * Acquisition contrôlée (programme « Source universelle », SU-5) — intégration contre PostgreSQL (suite DB-3) : activation
 * par un rôle habilité sur fiche approuvée, plans (création, évaluation, autorisation, lancement, annulation, reprise),
 * travailleur (file, bail, reprise idempotente) avec un adaptateur double — **aucun appel réseau** —, provenance et
 * journal, visibilité des plans privés. Registre réel (`registre-universel-v2.json`, chargé par la chaîne d'import).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";
import { chargerRegistreSources } from "../lib/geodata/registre-sources.js";
import { resoudreFiche } from "../lib/geodata/acquisitions/fiches.js";
import { espacePersonnel } from "../lib/geodata/acces.js";
import { serviceConnecteurs } from "../lib/geodata/acquisitions/connecteur-service.js";
import { adaptateurFicheQualifiee, traiterUneExecution, type Adaptateur } from "../lib/geodata/acquisitions/execution.js";
import { activerSource, agirSurPlan, creerPlan } from "../lib/geodata/acquisitions/plans.js";

const app = createApp();
const API = "/geodata/api";
const FICHE = { type: "terrain", fiche: "lucerne-dtm2024-mnt-1150337" } as const;
let source: string;
/** Source dont le droit commercial n'est pas qualifié « autorise » par le registre (SU-2) : refus « droit:commercial ». */
let sourceSansCommercial: string;

beforeAll(async () => {
  await chargerRegistreSources(pool, fileURLToPath(new URL("../../../../docs/geodata/sources/", import.meta.url)));
  source = (await pool.query<{ id: string }>("SELECT id FROM geodata_registre_sources WHERE retire_le IS NULL ORDER BY ordre LIMIT 1")).rows[0]!.id;
  sourceSansCommercial = (await pool.query<{ id: string }>("SELECT id FROM geodata_registre_sources WHERE retire_le IS NULL AND droits->>'commercial' IS DISTINCT FROM 'autorise' ORDER BY ordre LIMIT 1")).rows[0]!.id;
});
// `users` en CASCADE vide aussi activations, plans, exécutions et provenance (clés vers `users`).
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

async function compte(email: string, role?: string) {
  const client = request.agent(app);
  const r = await inscrire(client, email, "correct-horse-battery");
  expect(r.status).toBe(201);
  if (role) await pool.query("INSERT INTO geodata_roles (user_id, role) VALUES ($1, $2)", [r.body.id, role]);
  return { client, id: r.body.id as string };
}

let appels = 0;
const double: Adaptateur = {
  type: "terrain",
  async executer() { appels++; return { stockage: "versions-publiees", empreinte: "c".repeat(64), octets: 1000, requetes: 1, ressource: "gdtv_double", details: {} }; },
};
async function travailleur() {
  const c = await pool.connect();
  try { return await traiterUneExecution(c, { adaptateurs: [double], resoudre: resoudreFiche }); } finally { c.release(); }
}

const plan = (x: Record<string, unknown> = {}) => ({ source, cible: FICHE, modalite: "permanent", aLaDemande: false, budget: { octets: 10_000_000, requetes: 3 }, ...x });
const activation = { cible: FICHE, couverturePreuve: "Couverture relevée sur l'emprise de la fiche", qualitePreuve: "Rapport qualité de recette", motif: "Recette SU-5" };

describe("SU-5 — acquisition contrôlée", () => {
  it("source documentaire : plan refusé avec tous ses motifs ; capacités contrôlées par le serveur", async () => {
    const g = await compte("gest@example.test", "gestionnaire-donnees");
    const quidam = await compte("quidam@example.test");
    expect((await quidam.client.post(`${API}/acquisitions`).send(plan())).status).toBe(403);
    const r = await g.client.post(`${API}/acquisitions`).send(plan({ source: sourceSansCommercial }));
    expect(r.status).toBe(201);
    expect(r.body.plan.etat).toBe("refuse");
    expect(r.body.plan.motifs).toEqual(expect.arrayContaining(["source", "version", "couverture", "qualite", "droit:commercial"]));
    // Source aux huit usages autorisés par sa licence (SU-2) : refusée quand même tant qu'elle n'est pas activée et vérifiée.
    const documentee = (await g.client.post(`${API}/acquisitions`).send(plan())).body.plan;
    expect(documentee).toMatchObject({ etat: "refuse" });
    expect(documentee.motifs).toEqual(expect.arrayContaining(["source", "version", "couverture", "qualite"]));
    expect(documentee.motifs).not.toContain("droit:commercial");
    expect(r.body.plan.libelles).toContain("Source non activée pour l'exploitation");
    expect((await g.client.post(`${API}/registre-sources/${source}/activation`).send(activation)).status).toBe(403);
    // Aucune adresse ni géométrie n'est reçue.
    expect((await g.client.post(`${API}/acquisitions`).send(plan({ url: "https://exemple.test/a.tif" }))).body).toMatchObject({ error: "invalid_input", champs: ["url"] });
  });

  it("activation sur fiche approuvée, chemin nominal, provenance et journal ; aucun appel réseau", async () => {
    const g = await compte("gest@example.test", "gestionnaire-donnees");
    const r = await compte("resp@example.test", "responsable-publication");
    expect((await r.client.post(`${API}/registre-sources/${source}/activation`).send({ ...activation, cible: { type: "terrain", fiche: "inconnue-xyz" } })).body).toMatchObject({ error: "activation_refusee", motifs: ["fiche"] });
    expect((await r.client.post(`${API}/registre-sources/${source}/activation`).send({ ...activation, droits: { commercial: "autorise" } })).body).toMatchObject({ champs: ["droits"] });
    const a = await r.client.post(`${API}/registre-sources/${source}/activation`).send(activation);
    expect(a.status).toBe(201);
    expect(a.body.activation.versionRef).toMatch(/^terrain:lucerne-dtm2024-mnt-1150337@[0-9a-f]{64}$/);
    expect((await r.client.post(`${API}/registre-sources/${source}/activation`).send(activation)).status).toBe(409);
    const [{ autorisation_exploitation }] = (await pool.query("SELECT autorisation_exploitation FROM geodata_registre_sources WHERE id = $1", [source])).rows;
    expect(autorisation_exploitation).toBe(false);

    const p = (await g.client.post(`${API}/acquisitions`).send(plan())).body.plan;
    expect(p).toMatchObject({ etat: "brouillon", motifs: [] });
    expect((await g.client.post(`${API}/acquisitions/${p.id}/autoriser`)).status).toBe(403);
    expect((await r.client.post(`${API}/acquisitions/${p.id}/lancer`)).status).toBe(403);
    expect((await g.client.post(`${API}/acquisitions/${p.id}/lancer`)).status).toBe(409);
    expect((await r.client.post(`${API}/acquisitions/${p.id}/autoriser`)).body.plan.etat).toBe("autorise");
    const l = await g.client.post(`${API}/acquisitions/${p.id}/lancer`);
    expect(l.body.plan.etat).toBe("en-cours");
    expect(l.body.execution).toMatch(/^gdexe_/);
    expect(appels).toBe(0); // l'API n'exécute rien
    expect(await travailleur()).toBe("terminee");
    expect(await travailleur()).toBe("aucune");
    const lu = (await g.client.get(`${API}/acquisitions/${p.id}`)).body;
    expect(lu.plan.etat).toBe("termine");
    expect(lu.executions).toMatchObject([{ tentative: 1, etat: "terminee", stockage: "versions-publiees", ressource: "gdtv_double" }]);
    const fin = lu.provenance.find((x: { action: string }) => x.action === "execution.terminee");
    expect(fin).toMatchObject({ fiche: FICHE.fiche, adresse: resoudreFiche(FICHE).adresse, empreinte: "c".repeat(64) });
    const journal = (await pool.query("SELECT action FROM geodata_journal WHERE action LIKE 'acquisition.%' ORDER BY id")).rows.map((x) => x.action);
    expect(journal).toEqual(expect.arrayContaining(["acquisition.source.activation", "acquisition.plan.creation", "acquisition.plan.autoriser", "acquisition.plan.lancer", "acquisition.execution"]));
    expect((await g.client.get(`${API}/acquisitions?source=${source}`)).body).toMatchObject({ capacites: { preparer: true, autoriser: false } });
  });

  it("B7-3 : l'administration lit activation, licence et budgets communs ; activation et révocation journalisées avec leur motif", async () => {
    const resp = await compte("resp-b7@example.test", "responsable-publication");
    const gest = await compte("gest-b7@example.test", "gestionnaire-donnees");
    const lire = async () => ((await resp.client.get(`${API}/admin/sources`)).body.sources as { id: string }[]).find((s) => s.id === source);
    expect((await gest.client.get(`${API}/admin/sources`)).status).toBe(403);
    expect(await lire()).toMatchObject({ activation: null, revocation: null, plans: [], plansPrives: 0, plansEnService: 0 });
    expect((await resp.client.post(`${API}/registre-sources/${source}/activation`).send(activation)).status).toBe(201);
    expect((await gest.client.post(`${API}/acquisitions`).send(plan())).status).toBe(201);
    const active = await lire();
    expect(active).toMatchObject({ activation: { motif: "Recette SU-5" }, plans: [{ octets: 10_000_000, requetes: 3 }] });
    expect(JSON.stringify(active)).not.toMatch(/lucerne-dtm2024|@example/);
    expect((await resp.client.delete(`${API}/registre-sources/${source}/activation`).send({ motif: "Fin de la recette" })).status).toBe(200);
    expect(await lire()).toMatchObject({ activation: null, revocation: { motif: "Fin de la recette" } });
    const traces = await pool.query("SELECT details->>'motif' AS motif FROM geodata_journal WHERE action LIKE 'acquisition.source.%' AND ressource = $1 ORDER BY id", [source]);
    expect(traces.rows).toEqual([{ motif: "Recette SU-5" }, { motif: "Fin de la recette" }]);
  });

  it("limite un plan piloté par fournisseur à son espace même avec un stockage commun", async () => {
    const g = await compte("gest@example.test", "gestionnaire-donnees");
    const r = await compte("resp@example.test", "responsable-publication");
    const historique = (await g.client.post(`${API}/acquisitions`).send(plan())).body.plan;
    const pilote = (await g.client.post(`${API}/acquisitions`).send(plan())).body.plan;
    // La fixture ne modifie que le rattachement du deuxième plan. Les deux stockages restent communs.
    const { id: espace } = await espacePersonnel(g.id);
    await pool.query("UPDATE geodata_acquisitions_plans SET espace_fournisseur_id = $2 WHERE id = $1", [pilote.id, espace]);
    const chemin = `${API}/acquisitions?source=${encodeURIComponent(source)}`;
    expect((await g.client.get(chemin)).body.plans.map((p: { id: string }) => p.id)).toContain(pilote.id);
    const autres = (await r.client.get(chemin)).body.plans.map((p: { id: string }) => p.id);
    expect(autres).toContain(historique.id);
    expect(autres).not.toContain(pilote.id);
    expect((await r.client.get(`${API}/acquisitions/${historique.id}`)).status).toBe(200);
    expect((await r.client.get(`${API}/acquisitions/${pilote.id}`)).status).toBe(404);
    expect((await r.client.post(`${API}/acquisitions/${pilote.id}/annuler`)).status).toBe(404);
    expect((await g.client.post(`${API}/acquisitions/${pilote.id}/annuler`)).body.plan.etat).toBe("annule");
  });

  it("révocation : le lancement est refusé à la réévaluation ; annulation ; plan privé refusé et invisible des autres espaces", async () => {
    const g = await compte("gest@example.test", "gestionnaire-donnees");
    const r = await compte("resp@example.test", "responsable-publication");
    await r.client.post(`${API}/registre-sources/${source}/activation`).send(activation);
    const p = (await g.client.post(`${API}/acquisitions`).send(plan())).body.plan;
    await r.client.post(`${API}/acquisitions/${p.id}/autoriser`);
    expect((await r.client.delete(`${API}/registre-sources/${source}/activation`).send({ motif: "Fin de recette" })).status).toBe(200);
    const l = await g.client.post(`${API}/acquisitions/${p.id}/lancer`);
    expect(l.body.plan).toMatchObject({ etat: "refuse" });
    expect(l.body.plan.motifs).toContain("source");
    expect(l.body.execution).toBeNull();

    const priv = (await g.client.post(`${API}/acquisitions`).send(plan({ portee: "privee", aLaDemande: true }))).body.plan;
    expect(priv.motifs).toEqual(expect.arrayContaining(["confidentialite", "portee"]));
    expect((await r.client.get(`${API}/acquisitions/${priv.id}`)).status).toBe(404);
    expect((await r.client.post(`${API}/acquisitions/${priv.id}/annuler`)).status).toBe(404);
    expect((await g.client.post(`${API}/acquisitions/${priv.id}/annuler`).send({ motif: "Abandon" })).body.plan.etat).toBe("annule");
    expect((await g.client.post(`${API}/acquisitions/${priv.id}/evaluer`)).status).toBe(409);
  });

  it("fiche de connecteur (G04) : original archivé tel quel, dérivé normalisé à part, version en préparation ; une reprise ne relit rien", async () => {
    const g = await compte("gest@example.test", "gestionnaire-donnees");
    const dossier = mkdtempSync(join(tmpdir(), "fiche-g04-"));
    try {
      const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
      // Donnée synthétique : axes latitude, longitude et distances en kilomètres, déclarés par la fiche.
      const original = Buffer.from(JSON.stringify({ type: "FeatureCollection", features: [["a", [10, 20], 1.5], ["b", [11, 21], null]].map(([id, coordinates, distance]) => ({ type: "Feature", properties: { id, distance }, geometry: { type: "Point", coordinates } })) }));
      const cle = "essai-synthetique-g04";
      const droits = Object.fromEntries(["consultation", "stockage", "calcul", "tuiles", "commercial", "partage", "telechargement", "export"].map((d) => [d, "autorise"]));
      writeFileSync(join(dossier, `${cle}.json`), JSON.stringify({
        cle, titre: "Points d'essai", producteur: "Producteur fictif", theme: "essai", couverture: "Fictive", description: "Donnée synthétique",
        version: { libelle: "Essai", url: null, periode: null, licence: "Licence fictive", attribution: "Producteur fictif", precision: null, synthetique: true, droits,
          normalisation: { crs: "EPSG:4326", axes: "yx", unites: { distance: "km" } },
          connecteur: { protocole: "fichier", dureeMs: 60_000, ressources: [{ url: "https://exemple.test/points", empreinte: sha(original), taille: original.length }] } },
        couche: { titre: "Points d'essai", description: "Donnée synthétique", niveau: null, champCode: "id", champNom: null, proprietesExposees: ["id", "distance"], styleDefaut: { type: "uni", couleur: "#336699" } },
      }));
      let lectures = 0;
      const service = serviceConnecteurs({ dossier, transport: async () => { lectures++; return { statut: 200, contenu: original }; } });
      const cible = { type: "fiche-qualifiee", fiche: cle } as const;
      const { id: espace } = await espacePersonnel(g.id);
      const passer = async () => {
        const c = await pool.connect();
        try {
          const { plan: p } = await creerPlan(c, { sourceId: source, cible, modalite: "permanent", aLaDemande: false, portee: "commune", usage: "consultation", budget: { octets: 1_000_000, requetes: 3 }, dureeCacheSecondes: null, versionVisee: null }, g.id, espace, service.resoudre);
          expect(p).toMatchObject({ etat: "brouillon", motifs: [] });
          await agirSurPlan(c, p.id, "autoriser", g.id, espace, service.resoudre);
          await agirSurPlan(c, p.id, "lancer", g.id, espace, service.resoudre);
          const issue = await traiterUneExecution(c, { adaptateurs: [adaptateurFicheQualifiee({ lancer: async () => { throw new Error("chaîne d'import non attendue"); }, service })], resoudre: service.resoudre });
          const [e] = (await c.query("SELECT etat, erreur, ressource, resultat FROM geodata_acquisitions_executions WHERE plan_id = $1", [p.id])).rows;
          expect(e, String(e.erreur)).toMatchObject({ etat: "terminee" });
          expect(issue).toBe("terminee");
          return e as { ressource: string; resultat: { chemins: string[] } };
        } finally { c.release(); }
      };
      const a = await activerSource(pool, source, { cible, couverturePreuve: "Couverture synthétique", qualitePreuve: "Contrôles synthétiques", motif: "Recette G04" }, g.id, service.resoudre);
      expect(a.ok).toBe(true);
      const e = await passer();
      expect(e.resultat.chemins).toEqual([`acquisitions/${sha(original)}`]);
      const fichiers = (await pool.query("SELECT chemin, contenu FROM geodata_fichiers WHERE chemin = $1 OR source_cle = $2 ORDER BY chemin", [e.resultat.chemins[0], cle])).rows as { chemin: string; contenu: Buffer }[];
      expect(fichiers.find((f) => f.chemin === e.resultat.chemins[0])!.contenu.equals(original)).toBe(true);
      const derive = JSON.parse(fichiers.find((f) => f.chemin.endsWith("/couche.geojson"))!.contenu.toString());
      expect(derive.features.map((f: { geometry: { coordinates: number[] }; properties: unknown }) => [f.geometry.coordinates, f.properties])).toEqual([[[20, 10], { id: "a", distance: 1500 }], [[21, 11], { id: "b", distance: null }]]);
      const [v] = (await pool.query("SELECT etat, crs_source, controles FROM geodata_versions WHERE id = $1", [e.ressource])).rows;
      expect(v).toMatchObject({ etat: "preparation", crs_source: "EPSG:4326" });
      const objets = (await pool.query("SELECT code, ST_X(geom) AS x, ST_Y(geom) AS y FROM geodata_objets o JOIN geodata_couches c ON c.id = o.couche_id WHERE c.version_id = $1 ORDER BY code", [e.ressource])).rows;
      expect(objets).toEqual([{ code: "a", x: 20, y: 10 }, { code: "b", x: 21, y: 11 }]);
      // Second plan sur la même fiche : même original, même version, aucune donnée en double.
      expect((await passer()).ressource).toBe(e.ressource);
      expect(lectures).toBe(2);
    } finally {
      rmSync(dossier, { recursive: true, force: true });
      // Rien ne reste dans la base partagée par les autres fichiers d'essai.
      const deLaFiche = "(SELECT v.id FROM geodata_versions v JOIN geodata_sources s ON s.id = v.source_id WHERE s.cle = 'essai-synthetique-g04')";
      await pool.query(`DELETE FROM geodata_couches WHERE version_id IN ${deLaFiche}`);
      await pool.query(`DELETE FROM geodata_versions WHERE id IN ${deLaFiche}`);
      await pool.query("DELETE FROM geodata_sources WHERE cle = 'essai-synthetique-g04'");
    }
  });
});
