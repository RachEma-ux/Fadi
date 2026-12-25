/**
 * Champs environnementaux et récits (SU-6c, #687) : logique pure du volet « Champs et récits ». Aucun React, aucun DOM.
 *
 * Le niveau scientifique décide de tout ce qui se montre (`capacitesRendu`) : E0 est un schéma (emprise seule, ni
 * valeur, ni légende chiffrée, ni animation). L'animation suit la règle du modèle (`animationSerie`) : E2 / E3, et une
 * estimation datée (E57) sans image intermédiaire et à échelle commune. Une valeur absente reste « non évaluée », jamais zéro. La carte n'affiche une grille que si son repère est géographique (EPSG:4326 / CRS84) : aucune
 * conversion implicite d'un repère projeté vers WGS 84 (repères tagués, jamais mélangés).
 */
import {
  arrondiLecture, capacitesRendu, echantillonnerChamp, estPaletteOrigine, octetsRecit, PALETTES_RASTER, RECIT_OCTETS_MAX, type EtapeRecit, type LangueNombres, type LegendeChamp, type MotifRecit, type NiveauScientifique,
  type PaletteRaster, type PaletteV1, type PeriodePas, type RecitAnalytique, type ReferenceRecit, type ResultatAnalytique,
} from "@parcours/geodata-model";
import type { ChampRecu, ContenuRecit, EchantillonRecu, GrilleServie, PasServi, ResumeChampRecu } from "./client";
import { heureSuisse } from "./contexte-osm-ops";

/** Libellés des niveaux (français source, traduits par le dictionnaire). */
export const LIBELLES_NIVEAU: Readonly<Record<NiveauScientifique, string>> = {
  E0: "E0 · illustratif", E1: "E1 · indicatif", E2: "E2 · modélisé", E3: "E3 · observé",
};
/** Ce que chaque niveau permet, en une phrase. */
export const PORTEE_NIVEAU: Readonly<Record<NiveauScientifique, string>> = {
  E0: "Schéma seulement : aucune valeur, aucune légende chiffrée, aucune animation.",
  E1: "Valeurs et légende ; animation d'une estimation datée seulement, sans image intermédiaire.",
  E2: "Valeurs, légende et animation (modèle).",
  E3: "Valeurs, légende et animation (observation ou source officielle).",
};
/** Nature du résultat, avec son niveau : la mention qui reste visible pendant une animation. */
const MENTIONS: Readonly<Record<ResultatAnalytique["nature"], { niveau: NiveauScientifique; texte: string }>> = {
  estimated: { niveau: "E1", texte: "estimation (E1)" }, derived: { niveau: "E1", texte: "résultat dérivé (E1)" },
  modelled: { niveau: "E2", texte: "résultat de modèle (E2)" }, observed: { niveau: "E3", texte: "observation (E3)" },
  official: { niveau: "E3", texte: "source officielle (E3)" }, scenario: { niveau: "E0", texte: "scénario illustratif (E0)" },
};
/** Mention d'un champ ; si la preuve ramène le niveau plus bas que la nature, c'est le niveau qui parle. */
export const mentionChamp = (c: { niveau: NiveauScientifique; nature: ResultatAnalytique["nature"] }): string =>
  MENTIONS[c.nature]?.niveau === c.niveau ? MENTIONS[c.nature].texte : LIBELLES_NIVEAU[c.niveau];

const MOIS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"] as const;
/**
 * Période d'un pas telle qu'elle se lit : un mois entier (nom du mois, à traduire, et année), une ou plusieurs années
 * entières, sinon les deux jours. Sans période, l'instant, en heure suisse.
 */
export function libellePeriode(p: { instant: string; periode?: PeriodePas }): { mois: string | null; texte: string } {
  if (!p.periode) return { mois: null, texte: libelleInstant(p.instant) };
  const [a1, m1, j1] = p.periode.debut.split("-").map(Number) as [number, number, number];
  const [a2, m2, j2] = p.periode.fin.split("-").map(Number) as [number, number, number];
  const finDeMois = j2 === new Date(Date.UTC(a2, m2, 0)).getUTCDate();
  if (j1 === 1 && finDeMois && m1 === 1 && m2 === 12) return { mois: null, texte: a1 === a2 ? String(a1) : `${a1}–${a2}` };
  if (j1 === 1 && finDeMois && a1 === a2 && m1 === m2) return { mois: MOIS[m1 - 1]!, texte: String(a1) };
  const jour = (d: string) => d.split("-").reverse().join(".");
  return { mois: null, texte: `${jour(p.periode.debut)} – ${jour(p.periode.fin)}` };
}

