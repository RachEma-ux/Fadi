/**
 * QA-29 : envoi des mesures d'une étude de site vers une étude économique (DB-3). La publication est écrite telle que le
 * serveur la fige (rapport et empreinte) ; la mesure PostGIS elle-même est prouvée par la recette `studio05-vers-06.mjs`.
 */
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  cleReferenceRecit, composerRapportSite, contenuCanoniqueSite, FORMAT_ETUDE_ECONOMIQUE, quantiteRecue, resultatDepuisRatio,
  type EtudeEconomique, type ResultatPublie,
} from "@parcours/domain-model";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { inscrire } from "../test-helpers/inscription.js";
import { exportAccordeEnBase, partagerEnBase } from "../test-helpers/partage.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { empreinteSha256 } from "./analyse-sites-publications.js";

const app = createApp();
const sourcesDeRecette = new Set<string>();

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

const DROITS = { consultation: "autorise", stockage: "autorise", export: "autorise", partage: "refuse" };

async function couche(droits: Record<string, string> = DROITS): Promise<{ id: string; revision: string }> {
  const source = "qa29-" + randomUUID();
  sourcesDeRecette.add(source);
  await pool.query(
    `INSERT INTO geodata_sources (id, cle, titre, producteur, theme, couverture) VALUES ($1, $1, 'Essai', 'Essai', 'climat', 'Essai')`, [source]);
  const revision = "e".repeat(64);
  await pool.query(
    `INSERT INTO geodata_versions (id, source_id, libelle, empreinte, licence, attribution, droits, crs_source, etat, qualification)
     VALUES ($1, $2, 'Essai', $3, 'Essai', 'Essai', $4::jsonb, 'EPSG:4326', 'publiee', 'qualifiee')`,
    [source + "-v1", source, revision, JSON.stringify(droits)]);
  return { id: source + "-v1", revision };
}

/** Une version publiée est immuable : l'usage se retire par la fiche de prix de sa source, complète pour qu'il revienne. */
async function suspendre(versionId: string, suspendue: boolean): Promise<void> {
  await pool.query(
    `INSERT INTO geodata_prix_sources (cle, titre, couche, produit, statut, editeur, fiche_geodata, licence, empreinte_registre, revue_le, revue_avant)
     VALUES ($1, 'Essai', 'officielle', 'agregat-publie', $2, 'Essai', $1, 'Essai', repeat('d', 64),
       (statement_timestamp() AT TIME ZONE 'Europe/Zurich')::date - 1, (statement_timestamp() AT TIME ZONE 'Europe/Zurich')::date + 30)
     ON CONFLICT (cle) DO UPDATE SET statut = EXCLUDED.statut`, [versionId.replace(/-v1$/, ""), suspendue ? "suspendue" : "active"]);
}

const configuration = (recit: unknown[]) => ({
  schema: "studio05-brouillon/1", cadre: { nom: "Recette", territoire: "Recette", question: "Recette ?", scenario: "A", phase: "Opportunité" },
  revision: 0, references: [], poids: [0, 0, 0, 0], contraintes: true, mode: "Environnemental", vue: "Perspective",
  couleurs: { Bâti: "#000000", Végétation: "#111111", Eau: "#222222", Voirie: "#333333" }, recit,
});

async function etudeDeSite(client: Client, projectId: string): Promise<string> {
  const r = await client.post("/studio05/api/studies").send({ creationId: randomUUID(), configuration: configuration([]), sources: [] });
  expect(r.status).toBe(201);
  expect((await client.put(`/studio05/api/studies/${r.body.id}/rattachement`).send({ projectId })).status).toBe(200);
  return String(r.body.id);
}

