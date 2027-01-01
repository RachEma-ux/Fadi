/**
 * Persistance locale (IndexedDB via Dexie — docs/architecture.md, « Sync and
 * offline, designed from the start ») :
 *
 * - `lots` : chaque lot de commandes de l'Atelier est d'abord enregistré ici,
 *   avec la révision sur laquelle il s'appuie, puis envoyé au serveur dans
 *   l'ordre ; il n'en sort qu'une fois validé (ou abandonné explicitement
 *   après un conflit). Une coupure réseau ou un rechargement ne le perd pas.
 * - `modelCache` : le dernier modèle typé lu sur le serveur (instantané et
 *   révision), pour ouvrir l'Atelier sans réseau (lecture et dessin,
 *   synchronisation différée).
 * - `keyValue` : le cache des requêtes déshydraté (`query-persister`).
 * - `studioBrouillons` (Studio, versions 5–6) : par utilisateur et par variante, le brouillon hors ligne (révision de base, pas de commandes
 *   non enregistrés) et les enveloppes non confirmées avec leurs `requestId` et `baseRevisionId`, rejouées telles
 *   quelles au retour du réseau (`modules/studio/hors-ligne/`). Rien ne l'efface hormis un enregistrement confirmé
 *   ou un abandon explicite ; une mise à jour du service worker ne touche jamais IndexedDB.
 * - `studioContextes` (Studio, versions 5–6) : la dernière version lue de chaque variante, par utilisateur, pour
 *   rouvrir la planche sans réseau.
 *   Les deux tables Studio sont vidées à la déconnexion et quand un autre utilisateur se connecte sur l'appareil
 *   (`auth-context`) ; chaque clé commence par l'identifiant de l'utilisateur. La version 6 ajoute ce propriétaire :
 *   les lignes de la version 5, sans propriétaire, ne peuvent être attribuées à personne : elles ne sont jamais rejouées
 *   sous un autre compte.
 * - `quarantaine` (MIG-COEX-04, ADR-STUDIO-PILOTE-01 P-12, règle « ne jamais supprimer » amendée en P-13 : actions de maintenance déclarées seulement) : les données locales qu'une
 *   montée de version ne peut attribuer à aucun propriétaire (brouillons et contextes Studio v5, lots de l'Atelier
 *   antérieurs à la v7) n'y sont plus vidées : elles sont copiées telles quelles en quarantaine, puis retirées de leur
 *   table d'origine (jamais relues, comptées ni rejouées). La quarantaine se consulte et s'exporte (Paramètres, « Données
 *   conservées par ce navigateur ») ; l'oubli d'un projet n'y touche pas. BD-7.1 (chantier base-donnees, constat A2) : elle
 *   est vidée par `forgetDevice` (déconnexion, session perdue, autre compte : ses lignes, de propriétaire inconnu, ne
 *   doivent pas être lues par le compte suivant) et bornée dans le temps (`DUREE_QUARANTAINE_MS`, élaguée à l'ouverture).
 *
 * Les caches de lecture restent facultatifs. La file d'écriture, elle,
 * expose tout échec : le brouillon reste en mémoire et peut être enregistré
 * à nouveau, sans annoncer une sauvegarde durable avant la réponse d'IndexedDB.
 */
import Dexie, { type EntityTable } from "dexie";
import { demanderPersistanceStockage } from "./persistance-stockage";
import { estErreurQuota, MESSAGE_PLACE_PLEINE_SANS_MESURE, messagePlacePleine, mesurerPlace, retraitsPermis, type PlaceOccupee } from "./place-locale";
import { FileEcritures } from "./file-ecritures";

/** Un cache clé / valeur générique : le cache des requêtes TanStack Query déshydraté (`query-persister`). */
export interface KeyValueEntry {
  key: string;
  value: string;
  updatedAt: string;
}

/**
 * Photo de la Communication en attente d'envoi (lot COM-13) : déjà compressée sur l'appareil, gardée jusqu'à ce que le
 * serveur ait accepté le message qui la joint ; propre au compte et au projet, oubliée avec eux.
 */
export interface ComPhotoEntry {
  id: string;
  userId: string;
  projectId: string;
  conversationId: string;
  blob: Blob;
  mime: string;
  width: number;
  height: number;
  createdAt: string;
}

/** Dernier modèle typé lu sur le serveur pour un projet (JSON sérialisé). */
export interface ModelCacheEntry {
  projectId: string;
  modele: string;
  revision: number;
  nativeId: string;
  fetchedAt: string;
}

/** Lot de commandes de l'Atelier typé en attente d'envoi (cahier des charges §5.7) : une entrée par `requestId`. */
export interface LotEntry {
  /** `${projectId}|${requestId}` */
  id: string;
  /**
   * Propriétaire du lot (version 7, gestion des comptes) : posé par `putLot` d'après l'utilisateur connu de l'appareil ;
   * un lot n'est relu, compté ni rejoué que sous ce compte.
   */
  userId?: string;
  projectId: string;
  requestId: string;
  /** Enveloppe sérialisée (`atelier-commands/1`). */
  enveloppe: string;
  label: string;
  etat: "local" | "synchronisation" | "synchronise" | "conflit" | "refuse";
  detail: string | null;
  creeA: string;
  /** Objets tels que lus avant la modification (`LotEnAttente.lus`), sérialisés ; absent pour les autres lots. */
  lus?: string;
  ordre: number;
  /** Le compte était propriétaire du projet, selon le serveur, au moment de la commande : lu quand un autre onglet ne le sait pas. */
  proprietaire?: boolean;
}

/** Studio : brouillon hors ligne d'une variante (JSON validé par `modules/studio/hors-ligne/persistance.ts`). */
export interface StudioBrouillonEntry {
  /** `${userId}|${projectId}|${studyId}|${variantId}` */
  cle: string;
  /** Propriétaire : seul cet utilisateur relit ou rejoue ce brouillon. */
  userId: string;
  projectId: string;
  /** Jeton d'écriture (comparer-puis-écrire) : un autre onglet qui écrit le change. */
  stamp: string;
  donnees: string;
  majA: string;
}