/** Motifs d'un récit, tels que lus par le maître d'ouvrage. */
export const LIBELLES_MOTIF_RECIT: Readonly<Record<MotifRecit, string>> = {
  identite: "Identité du récit incomplète",
  etapes: "Aucune étape",
  etape: "Étape incomplète ou en double",
  reference: "Référence incomplète ou couche invalide",
  "reference-inconnue": "Référence inconnue ou non qualifiée",
  "revision-perimee": "Révision citée remplacée depuis",
  instant: "Instant invalide ou hors de la période du champ",
  vue: "Vue de présentation invalide",
};

/** Repères que la carte (WGS 84) peut recevoir sans conversion. */
const REPERES_GEOGRAPHIQUES = new Set(["EPSG:4326", "OGC:CRS84"]);
export const projetableSurCarte = (crs: string): boolean => REPERES_GEOGRAPHIQUES.has(crs.trim().toUpperCase());

/** Grille scalaire d'un pas ; pour un champ vectoriel, la vitesse (null dès qu'une composante manque). */
export function grilleDuPas(p: PasServi): GrilleServie {
  if ("grille" in p) return p.grille;
  const { u, v } = p;
  if (u.values === null || v.values === null) return { ...u, values: null };
  const vv = v.values;
  return { ...u, mask: undefined, values: u.values.map((a, i) => {
    const b = vv[i];
    const ok = a !== null && b !== null && b !== undefined && Number.isFinite(a) && Number.isFinite(b) && (!u.mask || u.mask[i] === true) && (!v.mask || v.mask[i] === true);
    return ok ? Math.hypot(a, b) : null;
  }) };
}

/** Coins de l'emprise des nœuds (aucune extrapolation au-delà du dernier nœud), ordre MapLibre : NO, NE, SE, SO. */
export function coinsGrille(g: Pick<GrilleServie, "x0" | "y0" | "dx" | "dy" | "width" | "height">): [[number, number], [number, number], [number, number], [number, number]] | null {
  if (![g.x0, g.y0, g.dx, g.dy].every(Number.isFinite) || g.dx <= 0 || g.dy <= 0 || !Number.isSafeInteger(g.width) || !Number.isSafeInteger(g.height) || g.width < 2 || g.height < 2) return null;
  const x1 = g.x0 + (g.width - 1) * g.dx, y1 = g.y0 + (g.height - 1) * g.dy;
  return [[g.x0, y1], [x1, y1], [x1, g.y0], [g.x0, g.y0]];
}

/** Arrêts d'une rampe séquentielle, du clair au foncé. */
type CouleurRvb = readonly [number, number, number];
export type Rampe = readonly CouleurRvb[];
/** Rampe native (clair → foncé) : une couleur d'interface, pas une donnée. */
export const RAMPE_NATIVE: Rampe = [[247, 244, 214], [94, 168, 160], [32, 64, 120]];
const normaliser = (t: number): number => Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));

function interpolerSimple(rampe: Rampe, t: number): CouleurRvb {
  const u = normaliser(t) * (rampe.length - 1);
  const i = Math.min(Math.floor(u), rampe.length - 2), f = u - i, a = rampe[i]!, b = rampe[i + 1]!;
  return [0, 1, 2].map((k) => Math.round(a[k]! + (b[k]! - a[k]!) * f)) as unknown as CouleurRvb;
}

