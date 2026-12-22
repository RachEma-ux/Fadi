/**
 * Liens de présentation de provenance non évaluée (P.118 bis, arbitrage du coordinateur sur la revue B). Une publication
 * antérieure à la migration 0122 n'a pas d'identifiant de Planche (son titre, champ libre, ne prouve pas sa
 * provenance) : elle n'est jamais révoquée d'office : elle est signalée ici à l'administrateur de la
 * plateforme, qui la révoque à la main s'il le juge utile. Monté dans `adminRouter`, donc derrière
 * `requirePlatformRole("admin")` : 404 pour tout non-administrateur, double authentification exigée.
 *
 *   GET  /admin/addons/presentations/provenance           { presentations: [{ jeton, nom, creeLe, echeance, taille,
 *                                                         compte: { id, nom, adresse } }], tronquee, limite } — liens
 *                                                         actifs sans planche_id, du plus ancien au plus récent (500 au
 *                                                         plus ; `tronquee` dit qu'il en reste d'autres) ;
 *   POST /admin/addons/presentations/:jeton/revoquer      → { presentation } — révoque (définitif), journalisé
 *                                                         (`admin.presentation.revoked`, cible : le compte
 *                                                         propriétaire ; le jeton n'est jamais écrit au journal) ;
 *                                                         lien inconnu, déjà inactif ou rattaché à une Planche → 404.
 *
 * Aucun contenu de présentation n'est lu (ni scène, ni réglages) : seulement son titre, ses dates et sa taille. La liste
 * n'est jamais conservée hors ligne par le navigateur (clé « presentations-admin » de `NON_PERSISTED_QUERIES`).
 */
import { Router } from "express";
import { sql } from "drizzle-orm";
import { db, pool } from "../../db/client.js";
import { audit, clientIp } from "../../lib/audit.js";

export const PROVENANCE_LISTEE_MAX = 500;
const JETON = /^[A-Za-z0-9_-]{32}$/;

interface Ligne {
  jeton: string;
  nom: string;
  cree_le: Date;
  echeance: string | null;
  taille: number;
  proprietaire_id: string;
  email: string;
  display_name: string | null;
}

export const adminPresentationsRouter = Router();

adminPresentationsRouter.get("/addons/presentations/provenance", async (_req, res) => {
  const r = await pool.query<Ligne>(
    `SELECT s.jeton, s.nom, s.cree_le, to_char(s.echeance, 'YYYY-MM-DD') AS echeance, s.taille, s.proprietaire_id, u.email, u.display_name
       FROM sandbox_presentations s JOIN users u ON u.id = s.proprietaire_id
      WHERE s.planche_id IS NULL
        AND s.revoque_le IS NULL AND (s.echeance IS NULL OR s.echeance >= (now() AT TIME ZONE 'Europe/Zurich')::date)
      ORDER BY s.cree_le, s.jeton LIMIT $1`,
    // Une ligne de plus que la limite : elle dit seulement que la liste est tronquée (revue de B), jamais affichée.
    [PROVENANCE_LISTEE_MAX + 1],
  );
  const tronquee = r.rows.length > PROVENANCE_LISTEE_MAX;
  res.json({
    tronquee, limite: PROVENANCE_LISTEE_MAX,
    presentations: r.rows.slice(0, PROVENANCE_LISTEE_MAX).map((l) => ({
      jeton: l.jeton, nom: l.nom, creeLe: l.cree_le.toISOString(), echeance: l.echeance, taille: l.taille,
      compte: { id: l.proprietaire_id, nom: l.display_name, adresse: l.email },
    })),
  });
});

adminPresentationsRouter.post("/addons/presentations/:jeton/revoquer", async (req, res) => {
  const jeton = String(req.params["jeton"]);
  const introuvable = () => void res.status(404).json({ error: "not_found", message: "Lien introuvable, déjà inactif ou rattaché à une Planche." });
  if (!JETON.test(jeton)) return introuvable();
  const fait = await db.transaction(async (tx) => {
    const r = await tx.execute<{ proprietaire_id: string; nom: string; cree_le: Date; echeance: string | null; revoque_le: Date; taille: number }>(
      // Même filtre que la liste : seul un lien actif de provenance non évaluée se révoque ici.
      sqlRevoquer(jeton),
    );
    const l = r.rows[0];
    if (!l) return null;
    await audit(tx, { actorId: req.user!.id, action: "admin.presentation.revoked", target: { type: "user", id: l.proprietaire_id }, metadata: {}, ip: clientIp(req) });
    return l;
  });
  if (!fait) return introuvable();
  res.json({ presentation: { jeton, nom: fait.nom, creeLe: new Date(fait.cree_le).toISOString(), echeance: fait.echeance, revoqueLe: new Date(fait.revoque_le).toISOString(), taille: fait.taille } });
});

const sqlRevoquer = (jeton: string) => sql`UPDATE sandbox_presentations s SET revoque_le = now()
  WHERE s.jeton = ${jeton} AND s.planche_id IS NULL
    AND s.revoque_le IS NULL AND (s.echeance IS NULL OR s.echeance >= (now() AT TIME ZONE 'Europe/Zurich')::date)
  RETURNING s.proprietaire_id, s.nom, s.cree_le, to_char(s.echeance, 'YYYY-MM-DD') AS echeance, s.revoque_le, s.taille`;
