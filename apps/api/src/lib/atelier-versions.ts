/**
 * Versions, variantes, publications et verrous de l'Atelier (lot 7, Architecture V4 §4.7) — accès aux données.
 *
 * - l'état à une révision passée est reconstitué depuis l'état courant et les inverses du journal (exacts), jamais
 *   deviné ; une révision antérieure à un import n'est pas reconstituable (dit) ;
 * - une version nommée est un instantané immuable (modèle complet + empreinte) ; une publication fige une version,
 *   les versions des catalogues de règles et les documents produits à sa révision, dont le contenu est rangé dans
 *   des volumes immuables adressés par SHA-256 ;
 * - une variante est un projet bifurqué (copie intégrale) relié à son tronc ; sa fusion rejoue son journal propre
 *   sur le tronc, lot par lot, avec les mêmes réducteurs et les mêmes refus que tout lot.
 */
import { createHash, randomUUID } from "node:crypto";
import { and, asc, desc, eq, getTableColumns, gt, lte, sql } from "drizzle-orm";
import {
  CONTRAT_COMMANDES,
  SCHEMA_IFC,
  empreinteDe,
  ErreurCommande,
  estImport,
  etatARevision,
  type Commande,
  type EffetsJournal,
  type EntreeJournalLue,
  type ModeleAtelier,
} from "@parcours/atelier-model";
import { BUSINESS_CHECKS_VERSION, DESIGN_REVIEW_VERSION, DOCUMENTS_VERSION } from "@parcours/domain-model";
import { atelierCommands, atelierVersions, volumes, type DocumentPublie } from "../db/schema.js";
import { chargerModele } from "./atelier-modele.js";
import { atelierDocumentDescriptors, rendreDocumentAtelier } from "./atelier-documents.js";
import { traitsExternesPour } from "./atelier-refexterne.js";
import { deballerCommande, poidsJson, refusLectureLourde } from "./journal-lourd.js";
import type { OwnedProject } from "./owned-project.js";
import { APPLICATION_VERSION } from "./project-archive.js";
import type { Querier } from "./step-rows.js";
import { colonnesVolume } from "./stockage-objet/index.js";

/** Entrée du journal sans son inverse, commandes telles que rangées : `commandesLues` les rend avant de les rejouer. */
export interface EntreeJournalComplete extends Omit<EntreeJournalLue, "inverse"> {
  id: string;
  requestId: string;
  kind: string;
  effets: { crees?: string[]; modifies?: string[]; supprimes?: string[] };
  createdAt: Date;
}

const depuis = (projectId: string, apres: number, jusquA?: number) => and(eq(atelierCommands.projectId, projectId), gt(atelierCommands.resultRevision, apres), jusquA === undefined ? undefined : lte(atelierCommands.resultRevision, jusquA));

export async function journalDepuis(q: Querier, projectId: string, apres: number, jusquA?: number): Promise<EntreeJournalComplete[]> {
  const { id, requestId, kind, resultRevision, label, commands, effets, createdAt } = getTableColumns(atelierCommands);
  const rows = await q.select({ id, requestId, kind, resultRevision, label, commands, effets, createdAt }).from(atelierCommands).where(depuis(projectId, apres, jusquA)).orderBy(asc(resultRevision));
  return rows.map((r) => ({ ...r, commands: r.commands as Commande[], effets: r.effets as EntreeJournalComplete["effets"] }));
}

export async function commandesLues(e: Pick<EntreeJournalComplete, "commands">): Promise<Commande[]> {
  const lues: Commande[] = [];
  for (const c of e.commands) lues.push(await deballerCommande(c));
  return lues;
}

/** Entrées relues ensemble en remontant le journal, et leur poids une fois lues (Mo) au-delà duquel le paquet part. */
const ENTREES_PAR_LECTURE = 200, MO_PAR_LECTURE = 2;
/**
 * Poids d'un inverse une fois lu (Mo), jamais sa place en base : des motifs qui se répètent s'y compriment plus de cent
 * fois. Une entrée compressée dit le sien (`emballerCommande`) ; pour une autre, la concaténation rend la valeur ouverte.
 */
const MO_LUS = sql<number>`COALESCE((${atelierCommands.inverse} #>> '{params,diff,mo}')::float, pg_column_size(${atelierCommands.inverse} || '{}'::jsonb) / 1e6)::float`;

/** Fin du paquet qui commence à `debut` : une entrée lourde se lit seule, une fois rendu ce qui la précède. */
export function finDuPaquet(entrees: readonly { readonly mo: number }[], debut: number): number {
  let fin = debut + 1, mo = entrees[debut]!.mo;
  while (fin < entrees.length && fin - debut < ENTREES_PAR_LECTURE && mo + entrees[fin]!.mo <= MO_PAR_LECTURE) mo += entrees[fin++]!.mo;
  return fin;
}

/**
 * Modèle à une révision passée, entrée par entrée du journal, la plus récente d'abord : une grosse suppression porte
 * toute la géométrie retirée, les garder toutes en mémoire arrêterait le serveur. `courante` : révision lue avec `etat` ;
 * ce qui s'est écrit depuis n'est pas remonté.
 */
