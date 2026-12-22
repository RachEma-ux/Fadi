import type { RoleGeoData } from "@parcours/geodata-model";
import { journal, requete, type Executeur } from "./acces.js";

/**
 * Rôles GeoData donnés et retirés par l'administration (B7-2). Chaque geste porte un motif et laisse sa trace dans la
 * même transaction. GeoData garde toujours un administrateur dont le compte est actif : sans lui, plus personne ne pourrait donner un rôle.
 */
export const motifRole = (m: unknown): string | null => {
  const t = typeof m === "string" ? m.trim() : "";
  return t.length >= 10 && t.length <= 500 ? t : null;
};

export async function donnerRole(c: Executeur, g: { acteur: string; userId: string; role: RoleGeoData; motif: string }): Promise<"donne" | "deja"> {
  const lignes = await requete(`INSERT INTO geodata_roles (user_id, role, attribue_par) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING user_id`, [g.userId, g.role, g.acteur], c);
  if (!lignes.length) return "deja";
  await journal(g.acteur, "role.attribue", g.userId, "succes", { role: g.role, motif: g.motif }, c);
  return "donne";
}

/**
 * À appeler dans une transaction. Le verrou porte sur toutes les lignes « administrateur » : de deux retraits simultanés,
 * le second attend le premier, relit ce qui reste et refuse s'il ne resterait personne.
 */
export async function retirerRole(c: Executeur, g: { acteur: string; userId: string; role: RoleGeoData; motif: string }): Promise<"retire" | "absent" | "dernier-administrateur"> {
  if (g.role === "administrateur") {
    const admins = await requete<{ user_id: string; actif: boolean }>(`SELECT r.user_id, (u.status = 'active' AND u.deletion_requested_at IS NULL) AS actif FROM geodata_roles r JOIN users u ON u.id = r.user_id
      WHERE r.role = 'administrateur' ORDER BY r.user_id FOR UPDATE OF r`, [], c);
    if (!admins.some((a) => a.user_id === g.userId)) return "absent";
    if (!admins.some((a) => a.actif && a.user_id !== g.userId)) {
      await journal(g.acteur, "role.retrait_refuse", g.userId, "refus", { role: g.role, motif: g.motif, raison: "dernier-administrateur" }, c);
      return "dernier-administrateur";
    }
  }
  const lignes = await requete(`DELETE FROM geodata_roles WHERE user_id = $1 AND role = $2 RETURNING user_id`, [g.userId, g.role], c);
  if (!lignes.length) return "absent";
  await journal(g.acteur, "role.retire", g.userId, "succes", { role: g.role, motif: g.motif }, c);
  return "retire";
}
