/**
 * BD-9.6 : lecteur des catalogues de données sur le pool de l'API (`fadi_app`, lecture seule sur `catalogues` et
 * `catalogue_versions`). Voir `lib/catalogues.ts`.
 */
import { sql } from "drizzle-orm";
import type { Querier } from "./step-rows.js";
import { pool } from "../db/client.js";
import { CatalogueNonCharge, LecteurCatalogues, type CleCatalogue, type TypesCatalogues } from "./catalogues.js";

export const lecteurCatalogues = new LecteurCatalogues(() => pool);

/** Le catalogue publié ; lève `CatalogueNonCharge` (réponse 503 `catalogue_non_charge`) s'il n'est pas en base. */
export async function catalogue<K extends CleCatalogue>(cle: K, q?: Querier): Promise<TypesCatalogues[K]> {
  if (!q || !("rollback" in q)) return lecteurCatalogues.lire(cle);
  // Une transaction garde son instantané et son client. Elle ne met pas sa lecture dans le cache partagé.
  const { rows } = await q.execute<{ texte: string }>(sql`
    SELECT convert_from(v.fichier, 'UTF8') AS texte
    FROM catalogues c JOIN catalogue_versions v ON v.id = c.version_publiee_id
    WHERE c.cle = ${cle}
  `);
  const texte = rows[0]?.texte;
  if (typeof texte !== "string") throw new CatalogueNonCharge(cle);
  return JSON.parse(texte) as TypesCatalogues[K];
}
