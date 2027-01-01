/** CPT-034 : deux serveurs réels sur la base créée, migrée et attestée par le job API DB-3. */
import { afterAll, beforeAll, describe, it } from "vitest";
import { pool } from "./client.js";
import { preparerBanc, rangerBanc, scenariosDeuxServeurs } from "./geodata-reference-deux.scenarios.js";

let banc: Awaited<ReturnType<typeof preparerBanc>>;
beforeAll(async () => { banc = await preparerBanc(pool, process.env["TEST_DATABASE_URL"]!); }, 60_000);
afterAll(async () => { try { if (banc) await rangerBanc(banc); } finally { await pool.end(); } });

describe("import automatique GeoData : deux serveurs sur la même base", () => {
  for (const { nom, executer } of scenariosDeuxServeurs) it(nom, () => executer(banc), 120_000);
});
