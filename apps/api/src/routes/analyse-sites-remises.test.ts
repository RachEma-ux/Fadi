/**
 * Remises d'une étude de site à une Planche, à un dessin ou à un dossier du projet (DB-3) : qui peut remettre, ce que chacun lit, retrait
 * par l'auteur, sources retirées et immutabilité des reçus. La publication est écrite telle que le serveur la fige ;
 * l'écran est prouvé par la recette `studio05-remises.mjs`.
 */
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { composerRapportSite, contenuCanoniqueSite } from "@parcours/domain-model";
import { modeleVide } from "@parcours/sandbox-planche-model";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { inscrire } from "../test-helpers/inscription.js";
import { exportAccordeEnBase, partagerEnBase, retirerPartageEnBase } from "../test-helpers/partage.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { empreinteSha256 } from "./analyse-sites-publications.js";

const app = createApp();
const sourcesDeRecette = new Set<string>();
const NOM = "Nom de recette", QUESTION = "Question de recette ?";

beforeEach(async () => {
  await resetTestDatabase(pool, ["users", "sessions", "projects"]);
});

afterAll(async () => {
  try {
    await resetTestDatabase(pool, ["users", "sessions", "projects"]);
    await pool.query("DELETE FROM geodata_prix_sources WHERE cle = ANY($1::text[])", [[...sourcesDeRecette]]);
    await pool.query("DELETE FROM geodata_sources WHERE id = ANY($1::text[])", [[...sourcesDeRecette]]);
  } finally {
    await pool.end();
  }
});

type Client = ReturnType<typeof request.agent>;

async function compte(nom: string): Promise<{ client: Client; id: string }> {
  const client = request.agent(app);
  expect((await inscrire(client, nom + "@example.com", "correct-horse-battery")).status).toBe(201);
  return { client, id: String((await client.get("/auth/me")).body.id) };
}

async function projet(client: Client, code: string): Promise<string> {
  const r = await client.post("/projects").send({ code, name: "Projet de recette " + code });
  expect(r.status).toBe(201);
  return String(r.body.id);
}

async function couche(): Promise<{ id: string; revision: string }> {
  const source = "remises-" + randomUUID();
  sourcesDeRecette.add(source);
  await pool.query("INSERT INTO geodata_sources (id, cle, titre, producteur, theme, couverture) VALUES ($1, $1, 'Essai', 'Essai', 'climat', 'Essai')", [source]);
  const revision = "e".repeat(64);
  await pool.query(
    `INSERT INTO geodata_versions (id, source_id, libelle, empreinte, licence, attribution, droits, crs_source, etat, qualification)
     VALUES ($1, $2, 'Essai', $3, 'Essai', 'Essai', $4::jsonb, 'EPSG:4326', 'publiee', 'qualifiee')`,
    [source + "-v1", source, revision, JSON.stringify({ consultation: "autorise", stockage: "autorise", export: "autorise", partage: "refuse" })]);
  return { id: source + "-v1", revision };
}

/** Une version publiée est immuable : l'usage se retire par la fiche de prix de sa source, relue comme les droits. */
async function suspendre(versionId: string): Promise<void> {
  await pool.query(
    `INSERT INTO geodata_prix_sources (cle, titre, couche, produit, statut, editeur, fiche_geodata)
     VALUES ($1, 'Essai', 'officielle', 'agregat-publie', 'suspendue', 'Essai', $1)`, [versionId.replace(/-v1$/, "")]);
}

const configuration = {
  schema: "studio05-brouillon/1", cadre: { nom: NOM, territoire: "Recette", question: QUESTION, scenario: "A", phase: "Opportunité" },
  revision: 0, references: [], poids: [0, 0, 0, 0], contraintes: true, mode: "Environnemental", vue: "Perspective",
  couleurs: { Bâti: "#000000", Végétation: "#111111", Eau: "#222222", Voirie: "#333333" }, recit: [],
};

