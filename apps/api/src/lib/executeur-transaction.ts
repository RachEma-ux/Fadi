/**
 * Exécuteur à paramètres positionnels (`$1`, `$2`…) sur une transaction drizzle (ASP-L14d) : les relectures écrites en
 * SQL brut (`requete`, `Executeur`) s'exécutent dans la transaction drizzle de l'appelant, par exemple celle du dossier
 * Portfolio, sans en ouvrir une autre. Chaque paramètre reste lié, jamais interpolé dans le texte ; un tableau est lié
 * comme UN paramètre (`sql.param`), sinon drizzle le développerait en liste (`ANY($1::text[])` deviendrait faux).
 */
import { sql, type SQL } from "drizzle-orm";
import type { PoolClient } from "pg";

export type ExecuteurSql = Pick<PoolClient, "query">;

export function executeurDeTransaction(tx: { execute: (requete: SQL) => Promise<unknown> }): ExecuteurSql {
  return {
    query: async (texte: string, valeurs: unknown[] = []) => {
      const morceaux = texte.split(/\$(\d+)/);
      const parties: SQL[] = morceaux.map((m, i) => (i % 2 === 0 ? sql.raw(m) : sql`${sql.param(valeurs[Number(m) - 1])}`));
      return tx.execute(sql.join(parties, sql``));
    },
  } as unknown as ExecuteurSql;
}
