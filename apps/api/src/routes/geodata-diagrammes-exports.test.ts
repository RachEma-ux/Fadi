/** GDE-L05 (T04) sur la base PostGIS créée, migrée et attestée par le job API DB-3. */
import { afterAll, describe, it } from "vitest";
import { pool } from "../db/client.js";
import { scenariosExports } from "./geodata-diagrammes-exports.scenarios.js";

afterAll(async () => { await pool.end(); });

describe("GeoData — exports du diagramme (GDE-L05)", () => {
  for (const { nom, executer } of scenariosExports) {
    it(nom, () => executer(pool));
  }
});
