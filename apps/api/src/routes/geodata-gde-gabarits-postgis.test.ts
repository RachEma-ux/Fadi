/** GDE-L04 (T07) sur la base PostGIS créée, migrée et attestée par le job API DB-3 (GDAL installé dans ce job). */
import { afterAll, describe, it } from "vitest";
import { pool } from "../db/client.js";
import { scenariosGabarits } from "./geodata-gde-gabarits-postgis.scenarios.js";

afterAll(async () => { await pool.end(); });

describe("GeoData — gabarits de plan, preuve L02 et terrain (GDE-L04, T07)", () => {
  for (const { nom, executer } of scenariosGabarits) {
    it(nom, () => executer(pool), 180_000);
  }
});
