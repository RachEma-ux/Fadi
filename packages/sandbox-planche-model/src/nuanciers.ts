/**
 * Nuanciers et teintes du modèle (famille F12 « Matières, textures », lot 3, validation 98 ; maquettes
 * `analyses/familles/F12-Matieres/maquettes/f12-lot3*.png`). Pur : ni React, ni DOM, ni base.
 *
 * Interface ≠ base de données (D-GD-29) : aucun nuancier n'est écrit ici. RAL, NCS et les nuanciers des fabricants
 * appartiennent à leurs éditeurs ; l'administrateur charge le fichier dont il a les droits (CSV). Le serveur le lit avec
 * les règles de ce module, range chaque teinte en base (`sandbox_nuanciers_teintes`) et archive le fichier tel quel
 * (`sandbox_bibliotheque_fichiers`). Les couleurs d'un nuancier sont des ÉQUIVALENTS ÉCRAN, approximatifs : la teinte
 * réelle se vérifie sur l'échantillon physique.
 *
 * Fichier attendu : une ligne d'en-tête, puis une ligne par teinte ; séparateur « ; » ou « , » ; colonnes (ordre libre,
 * accents et casse indifférents) : nuancier, code, nom, couleur (#rrggbb, équivalent écran), source ; facultative :
 * version (1 si absente). Une teinte rangée ne change jamais : une nouvelle valeur passe par une nouvelle version.
 *
 * Écart de teinte : ΔE CIEDE2000 (CIE 142-2001 ; formule de Sharma, Wu et Dalal, 2005), calculé sur les couleurs écran
 * converties de sRGB (IEC 61966-2-1) en L*a*b* (illuminant D65). Les paliers affichés (moins de 2 « très proche », 2 à 5
 * « proche », plus de 5 « visible ») sont des repères d'interface (validation 98), pas une règle de conformité.
 *
 * Tableau « Teintes du modèle » exporté en CSV : il porte matière, couleur, nuancier, code, nom, ΔE, emploi (faces,
 * objets) et source ; il ne porte ni les faces ni les objets eux-mêmes.
 */
import type { Materiau, ReferenceNuancier } from "./annotations.js";
import { decouperLigneCsv, nombreCsv, normaliserEnteteCsv } from "./bibliotheque-elements.js";
import { nomLibre } from "./bibliotheque-matieres.js";
import { modifierAnnotations, type Id, type Modele } from "./geometrie-libre.js";
import { emploiMatieres, NOM_MATIERE_MAX } from "./matieres.js";

/** Bornes de forme (choix Fadi, pas des valeurs de teinte). */
export const BORNES_NUANCIERS = { lignes: 5000, nuancier: 80, code: 40, nom: 80, source: 500, version: 1_000_000 } as const;

/** Paliers d'affichage de l'écart ΔE 2000 (repères d'interface, validation 98). */
export const PALIERS_DELTA_E = { tresProche: 2, proche: 5 } as const;
export type PalierDeltaE = "tres-proche" | "proche" | "visible";
export const palierDeltaE = (d: number): PalierDeltaE => (d < PALIERS_DELTA_E.tresProche ? "tres-proche" : d <= PALIERS_DELTA_E.proche ? "proche" : "visible");

export interface TeinteNuancier {
  readonly nuancier: string;
  readonly code: string;
  readonly version: number;
  readonly nom: string;
  /** Équivalent écran `#rrggbb`, en minuscules. */
  readonly couleur: string;
  readonly source: string;
}

export type MotifRefusTeinte = "nuancier" | "code" | "nom" | "couleur" | "source" | "version" | "colonnes" | "doublon";
export interface RefusLigneTeinte {
  /** Numéro de la ligne dans le fichier (1 = en-tête). */
  readonly ligne: number;
  readonly motif: MotifRefusTeinte;
}
export type LectureFichierNuancier =
  | { readonly ok: true; readonly teintes: readonly TeinteNuancier[]; readonly refus: readonly RefusLigneTeinte[] }
  | { readonly ok: false; readonly erreur: "vide" | "en-tete" | "trop-de-lignes"; readonly detail: string };

const COLONNES = ["nuancier", "code", "nom", "couleur", "source", "version"] as const;
type Colonne = (typeof COLONNES)[number];
const OBLIGATOIRES: readonly Colonne[] = ["nuancier", "code", "nom", "couleur", "source"];
const RE_COULEUR = /^#[0-9a-fA-F]{6}$/;
const CHAMPS = ["nuancier", "code", "version", "nom", "couleur", "source"];

