import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { transaction } from "../lib/geodata/acces.js";
import { inscrire } from "../test-helpers/inscription.js";
import { partagerEnBase, retirerPartageEnBase } from "../test-helpers/partage.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";

const app = createApp();
const nettoyer = () => resetTestDatabase(pool, ["users", "sessions", "projects"]);
beforeEach(nettoyer);
afterAll(async () => {
  try { await nettoyer(); } finally { await pool.end(); }
});

async function compte() {
  const client = request.agent(app);
  const r = await inscrire(client, randomUUID() + "@example.com", "correct-horse-battery");
  expect(r.status).toBe(201);
  return { client, id: r.body.id as string };
}

type Compte = Awaited<ReturnType<typeof compte>>;
async function projet({ client }: Compte, code: string) {
  const r = await client.post("/projects").send({ code, name: "Site " + code }).expect(201);
  return r.body.id as string;
}

async function etude({ client }: Compte) {
  const chemin = "/studio05/api/studies";
  const r = await client.post(chemin).send({ creationId: randomUUID(), configuration: {
    schema: "studio05-brouillon/1",
    cadre: { nom: "Recette", territoire: "", question: "", scenario: "A", phase: "Opportunité" },
    revision: 0, references: [], poids: [0, 0, 0, 0], contraintes: true,
    mode: "Environnemental", vue: "Perspective",
    couleurs: { Bâti: "#000000", Végétation: "#111111", Eau: "#222222", Voirie: "#333333" },
    recit: [],
  } }).expect(201);
  const url = chemin + "/" + r.body.id;
  return { id: r.body.id, url, lien: url + "/project", revision: { expectedRevision: r.body.revision } };
}

describe("Projet de l’étude Studio 05", () => {
  it("contrôle les droits et les verrous puis masque le projet révoqué sans retenir l’étude", async () => {
    const a = await compte(), b = await compte();
    const projectId = await projet(a, "PR");
    const { id, url, lien, revision } = await etude(b);
    const avant = (await b.client.get(url + "/versions/1").expect(200)).body;
    const partager = (role: "lecteur" | "editeur") => partagerEnBase(projectId, b.id, role, { invitedBy: a.id });
    const associer = () => b.client.put(lien).send({ ...revision, projectId });
    const retirer = () => b.client.delete(lien).send(revision);
    await associer().expect(403);
    await partager("editeur");
    await associer().expect(200);
    revision.expectedRevision = 2;
    await b.client.delete(lien).send({}).expect(400);
    await b.client.delete(lien).send({ expectedRevision: 1 }).expect(409);
    await a.client.delete(lien).send(revision).expect(404);
    await transaction(async ex => {
      await ex.query("SELECT id FROM studio05_etudes WHERE id = $1 FOR UPDATE", [id]);
      await retirer().timeout({ deadline: 3000 }).expect(423);
    });
    await a.client.put("/projects/" + projectId + "/lock").send({}).expect(200);
    await retirer().expect(423);
    await a.client.delete("/projects/" + projectId + "/lock").expect(204);
    await partager("lecteur");
    await retirer().expect(403);
    expect((await b.client.get(lien)).body.project.id).toBe(projectId);
    await retirerPartageEnBase(projectId, b.id);
    await b.client.get(lien).expect(200, { revision: 2, project: { indisponible: true }, choices: [] });
    await associer().expect(403);
    await retirer().expect(200, { revision: 3, project: null });
    await b.client.get(lien).expect(200, { revision: 3, project: null, choices: [] });
    await b.client.get(url + "/versions/1").expect(200, avant);
    await a.client.get("/projects/" + projectId).expect(200);
  }, 20000);

  it("ne détache pas B depuis une vue de A et conserve les versions précédentes", async () => {
    const a = await compte();
    const A = await projet(a, "A1"), B = await projet(a, "B1");
    const { lien, url } = await etude(a);
    const initiale = (await a.client.get(url).expect(200)).body;
    const associer = (projectId: string, expectedRevision: number) =>
      a.client.put(lien).send({ projectId, expectedRevision }).expect(200);
    const ancienne = (await associer(A, 1)).body.revision;
    expect(ancienne).toBe(2);
    expect((await associer(A, 2)).body.revision).toBe(2);
    await a.client.delete(lien).send({ expectedRevision: ancienne }).expect(200, { revision: 3, project: null });
    expect((await associer(B, 3)).body.revision).toBe(4);
    for (const expectedRevision of [1, ancienne]) {
      await a.client.delete(lien).send({ expectedRevision }).expect(409, { error: "study_link_conflict" });
    }
    expect((await a.client.get(lien).expect(200)).body).toMatchObject({ revision: 4, project: { id: B } });
    for (const revision of [1, 2, 3, 4]) {
      await a.client.get(url + "/versions/" + revision).expect(200, { ...initiale, revision });
    }
  }, 15000);

  it("sérialise deux PUT et détache uniquement la tête active", async () => {
    const a = await compte();
    const projets = [await projet(a, "P1"), await projet(a, "P2")];
    const { lien, url, revision } = await etude(a);
    const reponses = await Promise.all(projets.map(projectId => a.client.put(lien).send({ ...revision, projectId })));
    expect(reponses.map(r => r.status).sort()).toEqual([200, 409]);
    expect((await a.client.get(lien)).body.project.id).toBe(projets[reponses.findIndex(r => r.status === 200)]);
    await a.client.delete(lien).send({ expectedRevision: 2 }).expect(200);
    expect((await a.client.get(lien)).body.project).toBeNull();
    await a.client.put(lien).send({ expectedRevision: 3, projectId: projets[0] }).expect(200);
    await a.client.post(url + "/archive").send({ expectedRevision: 4 }).expect(204);
    await a.client.delete(lien).send(revision).expect(404);
  }, 15000);
});
