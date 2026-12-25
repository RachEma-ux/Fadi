/**
 * Planches nommées de Sandbox (menu de la Planche : Ouvrir, Nouvelle, Enregistrer sous, Renommer, Supprimer) : un
 * index (nom, niveau de référence, dates) et un document par Planche, tous dans ce navigateur (IndexedDB via
 * `localStore`), sous des clés qui n'appartiennent qu'à Sandbox. La première Planche, « le brouillon », garde la clé
 * historique `CLE_BROUILLON` : aucun dessin déjà conservé n'est perdu ni migré. Partie pure (index) séparée des
 * écritures. Lecture tolérante : un index illisible est ignoré (jamais une erreur bloquante) et recomposé.
 */
import { champsInfosChanges, lireInfosPlancheCompte, lireQualiteAltitude, reunirInfosCompte, type InfosPlancheCompte, type OrigineVariante, type QualiteAltitude } from "@parcours/sandbox-planche-model";
import { localStore } from "../../../lib/local-store";
import { cleDe } from "./brouillon";

export const FORMAT_INDEX = "sandbox-planches-index/1";
export const CLE_INDEX = "sandbox-planches-index";
/** Identifiant de la Planche historique (le brouillon d'origine de Sandbox). */
export const ID_BROUILLON = "brouillon";
/** Plafond de Planches nommées : borne la place prise dans ce navigateur (choix Fadi). */
export const PLANCHES_MAX = 50;

export interface InfoPlanche {
  readonly id: string;
  /** Nom choisi ; vide = nom par défaut (« Brouillon Sandbox »), affiché par l'interface. */
  readonly nom: string;
  /** Niveau de référence : altitude déclarée (m) mémorisée avec la Planche ; `null` = aucun. Jamais appliquée à la géométrie. */
  readonly altitudeRef: number | null;
  /** Système vertical et statut de cette altitude ; absent = non déclarés. */
  readonly altitudeQualite?: QualiteAltitude;
  readonly creeA: string;
  readonly modifieA: string;
  /** (Cas 2, lot 7, n° 76) Variante : Planche et jalon d'origine ; absent = Planche d'origine. */
  readonly origine?: OrigineVariante;
  /** (Cas 2, lot 7, n° 73) Brouillon d'essai : identifiant de l'original, que le brouillon ne touche pas. */
  readonly brouillonDe?: string;
  /** Informations telles que ce navigateur les a lues du compte : la base de ses propres changements. Absente = jamais lues. */
  readonly compte?: InfosPlancheCompte;
  /** Ouverte depuis le compte sans que ses informations aient pu être lues : elles sont inconnues, pas vides. */
  readonly nonLues?: true;
  /** A affiché une session partagée, ou en est la copie : jamais mise de côté après une expiration (BD-7.4). Ne se retire pas. */
  readonly session?: true;
}

/** Informations de l'index qui suivent la Planche sur le compte. */
export const infosCompteDe = (p: InfoPlanche): InfosPlancheCompte => ({ altitudeRef: p.altitudeRef, ...(p.altitudeQualite ? { altitudeQualite: p.altitudeQualite } : {}), ...(p.origine ? { origine: p.origine } : {}), ...(p.brouillonDe ? { brouillonDe: p.brouillonDe } : {}), ...(p.session ? { session: true } : {}) });

export interface IndexPlanches {
  readonly courante: string;
  readonly planches: readonly InfoPlanche[];
}

export function indexInitial(maintenant = new Date()): IndexPlanches {
  const d = maintenant.toISOString();
  return { courante: ID_BROUILLON, planches: [{ id: ID_BROUILLON, nom: "", altitudeRef: null, creeA: d, modifieA: d }] };
}

