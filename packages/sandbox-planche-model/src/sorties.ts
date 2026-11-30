/**
 * Sorties des feuilles (C2, volet D, étape D2b : D7-F11-206, D7-F11-213, D7-F11-162, D7-F11-184). Pur : ni React, ni DOM.
 *
 * - Couleurs de sortie : couleur (traits balisés à la couleur de leur balise), niveaux de gris, noir et blanc (sortie
 *   d'origine, réglage absent).
 * - Table de plumes de l'agence (gabarit d'agence) : pour une couleur de balise, plume (mm papier) et gris (% de noir).
 *   Fadi n'en fournit aucune valeur : sans ligne, « noir et blanc » met tout en noir et « gris » convertit la couleur
 *   par sa luminance.
 * - Demi-teinte : par fenêtre, des balises en fond de plan (gris 40 %, trait 0,25 mm) ; la scène source est inchangée.
 * - Styles de sortie : « Écran » (d'origine), « Plan de permis » (coupé épais, textes plus grands ; réglages modifiables,
 *   pas une règle) et « Croquis » (traits tremblés à la même échelle : extrémités, cotes et textes exacts). Le style ne
 *   change que la sortie, jamais le modèle ni l'échelle.
 */
import type { ReglagesPlanche } from "./annotations.js";
import { REGLAGES_DEFAUT } from "./annotations.js";
import { BORNES_PLUME, hauteurIso3098 } from "./echelles.js";
import { type Modele, modifierAnnotations } from "./geometrie-libre.js";
import type { P2 } from "./plan-vectoriel.js";

export type StyleSortie = "ecran" | "permis" | "croquis";
export const STYLES_SORTIE: readonly StyleSortie[] = ["ecran", "permis", "croquis"];
export type CouleursSortie = "couleur" | "gris" | "noir-blanc";
export const COULEURS_SORTIE: readonly CouleursSortie[] = ["couleur", "gris", "noir-blanc"];

/** Réglages du style « Plan de permis » : plume du coupé (mm) et hauteurs des textes (série ISO 3098). */
export interface ReglagesPermis {
  readonly coupe: number;
  readonly titres: number;
  readonly cotes: number;
}
/** Valeurs proposées du style « Plan de permis » : convention graphique modifiable, pas une exigence. */
export const PERMIS_DEFAUT: ReglagesPermis = { coupe: 0.7, titres: 5, cotes: 3.5 };

/** Réglages de sortie d'une feuille ; absent = écran, noir et blanc (sortie d'origine). */
export interface SortieFeuille {
  readonly style?: StyleSortie;
  readonly couleurs?: CouleursSortie;
  /** Réglages du style « Plan de permis » ; absent = PERMIS_DEFAUT. */
  readonly permis?: ReglagesPermis;
}

/** Fond de plan en demi-teinte : 40 % de noir, trait de 0,25 mm. */
export const DEMI_TEINTE = { gris: 40, epaisseur: 0.25 } as const;
/** Balises en demi-teinte par fenêtre, au plus. */
export const DEMI_TEINTE_MAX = 64;

/** Ligne de la table de plumes : une couleur de balise, sa plume (absente = traits de l'échelle) et son gris. */
export interface LignePlume {
  /** Couleur de balise `#rrggbb` (minuscules). */
  readonly couleur: string;
  /** Plume en mm papier ; absente = épaisseurs de la table des échelles ou d'origine. */
  readonly plume?: number;
  /** Gris en « niveaux de gris », en % de noir (100 = noir). */
  readonly gris: number;
}
export const LIGNES_PLUMES_MAX = 32;
export type ErreurTablePlumes = "couleur" | "plume" | "gris" | "doublon" | "limite";

const fini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const COULEUR = /^#[0-9a-f]{6}$/i;

export function verifierLignePlume(l: LignePlume): ErreurTablePlumes | null {
  if (typeof l.couleur !== "string" || !COULEUR.test(l.couleur)) return "couleur";
  if (l.plume !== undefined && !(fini(l.plume) && l.plume >= BORNES_PLUME.min && l.plume <= BORNES_PLUME.max)) return "plume";
  if (!(fini(l.gris) && l.gris >= 0 && l.gris <= 100)) return "gris";
  return null;
}

