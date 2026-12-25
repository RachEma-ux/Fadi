/**
 * Publications Studio (E.4-01 à E.4-06, E.3-06) — un dossier de publication porte sur UNE révision d'une variante
 * principale, éventuellement coordonnée avec d'autres variantes de la même étude ; le serveur fait seul autorité.
 * Règles pures (dimensions de statut, droits, manifeste, concordance de l'approbation) : `studio-publication-statuts.ts`.
 *
 * Trois dimensions distinctes (E.4-01) : travail (`brouillon` → `en-revue` → `approuve` | `refuse`), diffusion
 * (`non-diffuse` → `diffuse` → `retire` | `remplace`) et actualité (`a-jour` | `perimee`, calculée à chaque lecture en
 * comparant le manifeste figé aux têtes des variantes sources et aux métadonnées gelées). Le statut combiné historique
 * `status` reste tenu pour le module Documents et le refus de suppression d'un projet.
 *
 * Droits (E.4-02), correspondance prudente avec les rôles de projet (`owned-project.ts`) :
 *   - lecture (dossier, manifeste, journal, fichiers, vérification) : `read` → propriétaire, éditeur, lecteur ;
 *   - revue (préparer, soumettre, actualiser) : `write` → propriétaire, éditeur ;
 *   - approbation (approuver, refuser) : `owner` → propriétaire seul ;
 *   - publication (diffuser, retirer ; remplacement d'une diffusion antérieure) : `owner` → propriétaire seul.
 * Toute transition est aussi une écriture : la réservation d'édition d'un autre compte la bloque (423), jamais la lecture.
 *
 * Manifeste figé multi-sources (E.4-03) : construit à la préparation et à chaque actualisation — sources (révision et
 * empreinte du document de chaque variante), métadonnées gelées, empreintes des documents du paquet (SVG, DXF, IFC,
 * feuille PDF calculés par les exporteurs purs de `@parcours/atelier-model`). Approbation (E.4-04) : `approuver` exige
 * `manifestHash`, l'empreinte du manifeste examiné (révision et empreinte du document vérifiées si fournies), sinon 409
 * `revision_mismatch`. Diffusion (E.4-05) : le serveur recalcule le manifeste courant depuis les têtes et les noms
 * actuels ; s'il diffère du manifeste approuvé, 409 `manifest_mismatch` (rien n'est écrit) et une nouvelle approbation
 * est requise (actualiser → soumettre → approuver). Les fichiers diffusés sont ceux du manifeste approuvé, rangés dans
 * `volumes` (identifiant = SHA-256). Retrait et remplacement (E.4-06) : journalisés (auteur, date, motif, dossier
 * remplaçant) dans un journal append-only ; rien n'est supprimé, un paquet retiré ou remplacé reste lisible.
 *
 * Catalogue des Documents (E.3-06) : `listProjectStudioPackages` sert `GET /projects/:p/studio/publications`, lu par
 * `lib/documents.ts` (groupe « Studio — paquets diffusés »).
 *
 * Dessin 2D indépendant (E.3-07, TEST-001) : `contenu: "dessin-2d"` publie, par le même cycle (revue, approbation,
 * diffusion), un dessin sans modèle 3D — SVG, DXF et feuille PDF, sans IFC ni variante coordonnée. Le manifeste porte
 * `contenu` (absent pour un dossier complet : empreintes historiques inchangées), le paquet aussi.
 */
import { and, asc, count, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import {
  composerFeuilleStudio, exportStudioDxf, exportStudioIfc, exportStudioSvg, STUDIO_PRESENTATIONS_PIECE, STUDIO_REGLES_METRE, studioSheetPdf, validateStudioDocument,
  type StudioDocument, type StudioPresentationPiece,
} from "@parcours/atelier-model";
import { db } from "../db/client.js";
import {
  projects, studioObservationDecisions, studioObservationEvents, studioObservations, studioPublicationEvents, studioPublications, studioRequirementChecks, studioRequirementSets,
  studioRevisions, studioStudies, studioVariants, users, volumes,
  type StudioPackageFile, type StudioPackageFormat, type StudioPublicationAction, type StudioPublicationDiffusionStatus, type StudioPublicationManifest,
  type StudioPublicationAuthority, type StudioPublicationPackage, type StudioPublicationStatus, type StudioPublicationWorkStatus,
} from "../db/schema.js";
import type { Tx } from "./atelier-validation.js";
import { newId } from "./ids.js";
import { autresApprobateurs, controleApprobation, type ApprobateurPossible } from "./auto-controle-db.js";
import { messageRefusAutoControle, type ResultatAutoControle } from "./auto-controle.js";
import { audit } from "./audit.js";
import { activeLock, loadProjectAccess, lockedMessage, projectAccessRefusal, type AccessibleProject } from "./owned-project.js";
import type { CiblePortee } from "@parcours/domain-model";
import { lockProject, type Querier } from "./step-rows.js";
import { assertAccess, lockedAccess, notFound, StudioRequestError, studioArchivedRefusal, studioFileSegment, studioIdentifierSchema, studyOf } from "./studio-commands.js";
import { ciblePublicationDe, delegationEmployable, delegationsUtilisables, journalDelegation } from "./studio-delegations.js";
import {
  ACTIONS_BLOQUEES_PAR_OBSERVATION, controlerObservationsBloquantes, perimetreControle, type ManifesteControles, type ManifesteDossier,
  actualiteDe, actualiteParEmpreinte, actualiteVue, baseAutorite, besoinTransition, CacheRegeneration, cleRegeneration, type ContenuPublication, contenuDe, formatsDuContenu, type ControleDocuments, canonicalJson, construireManifeste, controlerApprobation, controlerEnsembleExamine, controlerTransition,
  diffusionPlusRecente, dimensionsDe, ecartsManifeste, memeContenu, empreinteManifeste, sha256, statutCombine, STUDIO_PUBLICATION_ACTIONS,
  type Actualite, type Dimensions, type EcartManifeste, type ManifesteDocument, type ManifesteMeta, type ManifesteSource, type StudioPublicationTransition,
} from "./studio-publication-statuts.js";
import { dossierPourPublication } from "./studio-dossiers.js";
import { resolutionObservation } from "./studio-observations.js";
import { normativeDe } from "./studio-exigences.js";
import { colonnesVolume, contenuVolume } from "./stockage-objet/index.js";

export { canonicalJson, STUDIO_PUBLICATION_ACTIONS, type StudioPublicationTransition };
export const STUDIO_PACKAGE_FORMATS: readonly StudioPackageFormat[] = ["svg", "dxf", "ifc", "pdf"];
const MIME: Readonly<Record<StudioPackageFormat, string>> = Object.freeze({
  svg: "image/svg+xml; charset=utf-8", dxf: "application/dxf", ifc: "application/x-step", pdf: "application/pdf", json: "application/json; charset=utf-8",
});
/** Au plus dix variantes coordonnées par dossier. */
export const STUDIO_MAX_COORDINATED = 10;

const comment = z.string().trim().min(1).max(2000);
const hash = z.string().regex(/^[0-9a-f]{64}$/);
export const studioPublicationCreateSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  revisionId: studioIdentifierSchema.optional(),
  /** Autres variantes de la même étude coordonnées dans le manifeste (révision courante de chacune). */
  coordinatedVariantIds: z.array(studioIdentifierSchema).max(STUDIO_MAX_COORDINATED).optional(),
  /**
   * Contenu (E.3-07) : `complet` par défaut (SVG, DXF, IFC, feuille PDF) ; `dessin-2d` publie un dessin 2D indépendant,
   * sans modèle 3D (SVG, DXF, feuille PDF ; sans IFC ni variante coordonnée).
   */
  contenu: z.enum(["complet", "dessin-2d", "dossier-conception"]).optional(),
  /** EX-074 (lot PUB) : dossier de conception publié (contenu `dossier-conception`, et lui seul). */
  dossierId: studioIdentifierSchema.optional(),
  /** EX-076 : présentation déclarée de pièces du dossier (document indépendant par défaut ; extrait synchronisé seulement si fondé). */
  presentations: z.record(studioIdentifierSchema, z.enum(STUDIO_PRESENTATIONS_PIECE as [StudioPresentationPiece, ...StudioPresentationPiece[]])).optional(),
  /** IF-009 : intention / usage de la publication (porté par le manifeste). */
  usage: z.string().trim().min(1).max(200).optional(),
  comment: comment.optional(),
  requestId: studioIdentifierSchema.optional(),
}).strict().refine((v) => (v.contenu === "dossier-conception") === (v.dossierId !== undefined), {
  message: "dossierId est exigé par le contenu « dossier-conception » et refusé par les autres.", path: ["dossierId"],
}).refine((v) => v.presentations === undefined || v.contenu === "dossier-conception", { message: "presentations ne s'emploie qu'avec un dossier de conception.", path: ["presentations"] });
export const studioPublicationTransitionSchema = z.object({
  comment: comment.optional(),
  manifestHash: hash.optional(),
  revisionId: studioIdentifierSchema.optional(),
  documentHash: hash.optional(),
  /**
   * Délégation employée (EX-085) : seulement pour `approuver` ou `refuser`, par son délégué, revérifiée par le serveur
   * (période, portée, révocation, droit actuel du délégant). Jamais implicite.
   */
  delegationId: studioIdentifierSchema.optional(),
}).strict();
export type StudioPublicationCreateInput = z.infer<typeof studioPublicationCreateSchema>;
export type StudioPublicationTransitionInput = z.infer<typeof studioPublicationTransitionSchema>;

