/**
 * Réglages de la présentation 3D (cas 4, lot C2, volet P, étape 4 « Ambiance et son » ; maquette
 * `familles/C2-Presentation/maquettes/p4/c2-p4a-ambiance-sons.png`). Pur : ni DOM ni Three.js.
 *
 * `annotations.presentation` : cinq interrupteurs d'ambiance (absents = allumés, comme la maquette) et un son facultatif
 * par plan, rangé sous la clé stable du plan (nature et référence : un recalcul du plan de vol ne déplace pas les sons).
 * Un son est un fichier déposé (.ogg, .mp3, .wav, 2 Mo au plus) gardé dans la Planche comme les images de fond ; un son
 * de bibliothèque exige sa source et sa licence. Aucun son n'est fourni par Fadi. Un pas d'annulation par changement.
 */
import { type Modele, modifierAnnotations } from "./geometrie-libre.js";
import type { PlanVol } from "./plan-de-vol.js";

export type InterrupteurAmbiance = "environnement" | "halo" | "etalonnage" | "etiquettes" | "son";
export const INTERRUPTEURS_AMBIANCE: readonly InterrupteurAmbiance[] = ["environnement", "halo", "etalonnage", "etiquettes", "son"];

export type TypeSon = "audio/ogg" | "audio/mpeg" | "audio/wav";
export const TYPES_SON: readonly TypeSon[] = ["audio/ogg", "audio/mpeg", "audio/wav"];
/** 2 Mo par son (décision proposée avec la maquette p4). */
export const TAILLE_SON_MAX = 2 * 1024 * 1024;

export interface SonPlan {
  /** Nom du fichier déposé. */
  readonly nom: string;
  readonly type: TypeSon;
  /** data:audio/…;base64,… */
  readonly donnees: string;
  /** Octets du fichier. */
  readonly taille: number;
  /** « fichiers » = les siens ; « bibliotheque » = bibliothèque libre, avec source (adresse) et licence saisies. */
  readonly origine: "fichiers" | "bibliotheque";
  readonly source?: string;
  readonly licence?: string;
}

export interface ReglagesPresentation {
  /** Interrupteur éteint = `false` ; absent = allumé. */
  readonly ambiance?: Readonly<Partial<Record<InterrupteurAmbiance, boolean>>>;
  readonly sons?: Readonly<Record<string, SonPlan>>;
  /** Calques animés par plan (même clé que les sons) : affichage du lecteur seulement, ni le dessin ni les altitudes ne changent. */
  readonly calques?: Readonly<Record<string, readonly CalqueAnime[]>>;
}

/** Une balise du dessin animée pendant un plan. */
export interface CalqueAnime {
  readonly balise: string;
  /** Cachée pendant ce plan si `false` : ses décalages restent saisis, mais ne servent pas. */
  readonly montree: boolean;
  /** Décalage vertical (m) au début du mouvement, puis à son arrivée. */
  readonly debut: number;
  readonly fin: number;
}
/** Au plus 20 balises par présentation, 10 km de décalage : les bornes que le lecteur relit. */
export const CALQUES_ANIMES_MAX = 20;
export const DECALAGE_CALQUE_MAX = 10000;
const estCalque = (v: unknown): v is CalqueAnime => {
  if (typeof v !== "object" || v === null) return false;
  const { balise, montree, debut, fin } = v as Record<string, unknown>;
  return typeof balise === "string" && balise !== "" && typeof montree === "boolean" && [debut, fin].every((d) => typeof d === "number" && Math.abs(d) <= DECALAGE_CALQUE_MAX);
};
/** Une balise n'apparaît qu'une fois par plan. */
const sontCalques = (v: unknown): v is NonNullable<ReglagesPresentation["calques"]> =>
  typeof v === "object" && v !== null && !Array.isArray(v) &&
  Object.values(v).every((l) => Array.isArray(l) && l.length > 0 && l.every(estCalque) && new Set(l.map((c) => c.balise)).size === l.length) &&
  new Set(Object.values(v as Record<string, CalqueAnime[]>).flat().map((c) => c.balise)).size <= CALQUES_ANIMES_MAX;

/** Clé stable d'un plan : nature et référence (local, niveau). */
export const cleDuPlan = (p: Pick<PlanVol, "nature" | "ref">): string => (p.ref ? `${p.nature}:${p.ref}` : p.nature);

export const reglagesPresentationDe = (m: Modele): ReglagesPresentation => m.annotations?.presentation ?? {};

export function interrupteurAmbiance(r: ReglagesPresentation, k: InterrupteurAmbiance): boolean {
  return r.ambiance?.[k] !== false;
}

