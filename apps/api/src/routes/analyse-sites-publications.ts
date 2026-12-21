/**
 * ASP-L14 (Studio 05) : rattachement d'une étude de site à un projet (L14a, migration 0116).
 *
 * Décision de Roch (21.12.2026), reprise de Studio 06 : une étude de site ne se publie pour un projet et ne se
 * transmet au Parcours qu'une fois rattachée à ce projet. Le rattachement ne change pas le propriétaire de l'étude :
 * seul son auteur la modifie, comme avant (`analyse-sites-etudes.ts`). Il désigne le projet pour lequel ses révisions
 * seront publiées, et les droits de ce projet sont relus à chaque geste de publication ou de remise.
 *
 *   GET /studio05/api/studies/:id/rattachement   → { projet, lecture, ecriture, diffusion }
 *   PUT /studio05/api/studies/:id/rattachement   { projectId } → 200 { projet }
 *   POST /studio05/api/studies/:id/publications  { requestId, revision, conclusion, limites } → 201 { id, empreinte }
 *   GET  /studio05/api/studies/:id/publications  → { publications }
 *   GET  /studio05/api/studies/:id/publications/:pid → publication figée, relue sous les droits courants
 *
 * Le rattachement se pose une fois, par le propriétaire de l'étude, avec le droit d'écriture sur le projet relu dans
 * la transaction ; un rattachement identique est rejoué en 200, un autre projet est refusé (409 attachment_immutable).
 *
 * L14b, publication figée (migration 0117). Publier une révision, c'est l'exporter vers le projet : le propriétaire de
 * l'étude rattachée, avec le droit d'écriture sur le projet, publie une révision que la route d'export servirait
 * telle quelle (déclarations résolues, sources et contexte autorisés pour l'export, relus dans la transaction). Le
 * rapport est composé par le modèle depuis la révision scellée seulement (`composerRapportSite`), puis enregistré avec
 * l'empreinte SHA-256 de son contenu canonique. La même demande est rejouée en 200 ; une demande réutilisée pour autre
 * chose est refusée (409). À chaque lecture, l'empreinte est revérifiée et les droits courants relus (QA-28) : le
 * lecteur doit encore lire le projet, et chaque source doit encore être autorisée à l'export pour le compte de
 * l'auteur ; sinon la publication n'est plus servie (422 source_reference_unavailable), sans être modifiée.
 */
import { createHash } from "node:crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import { Router } from "express";
import type { PoolClient } from "pg";
import { z } from "zod";
import {
  composerRapportSite, contenuCanoniqueSite, lireConfigurationStudio05, publierRapportSite,
  type PublicationSite, type RevisionEtude,
} from "@parcours/domain-model";
import { pool } from "../db/client.js";
import * as schemaDb from "../db/schema.js";
import { audit, clientIp } from "../lib/audit.js";
import { erreur, introuvable, requete, transaction, type Executeur } from "../lib/geodata/acces.js";
import { resoudreContexteStudio05 } from "../lib/studio05-contexte.js";
import { accessAllows, loadProjectAccess, type ProjectNeed } from "../lib/owned-project.js";
import { requireAuth } from "../middleware/require-auth.js";
import { declarationsResolues, selectionDeConfiguration, verifierSources } from "./analyse-sites-etudes.js";

const idValide = (id: string) => /^[1-9]\d{0,17}$/.test(id);

/** Droit du compte sur le projet, relu dans la transaction de l'appelant quand `client` est fourni. */
export async function projetPermis05(projet: string, utilisateur: string, besoin: ProjectNeed, client?: PoolClient): Promise<boolean> {
  const acces = await loadProjectAccess(projet, utilisateur, client ? drizzle(client, { schema: schemaDb }) : undefined);
  return acces !== null && accessAllows(acces, besoin);
}

/** Journal d'administration dans la transaction de l'appelant. */
export async function tracer05(client: PoolClient, entree: Parameters<typeof audit>[1]): Promise<void> {
  await audit(drizzle(client, { schema: schemaDb }), entree);
}

export const studio05PublicationsRouter = Router();
studio05PublicationsRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});
studio05PublicationsRouter.use(requireAuth);