const estTexte = (v: unknown, max: number): v is string => typeof v === "string" && v.trim().length >= 1 && v.trim().length <= max && !/[\u0000-\u0008\u000b-\u001f]/.test(v);
const estVersion = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= BORNES_NUANCIERS.version;
const meme = (a: string, b: string) => a.trim().toLocaleLowerCase("fr") === b.trim().toLocaleLowerCase("fr");
/** Clé d'une teinte : nuancier et code, sans casse. */
const cleTeinte = (nuancier: string, code: string) => `${nuancier.trim().toLocaleLowerCase("fr")}\u0000${code.trim().toLocaleLowerCase("fr")}`;

/** Relit une teinte (objet rendu par l'API ou rangé en base) avec les règles du fichier ; `null` si elle est mal formée. */
export function lireTeinteNuancier(v: unknown): TeinteNuancier | null {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (Object.keys(o).some((k) => !CHAMPS.includes(k))) return null;
  const { nuancier, code, version, nom, couleur, source } = o;
  if (!estTexte(nuancier, BORNES_NUANCIERS.nuancier) || !estTexte(code, BORNES_NUANCIERS.code) || !estVersion(version) || !estTexte(nom, BORNES_NUANCIERS.nom) || !estTexte(source, BORNES_NUANCIERS.source)) return null;
  if (typeof couleur !== "string" || !RE_COULEUR.test(couleur)) return null;
  return { nuancier: nuancier.trim(), code: code.trim(), version, nom: nom.trim(), couleur: couleur.toLowerCase(), source: source.trim() };
}

/** Relit une référence de nuancier (matière d'une Planche, palette) ; `null` si elle est mal formée. */
export function lireReferenceNuancier(v: unknown): ReferenceNuancier | null {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (Object.keys(o).some((k) => !["nuancier", "code", "nom", "source"].includes(k))) return null;
  const { nuancier, code, nom, source } = o;
  if (!estTexte(nuancier, BORNES_NUANCIERS.nuancier) || !estTexte(code, BORNES_NUANCIERS.code) || !estTexte(nom, BORNES_NUANCIERS.nom) || !estTexte(source, BORNES_NUANCIERS.source)) return null;
  return { nuancier: nuancier.trim(), code: code.trim(), nom: nom.trim(), source: source.trim() };
}

function lireLigne(valeurs: Readonly<Partial<Record<Colonne, string>>>): TeinteNuancier | MotifRefusTeinte {
  const v = (c: Colonne): string => (valeurs[c] ?? "").trim();
  if (!estTexte(v("nuancier"), BORNES_NUANCIERS.nuancier)) return "nuancier";
  if (!estTexte(v("code"), BORNES_NUANCIERS.code)) return "code";
  if (!estTexte(v("nom"), BORNES_NUANCIERS.nom)) return "nom";
  if (!RE_COULEUR.test(v("couleur"))) return "couleur";
  if (!estTexte(v("source"), BORNES_NUANCIERS.source)) return "source";
  let version = 1;
  if (v("version") !== "") {
    const n = nombreCsv(v("version"));
    if (n === null || !estVersion(n)) return "version";
    version = n;
  }
  return { nuancier: v("nuancier"), code: v("code"), version, nom: v("nom"), couleur: v("couleur").toLowerCase(), source: v("source") };
}

/**
 * Lit un fichier de nuancier. Les lignes refusées sont rendues avec leur numéro et leur motif ; les autres sont gardées.
 * Un même code d'un même nuancier, à la même version, deux fois dans le fichier, est refusé à sa seconde occurrence.
 */
