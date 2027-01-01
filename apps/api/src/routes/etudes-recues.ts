/**
 * Études de site reçues par une Planche (00), par un dessin (01) ou par un dossier de conception (04) du projet, pour
 * consultation (migrations 0159 et 0180).
 *
 *   GET /sandbox/planches/:id/etudes-recues            → { recues } : Planche du compte
 *   GET /sandbox/planches/:id/etudes-recues/:remise/contours?version=N → contours des variantes, en mètres du dessin
 *   GET /projects/:projectId/etudes-recues/:studyId    → { recues } : dessins et dossiers d'une étude Studio du projet
 *
 * Le nom et la question viennent de la publication figée et ne sortent de la base que pour qui peut les lire : dans un
 * projet, avec le droit d'export, et tant que l'auteur n'a pas retiré sa remise ; dans une Planche, tant que le compte a
 * accès au projet de l'étude. Le lien ne s'ouvre que pour l'auteur, et se ferme si une source n'autorise plus la
 * consultation ou l'export. Tout est relu à chaque lecture.
 */
import { Router } from "express";
import { requete, transaction, type Executeur } from "../lib/geodata/acces.js";
import { lireContoursVariantes } from "../lib/contours-variantes-planche.js";
import { projectOr404 } from "../lib/owned-project.js";
import { requireAuth } from "../middleware/require-auth.js";
import { droitsCourantsPublication05, lirePublication05 } from "./analyse-sites-publications.js";

interface LigneRecue {
  id: string; publication_id: string; etude_id: string; revision: number; envoyee_le: string; retiree_le: string | null;
  auteur: boolean; archivee: boolean; acces: boolean; nom: string | null; question: string | null; variante: string | null; dossier: string | null; dossier_titre: string | null; derniere: number | null;
}

/** `nommee` : condition SQL qui laisse sortir le nom et la question ; les autres lignes ne les portent pas. */
const recues = (nommee: string, acces: string) => `
  SELECT r.id, r.publication_id, p.etude_id, p.revision, r.envoyee_le, r.retiree_le, e.archivee,
         e.utilisateur_id = $1 AS auteur, ${acces} AS acces, v.name AS variante, r.dossier_id AS dossier, d.title AS dossier_titre,
         CASE WHEN ${nommee} THEN p.rapport #>> '{cadre,nom}' END AS nom,
         CASE WHEN ${nommee} THEN p.rapport #>> '{cadre,question}' END AS question,
         CASE WHEN e.utilisateur_id = $1 THEN (SELECT max(n.revision) FROM studio05_publications n
           WHERE n.etude_id = p.etude_id AND n.id > p.id AND NOT EXISTS (SELECT 1 FROM studio05_remises x
             WHERE x.publication_id = n.id AND x.retiree_le IS NULL AND (x.proprietaire_id, x.planche_id) IS NOT DISTINCT FROM (r.proprietaire_id, r.planche_id)
               AND x.variante_id IS NOT DISTINCT FROM r.variante_id AND x.dossier_id IS NOT DISTINCT FROM r.dossier_id)) END AS derniere
    FROM studio05_remises r
    JOIN studio05_publications p ON p.id = r.publication_id
    JOIN studio05_etudes e ON e.id = p.etude_id
    LEFT JOIN project_effective_access a ON a.project_id = p.projet_id AND a.user_id = $1
    LEFT JOIN studio_variants v ON v.id = r.variante_id
    LEFT JOIN studio_dossiers d ON d.id = r.dossier_id`;

