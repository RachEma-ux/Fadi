import type { RoleGeoData } from "@parcours/geodata-model";
import { journal, requete, type Executeur } from "./acces.js";

/**
 * Rôles GeoData donnés et retirés par l'administration (B7-2). Chaque geste porte un motif et laisse sa trace dans la
 * même transaction. GeoData garde toujours un administrateur dont le compte est actif : sans lui, plus personne ne pourrait donner un rôle.
 */
type Geste = { readonly acteur: string; readonly userId: string; readonly role: RoleGeoData; readonly motif: string };

/**
 * L'auteur du geste est-il encore administrateur au moment d'écrire ? La route l'a vérifié avant la transaction ; un
 * retrait validé entre-temps doit l'emporter, sans quoi un compte retiré pourrait se redonner son rôle.
 */
async function auteurAdministrateur(c: Executeur, acteur: string): Promise<boolean> {
  const [a] = await requete<{ actif: boolean }>(`SELECT r.user_id, (u.status = 'active' AND u.deletion_requested_at IS NULL) AS actif FROM geodata_roles r JOIN users u ON u.id = r.user_id
      WHERE r.role = 'administrateur' AND r.user_id = $1 FOR SHARE OF r, u`, [acteur], c);
  return a?.actif === true;
}

export async function donnerRole(c: Executeur, g: Geste): Promise<"donne" | "deja" | "auteur-sans-role" | "compte-inactif"> {
  if (!await auteurAdministrateur(c, g.acteur)) return "auteur-sans-role";
  // Compte suspendu ou fermé depuis que la route l'a lu : il ne reçoit rien.
  const [compte] = await requete(`SELECT u.id FROM users u WHERE u.id = $1 AND u.status = 'active' AND u.deletion_requested_at IS NULL FOR SHARE`, [g.userId], c);
  if (!compte) return "compte-inactif";
  const lignes = await requete(`INSERT INTO geodata_roles (user_id, role, attribue_par) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING user_id`, [g.userId, g.role, g.acteur], c);
  if (!lignes.length) return "deja";
  await journal(g.acteur, "role.attribue", g.userId, "succes", { role: g.role, motif: g.motif }, c);
  return "donne";
}

/**
 * À appeler dans une transaction. Le verrou porte sur toutes les lignes « administrateur » : de deux retraits simultanés,
 * le second attend le premier, relit ce qui reste et refuse s'il ne resterait personne. Les comptes sont verrouillés en
 * lecture : une suspension ou une suppression en cours est attendue, puis comptée.
 */
export async function retirerRole(c: Executeur, g: Geste): Promise<"retire" | "absent" | "dernier-administrateur" | "auteur-sans-role"> {
  if (g.role === "administrateur") {
    const admins = await requete<{ user_id: string; actif: boolean }>(`SELECT r.user_id, (u.status = 'active' AND u.deletion_requested_at IS NULL) AS actif FROM geodata_roles r JOIN users u ON u.id = r.user_id
      WHERE r.role = 'administrateur' ORDER BY r.user_id FOR UPDATE OF r FOR SHARE OF u`, [], c);
    if (!admins.some((a) => a.user_id === g.userId)) return "absent";
    if (!admins.some((a) => a.actif && a.user_id !== g.userId)) {
      await journal(g.acteur, "role.retrait_refuse", g.userId, "refus", { role: g.role, motif: g.motif, raison: "dernier-administrateur" }, c);
      return "dernier-administrateur";
    }
    if (!admins.some((a) => a.actif && a.user_id === g.acteur)) return "auteur-sans-role";
  } else if (!await auteurAdministrateur(c, g.acteur)) return "auteur-sans-role";
  const lignes = await requete(`DELETE FROM geodata_roles WHERE user_id = $1 AND role = $2 RETURNING user_id`, [g.userId, g.role], c);
  if (!lignes.length) return "absent";
  await journal(g.acteur, "role.retire", g.userId, "succes", { role: g.role, motif: g.motif }, c);
  return "retire";
}