export function lireFichierNuancier(texte: string): LectureFichierNuancier {
  const lignes = texte.replace(/^﻿/, "").split(/\r\n|\n|\r/);
  while (lignes.length && lignes[lignes.length - 1]!.trim() === "") lignes.pop();
  if (!lignes.length || lignes[0]!.trim() === "") return { ok: false, erreur: "vide", detail: "aucune ligne d'en-tête" };
  if (lignes.length - 1 > BORNES_NUANCIERS.lignes) return { ok: false, erreur: "trop-de-lignes", detail: `${BORNES_NUANCIERS.lignes} teintes au plus` };
  const entete = lignes[0]!;
  const sep = entete.includes(";") ? ";" : ",";
  const noms = decouperLigneCsv(entete, sep).map((n) => normaliserEnteteCsv(n));
  const index = new Map<Colonne, number>();
  for (const [i, n] of noms.entries()) {
    if (!(COLONNES as readonly string[]).includes(n) || index.has(n as Colonne)) return { ok: false, erreur: "en-tete", detail: `colonne inconnue ou répétée : « ${n} » (attendues : ${COLONNES.join(", ")})` };
    index.set(n as Colonne, i);
  }
  const manquantes = OBLIGATOIRES.filter((c) => !index.has(c));
  if (manquantes.length) return { ok: false, erreur: "en-tete", detail: `colonnes manquantes : ${manquantes.join(", ")}` };
  const teintes: TeinteNuancier[] = [];
  const refus: RefusLigneTeinte[] = [];
  const vus = new Set<string>();
  for (let i = 1; i < lignes.length; i++) {
    const brute = lignes[i]!;
    if (brute.trim() === "") continue;
    const champs = decouperLigneCsv(brute, sep);
    if (champs.length > noms.length) {
      refus.push({ ligne: i + 1, motif: "colonnes" });
      continue;
    }
    const valeurs: Partial<Record<Colonne, string>> = {};
    for (const [c, j] of index) valeurs[c] = champs[j] ?? "";
    const lu = lireLigne(valeurs);
    if (typeof lu === "string") {
      refus.push({ ligne: i + 1, motif: lu });
      continue;
    }
    const cle = `${cleTeinte(lu.nuancier, lu.code)}@${lu.version}`;
    if (vus.has(cle)) {
      refus.push({ ligne: i + 1, motif: "doublon" });
      continue;
    }
    vus.add(cle);
    teintes.push(lu);
  }
  return { ok: true, teintes, refus };
}

/** Teintes à jour : la version la plus haute de chaque code de chaque nuancier, rangées par nuancier puis par code. */
export function teintesAJour(teintes: readonly TeinteNuancier[]): readonly TeinteNuancier[] {
  const derniers = new Map<string, TeinteNuancier>();
  for (const t of teintes) {
    const k = cleTeinte(t.nuancier, t.code);
    const d = derniers.get(k);
    if (!d || t.version > d.version) derniers.set(k, t);
  }
  return [...derniers.values()].sort((a, b) => a.nuancier.localeCompare(b.nuancier, "fr") || a.code.localeCompare(b.code, "fr", { numeric: true }));
}

/**
 * Nuanciers présents, avec leur nombre de teintes, rangés par nom. Un nuancier est identifié sans casse (comme à
 * l'import) : « Essai » et « essai » sont un seul nuancier, nommé comme sa première occurrence.
 */
export function nuanciersDe(teintes: readonly TeinteNuancier[]): readonly { readonly nom: string; readonly n: number }[] {
  const n = new Map<string, { nom: string; n: number }>();
  for (const t of teintes) {
    const k = t.nuancier.trim().toLocaleLowerCase("fr");
    const e = n.get(k);
    if (e) e.n++;
    else n.set(k, { nom: t.nuancier, n: 1 });
  }
  return [...n.values()].sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

/** Toutes les teintes d'un nuancier, identifié sans casse. */
export function teintesDuNuancier<T extends TeinteNuancier>(teintes: readonly T[], nuancier: string): readonly T[] {
  return teintes.filter((t) => meme(t.nuancier, nuancier));
}

/** Teintes d'un nuancier filtrées par code ou nom (sans accents ni casse). */
export function chercherTeintes(teintes: readonly TeinteNuancier[], nuancier: string, recherche: string): readonly TeinteNuancier[] {
  const sans = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("fr").trim();
  const q = sans(recherche);
  return teintes.filter((t) => meme(t.nuancier, nuancier) && (q === "" || sans(t.code).includes(q) || sans(t.nom).includes(q)));
}

// --- Écart de teinte ------------------------------------------------------------------------------------------------

export type Lab = readonly [number, number, number];

/** sRGB `#rrggbb` → CIE L*a*b* (D65, observateur 2°). */
export function labDe(hex: string): Lab {
  const lin = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const r = lin(1), g = lin(3), b = lin(5);
  // Matrice sRGB → XYZ (IEC 61966-2-1), blanc de référence D65.
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const fx = f(x), fy = f(y), fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** ΔE CIEDE2000 entre deux couleurs L*a*b* (kL = kC = kH = 1). */
export function deltaE2000(p: Lab, q: Lab): number {
  const [L1, a1, b1] = p;
  const [L2, a2, b2] = q;
  const rad = Math.PI / 180;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2);
  const Cm = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const a1p = (1 + G) * a1, a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
  const h = (b: number, a: number) => (b === 0 && a === 0 ? 0 : ((Math.atan2(b, a) / rad) % 360 + 360) % 360);
  const h1p = h(b1, a1p), h2p = h(b2, a2p);
  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p;
    if (dhp > 180) dhp -= 360;
    else if (dhp < -180) dhp += 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * rad);
  const Lpm = (L1 + L2) / 2;
  const Cpm = (C1p + C2p) / 2;
  let hpm = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) <= 180) hpm = (h1p + h2p) / 2;
    else hpm = h1p + h2p < 360 ? (h1p + h2p + 360) / 2 : (h1p + h2p - 360) / 2;
  }
  const T = 1 - 0.17 * Math.cos((hpm - 30) * rad) + 0.24 * Math.cos(2 * hpm * rad) + 0.32 * Math.cos((3 * hpm + 6) * rad) - 0.2 * Math.cos((4 * hpm - 63) * rad);
  const dTheta = 30 * Math.exp(-(((hpm - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cpm ** 7 / (Cpm ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lpm - 50) ** 2) / Math.sqrt(20 + (Lpm - 50) ** 2);
  const Sc = 1 + 0.045 * Cpm;
  const Sh = 1 + 0.015 * Cpm * T;
  const Rt = -Math.sin(2 * dTheta * rad) * Rc;
  return Math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh));
}