async function vue(ex: Executeur, l: LigneRecue) {
  const lu = l.retiree_le ? null : await lirePublication05(String(l.publication_id), ex);
  const suspendue = !l.retiree_le && (!l.acces || !lu || await droitsCourantsPublication05(ex, lu.ligne.auteur_id, lu.publication, "transmettre") !== null);
  return {
    id: String(l.id), revision: l.revision, recueLe: l.envoyee_le, retireeLe: l.retiree_le, variante: l.variante, dossier: l.dossier, dossierTitre: l.dossier_titre,
    nommee: l.nom !== null, nom: l.nom, question: l.question, suspendue, sansAcces: !l.acces, auteur: l.auteur,
    /** Étude à ouvrir : l'auteur seul, lien vivant. */
    etude: l.auteur && l.acces && !l.archivee && !l.retiree_le && !suspendue ? String(l.etude_id) : null,
    revisionPubliee: l.acces && l.derniere !== null && l.derniere > l.revision ? l.derniere : null,
  };
}

const vues = async (ex: Executeur, lignes: readonly LigneRecue[]) => {
  const sortie = [];
  for (const l of lignes) sortie.push(await vue(ex, l));
  return sortie;
};

export const etudesRecuesPlancheRouter = Router();
etudesRecuesPlancheRouter.get("/:id/etudes-recues", requireAuth, async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const compte = req.user!.id;
  const r = await transaction(async (ex) => vues(ex, await requete<LigneRecue>(`${recues("a.user_id IS NOT NULL", "a.user_id IS NOT NULL")}
    WHERE r.proprietaire_id = $1 AND r.planche_id = $2 ORDER BY r.id DESC`, [compte, req.params["id"]!], ex)), "lecture-coherente");
  res.json({ recues: r });
});

/**
 * Contours des variantes de la révision remise, dans le repère de cette Planche telle qu'enregistrée. Pour l'auteur de
 * l'étude, propriétaire de la Planche, tant que le lien est vivant : aucune coordonnée géographique n'en sort.
 */
etudesRecuesPlancheRouter.get("/:id/etudes-recues/:remise/contours", requireAuth, async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const compte = req.user!.id;
  const { id, remise } = req.params as { id: string; remise: string };
  const version = Number(req.query["version"]);
  const introuvable = { statut: 404, corps: { error: "not_found", message: "Étude reçue introuvable." } };
  const r = await transaction(async (ex) => {
    if (!/^[1-9]\d{0,17}$/.test(remise)) return introuvable;
    const [ligne] = await requete<LigneRecue>(`${recues("a.user_id IS NOT NULL", "a.user_id IS NOT NULL")}
      WHERE r.id = $3 AND r.proprietaire_id = $1 AND r.planche_id = $2`, [compte, id, remise], ex);
    const [planche] = await requete<{ version: number; modele: unknown }>("SELECT version, modele FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2", [compte, id], ex);
    if (!ligne || !planche) return introuvable;
    const recue = await vue(ex, ligne);
    if (recue.etude === null) return { statut: 409, corps: { error: "etude_fermee", message: "Cette étude ne s’ouvre plus." } };
    if (planche.version !== version) return { statut: 409, corps: { error: "version", message: "La Planche a changé depuis sa lecture." } };
    const contours = await lireContoursVariantes(ex, compte, recue.etude, recue.revision, planche.modele);
    return { statut: 200, corps: { etudeId: recue.etude, nom: recue.nom, revision: recue.revision, contours } };
  }, "lecture-coherente");
  res.status(r.statut).json(r.corps);
});

export const etudesRecuesProjetRouter = Router({ mergeParams: true });
etudesRecuesProjetRouter.use(requireAuth);
etudesRecuesProjetRouter.get("/:studyId", async (req, res) => {
  const project = await projectOr404(req, res, "read");
  if (!project) return;
  res.setHeader("Cache-Control", "private, no-store");
  const { studyId } = req.params as { studyId: string };
  const r = await transaction(async (ex) => vues(ex, await requete<LigneRecue>(`${recues("coalesce(a.can_export, false) AND (r.retiree_le IS NULL OR e.utilisateur_id = $1)", "true")}
    WHERE coalesce(v.study_id, d.study_id) = $2 AND p.projet_id = $3 ORDER BY r.id DESC`, [req.user!.id, studyId, project.id], ex)), "lecture-coherente");
  res.json({ recues: r });
});
