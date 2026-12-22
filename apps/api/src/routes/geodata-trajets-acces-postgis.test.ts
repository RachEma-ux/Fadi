/** ASP-L08 (relecture, P2) : requêtes des trajets Studio 05 sur la base PostGIS créée, migrée et attestée par le job API DB-3. */
import { afterAll, describe, it } from "vitest";
import { pool } from "../db/client.js";
import { scenariosTrajets } from "./geodata-trajets-acces-postgis.scenarios.js";

afterAll(async () => { await pool.end(); });

describe("GeoData — trajets Studio 05 sur PostGIS (ASP-L08)", () => {
  for (const { nom, executer } of scenariosTrajets) {
    it(nom, () => executer(pool));
  }
});