const rattachement = z.strictObject({ projectId: z.string().trim().min(1).max(200) });

studio05PublicationsRouter.get("/:id/rattachement", async (req, res) => {
  const { id } = req.params;
  if (!idValide(id)) return introuvable(res);
  const utilisateur = req.user!.id;
  const [e] = await requete<{ projet_id: string | null }>(
    "SELECT projet_id FROM studio05_etudes WHERE id = $1 AND utilisateur_id = $2 AND NOT archivee", [id, utilisateur]);
  if (!e) return introuvable(res);
  if (e.projet_id === null) return res.json({ projet: null, lecture: false, ecriture: false, diffusion: false });
  // Le projet n'est nommé qu'à un compte qui le lit encore : sinon, l'étude reste rattachée mais le projet est masqué.
  const lecture = await projetPermis05(e.projet_id, utilisateur, "read");
  res.json({
    projet: lecture ? e.projet_id : null, rattachee: true, lecture,
    ecriture: lecture && await projetPermis05(e.projet_id, utilisateur, "write"),
    diffusion: lecture && await projetPermis05(e.projet_id, utilisateur, "publish"),
  });
});

studio05PublicationsRouter.put("/:id/rattachement", async (req, res) => {
  const { id } = req.params;
  if (!idValide(id)) return introuvable(res);
  const entree = rattachement.safeParse(req.body);
  if (!entree.success) return erreur(res, 400, "invalid_input", "Projet de rattachement invalide.");
  const utilisateur = req.user!.id;
  const projet = entree.data.projectId;
  const r = await transaction(async (ex) => {
    const [e] = await requete<{ projet_id: string | null; revision: number }>(
      "SELECT projet_id, revision FROM studio05_etudes WHERE id = $1 AND utilisateur_id = $2 AND NOT archivee FOR UPDATE",
      [id, utilisateur], ex);
    if (!e) return { statut: 404 as const };
    if (e.projet_id !== null) return e.projet_id === projet ? { statut: 200 as const } : { statut: 409 as const };
    if (!await projetPermis05(projet, utilisateur, "write", ex)) return { statut: 422 as const };
    await ex.query("UPDATE studio05_etudes SET projet_id = $2 WHERE id = $1", [id, projet]);
    await tracer05(ex, {
      actorId: utilisateur, action: "studio05.study.attached", target: { type: "project", id: projet },
      metadata: { etude: id, revision: e.revision }, ip: clientIp(req),
    });
    return { statut: 200 as const };
  });
  if (r.statut === 404) return introuvable(res);
  if (r.statut === 409) return erreur(res, 409, "attachment_immutable", "Une étude rattachée à un projet le reste.");
  if (r.statut === 422) return erreur(res, 422, "project_not_accessible", "Le projet de rattachement n’est pas modifiable par ce compte.");
  res.json({ projet });
});

// L14b : publication figée.

export const empreinteSha256 = (contenu: string) => createHash("sha256").update(contenu).digest("hex");

type LignePublication = {
  id: string; etude_id: string; revision: number; projet_id: string; empreinte: string; rapport: unknown;
  publie_le: string; auteur_id: string;
};

/** Publication relue et revérifiée sur son empreinte ; `null` si absente ou altérée. */
export async function lirePublication05(publication: string, ex?: Executeur):
  Promise<{ ligne: LignePublication; publication: PublicationSite } | null> {
  const [l] = await requete<LignePublication>(`
    SELECT p.id, p.etude_id, p.revision, p.projet_id, p.empreinte, p.rapport, p.publie_le, e.utilisateur_id AS auteur_id
      FROM studio05_publications p JOIN studio05_etudes e ON e.id = p.etude_id
     WHERE p.id = $1`, [publication], ex);
  if (!l) return null;
  const fige = publierRapportSite(l.rapport, l.empreinte, empreinteSha256);
  if (!fige.ok || fige.publication.etude !== String(l.etude_id) || fige.publication.projet !== l.projet_id
    || fige.publication.etudeRevision !== l.revision) return null;
  return { ligne: l, publication: fige.publication };
}

