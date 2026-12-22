/**
 * Dessiner à plusieurs — lectures partagées par les routes des sessions de dessin et par leur canal : droit d'une
 * personne dans une session (ouverte, participante, accès au projet ; dessiner exige aussi le droit d'écrire au
 * projet), participants avec leur nom.
 */
import { pool } from "../db/client.js";
import { accessAllows, loadProjectAccess } from "./owned-project.js";
import { nomsDe } from "./temps-reel-sessions.js";
import type { DroitDessin, ParticipantDessin } from "./dessin-protocole.js";

/** Droit d'une personne dans une session (ouverte, participante, accès au projet) ; sinon null. Utilisé par le canal. */
export async function droitDansSession(sessionId: string, userId: string): Promise<DroitDessin | null> {
  const r = await pool.query<{ projet_id: string; droit: DroitDessin }>(
    `SELECT s.projet_id, p.droit FROM sandbox_sessions_dessin s JOIN sandbox_sessions_dessin_participants p ON p.session_id = s.id
      WHERE s.id = $1 AND p.user_id = $2 AND s.statut = 'ouverte'`, [sessionId, userId]);
  const l = r.rows[0];
  if (!l) return null;
  const a = await loadProjectAccess(l.projet_id, userId);
  // Le dessin d'une session porte la position du terrain, et ses opérations ne s'en séparent pas : elle demande l'export.
  if (!a || !accessAllows(a, "comment") || !accessAllows(a, "export")) return null;
  return l.droit === "dessine" && accessAllows(a, "write") ? "dessine" : "lecture";
}

/** Participants enregistrés d'une session, avec leur nom (l'état « connecté » vient du canal). */
export async function participantsDe(sessionId: string): Promise<Omit<ParticipantDessin, "connecte">[]> {
  const r = await pool.query<{ user_id: string; droit: DroitDessin; hote_id: string; parti: boolean }>(
    `SELECT p.user_id, p.droit, s.hote_id, p.user_id = s.hote_id AND session_dessin_sans_hote(s.projet_id, s.hote_id) AS parti FROM sandbox_sessions_dessin_participants p JOIN sandbox_sessions_dessin s ON s.id = p.session_id
      WHERE p.session_id = $1 ORDER BY p.ajoute_le, p.user_id`, [sessionId]);
  const noms = await nomsDe(r.rows.map((l) => l.user_id));
  return r.rows.map((l) => ({ userId: l.user_id, nom: noms.get(l.user_id) ?? "", droit: l.droit, hote: l.user_id === l.hote_id, ...(l.parti ? { parti: true as const } : {}) }));
}

