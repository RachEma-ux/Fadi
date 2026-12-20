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
function etude(question: string, extra: Partial<EtudeEconomique> = {}): EtudeEconomique {
  return {
    format: FORMAT_ETUDE_ECONOMIQUE, question, responsable: "valeur-recue", perimetre: "Recette", usage: null,
    rattachement: { type: "autonome" },
    conventions: { devise: "XTS", dateReference: "2026-12-20", taxes: null, montants: null, definitionSurface: null, pas: null, horizon: null },
    sources: [], scenarios: [], ...extra,
  };
}

describe("Studio 06 · études économiques autonomes (DB-3)", () => {
  it("conserve les seules études du compte, fixe le responsable et garde chaque révision", async () => {
    const a = await compte("eco-l01-proprietaire");
    const b = await compte("eco-l01-autre-compte");
    expect((await request(app).get(etudes)).status).toBe(401);

    const creation = { creationId: randomUUID(), etude: etude("Initiale") };
    const cree = await a.post(etudes).send(creation);
    expect(cree.status).toBe(201);
    expect(cree.headers["cache-control"]).toBe("private, no-store");
    expect((await a.post(etudes).send(creation)).body).toEqual(cree.body);
    expect((await a.post(etudes).send({ ...creation, etude: etude("Autre") })).status).toBe(409);

    const chemin = etudes + "/" + cree.body.id;
    const req = { requestId: randomUUID(), expectedRevision: 1, etude: etude("Révisée") };
    expect((await b.get(chemin)).status).toBe(404);
    expect((await b.put(chemin).send(req)).status).toBe(404);
    expect((await b.get(etudes)).body.etudes).toEqual([]);

    const change = await a.put(chemin).send(req);
    expect(change.body).toEqual({ id: cree.body.id, revision: 2 });
    expect((await a.put(chemin).send(req)).body).toEqual(change.body);
    expect((await a.put(chemin).send({ ...req, etude: etude("Différente") })).status).toBe(409);
    expect((await a.put(chemin).send({ ...req, requestId: randomUUID() })).status).toBe(409);

    const lue = await a.get(chemin);
    expect(lue.body).toMatchObject({ revision: 2, tete: 2, etude: { question: "Révisée" } });
    expect(lue.body.revisions.map((r: { revision: number }) => r.revision)).toEqual([2, 1]);
    const me = await a.get("/auth/me");
    expect(lue.body.etude.responsable).toBe(me.body.id);
    expect((await a.get(chemin + "/versions/1")).body).toMatchObject({ revision: 1, tete: 2, etude: { question: "Initiale" } });
    expect((await a.get(etudes)).body.etudes).toMatchObject([{ id: cree.body.id, revision: 2, question: "Révisée" }]);

    await expect(pool.query("UPDATE studio06_etudes_versions SET document = document WHERE etude_id = $1", [cree.body.id]))
      .rejects.toThrow();

    expect((await a.post(chemin + "/archive").send({ expectedRevision: 1 })).status).toBe(409);
    expect((await a.post(chemin + "/archive").send({ expectedRevision: 2 })).status).toBe(204);
    expect((await a.get(chemin)).status).toBe(404);
    expect((await a.get(etudes)).body.etudes).toEqual([]);
  });

  it("refuse un document invalide, rattaché à un projet, incohérent ou qui renvoie à une source", async () => {
    const a = await compte("eco-l01-refus");
    const poste = (id: string, couverture: object) => ({
      id, libelle: id, categorie: "investissement",
      valorisation: { mode: "forfait", montant: { etat: "manquante", motif: "Attendu" } }, couverture,
    });
    const scenario = (postes: object[]) => [{ id: "A", nom: "A", revision: 1, programme: null, postes, hypotheses: [] }];
    const cas: [unknown, number, string][] = [
      [{ ...etude("x"), format: "autre/1" }, 400, "invalid_input"],
      [{ ...etude("x"), conventions: { ...etude("x").conventions, devise: "eur" } }, 400, "invalid_input"],
      [etude("x", { rattachement: { type: "projet", projectId: "p1" } }), 422, "attachment_not_available"],
      [etude("x", { sources: [{ id: "s", revision: "1" }] }), 422, "source_not_connected"],
      [etude("x", { scenarios: scenario([poste("a", { relation: "inclus-dans", poste: "b" }), poste("b", { relation: "inclus-dans", poste: "a" })]) as EtudeEconomique["scenarios"] }), 422, "inconsistent_study"],
    ];
    for (const [document, statut, code] of cas) {
      const r = await a.post(etudes).send({ creationId: randomUUID(), etude: document });
      expect([r.status, r.body.error ?? r.body.code], code).toEqual([statut, code]);
    }
    expect((await a.get(etudes)).body.etudes).toEqual([]);
  });
});
