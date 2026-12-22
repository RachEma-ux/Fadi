/** L02-R sur la base PostGIS créée, migrée et attestée par le job API DB-3. */
import { afterAll, describe, it } from "vitest";
import { pool } from "../db/client.js";
import { scenariosDecoupage } from "./geodata-gde-decoupage-postgis.scenarios.js";

afterAll(async () => { await pool.end(); });

describe("GeoData — découpage analytique PostGIS (L02-R)", () => {
  for (const { nom, executer } of scenariosDecoupage) {
    it(nom, () => executer(pool));
  }
});
