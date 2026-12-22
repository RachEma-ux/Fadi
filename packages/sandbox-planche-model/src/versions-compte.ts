/**
 * F19, lot correctif « jalons sur le compte » (suite du lot 1, accord du coordinateur sous délégation, 30.11.2026) :
 * ce qui suit une Planche sur le compte en plus de son dessin. Partie pure, partagée par le serveur (relecture et
 * fusion) et la Planche (envoi, relecture à l'ouverture sur un autre appareil) :
 * - les **informations** de la Planche jusqu'ici gardées dans l'index du navigateur : niveau de référence, origine d'une
 *   variante, original d'un brouillon d'essai ;
 * - le **registre des versions** (jalons, émissions, jeux et lots d'échange) ; les contenus figés des jalons voyagent à
 *   part, contrôlés par leur empreinte (`lireContenuJalon`).
 * Deux appareils peuvent poser chacun des jalons : les registres se réunissent, rien n'est perdu (`fusionnerRegistres`).
 */
import { lireQualiteAltitude, type QualiteAltitude } from "./altitude-zero.js";
import { FORMAT_VERSIONS, lireRegistreVersions, serialiserRegistreVersions, type OrigineVariante, type RegistreVersions } from "./versions-l7.js";

/** Informations d'une Planche qui la suivent sur le compte. */
export interface InfosPlancheCompte {
  /** Niveau de référence déclaré (m) ; `null` = aucun. */
  readonly altitudeRef: number | null;
  /** Système vertical et statut de ce niveau ; absent = non déclarés. */
  readonly altitudeQualite?: QualiteAltitude;
  readonly origine?: OrigineVariante;
  readonly brouillonDe?: string;
  /** Cette Planche a affiché une session partagée (ou sa provenance n'a pas pu être relue) : jamais mise de côté sur un appareil. */
  readonly session?: true;
}

const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const texteCourt = (v: unknown, max = 200): v is string => typeof v === "string" && v.length > 0 && v.length <= max;
const IDENTIFIANT = /^[A-Za-z0-9_-]{1,64}$/;

/** Informations relues (serveur ou navigateur) ; `null` si la forme est fautive. Rien n'est complété. */
export function lireInfosPlancheCompte(v: unknown): InfosPlancheCompte | null {
  if (!estObjet(v)) return null;
  const a = v["altitudeRef"];
  if (a !== null && (typeof a !== "number" || !Number.isFinite(a))) return null;
  let origine: OrigineVariante | undefined;
  if (v["origine"] !== undefined) {
    const o = v["origine"];
    if (!estObjet(o) || typeof o["planche"] !== "string" || !IDENTIFIANT.test(o["planche"]) || typeof o["nomPlanche"] !== "string" || o["nomPlanche"].length > 200) return null;
    if (o["jalon"] !== undefined && !texteCourt(o["jalon"], 64)) return null;
    if (o["nomJalon"] !== undefined && !texteCourt(o["nomJalon"])) return null;
    origine = { planche: o["planche"], nomPlanche: o["nomPlanche"], ...(o["jalon"] !== undefined ? { jalon: o["jalon"] as string } : {}), ...(o["nomJalon"] !== undefined ? { nomJalon: o["nomJalon"] as string } : {}) };
  }
  const b = v["brouillonDe"];
  if (b !== undefined && (typeof b !== "string" || !IDENTIFIANT.test(b))) return null;
  if (v["session"] !== undefined && v["session"] !== true) return null;
  if (v["altitudeQualite"] !== undefined && lireQualiteAltitude(v["altitudeQualite"]) === null) return null;
  const altitudeQualite = lireQualiteAltitude(v["altitudeQualite"]);
  return { altitudeRef: a as number | null, ...(altitudeQualite ? { altitudeQualite } : {}), ...(origine ? { origine } : {}), ...(b !== undefined ? { brouillonDe: b as string } : {}), ...(v["session"] === true ? { session: true as const } : {}) };
}

/** Champs réunis séparément ; l'altitude et sa qualité (système vertical, statut) ne se séparent jamais. */
export type ChampInfosCompte = "altitude" | "origine" | "brouillonDe";
const CHAMPS_INFOS: readonly ChampInfosCompte[] = ["altitude", "origine", "brouillonDe"];
const partieInfos = (i: InfosPlancheCompte, champ: ChampInfosCompte): Partial<InfosPlancheCompte> =>
  champ === "altitude"
    ? { altitudeRef: i.altitudeRef, ...(i.altitudeQualite ? { altitudeQualite: i.altitudeQualite } : {}) }
    : champ === "origine" ? (i.origine ? { origine: i.origine } : {}) : i.brouillonDe !== undefined ? { brouillonDe: i.brouillonDe } : {};
const videInfos = (i: InfosPlancheCompte, champ: ChampInfosCompte): boolean =>
  champ === "altitude" ? i.altitudeRef === null : i[champ] === undefined;
/** Forme canonique d'un champ (ordre des clés compris), pour comparer sans dépendre de la source. */
const cleInfos = (i: InfosPlancheCompte, champ: ChampInfosCompte): string => {
  const { origine: o, altitudeQualite: q } = i;
  if (champ === "altitude") return JSON.stringify([i.altitudeRef, q?.systemeVertical ?? "", q?.statut ?? null]);
  return champ === "origine" ? JSON.stringify(o ? [o.planche, o.nomPlanche, o.jalon ?? null, o.nomJalon ?? null] : null) : JSON.stringify(i.brouillonDe ?? null);
};
/** Champs dont la valeur diffère entre deux états. */
export const champsInfosChanges = (a: InfosPlancheCompte, b: InfosPlancheCompte): ChampInfosCompte[] => CHAMPS_INFOS.filter((c) => cleInfos(a, c) !== cleInfos(b, c));

