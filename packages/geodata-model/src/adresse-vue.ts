/**
 * État de la carte dans l'adresse (D-GD-40, D-GD-61) : la vue courante s'écrit dans le fragment de l'adresse (`#…`), pour
 * être rouverte par un lien. La caméra (`v`) n'y entre que dans une adresse copiée « avec la position » : l'adresse de la
 * page ne la porte jamais, la session de l'onglet la garde (`CLE_VUES_SESSION`). Le fragment ne quitte jamais le navigateur (il n'est pas envoyé au serveur) et ne
 * contient ni donnée, ni adresse, ni clé : seulement des identifiants que le serveur contrôle à la lecture (une couche
 * privée d'un autre espace reste refusée). Logique pure.
 *
 * Forme : `v=lon,lat,zoom,cap[,inclinaison[,globe]]` ; `carte=<id>` (carte enregistrée ouverte) ; `c=<couche>~<version>[~m][~g],…` (couches,
 * de bas en haut ; `m` masquée, `g` points regroupés) ; `i=<clé de l'indicateur actif en JSON>` ; `z=<zone d'étude qui
 * filtre>` (D-GD-41 ; une zone est propre à son espace : ailleurs, elle est refusée par le serveur et ignorée) ;
 * `d=<diagramme>~<révision>~<révision de zone>` et `retour=etude|portfolio` (GDE-L12d : diagramme publié de la zone `z`
 * à ouvrir, relu avec les droits du lecteur, et page d'où il a été ouvert). Jamais une position avec un diagramme.
 */
import { INCLINAISON_MAX, type Camera } from "./composition.js";
import { MILIEUX, SEXES, type Milieu, type Sexe } from "./dimensions.js";
import type { CleIndicateur } from "./indicateur-actif.js";

export interface CoucheAdresse {
  readonly coucheId: string;
  readonly versionId: string;
  readonly visible: boolean;
  readonly regrouper: boolean;
}

export interface EtatAdresse {
  readonly camera: Camera | null;
  readonly carteId: string | null;
  readonly couches: readonly CoucheAdresse[];
  readonly indicateur: CleIndicateur | null;
  /** Zone d'étude qui filtre la carte, la table et la synthèse (D-GD-41) ; absente = aucun filtre de zone. */
  readonly zoneId?: string | null;
  /** GDE-L12d : diagramme publié de la zone `zoneId` à ouvrir dès la lecture de l'adresse. */
  readonly diagramme?: DiagrammeAdresse;
}

export interface DiagrammeAdresse {
  readonly id: string;
  readonly revision: number;
  readonly zoneRevision: number;
  readonly retour: "etude" | "portfolio" | null;
}

/**
 * GDE-L12d-r1 : clé de l'état de navigation posé par Fadi sur le lien qui ouvre un diagramme (`history.state.usr`) ; le
 * retour ne passe par l'historique que si elle porte la page de retour attendue.
 */
export const CLE_ETAT_RETOUR_DIAGRAMME = "diagrammeGeoData";

/** Le retour peut-il passer par l'historique ? Seulement si Fadi a posé l'état à la navigation, pour ce même retour. */
export function retourParHistorique(etatHistorique: unknown, retour: DiagrammeAdresse["retour"]): boolean {
  if (!retour || typeof etatHistorique !== "object" || etatHistorique === null) return false;
  const usr = (etatHistorique as { usr?: unknown }).usr;
  return typeof usr === "object" && usr !== null && (usr as Record<string, unknown>)[CLE_ETAT_RETOUR_DIAGRAMME] === retour;
}

/**
 * D-GD-61 : la dernière caméra reste dans la session de l'onglet (`sessionStorage`, `CLE_VUES_SESSION`), page d'historique
 * par page d'historique. L'historique ne porte qu'un numéro sans signification (`history.state[CLE_ETAT_VUE]`) : la
 * déconnexion efface la session d'un coup, y compris pour les pages précédentes, que le navigateur ne laisse pas réécrire.
 */
