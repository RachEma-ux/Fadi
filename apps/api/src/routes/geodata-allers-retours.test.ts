/** E71 : allers-retours par format, sur la base PostGIS créée, migrée et attestée par le job API DB-3 (GDAL requis). */
import { afterAll, describe, it } from "vitest";
import { pool } from "../db/client.js";
import { scenariosAllersRetours } from "./geodata-allers-retours.scenarios.js";

afterAll(async () => { await pool.end(); });

describe("GeoData — allers-retours par format (E71)", () => {
  for (const { nom, executer } of scenariosAllersRetours) it(nom, () => executer(pool), 60_000);
});
