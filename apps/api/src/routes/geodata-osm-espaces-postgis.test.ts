/** GEO-OSM · cache par espace, sur la base PostGIS créée, migrée et attestée par le job API DB-3. */
import { afterAll, describe, it } from "vitest";
import { pool } from "../db/client.js";
import { scenariosOsmEspaces } from "./geodata-osm-espaces-postgis.scenarios.js";

afterAll(async () => { await pool.end(); });

describe("GeoData — cache OpenStreetMap par espace (GEO-OSM)", () => {
  for (const { nom, executer } of scenariosOsmEspaces) {
    it(nom, () => executer(pool), 120_000);
  }
});
