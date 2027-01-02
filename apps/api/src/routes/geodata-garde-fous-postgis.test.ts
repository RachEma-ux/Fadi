/** E35 · garde-fous de la base et des limites, sur la base PostGIS créée, migrée et attestée par le job API DB-3. */
import { afterAll, describe, it } from "vitest";
import { pool } from "../db/client.js";
import { scenariosGardeFous } from "./geodata-garde-fous-postgis.scenarios.js";

afterAll(async () => { await pool.end(); });

describe("GeoData — garde-fous de la base et des limites (E35)", () => {
  for (const { nom, executer } of scenariosGardeFous) {
    it(nom, () => executer(pool), 120_000);
  }
});
