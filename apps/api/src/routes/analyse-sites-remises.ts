/**
 * Studio 05 : remettre une publication figée à une Planche du compte (00), à un dessin (01) ou à un dossier de conception
 * (04) du même projet, pour consultation seulement. Partent le nom de l'étude, sa question, la révision, la date et le lien : aucune mesure, aucune
 * forme, aucune position. Le destinataire ne change pas.
 *
 *   GET  /studio05/api/studies/:id/publications/:pid/remises → { remises, anterieures, destinations, export, motif }
 *   POST /studio05/api/studies/:id/publications/:pid/remises { requestId, producteur, destination } → 201 ; 200 si déjà remise
 *   POST /studio05/api/studies/:id/remises/:rid/retrait      → 200 { id, retireeLe } ; dessin ou dossier du projet : ferme
 *        toutes les remises de l'étude vers ce destinataire, quelle que soit leur révision
 *
 * Remettre demande le droit d'export sur le projet et, pour un dessin ou un dossier, de pouvoir le modifier ; tout est relu dans la
 * transaction. Le retrait ne demande que d'être l'auteur de l'étude : il ne fait que fermer ce qu'il avait montré.
 */
import { Router } from "express";
import { z } from "zod";
import { clientIp } from "../lib/audit.js";
import { erreur, introuvable, requete, transaction, type Executeur } from "../lib/geodata/acces.js";
import { requireAuth } from "../middleware/require-auth.js";
import { publicationDuCompte } from "./analyse-sites-envois.js";
import { droitsCourantsPublication05, projetPermis05, tracer05 } from "./analyse-sites-publications.js";

const idValide = (id: string) => /^[1-9]\d{0,17}$/.test(id);

export const studio05RemisesRouter = Router();
studio05RemisesRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});
studio05RemisesRouter.use(requireAuth);

const MESSAGES = {
  source_reference_unavailable: "Une source de la publication n’autorise plus la consultation ou l’export : rien ne part.",
  recit_reference_unavailable: "Une carte de la publication ne se relit plus : rien ne part.",
  destination_not_accessible: "Le destinataire choisi n’est pas une de vos Planches, ou un dessin ou un dossier modifiable de ce projet.",
} as const;

type Producteur = "00" | "01" | "04";
interface DuProjet { id: string; nom: string; etude: string; etudeNom: string }
interface LigneRemise {
  id: string; publication_id: string; revision: number; producteur: Producteur; destination: string; nom: string; etude_nom: string | null; dessin_id: string | null;
  envoyee_le: string; retiree_le: string | null; revisions: number;
}
const recu = (l: LigneRemise) => ({
  id: String(l.id), publication: String(l.publication_id), revision: l.revision, producteur: l.producteur,
  destination: { id: l.destination, nom: l.nom, etude: l.dessin_id, etudeNom: l.etude_nom }, envoyeeLe: l.envoyee_le, retireeLe: l.retiree_le, revisionsRemises: l.revisions,
});
/** Reçus d'une étude, avec le nom courant de leur destinataire et le nombre de révisions qu'il a encore reçues ; l'appelant a déjà contrôlé l'étude et le projet. */
const REMISES = `
  SELECT r.id, r.publication_id, p.revision, r.producteur, coalesce(r.planche_id, r.variante_id, r.dossier_id) AS destination,
         coalesce(b.nom, v.name, d.title) AS nom, s.name AS etude_nom, s.id AS dessin_id, r.envoyee_le, r.retiree_le,
         (SELECT count(DISTINCT q.revision)::int FROM studio05_remises y JOIN studio05_publications q ON q.id = y.publication_id
           WHERE q.etude_id = p.etude_id AND y.producteur = r.producteur AND y.retiree_le IS NULL
             AND coalesce(y.planche_id, y.variante_id, y.dossier_id) = coalesce(r.planche_id, r.variante_id, r.dossier_id)) AS revisions
    FROM studio05_remises r JOIN studio05_publications p ON p.id = r.publication_id
    LEFT JOIN sandbox_planches b ON b.proprietaire_id = r.proprietaire_id AND b.id = r.planche_id
    LEFT JOIN studio_variants v ON v.id = r.variante_id
    LEFT JOIN studio_dossiers d ON d.id = r.dossier_id
    LEFT JOIN studio_studies s ON s.id = coalesce(v.study_id, d.study_id)`;

