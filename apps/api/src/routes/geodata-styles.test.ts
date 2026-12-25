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
import { runDeletionJob } from "../lib/account-jobs.js";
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

describe("styles — limites du partage", () => {
  it("un compte partage vingt styles au plus ; arrêter un partage rend la place", async () => {
    const a = await compte("st-g@example.com");
    const crees: { id: string }[] = [];
    for (let i = 0; i < 22; i++) crees.push((await a.post(`${API}/styles`).send({ nom: `Style ${i}`, style })).body);
    const partager = (i: number, revisionAttendue: number, partage = true) => a.patch(`${API}/styles/${crees[i]!.id}`).send({ revisionAttendue, partage });
    for (let i = 0; i < 19; i++) expect((await partager(i, 1)).status).toBe(200);
    // Deux demandes en même temps pour la dernière place : une seule passe.
    const ensemble = await Promise.all([partager(19, 1), partager(20, 1)]);
    expect(ensemble.map((r) => r.status).sort()).toEqual([200, 409]);
    const refus = await partager(21, 1);
    expect([refus.status, refus.body.error, refus.body.limite]).toEqual([409, "limite_partages", 20]);
    // Un style déjà partagé se modifie encore ; une place rendue sert au suivant.
    expect((await partager(0, 2)).status).toBe(200);
    expect((await partager(0, 3, false)).status).toBe(200);
    expect((await partager(21, 1)).status).toBe(200);
  });

  it("nom public : ni invisible, ni à sens d'écriture forcé ; une recherche avec un caractère nul répond", async () => {
    const a = await compte("st-h@example.com");
    for (const nom of ["\u200b", "\u200d", "Bois\u202egpj", "Bois\u2028x"]) expect((await a.post(`${API}/styles`).send({ nom, style })).status, JSON.stringify(nom)).toBe(400);
    for (const nom of ["منطقة خضراء", "Zone 1 (à revoir)"]) expect((await a.post(`${API}/styles`).send({ nom, style })).status).toBe(201);
    expect((await a.get(`${API}/styles?q=%00`)).status).toBe(200);
  });

  it("compte supprimé : partage arrêté dès la demande, rendu si elle est annulée ; style et miniature effacés avec le compte", async () => {
    const [a, b] = [await compte("st-i@example.com"), await compte("st-j@example.com")];
    const s = (await a.post(`${API}/styles`).send({ nom: "À suivre", style })).body;
    expect((await a.patch(`${API}/styles/${s.id}`).send({ revisionAttendue: 1, partage: true })).status).toBe(200);
    const copie = (await b.post(`${API}/styles`).send({ nom: "Copie", style })).body;
    const jpeg = `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]).toString("base64")}`;
    const carte = (await a.post(`${API}/cartes`).send({ nom: "Vue", composition: COMPOSITION_INITIALE, miniature: jpeg })).body;
    const lus = async () => [(await b.get(`${API}/styles/${s.id}`)).status, (await b.get(`${API}/styles`)).body.partages.length];
    const demande = (quand: string | null) => pool.query("UPDATE users SET deletion_requested_at = $1 WHERE email = 'st-i@example.com'", [quand]);
    expect(await lus()).toEqual([200, 1]);
    await demande(new Date().toISOString());
    expect(await lus()).toEqual([404, 0]);
    await demande(null);
    expect(await lus()).toEqual([200, 1]);
    await demande(new Date(Date.now() - 40 * 24 * 3_600_000).toISOString());
    expect(await runDeletionJob()).toMatchObject({ anonymised: 1 });
    expect(await lus()).toEqual([404, 0]);
    expect((await pool.query("SELECT id FROM geodata_styles")).rows).toEqual([{ id: copie.id }]);
    expect((await pool.query("SELECT miniature FROM geodata_cartes WHERE id = $1", [carte.id])).rows).toEqual([{ miniature: null }]);
  });

  it("un administrateur GeoData retire un partage, pas un autre compte ; l'auteur garde son style, qui ne se partage plus", async () => {
    const [a, b, admin] = [await compte("st-k@example.com"), await compte("st-l@example.com"), await compte("st-m@example.com")];
    await pool.query("INSERT INTO geodata_roles (user_id, role) SELECT id, 'administrateur' FROM users WHERE email = 'st-m@example.com'");
    const s = (await a.post(`${API}/styles`).send({ nom: "À retirer", style })).body, prive = (await a.post(`${API}/styles`).send({ nom: "Privé", style })).body;
    await a.patch(`${API}/styles/${s.id}`).send({ revisionAttendue: 1, partage: true });
    expect((await b.get(`${API}/styles`)).body.moderation).toBe(false);
    const vu = (await admin.get(`${API}/styles`)).body;
    expect(vu.moderation).toBe(true);
    expect(JSON.stringify(vu)).not.toMatch(/st-k|compte/);
    for (const c of [a, b]) expect((await c.delete(`${API}/styles/${s.id}/partage`)).status).toBe(403);
    // Un style privé répond comme un style absent.
    const [r1, r2] = [await admin.delete(`${API}/styles/${prive.id}/partage`), await admin.delete(`${API}/styles/${randomUUID()}/partage`)];
    expect([r1.status, r1.body]).toEqual([404, r2.body]);
    expect((await admin.delete(`${API}/styles/${s.id}/partage`)).status).toBe(204);
    expect((await b.get(`${API}/styles/${s.id}`)).status).toBe(404);
    const garde = (await a.get(`${API}/styles/${s.id}`)).body;
    expect(garde).toMatchObject({ nom: "À retirer", partageLe: null, revision: 3 });
    expect(garde.retireLe).toBeTruthy();
    const refus = await a.patch(`${API}/styles/${s.id}`).send({ revisionAttendue: 3, partage: true });
    expect([refus.status, refus.body.error]).toEqual([409, "partage_retire"]);
    expect((await a.patch(`${API}/styles/${s.id}`).send({ revisionAttendue: 3, nom: "Gardé" })).status).toBe(200);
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
