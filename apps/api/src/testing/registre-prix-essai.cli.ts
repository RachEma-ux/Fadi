/**
 * Charge le registre d'essai des prix dans la base jetable d'une recette (`DATABASE_URL`) :
 * `tsx apps/api/src/testing/registre-prix-essai.cli.ts`. Refusé en production.
 */
import { rmSync } from "node:fs";
import { Pool } from "pg";
import { chargerRegistrePrix, ligneBilanRegistre } from "../lib/geodata/prix/registre.js";
import { dossierPrixEssai } from "./registre-prix-essai.js";

if (process.env["NODE_ENV"] === "production") throw new Error("Registre d'essai des prix : refusé en production.");
if (!process.env["DATABASE_URL"]) throw new Error("DATABASE_URL absente.");
const pool = new Pool({ connectionString: process.env["DATABASE_URL"] });
const dossier = dossierPrixEssai();
const client = await pool.connect();
try {
  await client.query("BEGIN");
  const bilan = await chargerRegistrePrix(client, dossier);
  await client.query("COMMIT");
  console.log(ligneBilanRegistre(bilan));
} catch (e) {
  await client.query("ROLLBACK").catch(() => undefined);
  throw e;
} finally {
  client.release();
  await pool.end();
  rmSync(dossier, { recursive: true, force: true });
}