/** ΔE 2000 entre deux couleurs écran `#rrggbb`. */
export const ecartTeintes = (c1: string, c2: string): number => deltaE2000(labDe(c1), labDe(c2));

/** Les `n` teintes les plus proches d'une couleur, par ΔE croissant (à égalité, par code). */
export function teintesProches(teintes: readonly TeinteNuancier[], couleur: string, n: number): readonly { readonly teinte: TeinteNuancier; readonly deltaE: number }[] {
  const lab = labDe(couleur);
  return teintes
    .map((teinte) => ({ teinte, deltaE: deltaE2000(lab, labDe(teinte.couleur)) }))
    .sort((a, b) => a.deltaE - b.deltaE || a.teinte.code.localeCompare(b.teinte.code, "fr", { numeric: true }))
    .slice(0, n);
}

// --- Matière et référence -------------------------------------------------------------------------------------------

export const referenceDe = (t: TeinteNuancier): ReferenceNuancier => ({ nuancier: t.nuancier, code: t.code, nom: t.nom, source: t.source });
const memeReference = (r: ReferenceNuancier | undefined, t: { nuancier: string; code: string }) => !!r && cleTeinte(r.nuancier, r.code) === cleTeinte(t.nuancier, t.code);

/** Matière du modèle qui porte déjà cette teinte (même référence et même couleur), s'il y en a une. */
export function matiereDeTeinte(m: Modele, t: TeinteNuancier): Materiau | undefined {
  return Object.values(m.annotations?.materiaux ?? {}).find((x) => memeReference(x.nuancier, t) && x.couleur.toLowerCase() === t.couleur);
}

/** Nom d'une matière créée depuis une teinte : « Terre cuite (NE 140) », borné à la longueur d'un nom de matière. */
export function nomDepuisTeinte(t: TeinteNuancier): string {
  const suffixe = ` (${t.code})`;
  return suffixe.length >= NOM_MATIERE_MAX ? t.nom.slice(0, NOM_MATIERE_MAX) : t.nom.slice(0, NOM_MATIERE_MAX - suffixe.length) + suffixe;
}

export type CreationDepuisTeinte = { readonly deja: true; readonly id: Id } | { readonly deja: false; readonly id: Id; readonly modele: Modele };

/**
 * Crée une matière depuis une teinte, en un pas : la couleur du nuancier et sa référence (nuancier, code, nom, source).
 * Si une matière porte déjà cette teinte, rien n'est créé et son identifiant est rendu. Un nom pris reçoit « (2) ».
 */
export function creerMatiereDepuisTeinte(m: Modele, t: TeinteNuancier): CreationDepuisTeinte {
  const existante = matiereDeTeinte(m, t);
  if (existante) return { deja: true, id: existante.id };
  const pris = Object.values(m.annotations?.materiaux ?? {}).map((x) => x.nom);
  const r = modifierAnnotations(m, (a, id) => {
    const k = id("m");
    a.materiaux[k] = { id: k, nom: nomLibre(pris, nomDepuisTeinte(t)), couleur: t.couleur, nuancier: referenceDe(t) };
    return k;
  });
  return { deja: false, id: r.extra, modele: r.modele };
}

/**
 * Associe une référence de nuancier à une matière, en un pas. `prendreTeinte` faux : la couleur de la matière est gardée
 * (« Associer ») ; vrai : elle prend la couleur du nuancier (« Associer et prendre la teinte »). `null` si la matière
 * n'existe pas.
 */