async function etudeDeSite(client: Client, projectId: string): Promise<string> {
  const r = await client.post("/studio05/api/studies").send({ creationId: randomUUID(), configuration, sources: [] });
  expect(r.status).toBe(201);
  expect((await client.put(`/studio05/api/studies/${r.body.id}/rattachement`).send({ projectId })).status).toBe(200);
  return String(r.body.id);
}

/** Publication figée de la révision 1, qui cite la source donnée. */
async function publication(etude: string, projectId: string, source: { id: string; revision: string }): Promise<string> {
  const compose = composerRapportSite({ etude, etudeRevision: 1, projet: projectId, configuration, sources: [source] }, { conclusion: null, limites: [] }, new Set());
  if (!compose.ok) throw new Error(compose.refus);
  const { rows } = await pool.query<{ id: string }>(
    "INSERT INTO studio05_publications (etude_id, revision, projet_id, requete_id, empreinte, rapport) VALUES ($1, 1, $2, $3, $4, $5::jsonb) RETURNING id",
    [etude, projectId, randomUUID(), empreinteSha256(contenuCanoniqueSite(compose.rapport)), JSON.stringify(compose.rapport)]);
  return String(rows[0]!.id);
}

async function planche(client: Client, id: string): Promise<string> {
  expect((await client.put(`/sandbox/planches/${id}`).send({ nom: "Planche de recette", modele: modeleVide(), versionBase: 0, operations: [] })).status).toBe(200);
  return id;
}

async function dessin(client: Client, projectId: string): Promise<{ etude: string; variante: string }> {
  const r = await client.post(`/projects/${projectId}/studio/studies`).send({ name: "Dessin de recette" });
  expect(r.status).toBe(201);
  const etude = String(r.body.study.id);
  const { rows } = await pool.query<{ id: string }>("SELECT id FROM studio_variants WHERE study_id = $1", [etude]);
  return { etude, variante: rows[0]!.id };
}

/** Dossier de conception sans feuille : seul son rattachement au projet compte ici. */
async function dossier(auteur: string, etude: string): Promise<string> {
  const id = "dos-" + randomUUID();
  await pool.query("INSERT INTO studio_dossiers (id, study_id, title, sheet_ids, created_by) VALUES ($1, $2, 'Dossier de recette', '[]'::jsonb, $3)", [id, etude, auteur]);
  return id;
}

const remettre = (client: Client, site: string, pub: string, producteur: string, destination: string, requestId = randomUUID()) =>
  client.post(`/studio05/api/studies/${site}/publications/${pub}/remises`).send({ requestId, producteur, destination });
const duProjet = (client: Client, projectId: string, etude: string) => client.get(`/projects/${projectId}/etudes-recues/${etude}`);

/** Auteur, projet, publication, Planche et dessin : le départ commun des cas. */
async function depart(nom: string, code: string) {
  const a = await compte(nom);
  const projectId = await projet(a.client, code);
  const source = await couche();
  const site = await etudeDeSite(a.client, projectId);
  return { a, projectId, source, site, pub: await publication(site, projectId, source), feuille: await planche(a.client, "p-" + code.slice(2)), dessin: await dessin(a.client, projectId) };
}