const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Index d'un texte sérialisé, ou `null` s'il est absent, d'un autre format ou mal formé. */
export function lireIndex(texte: string | null): IndexPlanches | null {
  if (!texte) return null;
  try {
    const brut: unknown = JSON.parse(texte);
    if (!estObjet(brut) || brut["format"] !== FORMAT_INDEX || !Array.isArray(brut["planches"]) || typeof brut["courante"] !== "string") return null;
    const planches: InfoPlanche[] = [];
    for (const p of brut["planches"]) {
      if (!estObjet(p) || typeof p["id"] !== "string" || typeof p["nom"] !== "string" || typeof p["creeA"] !== "string" || typeof p["modifieA"] !== "string") return null;
      const alt = p["altitudeRef"];
      if (alt !== null && !(typeof alt === "number" && Number.isFinite(alt))) return null;
      if (planches.some((x) => x.id === p["id"])) return null;
      const o = p["origine"];
      const origine =
        estObjet(o) && typeof o["planche"] === "string" && typeof o["nomPlanche"] === "string" && (o["jalon"] === undefined || typeof o["jalon"] === "string") && (o["nomJalon"] === undefined || typeof o["nomJalon"] === "string")
          ? ({ planche: o["planche"], nomPlanche: o["nomPlanche"], ...(typeof o["jalon"] === "string" ? { jalon: o["jalon"] } : {}), ...(typeof o["nomJalon"] === "string" ? { nomJalon: o["nomJalon"] } : {}) } satisfies OrigineVariante)
          : undefined;
      const altitudeQualite = lireQualiteAltitude(p["altitudeQualite"]);
      const brouillonDe = typeof p["brouillonDe"] === "string" ? p["brouillonDe"] : undefined;
      const compte = lireInfosPlancheCompte(p["compte"]);
      planches.push({ id: p["id"], nom: p["nom"], altitudeRef: alt, ...(altitudeQualite ? { altitudeQualite } : {}), creeA: p["creeA"], modifieA: p["modifieA"], ...(origine ? { origine } : {}), ...(brouillonDe ? { brouillonDe } : {}), ...(compte ? { compte } : {}), ...(p["nonLues"] === true ? { nonLues: true as const } : {}), ...(p["session"] === true ? { session: true as const } : {}) });
    }
    if (planches.length === 0) return null;
    const courante = planches.some((p) => p.id === brut["courante"]) ? (brut["courante"] as string) : (planches[0] as InfoPlanche).id;
    return { courante, planches };
  } catch {
    return null;
  }
}

export const serialiserIndex = (idx: IndexPlanches): string => JSON.stringify({ format: FORMAT_INDEX, courante: idx.courante, planches: idx.planches });

export const planche = (idx: IndexPlanches, id: string = idx.courante): InfoPlanche => idx.planches.find((p) => p.id === id) ?? (idx.planches[0] as InfoPlanche);

/** Nouvel identifiant : horodatage + suffixe aléatoire, sans collision avec l'index. */
export function nouvelId(idx: IndexPlanches, alea: () => number = Math.random, maintenant = Date.now()): string {
  for (;;) {
    const id = `p${maintenant.toString(36)}${Math.floor(alea() * 36 ** 4).toString(36).padStart(4, "0")}`;
    if (!idx.planches.some((p) => p.id === id)) return id;
  }
}

/** Nom propre : espaces normalisés, vide refusé (le nom par défaut est réservé au brouillon d'origine), 80 caractères au plus. */
export function nomValide(nom: string): string | null {
  const n = nom.replace(/\s+/g, " ").trim();
  return n === "" ? null : n.slice(0, 80);
}

/** Altitude saisie (virgule ou point) : `""` = aucun niveau ; sinon un nombre fini, sinon `undefined` (saisie refusée). */
export function altitudeSaisie(texte: string): number | null | undefined {
  const s = texte.trim().replace(",", ".");
  if (s === "") return null;
  const x = Number(s);
  return Number.isFinite(x) ? x : undefined;
}

export function avecNouvelle(idx: IndexPlanches, info: InfoPlanche): IndexPlanches {
  if (idx.planches.length >= PLANCHES_MAX) throw new RangeError(`Au plus ${PLANCHES_MAX} Planches dans ce navigateur.`);
  // Copie, variante ou Planche commencée depuis une session partagée : la marque suit, dans le doute.
  const session = info.session || planche(idx).session;
  return { courante: info.id, planches: [...idx.planches, session ? { ...info, session: true } : info] };
}

/** La Planche `id` affiche une session partagée. */
export const avecSession = (idx: IndexPlanches, id: string = idx.courante): IndexPlanches => ({ ...idx, planches: idx.planches.map((p) => (p.id === id ? { ...p, session: true } : p)) });

