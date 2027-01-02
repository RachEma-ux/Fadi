/**
 * QA-29 (Studio 05) : envoyer les mesures d'une publication figée à une étude économique de Studio 06.
 *
 *   GET  /studio05/api/studies/:id/publications/:pid/envois → { envois, anterieur, destinations, revisions, contenu, couchePersonnelle }
 *   POST /studio05/api/studies/:id/publications/:pid/envois { requestId, etude } → 201 reçu ; 200 même reçu si déjà envoyé
 *
 * Le navigateur n'envoie que des références : les valeurs sont relues dans la publication figée. La destination est une
 * étude économique du même compte, rattachée au même projet (les études des deux Studios ne sont visibles que de leur
 * auteur). Envoyer demande le droit d'export sur le projet, relu dans la transaction. Règle des couches (coordinateur,
 * 22.12.2026) : une couche personnelle « export autorisé, partage refusé » se mesure et ses mesures partent, parce que
 * l'auteur les envoie lui-même et que la couche reste privée ; « export refusé » ou droit illisible est un refus.
 * Studio 04 ne reçoit encore rien ; 00 et 01 reçoivent l'étude à consulter (`analyse-sites-remises.ts`).
 */
import { Router } from "express";
import { z } from "zod";
import { canonique } from "@parcours/domain-model";
import { clientIp } from "../lib/audit.js";
import { erreur, introuvable, requete, transaction, type Executeur } from "../lib/geodata/acces.js";
import { contenuEnvoye } from "../lib/studio05-mesures-recues.js";
import { requireAuth } from "../middleware/require-auth.js";
import { droitsCourantsPublication05, empreinteSha256, lirePublication05, projetPermis05, tracer05 } from "./analyse-sites-publications.js";

const idValide = (id: string) => /^[1-9]\d{0,17}$/.test(id);

export const studio05EnvoisRouter = Router();
studio05EnvoisRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});
studio05EnvoisRouter.use(requireAuth);

const MESSAGES = {
  source_reference_unavailable: "Une source de la publication n’autorise plus l’export : ses mesures ne partent pas.",
  recit_reference_unavailable: "Une carte de la publication ne se relit plus : ses mesures ne partent pas.",
  no_measure: "Cette publication ne porte aucune mesure à envoyer.",
  destination_not_accessible: "L’étude économique choisie n’est pas une de vos études de ce projet.",
} as const;

type LigneEnvoi = { id: string; etude06_id: string; envoye_le: string; mesures: number; empreinte: string };
const recu = (l: LigneEnvoi, publication: string, revision: number) => ({
  id: String(l.id), publication, revision, etude: String(l.etude06_id), envoyeLe: l.envoye_le, mesures: l.mesures, empreinte: l.empreinte,
});

/** Publication de l'étude du compte, sur un projet qu'il lit encore ; `null` sinon. */
export async function publicationDuCompte(ex: Executeur | undefined, id: string, pid: string, utilisateur: string, verrou: boolean) {
  if (!idValide(id) || !idValide(pid)) return null;
  const [e] = await requete<{ projet_id: string | null }>(verrou
    ? "SELECT projet_id FROM studio05_etudes WHERE id = $1 AND utilisateur_id = $2 AND NOT archivee FOR SHARE"
    : "SELECT projet_id FROM studio05_etudes WHERE id = $1 AND utilisateur_id = $2 AND NOT archivee", [id, utilisateur], ex);
  const lu = e?.projet_id ? await lirePublication05(pid, ex) : null;
  return lu && String(lu.ligne.etude_id) === id && lu.ligne.projet_id === e!.projet_id ? lu : null;
}