studio05RemisesRouter.get("/:id/publications/:pid/remises", async (req, res) => {
  const { id, pid } = req.params;
  const utilisateur = req.user!.id;
  const r = await transaction(async (ex) => {
    const lu = await publicationDuCompte(ex, id, pid, utilisateur, false);
    if (!lu || !await projetPermis05(lu.ligne.projet_id, utilisateur, "read", ex)) return null;
    const remises = await requete<LigneRemise>(`${REMISES} WHERE r.publication_id = $1 ORDER BY r.id DESC`, [pid], ex);
    // Dernière remise vivante d'une publication plus ancienne, pour chaque destinataire.
    const anterieures = await requete<LigneRemise>(`
      SELECT DISTINCT ON (x.producteur, x.destination) x.* FROM (${REMISES}
        WHERE p.etude_id = $1 AND p.id < $2::bigint AND r.retiree_le IS NULL) x
       ORDER BY x.producteur, x.destination, x.id DESC`, [id, pid], ex);
    const exporte = await projetPermis05(lu.ligne.projet_id, utilisateur, "export", ex);
    const planches = await requete<{ id: string; nom: string }>(
      "SELECT id, nom FROM sandbox_planches WHERE proprietaire_id = $1 ORDER BY modifie_le DESC, id", [utilisateur], ex);
    const ecrit = await projetPermis05(lu.ligne.projet_id, utilisateur, "write", ex);
    const dossiers = !ecrit ? [] : await requete<DuProjet>(`
      SELECT d.id, d.title AS nom, s.id AS etude, s.name AS "etudeNom" FROM studio_dossiers d JOIN studio_studies s ON s.id = d.study_id
       WHERE s.project_id = $1 AND s.archived_at IS NULL ORDER BY s.name, d.created_at, d.id`, [lu.ligne.projet_id], ex);
    const dessins = !ecrit ? [] : await requete<DuProjet>(`
      SELECT v.id, v.name AS nom, s.id AS etude, s.name AS "etudeNom" FROM studio_variants v JOIN studio_studies s ON s.id = v.study_id
       WHERE s.project_id = $1 AND s.archived_at IS NULL AND v.archived_at IS NULL ORDER BY s.name, v.created_at, v.id`, [lu.ligne.projet_id], ex);
    return {
      remises: remises.map(recu), anterieures: anterieures.map(recu),
      destinations: { "00": planches.map((p) => ({ ...p, etude: null, etudeNom: null })), "01": dessins, "04": dossiers },
      export: exporte, motif: await droitsCourantsPublication05(ex, utilisateur, lu.publication, "transmettre"),
    };
  });
  if (!r) return introuvable(res);
  res.json(r);
});

const demande = z.strictObject({ requestId: z.uuid(), producteur: z.enum(["00", "01", "04"]), destination: z.string().min(1).max(200) });

/** Destinataire permis, sous verrou partagé : il ne peut plus être supprimé ni archivé avant la fin de la remise. */
async function destinataire(ex: Executeur, producteur: Producteur, id: string, projet: string, utilisateur: string): Promise<boolean> {
  const lignes = producteur === "00"
    ? await requete("SELECT 1 FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2 FOR SHARE", [utilisateur, id], ex)
    : await projetPermis05(projet, utilisateur, "write", ex as Parameters<typeof projetPermis05>[3])
      ? await requete(producteur === "01"
        ? `SELECT 1 FROM studio_variants v JOIN studio_studies s ON s.id = v.study_id
            WHERE v.id = $1 AND s.project_id = $2 AND s.archived_at IS NULL AND v.archived_at IS NULL FOR SHARE OF v, s`
        : `SELECT 1 FROM studio_dossiers d JOIN studio_studies s ON s.id = d.study_id
            WHERE d.id = $1 AND s.project_id = $2 AND s.archived_at IS NULL FOR SHARE OF d, s`, [id, projet], ex)
      : [];
  return lignes.length === 1;
}

