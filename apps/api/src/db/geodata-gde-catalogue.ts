/** Depuis la racine, avec le rôle d'import : node --import tsx apps/api/src/db/geodata-gde-catalogue.ts */
import { chargerCatalogueLivre } from "../lib/geodata/catalogue-reference.js";
import { pool } from "./client.js";

try {
  const archive = await chargerCatalogueLivre(pool);
  console.log(archive.empreinte, archive.familles.length, "familles archivées");
} finally {
  await pool.end();
}