const srgbLineaire = (octet: number): number => {
  const s = octet / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const octetSrgb = (s: number): number => Math.round(255 * (s <= 0.0031308 ? 12.92 * s : 1.055 * s ** (1 / 2.4) - 0.055));

/** Clarté relative (WCAG) d'une couleur sRGB. */
const clarte = ([r, v, b]: CouleurRvb): number => 0.2126 * srgbLineaire(r) + 0.7152 * srgbLineaire(v) + 0.0722 * srgbLineaire(b);

/** Palette de la version (fiche de la source) ; sans palette déclarée, celle des couches raster par défaut. */
export const paletteChamp = (c: Pick<ChampRecu, "origines">): PaletteRaster => {
  const p = c.origines[0]?.palette;
  return p && p in PALETTES_RASTER ? (p as PaletteRaster) : "viridis";
};
const octets = (hexa: string): CouleurRvb => [1, 3, 5].map((i) => Number.parseInt(hexa.slice(i, i + 2), 16)) as unknown as CouleurRvb;
const RAMPES_SOURCES = Object.fromEntries(Object.entries(PALETTES_RASTER).map(([k, v]) => [k, v.map(octets)])) as unknown as Readonly<Record<PaletteRaster, Rampe>>;
/** Couleurs de la fiche de la source : les mêmes que dans Studio 05 et que les couches raster (`couleurPixel`, `degradeCss`). */
export const rampeSource = (c: Pick<ChampRecu, "origines">): Rampe => RAMPES_SOURCES[paletteChamp(c)];
const memeRampe = (a: Rampe, b: Rampe) => a.length === b.length && a.every((c, i) => c.every((v, k) => v === b[i]![k]));
/** Rampe de l'interface ou d'une source : mélange simple entre arrêts, comme `couleurPixel`. Le Worker reçoit une copie : l'identité ne suffit pas. */
const melangeSimple = (rampe: Rampe) => memeRampe(rampe, RAMPE_NATIVE) || Object.values(RAMPES_SOURCES).some((s) => memeRampe(rampe, s));

/** Échantillons 8 bits partagés par la carte et la légende, aux arrêts exacts de la palette. Null pour un mélange simple. */
function echantillonsRampe(rampe: Rampe): Rampe | null {
  if (melangeSimple(rampe)) return null;
  const couleurs: CouleurRvb[] = [];
  const pasParSegment = Math.floor(255 / (rampe.length - 1));
  for (let i = 0; i < rampe.length - 1; i++) {
    const debut = rampe[i]!, fin = rampe[i + 1]!;
    const a = debut.map(srgbLineaire), b = fin.map(srgbLineaire);
    const clarteFin = clarte(fin);
    let precedente = debut, clartePrecedente = clarte(debut);
    couleurs.push(debut);
    for (let j = 1; j < pasParSegment; j++) {
      const t = j / pasParSegment;
      const candidate = a.map((v, k) => octetSrgb(v * (1 - t) + b[k]! * t)) as unknown as CouleurRvb;
      const luminance = clarte(candidate);
      // Le mélange en lumière linéaire descend. Un arrondi RVB peut remonter ou dépasser la clarté de l'arrêt suivant.
      if (luminance <= clartePrecedente && luminance >= clarteFin) {
        precedente = candidate;
        clartePrecedente = luminance;
      }
      couleurs.push(precedente);
    }
  }
  couleurs.push(rampe[rampe.length - 1]!);
  return couleurs;
}

function lectureRampe(rampe: Rampe): (t: number) => CouleurRvb {
  const couleurs = echantillonsRampe(rampe);
  return couleurs ? (t) => couleurs[Math.round(normaliser(t) * (couleurs.length - 1))]! : (t) => interpolerSimple(rampe, t);
}

export function couleurRampe(t: number, rampe: Rampe = RAMPE_NATIVE): CouleurRvb {
  return lectureRampe(rampe)(t);
}

export type RampeChamp = { readonly rampe: Rampe; readonly origine: "native" | "colorgram" | "trop-proche" };
/**
 * GWS-520 : rampe d'un champ, tirée de la palette Colorgram **appliquée** à la carte. Ses couleurs sont rangées du clair au
 * foncé, pour qu'une valeur plus forte soit toujours plus foncée. Palette d'origine : couleurs natives du champ (`native`, celles
 * de sa source). Couleurs trop proches (contraste de moins de 3:1 entre la plus claire et la plus foncée) : natives aussi, et le
 * volet le dit.
 */
export function rampeDuChamp(applique: PaletteV1 | null, native: Rampe = RAMPE_NATIVE): RampeChamp {
  if (!applique || estPaletteOrigine(applique)) return { rampe: native, origine: "native" };
  const uniques = [...new Set(applique.colors.map((c) => c.hex.toUpperCase()))];
  const rampe = uniques.map((h) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16)) as unknown as readonly [number, number, number])
    .sort((a, b) => clarte(b) - clarte(a));
  if ((clarte(rampe[0]!) + 0.05) / (clarte(rampe[rampe.length - 1]!) + 0.05) < 3) return { rampe: native, origine: "trop-proche" };
  return { rampe, origine: "colorgram" };
}
/** Fond de la légende : la même couleur 8 bits que la carte à chaque position normalisée. */
export function fondRampe(rampe: Rampe): string {
  const rgb = (c: CouleurRvb): string => `rgb(${c.join(" ")})`;
  const couleurs = echantillonsRampe(rampe);
  if (!couleurs) return `linear-gradient(90deg,${rampe.map(rgb).join(",")})`;
  const dernier = couleurs.length - 1;
  const arrets = couleurs.map((c, i) => {
    const debut = Math.max(0, i - 0.5) * 100 / dernier;
    const fin = Math.min(dernier, i + 0.5) * 100 / dernier;
    return `${rgb(c)} ${debut}% ${fin}%`;
  });
  return `linear-gradient(90deg,${arrets.join(",")})`;
}

