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
  if (v["altitudeQualite"] !== undefined && lireQualiteAltitude(v["altitudeQualite"]) === null) return null;
  const altitudeQualite = lireQualiteAltitude(v["altitudeQualite"]);
  return { altitudeRef: a as number | null, ...(altitudeQualite ? { altitudeQualite } : {}), ...(origine ? { origine } : {}), ...(b !== undefined ? { brouillonDe: b as string } : {}) };
}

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
