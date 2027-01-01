/** Route complète, sessions réelles et PostgreSQL migré (DB-3). */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { sha256Hex } from "../lib/security/tokens.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";

const app = createApp();
const adresse = "/sandbox/preferences/profils-impression";
const plateau = (nom = "Atelier / Étalon", x = 200) => ({ nom, plateauMm: [x, 180, 120], echelle: 20, seuilMm: 0.6 });
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

async function compte(email: string) {
  const client = request.agent(app);
  expect((await inscrire(client, email, "correct-horse-battery")).status).toBe(201);
  const r = await client.get("/sandbox/preferences");
  expect(r.status).toBe(200);
  const id: string = r.body.compte;
  expect(id).toBeTruthy();
  return { client, id, enTete: encodeURIComponent(id) };
}

describe("Profils de plateau Planche du compte", () => {
  it("lit depuis PostgreSQL, remplace le seul profil au même nom normalisé et supprime par ce nom", async () => {
    const a = await compte("plateaux-a@example.com");
    const get = () => a.client.get(adresse).set("X-Fadi-Compte-Affiche", a.enTete);
    expect((await get()).body).toEqual({ compte: a.id, profils: [] });
    expect((await get()).headers["cache-control"]).toBe("private, no-store");
    const put = (p: unknown) => a.client.put(adresse).set("X-Fadi-Compte-Affiche", a.enTete).send(p as object);
    expect((await put(plateau())).status).toBe(200);
    expect((await put(plateau("Autre"))).status).toBe(200);
    const change = plateau("ATELIER / E\u0301TALON", 201);
    expect((await put(change)).status).toBe(200);
    expect((await get()).body.profils).toEqual([plateau(change.nom.normalize("NFC"), 201), plateau("Autre")]);
    expect((await a.client.delete(adresse).set("X-Fadi-Compte-Affiche", a.enTete).query({ nom: "atelier / étalon" })).status).toBe(200);
    expect((await get()).body.profils).toEqual([plateau("Autre")]);
  });

  it("refuse le hors-compte, la session périmée et les corps invalides sans toucher aux données", async () => {
    expect((await request(app).get(adresse)).status).toBe(401);
    const a = await compte("plateaux-b@example.com");
    const b = await compte("plateaux-c@example.com");
    const put = (p: unknown) => a.client.put(adresse).set("X-Fadi-Compte-Affiche", a.enTete).send(p as object);
    for (const p of [plateau(""), plateau("x".repeat(61)), plateau("nul\0"), plateau("x", 0), { ...plateau(), seuilMm: "0.6" }, { ...plateau(), proprietaire_id: b.id }]) {
      expect((await put(p)).status).toBe(400);
    }
    expect((await put(plateau("..."))).status).toBe(200);
    expect((await a.client.get(adresse).set("X-Fadi-Compte-Affiche", b.enTete)).status).toBe(409);
    expect((await a.client.put(adresse).set("X-Fadi-Compte-Affiche", b.enTete).send(plateau("Intrus"))).status).toBe(409);
    expect((await b.client.get(adresse).set("X-Fadi-Compte-Affiche", b.enTete)).body.profils).toEqual([]);
    expect((await b.client.delete(adresse).set("X-Fadi-Compte-Affiche", b.enTete).query({ nom: "..." })).status).toBe(200);
    expect((await a.client.get(adresse).set("X-Fadi-Compte-Affiche", a.enTete)).body.profils).toEqual([plateau("...")]);
  });

  it("accepte une écriture telle que la page l'envoie, avec l'empreinte du compte en plus du compte affiché", async () => {
    const a = await compte("plateaux-e@example.com");
    const envoi = (id: string) => a.client.put(adresse).set("X-Fadi-Compte", sha256Hex(id)).set("X-Fadi-Compte-Affiche", a.enTete).send(plateau());
    expect((await envoi(a.id)).status).toBe(200);
    expect((await envoi("autre")).body.error).toBe("compte_change");
  });

  it("conserve les écritures concurrentes et ne franchit pas vingt profils même entre deux onglets", async () => {
    const a = await compte("plateaux-d@example.com");
    const put = (nom: string, x = 200) => a.client.put(adresse).set("X-Fadi-Compte-Affiche", a.enTete).send(plateau(nom, x));
    for (const r of await Promise.all(Array.from({ length: 19 }, (_, n) => put("Profil " + n)))) expect(r.status).toBe(200);
    const derniers = await Promise.all([put("Vingtième A"), put("Vingtième B")]);
    expect(derniers.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(derniers.find((r) => r.status === 409)?.body.error).toBe("trop_de_profils");
    expect((await put("PROFIL 0", 300)).status).toBe(200);
    const r = await a.client.get(adresse).set("X-Fadi-Compte-Affiche", a.enTete);
    expect(r.body.profils).toHaveLength(20);
    expect(r.body.profils).toContainEqual(plateau("PROFIL 0", 300));
  });
});