const mercator = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const latitude = (m: number) => (Math.atan(Math.exp(m)) * 360) / Math.PI - 90;

/**
 * Image RGBA de la grille, ligne 0 au nord, posée entre le premier et le dernier nœud. Chaque pixel prend la valeur du
 * nœud le plus proche (aucune couleur intermédiaire) : deux pixels par intervalle, soit une demi-maille au bord. Les lignes
 * sont régulières en Web Mercator, comme la carte qui étire l'image : sans cela, le milieu d'un pays glisse de plusieurs
 * dizaines de kilomètres. Cellule sans valeur, masquée ou non finie : transparente, jamais colorée comme un zéro. Null si
 * la grille ne porte aucune valeur (niveau E0).
 */
export function imageGrille(g: GrilleServie, bornes: { min: number; max: number }, rampe: Rampe = RAMPE_NATIVE): { largeur: number; hauteur: number; rgba: Uint8ClampedArray } | null {
  if (g.values === null || g.values.length !== g.width * g.height) return null;
  const valeurs = g.values;
  return colorierGrille(g, (k) => { const z = valeurs[k]; return z === null || z === undefined || (g.mask && g.mask[k] !== true) ? Number.NaN : z; }, bornes, rampe);
}
/** Boucle commune aux deux lectures d'une grille ; `valeur` rend `NaN` pour une cellule sans valeur ou masquée. */
function colorierGrille(g: Pick<GrilleServie, "width" | "height" | "y0" | "dy">, valeur: (k: number) => number, bornes: { min: number; max: number }, rampe: Rampe) {
  if (!Number.isFinite(g.y0) || !Number.isFinite(g.dy) || g.dy <= 0 || g.width < 2 || g.height < 2) return null;
  const largeur = 2 * (g.width - 1), hauteur = 2 * (g.height - 1), etendue = bornes.max - bornes.min;
  const rgba = new Uint8ClampedArray(largeur * hauteur * 4);
  const couleur = lectureRampe(rampe);
  const nord = mercator(g.y0 + (g.height - 1) * g.dy), sud = mercator(g.y0);
  for (let ligne = 0; ligne < hauteur; ligne++) {
    const lat = latitude(nord + ((ligne + 0.5) / hauteur) * (sud - nord));
    const j = Math.min(g.height - 1, Math.max(0, Math.round((lat - g.y0) / g.dy)));
    for (let c = 0; c < largeur; c++) {
      const z = valeur(j * g.width + Math.floor((c + 1.5) / 2));
      if (!Number.isFinite(z)) continue;
      const [r, v, b] = couleur(etendue > 0 ? (z - bornes.min) / etendue : 0.5);
      const o = (ligne * largeur + c) * 4;
      rgba[o] = r; rgba[o + 1] = v; rgba[o + 2] = b; rgba[o + 3] = 255;
    }
  }
  return { largeur, hauteur, rgba };
}

