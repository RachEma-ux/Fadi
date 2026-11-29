/**
 * Planches du Sandbox enregistrées sur le serveur (écart 7 de l'audit des extensions, option A du 29.11.2026) —
 * intégration contre PostgreSQL : versions, conflit, dessin relu, opérations d'extension jugées, isolation des comptes.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { ajouterRectangle, modeleVide, v3 } from "@parcours/sandbox-planche-model";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";

const app = createApp();
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

async function compte(email: string) {
  const client = request.agent(app);
  const r = await inscrire(client, email, "correct-horse-battery");
  expect(r.status).toBe(201);
  return client;
}
const dessin = (l = 4) => JSON.parse(JSON.stringify(ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(l, 0, 0), v3(0, 3, 0)).modele));

describe("Planches enregistrées sur le serveur — /sandbox/planches", () => {
  it("exige un compte", async () => {
    expect((await request(app).get("/sandbox/planches")).status).toBe(401);
    expect((await request(app).put("/sandbox/planches/brouillon").send({ nom: "", modele: dessin(), versionBase: 0, operations: [] })).status).toBe(401);
  });

  it("crée, relit, avance la version ; une version périmée est un conflit et rien n'est écrit", async () => {
    const a = await compte("planches-a@example.com");
    const c = await a.put("/sandbox/planches/brouillon").send({ nom: " Maison ", modele: dessin(4), versionBase: 0, operations: [] });
    expect(c.status).toBe(200);
    expect(c.body).toMatchObject({ id: "brouillon", nom: "Maison", version: 1 });
    expect(c.headers["cache-control"]).toContain("no-store");
    const d5 = dessin(5);
    const m = await a.put("/sandbox/planches/brouillon").send({ nom: "Maison", modele: d5, versionBase: 1, operations: [] });
    expect(m.body.version).toBe(2);
    // Même dessin, même nom (réouverture) : rien n'est écrit, la version reste.
    const r = await a.put("/sandbox/planches/brouillon").send({ nom: "Maison", modele: d5, versionBase: 2, operations: [] });
    expect(r.status).toBe(200);
    expect(r.body.version).toBe(2);
    // Un autre onglet resté sur la version 1 : refusé, la version du serveur est rendue.
    const k = await a.put("/sandbox/planches/brouillon").send({ nom: "Maison", modele: dessin(9), versionBase: 1, operations: [] });
    expect(k.status).toBe(409);
    expect(k.body).toMatchObject({ error: "conflit", serveur: { id: "brouillon", version: 2 } });
    // Première synchronisation d'un autre navigateur (versionBase 0) sur une Planche existante : conflit, pas d'écrasement.
    expect((await a.put("/sandbox/planches/brouillon").send({ nom: "Autre", modele: dessin(7), versionBase: 0, operations: [] })).status).toBe(409);
    const g = await a.get("/sandbox/planches/brouillon");
    expect(g.status).toBe(200);
    expect(g.body.version).toBe(2);
    const xs = Object.values(g.body.modele.racine.sommets as Record<string, { position: { x: number } }>).map((s) => s.position.x);
    expect(Math.max(...xs)).toBe(5);
    const l = await a.get("/sandbox/planches");
    expect(l.body.planches).toHaveLength(1);
    expect(l.body.planches[0]).toMatchObject({ id: "brouillon", nom: "Maison", version: 2 });
    expect(l.body.planches[0].modele).toBeUndefined();
  });

  it("refuse un dessin illisible, un identifiant invalide et une opération d'extension non installée, sans rien écrire", async () => {
    const a = await compte("planches-b@example.com");
    const d = await a.put("/sandbox/planches/p1").send({ nom: "x", modele: { racine: 1 }, versionBase: 0, operations: [] });
    expect(d.status).toBe(400);
    expect(d.body.champs).toEqual(["modele"]);
    expect((await a.put("/sandbox/planches/a%20b").send({ nom: "x", modele: dessin(), versionBase: 0, operations: [] })).status).toBe(400);
    const o = await a.put("/sandbox/planches/p1").send({ nom: "x", modele: dessin(), versionBase: 0, operations: [{ extension: "inconnue", nom: "Escalier droit" }] });
    expect(o.status).toBe(422);
    expect(o.body).toMatchObject({ error: "operation_refusee", operation: { extension: "inconnue", nom: "Escalier droit", motif: "extension-non-installee" } });
    expect((await a.get("/sandbox/planches")).body.planches).toEqual([]);
  });

  it("isole les comptes et supprime seulement à la bonne version", async () => {
    const a = await compte("planches-c@example.com");
    const b = await compte("planches-d@example.com");
    await a.put("/sandbox/planches/p1").send({ nom: "A", modele: dessin(), versionBase: 0, operations: [] });
    expect((await b.get("/sandbox/planches/p1")).status).toBe(404);
    expect((await b.get("/sandbox/planches")).body.planches).toEqual([]);
    expect((await b.delete("/sandbox/planches/p1?version=1")).status).toBe(404);
    const x = await a.delete("/sandbox/planches/p1?version=2");
    expect(x.status).toBe(409);
    expect(x.body.serveur.version).toBe(1);
    expect((await a.delete("/sandbox/planches/p1?version=1")).status).toBe(204);
    expect((await a.get("/sandbox/planches/p1")).status).toBe(404);
  });
});