/** Studio : dernière version lue d'une variante (contexte serveur sérialisé). */
export interface StudioContexteEntry {
  cle: string;
  userId: string;
  projectId: string;
  contexte: string;
  luA: string;
}

/** Clés de `mise-de-cote.ts` (suivies de l'identifiant du compte) dans la table `keyValue`. */
export const PREFIXE_MISE_DE_COTE = "mise-de-cote:";
/** Clé du brouillon local de la Planche d'un projet (table `keyValue`, `modules/atelier/nouveau/planche/brouillon.ts`). */
export const cleBrouillonPlanche = (projectId: string): string => `planche-brouillon:${projectId}`;

/** Donnée locale sans propriétaire mise en quarantaine par une montée de version (MIG-COEX-04). */
export interface QuarantaineEntry {
  /** `${table}|${version}|${clé d'origine}` */
  id: string;
  /** Table d'origine. */
  table: "lots" | "studioBrouillons" | "studioContextes";
  /** Version du schéma dont la montée l'a mise en quarantaine. */
  version: number;
  motif: "sans-proprietaire";
  /** Ligne d'origine, telle quelle (JSON). */
  donnees: string;
  misEnQuarantaineA: string;
}
export const SCHEMA_QUARANTAINE = "id, table, misEnQuarantaineA";

/**
 * BD-7.1 (chantier base-donnees, constat A2) : durée de conservation de la quarantaine, 30 jours. Justification
 * technique : ses lignes (brouillons Studio v5, lots de l'Atelier antérieurs à la v7) ne sont jamais rejouées — un lot
 * s'appuie sur une révision du modèle que le serveur a dépassée depuis (409) — ; elles ne servent qu'à l'examen manuel
 * après export. 30 jours, soit plus du double des 14 jours du cache des requêtes (`query-persister.ts`, `maxAge`),
 * laissent le temps d'ouvrir Paramètres et d'exporter, sans garder indéfiniment du contenu de projet d'un propriétaire
 * inconnu. Seule la table `quarantaine` est élaguée : aucune autre donnée n'est touchée.
 */
export const DUREE_QUARANTAINE_MS = 30 * 24 * 60 * 60 * 1000;

/** Table minimale élaguée (Dexie) : clés des lignes plus anciennes qu'une date ISO, puis suppression par clé. */
export interface TableQuarantaineElagable {
  where(index: "misEnQuarantaineA"): { below(limite: string): { primaryKeys(): Promise<string[]> } };
  bulkDelete(cles: string[]): Promise<unknown>;
}

/** Retire de la quarantaine les lignes plus anciennes que `DUREE_QUARANTAINE_MS` ; rend le nombre de lignes retirées. */
export async function elaguerQuarantaine(table: TableQuarantaineElagable, maintenant = Date.now()): Promise<number> {
  const limite = new Date(maintenant - DUREE_QUARANTAINE_MS).toISOString();
  const cles = await table.where("misEnQuarantaineA").below(limite).primaryKeys();
  if (cles.length) await table.bulkDelete(cles);
  return cles.length;
}

/**
 * BD-7.7 (chantier base-donnees, constat A8) : un échec de lecture locale avalé par `safe()` (valeur par défaut rendue)
 * est signalé dans la console, de façon structurée et sans contenu (opération et nom de l'erreur seulement) : « absent »
 * et « illisible » ne se confondent plus en silence. Aucun parcours de l'interface ne change.
 */
export function signalerEchecLocal(operation: string, cause: unknown): void {
  const nom = cause instanceof Error ? cause.name : typeof cause;
  try { console.warn("[fadi-local] lecture ou écriture locale en échec", { operation, erreur: nom }); } catch { /* console indisponible */ }
}

/** Événement émis quand la connexion IndexedDB est fermée (autre onglet plus récent) ou bloquée (BD-7.7). */
export const EVENEMENT_STOCKAGE_LOCAL = "fadi-stockage-local";
export type EtatConnexionLocale = "fermee-version" | "bloquee";

/** Cible minimale des gestionnaires de cycle de vie (Dexie : `db.on(...)`, `db.close()`). */
export interface ConnexionSurveillable {
  on(evenement: "versionchange" | "blocked", gestionnaire: () => unknown): void;
  close(): void;
}

/**
 * BD-7.7 (chantier base-donnees, constat A8) : un autre onglet monte le schéma (`versionchange`) : la connexion de cet
 * onglet est fermée et oubliée (la prochaine opération en rouvre une, ou échoue et le signale) au lieu de bloquer la
 * montée de l'autre onglet ; `blocked` : notre ouverture attend qu'un ancien onglet se ferme. Les deux cas sont annoncés
 * (console et événement `EVENEMENT_STOCKAGE_LOCAL`) ; l'interface n'en dépend pas.
 */
export function surveillerConnexion(d: ConnexionSurveillable, oublier: () => void): void {
  const annoncer = (etat: EtatConnexionLocale) => {
    try { console.warn("[fadi-local] connexion IndexedDB", { etat }); } catch { /* console indisponible */ }
    try { if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(EVENEMENT_STOCKAGE_LOCAL, { detail: { etat } })); } catch { /* sans DOM */ }
  };
  d.on("versionchange", () => {
    try { d.close(); } catch { /* déjà fermée */ }
    oublier();
    annoncer("fermee-version");
    return false;
  });
  d.on("blocked", () => { annoncer("bloquee"); });
}

/** Transaction minimale d'une montée de version (Dexie) : lecture, ajout et vidage d'une table. */
export interface TransactionMontee {
  table(nom: string): { toArray(): Promise<unknown[]>; bulkPut(lignes: unknown[]): Promise<unknown>; clear(): Promise<unknown> };
}
const CLES_ORIGINE: Record<QuarantaineEntry["table"], string> = { lots: "id", studioBrouillons: "cle", studioContextes: "cle" };

