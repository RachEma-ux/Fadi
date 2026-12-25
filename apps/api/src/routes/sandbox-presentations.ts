/**
 * Présentations 3D publiées de la Planche (cas 4, lot C2, volet P, étape 5 « Publier », point 61 ; maquette
 * `analyses/familles/C2-Presentation/maquettes/p5/`).
 *
 * Routes du compte, montées sous `/sandbox/presentations` (compte connecté exigé, 401 sinon) :
 *
 *   GET  /                 → { presentations: [{ jeton, nom, creeLe, echeance, revoqueLe, taille }], organisations } —
 *                            publications du compte, de la plus récente à la plus ancienne (sans le contenu) : toutes
 *                            les actives, et les 200 dernières révoquées ou échues ; `organisations` = organisations
 *                            actives où le compte est membre actif (0 : le lien ne s'ouvre que pour lui) ;
 *   POST /                 { publication, echeance: "AAAA-MM-JJ" | null } → 201 { presentation } — copie figée,
 *                            relue par `controlerPublication` (jamais crue sur parole), jeton aléatoire ; forme fautive
 *                            → 400 invalid_input (champ nommé) ; plus de 40 Mo → 413 ; 50 actives déjà → 409 limite ;
 *   POST /:jeton/revoquer  → { presentation } — révoque (définitif) ; publication d'un autre compte ou inconnue → 404.
 *
 * Lecture, montée sous `/presentation/api` (compte connecté exigé : 401 « connexion » sinon, sans rien dire du lien) :
 *
 *   GET  /:jeton           → { nom, creeLe, publication } pour le propriétaire ou un membre actif d'une organisation
 *                            active dont le propriétaire est aussi membre actif ; révoquée, échue (heure suisse),
 *                            inconnue, d'un compte qui n'est pas actif ou hors des organisations du propriétaire →
 *                            404 { error: "indisponible" }, sans dire lequel. Un autre que le propriétaire la lit sans
 *                            la position du site, comme un lien de consultation (`positionAccordee`) ; une copie dont
 *                            Fadi ne sait pas la retirer est indisponible pour lui. Jamais de lecture publique (point 57 : aucune page publique).
 *
 * Réponses jamais mises en cache ; aucune écriture n'est possible par le lien.
 */
import { randomBytes } from "node:crypto";
import express, { Router, type Response } from "express";
import { FORMAT_PUBLICATION, LIMITE_PUBLICATION, PUBLICATIONS_ACTIVES_MAX, controlerPublication, echeanceValide, taillePublication, type PresentationLue, type PublicationPresentation } from "@parcours/sandbox-planche-model";
import { pool } from "../db/client.js";
import { positionAccordee } from "../lib/position-accordee.js";
import { lireIsole } from "../lib/projet-contenus/lecture-isolee.js";
import { requireAuth } from "../middleware/require-auth.js";

/** Corps JSON : 40 Mo décodés, soit environ 54 Mo en base64, plus la marge des champs. */
export const LIMITE_CORPS_PRESENTATION = "60mb";
const INACTIVES_LISTEES = 200;
const ACTIVE = "revoque_le IS NULL AND (echeance IS NULL OR echeance >= (now() AT TIME ZONE 'Europe/Zurich')::date)";
const JETON = /^[A-Za-z0-9_-]{32}$/;

const prive = (_req: unknown, res: Response, next: () => void) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
};

interface LignePresentation {
  jeton: string;
  nom: string;
  cree_le: Date;
  echeance: string | null;
  revoque_le: Date | null;
  taille: number;
}
const presentation = (l: LignePresentation) => ({ jeton: l.jeton, nom: l.nom, creeLe: l.cree_le.toISOString(), echeance: l.echeance, revoqueLe: l.revoque_le ? l.revoque_le.toISOString() : null, taille: l.taille });
const COLONNES = "jeton, nom, cree_le, to_char(echeance, 'YYYY-MM-DD') AS echeance, revoque_le, taille";

