/**
 * Profils des télémètres laser (cas 4, lot C1, étape 3) — intégration contre PostgreSQL : table livrée vide, profil
 * rangé relu tel quel, compte exigé, profil sans source ou mal formé refusé par la base ; toute marque (28.11.2026) :
 * profil appris ou saisi rangé avec sa source écrite par le serveur, oublié sauf s'il vient du fabricant, services
 * Bluetooth saisis depuis la notice.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";

const app = createApp();
beforeEach(async () => {
  await resetTestDatabase(pool, ["projects", "sessions", "users"]);
  await pool.query("DELETE FROM sandbox_telemetres_profils");
  await pool.query("DELETE FROM sandbox_telemetres_services");
});
afterAll(async () => {
  await pool.query("DELETE FROM sandbox_telemetres_profils");
  await pool.query("DELETE FROM sandbox_telemetres_services");
  await pool.end();
});

const SERVICE = "0000aaaa-0000-1000-8000-00805f9b34fb";
const CARAC = "0000bbbb-0000-1000-8000-00805f9b34fb";
const inserer = (source: string, service = SERVICE) =>
  pool.query(
    "INSERT INTO sandbox_telemetres_profils (id, fabricant, modele, prefixe_nom, service, caracteristique, format, decalage, unite, source) VALUES ('essai', 'Essai', 'T1', 'ESSAI', $1, $2, 'float32-le', 0, 'm', $3)",
    [service, CARAC, source],
  );

describe("Profils des télémètres — /sandbox/telemetres", () => {
  it("compte exigé ; table vide : aucun profil ; profil rangé relu tel quel", async () => {
    expect((await request(app).get("/sandbox/telemetres/profils")).status).toBe(401);
    const a = request.agent(app);
    expect((await inscrire(a, "telemetre@example.com", "correct-horse-battery")).status).toBe(201);
    expect((await a.get("/sandbox/telemetres/profils")).body).toEqual({ profils: [] });
    await inserer("Documentation d'essai");
    const r = await a.get("/sandbox/telemetres/profils");
    expect(r.status).toBe(200);
    expect(r.body.profils).toEqual([{ id: "essai", fabricant: "Essai", modele: "T1", prefixeNom: "ESSAI", service: SERVICE, caracteristique: CARAC, format: "float32-le", decalage: 0, unite: "m", source: "Documentation d'essai", origine: "fabricant" }]);
  });

  it("profil sans source ou à l'identifiant Bluetooth mal formé : refusé par la base", async () => {
    await expect(inserer(" ")).rejects.toThrow();
    await expect(inserer("Doc", "abc")).rejects.toThrow();
  });

  it("profil appris : rangé avec sa source écrite par le serveur ; oublié ; profil du fabricant gardé (403)", async () => {
    const a = request.agent(app);
    expect((await inscrire(a, "telemetre2@example.com", "correct-horse-battery")).status).toBe(201);
    const corps = { modele: "Appareil inconnu", prefixeNom: "LASER-42", service: SERVICE.toUpperCase(), caracteristique: CARAC, format: "uint32-le", decalage: 2, unite: "mm", origine: "appris" };
    const r = await a.post("/sandbox/telemetres/profils").send(corps);
    expect(r.status).toBe(201);
    expect(r.body.profil).toMatchObject({ fabricant: "non renseigné", modele: "Appareil inconnu", prefixeNom: "LASER-42", service: SERVICE, format: "uint32-le", decalage: 2, unite: "mm", origine: "appris" });
    expect(r.body.profil.source).toMatch(/^appris sur l'appareil, le \d{2}\.\d{2}\.\d{4}$/);
    expect((await a.post("/sandbox/telemetres/profils").send({ ...corps, origine: "fabricant" })).status).toBe(400);
    expect((await a.post("/sandbox/telemetres/profils").send({ ...corps, format: "float64" })).status).toBe(400);
    expect((await a.post("/sandbox/telemetres/profils").send({ ...corps, service: "abc" })).status).toBe(400);
    const s = await a.post("/sandbox/telemetres/profils").send({ ...corps, origine: "saisi", format: "texte", decalage: 0 });
    expect(s.body.profil.source).toMatch(/^saisi depuis la notice de l'appareil/);
    expect((await a.get("/sandbox/telemetres/profils")).body.profils).toHaveLength(2);
    expect((await a.delete(`/sandbox/telemetres/profils/${r.body.profil.id}`)).status).toBe(204);
    expect((await a.delete(`/sandbox/telemetres/profils/${r.body.profil.id}`)).status).toBe(404);
    await inserer("Documentation d'essai");
    expect((await a.delete("/sandbox/telemetres/profils/essai")).status).toBe(403);
    expect((await a.get("/sandbox/telemetres/profils")).body.profils.map((p: { origine: string }) => p.origine).sort()).toEqual(["fabricant", "saisi"]);
  });

  it("services Bluetooth : liste vide, service saisi depuis la notice, identifiant incomplet refusé", async () => {
    expect((await request(app).get("/sandbox/telemetres/services")).status).toBe(401);
    const a = request.agent(app);
    expect((await inscrire(a, "telemetre3@example.com", "correct-horse-battery")).status).toBe(201);
    expect((await a.get("/sandbox/telemetres/services")).body).toEqual({ services: [] });
    expect((await a.post("/sandbox/telemetres/services").send({ service: "ffe0" })).status).toBe(400);
    const r = await a.post("/sandbox/telemetres/services").send({ service: ` ${SERVICE.toUpperCase()} ` });
    expect(r.status).toBe(201);
    expect(r.body.service).toBe(SERVICE);
    expect(r.body.source).toMatch(/^saisi depuis la notice d'un appareil/);
    expect((await a.post("/sandbox/telemetres/services").send({ service: SERVICE })).status).toBe(201);
    expect((await a.get("/sandbox/telemetres/services")).body.services).toEqual([{ service: SERVICE, source: r.body.source }]);
  });
});