export const CLE_ETAT_VUE = "vueGeoData";
export const CLE_VUES_SESSION = "geodata.vues";
const MAX_VUES_SESSION = 20;

/** Vues gardées : numéro de la page d'historique, carte ouverte (`null` : vue libre), caméra. Illisible : aucune. */
function lireVues(texte: string | null): [string, string | null, string][] {
  try {
    const l: unknown = JSON.parse(texte ?? "[]");
    return Array.isArray(l) ? l.filter((x): x is [string, string | null, string] => Array.isArray(x) && x.length === 3 && typeof x[0] === "string" && (x[1] === null || typeof x[1] === "string") && typeof x[2] === "string") : [];
  } catch { return []; }
}

/** Numéro de la page d'historique, ou null si Fadi n'y a pas encore gardé de vue. */
export function numeroVue(etatHistorique: unknown): string | null {
  const n = typeof etatHistorique === "object" && etatHistorique !== null ? (etatHistorique as Record<string, unknown>)[CLE_ETAT_VUE] : null;
  return typeof n === "string" ? n : null;
}

/** Vues de la session avec celle de cette page à la fin ; les plus anciennes sortent. */
export function garderVue(texte: string | null, numero: string, carteId: string | null, camera: Camera): string {
  return JSON.stringify([...lireVues(texte).filter(([n]) => n !== numero), [numero, carteId, ecrireCamera(camera)]].slice(-MAX_VUES_SESSION));
}

/** Caméra gardée pour cette page et cette carte ; null si rien n'est gardé, si c'est une autre carte ou si c'est mal formé. */
export function vueDeSession(texte: string | null, numero: string | null, carteId: string | null): Camera | null {
  const vue = lireVues(texte).find(([n, carte]) => n === numero && carte === carteId);
  return vue ? lireCamera(vue[2]) : null;
}

