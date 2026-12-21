/** GDE-b D3 (T03) sur la base PostGIS créée, migrée et attestée par le job API DB-3. */
import { afterAll, describe, it } from "vitest";
import { pool } from "../db/client.js";
import { scenariosDiagrammes } from "./geodata-diagrammes.scenarios.js";

afterAll(async () => { await pool.end(); });

describe("GeoData — instantanés de diagramme (GDE-b D3)", () => {
  for (const { nom, executer } of scenariosDiagrammes) {
    it(nom, () => executer(pool));
  }
});