/**
 * Droits courants d'une publication (QA-28) : chaque source encore autorisée à l'export pour le compte de l'auteur.
 * Le contexte du site est figé dans le rapport : il n'est pas relu (le site peut avoir évolué depuis).
 */
export async function sourcesEncoreAutorisees(ex: Executeur, auteur: string, p: PublicationSite): Promise<boolean> {
  const sources: RevisionEtude[] = p.rapport.sources.map((s) => ({ id: s.id, revision: s.empreinte }));
  return verifierSources(ex, auteur, sources, "export");
}

const publication = z.strictObject({
  requestId: z.uuid(),
  revision: z.int().positive().max(2147483647),
  conclusion: z.string().max(2000).nullable(),
  limites: z.array(z.string().max(2000)).max(20).default([]),
});

type LigneRevision = { configuration: unknown; sources: RevisionEtude[] };

const MESSAGES_PUBLICATION = {
  study_not_attached: "L’étude doit être rattachée à un projet pour être publiée.",
  project_not_accessible: "Le projet de rattachement n’est pas modifiable par ce compte.",
  source_reference_unavailable: "Une référence de source n’est pas qualifiée pour cet usage.",
  invalid_stored_configuration: "Configuration d’étude enregistrée invalide.",
} as const;

studio05PublicationsRouter.post("/:id/publications", async (req, res) => {
  const { id } = req.params;
  if (!idValide(id)) return introuvable(res);
  const entree = publication.safeParse(req.body);
  if (!entree.success) return erreur(res, 400, "invalid_input", "Demande de publication invalide.");
  const utilisateur = req.user!.id;
  const saisie = entree.data;
  const r = await transaction(async (ex) => {
    // Verrou partagé de l'étude : un archivage concurrent attend la fin de la publication.
    const [e] = await requete<{ projet_id: string | null }>(
      "SELECT projet_id FROM studio05_etudes WHERE id = $1 AND utilisateur_id = $2 AND NOT archivee FOR SHARE", [id, utilisateur], ex);
    if (!e) return { statut: 404 as const };
    if (e.projet_id === null) return { statut: 422 as const, code: "study_not_attached" as const };
    if (!await projetPermis05(e.projet_id, utilisateur, "write", ex)) return { statut: 422 as const, code: "project_not_accessible" as const };
    const [v] = await requete<LigneRevision>(`
      SELECT v.configuration, COALESCE((
        SELECT jsonb_agg(jsonb_build_object('id', s.version_id, 'revision', s.empreinte) ORDER BY s.position)
          FROM studio05_etudes_sources s WHERE s.etude_id = v.etude_id AND s.revision = v.revision
      ), '[]'::jsonb) AS sources
        FROM studio05_etudes_versions v WHERE v.etude_id = $1 AND v.revision = $2`, [id, saisie.revision], ex);
    if (!v) return { statut: 404 as const };
    let configuration;
    try {
      configuration = lireConfigurationStudio05(v.configuration);
    } catch {
      return { statut: 422 as const, code: "invalid_stored_configuration" as const };
    }
    // Mêmes contrôles que l'export de la révision : déclarations résolues, sources et contexte autorisés à l'export.
    if (!declarationsResolues({ configuration, sources: v.sources }) || !await verifierSources(ex, utilisateur, v.sources, "export")) {
      return { statut: 422 as const, code: "source_reference_unavailable" as const };
    }
    const selection = selectionDeConfiguration(configuration);
    if (selection && !await resoudreContexteStudio05(ex, utilisateur, selection, "export")) {
      return { statut: 422 as const, code: "source_reference_unavailable" as const };
    }
    const compose = composerRapportSite(
      { etude: id, etudeRevision: saisie.revision, projet: e.projet_id, configuration, sources: v.sources },
      { conclusion: saisie.conclusion, limites: saisie.limites },
    );
    if (!compose.ok) return { statut: 422 as const, code: compose.refus };
    const empreinte = empreinteSha256(contenuCanoniqueSite(compose.rapport));
    const [n] = await requete<{ id: string }>(`
      INSERT INTO studio05_publications (etude_id, revision, projet_id, requete_id, empreinte, rapport)
      VALUES ($1, $2, $3, $4, $5, $6::jsonb) ON CONFLICT (etude_id, requete_id) DO NOTHING RETURNING id`,
    [id, saisie.revision, e.projet_id, saisie.requestId, empreinte, JSON.stringify(compose.rapport)], ex);
    if (!n) {
      const [rejeu] = await requete<{ id: string; revision: number; empreinte: string }>(
        "SELECT id, revision, empreinte FROM studio05_publications WHERE etude_id = $1 AND requete_id = $2", [id, saisie.requestId], ex);
      return rejeu && rejeu.revision === saisie.revision && rejeu.empreinte === empreinte
        ? { statut: 200 as const, id: String(rejeu.id), empreinte } : { statut: 409 as const };
    }
    await tracer05(ex, {
      actorId: utilisateur, action: "studio05.publication.created", target: { type: "project", id: e.projet_id },
      metadata: { etude: id, revision: saisie.revision, publication: String(n.id), empreinte }, ip: clientIp(req),
    });
    return { statut: 201 as const, id: String(n.id), empreinte };
  });
  if (r.statut === 404) return introuvable(res);
  if (r.statut === 409) return erreur(res, 409, "request_conflict", "Cette demande de publication a déjà été utilisée.");
  if (r.statut === 422) {
    const message = r.code in MESSAGES_PUBLICATION ? MESSAGES_PUBLICATION[r.code as keyof typeof MESSAGES_PUBLICATION] : "Publication refusée.";
    return erreur(res, 422, r.code, message);
  }
  res.status(r.statut).json({ id: r.id, empreinte: r.empreinte });
});