/**
 * Réunit les informations du compte (`compte`) et celles d'un navigateur (`ici`). `base` : ce que ce navigateur avait lu
 * du compte avant ses propres changements ; `null` = il ne l'a jamais lu.
 * - avec une base : seul un champ changé ici depuis cette base l'emporte, effacement compris (c'est un geste) si
 *   la base est bien la valeur actuelle du compte ; le reste garde la valeur du compte, même posée entre-temps par un autre onglet ou un autre appareil ;
 * - sans base : « non lu » n'est pas « vide », une valeur connue du compte n'est jamais effacée. Seule exception : un
 *   brouillon devenu variante (origine reçue, plus de brouillon) n'est plus un brouillon.
 */
export function reunirInfosCompte(compte: InfosPlancheCompte | null, ici: InfosPlancheCompte, base: InfosPlancheCompte | null): InfosPlancheCompte {
  if (!compte) return ici;
  const prend = (c: ChampInfosCompte): boolean => {
    // On ne retire que ce qu'on a vu : un retrait depuis une base périmée laisse la valeur du compte.
    if (base) return cleInfos(ici, c) !== cleInfos(base, c) && (!videInfos(ici, c) || cleInfos(base, c) === cleInfos(compte, c));
    if (c === "brouillonDe" && ici.origine && ici.brouillonDe === undefined) return true;
    // Même altitude reçue sans sa qualité : la qualité connue reste.
    if (c === "altitude" && ici.altitudeRef === compte.altitudeRef && !ici.altitudeQualite) return false;
    return !videInfos(ici, c);
  };
  // La marque « session » ne se retire jamais : posée d'un côté, elle reste.
  return Object.assign({ altitudeRef: null }, ...CHAMPS_INFOS.map((c) => partieInfos(prend(c) ? ici : compte, c)), compte.session || ici.session ? { session: true } : {}) as InfosPlancheCompte;
}

/** Trace d'une valeur connue remplacée ou effacée sur le compte. */
export interface TraceInfosCompte {
  readonly le: string;
  readonly champ: ChampInfosCompte;
  readonly geste: "efface" | "remplace";
  /** Valeur d'avant, telle qu'elle était rangée. */
  readonly avant: Partial<InfosPlancheCompte>;
}
export const TRACES_INFOS_MAX = 20;

/** Historique relu ; une entrée mal formée est ignorée. */
export const lireTracesInfos = (v: unknown): TraceInfosCompte[] =>
  !Array.isArray(v) ? [] : v.filter((x): x is TraceInfosCompte =>
    estObjet(x) && typeof x["le"] === "string" && CHAMPS_INFOS.includes(x["champ"] as ChampInfosCompte) && (x["geste"] === "efface" || x["geste"] === "remplace") && estObjet(x["avant"])).slice(0, TRACES_INFOS_MAX);

/** Historique après le passage de `avant` à `apres` : une valeur connue changée laisse sa trace, la plus récente d'abord. */
export const tracerInfos = (traces: readonly TraceInfosCompte[], avant: InfosPlancheCompte | null, apres: InfosPlancheCompte, le: string): TraceInfosCompte[] =>
  [
    ...(avant ? champsInfosChanges(avant, apres).filter((c) => !videInfos(avant, c)).map((champ): TraceInfosCompte => ({ le, champ, geste: videInfos(apres, champ) ? "efface" : "remplace", avant: partieInfos(avant, champ) })) : []),
    ...traces,
  ].slice(0, TRACES_INFOS_MAX);

/** Registre envoyé tel quel (objet JSON, format compris) ; `null` s'il est mal formé. */
export const lireRegistreCompte = (v: unknown): RegistreVersions | null => (estObjet(v) && v["format"] === FORMAT_VERSIONS ? lireRegistreVersions(JSON.stringify(v)) : null);

/** Registre sous la forme envoyée au serveur (objet JSON, format compris). */
export const registreCompte = (r: RegistreVersions): Record<string, unknown> => JSON.parse(serialiserRegistreVersions(r)) as Record<string, unknown>;

/** Réunit deux listes par identifiant : l'entrée de `a` l'emporte, celles de `b` absentes de `a` s'ajoutent. */
function reunir<T extends { readonly id: string }>(a: readonly T[], b: readonly T[]): T[] {
  const ids = new Set(a.map((x) => x.id));
  return [...a, ...b.filter((x) => !ids.has(x.id))];
}
const parDate = <T extends { readonly date: string }>(l: T[]): T[] => l.sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0));

/**
 * Réunion de deux registres d'une même Planche : jalons, émissions, jeux et lots par identifiant ; une entrée présente
 * des deux côtés garde la version de `prioritaire` (destinataire déclaré, par exemple). Jalons, émissions et lots du
 * plus récent au plus ancien, comme le registre les pose.
 */
export function fusionnerRegistres(prioritaire: RegistreVersions, autre: RegistreVersions): RegistreVersions {
  const jeux = reunir(prioritaire.jeux ?? [], autre.jeux ?? []);
  const lots = parDate(reunir(prioritaire.lots ?? [], autre.lots ?? []));
  return {
    jalons: parDate(reunir(prioritaire.jalons, autre.jalons)),
    emissions: parDate(reunir(prioritaire.emissions, autre.emissions)),
    ...(jeux.length ? { jeux } : {}),
    ...(lots.length ? { lots } : {}),
  };
}

/** Deux registres disent-ils la même chose ? */
export const memesRegistres = (a: RegistreVersions, b: RegistreVersions): boolean => serialiserRegistreVersions(a) === serialiserRegistreVersions(b);
