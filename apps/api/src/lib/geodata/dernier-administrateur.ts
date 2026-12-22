import type { PoolClient } from "pg";

/**
 * Le compte est-il le seul administrateur GeoData encore actif, c'est-à-dire ni suspendu, ni fermé, ni en suppression
 * programmée ? Sert à avertir avant une suspension, une suppression de compte ou un retrait en ligne de commande : ces
 * gestes restent permis, une personne doit pouvoir fermer son compte.
 */
export async function dernierAdministrateurGeoData(ex: Pick<PoolClient, "query">, userId: string): Promise<boolean> {
  const { rows: [r] } = await ex.query<{ dernier: boolean }>(
    `SELECT coalesce(bool_or(r.user_id = $1) AND count(*) = 1, false) AS dernier
       FROM geodata_roles r JOIN users u ON u.id = r.user_id WHERE r.role = 'administrateur' AND u.status = 'active' AND u.deletion_requested_at IS NULL`, [userId]);
  return r?.dernier === true;
}

export const AVERTISSEMENT_LIGNE_DE_COMMANDE = "ATTENTION : ce compte est le dernier administrateur GeoData. Plus personne ne pourra donner de rôle GeoData depuis l'application ; seule cette commande le pourra.";