/** Publication figée portant une mesure de 40 m² sur 100 ; sans couche, elle n'en porte aucune. */
async function publication(etude: string, projectId: string, source: { id: string; revision: string } | null): Promise<string> {
  const id = randomUUID();
  const resultat = source ? resultatDepuisRatio({
    resultatId: id, etude: { id: etude, revision: "1" }, executionId: randomUUID(), empreinteEntrees: "f".repeat(64), limites: ["Limite de recette."],
    entrees: { zone: { id: "zone-recette", revision: 1 }, couche: { id: "couche-recette", version: source.id, empreinte: source.revision } },
    mesure: { etat: "mesure", numerateurM2: 40, denominateurM2: 100, nonClasseM2: 60, pourcentage: 40 },
  }) : null;
  const carte = { id: "carte-1", format: "studio05-recit/2" as const, titre: "", legende: "", vue: "Perspective" as const, mode: "Environnemental" as const,
    reference: { genre: "resultat" as const, resultat: { id, revision: "1" }, representation: { id: randomUUID(), revision: "1" } } };
  const compose = composerRapportSite(
    { etude, etudeRevision: 1, projet: projectId, configuration: configuration(resultat ? [carte] : []), sources: source ? [source] : [] },
    { conclusion: null, limites: [] }, new Set([cleReferenceRecit(carte.reference)]),
    new Map(resultat ? [[id, { resultat, mesureLe: "2026-12-22T10:00:00.000Z", periode: null }]] : []));
  if (!compose.ok) throw new Error(compose.refus);
  const { rapport } = compose;
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO studio05_publications (etude_id, revision, projet_id, requete_id, empreinte, rapport) VALUES ($1, 1, $2, $3, $4, $5::jsonb) RETURNING id`,
    [etude, projectId, randomUUID(), empreinteSha256(contenuCanoniqueSite(rapport)), JSON.stringify(rapport)]);
  return String(rows[0]!.id);
}

const hyp = (valeur: number, unite: string) => ({ etat: "hypothese", valeur, unite, justification: "Valeur de test", auteur: "valeur-recue" });
const document = (projectId: string | null, question = "Recette"): EtudeEconomique => ({
  format: FORMAT_ETUDE_ECONOMIQUE, question, responsable: "valeur-recue", perimetre: "Recette", usage: null,
  rattachement: projectId ? { type: "projet", projectId } : { type: "autonome" },
  conventions: { devise: "XTS", dateReference: "2026-12-22", taxes: "hors-taxes", montants: "courants", definitionSurface: null, pas: null, horizon: null },
  sources: [], scenarios: [{ id: "A", nom: "A", revision: 1, programme: null, hypotheses: [], postes: [
    { id: "p1", libelle: "Poste", categorie: "investissement", couverture: { relation: "autonome" },
      valorisation: { mode: "unitaire", quantite: { etat: "manquante", motif: "À mesurer" }, prixUnitaire: hyp(3, "XTS/m2") } }] }],
}) as EtudeEconomique;

async function economique(client: Client, projectId: string | null): Promise<string> {
  const r = await client.post("/studio06/api/etudes").send({ creationId: randomUUID(), etude: document(projectId) });
  expect(r.status).toBe(201);
  return String(r.body.id);
}

function avecMesure(projectId: string, r: ResultatPublie, valeur?: number, question?: string): EtudeEconomique {
  const lue = quantiteRecue(r, r.mesures[0]!.cle, "numerateur")!;
  const d = document(projectId, question);
  const [p] = d.scenarios[0]!.postes;
  if (p!.valorisation.mode === "unitaire") p!.valorisation.quantite = { ...lue.quantite, ...(valeur === undefined ? {} : { valeur }) };
  p!.mesure = lue.lien;
  return d;
}

const envoyer = (client: Client, site: string, pub: string, etude: string, requestId = randomUUID()) =>
  client.post(`/studio05/api/studies/${site}/publications/${pub}/envois`).send({ requestId, etude });

describe("QA-29 · mesures de Studio 05 vers Studio 06 (DB-3)", () => {
  it("rend le même reçu au rejeu, refuse une autre destination et ne laisse aucun reçu se modifier", async () => {
    const a = await compte("qa29-auteur");
    const b = await compte("qa29-tiers");
    const pa = await projet(a.client, "P.291");
    const pb = await projet(a.client, "P.292");
    const site = await etudeDeSite(a.client, pa);
    const pub = await publication(site, pa, await couche());
    const etude = await economique(a.client, pa);
    const cibles = [await economique(a.client, pb), await economique(a.client, null), await economique(b.client, null)];
    for (const cible of cibles) {
      const r = await envoyer(a.client, site, pub, cible);
      expect([r.status, r.body.error]).toEqual([422, "destination_not_accessible"]);
      await expect(pool.query(
        "INSERT INTO studio05_envois (publication_id, etude06_id, projet_id, requete_id, empreinte, mesures) VALUES ($1, $2, $3, $4, $5, 1)",
        [pub, cible, pa, randomUUID(), "a".repeat(64)])).rejects.toThrow();
    }
    expect((await envoyer(b.client, site, pub, cibles[2]!)).status).toBe(404);

    const requestId = randomUUID();
    const recu = await envoyer(a.client, site, pub, etude, requestId);
    expect([recu.status, recu.body.mesures]).toEqual([201, 1]);
    for (const demande of [requestId, randomUUID()]) {
      const rejeu = await envoyer(a.client, site, pub, etude, demande);
      expect([rejeu.status, rejeu.body]).toEqual([200, recu.body]);
    }
    // Seule l'étude qui a reçu porte une révision ; l'étude d'un autre projet n'y figure pas.
    const lu = await a.client.get(`/studio05/api/studies/${site}/publications/${pub}/envois`);
    expect([lu.status, lu.body.revisions]).toEqual([200, [{ etude, revision: 1 }]]);
    // La même demande ne sert pas une seconde étude.
    expect((await envoyer(a.client, site, pub, await economique(a.client, pa), requestId)).status).toBe(409);
    await expect(pool.query("UPDATE studio05_envois SET mesures = 2 WHERE id = $1", [recu.body.id])).rejects.toThrow();
    await expect(pool.query("DELETE FROM studio05_envois WHERE id = $1", [recu.body.id])).rejects.toThrow();
    const trace = await pool.query("SELECT target_id, metadata FROM admin.audit_log WHERE action = 'studio05.measures.sent' AND actor_id = $1", [a.id]);
    expect(trace.rows).toEqual([{ target_id: pa, metadata: { etude: site, publication: pub, destination: etude, envoi: recu.body.id } }]);
  });

  it("n'accepte dans un poste que la valeur publiée, et garde la reprise quand la source est retirée", async () => {
    const a = await compte("qa29-reprise");
    const pa = await projet(a.client, "P.293");
    const source = await couche();
    const site = await etudeDeSite(a.client, pa);
    const pub = await publication(site, pa, source);
    const etude = await economique(a.client, pa);
    expect((await envoyer(a.client, site, pub, etude)).status).toBe(201);
    const lire = async () => (await a.client.get(`/studio06/api/etudes/${etude}/mesures-recues`)).body.recues as { resultat: ResultatPublie | null }[];
    const [recue] = await lire();
    const resultat = recue!.resultat!;
    const mettre = (expectedRevision: number, d: EtudeEconomique) => a.client.put(`/studio06/api/etudes/${etude}`).send({ requestId: randomUUID(), expectedRevision, etude: d });
    expect((await mettre(1, avecMesure(pa, resultat, 41))).body.error).toBe("measure_value_mismatch");
    expect((await mettre(1, avecMesure(pa, resultat))).body.revision).toBe(2);
    // Une reprise ne vaut que pour son poste, et l'unité se contrôle à chaque enregistrement.
    const change = (f: (p: EtudeEconomique["scenarios"][number]["postes"][number]) => EtudeEconomique["scenarios"][number]["postes"]) => {
      const d = avecMesure(pa, resultat);
      d.scenarios[0]!.postes = d.scenarios[0]!.postes.flatMap((p, i) => (i === 0 ? f(p) : [p]));
      return d;
    };
    const auM3 = (p: EtudeEconomique["scenarios"][number]["postes"][number]) => {
      const c = structuredClone(p);
      if (c.valorisation.mode === "unitaire" && "unite" in c.valorisation.prixUnitaire) c.valorisation.prixUnitaire.unite = c.valorisation.prixUnitaire.unite.replace("/m2", "/m3");
      return c;
    };
    expect((await mettre(2, change((p) => [auM3(p)]))).body.error).toBe("measure_unit_mismatch");
    expect((await mettre(2, change((p) => [p, { ...auM3(p), id: "p9" }]))).body.error).toBe("measure_unit_mismatch");

    await suspendre(source.id, true);
    expect((await lire())[0]!.resultat).toBeNull();
    const refus = await envoyer(a.client, site, pub, etude);
    expect([refus.status, refus.body.error]).toEqual([422, "source_reference_unavailable"]);
    // La reprise vérifiée reste enregistrable ; une reprise nouvelle ne l'est plus.
    expect((await mettre(2, avecMesure(pa, resultat, undefined, "Recette, suite"))).body.revision).toBe(3);
    expect((await mettre(3, change((p) => [p, { ...structuredClone(p), id: "p9" }]))).body.error).toBe("measure_not_received");
    expect((await mettre(3, document(pa))).body.revision).toBe(4);
    expect((await mettre(4, avecMesure(pa, resultat))).body.error).toBe("measure_not_received");

    // La révision 3 cite la mesure : publiée dans Studio 06, elle ne se transmet qu'une fois la source rendue.
    const p6 = await a.client.post(`/studio06/api/etudes/${etude}/publications`).send({ requestId: randomUUID(), revision: 3, scenarios: ["A"], comparaison: null, conclusion: "Recette.", limites: [] });
    expect(p6.status).toBe(201);
    const proposer = () => a.client.post(`/studio06/api/etudes/${etude}/publications/${p6.body.id}/transmissions`).send({ requestId: randomUUID(), conclusion: true });
    expect((await proposer()).body.error).toBe("source_reference_unavailable");
    await suspendre(source.id, false);
    const demande = await proposer();
    expect(demande.status).toBe(201);

    // Portfolio du projet : la remise approuvée y paraît, se suspend avec la source, puis revient. La demande reste datée.
    await pool.query("UPDATE studio06_decisions_k5 SET etat = 'approuvee', decide_par = $2, decide_le = now() WHERE id = $1", [demande.body.id, a.id]);
    const portfolio = async () => {
      const r = await a.client.get(`/projects/${pa}/portfolio/validations`);
      expect(r.status).toBe(200);
      return (r.body.elements as unknown[]).length;
    };
    const suivies = async () => (await a.client.get(`/studio06/api/etudes/${etude}/publications/${p6.body.id}/transmissions`)).body;
    expect(await portfolio()).toBe(1);
    const avant = await suivies();
    expect([avant.sources, avant.transmissions[0].etat]).toEqual([[], "approuvee"]);
    await suspendre(source.id, true);
    expect(await portfolio()).toBe(0);
    const pendant = await suivies();
    expect(pendant.transmissions).toEqual(avant.transmissions);
    expect(pendant.sources).toEqual([{ id: "studio05", titre: null, motif: "usage_refuse", usage: "export" }]);
    await suspendre(source.id, false);
    expect(await portfolio()).toBe(1);
  });

  it("refuse une couche sans export ou de droit inconnu, une publication sans mesure et un compte sans export", async () => {
    const a = await compte("qa29-droits");
    const b = await compte("qa29-proprietaire");
    const pb = await projet(b.client, "P.294");
    await partagerEnBase(pb, a.id, "editeur");
    const site = await etudeDeSite(a.client, pb);
    const etude = await economique(a.client, pb);
    for (const droit of ["refuse", "inconnu", "illisible"]) {
      const pub = await publication(site, pb, await couche({ ...DROITS, export: droit }));
      expect((await envoyer(a.client, site, pub, etude)).body.error).toBe("source_reference_unavailable");
    }
    expect((await envoyer(a.client, site, await publication(site, pb, null), etude)).body.error).toBe("no_measure");

    const permise = await publication(site, pb, await couche());
    await partagerEnBase(pb, a.id, "lecteur");
    await exportAccordeEnBase(pb, a.id, false);
    const refus = await envoyer(a.client, site, permise, etude);
    expect([refus.status, refus.body.error]).toEqual([403, "export_not_allowed"]);
    expect((await pool.query("SELECT 1 FROM studio05_envois")).rowCount).toBe(0);
  });
});