export async function remonterJournal(q: Querier, projectId: string, etat: ModeleAtelier, courante: number, cible: number): Promise<ModeleAtelier> {
  const entrees = Number.isInteger(cible) && cible >= 0 ? await q.select({
    revision: atelierCommands.resultRevision, label: atelierCommands.label,
    types: sql<string[]>`jsonb_path_query_array(${atelierCommands.commands}, '$[*].type')`,
    mo: MO_LUS,
  }).from(atelierCommands).where(depuis(projectId, cible, courante)).orderBy(desc(atelierCommands.resultRevision)) : [];
  // Mêmes refus que la reconstitution d'un bloc : révision hors du journal, journal incomplet, import entre les deux.
  if (entrees.length !== courante - cible) return etatARevision(etat, courante, [], cible);
  for (const e of entrees) if (estImport({ commands: e.types.map((type) => ({ type, params: {} })) })) throw new ErreurCommande("precondition", "revision", `révision ${cible} antérieure à l'import « ${e.label} » (révision ${e.revision}) : non reconstituable`);
  let lu = etat;
  for (let i = 0, fin = 0; i < entrees.length; i = fin) {
    fin = finDuPaquet(entrees, i);
    const mo = entrees.slice(i, fin).reduce((s, e) => s + e.mo, 0);
    // Pesé avant de lire : un serveur à court de mémoire s'arrêterait pour tout le monde.
    const refus = mo <= MO_PAR_LECTURE ? null : refusLectureLourde(poidsJson(etat) + (lu === etat ? 0 : poidsJson(lu)) + mo);
    if (refus) throw new ErreurCommande("precondition", "revision", refus);
    const haut = entrees[i]!.revision, bas = entrees[fin - 1]!.revision - 1;
    const rows = await q.select({ revision: atelierCommands.resultRevision, label: atelierCommands.label, inverse: atelierCommands.inverse }).from(atelierCommands)
      .where(depuis(projectId, bas, haut));
    const lues: EntreeJournalLue[] = [];
    for (const r of rows) lues.push({ resultRevision: r.revision, label: r.label, commands: [], inverse: await deballerCommande(r.inverse as unknown as Commande) });
    lu = etatARevision(lu, haut, lues, bas);
  }
  return lu;
}

export const effetsJournal = (e: EntreeJournalComplete): EffetsJournal => ({ label: e.label, resultRevision: e.resultRevision, crees: e.effets.crees ?? [], modifies: e.effets.modifies ?? [], supprimes: e.effets.supprimes ?? [] });

/** Modèle à la révision demandée (courante si absente) ; lève `ErreurCommande` (precondition) si hors d'atteinte. */
export async function modeleARevision(q: Querier, projectId: string, revisionCourante: number, revision: number | null): Promise<ModeleAtelier | null> {
  const charge = await chargerModele(q, projectId);
  if (!charge) return null;
  if (revision === null || revision === revisionCourante) return charge.etat;
  return remonterJournal(q, projectId, charge.etat, revisionCourante, revision);
}

/** Versions des catalogues de règles et des contrats dont dépend une publication. */
export function cataloguesActuels(etat: ModeleAtelier | null): Record<string, string> {
  return {
    contratCommandes: CONTRAT_COMMANDES,
    schemaIfc: SCHEMA_IFC,
    modeleAtelier: String(etat?.version ?? 1),
    controlesMetier: BUSINESS_CHECKS_VERSION,
    documents: DOCUMENTS_VERSION,
    revueConception: DESIGN_REVIEW_VERSION,
    application: APPLICATION_VERSION,
  };
}

export async function creerVersion(q: Querier, projectId: string, auteurId: string, nom: string, description: string, revision: number, etat: ModeleAtelier) {
  const row = { id: randomUUID(), projectId, nom, description, revision, empreinte: empreinteDe(etat), modele: etat as unknown as Record<string, unknown>, authorId: auteurId, createdAt: new Date() };
  await q.insert(atelierVersions).values(row);
  return row;
}

/** Range un contenu dans les volumes immuables (idempotent) ; renvoie son identifiant SHA-256. */
export async function rangerVolume(q: Querier, contenu: Buffer, mime: string): Promise<string> {
  const id = createHash("sha256").update(contenu).digest("hex");
  await q.insert(volumes).values({ id, mime, size: contenu.byteLength, ...(await colonnesVolume(contenu, mime)), createdAt: new Date() }).onConflictDoNothing();
  return id;
}

/**
 * Documents d'une publication : tous les documents de l'Atelier productibles à la révision de la version (vues et
 * feuilles en PDF, tableaux CSV, quantités, maquette IFC), produits depuis l'instantané de la version.
 */
export async function produireDocumentsPublies(q: Querier, project: OwnedProject, etat: ModeleAtelier, revision: number, horodatage: string, auteurId: string | null = null): Promise<DocumentPublie[]> {
  const fige = { ...project, modelRevision: revision };
  // Références externes dessinées avec les droits de l'auteur de la publication.
  const externes = auteurId ? await traitsExternesPour(auteurId, etat) : [];
  const out: DocumentPublie[] = [];
  for (const d of atelierDocumentDescriptors(fige, etat)) {
    if (/-(dxf|svg)$/.test(d.kind)) continue; // les PDF suffisent à la publication des vues et des feuilles
    const rendu = rendreDocumentAtelier(d.kind, fige, etat, horodatage, { externes });
    if (!rendu) continue;
    const contenu = Buffer.isBuffer(rendu.body) ? rendu.body : Buffer.from(rendu.body, "utf8");
    const volumeId = await rangerVolume(q, contenu, rendu.type);
    out.push({ kind: d.kind, label: d.label, fileName: d.fileName, volumeId, mime: rendu.type, size: contenu.byteLength, inputHash: d.current.inputHash });
  }
  return out;
}