/** Organisations actives où le compte est membre actif. */
const MEMBRE_ACTIF = `SELECT m.organization_id FROM organization_memberships m
  JOIN people p ON p.id = m.person_id
  JOIN organizations o ON o.id = m.organization_id
  WHERE p.user_id = $1 AND m.status = 'active' AND o.status = 'active'`;

export const sandboxPresentationsRouter = Router();
sandboxPresentationsRouter.use(requireAuth);
sandboxPresentationsRouter.use(prive);
sandboxPresentationsRouter.use(express.json({ limit: LIMITE_CORPS_PRESENTATION }));

sandboxPresentationsRouter.get("/", async (req, res) => {
  const id = req.user!.id;
  const r = await pool.query<LignePresentation>(
    `SELECT * FROM (
       (SELECT ${COLONNES} FROM sandbox_presentations WHERE proprietaire_id = $1 AND ${ACTIVE})
       UNION ALL
       (SELECT ${COLONNES} FROM sandbox_presentations WHERE proprietaire_id = $1 AND NOT (${ACTIVE}) ORDER BY cree_le DESC LIMIT ${INACTIVES_LISTEES})
     ) l ORDER BY cree_le DESC`,
    [id],
  );
  const o = await pool.query<{ n: number }>(`SELECT count(DISTINCT organization_id)::int AS n FROM (${MEMBRE_ACTIF}) x`, [id]);
  res.json({ presentations: r.rows.map(presentation), organisations: o.rows[0]?.n ?? 0 });
});

