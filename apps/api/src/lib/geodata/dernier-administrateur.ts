import { sql } from "drizzle-orm";
import type { PoolClient } from "pg";
import type { Tx } from "../admin-eligibility.js";

/** Refus rendu quand le geste ôterait le dernier administrateur GeoData sans que la personne en ait été avertie. */
export const REFUS_DERNIER_ADMINISTRATEUR = {
  error: "geodata_last_admin",
  message: "Ce compte est maintenant le dernier administrateur GeoData. Relisez l'avertissement, puis confirmez de nouveau.",
} as const;

/** La demande dit-elle que l'avertissement a été montré ? Seul le booléen vrai compte. */
export const avertissementMontre = (corps: unknown): boolean => (corps as { geodataLastAdminConfirmed?: unknown } | null | undefined)?.geodataLastAdminConfirmed === true;

/**
 * Dernier administrateur GeoData, relu dans la transaction qui suspend ou supprime le compte. Les rôles sont verrouillés
 * d'abord, dans l'ordre des retraits de rôle (`retirerRole`) : de deux gestes simultanés, le second attend le premier.
 */
export async function dernierAdministrateurAuMomentDecrire(tx: Tx, userId: string): Promise<boolean> {
  await tx.execute(sql`SELECT user_id FROM geodata_roles WHERE role = 'administrateur' ORDER BY user_id FOR UPDATE`);
  const { rows: [r] } = await tx.execute<{ dernier: boolean }>(sql`SELECT coalesce(bool_or(r.user_id = ${userId}) AND count(*) = 1, false) AS dernier
       FROM geodata_roles r JOIN users u ON u.id = r.user_id WHERE r.role = 'administrateur' AND u.status = 'active' AND u.deletion_requested_at IS NULL`);
  return r?.dernier === true;
}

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
