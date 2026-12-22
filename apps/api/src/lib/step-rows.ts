/**
 * Lecture / écriture des lignes `project_steps` (contenu réel des 21 étapes
 * d'un projet), partagées par le routeur des étapes, les transmissions du
 * programme (bibliothèque des bâtiments) et les imports.
 */
import { eq } from "drizzle-orm";
import { EMPTY_HARMONIE_STEP_STATE, type HarmonieStepState, type ParcoursStepContent, type ParcoursStepStatus } from "@parcours/domain-model";
import type { db } from "../db/client.js";
import { projects, projectSteps } from "../db/schema.js";
import { bornerAttenteVerrou } from "./attente-verrou.js";
import { EMPTY_STEP_CONTENT } from "../data/parcours.js";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type Querier = Tx | typeof db;
export type StepRows = Map<number, { status: ParcoursStepStatus; content: ParcoursStepContent }>;

/**
 * Sérialise les écritures d'un projet : toute transaction qui relit un
 * état (étapes, programme, dossier Harmony, parcelles) pour le réécrire
 * commence par verrouiller la ligne du projet (`FOR NO KEY UPDATE`). Deux
 * requêtes simultanées — deux champs d'un même formulaire, deux éditeurs,
 * un rejeu hors-ligne — s'enchaînent alors au lieu de se relire l'une
 * l'autre, et aucune ne perd l'écriture de l'autre (un « dernier écrit
 * gagne » sur le JSON complet de l'étape effaçait la saisie concurrente).
 * Les contrôles par champ / par version (409) s'appliquent ensuite sur
 * l'état réellement courant.
 *
 * L'attente est bornée : une écriture longue (gros import, variante) peut tenir ce verrou, et chaque demande qui attend
 * garde une connexion que les autres comptes partagent. Au-delà d'`ATTENTE_VERROU_MS`, moins que l'attente d'une
 * connexion, la base refuse (`55P03`) et l'API répond 503 « étude occupée » : rien n'est écrit, la demande est à refaire.
 * `NO KEY` : ajouter une ligne liée au projet (commentaire, journal…) n'attend pas ; toute autre écriture qui prend ce
 * verrou, le partage (`FOR SHARE`), change ou supprime la ligne du projet attend comme avant.
 */
export async function lockProject(tx: Tx, projectId: string): Promise<void> {
  await bornerAttenteVerrou(tx);
  await tx.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId)).for("no key update");
}

/**
 * Verrou de la suppression du projet : complet dès le départ. Supprimer la ligne exige ce verrou ; l'obtenir après coup
 * interbloque avec une écriture qui a déjà ajouté une ligne liée puis met le projet à jour (dépôt d'un fichier d'étape).
 */
export async function lockProjectPourSupprimer(tx: Tx, projectId: string): Promise<void> {
  await bornerAttenteVerrou(tx);
  await tx.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId)).for("update");
}

/** Les lignes écrites avant l'ajout des champs `fields`/`harmonie` sont lues avec leurs valeurs vides. */
export function normalizeContent(raw: Record<string, unknown>): ParcoursStepContent {
  const content = { ...EMPTY_STEP_CONTENT, ...(raw as Partial<ParcoursStepContent>) } as ParcoursStepContent;
  content.fields = { ...(content.fields ?? {}) };
  const harmonie = (content.harmonie ?? EMPTY_HARMONIE_STEP_STATE) as HarmonieStepState;
  content.harmonie = { ...EMPTY_HARMONIE_STEP_STATE, ...harmonie, proposals: { ...(harmonie.proposals ?? {}) } };
  return content;
}

export async function loadStepRows(q: Querier, projectId: string): Promise<StepRows> {
  const rows = await q.select().from(projectSteps).where(eq(projectSteps.projectId, projectId));
  const byNumber: StepRows = new Map();
  for (const r of rows) byNumber.set(r.stepNumber, { status: r.status as ParcoursStepStatus, content: normalizeContent(r.content) });
  return byNumber;
}

export async function upsertStep(tx: Tx, projectId: string, stepNumber: number, status: ParcoursStepStatus, content: ParcoursStepContent) {
  await tx
    .insert(projectSteps)
    .values({ projectId, stepNumber, status, content: { ...content } })
    .onConflictDoUpdate({ target: [projectSteps.projectId, projectSteps.stepNumber], set: { status, content: { ...content } } });
}