describe("Remises d'une étude de site pour consultation (DB-3)", () => {
  it("rend le même reçu au rejeu, refuse une destination hors de portée et ne laisse aucun reçu se modifier", async () => {
    const d = await depart("remises-auteur", "P.301");
    const b = await compte("remises-tiers");
    const autreProjet = await projet(d.a.client, "P.302");
    const horsPortee: [string, string][] = [
      ["00", await planche(b.client, "p-tiers")], ["01", (await dessin(d.a.client, autreProjet)).variante], ["01", d.feuille], ["00", d.dessin.variante],
    ];
    for (const [producteur, destination] of horsPortee) {
      const r = await remettre(d.a.client, d.site, d.pub, producteur, destination);
      expect([r.status, r.body.error]).toEqual([422, "destination_not_accessible"]);
    }
    // La base refuse aussi, sans passer par la route.
    await expect(pool.query("INSERT INTO studio05_remises (publication_id, producteur, proprietaire_id, planche_id, requete_id) VALUES ($1, '00', $2, 'p-tiers', $3)", [d.pub, b.id, randomUUID()])).rejects.toThrow();
    await expect(pool.query("INSERT INTO studio05_remises (publication_id, producteur, variante_id, requete_id) VALUES ($1, '01', $2, $3)", [d.pub, horsPortee[1]![1], randomUUID()])).rejects.toThrow();
    expect((await remettre(b.client, d.site, d.pub, "00", "p-tiers")).status).toBe(404);

    for (const [producteur, destination] of [["00", d.feuille], ["01", d.dessin.variante]] as const) {
      const requestId = randomUUID();
      const recu = await remettre(d.a.client, d.site, d.pub, producteur, destination, requestId);
      expect([recu.status, recu.body.revision, recu.body.destination.id]).toEqual([201, 1, destination]);
      for (const demande of [requestId, randomUUID()]) {
        const rejeu = await remettre(d.a.client, d.site, d.pub, producteur, destination, demande);
        expect([rejeu.status, rejeu.body]).toEqual([200, recu.body]);
      }
      await expect(pool.query("UPDATE studio05_remises SET envoyee_le = now() WHERE id = $1", [recu.body.id])).rejects.toThrow();
      await expect(pool.query("DELETE FROM studio05_remises WHERE id = $1", [recu.body.id])).rejects.toThrow();
    }
    const lu = await d.a.client.get(`/studio05/api/studies/${d.site}/publications/${d.pub}/remises`);
    expect([lu.status, lu.body.remises.length, lu.body.export, lu.body.motif]).toEqual([200, 2, true, null]);
    const { rows } = await pool.query("SELECT target_id FROM admin.audit_log WHERE action = 'studio05.study.sent' AND actor_id = $1", [d.a.id]);
    expect(rows).toEqual([{ target_id: d.projectId }, { target_id: d.projectId }]);

    // Le reçu disparaît avec son destinataire.
    expect((await d.a.client.delete(`/sandbox/planches/${d.feuille}?version=1`)).status).toBeLessThan(300);
    expect((await pool.query("SELECT producteur FROM studio05_remises WHERE publication_id = $1", [d.pub])).rows).toEqual([{ producteur: "01" }]);
  });

  it("ne donne le nom et la question qu'aux membres qui peuvent exporter, et le lien qu'à l'auteur", async () => {
    const d = await depart("remises-lectures", "P.303");
    const [editeur, lecteur, tiers] = [await compte("remises-editeur"), await compte("remises-lecteur"), await compte("remises-dehors")];
    await partagerEnBase(d.projectId, editeur.id, "editeur");
    await partagerEnBase(d.projectId, lecteur.id, "lecteur", { canExport: false });
    expect((await remettre(d.a.client, d.site, d.pub, "01", d.dessin.variante)).status).toBe(201);

    const lire = async (client: Client) => {
      const r = await duProjet(client, d.projectId, d.dessin.etude);
      expect([r.status, r.body.recues.length]).toEqual([200, 1]);
      return { texte: r.text, recue: r.body.recues[0] };
    };
    const auteur = await lire(d.a.client);
    expect([auteur.recue.nom, auteur.recue.question, auteur.recue.etude]).toEqual([NOM, QUESTION, d.site]);
    const membre = await lire(editeur.client);
    expect([membre.recue.nom, membre.recue.question, membre.recue.etude, membre.recue.auteur]).toEqual([NOM, QUESTION, null, false]);
    const sans = await lire(lecteur.client);
    expect([sans.recue.nommee, sans.recue.nom, sans.recue.question, sans.recue.etude]).toEqual([false, null, null, null]);
    for (const reserve of [NOM, QUESTION]) expect(sans.texte).not.toContain(reserve);
    expect((await duProjet(tiers.client, d.projectId, d.dessin.etude)).status).toBe(404);

    // Le droit d'export est relu à chaque lecture.
    await exportAccordeEnBase(d.projectId, lecteur.id, true);
    expect((await lire(lecteur.client)).recue.nom).toBe(NOM);
    await exportAccordeEnBase(d.projectId, lecteur.id, false);
    expect((await lire(lecteur.client)).texte).not.toContain(NOM);
  });

  it("retire la remise d'un dessin par son auteur seulement, et garde le reçu sans nom ni question pour les autres", async () => {
    const d = await depart("remises-retrait", "P.304");
    const editeur = await compte("remises-membre");
    await partagerEnBase(d.projectId, editeur.id, "editeur");
    const recu = await remettre(d.a.client, d.site, d.pub, "01", d.dessin.variante);
    const garde = await remettre(d.a.client, d.site, d.pub, "00", d.feuille);
    const retrait = (client: Client, id: string) => client.post(`/studio05/api/studies/${d.site}/remises/${id}/retrait`).send({});
    expect((await retrait(editeur.client, recu.body.id)).status).toBe(404);
    expect((await retrait(d.a.client, garde.body.id)).status).toBe(404);
    const fait = await retrait(d.a.client, recu.body.id);
    expect(fait.status).toBe(200);
    expect((await retrait(d.a.client, recu.body.id)).body).toEqual(fait.body);
    await expect(pool.query("UPDATE studio05_remises SET retiree_le = NULL WHERE id = $1", [recu.body.id])).rejects.toThrow();

    const autre = await duProjet(editeur.client, d.projectId, d.dessin.etude);
    expect(autre.body.recues[0]).toMatchObject({ revision: 1, recueLe: recu.body.envoyeeLe, retireeLe: fait.body.retireeLe, nom: null, question: null, etude: null });
    for (const reserve of [NOM, QUESTION]) expect(autre.text).not.toContain(reserve);
    expect((await duProjet(d.a.client, d.projectId, d.dessin.etude)).body.recues[0].nom).toBe(NOM);

    // Renvoyée, elle donne un second reçu ; le premier reste.
    expect((await remettre(d.a.client, d.site, d.pub, "01", d.dessin.variante)).status).toBe(201);
    expect((await duProjet(editeur.client, d.projectId, d.dessin.etude)).body.recues.map((r: { nom: string | null }) => r.nom)).toEqual([NOM, null]);
  });

  it("retire d'un geste toutes les remises de l'étude vers ce dessin, sans toucher les autres dessins", async () => {
    const d = await depart("remises-retrait-tout", "P.306");
    const lecteur = await compte("remises-lecteur");
    await partagerEnBase(d.projectId, lecteur.id, "lecteur", { canExport: true });
    const recente = await publication(d.site, d.projectId, d.source);
    const ancien = await remettre(d.a.client, d.site, d.pub, "01", d.dessin.variante);
    const dernier = await remettre(d.a.client, d.site, recente, "01", d.dessin.variante);
    const ailleurs = await dessin(d.a.client, d.projectId);
    expect((await remettre(d.a.client, d.site, recente, "01", ailleurs.variante)).status).toBe(201);
    expect((await duProjet(lecteur.client, d.projectId, d.dessin.etude)).body.recues.map((r: { nom: string | null }) => r.nom)).toEqual([NOM, NOM]);

    const vues = await d.a.client.get(`/studio05/api/studies/${d.site}/publications/${recente}/remises`);
    expect(vues.body.remises.map((x: { revisionsRemises: number }) => x.revisionsRemises)).toEqual([1, 1]); // Deux publications d'une seule révision.
    const fait = await d.a.client.post(`/studio05/api/studies/${d.site}/remises/${dernier.body.id}/retrait`).send({});
    expect(fait.status).toBe(200);
    const lu = await duProjet(lecteur.client, d.projectId, d.dessin.etude);
    expect(lu.body.recues.map((r: { retireeLe: string }) => r.retireeLe)).toEqual([fait.body.retireeLe, fait.body.retireeLe]);
    for (const reserve of [NOM, QUESTION]) expect(lu.text).not.toContain(reserve);
    expect((await duProjet(lecteur.client, d.projectId, ailleurs.etude)).body.recues[0].nom).toBe(NOM);
    const { rows } = await pool.query("SELECT metadata->>'remise' AS remise FROM admin.audit_log WHERE action = 'studio05.study.withdrawn' AND metadata->>'etude' = $1 ORDER BY 1", [d.site]);
    expect(rows.map((r) => r.remise)).toEqual([ancien.body.id, dernier.body.id].sort());
  });

  it("remet à un dossier de conception du projet, le lui dit à part du dessin, et le retire sans toucher au dessin", async () => {
    const d = await depart("remises-dossier", "P.307");
    const lecteur = await compte("remises-dossier-lecteur");
    await partagerEnBase(d.projectId, lecteur.id, "lecteur", { canExport: false });
    const [recoit, autre] = [await dossier(d.a.id, d.dessin.etude), await dossier(d.a.id, d.dessin.etude)];
    const ailleurs = await dossier(d.a.id, (await dessin(d.a.client, await projet(d.a.client, "P.308"))).etude);
    for (const [producteur, destination] of [["04", ailleurs], ["04", d.dessin.variante], ["01", recoit]] as const) {
      const r = await remettre(d.a.client, d.site, d.pub, producteur, destination);
      expect([r.status, r.body.error]).toEqual([422, "destination_not_accessible"]);
    }
    await expect(pool.query("INSERT INTO studio05_remises (publication_id, producteur, dossier_id, requete_id) VALUES ($1, '04', $2, $3)", [d.pub, ailleurs, randomUUID()])).rejects.toThrow();
    const avant = (await pool.query("SELECT to_jsonb(d) AS d FROM studio_dossiers d WHERE id = $1", [recoit])).rows;

    const recu = await remettre(d.a.client, d.site, d.pub, "04", recoit);
    expect([recu.status, recu.body.producteur, recu.body.destination]).toEqual([201, "04", { id: recoit, nom: "Dossier de recette", etude: d.dessin.etude, etudeNom: "Dessin de recette" }]);
    expect((await remettre(d.a.client, d.site, d.pub, "04", recoit)).body).toEqual(recu.body);
    expect((await remettre(d.a.client, d.site, d.pub, "04", autre)).status).toBe(201);
    expect((await remettre(d.a.client, d.site, d.pub, "01", d.dessin.variante)).status).toBe(201);
    const recues = (await duProjet(d.a.client, d.projectId, d.dessin.etude)).body.recues as { dossier: string | null; nom: string | null; retireeLe: string | null }[];
    expect(recues.map((r) => [r.dossier, r.nom])).toEqual([[null, NOM], [autre, NOM], [recoit, NOM]]);
    const sans = await duProjet(lecteur.client, d.projectId, d.dessin.etude);
    expect(sans.body.recues).toHaveLength(3);
    for (const reserve of [NOM, QUESTION]) expect(sans.text).not.toContain(reserve);

    // Le retrait ferme ce dossier seulement ; le dossier lui-même n'a jamais changé.
    expect((await d.a.client.post(`/studio05/api/studies/${d.site}/remises/${recu.body.id}/retrait`).send({})).status).toBe(200);
    const apres = (await duProjet(d.a.client, d.projectId, d.dessin.etude)).body.recues as typeof recues;
    expect(apres.map((r) => [r.dossier, r.retireeLe !== null])).toEqual([[null, false], [autre, false], [recoit, true]]);
    expect((await pool.query("SELECT to_jsonb(d) AS d FROM studio_dossiers d WHERE id = $1", [recoit])).rows).toEqual(avant);
    // Un dossier supprimé emporte ses reçus.
    await pool.query("DELETE FROM studio_dossiers WHERE id = $1", [autre]);
    expect((await duProjet(d.a.client, d.projectId, d.dessin.etude)).body.recues).toHaveLength(2);
  });

  it("suspend le lien quand une source se ferme, et ne nomme plus l'étude à qui n'a plus accès au projet", async () => {
    const d = await depart("remises-suspendue", "P.305");
    const auteur = await compte("remises-parti");
    await partagerEnBase(d.projectId, auteur.id, "editeur", { canExport: true });
    const site = await etudeDeSite(auteur.client, d.projectId);
    const pub = await publication(site, d.projectId, d.source);
    const feuille = await planche(auteur.client, "p-parti");
    expect((await remettre(auteur.client, site, pub, "00", feuille)).status).toBe(201);
    expect((await remettre(d.a.client, d.site, d.pub, "01", d.dessin.variante)).status).toBe(201);
    const recue = async () => {
      const r = await auteur.client.get(`/sandbox/planches/${feuille}/etudes-recues`);
      expect([r.status, r.body.recues.length]).toEqual([200, 1]);
      return { texte: r.text, ...r.body.recues[0] };
    };
    expect(await recue()).toMatchObject({ nom: NOM, question: QUESTION, etude: site, suspendue: false });

    await retirerPartageEnBase(d.projectId, auteur.id);
    const apres = await recue();
    expect(apres).toMatchObject({ nom: null, question: null, etude: null, suspendue: true, sansAcces: true, revision: 1 });
    for (const reserve of [NOM, QUESTION]) expect(apres.texte).not.toContain(reserve);

    await suspendre(d.source.id);
    expect((await duProjet(d.a.client, d.projectId, d.dessin.etude)).body.recues[0]).toMatchObject({ nom: NOM, etude: null, suspendue: true, sansAcces: false });
    const refus = await remettre(d.a.client, d.site, d.pub, "00", d.feuille);
    expect([refus.status, refus.body.error]).toEqual([422, "source_reference_unavailable"]);
  });

  it("ne lit les contours d'une remise que pour l'auteur, sur sa Planche à la version lue, lien vivant", async () => {
    const d = await depart("remises-contours", "P.309");
    const recu = await remettre(d.a.client, d.site, d.pub, "00", d.feuille);
    expect(recu.status).toBe(201);
    const contours = (client: Client, remise: string, version = 1, feuille = d.feuille) => client.get(`/sandbox/planches/${feuille}/etudes-recues/${remise}/contours?version=${version}`);
    const lu = await contours(d.a.client, recu.body.id);
    expect([lu.status, lu.body]).toEqual([200, { etudeId: d.site, nom: NOM, revision: 1, contours: { etat: "indisponible", motif: "sans_variante" } }]);
    expect((await contours(d.a.client, recu.body.id, 2)).body.error).toBe("version");
    const autre = await compte("remises-contours-autre");
    await planche(autre.client, d.feuille);
    for (const r of [await contours(autre.client, recu.body.id), await contours(d.a.client, "x"), await contours(d.a.client, recu.body.id, 1, "p-ailleurs")]) expect(r.status).toBe(404);
    // Une remise vers une Planche ne se retire pas ; c'est la source suspendue qui ferme l'étude.
    expect((await d.a.client.post(`/studio05/api/studies/${d.site}/remises/${recu.body.id}/retrait`).send({})).status).toBe(404);
    await suspendre(d.source.id);
    const ferme = await contours(d.a.client, recu.body.id);
    expect([ferme.status, ferme.body.error]).toEqual([409, "etude_fermee"]);
  });
});