/**
 * Met en quarantaine toutes les lignes de `table` (aucune n'a de propriétaire attribuable) puis les retire de la table
 * d'origine : rien n'est perdu. Idempotent pour une même ligne (identifiant stable). Rend le nombre de lignes déplacées.
 */
export async function mettreEnQuarantaine(tx: TransactionMontee, table: QuarantaineEntry["table"], version: number, maintenant = new Date().toISOString()): Promise<number> {
  const lignes = await tx.table(table).toArray();
  if (lignes.length) {
    const cle = CLES_ORIGINE[table];
    await tx.table("quarantaine").bulkPut(lignes.map((ligne, i): QuarantaineEntry => {
      const origine = (ligne as Record<string, unknown>)[cle];
      return { id: `${table}|${version}|${typeof origine === "string" ? origine : `#${i}`}`, table, version, motif: "sans-proprietaire", donnees: JSON.stringify(ligne), misEnQuarantaineA: maintenant };
    }));
  }
  await tx.table(table).clear();
  return lignes.length;
}

/** Export de la quarantaine (fichier JSON lisible), lignes d'origine restituées. */
export function exportQuarantaine(entrees: readonly QuarantaineEntry[], maintenant = new Date().toISOString()): string {
  return JSON.stringify({
    format: "fadi-quarantaine-locale/1", exporteA: maintenant,
    entrees: entrees.map((e) => {
      let ligne: unknown;
      try { ligne = JSON.parse(e.donnees); } catch { ligne = e.donnees; }
      return { id: e.id, table: e.table, version: e.version, motif: e.motif, misEnQuarantaineA: e.misEnQuarantaineA, ligne };
    }),
  }, null, 2);
}

class FadiLocalDb extends Dexie {
  modelCache!: EntityTable<ModelCacheEntry, "projectId">;
  keyValue!: EntityTable<KeyValueEntry, "key">;
  lots!: EntityTable<LotEntry, "id">;
  studioBrouillons!: EntityTable<StudioBrouillonEntry, "cle">;
  studioContextes!: EntityTable<StudioContexteEntry, "cle">;
  comPhotos!: EntityTable<ComPhotoEntry, "id">;
  quarantaine!: EntityTable<QuarantaineEntry, "id">;

  constructor() {
    super("fadi-local");
    this.version(1).stores({ outbox: "id, projectId", modelCache: "projectId" });
    this.version(2).stores({ outbox: "id, projectId", modelCache: "projectId", keyValue: "key" });
    this.version(3).stores({ outbox: "id, projectId", modelCache: "projectId", keyValue: "key", lots: "id, projectId, ordre" });
    // Lot 4 (bascule) : la file clé / valeur de l'ancien moteur disparaît ; le cache de modèle change de forme (vidé).
    this.version(4)
      .stores({ outbox: null, modelCache: "projectId", keyValue: "key", lots: "id, projectId, ordre" })
      .upgrade((tx) => tx.table("modelCache").clear());
    // Studio hors ligne : deux tables ajoutées, aucune table existante modifiée (les lots de l'Atelier sont intacts).
    this.version(5).stores({ modelCache: "projectId", keyValue: "key", lots: "id, projectId, ordre", studioBrouillons: "cle, projectId", studioContextes: "cle, projectId" });
    // Studio : propriétaire dans chaque clé ; les lignes v5 sans propriétaire ne sont attribuables à personne : mises en
    // quarantaine (MIG-COEX-04), jamais supprimées.
    this.version(6)
      .stores({ modelCache: "projectId", keyValue: "key", lots: "id, projectId, ordre", studioBrouillons: "cle, userId, projectId", studioContextes: "cle, userId, projectId", quarantaine: "id, table, misEnQuarantaineA" })
      .upgrade(async (tx) => { await mettreEnQuarantaine(tx, "studioBrouillons", 6); await mettreEnQuarantaine(tx, "studioContextes", 6); });
    // Gestion des comptes (phase 2) : propriétaire de chaque lot de l'Atelier ; les lots antérieurs, sans propriétaire,
    // ne sont attribuables à personne et ne doivent jamais être rejoués sous un autre compte (supprimés, comme Studio v6).
    this.version(7)
      .stores({ modelCache: "projectId", keyValue: "key", lots: "id, projectId, ordre, userId", studioBrouillons: "cle, userId, projectId", studioContextes: "cle, userId, projectId", quarantaine: "id, table, misEnQuarantaineA" })
      .upgrade(async (tx) => { await mettreEnQuarantaine(tx, "lots", 7); });
    // Communication (lot COM-13) : photos en attente d'envoi, table ajoutée, aucune table existante modifiée.
    this.version(8).stores({ modelCache: "projectId", keyValue: "key", lots: "id, projectId, ordre, userId", studioBrouillons: "cle, userId, projectId", studioContextes: "cle, userId, projectId", comPhotos: "id, userId, projectId", quarantaine: "id, table, misEnQuarantaineA" });
    // MIG-COEX-04 : la quarantaine existe aussi sur les appareils déjà passés en v8 (table ajoutée, rien d'autre ne change).
    this.version(9).stores({ modelCache: "projectId", keyValue: "key", lots: "id, projectId, ordre, userId", studioBrouillons: "cle, userId, projectId", studioContextes: "cle, userId, projectId", comPhotos: "id, userId, projectId", quarantaine: "id, table, misEnQuarantaineA" });
  }
}

let db: FadiLocalDb | null = null;

/** Utilisateur connu de l'appareil (`auth-context`) ; `null` tant qu'aucun n'est connu (aucun filtre : tests unitaires). */
let owner: string | null = null;
const ownedBy = (entry: Pick<LotEntry, "userId">) => owner === null || entry.userId === owner;
function open(): FadiLocalDb | null {
  if (db) return db;
  try {
    if (typeof indexedDB === "undefined") return null;
    const d = new FadiLocalDb();
    db = d;
    // BD-7.7 : gestionnaires de cycle de vie ; leur absence (Dexie simulée des tests) n'empêche pas l'ouverture.
    try { surveillerConnexion(d, () => { if (db === d) db = null; }); } catch { /* sans gestionnaires */ }
    // BD-7.1 : quarantaine élaguée une fois par ouverture ; un échec ne bloque rien et est signalé.
    try { void elaguerQuarantaine(d.quarantaine).catch((cause: unknown) => signalerEchecLocal("quarantaine.elaguer", cause)); }
    catch (cause) { signalerEchecLocal("quarantaine.elaguer", cause); }
    return d;
  } catch {
    return null;
  }
}

async function safe<T>(fn: (d: FadiLocalDb) => Promise<T>, fallback: T, operation = "local-store"): Promise<T> {
  const d = open();
  if (!d) return fallback;
  try {
    return await fn(d);
  } catch (cause) {
    // BD-7.7 : la valeur par défaut reste rendue (comportement inchangé), mais l'échec est signalé.
    signalerEchecLocal(operation, cause);
    return fallback;
  }
}

export class LocalPersistenceError extends Error {
  constructor(message = "Le stockage local est indisponible. La conservation sur cet appareil n’est pas confirmée.", options?: ErrorOptions) {
    super(message, options);
    this.name = "LocalPersistenceError";
  }
}

async function checked<T>(fn: (d: FadiLocalDb) => Promise<T>): Promise<T> {
  const d = open();
  if (!d) throw new LocalPersistenceError();
  try { return await fn(d); }
  catch (cause) { throw new LocalPersistenceError(undefined, { cause }); }
}

async function mesurer(d: FadiLocalDb): Promise<PlaceOccupee> {
  const total = await Promise.resolve(typeof navigator === "undefined" ? undefined : navigator.storage?.estimate?.()).then((e) => e?.usage ?? null, () => null);
  return mesurerPlace(d, total);
}

/** Dernier refus d'écriture faute de place, en clair ; `null` quand tout ce qui avait été refusé est enregistré ou retiré. */
let placePleine: string | null = null;
const placeListeners = new Set<() => void>();
function annoncerPlace(message: string | null) {
  if (placePleine === message) return;
  placePleine = message;
  for (const listener of placeListeners) listener();
}
export const placePleineStore = {
  get: (): string | null => placePleine,
  subscribe(listener: () => void): () => void { placeListeners.add(listener); return () => placeListeners.delete(listener); },
};

const file = new FileEcritures();
/** Clés dont la dernière écriture a été refusée faute de place : une écriture réussie ailleurs n'efface pas l'explication. */
const refuseesFautePlace = new Set<string>();
function plusRefusee(...cles: string[]) {
  for (const c of cles) refuseesFautePlace.delete(c);
  if (!refuseesFautePlace.size) annoncerPlace(null);
}
/** Change quand les files en mémoire sont oubliées (déconnexion, autre compte) : rien n'est plus rejoué de ce qui précède. */
let epoque = 0;
const cleValeur = (key: string) => `valeur|${key}`, cleLot = (id: string) => `lot|${id}`, clePhoto = (id: string) => `photo|${id}`;

/**
 * Écriture vérifiée (CPT-136), dans la file de sa clé. Sur un refus faute de place, ce qui se relit au serveur est retiré
 * pièce par pièce (`retraitsPermis`) et l'écriture est tentée à nouveau ; si la place manque encore, l'erreur dit ce qui
 * l'occupe.
 */
function checkedWrite<T>(cle: string, fn: (d: FadiLocalDb) => Promise<T>): Promise<T> {
  const demandee = epoque;
  return file.parCles([cle], () => ecrireVerifie(cle, demandee, fn));
}
async function ecrireVerifie<T>(cle: string, demandee: number, fn: (d: FadiLocalDb) => Promise<T>): Promise<T> {
  const d = open();
  if (!d || demandee !== epoque) throw new LocalPersistenceError();
  const tenter = async (): Promise<{ ok: true; valeur: T } | { ok: false; cause: unknown }> => {
    try { const valeur = await fn(d); plusRefusee(cle); return { ok: true, valeur }; }
    catch (cause) { return { ok: false, cause }; }
  };
  let essai = await tenter();
  if (essai.ok) return essai.valeur;
  try {
    if (estErreurQuota(essai.cause)) for (const retirer of await retraitsPermis(d, projetsEnMemoire())) {
      await retirer();
      if (demandee !== epoque) throw new LocalPersistenceError();
      essai = await tenter();
      if (essai.ok) return essai.valeur;
      if (!estErreurQuota(essai.cause)) break;
    }
  } catch (cause) {
    if (demandee !== epoque) throw new LocalPersistenceError(undefined, { cause });
    signalerEchecLocal("place.liberer", cause);
  }
  const cause = essai.ok ? undefined : essai.cause;
  if (!estErreurQuota(cause)) {
    // Un refus d'une autre nature : l'explication de place ne vaut plus pour cette clé.
    plusRefusee(cle);
    throw new LocalPersistenceError(undefined, { cause });
  }
  let message = MESSAGE_PLACE_PLEINE_SANS_MESURE;
  try { message = messagePlacePleine(await mesurer(d)); } catch (e) { signalerEchecLocal("place.mesurer", e); }
  if (demandee === epoque) { refuseesFautePlace.add(cle); annoncerPlace(message); }
  throw new LocalPersistenceError(message, { cause });
}

/** Valeurs qui attendent leur tour, par clé : une plus récente prend la place de celle qui n'a pas commencé. */
const valeursEnAttente = new Map<string, { value: string; promesse: Promise<void> }>();
function ecrireValeur(key: string, value: string): Promise<void> {
  const deja = valeursEnAttente.get(key);
  if (deja) { deja.value = value; return deja.promesse; }
  const attente = { value, promesse: Promise.resolve() };
  valeursEnAttente.set(key, attente);
  attente.promesse = checkedWrite(cleValeur(key), (d) => {
    if (valeursEnAttente.get(key) === attente) valeursEnAttente.delete(key);
    return d.keyValue.put({ key, value: attente.value, updatedAt: new Date().toISOString() }).then(() => undefined);
  });
  void attente.promesse.catch(() => { if (valeursEnAttente.get(key) === attente) valeursEnAttente.delete(key); });
  return attente.promesse;
}

export interface QueuePersistenceState {
  read: "unknown" | "ready" | "error";
  error: string | null;
  /** Écritures ou retraits pas encore confirmés par IndexedDB. */
  unsaved: number;
  saving: number;
}
const EMPTY_QUEUE_STATE: QueuePersistenceState = { read: "unknown", error: null, unsaved: 0, saving: 0 };
const queueStates = new Map<string, QueuePersistenceState>();
const queueMemory = new Map<string, Map<string, LotEntry>>();
const dirtyLots = new Map<string, LotEntry>();
const removedLots = new Map<string, { projectId: string; requestId: string }>();
const queueListeners = new Set<() => void>();
const projetsEnMemoire = () => new Set([...dirtyLots.values()].map((l) => l.projectId));

function queueMemoryFor(projectId: string): Map<string, LotEntry> {
  let memory = queueMemory.get(projectId);
  if (!memory) { memory = new Map(); queueMemory.set(projectId, memory); }
  return memory;
}
function queueChanged(projectId: string, patch: Partial<QueuePersistenceState> = {}) {
  const previous = queueStates.get(projectId) ?? EMPTY_QUEUE_STATE;
  const unsaved = [...dirtyLots.values(), ...removedLots.values()].filter((entry) => entry.projectId === projectId).length;
  queueStates.set(projectId, { ...previous, ...patch, unsaved });
  for (const listener of queueListeners) listener();
}
export const queuePersistenceStore = {
  get: (projectId: string): QueuePersistenceState => queueStates.get(projectId) ?? EMPTY_QUEUE_STATE,
  subscribe(listener: () => void): () => void { queueListeners.add(listener); return () => queueListeners.delete(listener); },
};

async function readLots(projectId: string): Promise<LotEntry[]> {
  try {
    // Les lots d'un autre compte ne sont ni relus, ni affichés, ni rejoués.
    const rows = (await checked((d) => d.lots.where("projectId").equals(projectId).sortBy("ordre"))).filter(ownedBy);
    for (const row of rows) {
      const envelope = JSON.parse(row.enveloppe) as { requestId?: unknown };
      if (row.projectId !== projectId || envelope.requestId !== row.requestId || !["local", "synchronisation", "synchronise", "conflit", "refuse"].includes(row.etat)) throw new LocalPersistenceError("La file locale de ce dossier ne peut pas être lue. Aucun nombre de modifications n’est confirmé.");
      if (row.detail) JSON.parse(row.detail);
    }
    const memory = new Map(rows.map((entry) => [entry.id, entry]));
    for (const entry of dirtyLots.values()) if (entry.projectId === projectId) memory.set(entry.id, entry);
    for (const [id, entry] of removedLots) if (entry.projectId === projectId) memory.delete(id);
    queueMemory.set(projectId, memory);
    queueChanged(projectId, { read: "ready", ...(queuePersistenceStore.get(projectId).unsaved === 0 ? { error: null } : {}) });
    return [...memory.values()].sort((a, b) => a.ordre - b.ordre);
  } catch (cause) {
    const error = cause instanceof LocalPersistenceError ? cause : new LocalPersistenceError("La file locale de ce dossier ne peut pas être lue. Aucun nombre de modifications n’est confirmé.", { cause });
    queueChanged(projectId, { read: "error", error: error.message });
    throw error;
  }
}

async function putLot(input: LotEntry): Promise<void> {
  const entry: LotEntry = owner && !input.userId ? { ...input, userId: owner } : input;
  queueMemoryFor(entry.projectId).set(entry.id, entry);
  dirtyLots.set(entry.id, entry);removedLots.delete(entry.id);
  const demandee = epoque;
  queueChanged(entry.projectId, { saving: queuePersistenceStore.get(entry.projectId).saving + 1 });
  try {
    await checkedWrite(cleLot(entry.id), (d) => d.lots.put(entry).then(() => undefined));
    // BD-7.2 : une file d'écriture en attente existe : la persistance du stockage est demandée (une fois, échec toléré).
    void demanderPersistanceStockage();
    if (dirtyLots.get(entry.id) === entry) dirtyLots.delete(entry.id);
    queueChanged(entry.projectId);
    if (queuePersistenceStore.get(entry.projectId).unsaved === 0 && queuePersistenceStore.get(entry.projectId).read !== "error") queueChanged(entry.projectId, { error: null });
  } catch (error) {
    // Files oubliées entre-temps (déconnexion) : l'état d'avant ne se montre pas au compte suivant.
    if (demandee === epoque) queueChanged(entry.projectId, { error: error instanceof Error ? error.message : "La sauvegarde locale n’est pas confirmée." });
    throw error;
  } finally { queueChanged(entry.projectId, { saving: Math.max(0, queuePersistenceStore.get(entry.projectId).saving - 1) }); }
}

async function removeLot(projectId: string, requestId: string): Promise<void> {
  const id = `${projectId}|${requestId}`, removal = { projectId, requestId };
  queueMemoryFor(projectId).delete(id);dirtyLots.delete(id);removedLots.set(id, removal);
  queueChanged(projectId, { saving: queuePersistenceStore.get(projectId).saving + 1 });
  try {
    await file.parCles([cleLot(id)], () => checked((d) => d.lots.delete(id)));
    plusRefusee(cleLot(id));
    if (removedLots.get(id) === removal) removedLots.delete(id);
    queueChanged(projectId);
    if (queuePersistenceStore.get(projectId).unsaved === 0 && queuePersistenceStore.get(projectId).read !== "error") queueChanged(projectId, { error: null });
  } catch (error) {
    queueChanged(projectId, { error: error instanceof Error ? error.message : "Le retrait de la file locale n’est pas confirmé." });
    throw error;
  } finally { queueChanged(projectId, { saving: Math.max(0, queuePersistenceStore.get(projectId).saving - 1) }); }
}

async function retryLots(projectId: string): Promise<LotEntry[]> {
  // Les mêmes identifiants sont réécrits : aucun nouveau lot métier n'est créé.
  for (const entry of [...dirtyLots.values()]) if (entry.projectId === projectId) await putLot(entry);
  for (const entry of [...removedLots.values()]) if (entry.projectId === projectId) await removeLot(projectId, entry.requestId);
  return readLots(projectId);
}

export const localStore = {
  /** Compte dont les lots sont relus et rejoués (`null` : aucun compte connu). */
  setOwner: (userId: string | null) => { owner = userId; },
  getOwner: () => owner,
  /**
   * Déconnexion, session expirée (401) ou changement de compte : tout ce que l'appareil garde du compte précédent est
   * oublié — lots de l'Atelier (y compris non synchronisés), modèles mis en cache, cache des requêtes, Studio. Rien n'est
   * rejoué ni montré sous un autre compte. Les files en mémoire sont vidées aussi.
   */
  /** `deCote` (session simplement expirée, `mise-de-cote.ts`) : seules lignes laissées ; sans lui, tout ce qui était de côté part aussi. */
  oublierTout: async (deCote?: (lignes: KeyValueEntry[]) => KeyValueEntry[]) => {
    localStore.oublierMemoire();
    await file.seul(() => safe((d) => d.transaction("rw", [d.lots, d.modelCache, d.keyValue, d.studioBrouillons, d.studioContextes, d.comPhotos], async () => {
      const gardees = deCote ? deCote(await d.keyValue.where("key").startsWith(PREFIXE_MISE_DE_COTE).toArray()) : [];
      await d.lots.clear(); await d.modelCache.clear(); await d.keyValue.clear(); await d.studioBrouillons.clear(); await d.studioContextes.clear(); await d.comPhotos.clear();
      if (gardees.length) await d.keyValue.bulkPut(gardees);
    }), undefined, "oublierTout"));
  },
  /** Les mises de côté deviennent ce que `suite` en rend : trop anciennes, ou contenu enregistré depuis, elles partent. */
  miseDeCoteRemplacer: (suite: (lignes: KeyValueEntry[]) => KeyValueEntry[]) => file.seul(() => safe((d) => d.transaction("rw", d.keyValue, async () => {
    const lignes = await d.keyValue.where("key").startsWith(PREFIXE_MISE_DE_COTE).toArray();
    const gardees = suite(lignes);
    await d.keyValue.bulkDelete(lignes.map((l) => l.key));
    await d.keyValue.bulkPut(gardees);
  }), undefined, "miseDeCoteRemplacer")),
  /**
   * Retour d'un compte, en une transaction : toutes les mises de côté sont retirées ; dessins et lots de celle que
   * `choisir` rend reprennent leur place, et `reste` (ce qui n'a pas d'autre place sur l'appareil) attend encore.
   */
  miseDeCotePrendre: <C>(choisir: (lignes: KeyValueEntry[]) => { contenu: C; reste: KeyValueEntry; planches: Readonly<Record<string, string>>; lots: readonly LotEntry[]; reunir: ((presentes: Readonly<Record<string, string>>, rendues: Readonly<Record<string, string>>) => Readonly<Record<string, string>>) | null } | null) =>
    file.seul(() => safe((d) => d.transaction("rw", d.keyValue, d.lots, async () => {
      const lignes = await d.keyValue.where("key").startsWith(PREFIXE_MISE_DE_COTE).toArray();
      const rendu = choisir(lignes);
      await d.keyValue.bulkDelete(lignes.map((l) => l.key));
      if (!rendu) return null;
      const cles = Object.keys(rendu.planches);
      const presentes: Record<string, string> = {};
      for (const l of await d.keyValue.bulkGet(cles)) if (l) presentes[l.key] = l.value;
      const posees = Object.keys(presentes).length && rendu.reunir ? rendu.reunir(presentes, rendu.planches) : rendu.planches;
      const updatedAt = new Date().toISOString();
      await d.keyValue.bulkPut(Object.entries(posees).map(([key, value]) => ({ key, value, updatedAt })));
      await d.lots.bulkPut([...rendu.lots]);
      await d.keyValue.put(rendu.reste);
      return rendu.contenu;
    }), null as C | null, "miseDeCotePrendre")),
  /** Lots de l'Atelier de ce compte que le serveur n'a pas acceptés, tous projets ; ceux pas encore écrits sur le disque compris. */
  lotsNonEnvoyes: async (userId: string): Promise<LotEntry[]> => {
    const lots = new Map((await checked((d) => d.lots.toArray())).map((l) => [l.id, l]));
    for (const l of dirtyLots.values()) lots.set(l.id, l);
    for (const id of removedLots.keys()) lots.delete(id);
    return [...lots.values()].filter((l) => l.userId === userId && l.etat !== "synchronise");
  },
  /** Files en mémoire de cet onglet seulement (compte changé dans un autre onglet) : la base partagée n'est pas touchée. */
  oublierMemoire: () => {
    epoque += 1; valeursEnAttente.clear(); refuseesFautePlace.clear(); annoncerPlace(null);
    queueMemory.clear(); dirtyLots.clear(); removedLots.clear(); queueStates.clear();
    for (const listener of queueListeners) listener();
  },
  /**
   * Accès à un projet perdu (écart E7, CR-D5 (a)) : ce que l'appareil garde de CE projet est oublié — lots de l'Atelier
   * (même non synchronisés : le serveur les refuserait), modèle mis en cache, brouillons et contextes Studio. Les autres
   * projets ne sont pas touchés ; le cache des requêtes est purgé par `project-cache-guard.ts`.
   */
  oublierProjet: async (projectId: string) => {
    queueMemory.delete(projectId); queueStates.delete(projectId);
    for (const [id, entry] of [...dirtyLots]) if (entry.projectId === projectId) dirtyLots.delete(id);
    for (const [id, entry] of [...removedLots]) if (entry.projectId === projectId) removedLots.delete(id);
    valeursEnAttente.delete(cleBrouillonPlanche(projectId));
    for (const listener of queueListeners) listener();
    await file.seul(() => safe((d) => d.transaction("rw", [d.lots, d.modelCache, d.keyValue, d.studioBrouillons, d.studioContextes, d.comPhotos], async () => {
      // BD-7.5 (chantier base-donnees, constat A6) : le brouillon local de la Planche de CE projet (géométrie) aussi.
      await d.keyValue.bulkDelete([cleBrouillonPlanche(projectId)]);
      await d.comPhotos.bulkDelete(await d.comPhotos.where("projectId").equals(projectId).primaryKeys());
      // Lignes de CE projet seulement, par leurs clés (la base elle-même n'est jamais supprimée : OPS-05).
      await d.lots.bulkDelete(await d.lots.where("projectId").equals(projectId).primaryKeys());
      await d.modelCache.bulkDelete([projectId]);
      await d.studioBrouillons.bulkDelete(await d.studioBrouillons.where("projectId").equals(projectId).primaryKeys());
      await d.studioContextes.bulkDelete(await d.studioContextes.where("projectId").equals(projectId).primaryKeys());
    }), undefined, "oublierProjet"));
    plusRefusee(cleValeur(cleBrouillonPlanche(projectId)), ...[...refuseesFautePlace].filter((c) => c.startsWith(cleLot(`${projectId}|`))));
  },
  /** Photos COM en attente : écriture vérifiée (une photo non conservée ne doit pas paraître enregistrée). */
  comPhotoEcrire: async (entry: ComPhotoEntry) => {
    await checkedWrite(clePhoto(entry.id), (d) => d.comPhotos.put(entry).then(() => undefined));
    // BD-7.2 : photo en attente d'envoi : persistance du stockage demandée (une fois, échec toléré).
    void demanderPersistanceStockage();
  },
  /** La photo de CE compte, ou null (jamais celle d'un autre compte du même appareil). */
  comPhotoLire: (id: string, userId: string) => safe((d) => d.comPhotos.get(id).then((v) => (v && v.userId === userId ? v : null)), null as ComPhotoEntry | null, "comPhotoLire"),
  comPhotoSupprimer: (ids: readonly string[]) => file.parCles(ids.map(clePhoto), () => safe((d) => d.comPhotos.bulkDelete([...ids]), undefined)).then(() => plusRefusee(...ids.map(clePhoto))),
  /** Clé / valeur (cache des requêtes) : `null` quand absent ou indisponible. */
  getValue: (key: string) => safe((d) => d.keyValue.get(key).then((v) => v?.value ?? null), null as string | null, "getValue"),
  getValueChecked: (key: string) => checked((d) => d.keyValue.get(key).then((v) => v?.value ?? null)),
  setValue: (key: string, value: string) => {
    valeursEnAttente.delete(key);
    return file.parCles([cleValeur(key)], () => safe((d) => d.keyValue.put({ key, value, updatedAt: new Date().toISOString() }).then(() => undefined), undefined));
  },
  /** Pour les écritures rejouables : l'appelant doit exposer un échec. */
  setValueChecked: ecrireValeur,
  removeValue: (key: string) => {
    valeursEnAttente.delete(key);
    return file.parCles([cleValeur(key)], () => safe((d) => d.keyValue.delete(key), undefined)).then(() => plusRefusee(cleValeur(key)));
  },
  /** Remplace (`null` : retire) la valeur si `accepte` la présente et si `compte` est encore celui de l'onglet ; `false` sinon, ou si le stockage refuse. */
  remplacerValeurSi: (key: string, compte: string, accepte: (present: string | null) => boolean, value: string | null) => {
    valeursEnAttente.delete(key);
    return file.parCles([cleValeur(key)], () => safe((d) => d.transaction("rw", d.keyValue, async () => {
    const present = (await d.keyValue.get(key))?.value ?? null;
    if (owner !== compte || !accepte(present)) return false;
    if (value === null) await d.keyValue.delete(key);
    else await d.keyValue.put({ key, value, updatedAt: new Date().toISOString() });
    return true;
  }), false, "remplacerValeurSi"));
  },
  /** Modèle typé mis en cache (ouverture de l'Atelier sans réseau). */
  cacheModel: (entry: ModelCacheEntry) => safe((d) => d.modelCache.put(entry).then(() => undefined), undefined),
  /** Modèle mis en cache oublié (position du terrain retirée au compte) ; les saisies en attente ne sont pas touchées. */
  oublierModele: (projectId: string) => safe((d) => d.transaction("rw", [d.modelCache, d.studioContextes], async () => {
    await d.modelCache.delete(projectId);
    await d.studioContextes.bulkDelete(await d.studioContextes.where("projectId").equals(projectId).primaryKeys());
  }), undefined, "oublierModele"),
  readModelCache: (projectId: string) => safe((d) => d.modelCache.get(projectId).then((v) => v ?? null), null as ModelCacheEntry | null, "readModelCache"),
  /** Page Paramètres : ce que ce navigateur conserve (lots de l'Atelier en attente, tous projets ; modèles mis en cache). */
  summary: async () => {
    const stored = await safe(
      async (d) => {
        const lots = (await d.lots.toArray()).filter(ownedBy);
        const pendingByProject: Record<string, number> = {};
        for (const e of lots) pendingByProject[e.projectId] = (pendingByProject[e.projectId] ?? 0) + 1;
        return { available: true, pendingWrites: lots.length, pendingByProject, cachedModels: await d.modelCache.count() };
      },
      { available: false, pendingWrites: 0, pendingByProject: {} as Record<string, number>, cachedModels: 0 },
    );
    // Un comptage réussi du disque ne certifie pas les brouillons encore seulement en mémoire.
    const unconfirmed = [...queueStates.entries()].filter(([, state]) => state.read === "error" || !!state.error || state.unsaved > 0);
    return { ...stored, unconfirmedProjects: unconfirmed.map(([projectId]) => projectId), unsavedWrites: unconfirmed.reduce((total, [, state]) => total + state.unsaved, 0) };
  },
  /** Page Paramètres : place occupée, par nature ; `null` quand elle ne peut pas être mesurée. */
  placeOccupee: () => safe<PlaceOccupee | null>((d) => mesurer(d), null, "placeOccupee"),
  /** « Vider les caches locaux » : les modèles mis en cache ; les lots en attente ne sont jamais supprimés (ils repartent au retour du réseau). */
  clearModelCache: () => safe((d) => d.modelCache.clear(), undefined),
  /** Quarantaine (MIG-COEX-04) : consultation, la plus récente d'abord ; vidée seulement par `quarantaineVider` (BD-7.1). */
  quarantaineLister: () => safe(async (d) => (await d.quarantaine.toArray()).sort((a, b) => b.misEnQuarantaineA.localeCompare(a.misEnQuarantaineA) || a.id.localeCompare(b.id)), [] as QuarantaineEntry[], "quarantaineLister"),
  /**
   * BD-7.1 (chantier base-donnees, constat A2) : `forgetDevice` (déconnexion, session perdue, autre compte) vide la
   * quarantaine : des lignes d'un propriétaire inconnu ne sont ni lues ni exportées par le compte suivant. Seule cette
   * table est vidée.
   */
  quarantaineVider: () => safe((d) => d.quarantaine.clear().then(() => undefined), undefined, "quarantaineVider"),
  /** Quarantaine exportée en JSON (lignes d'origine restituées). */
  quarantaineExporter: async () => exportQuarantaine(await localStore.quarantaineLister()),
  // --- Lots de commandes de l'Atelier typé ---
  lots: readLots,
  putLot,
  removeLot,
  retryLots,
  memoryLots: (projectId: string): LotEntry[] => [...queueMemoryFor(projectId).values()].sort((a, b) => a.ordre - b.ordre),
  // --- Studio hors ligne (brouillons et dernières versions lues, par variante) ---
  /** `null` quand absent ; une lecture impossible lève `LocalPersistenceError` (rien n'est supposé perdu). */
  studioBrouillon: (cle: string, userId: string) => checked((d) => d.studioBrouillons.get(cle).then((v) => (v && v.userId === userId ? v : null))),
  /**
   * Comparer-puis-écrire : écrit seulement si le jeton présent est `attendu` (ou si la ligne a disparu). Rend faux
   * quand un autre onglet a écrit depuis la dernière lecture : rien n'est écrasé.
   */
  studioEcrireBrouillonSi: (entry: StudioBrouillonEntry, attendu: string | null) => checked((d) => d.transaction("rw", d.studioBrouillons, async () => {
    const present = await d.studioBrouillons.get(entry.cle);
    if (present && present.stamp !== attendu) return false;
    await d.studioBrouillons.put(entry);
    return true;
  })),
  /** Retrait comparé : rend faux (et ne retire rien) si un autre onglet a écrit depuis. */
  studioSupprimerBrouillonSi: (cle: string, attendu: string | null) => checked((d) => d.transaction("rw", d.studioBrouillons, async () => {
    const present = await d.studioBrouillons.get(cle);
    if (present && present.stamp !== attendu) return false;
    if (present) await d.studioBrouillons.delete(cle);
    return true;
  })),
  /** Brouillons Studio non synchronisés conservés pour ce compte (B.3-10) ; null si le stockage est illisible. */
  studioCompterBrouillons: (userId: string) => safe((d) => d.studioBrouillons.where("userId").equals(userId).count(), null as number | null),
  studioContexte: (cle: string, userId: string) => safe((d) => d.studioContextes.get(cle).then((v) => (v && v.userId === userId ? v : null)), null as StudioContexteEntry | null, "studioContexte"),
  studioMemoriserContexte: (entry: StudioContexteEntry) => safe((d) => d.studioContextes.put(entry).then(() => undefined), undefined),
  /** Versions lues d'un compte (clé, date de lecture) : seules évincables sur un dépassement de quota (EX-044). */
  studioContextesDe: (userId: string) => safe((d) => d.studioContextes.where("userId").equals(userId).toArray().then((l) => l.map((e) => ({ cle: e.cle, luA: e.luA }))), [] as { cle: string; luA: string }[]),
  /** Retire tous les modèles lus de l'Atelier qui se relisent au serveur (`retraitsPermis`) ; vrai si au moins un l'a été. */
  libererModelesLus: () => safe(async (d) => {
    const avant = await d.modelCache.count();
    for (const retirer of await retraitsPermis(d, projetsEnMemoire(), false)) await retirer();
    return (await d.modelCache.count()) < avant;
  }, false, "libererModelesLus"),
  /** Évince une version lue (régénérable depuis le serveur) ; vrai si elle a été retirée. */
  studioSupprimerContexte: (cle: string) => safe((d) => d.studioContextes.delete(cle).then(() => true), false),
  /** Déconnexion ou changement d'utilisateur : brouillons et versions lues de Studio oubliés sur cet appareil. */
  studioOublierTout: () => checked((d) => d.transaction("rw", d.studioBrouillons, d.studioContextes, async () => { await d.studioBrouillons.clear(); await d.studioContextes.clear(); })),
  lotsCount: async (projectId: string): Promise<number | null> => { try { return (await readLots(projectId)).length; } catch { return null; } },
};
