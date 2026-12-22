/**
 * ECO-L08b-4 (Studio 06) : purge des études économiques rattachées à des projets supprimés (migration 0115).
 *
 * Appelée dans la transaction qui supprime le projet, après la suppression : la garde de l'étude n'admet son effacement
 * qu'une fois le projet disparu. Révisions, sources, publications et décisions K5 partent en cascade.
 * `auteur` limite l'effacement aux études de ce compte.
 */
import { sql } from "drizzle-orm";
import type { Tx } from "./step-rows.js";

export async function purgerEtudesStudio06(tx: Pick<Tx, "execute">, projets: readonly string[], auteur?: string): Promise<void> {
  if (projets.length === 0) return;
  await tx.execute(sql`DELETE FROM studio06_etudes WHERE projet_id IN (${sql.join(projets.map((p) => sql`${p}`), sql`, `)})${auteur === undefined ? sql`` : sql` AND utilisateur_id = ${auteur}`}`);
}
