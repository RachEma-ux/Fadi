/**
 * Styles gardés et partagés (GEO-050, GEO-051) et miniature d'une vue (GEO-128) — intégration contre PostgreSQL (garde DB-3).
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { COMPOSITION_INITIALE } from "@parcours/geodata-model";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";

const app = createApp();
beforeEach(() => resetTestDatabase(pool, ["projects", "sessions", "users"]));
afterAll(async () => { await pool.end(); });

const API = "/geodata/api";
async function compte(email: string) {
  const client = request.agent(app);
  expect((await inscrire(client, email, "correct-horse-battery")).status).toBe(201);
  return client;
}
const style = { schemaVersion: 1, couleur: "#2563eb", opacite: 0.6, dessin: { trait: "#101010", epaisseur: 2.5, hachures: "obliques" } };

describe("styles — galerie du compte", () => {
  it("naît privé, garde l'apparence seule ; recherche, tri et révision", async () => {
    const a = await compte("st-a@example.com");
    const b1 = await a.post(`${API}/styles`).send({ nom: "Zones humides", style: { ...style, coucheId: "c1", filtre: { champ: "x" } }, partage: true });
    expect(b1.status).toBe(201);
    expect(b1.body).toMatchObject({ nom: "Zones humides", revision: 1, mien: true, partageLe: null, style });
    expect(b1.body.style).toEqual(style);
    const b2 = await a.post(`${API}/styles`).send({ nom: "Bâti ancien", style });
    const noms = async (q = "") => (await a.get(`${API}/styles${q}`)).body.miens.map((s: { nom: string }) => s.nom);
    expect(await noms()).toEqual(["Bâti ancien", "Zones humides"]);
    const r = await a.patch(`${API}/styles/${b1.body.id}`).send({ revisionAttendue: 1, nom: "Zones humides 2" });
    expect(r.body).toMatchObject({ revision: 2, nom: "Zones humides 2", style });
    expect(await noms()).toEqual(["Zones humides 2", "Bâti ancien"]);
    expect(await noms("?tri=nom")).toEqual(["Bâti ancien", "Zones humides 2"]);
    expect(await noms("?q=HUMIDES")).toEqual(["Zones humides 2"]);
    expect(await noms("?q=%25")).toEqual([]);
    const perimee = await a.patch(`${API}/styles/${b1.body.id}`).send({ revisionAttendue: 1, partage: true });
    expect(perimee.status).toBe(409);
    expect(perimee.body.revisionCourante).toBe(2);
    expect((await a.delete(`${API}/styles/${b2.body.id}`)).status).toBe(204);
    expect((await a.get(`${API}/styles/${b2.body.id}`)).status).toBe(404);
  });

  it("entrées refusées : style mal formé, nom vide, partage non booléen, identifiant inconnu, sans session", async () => {
    const a = await compte("st-b@example.com");
    expect((await a.post(`${API}/styles`).send({ nom: "x", style: { ...style, couleur: "bleu" } })).status).toBe(400);
    expect((await a.post(`${API}/styles`).send({ nom: "  ", style })).status).toBe(400);
    const s = (await a.post(`${API}/styles`).send({ nom: "x", style })).body;
    expect((await a.patch(`${API}/styles/${s.id}`).send({ revisionAttendue: 1, partage: "oui" })).status).toBe(400);
    expect((await a.patch(`${API}/styles/${s.id}`).send({ revisionAttendue: 1 })).status).toBe(400);
    expect((await a.get(`${API}/styles/pas-un-identifiant`)).status).toBe(404);
    expect((await request(app).get(`${API}/styles`)).status).toBe(401);
  });
});

describe("styles — partage", () => {
  it("un autre compte ne lit que ce qui est partagé, sans l'auteur, et ne modifie rien ; l'arrêt referme tout", async () => {
    const [a, b] = [await compte("st-c@example.com"), await compte("st-d@example.com")];
    const [prive, public_] = [(await a.post(`${API}/styles`).send({ nom: "Privé", style })).body, (await a.post(`${API}/styles`).send({ nom: "Partagé", style })).body];
    // Style privé d'un autre et style absent : même réponse, au mot près.
    const [r1, r2] = [await b.get(`${API}/styles/${prive.id}`), await b.get(`${API}/styles/${randomUUID()}`)];
    expect([r1.status, r1.body]).toEqual([r2.status, r2.body]);
    expect((await b.get(`${API}/styles`)).body).toMatchObject({ miens: [], partages: [] });
    const partage = await a.patch(`${API}/styles/${public_.id}`).send({ revisionAttendue: 1, partage: true });
    expect(partage.body.partageLe).not.toBeNull();
    const vus = (await b.get(`${API}/styles`)).body;
    expect(vus.partages.map((s: { nom: string }) => s.nom)).toEqual(["Partagé"]);
    expect(Object.keys(vus.partages[0]).sort()).toEqual(["id", "mien", "modifieLe", "nom", "partageLe", "revision", "style"]);
    expect(JSON.stringify(vus)).not.toMatch(/st-c|compte/);
    expect((await b.get(`${API}/styles?q=priv`)).body.partages).toEqual([]);
    expect((await b.get(`${API}/styles/${public_.id}`)).body).toMatchObject({ mien: false, style });
    for (const id of [prive.id, public_.id]) {
      expect((await b.patch(`${API}/styles/${id}`).send({ revisionAttendue: 1, nom: "Pris" })).status).toBe(404);
      expect((await b.patch(`${API}/styles/${id}`).send({ revisionAttendue: 2, partage: false })).status).toBe(404);
      expect((await b.delete(`${API}/styles/${id}`)).status).toBe(404);
    }
    expect((await a.patch(`${API}/styles/${public_.id}`).send({ revisionAttendue: 2, partage: false })).body).toMatchObject({ partageLe: null, nom: "Partagé" });
    expect((await b.get(`${API}/styles/${public_.id}`)).status).toBe(404);
    expect((await b.get(`${API}/styles`)).body.partages).toEqual([]);
  });
});

describe("miniature d'une vue", () => {
  const image = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);
  const url = `data:image/jpeg;base64,${image.toString("base64")}`;
  it("lue par son propriétaire seulement ; une autre composition sans image la retire ; une autre forme est refusée", async () => {
    const [a, b] = [await compte("st-e@example.com"), await compte("st-f@example.com")];
    const c = (await a.post(`${API}/cartes`).send({ nom: "Vue", composition: COMPOSITION_INITIALE, miniature: url })).body;
    expect(JSON.stringify((await a.get(`${API}/cartes/${c.id}`)).body)).not.toContain("miniature");
    expect((await a.get(`${API}/cartes`)).body.cartes[0]).toMatchObject({ id: c.id, miniature: true });
    const lue = await a.get(`${API}/cartes/${c.id}/miniature`).buffer(true);
    expect(lue.headers["content-type"]).toBe("image/jpeg");
    expect(lue.headers["cache-control"]).toBe("private, no-store");
    expect((lue.body as Buffer).equals(image)).toBe(true);
    expect((await b.get(`${API}/cartes/${c.id}/miniature`)).status).toBe(404);
    const renommee = await a.put(`${API}/cartes/${c.id}`).send({ revisionAttendue: 1, nom: "Vue 2" });
    expect(renommee.status).toBe(200);
    expect((await a.get(`${API}/cartes/${c.id}/miniature`)).status).toBe(200);
    expect((await a.put(`${API}/cartes/${c.id}`).send({ revisionAttendue: 2, composition: { ...COMPOSITION_INITIALE, camera: { ...COMPOSITION_INITIALE.camera, zoom: 5 } } })).status).toBe(200);
    expect((await a.get(`${API}/cartes/${c.id}/miniature`)).status).toBe(404);
    for (const m of ["data:image/svg+xml;base64,AAAA", `data:image/jpeg;base64,${Buffer.alloc(300).toString("base64")}`, `data:image/jpeg;base64,${Buffer.concat([image, Buffer.alloc(46_000)]).toString("base64")}`]) {
      expect((await a.post(`${API}/cartes`).send({ nom: "x", composition: COMPOSITION_INITIALE, miniature: m })).status).toBe(400);
    }
  });
});
