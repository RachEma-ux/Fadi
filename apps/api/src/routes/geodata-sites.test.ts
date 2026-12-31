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

  it("(A05) place de chaque site : sans zone, dedans, en partie dehors, hors ; jamais les zones d'un autre compte", async () => {
    const a = await compte("site-zone@example.com"), b = await compte("site-zone-b@example.com");
    const site = async (nom: string, x: number) => (await a.post(API).send({ nom, origine: "dessin", geometrie: carre(x) }).expect(201)).body.id as string;
    const places = async () => (await a.get("/geodata/api/sites-zones").expect(200)).body.places as Record<string, { etat: string; zone?: { nom: string }; partHors?: number; distanceM?: number }>;
    const zone = (client: typeof a, nom: string, x0: number, x1: number) => client.post("/geodata/api/zones")
      .send({ nature: "zone", nom, geometrie: { type: "Polygon", coordinates: [[[x0, 0], [x1, 0], [x1, 0.001], [x0, 0.001], [x0, 0]]] } }).expect(201);
    const dedans = await site("A", 0), partiel = await site("B", 0.00950001), hors = await site("C", 0.02), contigu = await site("D", 0.01);
    await zone(b, "Zone d'un autre compte", 0, 1);
    expect(new Set(Object.values(await places()).map((p) => p.etat))).toEqual(new Set(["sans-zone"]));
    await zone(a, "Grande", 0, 0.01);
    await zone(a, "Juste", 0, 0.001);
    const p = await places();
    expect(p[dedans]).toMatchObject({ etat: "dedans", zone: { nom: "Juste" } });
    expect(p[partiel]).toMatchObject({ etat: "partiel", zone: { nom: "Grande" } });
    expect(p[partiel]!.partHors).toBeCloseTo(0.5, 3);
    expect(p[hors]).toMatchObject({ etat: "hors", zone: { nom: "Grande" } });
    expect(p[hors]!.distanceM).toBeCloseTo(1113.2, 0);
    // Un bord commun ne met pas le site dans la zone.
    expect(p[contigu]).toMatchObject({ etat: "hors", distanceM: 0 });
    expect(p[partiel]).toMatchObject({ autresZones: false });
    // Deux zones voisines couvrent ensemble le site : la part hors de la zone nommée est dans l'autre.
    await zone(a, "Voisine", 0.01, 0.01050001);
    expect((await places())[partiel]).toMatchObject({ etat: "partiel", zone: { nom: "Voisine" }, autresZones: true });
  });

  it("A05 : un îlot disjoint reste partiellement couvert, dans les deux sens, et les autres zones peuvent le couvrir", async () => {
    const grand = carre(0).coordinates;
    const ilot = [[[0.02, 0], [0.020018, 0], [0.020018, 0.000018], [0.02, 0.000018], [0.02, 0]]];
    const geometrie = { repere: "geographic", type: "MultiPolygon", coordinates: [grand, ilot] };
    for (const [premiere, autre] of [["Grand", "Îlot"], ["Îlot", "Grand"]] as const) {
      const a = await compte(premiere === "Grand" ? "a05-grand@example.test" : "a05-ilot@example.test");
      const ajouterZone = (nom: string) => a.post("/geodata/api/zones").send({ nature: "zone", nom,
        geometrie: { type: "Polygon", coordinates: nom === "Grand" ? grand : ilot } }).expect(201);
      const site = (await a.post(API).send({ nom: "Site en deux parties", origine: "kml", geometrie }).expect(201)).body;
      await ajouterZone(premiere);
      const partiel = (await a.get("/geodata/api/sites-zones").expect(200)).body.places[site.id];
      expect(partiel).toMatchObject({ etat: "partiel", zone: { nom: premiere }, autresZones: false });
      expect(partiel.partHors).toBeGreaterThan(0);
      expect(partiel.partHors).toBeLessThan(1);
      if (premiere === "Grand") expect(partiel.partHors).toBeLessThan(0.001);
      else expect(partiel.partHors).toBeGreaterThan(0.999);
      await ajouterZone(autre);
      expect((await a.get("/geodata/api/sites-zones").expect(200)).body.places[site.id])
        .toMatchObject({ etat: "partiel", zone: { nom: "Grand" }, autresZones: true });
    }
  });

  it("A05 : la tolérance de bord de 2 cm suit le contour de la zone", async () => {
    const a = await compte("a05-bord@example.test");
    const { coordinates } = carre(0);
    await a.post("/geodata/api/zones").send({ nature: "zone", nom: "Bord", geometrie: { type: "Polygon", coordinates } }).expect(201);
    // À l'équateur, 10^-7 degré de longitude vaut environ 1,1 cm.
    for (const [x, etat] of [[0.0000001, "dedans"], [0.0000003, "partiel"]] as const) {
      const site = (await a.post(API).send({ nom: etat, origine: "kml", geometrie: carre(x) }).expect(201)).body;
      expect((await a.get("/geodata/api/sites-zones").expect(200)).body.places[site.id]).toMatchObject({ etat, zone: { nom: "Bord" } });
    }
  });

  it("A05 : une zone couvrant tout le site passe avant une zone moins couvrante de taille proche", async () => {
    const a = await compte("a05-couverture@example.test");
    const cote = 0.0001, coin = cote - 0.000001;
    const pleine = [[[0, 0], [cote, 0], [cote, cote], [0, cote], [0, 0]]];
    const coupee = [[[0, 0], [cote, 0], [cote, coin], [coin, cote], [0, cote], [0, 0]]];
    const ajouter = (nom: string, coordinates: number[][][]) => a.post("/geodata/api/zones")
      .send({ nature: "zone", nom, geometrie: { type: "Polygon", coordinates } }).expect(201);
    const site = (await a.post(API).send({ nom: "Site carré", origine: "dessin",
      geometrie: { repere: "geographic", type: "Polygon", coordinates: pleine } }).expect(201)).body;
    const place = async () => (await a.get("/geodata/api/sites-zones").expect(200)).body.places[site.id];
    await ajouter("Zone coupée", coupee);
    expect(await place()).toMatchObject({ etat: "partiel", zone: { nom: "Zone coupée" } });
    await ajouter("Zone couvrante", pleine);
    expect(await place()).toMatchObject({ etat: "dedans", zone: { nom: "Zone couvrante" } });
  });
});