/** Empreinte du document d'une révision : SHA-256 du JSON canonique du document tel qu'il est stocké (jamais de sa forme validée). */
export const studioDocumentHash = (doc: StudioDocument): string => sha256(canonicalJson(doc));

/** Formats d'un paquet selon son contenu : un dessin 2D indépendant ne porte pas d'IFC (aucun modèle 3D publié). */
export const studioPackageFormats = (contenu: ContenuPublication): readonly StudioPackageFormat[] => formatsDuContenu(contenu);

/** Fichiers d'un paquet, pur et déterministe : mêmes document et métadonnées, mêmes octets. */
export function studioPackageFiles(doc: StudioDocument, revisionId: string, meta: StudioPublicationPackage["meta"], ifcKey: string, contenu: ContenuPublication = "complet"): { format: StudioPackageFormat; fileName: string; mime: string; body: Buffer }[] {
  const base = [studioFileSegment(meta.studyName, "etude"), studioFileSegment(meta.variantName, "variante"), studioFileSegment(revisionId.slice(-8), "revision")].join("-");
  const sheet = composerFeuilleStudio(doc, {
    format: "A3", orientation: "paysage", scale: "ajuster",
    titleBlock: { projectCode: meta.projectCode, projectName: meta.projectName, study: meta.studyName, variant: meta.variantName, revisionId, revisionDate: meta.revisionCreatedAt.slice(0, 10) },
  });
  const bodies: Record<StudioPackageFormat, () => Buffer> = {
    svg: () => Buffer.from(exportStudioSvg(doc), "utf8"),
    dxf: () => Buffer.from(exportStudioDxf(doc), "utf8"),
    ifc: () => Buffer.from(exportStudioIfc(doc, { studyName: meta.studyName, variantName: meta.variantName, revisionId, timestamp: meta.revisionCreatedAt.slice(0, 19), key: ifcKey }), "utf8"),
    pdf: () => Buffer.from(studioSheetPdf(sheet)),
    // Un dossier de conception porte son JSON par `fichiersDe` (jamais par l'export d'une révision seule).
    json: () => { throw new Error("studio_package_json_dossier_only"); },
  };
  return studioPackageFormats(contenu).map((format) => ({ format, fileName: `${base}${format === "pdf" ? "-feuille" : ""}.${format}`, mime: MIME[format], body: bodies[format]() }));
}
/**
 * Version des exporteurs du paquet (SVG, DXF, IFC, feuille PDF), entrée de la clé du cache de régénération : à
 * incrémenter avec toute modification des exporteurs ou de `studioPackageFiles`. Le cache vit en mémoire du processus :
 * un déploiement (redémarrage) le vide de toute façon.
 */
export const STUDIO_PACKAGE_EXPORTER_VERSION = "studio-package-exports/1";
/** Cache des empreintes de documents régénérés, lu par les vues de liste et rempli par les lectures exactes. */
const regenerationCache = new CacheRegeneration();
const regenerationKey = (documentHash: string, meta: StudioPublicationPackage["meta"], studyId: string, variantId: string, contenu: ContenuPublication = "complet"): string =>
  cleRegeneration({ documentHash, meta, ifcKey: `${studyId}|${variantId}${contenu === "dessin-2d" ? "|dessin-2d" : ""}`, versionExporteurs: STUDIO_PACKAGE_EXPORTER_VERSION });
const manifestDocumentsOf = (files: ReturnType<typeof studioPackageFiles>) =>
  files.map((f) => ({ format: f.format, fileName: f.fileName, mime: f.mime, size: f.body.byteLength, sha256: sha256(f.body) }));

/** Empreinte globale d'un paquet : SHA-256 du manifeste canonique du paquet. */
export const studioPackageHash = (pkg: StudioPublicationPackage): string => sha256(canonicalJson(pkg));

type Who = { id: string; email: string };
export interface StudioPublicationEventView {
  id: string; action: StudioPublicationAction; fromStatus: StudioPublicationStatus | null; toStatus: StudioPublicationStatus;
  workStatus: StudioPublicationWorkStatus | null; diffusionStatus: StudioPublicationDiffusionStatus | null;
  author: Who; comment: string | null; revisionId: string; documentHash: string; manifestHash: string | null; headRevisionId: string;
  relatedPublicationId: string | null; createdAt: string;
  /** Délégation employée par cette décision (EX-085) ; null : droit propre de l'auteur. */
  delegationId: string | null;
  /** OP-6 : approbation marquée auto-contrôle (true) ou non (false) ; null hors approbation et avant le lot. */
  selfControl: boolean | null;
  /** Base d'autorité de la transition (E5, CR-D6) ; null pour une entrée antérieure. */
  authority: StudioPublicationAuthority | null;
}
export interface StudioPublicationView {
  id: string; projectId: string; studyId: string; variantId: string; variantName: string; title: string;
  revisionId: string; documentHash: string;
  /** Contenu du dossier (E.3-07) : complet, ou dessin 2D indépendant (sans IFC). */
  contenu: ContenuPublication;
  /** Statut combiné historique (lecteurs existants). */
  status: StudioPublicationStatus;
  /** Dimensions distinctes (E.4-01). */
  workStatus: StudioPublicationWorkStatus; diffusionStatus: StudioPublicationDiffusionStatus;
  /** Manifeste figé (null : dossier antérieur au lot E.4, à actualiser). */
  manifest: StudioPublicationManifest | null; manifestHash: string | null; manifestBuiltAt: string | null;
  createdBy: Who; createdAt: string; updatedAt: string;
  approval: { revisionId: string; documentHash: string; manifestHash: string | null; by: Who | null; at: string | null; delegationId: string | null } | null;
  /** OP-6 : approbation marquée auto-contrôle (true), non (false), ou null (approuvée avant le lot, ou non approuvée). */
  approvedSelfControl: boolean | null;
  diffusion: { by: Who | null; at: string | null; packageHash: string; manifestHash: string | null; files: StudioPackageFile[] } | null;
  /** Actualité des contenus dérivés et écarts constatés (source déplacée, métadonnée renommée). */
  headRevisionId: string; freshness: Actualite; drift: EcartManifeste[];
  /** Documents régénérés comparés (`verifiee`) ou non (`non-verifiee` : vue de liste sans régénération en cache, ou dossier déjà périmé par ses sources). */
  documentsCheck: ControleDocuments;
  /** Diffusion plus récente qui remplace celle-ci, sinon null. */
  replacedBy: string | null;
  replacement: { publicationId: string; by: Who | null; at: string | null } | null;
  withdrawal: { by: Who; at: string; comment: string | null } | null;
  /** Indications d'interface ; le serveur revérifie chaque transition. */
  allowed: StudioPublicationTransition[];
  /**
   * Délégation que l'acteur, sans droit propre d'approbation, peut employer ici (EX-085) ; null sinon. Indication
   * d'interface : approuver ou refuser l'envoient explicitement (`delegationId`), le serveur revérifie.
   */
  delegation: { id: string; delegator: Who; endsAt: string; reason: string } | null;
  events?: StudioPublicationEventView[];
}

type PublicationRow = typeof studioPublications.$inferSelect;
type VariantState = { id: string; studyId: string; name: string; headRevisionId: string; archivedAt: Date | null; studyName: string; studyArchivedAt: Date | null };

async function emails(q: Querier, ids: (string | null)[]): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((x): x is string => !!x))];
  if (!wanted.length) return new Map();
  const rows = await q.select({ id: users.id, email: users.email }).from(users).where(inArray(users.id, wanted));
  return new Map(rows.map((r) => [r.id, r.email]));
}

async function variantStates(q: Querier, ids: string[]): Promise<Map<string, VariantState>> {
  if (!ids.length) return new Map();
  const rows = await q.select({
    id: studioVariants.id, studyId: studioVariants.studyId, name: studioVariants.name, headRevisionId: studioVariants.headRevisionId, archivedAt: studioVariants.archivedAt,
    studyName: studioStudies.name, studyArchivedAt: studioStudies.archivedAt,
  }).from(studioVariants).innerJoin(studioStudies, eq(studioStudies.id, studioVariants.studyId)).where(inArray(studioVariants.id, [...new Set(ids)]));
  return new Map(rows.map((r) => [r.id, r]));
}