/** Étude du compte, rattachée à un projet qu'il lit encore ; sinon introuvable. */
async function etudeLisible(id: string, utilisateur: string): Promise<{ projet: string; revision: number } | null> {
  if (!idValide(id)) return null;
  const [e] = await requete<{ projet_id: string | null; revision: number }>(
    "SELECT projet_id, revision FROM studio05_etudes WHERE id = $1 AND utilisateur_id = $2 AND NOT archivee", [id, utilisateur]);
  if (!e || e.projet_id === null || !await projetPermis05(e.projet_id, utilisateur, "read")) return null;
  return { projet: e.projet_id, revision: e.revision };
}

studio05PublicationsRouter.get("/:id/publications", async (req, res) => {
  const etude = await etudeLisible(req.params.id, req.user!.id);
  if (!etude) return introuvable(res);
  const lignes = await requete<{ id: string; revision: number; empreinte: string; publie_le: string }>(
    "SELECT id, revision, empreinte, publie_le FROM studio05_publications WHERE etude_id = $1 ORDER BY id DESC", [req.params.id]);
  res.json({
    revisionCourante: etude.revision,
    publications: lignes.map((l) => ({ id: String(l.id), revision: l.revision, empreinte: l.empreinte, publieLe: l.publie_le })),
  });
});

studio05PublicationsRouter.get("/:id/publications/:pid", async (req, res) => {
  const { id, pid } = req.params;
  const utilisateur = req.user!.id;
  const etude = await etudeLisible(id, utilisateur);
  if (!etude || !idValide(pid)) return introuvable(res);
  const lu = await lirePublication05(pid);
  if (!lu || String(lu.ligne.etude_id) !== id) {
    const [existe] = await requete("SELECT 1 FROM studio05_publications WHERE id = $1 AND etude_id = $2", [pid, id]);
    return existe ? erreur(res, 422, "invalid_stored_publication", "Publication enregistrée invalide.") : introuvable(res);
  }
  if (!await sourcesEncoreAutorisees(pool, lu.ligne.auteur_id, lu.publication)) {
    return erreur(res, 422, "source_reference_unavailable", MESSAGES_PUBLICATION.source_reference_unavailable);
  }
  res.json({
    id: pid, publieLe: lu.ligne.publie_le, publication: lu.publication,
    situation: etude.revision === lu.publication.etudeRevision ? "a-jour" : "revision-posterieure",
  });
});
