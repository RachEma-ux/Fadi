/** ASP-L11 : reçus de scénarios sur la base créée, migrée et attestée par le job API DB-3. */
import { afterAll, beforeEach, describe, it } from "vitest";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { scenariosRecus } from "../testing/analyse-sites-scenarios-postgres.scenarios.js";

const TABLES = ["users", "sessions", "projects"] as const;
beforeEach(async () => { await resetTestDatabase(pool, [...TABLES]); });
afterAll(async () => {
  try { await resetTestDatabase(pool, [...TABLES]); } finally { await pool.end(); }
});

describe("Studio 05 — reçus de scénarios sur PostgreSQL (ASP-L11)", () => {
  for (const { nom, executer } of scenariosRecus) it(nom, () => executer(pool), 60_000);
});