const sourceIds = (row: PublicationRow): string[] => [row.variantId, ...(row.manifest?.sources.map((s) => s.variantId) ?? [])];
/**
 * Périmètre d'un dossier pour les portées étroites : son étude, TOUTES ses variantes et révisions
 * (principale, coordonnées, pièces et métré d'un dossier de conception). Même règle que les délégations.
 */
const ciblePublication = (row: PublicationRow): CiblePortee => ciblePublicationDe(row);

/**
 * Écarts et actualité d'un dossier d'après l'état courant de ses sources (dossier antérieur : tête de la variante seule) ;
 * `documents` : documents régénérés maintenant à partir des mêmes entrées, comparés empreinte par empreinte.
 */
/** Noms courants du projet (code, nom) : seuls lus par le manifeste et l'actualité. */
type ProjetNoms = Pick<AccessibleProject, "code" | "name">;

function driftOf(access: ProjetNoms, row: PublicationRow, states: Map<string, VariantState>, documents?: ManifesteDocument[] | null): EcartManifeste[] {
  const primary = states.get(row.variantId);
  if (!row.manifest) {
    const head = primary?.headRevisionId ?? null;
    return head === row.revisionId ? [] : [{ type: "source", role: "principale", variantId: row.variantId, revisionFigee: row.revisionId, revisionCourante: head }];
  }
  return ecartsManifeste(row.manifest, currentSources(row.manifest, states), currentNames(access, primary), documents);
}
const currentSources = (m: StudioPublicationManifest, states: Map<string, VariantState>) =>
  m.sources.map((s) => ({ variantId: s.variantId, headRevisionId: states.get(s.variantId)?.headRevisionId ?? null }));
const currentNames = (access: ProjetNoms, primary: VariantState | undefined) =>
  ({ projectCode: access.code, projectName: access.name, studyName: primary?.studyName ?? "", variantName: primary?.name ?? "" });

/**
 * Documents régénérés des dossiers dont les sources et les noms n'ont pas bougé (les autres sont déjà périmés) : mêmes
 * révision et métadonnées figées, exporteurs d'aujourd'hui.
 *   - `exact` (lecture d'un dossier, transitions) : régénération complète, résultat rangé dans le cache ;
 *   - liste : aucune exportation, seul le cache est lu ; un dossier absent du cache a ses documents « non vérifiée ».
 */
async function regeneratedDocuments(q: Querier, access: AccessibleProject, rows: PublicationRow[], states: Map<string, VariantState>, exact: boolean): Promise<Map<string, ManifesteDocument[]>> {
  const out = new Map<string, ManifesteDocument[]>();
  for (const row of rows) {
    if (!row.manifest || driftOf(access, row, states).length) continue;
    const contenu = contenuDe(row.manifest);
    const key = regenerationKey(row.documentHash, row.manifest.meta, row.studyId, row.variantId, contenu);
    if (!exact) {
      // Un dossier de conception peut changer sans changer de révision : jamais lu du cache (documents « non vérifiée »).
      const cached = contenu === "dossier-conception" ? undefined : regenerationCache.get(key);
      if (cached) out.set(row.id, cached);
      continue;
    }
    const revision = await revisionOf(q, row.variantId, row.revisionId);
    const docs = manifestDocumentsOf((await fichiersDe(q, await studyOf(q, row.projectId, row.studyId), row.variantId, revision, row.manifest.meta, paramsDe(row.manifest))).files);
    regenerationCache.set(key, docs);
    out.set(row.id, docs);
  }
  return out;
}

function allowedFor(access: AccessibleProject, actorId: string, dims: Dimensions, row: PublicationRow, freshness: Actualite, archived: boolean, delegue: boolean): StudioPublicationTransition[] {
  return STUDIO_PUBLICATION_ACTIONS.filter((action) => {
    if (!controlerTransition(action, { ...dims, manifeste: row.manifest !== null, actualite: freshness }, "-").ok) return false;
    if (action === "diffuser" && (freshness === "perimee" || !row.approvedManifestHash)) return false;
    if (ACTIONS_BLOQUEES_PAR_OBSERVATION.includes(action) && controlerObservationsBloquantes(row.manifest)) return false;
    if (archived && action !== "retirer") return false;
    const refus = projectAccessRefusal(access, actorId, besoinTransition(action), ciblePublication(row));
    // Délégation d'approbation (EX-085) : approuver ou refuser seulement, jamais diffuser ; la réservation d'un autre bloque toujours.
    if (refus?.status === 403 && delegue && (action === "approuver" || action === "refuser")) return true;
    return refus === null;
  });
}

/**
 * Vues des dossiers : variantes sources, actualité, remplacement, retrait et droits calculés en une passe. `withEvents`
 * (lecture d'un dossier, réponse d'une transition) vaut aussi contrôle exact des documents ; une liste lit le cache seul.
 */
async function views(q: Querier, access: AccessibleProject, actorId: string, rows: PublicationRow[], withEvents = false): Promise<StudioPublicationView[]> {
  if (!rows.length) return [];
  const states = await variantStates(q, rows.flatMap(sourceIds));
  const variantIds = [...new Set(rows.map((r) => r.variantId))];
  // Remplacement d'un dossier antérieur au lot E.4 (sans colonne de remplacement) : diffusion plus récente de la même variante.
  const legacy = rows.some((r) => r.diffusionStatus === null && r.diffusedAt);
  const diffused = legacy
    ? await q.select({
      id: studioPublications.id, variantId: studioPublications.variantId, diffusedAt: studioPublications.diffusedAt, status: studioPublications.status,
      // Contenu seul (pas le manifeste entier) : la diffusion déduite ne compare que des dossiers de même contenu.
      manifest: sql<{ contenu?: string } | null>`jsonb_build_object('contenu', coalesce(${studioPublications.manifest}->>'contenu', ${studioPublications.package}->>'contenu'))`,
    }).from(studioPublications).where(inArray(studioPublications.variantId, variantIds))
    : [];
  const eventsRows = await q.select().from(studioPublicationEvents).where(inArray(studioPublicationEvents.publicationId, rows.map((r) => r.id)))
    .orderBy(asc(studioPublicationEvents.createdAt), asc(studioPublicationEvents.id));
  const mails = await emails(q, [...rows.flatMap((r) => [r.createdBy, r.approvedBy, r.diffusedBy, r.replacedBy]), ...eventsRows.map((e) => e.authorId)]);
  const who = (id: string | null) => (id ? { id, email: mails.get(id) ?? "" } : null);
  const regenerated = await regeneratedDocuments(q, access, rows, states, withEvents);
  // Lecture exacte : contrôles relus maintenant (IF-009), comparés au manifeste figé ; une liste ne les vérifie pas.
  const controlesCourants = new Map<string, ManifesteControles | null>();
  if (withEvents) for (const row of rows) if (row.manifest) controlesCourants.set(row.id, await controlesDe(q, row.studyId, perimetreControle(row.manifest.sources, row.manifest.dossier), (row.manifest.controles?.regles ?? []).some((r) => r.type === "metre")));
  const delegables = await delegationsUtilisables(q, actorId, rows);
  return rows.map((row) => {
    const variant = states.get(row.variantId);
    // Documents : comparés si régénérés (lecture exacte ou cache), sinon « non vérifiée » ; jamais « à jour » par défaut.
    const vue = row.manifest ? actualiteVue(row.manifest, currentSources(row.manifest, states), currentNames(access, variant), regenerated.get(row.id), withEvents ? controlesCourants.get(row.id) ?? null : undefined) : null;
    const drift = vue ? vue.ecarts : driftOf(access, row, states);
    const freshness = vue ? vue.actualite : actualiteDe(drift);
    const documentsCheck: ControleDocuments = vue ? vue.documents : "non-verifiee";
    // Dossier antérieur au lot E.4 : remplacement déduit de la diffusion plus récente (statut combiné inchangé).
    const later = row.replacedByPublicationId === null && row.diffusionStatus === null ? diffusionPlusRecente(row, memeContenu(contenuDe(row.manifest ?? row.package), diffused)) : null;
    const derived = dimensionsDe(row);
    const dims: Dimensions = later && derived.diffusion === "diffuse" ? { ...derived, diffusion: "remplace" } : derived;
    const replacedBy = row.replacedByPublicationId ?? later;
    const own = eventsRows.filter((e) => e.publicationId === row.id);
    const retrait = dims.diffusion === "retire" ? own.filter((e) => e.action === "retirer").at(-1) : undefined;
    const view: StudioPublicationView = {
      id: row.id, projectId: row.projectId, studyId: row.studyId, variantId: row.variantId, variantName: variant?.name ?? "", title: row.title,
      revisionId: row.revisionId, documentHash: row.documentHash, contenu: contenuDe(row.manifest ?? row.package), status: row.status,
      workStatus: dims.travail, diffusionStatus: dims.diffusion,
      manifest: row.manifest, manifestHash: row.manifestHash, manifestBuiltAt: row.manifestBuiltAt?.toISOString() ?? null,
      createdBy: who(row.createdBy)!, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
      approval: row.approvedRevisionId && row.approvedDocumentHash
        ? { revisionId: row.approvedRevisionId, documentHash: row.approvedDocumentHash, manifestHash: row.approvedManifestHash, by: who(row.approvedBy), at: row.approvedAt?.toISOString() ?? null, delegationId: row.approvedDelegationId ?? null } : null,
      approvedSelfControl: row.approvedRevisionId ? row.approvedSelfControl ?? null : null,
      diffusion: row.package && row.packageHash
        ? { by: who(row.diffusedBy), at: row.diffusedAt?.toISOString() ?? null, packageHash: row.packageHash, manifestHash: row.package.manifestHash ?? null, files: row.package.files } : null,
      headRevisionId: variant?.headRevisionId ?? row.revisionId, freshness, drift, documentsCheck,
      replacedBy,
      replacement: replacedBy ? { publicationId: replacedBy, by: who(row.replacedBy), at: row.replacedAt?.toISOString() ?? null } : null,
      withdrawal: retrait ? { by: who(retrait.authorId)!, at: retrait.createdAt.toISOString(), comment: retrait.comment } : null,
      allowed: allowedFor(access, actorId, dims, row, freshness, variant ? variant.archivedAt !== null || variant.studyArchivedAt !== null : true, delegables.has(row.id)),
      delegation: null,
    };
    const delegable = delegables.get(row.id);
    // Proposée seulement à qui n'a pas le droit propre d'approuver (un approbateur décide en son nom).
    if (delegable && projectAccessRefusal(access, actorId, "approve", ciblePublication(row))?.status === 403) {
      view.delegation = { id: delegable.id, delegator: { id: delegable.delegatorId, email: delegable.delegatorEmail }, endsAt: delegable.endsAt, reason: delegable.reason };
    }
    if (withEvents) {
      view.events = own.map((e) => ({
        id: e.id, action: e.action, fromStatus: e.fromStatus, toStatus: e.toStatus, workStatus: e.workStatus, diffusionStatus: e.diffusionStatus,
        author: who(e.authorId)!, comment: e.comment, revisionId: e.revisionId, documentHash: e.documentHash, manifestHash: e.manifestHash,
        headRevisionId: e.headRevisionId, relatedPublicationId: e.relatedPublicationId, createdAt: e.createdAt.toISOString(), selfControl: e.selfControl ?? null, delegationId: e.delegationId ?? null, authority: e.authority ?? null,
      }));
    }
    return view;
  });
}