/** Fragment sans caméra : le reste de l'adresse est gardé tel quel. */
export function sansPosition(fragment: string): string {
  const p = new URLSearchParams(fragment.replace(/^#/, ""));
  p.delete("v");
  return p.toString();
}

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const ID_DIAGRAMME = /^[A-Za-z0-9_.-]{1,64}$/;
const NUMERO = /^[1-9][0-9]{0,8}$/;
const MAX_COUCHES_ADRESSE = 20;
const arrondi = (x: number, n: number) => Number(x.toFixed(n));
const ecrireCamera = (c: Camera) => [arrondi(c.lon, 5), arrondi(c.lat, 5), arrondi(c.zoom, 2), arrondi(c.cap, 1), ...(c.inclinaison || c.projection ? [arrondi(c.inclinaison ?? 0, 1)] : []), ...(c.projection ? [c.projection] : [])].join(",");

export function ecrireAdresseVue(e: EtatAdresse): string {
  const p = new URLSearchParams();
  // GDE-L12d r1 : tant que le diagramme de l'adresse est ouvert sur sa zone, l'adresse reste la sienne (une page
  // rechargée le rouvre) : zone, diagramme et retour seulement, jamais de position.
  if (e.diagramme && e.zoneId) {
    p.set("z", e.zoneId);
    p.set("d", [e.diagramme.id, e.diagramme.revision, e.diagramme.zoneRevision].join("~"));
    if (e.diagramme.retour) p.set("retour", e.diagramme.retour);
    return p.toString();
  }
  if (e.camera) p.set("v", ecrireCamera(e.camera));
  if (e.carteId) p.set("carte", e.carteId);
  if (e.couches.length) p.set("c", e.couches.map((k) => [k.coucheId, k.versionId, ...(k.visible ? [] : ["m"]), ...(k.regrouper ? ["g"] : [])].join("~")).join(","));
  if (e.indicateur) p.set("i", JSON.stringify(e.indicateur));
  if (e.zoneId) p.set("z", e.zoneId);
  return p.toString();
}

/** Diagramme de l'adresse : seulement avec sa zone, sans caméra (aucune position n'accompagne un diagramme). */
function lireDiagramme(p: URLSearchParams, zoneId: string | null, camera: Camera | null): DiagrammeAdresse | null {
  const d = p.get("d");
  if (!d || !zoneId || camera) return null;
  const [id, revision, zoneRevision, ...reste] = d.split("~");
  if (reste.length || !id || !ID_DIAGRAMME.test(id) || !NUMERO.test(revision ?? "") || !NUMERO.test(zoneRevision ?? "")) return null;
  const r = p.get("retour");
  return { id, revision: Number(revision), zoneRevision: Number(zoneRevision), retour: r === "etude" || r === "portfolio" ? r : null };
}

function lireCamera(v: string | null): Camera | null {
  if (!v) return null;
  const morceaux = v.split(",");
  const globe = morceaux.length === 6;
  if (globe && morceaux.pop() !== "globe") return null;
  const n = morceaux.map(Number);
  if ((n.length !== 4 && n.length !== 5) || !n.every(Number.isFinite)) return null;
  const [lon, lat, zoom, cap, inclinaison = 0] = n as [number, number, number, number, number?];
  if (lon < -180 || lon > 180 || lat < -85.05 || lat > 85.05 || zoom < 0 || zoom > 18 || inclinaison < 0 || inclinaison > INCLINAISON_MAX) return null;
  return { lon, lat, zoom, cap: ((cap % 360) + 360) % 360, ...(inclinaison ? { inclinaison } : {}), ...(globe ? { projection: "globe" as const } : {}) };
}

function lireCouches(c: string | null): CoucheAdresse[] {
  const couches: CoucheAdresse[] = [];
  for (const morceau of (c ?? "").split(",").slice(0, MAX_COUCHES_ADRESSE)) {
    const [coucheId, versionId, ...options] = morceau.split("~");
    if (!coucheId || !versionId || !ID.test(coucheId) || !ID.test(versionId) || couches.some((k) => k.coucheId === coucheId)) continue;
    couches.push({ coucheId, versionId, visible: !options.includes("m"), regrouper: options.includes("g") });
  }
  return couches;
}

function lireIndicateur(i: string | null): CleIndicateur | null {
  if (!i) return null;
  try {
    const x = JSON.parse(i) as Record<string, unknown>;
    const texte = (v: unknown) => typeof v === "string" && v.length > 0 && v.length <= 200;
    if (!x || typeof x !== "object" || !texte(x["famille"])) return null;
    if (!(x["theme"] === null || texte(x["theme"])) || !(x["modalite"] === null || texte(x["modalite"]))) return null;
    if (!MILIEUX.includes(x["milieu"] as Milieu) || !SEXES.includes(x["sexe"] as Sexe)) return null;
    return { theme: x["theme"] as string | null, famille: x["famille"] as string, modalite: x["modalite"] as string | null, milieu: x["milieu"] as Milieu, sexe: x["sexe"] as Sexe };
  } catch {
    return null;
  }
}

/** Lit un fragment d'adresse (avec ou sans `#`) ; null s'il ne décrit aucune vue. Les parties mal formées sont ignorées. */
export function lireAdresseVue(fragment: string): EtatAdresse | null {
  const p = new URLSearchParams(fragment.replace(/^#/, ""));
  const camera = lireCamera(p.get("v"));
  const carte = p.get("carte");
  const carteId = carte && ID.test(carte) ? carte : null;
  const couches = lireCouches(p.get("c"));
  const indicateur = lireIndicateur(p.get("i"));
  const z = p.get("z");
  const zoneId = z && ID.test(z) ? z : null;
  const diagramme = lireDiagramme(p, zoneId, camera);
  if (!camera && !carteId && !couches.length && !indicateur && !zoneId) return null;
  return { camera, carteId, couches, indicateur, ...(zoneId ? { zoneId } : {}), ...(diagramme ? { diagramme } : {}) };
}
