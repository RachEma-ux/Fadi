/**
 * ECO-L01 (Studio 06) : études économiques autonomes du compte connecté.
 *
 * Le document est contrôlé par le contrat `studio06.etude-economique/1`. Le serveur fixe le
 * responsable (le compte) et le rattachement (autonome) : aucun projet n'est lu ni créé. Les renvois
 * à des sources attendent leurs façades autorisées (ECO-L02) : un document qui en contient est refusé
 * plutôt que stocké sans contrôle d'accès. Chaque révision est immuable (migration 0103).
 */
import { Router, type Response } from "express";
import { z } from "zod";
import { lireEtudeEconomique, type EtudeEconomique } from "@parcours/domain-model";
import { erreur, introuvable, requete, transaction } from "../lib/geodata/acces.js";
import { requireAuth } from "../middleware/require-auth.js";

export const studio06Router = Router();
studio06Router.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});
studio06Router.use(requireAuth);

const revisionPositive = z.int().positive().max(2147483647);
const creation = z.strictObject({ creationId: z.uuid(), etude: z.unknown() });
const modification = z.strictObject({ requestId: z.uuid(), expectedRevision: revisionPositive, etude: z.unknown() });
const revisionChemin = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(revisionPositive);
const idValide = (id: string) => /^[1-9]\d{0,17}$/.test(id);

/** Vrai si le document renvoie à une source, où que ce soit (étude, programme, valeur observée ou sourcée). */
export function contientSource(etude: EtudeEconomique): boolean {
  const valeurSourcee = (v: { etat: string; source?: unknown }) => v.etat === "observee" || v.source !== undefined;
  return etude.sources.length > 0 || etude.scenarios.some((s) =>
    s.programme !== null
    || s.hypotheses.some((h) => valeurSourcee(h.valeur))
    || s.postes.some((p) => (p.valorisation.mode === "unitaire"
      ? [p.valorisation.quantite, p.valorisation.prixUnitaire]
      : [p.valorisation.montant]).some(valeurSourcee)));
}

type Lecture = { ok: true; etude: EtudeEconomique } | { ok: false; statut: 400 | 422; code: string; message: string };

function lireDocument(brut: unknown, utilisateur: string): Lecture {
  const lu = lireEtudeEconomique(brut);
  if (!lu.ok) return { ok: false, statut: 400, code: "invalid_input", message: "Étude économique invalide." };
  if (lu.problemes.length > 0) {
    return { ok: false, statut: 422, code: "inconsistent_study", message: "Les postes de l’étude se contredisent." };
  }
  if (lu.etude.rattachement.type !== "autonome") {
    return { ok: false, statut: 422, code: "attachment_not_available", message: "Seule une étude autonome peut être enregistrée." };
  }
  if (contientSource(lu.etude)) {
    return { ok: false, statut: 422, code: "source_not_connected", message: "Les sources ne sont pas encore raccordées à l’analyse économique." };
  }
  // Le responsable est le compte connecté, jamais une valeur reçue.
  return { ok: true, etude: { ...lu.etude, responsable: utilisateur } };
}

function refuser(res: Response, l: Extract<Lecture, { ok: false }>): void {
  erreur(res, l.statut, l.code, l.message);
}

studio06Router.get("/", async (req, res) => {
  const etudes = await requete(`
    SELECT e.id, e.revision, v.document->>'question' AS question, v.enregistre_le
      FROM studio06_etudes e
      JOIN studio06_etudes_versions v ON v.etude_id = e.id AND v.revision = e.revision
     WHERE e.utilisateur_id = $1 AND NOT e.archivee
     ORDER BY v.enregistre_le DESC, e.id DESC`, [req.user!.id]);
  res.json({ etudes });
});

studio06Router.post("/", async (req, res) => {
  const entree = creation.safeParse(req.body);
  if (!entree.success) return erreur(res, 400, "invalid_input", "Étude économique invalide.");
  const utilisateur = req.user!.id;
  const lu = lireDocument(entree.data.etude, utilisateur);
  if (!lu.ok) return refuser(res, lu);
  const document = JSON.stringify(lu.etude);
  const { creationId } = entree.data;
  const resultat = await transaction(async ex => {
    const [nouvelle] = await requete<{ id: string }>(`
      INSERT INTO studio06_etudes (utilisateur_id, revision, creation_id)
      VALUES ($1, 1, $2) ON CONFLICT (utilisateur_id, creation_id) DO NOTHING RETURNING id`,
    [utilisateur, creationId], ex);
    if (nouvelle) {
      await ex.query(
        "INSERT INTO studio06_etudes_versions (etude_id, revision, requete_id, document) VALUES ($1, 1, $2, $3::jsonb)",
        [nouvelle.id, creationId, document],
      );
      return { statut: 201 as const, id: nouvelle.id, revision: 1 };
    }
    // Rejeu de la même création : même réponse si le document est identique.
    const [rejeu] = await requete<{ id: string; revision: number; identique: boolean }>(`
      SELECT e.id, v.revision, v.document = $3::jsonb AS identique
        FROM studio06_etudes e JOIN studio06_etudes_versions v ON v.etude_id = e.id AND v.requete_id = $2
       WHERE e.utilisateur_id = $1 AND e.creation_id = $2 AND NOT e.archivee`,
    [utilisateur, creationId, document], ex);
    return rejeu?.identique ? { statut: 200 as const, id: rejeu.id, revision: rejeu.revision } : { statut: 409 as const };
  });
  if (resultat.statut === 409) return erreur(res, 409, "revision_conflict", "Cette création a déjà été utilisée.");
  res.status(resultat.statut).json({ id: resultat.id, revision: resultat.revision });
});