/** Variante de l'étude (déjà vérifiée du projet), sinon 404. */
async function variantOf(q: Querier, studyId: string, variantId: string) {
  const [variant] = await q.select().from(studioVariants).where(and(eq(studioVariants.id, variantId), eq(studioVariants.studyId, studyId))).limit(1);
  return variant ?? notFound();
}

async function revisionOf(q: Querier, variantId: string, revisionId: string) {
  const [revision] = await q.select({ id: studioRevisions.id, document: studioRevisions.document, createdAt: studioRevisions.createdAt }).from(studioRevisions)
    .where(and(eq(studioRevisions.id, revisionId), eq(studioRevisions.variantId, variantId))).limit(1);
  return revision ?? notFound();
}

type Study = Awaited<ReturnType<typeof studyOf>>;
type Variant = Awaited<ReturnType<typeof variantOf>>;
type Revision = Awaited<ReturnType<typeof revisionOf>>;
interface Dossier {
  manifest: StudioPublicationManifest; manifestHash: string; documentHash: string;
  meta: StudioPublicationPackage["meta"]; files: FichierPaquet[];
}
type FichierPaquet = { format: StudioPackageFormat; fileName: string; mime: string; body: Buffer };

/** Paramètres du contenu d'un dossier de publication (contenu, dossier de conception et présentations, usage). */
export interface ParamsContenu {
  contenu: ContenuPublication;
  dossierId?: string | undefined;
  presentations?: Readonly<Record<string, StudioPresentationPiece>> | undefined;
  usage?: string | null | undefined;
  /** Présentations relues d'un manifeste figé : réconciliées avec les pièces actuelles du dossier (pièce retirée écartée). */
  reconcilier?: boolean | undefined;
}
/** Paramètres relus d'un manifeste figé (les présentations sont celles de ses pièces, réconciliées avec le dossier actuel). */
export function paramsDe(m: StudioPublicationManifest | null): ParamsContenu {
  return {
    contenu: contenuDe(m), dossierId: m?.dossier?.id, usage: m?.usage ?? null, reconcilier: true,
    presentations: m?.dossier ? Object.fromEntries(m.dossier.pieces.map((p) => [p.documentId, p.presentation])) : undefined,
  };
}

/**
 * Fichiers d'un paquet selon son contenu : exports de la révision (complet, dessin 2D), ou PDF et JSON du dossier de
 * conception recalculés depuis ses révisions épinglées (EX-074), avec ses pièces contrôlées (EX-076). Les noms du projet
 * sont ceux, gelés, des métadonnées.
 */
async function fichiersDe(q: Querier, study: Study, variantId: string, revision: { id: string; document: StudioDocument }, meta: ManifesteMeta, params: ParamsContenu): Promise<{ files: FichierPaquet[]; dossier: ManifesteDossier | null; metreJoint: boolean }> {
  if (params.contenu !== "dossier-conception") {
    return { files: studioPackageFiles(validateStudioDocument(revision.document), revision.id, meta, `${study.id}|${variantId}`, params.contenu), dossier: null, metreJoint: false };
  }
  const d = await dossierPourPublication(q, { code: meta.projectCode, name: meta.projectName }, study, params.dossierId!, params.presentations ?? {}, { reconcilier: params.reconcilier === true });
  return { files: d.fichiers, dossier: d.manifeste, metreJoint: d.metreJoint };
}

/**
 * Contrôles de l'ensemble publié (IF-009) : jeu d'exigences en vigueur de l'étude (et règles du métré si un dossier
 * joint un métré), dernier contrôle enregistré de chaque révision source (exécution et conclusion normative, EX-068),
 * observations bloquantes des variantes sources avec leur résolution.
 */
async function controlesDe(q: Querier, studyId: string, sources: readonly { variantId: string; revisionId: string }[], metreJoint: boolean): Promise<ManifesteControles> {
  const regles: ManifesteControles["regles"] = [];
  const [jeu] = await q.select({ id: studioRequirementSets.id, version: studioRequirementSets.version }).from(studioRequirementSets)
    .where(eq(studioRequirementSets.studyId, studyId)).orderBy(desc(studioRequirementSets.version)).limit(1);
  if (jeu) regles.push({ type: "exigences", id: jeu.id, version: String(jeu.version) });
  if (metreJoint) for (const g of ["volume", "volume-deduit", "volume-net"] as const) regles.push({ type: "metre", id: STUDIO_REGLES_METRE[g].ruleId, version: STUDIO_REGLES_METRE[g].ruleVersion });
  const rapports: ManifesteControles["rapports"] = [];
  for (const s of sources) {
    const [c] = await q.select().from(studioRequirementChecks).where(and(eq(studioRequirementChecks.variantId, s.variantId), eq(studioRequirementChecks.revisionId, s.revisionId)))
      .orderBy(desc(studioRequirementChecks.createdAt), desc(studioRequirementChecks.id)).limit(1);
    if (!c) continue;
    const n = normativeDe(c.result);
    rapports.push({ controleId: c.id, variantId: s.variantId, revisionId: s.revisionId, version: c.setVersion ?? null, execution: n.execution, conclusion: n.conclusion, documentHash: c.documentHash });
  }
  const variantIds = [...new Set(sources.map((s) => s.variantId))];
  const obs = variantIds.length ? await q.select({ id: studioObservations.commentId, issueId: studioObservations.issueId, variantId: studioObservations.variantId, statut: studioObservations.statut })
    .from(studioObservations).where(and(inArray(studioObservations.variantId, variantIds), eq(studioObservations.gravite, "bloquante"))) : [];
  const ids = obs.map((o) => o.id);
  const decisions = ids.length ? await q.select({ observationId: studioObservationDecisions.observationId, nature: studioObservationDecisions.nature, portee: studioObservationDecisions.portee, at: studioObservationDecisions.at })
    .from(studioObservationDecisions).where(inArray(studioObservationDecisions.observationId, ids)).orderBy(asc(studioObservationDecisions.seq)) : [];
  const evenements = ids.length ? await q.select({ observationId: studioObservationEvents.observationId, action: studioObservationEvents.action, at: studioObservationEvents.at })
    .from(studioObservationEvents).where(inArray(studioObservationEvents.observationId, ids)).orderBy(asc(studioObservationEvents.seq)) : [];
  const observations: ManifesteControles["observations"] = obs.map((o) => ({
    issueId: o.issueId, observationId: o.id, variantId: o.variantId, gravite: "bloquante" as const, statut: o.statut,
    resolution: resolutionObservation(o.statut,
      decisions.filter((d) => d.observationId === o.id).map((d) => ({ nature: d.nature, portee: d.portee, at: d.at.toISOString() })),
      evenements.filter((e) => e.observationId === o.id).map((e) => ({ action: e.action, at: e.at.toISOString() }))).resolution,
  }));
  return { regles, rapports, observations };
}