/**
 * Compute Engine, lot B8.1-c : grille d'un pas en tableaux typés, préparée une fois par couche, pour être copiée vite et
 * transférée au travailleur de l'image. Valeur absente, non finie ou masquée : `NaN` (jamais zéro) ; masque `1` = cellule
 * retenue. Même lecture que `grilleDuPas` (champ vectoriel : vitesse, absente dès qu'une composante manque).
 */
export interface GrilleTypee {
  readonly width: number;
  readonly height: number;
  /** Latitude de la première ligne et pas : les lignes de l'image sont régulières en Web Mercator. */
  readonly y0: number;
  readonly dy: number;
  readonly values: Float64Array | null;
  readonly mask: Uint8Array | null;
}
export function grilleTypeeDuPas(p: PasServi): GrilleTypee {
  const g = grilleDuPas(p);
  if (g.values === null) return { width: g.width, height: g.height, y0: g.y0, dy: g.dy, values: null, mask: null };
  const values = new Float64Array(g.values.length);
  for (let k = 0; k < values.length; k++) { const z = g.values[k]; values[k] = z === null || z === undefined ? Number.NaN : z; }
  const mask = g.mask ? Uint8Array.from(g.mask, (m) => (m === true ? 1 : 0)) : null;
  return { width: g.width, height: g.height, y0: g.y0, dy: g.dy, values, mask };
}
/** Image RGBA d'une grille typée : mêmes octets qu'`imageGrille` sur la grille servie (essais de caractérisation). */
export function imageGrilleTypee(g: GrilleTypee, bornes: { min: number; max: number }, rampe: Rampe = RAMPE_NATIVE): { largeur: number; hauteur: number; rgba: Uint8ClampedArray } | null {
  if (g.values === null || g.values.length !== g.width * g.height) return null;
  const { values, mask } = g;
  return colorierGrille(g, (k) => (mask && mask[k] !== 1 ? Number.NaN : values[k]!), bornes, rampe);
}
/** Copie d'une grille typée dont les tampons peuvent être transférés (la grille de la couche reste intacte). */
export function copieTransferable(g: GrilleTypee): { grille: GrilleTypee; tampons: ArrayBuffer[] } {
  const values = g.values ? g.values.slice() : null, mask = g.mask ? g.mask.slice() : null;
  return { grille: { width: g.width, height: g.height, y0: g.y0, dy: g.dy, values, mask }, tampons: [values?.buffer, mask?.buffer].filter((b): b is ArrayBuffer => b instanceof ArrayBuffer) };
}

/** Ce que la carte montre d'une couche à un pas : rien hors repère géographique, l'emprise seule en E0. */
export type AffichageChamp = { coins: NonNullable<ReturnType<typeof coinsGrille>>; image: ReturnType<typeof imageGrille> };
export function affichageChamp(c: { niveau: NiveauScientifique; crs: string; legende: Pick<LegendeChamp, "min" | "max"> | null; pas: readonly PasServi[] }, indexPas: number, rampe: Rampe = RAMPE_NATIVE): AffichageChamp | null {
  const plan = planAffichageChamp(c, indexPas);
  if (!plan) return null;
  return { coins: plan.coins, image: plan.bornes ? imageGrille(grilleDuPas(plan.pas), plan.bornes, rampe) : null };
}

/**
 * Compute Engine, lot B8.1 : ce que la carte montre d'une couche à un pas, sans colorier la grille. Les bornes sont celles de la
 * légende servie (une seule échelle pour tous les pas, la même que Studio 05) ; rendues seulement si le niveau permet des
 * valeurs, l'image se calcule alors hors du fil principal.
 */