async function lireRevision(res: Response, utilisateur: string, id: string, version: string | undefined): Promise<void> {
  if (!idValide(id)) return introuvable(res);
  const demandee = version === undefined ? null : revisionChemin.safeParse(version);
  if (demandee && !demandee.success) return introuvable(res);
  const [ligne] = await requete<{ id: string; revision: number; tete: number; document: unknown; enregistre_le: string }>(`
    SELECT e.id, v.revision, e.revision AS tete, v.document, v.enregistre_le
      FROM studio06_etudes e
      JOIN studio06_etudes_versions v ON v.etude_id = e.id AND v.revision = COALESCE($3::integer, e.revision)
     WHERE e.id = $1 AND e.utilisateur_id = $2 AND NOT e.archivee`,
  [id, utilisateur, demandee?.success ? demandee.data : null]);
  if (!ligne) return introuvable(res);
  const lu = lireEtudeEconomique(ligne.document);
  if (!lu.ok) return erreur(res, 422, "invalid_stored_study", "Étude économique enregistrée invalide.");
  const revisions = await requete<{ revision: number; enregistre_le: string }>(
    "SELECT revision, enregistre_le FROM studio06_etudes_versions WHERE etude_id = $1 ORDER BY revision DESC",
    [ligne.id],
  );
  res.json({ id: ligne.id, revision: ligne.revision, tete: ligne.tete, enregistreLe: ligne.enregistre_le, etude: lu.etude, revisions });
}

studio06Router.get("/:id", async (req, res) => {
  await lireRevision(res, req.user!.id, req.params.id, undefined);
});
studio06Router.get("/:id/versions/:revision", async (req, res) => {
  await lireRevision(res, req.user!.id, req.params.id, req.params.revision);
});

studio06Router.put("/:id", async (req, res) => {
  const { id } = req.params;
  if (!idValide(id)) return introuvable(res);
  const entree = modification.safeParse(req.body);
  if (!entree.success) return erreur(res, 400, "invalid_input", "Étude ou révision invalide.");
  const utilisateur = req.user!.id;
  const lu = lireDocument(entree.data.etude, utilisateur);
  if (!lu.ok) return refuser(res, lu);
  const document = JSON.stringify(lu.etude);
  const { requestId, expectedRevision } = entree.data;
  const resultat = await transaction(async ex => {
    const [tete] = await requete<{ revision: number }>(
      "SELECT revision FROM studio06_etudes WHERE id = $1 AND utilisateur_id = $2 AND NOT archivee FOR UPDATE",
      [id, utilisateur], ex,
    );
    if (!tete) return { statut: 404 as const };
    const [rejeu] = await requete<{ revision: number; identique: boolean }>(
      "SELECT revision, document = $3::jsonb AS identique FROM studio06_etudes_versions WHERE etude_id = $1 AND requete_id = $2",
      [id, requestId, document], ex,
    );
    if (rejeu) {
      return rejeu.identique && rejeu.revision === expectedRevision + 1
        ? { statut: 200 as const, revision: rejeu.revision }
        : { statut: 409 as const, revision: tete.revision };
    }
    if (tete.revision !== expectedRevision || tete.revision === 2147483647) return { statut: 409 as const, revision: tete.revision };
    const revision = tete.revision + 1;
    await ex.query(
      "INSERT INTO studio06_etudes_versions (etude_id, revision, requete_id, document) VALUES ($1, $2, $3, $4::jsonb)",
      [id, revision, requestId, document],
    );
    await ex.query("UPDATE studio06_etudes SET revision = $2 WHERE id = $1", [id, revision]);
    return { statut: 200 as const, revision };
  });
  if (resultat.statut === 404) return introuvable(res);
  if (resultat.statut === 409) {
    return erreur(res, 409, "revision_conflict", "La révision attendue ne correspond plus.", { revision: resultat.revision });
  }
  res.json({ id, revision: resultat.revision });
});

studio06Router.post("/:id/archive", async (req, res) => {
  const { id } = req.params;
  if (!idValide(id)) return introuvable(res);
  const entree = z.strictObject({ expectedRevision: revisionPositive }).safeParse(req.body);
  if (!entree.success) return erreur(res, 400, "invalid_input", "Révision d’étude invalide.");
  const resultat = await transaction(async ex => {
    const [tete] = await requete<{ revision: number; archivee: boolean }>(
      "SELECT revision, archivee FROM studio06_etudes WHERE id = $1 AND utilisateur_id = $2 FOR UPDATE",
      [id, req.user!.id], ex,
    );
    if (!tete) return { statut: 404 as const };
    if (tete.revision !== entree.data.expectedRevision) return { statut: 409 as const, revision: tete.revision };
    if (!tete.archivee) await ex.query("UPDATE studio06_etudes SET archivee = true WHERE id = $1", [id]);
    return { statut: 204 as const };
  });
  if (resultat.statut === 404) return introuvable(res);
  if (resultat.statut === 409) {
    return erreur(res, 409, "revision_conflict", "La révision attendue ne correspond plus.", { revision: resultat.revision });
  }
  res.sendStatus(204);
});