/**
 * Dossier calculé depuis l'état présent : révision principale donnée, tête courante de chaque variante coordonnée,
 * noms actuels gelés dans les métadonnées, documents exportés de façon déterministe.
 */
async function construireDossier(q: Querier, access: ProjetNoms, study: Study, variant: Variant, revision: Revision, coordinated: readonly string[], params: ParamsContenu = { contenu: "complet" }): Promise<Dossier> {
  const contenu = params.contenu;
  const documentHash = studioDocumentHash(revision.document);
  const sources: ManifesteSource[] = [{ role: "principale", variantId: variant.id, revisionId: revision.id, documentHash }];
  for (const id of coordinated) {
    const other = await variantOf(q, study.id, id);
    const head = await revisionOf(q, other.id, other.headRevisionId);
    sources.push({ role: "coordonnee", variantId: other.id, revisionId: head.id, documentHash: studioDocumentHash(head.document) });
  }
  const meta: ManifesteMeta = { projectCode: access.code, projectName: access.name, studyName: study.name, variantName: variant.name, revisionCreatedAt: revision.createdAt.toISOString() };
  const { files, dossier, metreJoint } = await fichiersDe(q, study, variant.id, revision, meta, params);
  const documents = manifestDocumentsOf(files);
  if (contenu !== "dossier-conception") regenerationCache.set(regenerationKey(documentHash, meta, study.id, variant.id, contenu), documents);
  // IF-009 : périmètre de contrôle = toutes les sources de l'ensemble, pièces et métré du dossier compris.
  const controles = await controlesDe(q, study.id, perimetreControle(sources, dossier), metreJoint);
  const manifest = construireManifeste(sources, meta, documents, contenu, { usage: params.usage ?? null, controles, dossier });
  return { manifest, manifestHash: empreinteManifeste(manifest), documentHash, meta, files };
}
const coordinatedOf = (manifest: StudioPublicationManifest | null): string[] => manifest?.sources.filter((s) => s.role === "coordonnee").map((s) => s.variantId) ?? [];

interface JournalEntry {
  action: StudioPublicationAction; from: StudioPublicationStatus | null; to: StudioPublicationStatus; dims: Dimensions;
  authorId: string; comment: string | undefined | null; headRevisionId: string; at: Date; related?: string | null; delegationId?: string | null;
  /** OP-6 : marque d'un évènement `approuver`. */
  selfControl?: boolean | null;
  /** Base d'autorité (E5, CR-D6) : celle de la transition qui écrit l'entrée (création : rôle de projet). */
  authority: StudioPublicationAuthority;
}
async function journal(tx: Tx, row: Pick<PublicationRow, "id" | "revisionId" | "documentHash" | "manifestHash">, e: JournalEntry) {
  await tx.insert(studioPublicationEvents).values({
    id: newId("studio_publication_event"), publicationId: row.id, action: e.action, fromStatus: e.from, toStatus: e.to,
    workStatus: e.dims.travail, diffusionStatus: e.dims.diffusion, authorId: e.authorId, comment: e.comment ?? null,
    revisionId: row.revisionId, documentHash: row.documentHash, manifestHash: row.manifestHash, headRevisionId: e.headRevisionId,
    relatedPublicationId: e.related ?? null, selfControl: e.selfControl ?? null, delegationId: e.delegationId ?? null, authority: e.authority, createdAt: e.at,
  });
}

/** Refus de suppression d'un projet (E.4-06) : une publication diffusée ou retirée ne s'efface jamais. */
export const PUBLICATIONS_DIFFUSEES_MESSAGE =
  "Ce projet porte des publications Studio diffusées ou retirées : elles sont conservées et le projet ne peut pas être supprimé.";
export async function projectHasIssuedStudioPublications(q: Querier, projectId: string): Promise<boolean> {
  const [row] = await q.select({ id: studioPublications.id }).from(studioPublications)
    .where(and(eq(studioPublications.projectId, projectId), inArray(studioPublications.status, ["diffuse", "retire"]))).limit(1);
  return row !== undefined;
}

/** Page de publications : `limite` dossiers au plus, plus anciens que `avant` (identifiant de publication). */
export const studioPublicationsPageSchema = z.strictObject({
  limite: z.string().regex(/^[1-9]\d?$|^100$/).transform(Number),
  avant: z.string().min(1).max(100).optional(),
});
export type StudioPublicationsPage = z.output<typeof studioPublicationsPageSchema>;

/**
 * Publications d'une étude (tous statuts), plus récentes d'abord ; droit `read`. Avec `page`, une page seulement :
 * `suite` est l'identifiant à passer en `avant` pour la suivante (null à la fin) et `total` compte toute l'étude.
 */
export async function listStudyPublications(projectId: string, studyId: string, actorId: string, page?: StudioPublicationsPage): Promise<{ publications: StudioPublicationView[]; suite?: string | null; total?: number }> {
  const access = assertAccess(await loadProjectAccess(projectId, actorId), actorId, "read");
  const study = await studyOf(db, projectId, studyId);
  if (page) {
    const etude = and(eq(studioPublications.projectId, projectId), eq(studioPublications.studyId, study.id));
    const [compte] = await db.select({ total: count() }).from(studioPublications).where(etude);
    if (page.avant) {
      const [borne] = await db.select({ id: studioPublications.id }).from(studioPublications).where(and(etude, eq(studioPublications.id, page.avant))).limit(1);
      if (!borne) return notFound();
    }
    // Comparaison faite par la base : une date passée par JavaScript perd ses microsecondes et sauterait des dossiers.
    const plusAnciennes = page.avant
      ? sql`(${studioPublications.createdAt}, ${studioPublications.id}) < (SELECT b.created_at, b.id FROM studio_publications b WHERE b.id = ${page.avant})`
      : undefined;
    const lues = await db.select().from(studioPublications).where(and(etude, plusAnciennes))
      .orderBy(desc(studioPublications.createdAt), desc(studioPublications.id)).limit(page.limite + 1);
    const rendues = lues.slice(0, page.limite);
    return { publications: await views(db, access, actorId, rendues), suite: lues.length > page.limite ? rendues.at(-1)!.id : null, total: compte?.total ?? 0 };
  }
  const rows = await db.select().from(studioPublications).where(and(eq(studioPublications.projectId, projectId), eq(studioPublications.studyId, study.id)))
    .orderBy(desc(studioPublications.createdAt), desc(studioPublications.id));
  return { publications: await views(db, access, actorId, rows) };
}

/** Paquets diffusés du projet (diffusés puis retirés ou remplacés compris, marqués) : liste servie au module Documents (E.3-06). */
export async function listProjectStudioPackages(projectId: string, actorId: string) {
  const access = assertAccess(await loadProjectAccess(projectId, actorId), actorId, "read");
  const rows = await db.select().from(studioPublications)
    .where(and(eq(studioPublications.projectId, projectId), inArray(studioPublications.status, ["diffuse", "retire"])))
    .orderBy(desc(studioPublications.diffusedAt), desc(studioPublications.id));
  const studies = await db.select({ id: studioStudies.id, name: studioStudies.name }).from(studioStudies).where(eq(studioStudies.projectId, projectId));
  const names = new Map(studies.map((s) => [s.id, s.name]));
  const list = (await views(db, access, actorId, rows.filter((r) => r.package !== null))).map((v) => ({ ...v, studyName: names.get(v.studyId) ?? "" }));
  return { packages: list };
}

export async function readStudioPublication(projectId: string, studyId: string, publicationId: string, actorId: string): Promise<StudioPublicationView> {
  const access = assertAccess(await loadProjectAccess(projectId, actorId), actorId, "read");
  const study = await studyOf(db, projectId, studyId);
  const [row] = await db.select().from(studioPublications)
    .where(and(eq(studioPublications.id, publicationId), eq(studioPublications.studyId, study.id), eq(studioPublications.projectId, projectId))).limit(1);
  if (!row) return notFound();
  return (await views(db, access, actorId, [row], true))[0]!;
}