studio05EnvoisRouter.get("/:id/publications/:pid/envois", async (req, res) => {
  const { id, pid } = req.params;
  const utilisateur = req.user!.id;
  const r = await transaction(async (ex) => {
    const lu = await publicationDuCompte(ex, id, pid, utilisateur, false);
    if (!lu || !await projetPermis05(lu.ligne.projet_id, utilisateur, "read", ex)) return null;
    const envois = await requete<LigneEnvoi>(
      "SELECT id, etude06_id, envoye_le, mesures, empreinte FROM studio05_envois WHERE publication_id = $1 ORDER BY id DESC", [pid], ex);
    // Dernier envoi d'une publication plus ancienne de la même étude : l'écran dit qu'une révision n'est pas encore partie.
    const [anterieur] = await requete<LigneEnvoi & { publication_id: string; revision: number }>(`
      SELECT n.id, n.publication_id, p.revision, n.etude06_id, n.envoye_le, n.mesures, n.empreinte
        FROM studio05_envois n JOIN studio05_publications p ON p.id = n.publication_id
       WHERE p.etude_id = $1 AND p.id < $2::bigint ORDER BY n.id DESC LIMIT 1`, [id, pid], ex);
    const destinations = await requete<{ id: string; question: string }>(`
      SELECT e.id, v.document->>'question' AS question
        FROM studio06_etudes e JOIN studio06_etudes_versions v ON v.etude_id = e.id AND v.revision = e.revision
       WHERE e.utilisateur_id = $1 AND e.projet_id = $2 AND NOT e.archivee ORDER BY e.id DESC`, [utilisateur, lu.ligne.projet_id], ex);
    // Révision la plus récente que chaque étude du projet a reçue de cette étude de site : l'écran avertit si elles diffèrent.
    const revisions = await requete<{ etude: string; revision: number }>(`
      SELECT DISTINCT ON (n.etude06_id) n.etude06_id AS etude, p.revision
        FROM studio05_envois n JOIN studio05_publications p ON p.id = n.publication_id
       WHERE p.etude_id = $1 AND n.etude06_id = ANY($2::bigint[]) ORDER BY n.etude06_id DESC, p.id DESC`, [id, destinations.map((d) => d.id)], ex);
    const motif = await droitsCourantsPublication05(ex, utilisateur, lu.publication, "relire");
    const contenu = contenuEnvoye(pid, lu.publication);
    const couches = (lu.publication.rapport.resultats ?? []).flatMap((x) => x.sources.map((s) => s.id));
    const [personnelle] = couches.length === 0 ? [] : await requete(
      "SELECT 1 FROM geodata_versions WHERE id = ANY($1::text[]) AND espace_id IS NOT NULL LIMIT 1", [couches], ex);
    return {
      envois: envois.map((l) => recu(l, pid, lu.publication.etudeRevision)),
      anterieur: anterieur ? recu(anterieur, String(anterieur.publication_id), anterieur.revision) : null,
      destinations: destinations.map((d) => ({ id: String(d.id), question: d.question })),
      revisions: revisions.map((r) => ({ etude: String(r.etude), revision: r.revision })),
      export: await projetPermis05(lu.ligne.projet_id, utilisateur, "export", ex),
      // Ce que l'envoi transmettrait, exactement ; rien si un droit manque.
      contenu: motif ? null : contenu,
      motif: motif ?? (contenu.mesures.length === 0 ? "no_measure" as const : null),
      couchePersonnelle: personnelle !== undefined,
    };
  });
  if (!r) return introuvable(res);
  res.json(r);
});

const envoi = z.strictObject({ requestId: z.uuid(), etude: z.string().regex(/^[1-9]\d{0,17}$/) });

studio05EnvoisRouter.post("/:id/publications/:pid/envois", async (req, res) => {
  const { id, pid } = req.params;
  const entree = envoi.safeParse(req.body);
  if (!entree.success) return erreur(res, 400, "invalid_input", "Demande d’envoi invalide.");
  const utilisateur = req.user!.id;
  const { requestId, etude } = entree.data;
  const r = await transaction(async (ex) => {
    // Verrou partagé des deux études : un archivage concurrent attend la fin de l'envoi.
    const lu = await publicationDuCompte(ex, id, pid, utilisateur, true);
    if (!lu || !await projetPermis05(lu.ligne.projet_id, utilisateur, "read", ex)) return { statut: 404 as const };
    if (!await projetPermis05(lu.ligne.projet_id, utilisateur, "export", ex)) return { statut: 403 as const };
    const [destination] = await requete(
      "SELECT 1 FROM studio06_etudes WHERE id = $1 AND utilisateur_id = $2 AND projet_id = $3 AND NOT archivee FOR SHARE",
      [etude, utilisateur, lu.ligne.projet_id], ex);
    if (!destination) return { statut: 422 as const, code: "destination_not_accessible" as const };
    const motif = await droitsCourantsPublication05(ex, utilisateur, lu.publication, "relire");
    if (motif) return { statut: 422 as const, code: motif };
    const contenu = contenuEnvoye(pid, lu.publication);
    if (contenu.mesures.length === 0) return { statut: 422 as const, code: "no_measure" as const };
    const [n] = await requete<LigneEnvoi>(`
      INSERT INTO studio05_envois (publication_id, etude06_id, projet_id, requete_id, empreinte, mesures)
      VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING RETURNING id, etude06_id, envoye_le, mesures, empreinte`,
    [pid, etude, lu.ligne.projet_id, requestId, empreinteSha256(canonique(contenu)), contenu.mesures.length], ex);
    const revision = lu.publication.etudeRevision;
    if (!n) {
      // Déjà envoyée à cette étude : le même reçu. Demande déjà utilisée pour une autre étude : conflit.
      const [deja] = await requete<LigneEnvoi>(
        "SELECT id, etude06_id, envoye_le, mesures, empreinte FROM studio05_envois WHERE publication_id = $1 AND etude06_id = $2", [pid, etude], ex);
      return deja ? { statut: 200 as const, recu: recu(deja, pid, revision) } : { statut: 409 as const };
    }
    await tracer05(ex, {
      actorId: utilisateur, action: "studio05.measures.sent", target: { type: "project", id: lu.ligne.projet_id },
      metadata: { etude: id, publication: pid, destination: etude, envoi: String(n.id) }, ip: clientIp(req),
    });
    return { statut: 201 as const, recu: recu(n, pid, revision) };
  });
  if (r.statut === 404) return introuvable(res);
  if (r.statut === 403) return erreur(res, 403, "export_not_allowed", "Ce compte ne peut pas exporter les données de ce projet.");
  if (r.statut === 409) return erreur(res, 409, "request_conflict", "Cette demande d’envoi a déjà été utilisée pour une autre étude.");
  if (r.statut === 422) return erreur(res, 422, r.code, MESSAGES[r.code]);
  res.status(r.statut).json(r.recu);
});
