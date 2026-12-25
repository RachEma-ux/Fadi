import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { contenuCanonique, FORMAT_ETUDE_ECONOMIQUE, type EtudeEconomique, type RapportEconomique } from "@parcours/domain-model";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { inscrire } from "../test-helpers/inscription.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { empreinteSha256 } from "./analyse-economique-publications.js";

const app = createApp();
const etudes = "/studio06/api/etudes";

beforeEach(async () => {
  await resetTestDatabase(pool, ["users", "sessions", "projects"]);
});

afterAll(async () => {
  try {
    await resetTestDatabase(pool, ["users", "sessions", "projects"]);
  } finally {
    await pool.end();
  }
});

async function compte(nom: string) {
  const client = request.agent(app);
  expect((await inscrire(client, nom + "@example.com", "correct-horse-battery")).status).toBe(201);
  return client;
}

// Document de recette : aucune valeur réelle, devise de test ISO « XTS ».
const hyp = (valeur: number, unite: string) => ({ etat: "hypothese", valeur, unite, justification: "Valeur de test", auteur: "valeur-recue" });
function etude(prix: number): EtudeEconomique {
  return {
    format: FORMAT_ETUDE_ECONOMIQUE, question: "Publier une étude de recette", responsable: "valeur-recue", perimetre: "Recette", usage: null,
    rattachement: { type: "autonome" },
    conventions: { devise: "XTS", dateReference: "2026-12-21", taxes: "hors-taxes", montants: "courants", definitionSurface: null, pas: null, horizon: null },
    sources: [],
    scenarios: [{
      id: "A", nom: "A", revision: 1, programme: null, hypotheses: [],
      postes: [{ id: "p1", libelle: "Poste", categorie: "investissement", couverture: { relation: "autonome" },
        valorisation: { mode: "unitaire", quantite: hyp(2, "m2"), prixUnitaire: hyp(prix, "XTS/m2") } }],
    }],
  } as EtudeEconomique;
}
const demande = (revision: number, extra: Record<string, unknown> = {}) => ({
  requestId: randomUUID(), revision, scenarios: ["A"], comparaison: null, conclusion: "Conclusion de recette.", limites: ["Prix de test"], ...extra,
});

