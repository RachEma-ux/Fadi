/**
 * Sites privés de GeoData (lot SU-3 « Site de projet ») — intégration contre PostgreSQL (garde DB-3) : création à partir
 * d'une géométrie seule (jamais d'un fichier), repère tagué relu, périmètres déclarés (non définis par défaut), révision
 * attendue, isolation entre espaces, un seul site actif par espace et garde de confidentialité ouverte sur toute l'API
 * GeoData tant qu'il l'est. Coordonnées synthétiques (carré autour de 0° / 0°) : aucun site réel.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";

const app = createApp();
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

const API = "/geodata/api/sites";
const carre = (x: number) => ({ repere: "geographic", type: "Polygon", coordinates: [[[x, 0], [x + 0.001, 0], [x + 0.001, 0.001], [x, 0.001], [x, 0]]] });
async function compte(email: string) {
  const client = request.agent(app);
  const r = await inscrire(client, email, "correct-horse-battery");
  expect(r.status).toBe(201);
  return client;
}

describe("GeoData — sites privés (SU-3)", () => {
  it("crée, relit (repère tagué, portée privée, périmètres non définis), révise avec la révision attendue et supprime", async () => {
    const a = await compte("site-a@example.com");
    const c = await a.post(API).send({ nom: " Site d'essai ", origine: "kml", geometrie: carre(0) });
    expect(c.status).toBe(201);
    expect(c.body).toMatchObject({ nom: "Site d'essai", origine: "kml", portee: "privee", actif: false, revision: 1, geometrie: { repere: "geographic", type: "Polygon" } });
    expect(c.body.perimetres.every((p: { rayonM: unknown }) => p.rayonM === null)).toBe(true);
    const id = c.body.id as string;
    const perimetres = [{ echelle: "local", rayonM: 300 }, { echelle: "urbain", rayonM: null }, { echelle: "territorial", rayonM: null }, { echelle: "regional", rayonM: 80_000 }];
    const m = await a.put(`${API}/${id}`).send({ revisionAttendue: 1, nom: "Site", origine: "kml", geometrie: carre(0), perimetres });
    expect(m.status).toBe(200);
    expect(m.body).toMatchObject({ revision: 2, perimetres });
    expect((await a.put(`${API}/${id}`).send({ revisionAttendue: 1, nom: "X", origine: "kml", geometrie: carre(0) })).status).toBe(409);
    expect((await a.delete(`${API}/${id}`)).status).toBe(204);
    expect((await a.get(`${API}/${id}`)).status).toBe(404);
  });

  it("refuse une géométrie sans repère tagué, une portée publique, un rayon nul ; nomme le champ", async () => {
    const a = await compte("site-b@example.com");
    const { repere: _r, ...sans } = carre(0);
    expect((await a.post(API).send({ nom: "S", origine: "dessin", geometrie: sans })).body.champs).toEqual(["geometrie"]);
    expect((await a.post(API).send({ nom: "S", origine: "dessin", portee: "commune", geometrie: carre(0) })).body.champs).toEqual(["portee"]);
    expect((await a.post(API).send({ nom: "S", origine: "dessin", geometrie: carre(0), perimetres: [{ echelle: "local", rayonM: 0 }, { echelle: "urbain", rayonM: null }, { echelle: "territorial", rayonM: null }, { echelle: "regional", rayonM: null }] })).body.champs).toEqual(["perimetres"]);
  });

  it("un seul site actif par espace ; la garde s'ouvre sur toute l'API GeoData tant qu'il l'est ; désactivation", async () => {
    const a = await compte("site-c@example.com");
    const s1 = (await a.post(API).send({ nom: "Un", origine: "dessin", geometrie: carre(0) })).body;
    const s2 = (await a.post(API).send({ nom: "Deux", origine: "dessin", geometrie: carre(1) })).body;
    expect((await a.get("/geodata/api/espace")).headers["x-geodata-site-prive"]).toBeUndefined();
    expect((await a.post(`${API}/${s1.id}/activer`)).body.actif).toBe(true);
    expect((await a.post(`${API}/${s2.id}/activer`)).body.actif).toBe(true);
    const liste = (await a.get(API)).body;
    expect(liste.sites.filter((s: { actif: boolean }) => s.actif).map((s: { id: string }) => s.id)).toEqual([s2.id]);
    expect(liste.garde.actif).toBe(true);
    expect((await a.get("/geodata/api/espace")).headers["x-geodata-site-prive"]).toBe("actif");
    expect((await a.post("/geodata/api/sites-desactiver")).body.desactives).toBe(1);
    expect((await a.get("/geodata/api/espace")).headers["x-geodata-site-prive"]).toBeUndefined();
  });

  it("isolation : un autre compte ne voit, ne modifie, n'active ni ne supprime le site ; sans session : 401", async () => {
    const a = await compte("site-d@example.com");
    const b = await compte("site-e@example.com");
    const s = (await a.post(API).send({ nom: "Privé", origine: "dessin", geometrie: carre(0) })).body;
    expect((await b.get(API)).body.sites).toEqual([]);
    expect((await b.get(`${API}/${s.id}`)).status).toBe(404);
    expect((await b.post(`${API}/${s.id}/activer`)).status).toBe(404);
    expect((await b.delete(`${API}/${s.id}`)).status).toBe(404);
    expect((await b.get("/geodata/api/espace")).headers["x-geodata-site-prive"]).toBeUndefined();
    expect((await request(app).get(API)).status).toBe(401);
  });
});