export function associerReference(m: Modele, id: Id, t: TeinteNuancier, prendreTeinte: boolean): Modele | null {
  if (!m.annotations?.materiaux[id]) return null;
  return modifierAnnotations(m, (a) => {
    const x = a.materiaux[id]!;
    a.materiaux[id] = { ...x, ...(prendreTeinte ? { couleur: t.couleur } : {}), nuancier: referenceDe(t) };
  }).modele;
}

/** Retire la référence de nuancier d'une matière (la couleur reste), en un pas ; `null` si rien à retirer. */
export function retirerReference(m: Modele, id: Id): Modele | null {
  const x = m.annotations?.materiaux[id];
  if (!x?.nuancier) return null;
  return modifierAnnotations(m, (a) => {
    const { nuancier: _n, ...reste } = a.materiaux[id]!;
    a.materiaux[id] = reste;
  }).modele;
}

// --- Teintes du modèle ----------------------------------------------------------------------------------------------

export interface LigneTeintesDuModele {
  readonly materiau: Id;
  readonly nom: string;
  readonly couleur: string;
  readonly teinte: TeinteNuancier;
  readonly deltaE: number;
  readonly palier: PalierDeltaE;
  readonly faces: number;
  readonly objets: number;
  /** La matière porte déjà la teinte exacte et sa référence : rien à remplacer. */
  readonly exacte: boolean;
}

/**
 * Pour chaque matière du modèle, la teinte la plus proche dans le nuancier donné et son écart ΔE 2000, rangées par
 * écart croissant puis par nom. Rend une liste vide si le nuancier n'a aucune teinte.
 */
export function teintesDuModele(m: Modele, teintes: readonly TeinteNuancier[]): readonly LigneTeintesDuModele[] {
  if (!teintes.length) return [];
  const emploi = emploiMatieres(m);
  return Object.values(m.annotations?.materiaux ?? {})
    .map((x): LigneTeintesDuModele => {
      const [p] = teintesProches(teintes, x.couleur.toLowerCase(), 1);
      const exacte = x.couleur.toLowerCase() === p!.teinte.couleur && memeReference(x.nuancier, p!.teinte);
      return { materiau: x.id, nom: x.nom, couleur: x.couleur.toLowerCase(), teinte: p!.teinte, deltaE: p!.deltaE, palier: palierDeltaE(p!.deltaE), faces: emploi[x.id]?.faces ?? 0, objets: emploi[x.id]?.objets ?? 0, exacte };
    })
    .sort((a, b) => a.deltaE - b.deltaE || a.nom.localeCompare(b.nom, "fr") || a.materiau.localeCompare(b.materiau));
}

/**
 * Remplace la couleur de chaque matière par la teinte exacte de sa ligne et note la référence, en un seul pas.
 * Les lignes déjà exactes sont ignorées ; `null` s'il n'y a rien à changer.
 */
export function remplacerParTeintes(m: Modele, lignes: readonly Pick<LigneTeintesDuModele, "materiau" | "teinte" | "exacte">[]): Modele | null {
  const a = lignes.filter((l) => !l.exacte && m.annotations?.materiaux[l.materiau]);
  if (!a.length) return null;
  return modifierAnnotations(m, (ann) => {
    for (const l of a) {
      const x = ann.materiaux[l.materiau]!;
      ann.materiaux[l.materiau] = { ...x, couleur: l.teinte.couleur, nuancier: referenceDe(l.teinte) };
    }
  }).modele;
}

/** ΔE arrondi au dixième, virgule décimale (affichage et CSV). */
export const texteDeltaE = (d: number): string => (Math.round(d * 10) / 10).toFixed(1).replace(".", ",");

const champCsv = (v: string) => (/[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/**
 * Texte CSV du tableau « Teintes du modèle » (séparateur « ; », virgule décimale). Il porte matière, couleur, nuancier,
 * code, nom, ΔE 2000, emploi (faces, objets) et source ; il ne porte ni les faces ni les objets eux-mêmes.
 */
export function csvTeintesDuModele(lignes: readonly LigneTeintesDuModele[]): string {
  const entete = ["matiere", "couleur", "nuancier", "code", "nom", "delta_e_2000", "faces", "objets", "source"];
  const corps = lignes.map((l) => [l.nom, l.couleur, l.teinte.nuancier, l.teinte.code, l.teinte.nom, texteDeltaE(l.deltaE), String(l.faces), String(l.objets), l.teinte.source].map(champCsv).join(";"));
  return `${[entete.join(";"), ...corps].join("\n")}\n`;
}
