/** PLA-477 et PLA-478 sur la base PostGIS créée, migrée et attestée par le job API DB-3. */
import { afterAll, describe, it } from "vitest";
import { pool } from "../db/client.js";
import { scenariosBati } from "./geodata-producteurs-bati.scenarios.js";

afterAll(async () => { await pool.end(); });

describe("GeoData — plein et vide, morphologie (PLA-477, PLA-478)", () => {
  for (const { nom, executer } of scenariosBati) it(nom, () => executer(pool));
});