/** Nouveau dossier (travail `brouillon`, diffusion `non-diffuse`) d'une révision de la variante (tête par défaut), manifeste figé ; droit `write`. */
export async function createStudioPublication(projectId: string, studyId: string, variantId: string, actorId: string, input: StudioPublicationCreateInput): Promise<StudioPublicationView & { replayed: boolean }> {
  return db.transaction(async (tx) => {
    const access = await lockedAccess(tx, projectId, actorId);
    const study = await studyOf(tx, projectId, studyId);
    const variant = await variantOf(tx, study.id, variantId);
    const coordinated = [...new Set(input.coordinatedVariantIds ?? [])];
    // Portée étroite : un Concepteur de l'étude prépare un dossier de cette étude ; un Concepteur de la variante, un
    // dossier de cette seule variante (les variantes coordonnées demandées, même inconnues, ne font que restreindre).
    assertAccess(access, actorId, "write", { studyId: study.id, variantIds: [variant.id, ...coordinated] });
    const contenu: ContenuPublication = input.contenu ?? "complet";
    if (contenu === "dessin-2d" && coordinated.length) {
      throw new StudioRequestError(400, { error: "invalid_input", code: "drawing_coordinated_invalid", message: "Un dessin 2D indépendant se publie seul : aucune variante coordonnée." });
    }
    if (contenu === "dossier-conception" && coordinated.length) {
      throw new StudioRequestError(400, { error: "invalid_input", code: "dossier_coordinated_invalid", message: "Un dossier de conception porte ses propres sources : aucune variante coordonnée." });
    }
    const params: ParamsContenu = { contenu, dossierId: input.dossierId, presentations: input.presentations, usage: input.usage ?? null };
    if (coordinated.includes(variant.id)) {
      throw new StudioRequestError(400, { error: "invalid_input", code: "coordinated_variant_invalid", message: "Une variante coordonnée doit être distincte de la variante publiée." });
    }
    const revision = await revisionOf(tx, variant.id, input.revisionId ?? variant.headRevisionId);
    const title = input.title ?? `${study.name} — ${variant.name}`;
    if (input.requestId !== undefined) {
      const [previous] = await tx.select().from(studioPublications).where(and(eq(studioPublications.variantId, variant.id), eq(studioPublications.requestId, input.requestId))).limit(1);
      if (previous) {
        const same = (a: string[], b: string[]) => a.length === b.length && [...a].sort().every((x, i) => x === [...b].sort()[i]);
        if (previous.createdBy !== actorId || (input.revisionId !== undefined && previous.revisionId !== input.revisionId) || (input.title !== undefined && previous.title !== input.title)
          || (input.coordinatedVariantIds !== undefined && !same(coordinated, coordinatedOf(previous.manifest)))
          || contenuDe(previous.manifest) !== contenu || (previous.manifest?.dossier?.id ?? undefined) !== input.dossierId || (previous.manifest?.usage ?? undefined) !== input.usage) {
          throw new StudioRequestError(409, { error: "request_conflict", message: "Cet identifiant de requête est déjà utilisé pour un autre contenu ou auteur." });
        }
        return { ...(await views(tx, access, actorId, [previous], true))[0]!, replayed: true };
      }
    }
    if (study.archivedAt !== null || variant.archivedAt !== null) return studioArchivedRefusal();
    for (const id of coordinated) {
      const other = await variantOf(tx, study.id, id).catch(() => {
        throw new StudioRequestError(400, { error: "invalid_input", code: "coordinated_variant_invalid", variantId: id, message: "Variante coordonnée inconnue dans cette étude." });
      });
      if (other.archivedAt !== null) return studioArchivedRefusal();
    }
    const dossier = await construireDossier(tx, access, study, variant, revision, coordinated, params);
    // Un dossier de conception peut réunir les pièces d'autres variantes : il se prépare avec le droit sur toutes.
    assertAccess(access, actorId, "write", { studyId: study.id, variantIds: [variant.id, ...perimetreControle(dossier.manifest.sources, dossier.manifest.dossier).map((s) => s.variantId)] });
    const now = new Date();
    const dims: Dimensions = { travail: "brouillon", diffusion: "non-diffuse" };
    const row = {
      id: newId("studio_publication"), projectId, studyId: study.id, variantId: variant.id, revisionId: revision.id, documentHash: dossier.documentHash, title,
      status: statutCombine(dims), workStatus: dims.travail, diffusionStatus: dims.diffusion,
      manifest: dossier.manifest, manifestHash: dossier.manifestHash, manifestBuiltAt: now,
      requestId: input.requestId ?? null, createdBy: actorId, createdAt: now, updatedAt: now,
    };
    await tx.insert(studioPublications).values(row);
    await journal(tx, row, { action: "creer", from: null, to: row.status, dims, authorId: actorId, comment: input.comment, headRevisionId: variant.headRevisionId, at: now, authority: { base: "role-projet", role: access.role === "proprietaire" ? "proprietaire" : "editeur" } });
    const [stored] = await tx.select().from(studioPublications).where(eq(studioPublications.id, row.id)).limit(1);
    return { ...(await views(tx, access, actorId, [stored!], true))[0]!, replayed: false };
  });
}

/** Transition d'un dossier : dimensions de départ, droit, commentaire, manifeste examiné ou courant, journal. */
export async function transitionStudioPublication(projectId: string, studyId: string, publicationId: string, actorId: string, action: StudioPublicationTransition, input: StudioPublicationTransitionInput, ip?: string | null): Promise<StudioPublicationView> {
  return db.transaction(async (tx) => {
    const access = await lockedAccess(tx, projectId, actorId);
    const study = await studyOf(tx, projectId, studyId);
    const [row] = await tx.select().from(studioPublications)
      .where(and(eq(studioPublications.id, publicationId), eq(studioPublications.studyId, study.id), eq(studioPublications.projectId, projectId))).for("update");
    if (!row) return notFound();
    // Le besoin de la transition (`write`, `approve`, `publish`) porte aussi la réservation d'édition : celle d'un autre
    // compte la bloque (423), propriétaire compris. Approbateur et Diffuseur de portée projet (phase 2, OP-D3 c) approuvent
    // ou diffusent sans droit de modification.
    let controle: ResultatAutoControle | null;
    let delegationId: string | null = null;
    if (input.delegationId !== undefined) {
      // Délégation d'approbation (EX-085) : explicite, pour approuver ou refuser seulement, revérifiée ici ; la séparation
      // des responsabilités (OP-6) s'applique au délégué comme à tout approbateur.
      if (action !== "approuver" && action !== "refuser") {
        throw new StudioRequestError(400, { error: "invalid_input", code: "delegation_non_applicable", message: "Une délégation ne permet que d’approuver ou de refuser une publication." });
      }
      const now = new Date();
      const delegation = await delegationEmployable(tx, access, row, actorId, input.delegationId, now);
      delegationId = delegation.id;
      ({ controle } = await appliquerTransition(tx, access, study, row, actorId, action, input, "studio", baseAutorite(action, access, delegation.id), delegation.id));
      await journalDelegation(tx, delegation.id, "employer", actorId, now, { publicationId: row.id, publicationAction: action, comment: input.comment ?? null });
    } else {
      assertAccess(access, actorId, besoinTransition(action), ciblePublication(row));
      ({ controle } = await appliquerTransition(tx, access, study, row, actorId, action, input, "studio", baseAutorite(action, access)));
    }
    if (controle) {
      // OP-6 : approbation Studio journalisée avec sa marque (historique de la participation : famille `review.`).
      await audit(tx, {
        actorId, action: "review.approval.recorded", target: { type: "project", id: projectId },
        metadata: { projectId, publicationId: row.id, via: "studio", selfControl: controle.autoControle, revisionsAuteur: controle.revisionsAuteur, soumisParLui: controle.soumisParLui, manifestHash: row.manifestHash, ...(delegationId ? { delegationId } : {}) },
        ip: ip ?? null,
      });
    }
    const [stored] = await tx.select().from(studioPublications).where(eq(studioPublications.id, row.id)).limit(1);
    // Un dossier de conception a pu recevoir depuis la pièce d'une autre variante : le droit vaut aussi pour ce qui vient d'être figé.
    if (action === "actualiser") assertAccess(access, actorId, besoinTransition(action), ciblePublication(stored!));
    return (await views(tx, access, actorId, [stored!], true))[0]!;
  });
}

/** Voie d'une approbation : Studio (rôle de projet) ou revue externe (affectation nominative ; aucun e-mail rendu). */
export type VoieApprobation = "studio" | "revue";

/** Refus 422 `self_approval_forbidden` : motifs relevés et autres approbateurs nommés (sans e-mail pour la revue). */
async function refusAutoControle(tx: Tx, row: PublicationRow, actorId: string, controle: ResultatAutoControle, voie: VoieApprobation): Promise<never> {
  const approvers: ApprobateurPossible[] = await autresApprobateurs(tx, row.projectId, row.id, actorId, voie === "revue");
  throw new StudioRequestError(422, {
    error: "self_approval_forbidden", message: messageRefusAutoControle(controle),
    autoControle: true, revisionsAuteur: controle.revisionsAuteur, soumisParLui: controle.soumisParLui, approvers,
  });
}

/** Aperçu de l'auto-contrôle avant d'approuver (`GET …/controle-approbation`) : même règle que l'approbation. */
export interface ApercuControleApprobation {
  autoControle: boolean; revisionsAuteur: number; soumisParLui: boolean; autorise: boolean;
  /** Autres approbateurs nommés, renseignés seulement quand l'approbation serait refusée. */
  approvers: ApprobateurPossible[];
}
export async function apercuControleApprobation(q: Querier, row: PublicationRow, actorId: string, voie: VoieApprobation): Promise<ApercuControleApprobation> {
  const c = await controleApprobation(q, row, actorId);
  const autorise = c.decision === "autorise";
  return {
    autoControle: c.autoControle, revisionsAuteur: c.revisionsAuteur, soumisParLui: c.soumisParLui, autorise,
    approvers: autorise ? [] : await autresApprobateurs(q, row.projectId, row.id, actorId, voie === "revue"),
  };
}

