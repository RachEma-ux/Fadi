/** E21 · versions de la synthèse d'une zone contre PostgreSQL (DB-3) : figées, privées, révision et clé de demande. */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";
import { syntheseVide } from "@parcours/geodata-model";

const app = createApp();
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

const S = "/geodata/api/syntheses";
const contenu = (periode = "") => { const s = syntheseVide({ a: "A", b: "B", c: "C" }); return { ...s, demande: { ...s.demande, periode } }; };
async function compte(email: string) {
  const client = request.agent(app);
  expect((await inscrire(client, email, "correct-horse-battery")).status).toBe(201);
  const z = await client.post("/geodata/api/decoupages/zones").send({ nom: "Zone", forme: { type: "Polygon", coordinates: [[[0, 0], [0.001, 0], [0.001, 0.001], [0, 0.001], [0, 0]]] } });
  expect(z.status).toBe(201);
  return { client, zone: { zoneId: z.body.zoneId as string, revision: z.body.revision as number } };
}

describe("GeoData — synthèse d'une zone", () => {
  it("ajoute des versions figées, refuse une base dépassée et rouvre une ancienne version", async () => {
    const { client, zone } = await compte("syn-a@example.com");
    expect((await client.get(S).query(zone)).body).toEqual({ courante: null, versions: [], catalogue: [] });
    expect((await client.post(S).send({ ...zone, base: null, contenu: contenu("un") })).body).toMatchObject({ version: 1 });
    expect((await client.post(S).send({ ...zone, base: 1, contenu: contenu("deux") })).body).toMatchObject({ version: 2 });
    expect((await client.post(S).send({ ...zone, base: 1, contenu: contenu("trois") })).body).toMatchObject({ error: "conflit" });
    const lu = (await client.get(S).query(zone)).body;
    expect(lu.courante).toMatchObject({ version: 2, contenu: contenu("deux") });
    expect(lu.versions.map((v: { version: number }) => v.version)).toEqual([2, 1]);
    expect((await client.get(S).query({ ...zone, version: 1 })).body.courante.contenu).toEqual(contenu("un"));
    expect((await client.get(S).query({ ...zone, version: 9 })).status).toBe(404);
    expect((await client.post(S).send({ ...zone, revision: zone.revision + 1, base: 2, contenu: contenu() })).body).toMatchObject({ error: "zone_changee" });
    expect((await client.post(S).send({ ...zone, base: 2, contenu: { ...contenu(), note: 1 } })).status).toBe(400);
    // Le déclencheur refuse toute reprise ; la base d'essai masque son message (QUERY_FAILED).
    await expect(pool.query("UPDATE geodata_syntheses SET version = 9 WHERE version = 1")).rejects.toThrow(/QUERY_FAILED/);
    await expect(pool.query("DELETE FROM geodata_syntheses")).rejects.toThrow(/QUERY_FAILED/);
    expect((await client.get(S).query(zone)).body.versions.map((v: { version: number }) => v.version)).toEqual([2, 1]);
  });
  it("la même demande rend la même version ; la même clé avec un autre contenu est un conflit", async () => {
    const { client, zone } = await compte("syn-b@example.com");
    const envoyer = (c: unknown) => client.post(S).set("Idempotency-Key", "demande-0001").send({ ...zone, base: null, contenu: c });
    const deux = await Promise.all([envoyer(contenu("un")), envoyer(contenu("un"))]);
    expect(deux.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(deux[0]!.body).toEqual(deux[1]!.body);
    expect((await envoyer(contenu("deux"))).body).toMatchObject({ error: "cle_reutilisee" });
  });
  it("reste invisible aux autres comptes et part avec le compte", async () => {
    const { client, zone } = await compte("syn-c@example.com");
    await client.post(S).send({ ...zone, base: null, contenu: contenu("un") });
    const { client: autre } = await compte("syn-d@example.com");
    expect((await autre.get(S).query(zone)).status).toBe(404);
    expect((await autre.post(S).send({ ...zone, base: null, contenu: contenu() })).status).toBe(404);
    await pool.query("DELETE FROM users WHERE lower(email) = 'syn-c@example.com'");
    expect((await pool.query("SELECT count(*)::int AS n FROM geodata_syntheses")).rows[0].n).toBe(0);
  });
});
