/** Depuis la racine, avec le rôle d'import : node --import tsx apps/api/src/db/geodata-gde-catalogue.ts */
import { readFile } from "node:fs/promises";
import { archiverCatalogue } from "../lib/geodata/catalogue-reference.js";
import { pool } from "./client.js";

try {
  const fichier = new URL("../../../../docs/workstreams/moteur-3d/GDE-L09-0-SOURCES.tsv", import.meta.url);
  const archive = await archiverCatalogue(pool, await readFile(fichier));
  console.log(archive.empreinte, archive.familles.length, "familles archivées");
} finally {
  await pool.end();
}