/** Aperçu Studio pour l'utilisateur courant : même accès que l'approbation (`approve` sur le dossier, portées comprises). */
export async function controleApprobationStudio(projectId: string, studyId: string, publicationId: string, actorId: string): Promise<ApercuControleApprobation> {
  const access = assertAccess(await loadProjectAccess(projectId, actorId), actorId, "read");
  const study = await studyOf(db, projectId, studyId);
  const [row] = await db.select().from(studioPublications)
    .where(and(eq(studioPublications.id, publicationId), eq(studioPublications.studyId, study.id), eq(studioPublications.projectId, projectId))).limit(1);
  if (!row) return notFound();
  assertAccess(access, actorId, "approve", ciblePublication(row));
  return apercuControleApprobation(db, row, actorId, "studio");
}

/**
 * Corps commun d'une transition, droits déjà vérifiés par l'appelant sous la même transaction (route Studio : rôle de
 * projet ; revue externe : affectation d'approbation nominative, `lib/reviews.ts`) : statuts de départ, manifeste
 * courant recalculé, empreinte relue de la révision immuable, ensemble examiné, journal append-only.
 */
async function appliquerTransition(tx: Tx, access: ProjetNoms, study: Study, row: PublicationRow, actorId: string, action: StudioPublicationTransition, input: StudioPublicationTransitionInput, voie: VoieApprobation, authority: StudioPublicationAuthority, delegationId: string | null = null): Promise<{ controle: ResultatAutoControle | null }> {
  let controle: ResultatAutoControle | null = null;
  {
    const variant = await variantOf(tx, study.id, row.variantId);
    const dims = dimensionsDe(row);
    // Manifeste recalculé maintenant (têtes, noms et exporteurs actuels) : son empreinte fait foi pour l'actualité, de
    // sorte qu'un dossier dont seuls les octets d'export ont changé peut toujours être actualisé (jamais bloqué).
    const current = row.manifest
      ? await construireDossier(tx, access, study, variant, await revisionOf(tx, variant.id, variant.headRevisionId), coordinatedOf(row.manifest), paramsDe(row.manifest))
      : null;
    const freshness = current ? actualiteParEmpreinte(row.manifestHash, current.manifestHash) : actualiteDe(driftOf(access, row, await variantStates(tx, sourceIds(row))));
    const verdict = controlerTransition(action, { ...dims, manifeste: row.manifest !== null, actualite: freshness }, input.comment);
    if (!verdict.ok) throw new StudioRequestError(verdict.refus.status, verdict.refus.body);
    if (action !== "retirer" && (study.archivedAt !== null || variant.archivedAt !== null)) return studioArchivedRefusal();
    // IF-009 : observation bloquante ni résolue ni dérogée dans l'ensemble courant → soumission, approbation et diffusion refusées.
    if (ACTIONS_BLOQUEES_PAR_OBSERVATION.includes(action)) {
      const bloque = controlerObservationsBloquantes(current?.manifest ?? row.manifest);
      if (bloque) throw new StudioRequestError(bloque.status, bloque.body);
    }
    // Empreinte recalculée depuis la révision immuable : jamais crue sur parole.
    const revision = await revisionOf(tx, variant.id, row.revisionId);
    const actualHash = studioDocumentHash(revision.document);
    if (actualHash !== row.documentHash) throw new Error("studio_publication_hash_drift");
    const now = new Date();
    const vers = verdict.vers;
    const patch: Partial<typeof studioPublications.$inferInsert> = { status: statutCombine(vers), workStatus: vers.travail, diffusionStatus: vers.diffusion, updatedAt: now };
    let after: Pick<PublicationRow, "id" | "revisionId" | "documentHash" | "manifestHash"> = row;
    if (action === "approuver") {
      const refus = controlerEnsembleExamine(input, { manifestHash: row.manifestHash!, revisionId: row.revisionId, documentHash: actualHash });
      if (refus) throw new StudioRequestError(refus.status, refus.body);
      // OP-6 : séparation des responsabilités, après tous les autres contrôles (le refus 422 n'en masque aucun).
      controle = await controleApprobation(tx, row, actorId);
      if (controle.decision === "refuse") await refusAutoControle(tx, row, actorId, controle, voie);
      Object.assign(patch, {
        approvedRevisionId: row.revisionId, approvedDocumentHash: actualHash, approvedManifestHash: row.manifestHash, approvedBy: actorId, approvedAt: now,
        approvedSelfControl: controle.autoControle, approvedDelegationId: delegationId,
      });
    }
    if (action === "actualiser") {
      // Nouveau manifeste depuis les têtes courantes ; l'approbation précédente ne vaut plus (elle reste au journal).
      const head = await revisionOf(tx, variant.id, variant.headRevisionId);
      const dossier = current ?? await construireDossier(tx, access, study, variant, head, [], paramsDe(row.manifest));
      Object.assign(patch, {
        revisionId: head.id, documentHash: dossier.documentHash, manifest: dossier.manifest, manifestHash: dossier.manifestHash, manifestBuiltAt: now,
        approvedRevisionId: null, approvedDocumentHash: null, approvedManifestHash: null, approvedBy: null, approvedAt: null, approvedSelfControl: null, approvedDelegationId: null,
      });
      after = { id: row.id, revisionId: head.id, documentHash: dossier.documentHash, manifestHash: dossier.manifestHash };
    }
    if (action === "diffuser") {
      // Manifeste courant recalculé depuis les têtes et les noms actuels, comparé au manifeste approuvé (E.4-05).
      const refus = current ? controlerApprobation(row.approvedManifestHash, row.manifestHash, current.manifestHash) : controlerApprobation(null, null, "");
      if (refus || !current) {
        throw new StudioRequestError(refus!.status, {
          ...refus!.body, approvedRevisionId: row.approvedRevisionId, headRevisionId: variant.headRevisionId,
          drift: row.manifest && current
            ? ecartsManifeste(row.manifest, current.manifest.sources.map((s) => ({ variantId: s.variantId, headRevisionId: s.revisionId })), current.meta, current.manifest.documents) : [],
        });
      }
      const files: StudioPackageFile[] = [];
      for (const file of current.files) {
        const id = sha256(file.body);
        await tx.insert(volumes).values({ id, mime: file.mime, size: file.body.byteLength, ...(await colonnesVolume(file.body, file.mime)), createdAt: now }).onConflictDoNothing();
        files.push({ format: file.format, fileName: file.fileName, mime: file.mime, size: file.body.byteLength, sha256: id });
      }
      const pkg: StudioPublicationPackage = { schema: "studio-publication-package/1", ...(current.manifest.contenu ? { contenu: current.manifest.contenu } : {}), revisionId: row.revisionId, documentHash: actualHash, meta: current.meta, files, manifestHash: current.manifestHash };
      Object.assign(patch, { package: pkg, packageHash: studioPackageHash(pkg), diffusedBy: actorId, diffusedAt: now });
      // Remplacement (E.4-06) : les diffusions encore en vigueur de la même variante ET du même contenu (`memeContenu` :
      // un dessin 2D ne remplace pas un paquet complet, ni l'inverse) sont marquées remplacées et journalisées.
      const previous = await tx.select().from(studioPublications).where(and(
        eq(studioPublications.variantId, row.variantId), ne(studioPublications.id, row.id),
        or(eq(studioPublications.diffusionStatus, "diffuse"), and(isNull(studioPublications.diffusionStatus), eq(studioPublications.status, "diffuse"), isNull(studioPublications.replacedAt))),
      )).for("update").then((rows) => memeContenu(contenuDe(row.manifest), rows));
      for (const old of previous) {
        // Dossier antérieur au lot E.4 déjà remplacé par une diffusion plus récente : son remplacement (déduit) est conservé.
        if (old.diffusionStatus === null && diffusionPlusRecente(old, previous) !== null) continue;
        const oldDims = dimensionsDe(old);
        const replaced: Dimensions = { travail: oldDims.travail, diffusion: "remplace" };
        await tx.update(studioPublications).set({
          status: statutCombine(replaced), workStatus: replaced.travail, diffusionStatus: replaced.diffusion,
          replacedByPublicationId: row.id, replacedBy: actorId, replacedAt: now, updatedAt: now,
        }).where(eq(studioPublications.id, old.id));
        await journal(tx, old, { action: "remplacer", from: old.status, to: statutCombine(replaced), dims: replaced, authorId: actorId, comment: input.comment, headRevisionId: variant.headRevisionId, at: now, related: row.id, authority });
      }
    }
    await tx.update(studioPublications).set(patch).where(eq(studioPublications.id, row.id));
    await journal(tx, after, { action, from: row.status, to: statutCombine(vers), dims: vers, authorId: actorId, comment: input.comment, headRevisionId: variant.headRevisionId, at: now, selfControl: controle?.autoControle ?? null, delegationId, authority });
  }
  return { controle };
}