studio05RemisesRouter.post("/:id/publications/:pid/remises", async (req, res) => {
  const { id, pid } = req.params;
  const entree = demande.safeParse(req.body);
  if (!entree.success) return erreur(res, 400, "invalid_input", "Demande de remise invalide.");
  const utilisateur = req.user!.id;
  const { requestId, producteur, destination } = entree.data;
  const r = await transaction(async (ex) => {
    const lu = await publicationDuCompte(ex, id, pid, utilisateur, true);
    if (!lu || !await projetPermis05(lu.ligne.projet_id, utilisateur, "read", ex)) return { statut: 404 as const };
    if (!await projetPermis05(lu.ligne.projet_id, utilisateur, "export", ex)) return { statut: 403 as const };
    if (!await destinataire(ex, producteur, destination, lu.ligne.projet_id, utilisateur)) return { statut: 422 as const, code: "destination_not_accessible" as const };
    const motif = await droitsCourantsPublication05(ex, utilisateur, lu.publication, "transmettre");
    if (motif) return { statut: 422 as const, code: motif };
    const [n] = await requete<{ id: string }>(`
      INSERT INTO studio05_remises (publication_id, producteur, proprietaire_id, planche_id, variante_id, dossier_id, requete_id)
      VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING RETURNING id`,
    [pid, producteur, producteur === "00" ? utilisateur : null, ...(["00", "01", "04"] as const).map((p) => p === producteur ? destination : null), requestId], ex);
    const [ligne] = await requete<LigneRemise>(`${REMISES}
      WHERE r.publication_id = $1 AND r.producteur = $2 AND coalesce(r.planche_id, r.variante_id, r.dossier_id) = $3 AND r.retiree_le IS NULL`, [pid, producteur, destination], ex);
    // Déjà remise à ce destinataire : le même reçu. Demande déjà utilisée pour un autre : conflit.
    if (!n) return ligne ? { statut: 200 as const, recu: recu(ligne) } : { statut: 409 as const };
    await tracer05(ex, {
      actorId: utilisateur, action: "studio05.study.sent", target: { type: "project", id: lu.ligne.projet_id },
      metadata: { etude: id, publication: pid, producteur, remise: String(n.id) }, ip: clientIp(req),
    });
    return { statut: 201 as const, recu: recu(ligne!) };
  });
  if (r.statut === 404) return introuvable(res);
  if (r.statut === 403) return erreur(res, 403, "export_not_allowed", "Ce compte ne peut pas exporter les données de ce projet.");
  if (r.statut === 409) return erreur(res, 409, "request_conflict", "Cette demande de remise a déjà été utilisée.");
  if (r.statut === 422) return erreur(res, 422, r.code, MESSAGES[r.code]);
  res.status(r.statut).json(r.recu);
});

studio05RemisesRouter.post("/:id/remises/:rid/retrait", async (req, res) => {
  const { id, rid } = req.params;
  if (!idValide(id) || !idValide(rid)) return introuvable(res);
  const utilisateur = req.user!.id;
  const r = await transaction(async (ex) => {
    // L'étude sous verrou : aucune autre remise ne part vers ce destinataire pendant le retrait.
    const [l] = await requete<{ projet_id: string; variante_id: string | null; dossier_id: string | null }>(`
      SELECT p.projet_id, r.variante_id, r.dossier_id FROM studio05_remises r
        JOIN studio05_publications p ON p.id = r.publication_id JOIN studio05_etudes e ON e.id = p.etude_id
       WHERE r.id = $1 AND e.id = $2 AND e.utilisateur_id = $3 AND r.producteur IN ('01', '04') FOR UPDATE OF e`, [rid, id, utilisateur], ex);
    if (!l) return null;
    const fermees = await requete<{ id: string; publication_id: string }>(`
      UPDATE studio05_remises r SET retiree_le = now() FROM studio05_publications p
       WHERE p.id = r.publication_id AND p.etude_id = $1 AND r.variante_id IS NOT DISTINCT FROM $2 AND r.dossier_id IS NOT DISTINCT FROM $3
         AND r.producteur <> '00' AND r.retiree_le IS NULL
      RETURNING r.id, r.publication_id`, [id, l.variante_id, l.dossier_id], ex);
    for (const f of fermees) {
      await tracer05(ex, {
        actorId: utilisateur, action: "studio05.study.withdrawn", target: { type: "project", id: l.projet_id },
        metadata: { etude: id, publication: String(f.publication_id), remise: String(f.id) }, ip: clientIp(req),
      });
    }
    const [n] = await requete<{ retiree_le: string }>("SELECT retiree_le FROM studio05_remises WHERE id = $1", [rid], ex);
    return n!.retiree_le;
  });
  if (!r) return introuvable(res);
  res.json({ id: rid, retireeLe: r });
});