export function avecInfo(idx: IndexPlanches, id: string, changes: Partial<Pick<InfoPlanche, "nom" | "altitudeRef" | "altitudeQualite" | "modifieA" | "session">>): IndexPlanches {
  return {
    ...idx,
    planches: idx.planches.map((p) => {
      if (p.id !== id) return p;
      const { altitudeQualite: demandee, ...suite } = { ...p, ...changes };
      // Une autre altitude n'hérite pas du statut de l'ancienne ; retirée, elle n'a plus ni système ni statut.
      const changee = changes.altitudeQualite === undefined && suite.altitudeRef !== p.altitudeRef;
      const qualite = suite.altitudeRef === null ? null : lireQualiteAltitude(changee && demandee ? { ...demandee, statut: null } : demandee);
      const suivante: InfoPlanche = { ...suite, ...(qualite ? { altitudeQualite: qualite } : {}) };
      // Index d'avant la base : une valeur connue ici que l'on change sert de base, pour que ce geste soit reconnu comme tel.
      const geste = !p.compte && p.altitudeRef !== null && champsInfosChanges(infosCompteDe(p), infosCompteDe(suivante)).includes("altitude");
      return geste ? { ...suivante, compte: infosCompteDe(p) } : suivante;
    }),
  };
}

/**
 * Index après une lecture du compte (`lues` ; `null` = le compte n'en a encore aucune). `envoyees` : ce qui venait d'être
 * envoyé ; un changement fait pendant l'échange reste. Le même index est rendu si rien ne change.
 */
export function avecInfosCompte(idx: IndexPlanches, id: string, lues: InfosPlancheCompte | null, envoyees?: InfosPlancheCompte): IndexPlanches {
  const p = idx.planches.find((x) => x.id === id);
  if (!p) return idx;
  const { altitudeRef: _a, altitudeQualite: _q, origine: _o, brouillonDe: _b, compte: _c, nonLues: _n, ...reste } = p;
  const base = envoyees ?? p.compte ?? null;
  const infos = reunirInfosCompte(lues, infosCompteDe(p), base);
  const suivante: InfoPlanche = { ...reste, ...infos, ...(lues ? { compte: lues } : {}) };
  const memes = !p.nonLues && !p.session === !infos.session && !p.compte?.session === !lues?.session && champsInfosChanges(infosCompteDe(p), infos).length === 0 && (lues ? !!p.compte && champsInfosChanges(p.compte, lues).length === 0 : !p.compte);
  return memes ? idx : { ...idx, planches: idx.planches.map((x) => (x.id === id ? suivante : x)) };
}

/** (Cas 2, lot 7) Le brouillon `id` devient une variante : il n'est plus un brouillon et garde le lien vers son origine. */
export function enVariante(idx: IndexPlanches, id: string, nom: string, origine: OrigineVariante): IndexPlanches {
  return {
    ...idx,
    planches: idx.planches.map((p) => {
      if (p.id !== id) return p;
      const { brouillonDe: _b, ...reste } = p;
      return { ...reste, nom, origine };
    }),
  };
}

/** Variantes d'une Planche (n° 76), dans l'ordre de création. */
export const variantesDe = (idx: IndexPlanches, id: string): readonly InfoPlanche[] => idx.planches.filter((p) => p.origine?.planche === id && !p.brouillonDe);

export function avecCourante(idx: IndexPlanches, id: string): IndexPlanches {
  return idx.planches.some((p) => p.id === id) ? { ...idx, courante: id } : idx;
}

/** Index sans la Planche `id` ; la suivante (ou la précédente) devient courante ; jamais vide (le brouillon d'origine revient). */
export function sansPlanche(idx: IndexPlanches, id: string, maintenant = new Date()): IndexPlanches {
  const pos = idx.planches.findIndex((p) => p.id === id);
  if (pos < 0) return idx;
  const reste = idx.planches.filter((p) => p.id !== id);
  if (reste.length === 0) return indexInitial(maintenant);
  const courante = idx.courante === id ? (reste[Math.min(pos, reste.length - 1)] as InfoPlanche).id : idx.courante;
  return { courante, planches: reste };
}

// --- Écritures locales (index seul ; les documents passent par `brouillon.ts`).

export async function chargerIndex(): Promise<IndexPlanches> {
  const texte = await localStore.getValueChecked(CLE_INDEX);
  const idx = lireIndex(texte);
  if (texte !== null && idx === null) throw new Error("Index des Planches illisible : conservation non confirmée.");
  return idx ?? indexInitial();
}

export async function enregistrerIndex(idx: IndexPlanches): Promise<void> {
  await localStore.setValueChecked(CLE_INDEX, serialiserIndex(idx));
}

export async function supprimerDocument(id: string): Promise<void> {
  await localStore.removeValue(cleDe(id));
}
