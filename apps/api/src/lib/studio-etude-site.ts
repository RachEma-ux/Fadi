/**
 * Site de l'étude : une étude Studio reprend la référence de site GeoData d'une étude studio05 rattachée au même projet
 * (table `studio_etudes_sites`, migration 0140). Copie figée : la référence, son empreinte et son origine (étude studio05,
 * révision) ; une seule par étude, remplacée ou retirée à la révision attendue (409 `site_revision_conflict` sinon).
 *
 * Droits : lecture `read` ; reprise et retrait `modify` (mêmes refus que les écritures Studio : lecteur 403, réservation
 * d'autrui 423, référence protégée 403 ; étude archivée 409). L'étude studio05 doit appartenir à l'acteur, être rattachée
 * au projet, non archivée, à la révision donnée (404 / 409 sinon) ; sa référence doit être lisible (422 `invalid_reference`)
 * et ses sources passer le contrôle des sources de l'enregistrement studio05 (`verifierSources`, usage « stockage » :
 * 422 `source_reference_unavailable`).
 */
import { and, eq, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { lireReferenceSiteCompatible } from "@parcours/geodata-model";
import { db } from "../db/client.js";
import { studioEtudesSites, studioStudies, users } from "../db/schema.js";
import { lockAccessRows } from "./access-locks.js";
import type { Executeur } from "./geodata/acces.js";
import { loadProjectAccess, projectAccessRefusal, type ProjectNeed } from "./owned-project.js";
import { StudioRequestError, studioArchivedRefusal } from "./studio-commands.js";
import { couplesDeReference, etudeStudio05Reprenable, etudesStudio05Reprenables, verifierSources } from "./studio05-reference.js";
import { lockProject, type Querier, type Tx } from "./step-rows.js";

const revision = z.number().int().min(0).max(2147483647);
export const studioEtudeSiteRepriseSchema = z.object({
  etudeAnalyseId: z.string().regex(/^[1-9]\d{0,17}$/),
  revisionAnalyse: z.number().int().positive().max(2147483647),
  expectedRevision: revision,
}).strict();
export const studioEtudeSiteRetraitSchema = z.object({ expectedRevision: revision.positive() }).strict();

export interface StudioEtudeSite {
  /** Référence GeoData et son empreinte : jamais servies sans le droit d'export (`RETIRES`, position-formes.ts). */
  referenceGeoData: unknown;
  empreinteGeoData: string;
  origine: { etudeId: string; revision: number };
  reprisLe: string;
  reprisPar: string | null;
  /** Nom affiché du compte qui a repris la référence (saisi dans ses Paramètres), null s'il n'en a pas. */
  reprisParNom: string | null;
}
export interface StudioEtudeSiteVue {
  /** Révision du site de l'étude : 0 tant qu'aucune référence n'a été reprise. */
  revision: number;
  site: StudioEtudeSite | null;
  canWrite: boolean;
  /** Études studio05 de l'acteur, rattachées au projet, dont la référence peut être reprise (vide sans droit d'écriture). */
  choices: { id: string; nom: string | null; revision: number }[];
}

const notFound = (): never => { throw new StudioRequestError(404, { error: "not_found" }); };
const conflict = (): never => {
  throw new StudioRequestError(409, { error: "site_revision_conflict", message: "Le site de l'étude a changé entre-temps : relisez-le avant de réessayer." });
};

/**
 * Exécuteur `pg` porté par la transaction Drizzle : les contrôles GeoData (`$1`, `$2`…) s'exécutent dans la même
 * transaction que l'écriture Studio, sous les mêmes verrous.
 */
export function executeurDe(q: Querier): Executeur {
  const query = async (texte: string, valeurs: unknown[] = []) => {
    const morceaux = texte.split(/\$(\d+)/);
    const instruction: SQL = sql.empty();
    morceaux.forEach((morceau, i) => {
      instruction.append(i % 2 === 0 ? sql.raw(morceau) : sql`${valeurs[Number(morceau) - 1]}`);
    });
    return q.execute(instruction);
  };
  return { query } as unknown as Executeur;
}

async function access(q: Querier, projectId: string, actorId: string, need: ProjectNeed) {
  const loaded = await loadProjectAccess(projectId, actorId, q);
  const refusal = projectAccessRefusal(loaded, actorId, need);
  if (refusal) throw new StudioRequestError(refusal.status, refusal.body);
  return loaded!;
}

async function studyIn(q: Querier, projectId: string, studyId: string): Promise<{ id: string; archivedAt: Date | null }> {
  const [study] = await q.select({ id: studioStudies.id, archivedAt: studioStudies.archivedAt }).from(studioStudies)
    .where(and(eq(studioStudies.id, studyId), eq(studioStudies.projectId, projectId))).limit(1);
  return study ?? notFound();
}

async function ligne(q: Querier, studyId: string, verrou: boolean) {
  const requete = q.select().from(studioEtudesSites).where(eq(studioEtudesSites.studyId, studyId)).limit(1);
  const [row] = verrou ? await requete.for("update") : await requete;
  return row ?? null;
}

async function vue(q: Querier, projectId: string, studyId: string, actorId: string, canWrite: boolean): Promise<StudioEtudeSiteVue> {
  const [row] = await q.select({ site: studioEtudesSites, nom: users.displayName }).from(studioEtudesSites)
    .leftJoin(users, eq(users.id, studioEtudesSites.reprisePar)).where(eq(studioEtudesSites.studyId, studyId)).limit(1);
  const choices = canWrite
    ? (await etudesStudio05Reprenables(executeurDe(q), actorId, projectId)).map(({ id, nom, revision: r }) => ({ id, nom, revision: r }))
    : [];
  return {
    revision: row?.site.revision ?? 0,
    site: row ? {
      referenceGeoData: row.site.reference, empreinteGeoData: row.site.empreinte,
      origine: { etudeId: String(row.site.origineEtudeId), revision: row.site.origineRevision },
      reprisLe: row.site.repriseLe.toISOString(), reprisPar: row.site.reprisePar, reprisParNom: row.nom ?? null,
    } : null,
    canWrite,
    choices,
  };
}

export async function lireStudioEtudeSite(projectId: string, studyId: string, actorId: string): Promise<StudioEtudeSiteVue> {
  const loaded = await access(db, projectId, actorId, "read");
  const study = await studyIn(db, projectId, studyId);
  const canWrite = study.archivedAt === null && projectAccessRefusal(loaded, actorId, "modify") === null;
  return vue(db, projectId, study.id, actorId, canWrite);
}

/** Verrous et contrôles communs à la reprise et au retrait ; rend la ligne actuelle (verrouillée) ou null. */
async function preparerEcriture(tx: Tx, projectId: string, studyId: string, actorId: string, expectedRevision: number) {
  // Même sérialisation que les écritures du projet ; le membre est relu sous verrou (révocation concurrente).
  await lockProject(tx, projectId);
  await lockAccessRows(tx, projectId, actorId);
  await access(tx, projectId, actorId, "modify");
  const study = await studyIn(tx, projectId, studyId);
  if (study.archivedAt !== null) studioArchivedRefusal();
  const row = await ligne(tx, study.id, true);
  if ((row?.revision ?? 0) !== expectedRevision) conflict();
  return { study, row };
}

export async function reprendreStudioEtudeSite(
  projectId: string, studyId: string, actorId: string, demande: z.infer<typeof studioEtudeSiteRepriseSchema>,
): Promise<StudioEtudeSiteVue> {
  return db.transaction(async (tx) => {
    const { study, row } = await preparerEcriture(tx, projectId, studyId, actorId, demande.expectedRevision);
    const ex = executeurDe(tx);
    const etude = await etudeStudio05Reprenable(ex, actorId, projectId, demande.etudeAnalyseId);
    if (!etude) throw new StudioRequestError(404, { error: "analysis_study_not_found", message: "Étude d'analyse introuvable, archivée ou non rattachée à ce projet." });
    if (etude.revision !== demande.revisionAnalyse) {
      throw new StudioRequestError(409, { error: "analysis_study_conflict", message: "L'étude d'analyse a changé entre-temps : relisez-la avant de réessayer." });
    }
    let empreinte: string;
    try {
      const reference = lireReferenceSiteCompatible(etude.referenceSite);
      empreinte = reference.format === "geodata.reference-site/1" ? reference.empreinte : reference.lecture.empreinte;
    } catch {
      throw new StudioRequestError(422, { error: "invalid_reference", message: "La référence de site de l'étude d'analyse est illisible." });
    }
    // Exactement le contrôle de l'enregistrement studio05 : chaque couple lu doit rester publié, consultable et stockable.
    const couples = couplesDeReference(etude.referenceSite);
    if (couples === null || !await verifierSources(ex, actorId, couples, "stockage")) {
      throw new StudioRequestError(422, { error: "source_reference_unavailable", message: "Une source de la référence de site n'est plus disponible pour cet usage." });
    }
    const valeurs = {
      reference: etude.referenceSite, empreinte, origineEtudeId: BigInt(etude.id), origineRevision: etude.revision,
      reprisePar: actorId, repriseLe: new Date(),
    };
    if (row) {
      await tx.update(studioEtudesSites).set({ ...valeurs, revision: row.revision + 1 }).where(eq(studioEtudesSites.studyId, study.id));
    } else {
      await tx.insert(studioEtudesSites).values({ ...valeurs, studyId: study.id, revision: 1 });
    }
    return vue(tx, projectId, study.id, actorId, true);
  });
}

export async function retirerStudioEtudeSite(projectId: string, studyId: string, actorId: string, expectedRevision: number): Promise<StudioEtudeSiteVue> {
  return db.transaction(async (tx) => {
    const { study, row } = await preparerEcriture(tx, projectId, studyId, actorId, expectedRevision);
    if (row) await tx.delete(studioEtudesSites).where(eq(studioEtudesSites.studyId, study.id));
    return vue(tx, projectId, study.id, actorId, true);
  });
}
