/**
 * Profils des télémètres laser (cas 4, lot C1, étape 3) — intégration contre PostgreSQL : table livrée vide, profil
 * rangé relu tel quel, compte exigé, profil sans source ou mal formé refusé par la base.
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
});
afterAll(async () => {
  await pool.query("DELETE FROM sandbox_telemetres_profils");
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
    expect(r.body.profils).toEqual([{ id: "essai", fabricant: "Essai", modele: "T1", prefixeNom: "ESSAI", service: SERVICE, caracteristique: CARAC, format: "float32-le", decalage: 0, unite: "m", source: "Documentation d'essai" }]);
  });

  it("profil sans source ou à l'identifiant Bluetooth mal formé : refusé par la base", async () => {
    await expect(inserer(" ")).rejects.toThrow();
    await expect(inserer("Doc", "abc")).rejects.toThrow();
  });
});