export function planAffichageChamp(
  c: { niveau: NiveauScientifique; crs: string; legende: Pick<LegendeChamp, "min" | "max"> | null; pas: readonly PasServi[] }, indexPas: number,
): { coins: AffichageChamp["coins"]; pas: PasServi; bornes: { min: number; max: number } | null } | null {
  const p = c.pas[indexPas];
  if (!p || !projetableSurCarte(c.crs)) return null;
  const coins = coinsGrille("grille" in p ? p.grille : p.u);
  if (!coins) return null;
  return { coins, pas: p, bornes: c.legende && capacitesRendu(c.niveau).valeurs ? { min: c.legende.min, max: c.legende.max } : null };
}

/** Valeur du pas montré au point touché, lue dans la grille reçue ; null : non évaluée (hors couverture ou lacune). */
export function valeurAuPointTouche(p: PasServi, x: number, y: number): number | null {
  const g = grilleDuPas(p);
  return g.values === null ? null : echantillonnerChamp({ ...g, values: g.values }, x, y);
}

/** Bornes écrites sous le dégradé : « ≤ » ou « ≥ » quand des valeurs les dépassent (même couleur que la borne). */
export const bornesLegende = (l: LegendeChamp): { min: string; max: string } =>
  ({ min: `${l.sousMin ? "≤ " : ""}${nombreLu(l.min)}`, max: `${l.surMax ? "≥ " : ""}${nombreLu(l.max)}` });

/** Nombre affiché en français (virgule décimale, quatre chiffres significatifs au plus sous 1000), ou anglais sous `translate="no"`. */
export const nombreAffiche = (x: number, langue: LangueNombres = "fr"): string => (Math.abs(x) >= 1000 || Number.isInteger(x) ? String(Math.round(x * 100) / 100) : x.toPrecision(4).replace(/\.?0+$/, "")).replace(".", langue === "en" ? "." : ",");
/** Valeur ou borne d'un champ, à l'arrondi commun avec Studio 05 (`arrondiLecture`). */
export const nombreLu = (x: number): string => nombreAffiche(arrondiLecture(x));
/** Ce que le champ mesure : la couche, sinon la version citée, sinon l'identifiant. */
export const grandeurChamp = (c: Pick<ChampRecu, "id" | "grandeur" | "origines">): string => c.grandeur ?? c.origines[0]?.grandeur ?? c.id;
const nombre = (x: number) => nombreAffiche(x);
/** Valeur lue en un point, ou la raison de son absence (jamais « 0 »). */
export function libelleEchantillon(e: Pick<EchantillonRecu, "valeur" | "unite" | "motif">): string {
  if (e.motif === "niveau-illustratif") return "Aucune valeur : niveau illustratif (E0)";
  if (e.valeur === null) return "Non évaluée (hors grille, hors période ou lacune)";
  if (typeof e.valeur === "number") return `${nombre(e.valeur)} ${e.unite}`;
  return `${nombre(e.valeur.vitesse)} ${e.unite} (est ${nombre(e.valeur.u)}, nord ${nombre(e.valeur.v)})`;
}

/**
 * Instant d'une couche en heure suisse, décalage compris : au retour à l'heure d'hiver, deux instants d'une même nuit ont
 * la même heure affichée. Illisible : rendu tel quel, jamais deviné.
 */
export function libelleInstant(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  const decalage = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Zurich", timeZoneName: "shortOffset" })
    .formatToParts(new Date(t)).find((x) => x.type === "timeZoneName")!.value.replace("GMT", "");
  return `${heureSuisse(iso)} (heure suisse, UTC${decalage})`;
}
/** « r1 » se lit « révision 1 » ; toute autre écriture est rendue telle quelle. */
export const libelleRevision = (revision: string): string => `révision ${revision.replace(/^r(?=\d+$)/i, "")}`;
/** Couche citée et sa révision. Une couche de champ n'a pas d'autre nom que son identifiant. */
export const libelleReference = (r: { id: string; revision: string }): string => `${r.id} · ${libelleRevision(r.revision)}`;

/** Lit une coordonnée saisie (virgule décimale admise) ; null si elle n'est pas un nombre fini. */
export function lireCoordonnee(texte: string): number | null {
  const t = texte.trim().replace(",", ".");
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) return null;
  const x = Number(t);
  return Number.isFinite(x) ? x : null;
}

