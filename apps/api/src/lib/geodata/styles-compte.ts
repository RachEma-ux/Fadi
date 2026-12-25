import { sql } from "drizzle-orm";
import type { Tx } from "../admin-eligibility.js";

/**
 * Suppression d'un compte : ses styles partent avec lui, partagés compris, comme les miniatures de ses vues. La ligne du
 * compte est anonymisée et non supprimée : la clé étrangère ne suffit pas. Une carte ou une copie garde ses couleurs.
 */
export async function effacerStylesDuCompte(tx: Tx, compteId: string): Promise<void> {
  await tx.execute(sql`DELETE FROM geodata_styles WHERE compte_id = ${compteId}`);
  await tx.execute(sql`UPDATE geodata_cartes SET miniature = NULL WHERE proprietaire_id = ${compteId} AND miniature IS NOT NULL`);
}