/** Erreur d'une table, ou `null` : lignes valides, une couleur au plus une fois, LIGNES_PLUMES_MAX lignes au plus. */
export function verifierTablePlumes(lignes: readonly LignePlume[]): ErreurTablePlumes | null {
  if (lignes.length > LIGNES_PLUMES_MAX) return "limite";
  for (const l of lignes) {
    const e = verifierLignePlume(l);
    if (e) return e;
  }
  return new Set(lignes.map((l) => l.couleur.toLowerCase())).size === lignes.length ? null : "doublon";
}

/** Table reçue (document, delta, gabarit) : jamais crue sur parole. */
export function estTablePlumes(v: unknown): v is readonly LignePlume[] {
  if (!Array.isArray(v) || !v.every((l) => estObjet(l) && Object.keys(l).every((k) => k === "couleur" || k === "plume" || k === "gris"))) return false;
  return verifierTablePlumes(v as LignePlume[]) === null;
}

/** Règle la table de plumes de la Planche (un pas) ; une table vide retire le réglage. */
export function reglerTablePlumes(m: Modele, lignes: readonly LignePlume[]): { readonly ok: true; readonly modele: Modele } | { readonly ok: false; readonly erreur: ErreurTablePlumes } {
  const e = verifierTablePlumes(lignes);
  if (e) return { ok: false, erreur: e };
  const propre = lignes.map((l) => ({ couleur: l.couleur.toLowerCase(), ...(l.plume !== undefined ? { plume: l.plume } : {}), gris: l.gris }));
  const modele = modifierAnnotations(m, (a) => {
    const { plumesAgence: _ancienne, ...reste } = a.reglages ?? REGLAGES_DEFAUT;
    a.reglages = (propre.length ? { ...reste, plumesAgence: propre } : reste) as ReglagesPlanche;
  }).modele;
  return { ok: true, modele };
}

/** Ligne de la table pour une couleur de balise, ou `undefined`. */
export function ligneDeLaCouleur(m: Modele, couleur: string): LignePlume | undefined {
  const c = couleur.toLowerCase();
  return m.annotations?.reglages?.plumesAgence?.find((l) => l.couleur === c);
}

/** Réglages de sortie reçus (document, delta). */
export function estSortieFeuille(v: unknown): v is SortieFeuille {
  if (!estObjet(v) || !Object.keys(v).every((k) => k === "style" || k === "couleurs" || k === "permis")) return false;
  if (v["style"] !== undefined && !STYLES_SORTIE.includes(v["style"] as StyleSortie)) return false;
  if (v["couleurs"] !== undefined && !COULEURS_SORTIE.includes(v["couleurs"] as CouleursSortie)) return false;
  return v["permis"] === undefined || estReglagesPermis(v["permis"]);
}

export function estReglagesPermis(v: unknown): v is ReglagesPermis {
  return estObjet(v) && Object.keys(v).length === 3 && fini(v["coupe"]) && v["coupe"] >= BORNES_PLUME.min && v["coupe"] <= BORNES_PLUME.max && hauteurIso3098(v["titres"]) && hauteurIso3098(v["cotes"]);
}

/** Balises en demi-teinte reçues : identifiants distincts, DEMI_TEINTE_MAX au plus. */
export function estDemiTeinte(v: unknown): v is readonly string[] {
  return Array.isArray(v) && v.length <= DEMI_TEINTE_MAX && v.every((x) => typeof x === "string" && x.length > 0) && new Set(v).size === v.length;
}

// ————————————————————————————————————————————————————————————— Couleur d'un trait

export type Rvb = readonly [number, number, number];