describe("Studio 06 · publications figées (ECO-L08b, DB-3)", () => {
  it("publie une révision, calcule l'empreinte côté serveur, rejoue à l'identique et trace l'audit", async () => {
    const a = await compte("eco-l08-proprietaire");
    const b = await compte("eco-l08-autre-compte");
    const cree = await a.post(etudes).send({ creationId: randomUUID(), etude: etude(3) });
    expect(cree.status).toBe(201);
    const chemin = `${etudes}/${cree.body.id}/publications`;
    expect((await request(app).post(chemin).send(demande(1))).status).toBe(401);

    const d = demande(1);
    const publiee = await a.post(chemin).send(d);
    expect(publiee.status).toBe(201);
    expect(publiee.headers["cache-control"]).toBe("private, no-store");
    expect(publiee.body).toMatchObject({ revision: 1, empreinte: expect.stringMatching(/^[a-f0-9]{64}$/) });
    expect((await a.post(chemin).send(d)).body).toEqual(publiee.body);
    expect((await a.post(chemin).send({ ...d, revision: 1, conclusion: "Autre" })).status).toBe(409);

    const lue = await a.get(`${chemin}/${publiee.body.id}`);
    expect(lue.status).toBe(200);
    const rapport = lue.body.publication.rapport as RapportEconomique;
    expect(empreinteSha256(contenuCanonique(rapport))).toBe(publiee.body.empreinte);
    expect(rapport.statuts).toMatchObject({ examen: "non-examine", diffusion: "non-diffuse" });
    expect(rapport.scenarios[0]!.resultat.valorisation.totaux.investissement).toBe(6);
    expect(lue.body.situation).toEqual({ etat: "a-jour" });
    expect(lue.body.publication.rattachement).toEqual({ type: "autonome" });

    expect((await b.get(chemin)).status).toBe(404);
    expect((await b.get(`${chemin}/${publiee.body.id}`)).status).toBe(404);
    expect((await b.post(chemin).send(demande(1))).status).toBe(404);

    // Le journal d'audit n'est pas vidé entre les fichiers de test : seules les lignes de cette étude comptent.
    const audits = (await pool.query("SELECT target_id, metadata FROM admin.audit_log WHERE action = 'studio06.publication.created' AND target_id = $1",
      [String(cree.body.id)])).rows;
    expect(audits).toEqual([{ target_id: String(cree.body.id), metadata: expect.objectContaining({ publication: publiee.body.id, revision: 1, empreinte: publiee.body.empreinte }) }]);
    expect(JSON.stringify(audits)).not.toContain("Conclusion de recette");

    await expect(pool.query("UPDATE studio06_publications SET empreinte = empreinte WHERE id = $1", [publiee.body.id])).rejects.toThrow();
    await expect(pool.query("DELETE FROM studio06_publications WHERE id = $1", [publiee.body.id])).rejects.toThrow();
  });

  it("garde la publication historique quand l'étude change (ECO-A18)", async () => {
    const a = await compte("eco-l08-revision");
    const cree = await a.post(etudes).send({ creationId: randomUUID(), etude: etude(3) });
    const chemin = `${etudes}/${cree.body.id}/publications`;
    const p1 = await a.post(chemin).send(demande(1));
    expect((await a.put(`${etudes}/${cree.body.id}`).send({ requestId: randomUUID(), expectedRevision: 1, etude: etude(5) })).status).toBe(200);

    const ancienne = await a.get(`${chemin}/${p1.body.id}`);
    expect(ancienne.body.situation).toEqual({ etat: "revision-posterieure", scenariosModifies: ["A"], scenariosRetires: [] });
    expect(ancienne.body.publication.rapport.scenarios[0].resultat.valorisation.totaux.investissement).toBe(6);

    const p2 = await a.post(chemin).send(demande(2));
    expect(p2.status).toBe(201);
    expect(p2.body.empreinte).not.toBe(p1.body.empreinte);
    expect((await a.get(`${chemin}/${p2.body.id}`)).body.publication.rapport.scenarios[0].resultat.valorisation.totaux.investissement).toBe(10);
    expect((await a.get(chemin)).body.publications.map((p: { revision: number }) => p.revision)).toEqual([2, 1]);
  });

  it("STU-365 : une publication illisible garde sa ligne et ne touche pas les autres ; refus d'ouverture dit", async () => {
    const a = await compte("eco-stu365");
    const cree = await a.post(etudes).send({ creationId: randomUUID(), etude: etude(3) });
    const chemin = `${etudes}/${cree.body.id}/publications`;
    const bonne = await a.post(chemin).send(demande(1));
    // Copies de la publication, écrites en base : clés illisibles, puis clés et rapport illisibles.
    const copier = async (cles: string, change: string) => String((await pool.query(`
      INSERT INTO studio06_publications (etude_id, revision, requete_id, empreinte, scenarios, cles, rapport)
      SELECT etude_id, revision, $2, empreinte, scenarios, $3::jsonb, rapport || $4::jsonb FROM studio06_publications WHERE id = $1 RETURNING id`,
    [bonne.body.id, randomUUID(), cles, change])).rows[0].id);
    const sansCles = await copier('[{"scenario":"A"}]', "{}");
    const sansRapport = await copier("[null]", '{"question":"Texte changé en base"}');
    const liste = await a.get(chemin);
    expect(liste.status).toBe(200);
    expect(liste.body.publications.map((p: Record<string, unknown>) => [p["id"], p["situation"], p["refus"]])).toEqual([
      [sansRapport, { etat: "non-evaluee", motif: "publication-illisible" }, "rapport-illisible"],
      [sansCles, { etat: "non-evaluee", motif: "publication-illisible" }, null],
      [bonne.body.id, { etat: "a-jour" }, null],
    ]);
    // Le détail tient la promesse de la liste : la première ne s'ouvre pas, la deuxième s'ouvre (clés recalculées).
    expect((await a.get(`${chemin}/${sansRapport}`)).status).toBe(422);
    expect((await a.get(`${chemin}/${sansCles}`)).body.situation).toEqual({ etat: "a-jour" });

    // Étude actuelle illisible : les publications restent listées et la publication figée s'ouvre.
    await pool.query("INSERT INTO studio06_etudes_versions (etude_id, revision, requete_id, document) VALUES ($1, 2, $2, $3::jsonb)",
      [cree.body.id, randomUUID(), JSON.stringify({ format: FORMAT_ETUDE_ECONOMIQUE, sources: [], rattachement: { type: "autonome" } })]);
    await pool.query("UPDATE studio06_etudes SET revision = 2 WHERE id = $1", [cree.body.id]);
    const apres = (await a.get(chemin)).body.publications;
    expect(apres[2]).toMatchObject({ id: bonne.body.id, situation: { etat: "non-evaluee", motif: "etude-illisible" }, refus: null });
    const ouverte = await a.get(`${chemin}/${bonne.body.id}`);
    expect([ouverte.status, ouverte.body.situation]).toEqual([200, { etat: "non-evaluee", motif: "etude-illisible" }]);
  });

  it("refuse avec les codes du modèle et refuse une révision inconnue", async () => {
    const a = await compte("eco-l08-refus");
    const cree = await a.post(etudes).send({ creationId: randomUUID(), etude: etude(3) });
    const chemin = `${etudes}/${cree.body.id}/publications`;
    const cas: [Record<string, unknown>, number, string][] = [
      [demande(1, { scenarios: ["Z"] }), 422, "scenario-inconnu"],
      [demande(1, { scenarios: ["A", "A"] }), 422, "scenario-en-double"],
      [demande(1, { comparaison: { reference: "A", compare: "B" } }), 422, "comparaison-hors-selection"],
      [demande(1, { conclusion: " " }), 422, "conclusion-invalide"],
      [demande(1, { limites: [""] }), 422, "limite-invalide"],
      [demande(1, { scenarios: [] }), 400, "invalid_input"],
      [demande(1, { inconnu: 1 }), 400, "invalid_input"],
    ];
    for (const [corps, statut, code] of cas) {
      const r = await a.post(chemin).send(corps);
      expect([r.status, r.body.error], JSON.stringify(corps)).toEqual([statut, code]);
    }
    expect((await a.post(chemin).send(demande(9))).status).toBe(404);
    expect((await a.post(`${etudes}/abc/publications`).send(demande(1))).status).toBe(404);
  });
});