/**
 * Pas de la couche qui porte exactement l'instant demandé, comparé par sa valeur temporelle (notations ISO équivalentes
 * acceptées) ; null si l'instant tombe entre deux pas ou hors période : jamais un autre pas à sa place.
 */
export function indexPasPourInstant(pas: readonly { instant: string }[], instant: string): number | null {
  const t = Date.parse(instant);
  if (!Number.isFinite(t)) return null;
  const i = pas.findIndex((p) => Date.parse(p.instant) === t);
  return i < 0 ? null : i;
}

/** Étape suivante / précédente bornée. */
export const etapeBornee = (i: number, nombre: number): number => (nombre <= 0 ? 0 : Math.min(nombre - 1, Math.max(0, i)));

// ——— « Mes récits » (GWS-521) : brouillon d'un récit du compte ———

/** Bornes de l'API (`lireRecit`), pour que la saisie s'arrête avant le refus. */
export const TITRE_MAX = 200;
export const TEXTE_ETAPE_MAX = 5000;
export const ETAPES_MAX = 100;

/** `undefined` explicite admis : un champ retiré (instant, vue) ne part pas dans l'envoi. */
export interface BrouillonEtape { id: string; titre: string; texte: string; references: readonly ReferenceRecit[]; instant?: string | undefined; vue?: EtapeRecit["vue"] | undefined }
export interface BrouillonRecit { titre: string; etapes: BrouillonEtape[] }

export const etapeVide = (id: string = crypto.randomUUID()): BrouillonEtape => ({ id, titre: "", texte: "", references: [] });
export const RECIT_VIDE = (): BrouillonRecit => ({ titre: "", etapes: [etapeVide()] });
export const brouillonDepuis = (r: RecitAnalytique): BrouillonRecit => ({ titre: r.titre, etapes: r.etapes.map((e) => ({ ...e })) });

/** Contenu envoyé : titres sans blancs autour, texte tel quel, aucun champ vide. */
export const contenuRecit = (b: BrouillonRecit): ContenuRecit => ({
  titre: b.titre.trim(),
  etapes: b.etapes.map((e) => ({
    id: e.id, titre: e.titre.trim(), texte: e.texte, references: e.references,
    ...(e.instant === undefined ? {} : { instant: e.instant }), ...(e.vue === undefined ? {} : { vue: e.vue }),
  })),
});

/** Première chose qui manque, ou null. Un texte vide ou une étape sans couche sont admis : le récit les signale. */
export function erreurBrouillon(b: BrouillonRecit): string | null {
  if (!b.titre.trim()) return "Donnez un titre au récit.";
  const i = b.etapes.findIndex((e) => !e.titre.trim());
  if (i >= 0) return `Donnez un titre à l'étape ${i + 1}.`;
  return octetsRecit(contenuRecit(b)) > RECIT_OCTETS_MAX
    ? `Récit trop long : ${RECIT_OCTETS_MAX / 1000} ko au plus en tout. Raccourcissez des textes ou faites-en deux récits.` : null;
}

export function deplacerEtape<T>(etapes: readonly T[], i: number, sens: -1 | 1): T[] {
  const j = i + sens;
  if (i < 0 || i >= etapes.length || j < 0 || j >= etapes.length) return [...etapes];
  const r = [...etapes];
  [r[i], r[j]] = [r[j]!, r[i]!];
  return r;
}

type Servie = Pick<ResumeChampRecu, "id" | "revision" | "instants">;
const servie = (r: ReferenceRecit, champs: readonly Servie[]) => (r.sorte === "champ" ? champs.find((c) => c.id === r.id && c.revision === r.revision) : undefined);
export const referencePerimee = (r: ReferenceRecit, champs: readonly Servie[]): boolean => !servie(r, champs);

/** Instants des couches citées par l'étape ; l'instant déjà enregistré reste proposé même s'il tombe entre deux pas. */
export function instantsPossibles(e: Pick<BrouillonEtape, "references" | "instant">, champs: readonly Servie[]): string[] {
  const t = new Set(e.references.flatMap((r) => servie(r, champs)?.instants ?? []));
  if (e.instant !== undefined) t.add(e.instant);
  return [...t].sort();
}
