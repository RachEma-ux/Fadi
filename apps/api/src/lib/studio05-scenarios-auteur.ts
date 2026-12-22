/**
 * ASP-L11 (Studio 05) : auteur de la source d'un reçu de scénario (migration 0125).
 *
 * L'identifiant ne survit pas à l'anonymisation du compte : il est effacé dans la même transaction, seule modification
 * que la garde du reçu admet. Un reçu créé ensuite n'enregistre pas l'identifiant d'un compte déjà anonymisé.
 */
import { sql } from "drizzle-orm";
import type { PoolClient } from "pg";
import { requete } from "./geodata/acces.js";
import type { Tx } from "./step-rows.js";

/** Efface l'identifiant du compte anonymisé dans les reçus, sans toucher à leur source, leur segment ni leur date. */
export async function effacerAuteurScenarios(tx: Pick<Tx, "execute">, compte: string): Promise<void> {
  await tx.execute(sql`UPDATE studio05_scenarios SET auteur_source = NULL WHERE auteur_source = ${compte}`);
}

/**
 * Auteur à inscrire dans un reçu, ou null si son compte est anonymisé. Le compte reste verrouillé jusqu'à la fin de la
 * transaction : l'anonymisation, qui le verrouille en premier, passe entièrement avant ou entièrement après le reçu.
 */
export async function auteurInscriptible(tx: PoolClient, compte: string): Promise<string | null> {
  const [auteur] = await requete<{ id: string }>("SELECT id FROM users WHERE id = $1 AND status <> 'closed' FOR KEY SHARE", [compte], tx);
  return auteur?.id ?? null;
}
