import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { FORMAT_ETUDE_ECONOMIQUE, type EtudeEconomique } from "@parcours/domain-model";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { inscrire } from "../test-helpers/inscription.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";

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
function etude(rattachement: EtudeEconomique["rattachement"], prix = 3): EtudeEconomique {
  return {
    format: FORMAT_ETUDE_ECONOMIQUE, question: "Transmettre une étude de recette", responsable: "valeur-recue", perimetre: "Recette", usage: null,
    rattachement,
    conventions: { devise: "XTS", dateReference: "2026-12-21", taxes: "hors-taxes", montants: "courants", definitionSurface: null, pas: null, horizon: null },
    sources: [],
    scenarios: [{
      id: "A", nom: "A", revision: 1, programme: null, hypotheses: [],
      postes: [{ id: "p1", libelle: "Poste", categorie: "investissement", couverture: { relation: "autonome" },
        valorisation: { mode: "unitaire", quantite: hyp(2, "m2"), prixUnitaire: hyp(prix, "XTS/m2") } }],
    }],
  } as EtudeEconomique;
}
const publication = (revision: number) => ({
  requestId: randomUUID(), revision, scenarios: ["A"], comparaison: null, conclusion: "Conclusion de recette.", limites: [],
});

async function projet(client: ReturnType<typeof request.agent>, code: string): Promise<string> {
  const r = await client.post("/projects").send({ code, name: "Projet de recette " + code });
  expect(r.status).toBe(201);
  return String(r.body.id);
}

describe("Studio 06 · rattachement à un projet et transmission K5 (ECO-L08b-2, DB-3)", () => {
  it("rattache une étude à un projet modifiable, une seule fois, et n'en change plus", async () => {
    const a = await compte("eco-l08b2-proprietaire");
    const b = await compte("eco-l08b2-tiers");
    const pa = await projet(a, "P.801");
    const pb = await projet(b, "P.802");

    const refus = await a.post(etudes).send({ creationId: randomUUID(), etude: etude({ type: "projet", projectId: pb }) });
    expect([refus.status, refus.body.error]).toEqual([422, "project_not_accessible"]);

    const autonome = await a.post(etudes).send({ creationId: randomUUID(), etude: etude({ type: "autonome" }) });
    const chemin = `${etudes}/${autonome.body.id}`;
    const rattache = await a.put(chemin).send({ requestId: randomUUID(), expectedRevision: 1, etude: etude({ type: "projet", projectId: pa }) });
    expect(rattache.body).toEqual({ id: autonome.body.id, revision: 2 });
    expect((await pool.query("SELECT projet_id FROM studio06_etudes WHERE id = $1", [autonome.body.id])).rows[0].projet_id).toBe(pa);
    const detache = await a.put(chemin).send({ requestId: randomUUID(), expectedRevision: 2, etude: etude({ type: "autonome" }) });
    expect([detache.status, detache.body.error]).toEqual([422, "attachment_immutable"]);
    await expect(pool.query("UPDATE studio06_etudes SET projet_id = $2 WHERE id = $1", [autonome.body.id, pb])).rejects.toThrow();
    expect((await a.get(etudes)).body.etudes).toMatchObject([{ id: autonome.body.id, projet: pa }]);

    // Un compte sans droit sur le projet ne voit pas l'étude.
    expect((await b.get(chemin)).status).toBe(404);
  });

  it("refuse la transmission d'une étude autonome", async () => {
    const a = await compte("eco-l08b2-autonome");
    const cree = await a.post(etudes).send({ creationId: randomUUID(), etude: etude({ type: "autonome" }) });
    const p = await a.post(`${etudes}/${cree.body.id}/publications`).send(publication(1));
    const t = await a.post(`${etudes}/${cree.body.id}/publications/${p.body.id}/transmissions`).send({ requestId: randomUUID(), conclusion: true });
    expect([t.status, t.body.error]).toEqual([422, "etude-autonome"]);
  });

  it("propose une transmission non validée ; le contenu K5 n'est servi qu'après approbation, jusqu'au retrait", async () => {
    const a = await compte("eco-l08b2-transmission");
    const pa = await projet(a, "P.803");
    const cree = await a.post(etudes).send({ creationId: randomUUID(), etude: etude({ type: "projet", projectId: pa }) });
    expect(cree.status).toBe(201);
    const pub = await a.post(`${etudes}/${cree.body.id}/publications`).send(publication(1));
    expect(pub.status).toBe(201);
    const base = `${etudes}/${cree.body.id}/publications/${pub.body.id}/transmissions`;
    const d = { requestId: randomUUID(), conclusion: true };
    const t = await a.post(base).send(d);
    expect(t.status).toBe(201);
    expect(t.body.etat).toBe("non-validee");
    expect((await a.post(base).send(d)).body).toEqual(t.body);
    expect((await a.post(base).send({ ...d, conclusion: false })).status).toBe(409);

    const k5 = `${base}/${t.body.id}/k5`;
    const avant = await a.get(k5);
    expect([avant.status, avant.body.error]).toEqual([409, "decision-non-valide"]);

    // Les routes de décision sont réservées à l'administrateur : un compte ordinaire reçoit 404.
    expect((await a.get("/studio06/api/decisions")).status).toBe(404);
    expect((await a.post(`/studio06/api/decisions/${t.body.id}`).send({ etat: "approuvee", motif: null })).status).toBe(404);

    // Décision de l'administrateur, écrite en base comme le fait la route (MFA requise, jouée par les recettes d'administration).
    const admin = (await pool.query("SELECT id FROM users ORDER BY created_at LIMIT 1")).rows[0].id;
    await pool.query("UPDATE studio06_decisions_k5 SET etat = 'approuvee', decide_par = $2, decide_le = now() WHERE id = $1", [t.body.id, admin]);
    const apres = await a.get(k5);
    expect(apres.status).toBe(200);
    expect(apres.body.contenu).toMatchObject({
      decision: t.body.id, dossier: pa, projetStudio: pa,
      etudes: [{ ref: { projet: pa, etude: String(cree.body.id), variante: String(pub.body.id), revision: "1" }, empreinte: pub.body.empreinte }],
      conclusions: [{ texte: "Conclusion de recette." }],
    });
    expect(JSON.stringify(apres.body.contenu)).not.toContain("totaux");

    await expect(pool.query("UPDATE studio06_decisions_k5 SET etat = 'non-validee', decide_par = NULL, decide_le = NULL WHERE id = $1", [t.body.id])).rejects.toThrow();
    await expect(pool.query("UPDATE studio06_decisions_k5 SET etudes = '[]'::jsonb WHERE id = $1", [t.body.id])).rejects.toThrow();
    await pool.query("UPDATE studio06_decisions_k5 SET etat = 'retiree', decide_le = now() WHERE id = $1", [t.body.id]);
    expect((await a.get(k5)).status).toBe(409);
    expect((await a.get(base)).body.transmissions).toMatchObject([{ id: t.body.id, etat: "retiree" }]);
  });
});