sandboxPresentationsRouter.post("/", async (req, res) => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const invalide = (champ: string, message: string) => void res.status(400).json({ error: "invalid_input", message, champs: [champ] });
  const echeance = b["echeance"] ?? null;
  if (echeance !== null && (typeof echeance !== "string" || !echeanceValide(echeance))) return invalide("echeance", "Échéance : une date AAAA-MM-JJ, ou aucune.");
  const motif = controlerPublication(b["publication"]);
  if (motif === "taille") return void res.status(413).json({ error: "trop_grand", message: `Publication de plus de ${LIMITE_PUBLICATION / (1024 * 1024)} Mo.` });
  if (motif) return invalide(`publication.${motif}`, "Publication illisible.");
  const p = b["publication"] as PublicationPresentation;
  const actives = await pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM sandbox_presentations WHERE proprietaire_id = $1 AND ${ACTIVE}`, [req.user!.id]);
  if ((actives.rows[0]?.n ?? 0) >= PUBLICATIONS_ACTIVES_MAX) return void res.status(409).json({ error: "limite", message: `${PUBLICATIONS_ACTIVES_MAX} publications actives au plus : révoquez-en une.` });
  const jeton = randomBytes(24).toString("base64url");
  const r = await pool.query<LignePresentation>(
    `INSERT INTO sandbox_presentations (jeton, proprietaire_id, nom, scene_complete, scene_allegee, reglages, taille, echeance)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING ${COLONNES}`,
    [jeton, req.user!.id, p.nom.trim(), Buffer.from(p.scenes.complete, "base64"), Buffer.from(p.scenes.allegee, "base64"), JSON.stringify({ ambiance: p.ambiance, sons: p.sons, soleil: p.soleil }), taillePublication(p), echeance],
  );
  res.status(201).json({ presentation: presentation(r.rows[0]!) });
});

sandboxPresentationsRouter.post("/:jeton/revoquer", async (req, res) => {
  const r = await pool.query<LignePresentation>(
    `UPDATE sandbox_presentations SET revoque_le = COALESCE(revoque_le, now()) WHERE jeton = $1 AND proprietaire_id = $2 RETURNING ${COLONNES}`,
    [String(req.params["jeton"]), req.user!.id],
  );
  if (!r.rows[0]) return void res.status(404).json({ error: "not_found", message: "Présentation introuvable." });
  res.json({ presentation: presentation(r.rows[0]) });
});

interface LigneCopie { proprietaire_id: string; nom: string; cree_le: Date; scene_complete: Buffer; scene_allegee: Buffer; reglages: Omit<PublicationPresentation, "format" | "nom" | "scenes"> }
const copieLue = (l: LigneCopie): { nom: string; creeLe: string; publication: PublicationPresentation } => ({
  nom: l.nom,
  creeLe: l.cree_le.toISOString(),
  publication: {
    format: FORMAT_PUBLICATION,
    nom: l.nom,
    scenes: { complete: l.scene_complete.toString("base64"), allegee: l.scene_allegee.toString("base64") },
    ambiance: l.reglages.ambiance,
    sons: l.reglages.sons,
    soleil: l.reglages.soleil,
  },
});

/**
 * Copie encore active d'un compte, telle que rangée ; `null` si elle ne l'est plus. Elle porte la position : elle n'est
 * servie aux membres d'un projet qu'après `presentationSansPosition`.
 */
export async function lirePublicationActive(auteur: string, jeton: string): Promise<(PresentationLue & { creeLe: string }) | null> {
  const r = await pool.query<Omit<LigneCopie, "proprietaire_id">>(
    `SELECT nom, cree_le, scene_complete, scene_allegee, reglages FROM sandbox_presentations
      WHERE jeton = $1 AND proprietaire_id = $2 AND revoque_le IS NULL
        AND (echeance IS NULL OR echeance >= (now() AT TIME ZONE 'Europe/Zurich')::date)`,
    [jeton, auteur],
  );
  const l = r.rows[0];
  return l ? { creeLe: l.cree_le.toISOString(), ...presentationLue(l) } : null;
}
const presentationLue = (l: Omit<LigneCopie, "proprietaire_id">): PresentationLue => ({ nom: l.nom, scenes: { complete: l.scene_complete, allegee: l.scene_allegee }, ambiance: l.reglages.ambiance, sons: l.reglages.sons });

/** Lecture par le lien : compte connecté, puis propriétaire ou membre d'une organisation du propriétaire. */
export const presentationLectureRouter = Router();
presentationLectureRouter.use(prive);
presentationLectureRouter.get("/:jeton", async (req, res) => {
  if (!req.user) return void res.status(401).json({ error: "connexion", message: "Connexion requise." });
  const jeton = String(req.params["jeton"]);
  const indisponible = () => void res.status(404).json({ error: "indisponible", message: "Présentation indisponible." });
  if (!JETON.test(jeton)) return indisponible();
  const r = await pool.query<LigneCopie>(
    `SELECT s.proprietaire_id, s.nom, s.cree_le, s.scene_complete, s.scene_allegee, s.reglages FROM sandbox_presentations s
      WHERE s.jeton = $1 AND ${ACTIVE}
        AND EXISTS (SELECT 1 FROM users u WHERE u.id = s.proprietaire_id AND u.status = 'active' AND u.deletion_requested_at IS NULL)
        AND (s.proprietaire_id = $2 OR EXISTS (
          SELECT 1 FROM (${MEMBRE_ACTIF.replace("$1", () => "s.proprietaire_id")}) proprio
          JOIN (${MEMBRE_ACTIF.replace("$1", () => "$2")}) lecteur ON lecteur.organization_id = proprio.organization_id))`,
    [jeton, req.user.id],
  );
  const l = r.rows[0];
  if (!l) return indisponible();
  res.setHeader("X-Robots-Tag", "noindex");
  // Rien, à la publication, ne demande encore de montrer la position : aucun droit relevé, donc jamais pour un autre compte.
  if (l.proprietaire_id === req.user.id || await positionAccordee(l.proprietaire_id, null)) return void res.json(copieLue(l));
  const issue = await lireIsole(req.user.id, async () => ({ genre: "presentation", publication: presentationLue(l) }), true);
  if (issue?.etat === "indisponible") return void res.status(503).json({ error: "occupe", message: "Réessayez dans un instant." });
  if (issue?.etat !== "lu" || !issue.reponse.ok) return indisponible();
  res.type("json").send(`${JSON.stringify({ nom: l.nom, creeLe: l.cree_le.toISOString() }).slice(0, -1)},"publication":${issue.reponse.copie}}`);
});