/** État d'une publication lu par la revue externe : dimensions, empreinte du manifeste courant, actualité. */
export interface PublicationReviewState {
  id: string; projectId: string; studyId: string; variantId: string; title: string; revisionId: string; documentHash: string;
  workStatus: StudioPublicationWorkStatus; diffusionStatus: StudioPublicationDiffusionStatus;
  manifest: StudioPublicationManifest | null; manifestHash: string | null; approvedManifestHash: string | null;
  approvedBy: string | null; approvedAt: Date | null; headRevisionId: string; freshness: Actualite;
  /** OP-6 : marque de l'approbation en vigueur (null : avant le lot ou non approuvée). */
  approvedSelfControl: boolean | null;
}
export async function publicationReviewState(q: Querier, project: ProjetNoms, publicationId: string, projectId: string): Promise<PublicationReviewState | null> {
  const [row] = await q.select().from(studioPublications).where(and(eq(studioPublications.id, publicationId), eq(studioPublications.projectId, projectId))).limit(1);
  if (!row) return null;
  const states = await variantStates(q, sourceIds(row));
  const drift = driftOf(project, row, states);
  const dims = dimensionsDe(row);
  return {
    id: row.id, projectId: row.projectId, studyId: row.studyId, variantId: row.variantId, title: row.title, revisionId: row.revisionId, documentHash: row.documentHash,
    workStatus: dims.travail, diffusionStatus: dims.diffusion, manifest: row.manifest, manifestHash: row.manifestHash, approvedManifestHash: row.approvedManifestHash,
    approvedBy: row.approvedBy, approvedAt: row.approvedAt, headRevisionId: states.get(row.variantId)?.headRevisionId ?? row.revisionId, freshness: actualiteDe(drift),
    approvedSelfControl: row.approvedRevisionId ? row.approvedSelfControl ?? null : null,
  };
}

/**
 * Fichiers figés d'une publication candidate (revue externe, phase 4) : régénérés depuis SA révision immuable et ses
 * métadonnées gelées, puis comparés empreinte par empreinte au manifeste figé. `mismatch` liste les formats dont
 * l'empreinte diffère (exporteurs changés depuis) : un paquet de revue n'est alors pas partagé (il serait faux).
 */
export async function frozenPublicationFiles(q: Querier, publicationId: string, projectId: string): Promise<{
  publication: PublicationRow; files: { format: StudioPackageFormat; fileName: string; mime: string; body: Buffer; sha256: string }[]; mismatch: string[];
} | null> {
  const [row] = await q.select().from(studioPublications).where(and(eq(studioPublications.id, publicationId), eq(studioPublications.projectId, projectId))).limit(1);
  if (!row || !row.manifest || !row.manifestHash) return null;
  const revision = await revisionOf(q, row.variantId, row.revisionId);
  if (studioDocumentHash(revision.document) !== row.documentHash) throw new Error("studio_publication_hash_drift");
  const generated = (await fichiersDe(q, await studyOf(q, row.projectId, row.studyId), row.variantId, revision, row.manifest.meta, paramsDe(row.manifest))).files;
  const files = generated.map((f) => ({ ...f, sha256: sha256(f.body) }));
  const mismatch = row.manifest.documents
    .filter((d) => !files.some((f) => f.format === d.format && f.sha256 === d.sha256))
    .map((d) => d.format);
  if (empreinteManifeste(row.manifest) !== row.manifestHash) mismatch.push("manifest");
  return { publication: row, files, mismatch };
}

/**
 * Approbation ou refus par un approbateur externe nommé (OP-D7 a) : les MÊMES transitions Studio (`approuver` exige
 * l'empreinte du manifeste examiné, `refuser` un motif), le même journal, aucun statut d'approbation concurrent.
 * L'autorisation (affectation d'approbation valide sur un paquet partagé identique au manifeste courant) est vérifiée
 * par l'appelant (`lib/reviews.ts`) sous cette même transaction. La réservation d'édition d'un autre compte bloque
 * (423) comme pour toute transition ; la diffusion reste une opération distincte, jamais ouverte à la revue.
 */
export async function decideStudioPublicationByReview(tx: Tx, project: ProjetNoms & { id: string; editingLock: AccessibleProject["editingLock"] }, publicationId: string, actorId: string, action: "approuver" | "refuser", input: StudioPublicationTransitionInput): Promise<{ row: PublicationRow; controle: ResultatAutoControle | null }> {
  // Même sérialisation qu'une transition Studio : verrou du projet, réservation d'édition relue sous ce verrou.
  await lockProject(tx, project.id);
  const [current] = await tx.select({ editingLock: projects.editingLock }).from(projects).where(eq(projects.id, project.id)).limit(1);
  const lock = activeLock({ editingLock: current?.editingLock ?? project.editingLock });
  if (lock && lock.userId !== actorId) throw new StudioRequestError(423, { error: "locked", message: lockedMessage(lock), lock });
  const [row] = await tx.select().from(studioPublications).where(and(eq(studioPublications.id, publicationId), eq(studioPublications.projectId, project.id))).for("update");
  if (!row) return notFound();
  const study = await studyOf(tx, project.id, row.studyId);
  const { controle } = await appliquerTransition(tx, project, study, row, actorId, action, input, "revue", { base: "revue-externe" });
  const [stored] = await tx.select().from(studioPublications).where(eq(studioPublications.id, row.id)).limit(1);
  return { row: stored!, controle };
}

async function packageOf(projectId: string, studyId: string, publicationId: string, actorId: string) {
  assertAccess(await loadProjectAccess(projectId, actorId), actorId, "read");
  const study = await studyOf(db, projectId, studyId);
  const [row] = await db.select().from(studioPublications)
    .where(and(eq(studioPublications.id, publicationId), eq(studioPublications.studyId, study.id), eq(studioPublications.projectId, projectId))).limit(1);
  if (!row) return notFound();
  if (!row.package || !row.packageHash) throw new StudioRequestError(404, { error: "not_found", message: "Aucun paquet diffusé pour cette publication." });
  return { row, pkg: row.package };
}

/** Fichier figé d'un paquet (diffusé, remplacé ou retiré : l'historique reste lisible) ; contenu vérifié contre son empreinte. */
export async function readStudioPackageFile(projectId: string, studyId: string, publicationId: string, actorId: string, format: string) {
  // Portée `documents` : la famille `studio` ou ce paquet (`studio:<publication>`, kind du catalogue Documents).
  assertAccess(await loadProjectAccess(projectId, actorId), actorId, "export", { document: { famille: "studio", kind: `studio:${publicationId}` } });
  const { row, pkg } = await packageOf(projectId, studyId, publicationId, actorId);
  const file = pkg.files.find((f) => f.format === format);
  if (!file) return notFound();
  const [volume] = await db.select().from(volumes).where(eq(volumes.id, file.sha256)).limit(1);
  const contenu = await contenuVolume(volume);
  if (!contenu || sha256(contenu) !== file.sha256) throw new Error("studio_package_volume_corrupt");
  return { file, content: contenu, status: row.status, diffusionStatus: dimensionsDe(row).diffusion, packageHash: row.packageHash! };
}

/** Recalcule les exports depuis la révision et les métadonnées gelées : mêmes empreintes = paquet reproductible. */
export async function verifierPaquet(projectId: string, studyId: string, publicationId: string, actorId: string) {
  const { row, pkg } = await packageOf(projectId, studyId, publicationId, actorId);
  const revision = await revisionOf(db, row.variantId, pkg.revisionId);
  const recomputed = (await fichiersDe(db, await studyOf(db, row.projectId, row.studyId), row.variantId, revision, pkg.meta, pkg.contenu === "dossier-conception" ? paramsDe(row.manifest) : { contenu: contenuDe(pkg) })).files;
  const files = pkg.files.map((f) => {
    const again = recomputed.find((r) => r.format === f.format);
    const h = again ? sha256(again.body) : null;
    return { format: f.format, stored: f.sha256, recomputed: h, identical: h === f.sha256 };
  });
  // Le paquet reprend les empreintes de documents du manifeste approuvé (lot E.4 ; sans objet pour un paquet antérieur).
  const manifestDocuments = row.manifest && pkg.manifestHash === row.approvedManifestHash
    ? pkg.files.every((f) => row.manifest!.documents.some((d) => d.format === f.format && d.sha256 === f.sha256)) : null;
  return {
    publicationId: row.id, packageHash: row.packageHash!, packageHashRecomputed: studioPackageHash(pkg),
    documentHash: studioDocumentHash(revision.document), manifestHash: pkg.manifestHash ?? null, manifestDocuments, files,
    identical: files.every((f) => f.identical) && studioPackageHash(pkg) === row.packageHash && manifestDocuments !== false,
  };
}
