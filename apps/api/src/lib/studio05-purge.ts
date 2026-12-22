/**
 * ASP-L14a (Studio 05) : purge des études de site rattachées à des projets supprimés (migration 0116).
 *
 * Appelée dans la transaction qui supprime le projet, après la suppression : la garde de l'étude n'admet son effacement
 * qu'une fois le projet disparu. Révisions, sources, publications et décisions K5 partent en cascade. Une étude non
 * rattachée reste au compte de son auteur.
 * `auteur` limite l'effacement aux études de ce compte.
 */
import { sql } from "drizzle-orm";
import type { Tx } from "./step-rows.js";

export async function purgerEtudesStudio05(tx: Pick<Tx, "execute">, projets: readonly string[], auteur?: string): Promise<void> {
  if (projets.length === 0) return;
  await tx.execute(sql`DELETE FROM studio05_etudes WHERE projet_id IN (${sql.join(projets.map((p) => sql`${p}`), sql`, `)})${auteur === undefined ? sql`` : sql` AND utilisateur_id = ${auteur}`}`);
}