/** `#rrggbb` en composantes de 0 à 1, ou `null` si illisible. */
export function rvbDe(hex: string): Rvb | null {
  if (!COULEUR.test(hex)) return null;
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Gris d'une couleur par sa luminance (Rec. 709, sur les composantes telles quelles) : 0 = noir, 1 = blanc. */
export function luminance(c: Rvb): number {
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/** Gris donné en % de noir, en composantes. */
export const grisDeNoir = (pourcent: number): Rvb => {
  const v = 1 - Math.min(100, Math.max(0, pourcent)) / 100;
  return [v, v, v];
};

/**
 * Couleur et plume de sortie d'un trait balisé de couleur `couleur` : `couleur` = null pour le noir, `plume` = null pour
 * garder l'épaisseur calculée.
 */
export function rendreBalise(couleur: string, mode: CouleursSortie, ligne: LignePlume | undefined): { readonly couleur: Rvb | null; readonly plume: number | null } {
  const plume = ligne?.plume ?? null;
  if (mode === "noir-blanc") return { couleur: null, plume };
  const c = rvbDe(couleur);
  if (mode === "couleur") return { couleur: c && (c[0] || c[1] || c[2]) ? c : null, plume };
  if (ligne) return { couleur: ligne.gris >= 100 ? null : grisDeNoir(ligne.gris), plume };
  if (!c) return { couleur: null, plume };
  const l = luminance(c);
  return { couleur: l <= 0 ? null : [l, l, l], plume };
}

// ————————————————————————————————————————————————————————————— Croquis

/** Amplitude (mm papier) et pas (mm papier) du tremblé du croquis. */
export const CROQUIS = { amplitude: 0.35, pas: 6 } as const;

/** Bruit déterministe dans [-1, 1] d'après une graine. */
function bruit(graine: number): number {
  const s = Math.sin(graine * 12.9898 + 78.233) * 43758.5453;
  return 2 * (s - Math.floor(s)) - 1;
}

/**
 * Trait tremblé à la main entre `a` et `b` : extrémités exactes, points intermédiaires écartés de la droite d'au plus
 * CROQUIS.amplitude, toujours le même dessin pour le même trait.
 */
export function tracerCroquis(a: P2, b: P2): readonly P2[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l = Math.hypot(dx, dy);
  if (l < 1) return [a, b];
  const n = Math.max(2, Math.ceil(l / CROQUIS.pas));
  const nx = -dy / l;
  const ny = dx / l;
  const graine = Math.round(a.x * 7 + a.y * 13 + b.x * 17 + b.y * 19);
  const pts: P2[] = [a];
  for (let i = 1; i < n; i++) {
    const t = i / n;
    // Écart nul aux extrémités, plus fort au milieu : le trait part et arrive au bon point.
    const e = CROQUIS.amplitude * Math.sin(Math.PI * t) * bruit(graine + i);
    pts.push({ x: a.x + dx * t + nx * e, y: a.y + dy * t + ny * e });
  }
  pts.push(b);
  return pts;
}

// ————————————————————————————————————————————————————————————— Table des calques (D2c)

/** Ligne de la table des calques : balise désignée par son nom, nom du calque de sortie (DXF, SVG, PDF). */
export interface LigneCalque {
  readonly balise: string;
  readonly calque: string;
}
/** Table des calques de l'agence ; `preregle` « iso-13567 » ne donne que la structure des champs, jamais des noms. */
export interface TableCalques {
  readonly preregle?: "iso-13567";
  readonly lignes: readonly LigneCalque[];
}
export const LIGNES_CALQUES_MAX = 64;
export type ErreurTableCalques = "balise" | "calque" | "iso" | "doublon" | "limite";
/** Nom de calque accepté partout (DXF compris) : lettres ASCII, chiffres, « - », « _ », « . », « $ » et espace ; 64 au plus. */
const NOM_CALQUE = /^[A-Za-z0-9_\-$. ]{1,64}$/;

/**
 * Champs ISO 13567-2 dans l'ordre : agent responsable (2), élément (6), présentation (2), statut (1, facultatif). Un champ
 * plus court est complété par « - ». La norme ne fournit aucun code : ils sont saisis par l'agence.
 */
export const CHAMPS_ISO_13567 = [
  { id: "agent", longueur: 2, requis: true },
  { id: "element", longueur: 6, requis: true },
  { id: "presentation", longueur: 2, requis: false },
  { id: "statut", longueur: 1, requis: false },
] as const;
export type ChampIso13567 = (typeof CHAMPS_ISO_13567)[number]["id"];

/** Nom ISO 13567 composé des champs saisis, ou `null` (caractère hors A-Z, 0-9, « - » ; champ trop long ; champ requis vide). */
export function nomIso13567(v: Readonly<Partial<Record<ChampIso13567, string>>>): string | null {
  let nom = "";
  for (const c of CHAMPS_ISO_13567) {
    const s = (v[c.id] ?? "").trim().toUpperCase();
    if (!/^[A-Z0-9-]*$/.test(s) || s.length > c.longueur) return null;
    if (c.requis && !s.replace(/-/g, "")) return null;
    if (c.id === "statut" && !s) continue;
    nom += s.padEnd(c.longueur, "-");
  }
  return nom;
}

/** Champs d'un nom ISO 13567 (10 ou 11 caractères), ou `null`. */
export function champsIso13567(nom: string): Record<ChampIso13567, string> | null {
  if (!/^[A-Z0-9-]{10,11}$/.test(nom)) return null;
  return { agent: nom.slice(0, 2), element: nom.slice(2, 8), presentation: nom.slice(8, 10), statut: nom.slice(10, 11) };
}

export function verifierTableCalques(t: TableCalques): ErreurTableCalques | null {
  if (t.lignes.length > LIGNES_CALQUES_MAX) return "limite";
  for (const l of t.lignes) {
    if (typeof l.balise !== "string" || !l.balise.trim() || l.balise.length > 80) return "balise";
    if (t.preregle === "iso-13567" && (typeof l.calque !== "string" || !champsIso13567(l.calque))) return "iso";
    if (typeof l.calque !== "string" || !NOM_CALQUE.test(l.calque)) return "calque";
  }
  return new Set(t.lignes.map((l) => l.balise)).size === t.lignes.length ? null : "doublon";
}

export function estTableCalques(v: unknown): v is TableCalques {
  if (!estObjet(v) || !Object.keys(v).every((k) => k === "preregle" || k === "lignes")) return false;
  if (v["preregle"] !== undefined && v["preregle"] !== "iso-13567") return false;
  if (!Array.isArray(v["lignes"]) || !v["lignes"].every((l) => estObjet(l) && Object.keys(l).length === 2)) return false;
  return verifierTableCalques(v as unknown as TableCalques) === null;
}

/** Règle la table des calques (un pas) ; sans ligne ni préréglage, le réglage est retiré. */
export function reglerTableCalques(m: Modele, t: TableCalques): { readonly ok: true; readonly modele: Modele } | { readonly ok: false; readonly erreur: ErreurTableCalques } {
  const e = verifierTableCalques(t);
  if (e) return { ok: false, erreur: e };
  const propre: TableCalques = { ...(t.preregle ? { preregle: t.preregle } : {}), lignes: t.lignes.map((l) => ({ balise: l.balise.trim(), calque: l.calque })) };
  const modele = modifierAnnotations(m, (a) => {
    const { calquesAgence: _ancienne, ...reste } = a.reglages ?? REGLAGES_DEFAUT;
    a.reglages = (propre.lignes.length || propre.preregle ? { ...reste, calquesAgence: propre } : reste) as ReglagesPlanche;
  }).modele;
  return { ok: true, modele };
}

/** Nom du calque de sortie d'une balise (par son nom), ou `undefined` : la balise garde son nom. */
export function calqueDeLaBalise(m: Modele, nomBalise: string): string | undefined {
  return m.annotations?.reglages?.calquesAgence?.lignes.find((l) => l.balise === nomBalise)?.calque;
}

// ————————————————————————————————————————————————————————————— Remplacements par fenêtre (C2, D1d)

/** Balises au plus dans les remplacements d'une fenêtre. */
export const REMPLACEMENTS_MAX = 64;

/** Remplacements d'une fenêtre reçus (document, delta) : forme seulement ; l'existence des balises est vérifiée à part. */
export function estRemplacementsFenetre(v: unknown): v is import("./annotations.js").RemplacementsFenetre {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const r = v as Record<string, unknown>;
  if (!Object.keys(r).every((k) => k === "cachees" || k === "plumes" || k === "poche")) return false;
  const c = r["cachees"];
  if (c !== undefined && !(Array.isArray(c) && c.length <= REMPLACEMENTS_MAX && c.every((x) => typeof x === "string" && x.length > 0 && x.length <= 64) && new Set(c).size === c.length)) return false;
  const p = r["plumes"];
  if (
    p !== undefined &&
    !(
      Array.isArray(p) &&
      p.length <= REMPLACEMENTS_MAX &&
      p.every((x) => typeof x === "object" && x !== null && Object.keys(x).every((k) => k === "balise" || k === "plume") && typeof (x as { balise: unknown }).balise === "string" && typeof (x as { plume: unknown }).plume === "number" && Number.isFinite((x as { plume: number }).plume) && (x as { plume: number }).plume >= 0.05 && (x as { plume: number }).plume <= 2) &&
      new Set(p.map((x) => (x as { balise: string }).balise)).size === p.length
    )
  )
    return false;
  return r["poche"] === undefined || r["poche"] === "gris" || r["poche"] === "aucun";
}