function ecrire(m: Modele, f: (r: ReglagesPresentation) => ReglagesPresentation): Modele {
  return modifierAnnotations(m, (a) => {
    const r = f(a.presentation ?? {});
    const vide = (!r.ambiance || Object.keys(r.ambiance).length === 0) && (!r.sons || Object.keys(r.sons).length === 0) && !r.calques;
    if (vide) delete a.presentation;
    else a.presentation = r;
  }).modele;
}

/** Allume ou éteint un interrupteur d'ambiance (allumé = valeur par défaut, retirée du modèle). */
export function reglerAmbiance(m: Modele, k: InterrupteurAmbiance, allume: boolean): Modele {
  return ecrire(m, (r) => {
    const ambiance: Partial<Record<InterrupteurAmbiance, boolean>> = { ...(r.ambiance ?? {}) };
    if (allume) delete ambiance[k];
    else ambiance[k] = false;
    return { ...r, ambiance };
  });
}

/** Calques animés d'un plan, dans l'ordre ; une liste vide les retire. `null` : balise absente, doublon ou décalage hors bornes. */
export function reglerCalquesAnimes(m: Modele, clePlan: string, liste: readonly CalqueAnime[]): Modele | null {
  const { [clePlan]: _avant, ...autres } = reglagesPresentationDe(m).calques ?? {};
  const calques = liste.length ? { ...autres, [clePlan]: liste } : autres;
  // Une balise purgée du dessin reste réglée, sans effet ; elle n'empêche pas de changer les autres.
  const connue = (id: string) => Object.hasOwn(m.annotations?.balises ?? {}, id) || (_avant ?? []).some((c) => c.balise === id);
  if (!sontCalques(calques) || !liste.every((c) => connue(c.balise))) return null;
  return ecrire(m, ({ calques: _anciens, ...r }) => (Object.keys(calques).length ? { ...r, calques } : r));
}

export type RefusSon = "type" | "taille" | "nom" | "source" | "licence" | "donnees";

/** Contrôle d'un son avant dépôt ; `null` = accepté. */
export function controlerSon(s: SonPlan): RefusSon | null {
  if (!TYPES_SON.includes(s.type)) return "type";
  if (!(s.taille > 0 && s.taille <= TAILLE_SON_MAX)) return "taille";
  if (s.nom.trim() === "") return "nom";
  if (!s.donnees.startsWith(`data:${s.type};base64,`)) return "donnees";
  if (s.origine === "bibliotheque") {
    if (!s.source || s.source.trim() === "") return "source";
    if (!s.licence || s.licence.trim() === "") return "licence";
  }
  return null;
}

/** Dépose le son d'un plan (remplace le précédent) ; refusé s'il ne passe pas le contrôle. */
export function deposerSon(m: Modele, clePlan: string, s: SonPlan): { readonly ok: true; readonly modele: Modele } | { readonly ok: false; readonly motif: RefusSon } {
  const motif = controlerSon(s);
  if (motif) return { ok: false, motif };
  return { ok: true, modele: ecrire(m, (r) => ({ ...r, sons: { ...(r.sons ?? {}), [clePlan]: s } })) };
}

export function retirerSon(m: Modele, clePlan: string): Modele {
  return ecrire(m, (r) => {
    const sons = { ...(r.sons ?? {}) };
    delete sons[clePlan];
    return { ...r, sons };
  });
}

/** Type d'un fichier son d'après son nom ; `null` si le format n'est pas accepté. */
export function typeSonDuNom(nom: string): TypeSon | null {
  const e = nom.toLowerCase().split(".").pop();
  return e === "ogg" || e === "oga" ? "audio/ogg" : e === "mp3" ? "audio/mpeg" : e === "wav" ? "audio/wav" : null;
}

export function estReglagesPresentation(v: unknown): v is ReglagesPresentation {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  if (o["ambiance"] !== undefined) {
    const a = o["ambiance"];
    if (typeof a !== "object" || a === null) return false;
    if (!Object.entries(a).every(([k, x]) => (INTERRUPTEURS_AMBIANCE as readonly string[]).includes(k) && typeof x === "boolean")) return false;
  }
  if (o["sons"] !== undefined) {
    const s = o["sons"];
    if (typeof s !== "object" || s === null) return false;
    for (const x of Object.values(s)) {
      if (typeof x !== "object" || x === null) return false;
      const q = x as Record<string, unknown>;
      if (typeof q["nom"] !== "string" || typeof q["type"] !== "string" || typeof q["donnees"] !== "string" || typeof q["taille"] !== "number") return false;
      if (q["origine"] !== "fichiers" && q["origine"] !== "bibliotheque") return false;
      if ((q["source"] !== undefined && typeof q["source"] !== "string") || (q["licence"] !== undefined && typeof q["licence"] !== "string")) return false;
      if (controlerSon(x as SonPlan) !== null) return false;
    }
  }
  return o["calques"] === undefined || sontCalques(o["calques"]);
}
