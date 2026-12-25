/**
 * Police géométrique intégrée pour le Texte 3D (lot 5, décision P-7) : glyphes sur une grille de cellules, 5 × 7 pour
 * une capitale, définis dans le code (aucun fichier de police, aucune licence tierce). Chaque glyphe devient un ou
 * plusieurs polygones (contour extérieur + trous) : l'union des cellules pleines, contour reconstitué sans sommet
 * aligné. Minuscules, accents, cédille et signes français sont dessinés : un accent se pose au-dessus de la lettre, une
 * cédille ou un jambage descend sous la ligne. Un caractère inconnu est ignoré (dit à l'appelant). Choix Fadi déclaré :
 * « police géométrique Fadi », régulière, sans graisse ni style.
 */
import { type Vec3, v3 } from "./vecteur.js";

const G: Readonly<Record<string, readonly string[]>> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "10001", "11001", "10101", "10011", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ",": ["00000", "00000", "00000", "00000", "00110", "00010", "00100"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00010", "00100", "00000", "00100"],
  "'": ["00100", "00100", "00000", "00000", "00000", "00000", "00000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  "=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
  "°": ["111", "101", "111", "000", "000", "000", "000"],
  "&": ["01000", "10100", "10100", "01000", "10101", "10010", "01101"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  a: ["00000", "00000", "11111", "00001", "11111", "10001", "11111"],
  b: ["10000", "10000", "11110", "10001", "10001", "10001", "11110"],
  c: ["00000", "00000", "01111", "10000", "10000", "10000", "01111"],
  d: ["00001", "00001", "01111", "10001", "10001", "10001", "01111"],
  e: ["00000", "00000", "11111", "10001", "11111", "10000", "11111"],
  f: ["00111", "01000", "11110", "01000", "01000", "01000", "01000"],
  g: ["00000", "00000", "01111", "10001", "10001", "10001", "01111", "00001", "01110"],
  h: ["10000", "10000", "11110", "10001", "10001", "10001", "10001"],
  i: ["00100", "00000", "01100", "00100", "00100", "00100", "01110"],
  j: ["00010", "00000", "00110", "00010", "00010", "00010", "00010", "00010", "01110"],
  k: ["10000", "10000", "10010", "10100", "11000", "10100", "10010"],
  l: ["01100", "00100", "00100", "00100", "00100", "00100", "01110"],
  m: ["00000", "00000", "11111", "10101", "10101", "10101", "10101"],
  n: ["00000", "00000", "11110", "10001", "10001", "10001", "10001"],
  o: ["00000", "00000", "01110", "10001", "10001", "10001", "01110"],
  p: ["00000", "00000", "11110", "10001", "10001", "10001", "11110", "10000", "10000"],
  q: ["00000", "00000", "01111", "10001", "10001", "10001", "01111", "00001", "00001"],
  r: ["00000", "00000", "10111", "11000", "10000", "10000", "10000"],
  s: ["00000", "00000", "11111", "10000", "11111", "00001", "11111"],
  t: ["01000", "01000", "11110", "01000", "01000", "01000", "00111"],
  u: ["00000", "00000", "10001", "10001", "10001", "10001", "01111"],
  v: ["00000", "00000", "10001", "10001", "10001", "01010", "00100"],
  w: ["00000", "00000", "10001", "10101", "10101", "10101", "11111"],
  x: ["00000", "00000", "10001", "01010", "00100", "01010", "10001"],
  y: ["00000", "00000", "10001", "10001", "10001", "10001", "01111", "00001", "01110"],
  z: ["00000", "00000", "11111", "00010", "00100", "01000", "11111"],
  Œ: ["0111111", "1001000", "1001000", "1001110", "1001000", "1001000", "0111111"],
  Æ: ["0111111", "1001000", "1001000", "1111110", "1001000", "1001000", "1001111"],
  œ: ["0000000", "0000000", "1111111", "1001001", "1001111", "1001000", "1111111"],
  æ: ["0000000", "0000000", "1111111", "0001001", "1111111", "1001000", "1111111"],
  "Ø": ["0111111", "0100010", "0100010", "0101010", "0100010", "0100010", "1111110"],
  "ø": ["0000000", "0000000", "0111111", "0100010", "0101010", "0100010", "1111110"],
  "µ": ["00000", "00000", "10001", "10001", "10001", "10011", "11101", "10000", "10000"],
  "«": ["0000000", "0000000", "0010001", "0110011", "1100110", "0110011", "0010001"],
  "»": ["0000000", "0000000", "1000100", "1100110", "0110011", "1100110", "1000100"],
  '"': ["01010", "01010", "00000", "00000", "00000", "00000", "00000"],
  ";": ["00000", "01100", "01100", "00000", "01100", "00100", "01100"],
  "…": ["00000", "00000", "00000", "00000", "00000", "00000", "10101"],
  "–": ["0000000", "0000000", "0000000", "1111111", "0000000", "0000000", "0000000"],
  "·": ["000", "000", "000", "010", "000", "000", "000"],
  "•": ["00000", "00000", "01110", "01110", "01110", "00000", "00000"],
  "€": ["00111", "01000", "11110", "01000", "11110", "01000", "00111"],
  "$": ["00100", "01111", "10100", "01110", "00101", "11110", "00100"],
  "£": ["00110", "01001", "01000", "11110", "01000", "01000", "11111"],
  "§": ["11111", "10000", "11111", "10001", "11111", "00001", "11111"],
  "@": ["01110", "10001", "10111", "10101", "10111", "10000", "01111"],
  "#": ["01010", "01010", "11111", "01010", "11111", "01010", "01010"],
  "*": ["00000", "10101", "01110", "11111", "01110", "10101", "00000"],
  "_": ["00000", "00000", "00000", "00000", "00000", "00000", "11111"],
  "×": ["00000", "10001", "01010", "00100", "01010", "10001", "00000"],
  "±": ["00100", "00100", "11111", "00100", "00100", "00000", "11111"],
  "²": ["111", "001", "111", "100", "111", "000", "000"],
  "³": ["111", "001", "111", "001", "111", "000", "000"],
  "<": ["00010", "00100", "01000", "10000", "01000", "00100", "00010"],
  ">": ["01000", "00100", "00010", "00001", "00010", "00100", "01000"],
  "[": ["01110", "01000", "01000", "01000", "01000", "01000", "01110"],
  "]": ["01110", "00010", "00010", "00010", "00010", "00010", "01110"],
  "\\": ["10000", "01000", "01000", "00100", "00010", "00010", "00001"],
  "|": ["00100", "00100", "00100", "00100", "00100", "00100", "00100"],
};


/** Même dessin sous un autre code : apostrophes et guillemets anglais, tirets, diamètre, mu. */
const MEMES: Readonly<Record<string, string>> = { "’": "'", "‘": "'", "′": "'", "“": '"', "”": '"', "″": '"', "‑": "-", "−": "-", "—": "–", "⌀": "Ø", "μ": "µ" };
/** Signes posés au-dessus de la lettre, par marque Unicode décomposée. */
const ACCENTS: Readonly<Record<string, readonly string[]>> = {
  "\u0300": ["01000", "00100"], // grave
  "\u0301": ["00010", "00100"], // aigu
  "\u0302": ["00100", "01010"], // circonflexe
  "\u0303": ["11100", "00111"], // tilde
  "\u0308": ["00000", "01010"], // tréma
  "\u030a": ["01110", "01010", "01110"], // rond
};
/** Cédille, sous la ligne de base et attachée à la lettre. */
const CEDILLE = "\u0327", CEDILLE_LIGNES = ["00100", "01100"];
/** Cellules d'un « i » sans son point : l'accent le remplace. */
const SANS_POINT = ["00000", "00000", "01100", "00100", "00100", "00100", "01110"];
const HAUT_MINUSCULE = 2;
const ESPACES = /[ \u00a0\u202f\u2009]/;

export const COLONNES = 5;
export const LIGNES = 7;
/** Un glyphe : ses lignes de cellules, de haut en bas ; `haut`, celles qui dépassent au-dessus d'une capitale. */
export interface Glyphe { readonly lignes: readonly string[]; readonly haut: number }
/** Espace entre deux glyphes, en cellules. */
export const INTERLETTRE = 1;
/** Hauteur d'une interligne, en cellules ; plus grande quand un jambage ou un accent tomberait sur la ligne voisine. */
export const INTERLIGNE = 9;

/**
 * Deux cellules pleines qui ne se touchent que par un coin (« pince ») donneraient des faces qui se touchent en un
 * seul point et une extrusion qui n'est pas un solide : la cellule orthogonale voisine est remplie (forme un peu
 * plus carrée, déclarée). Idempotent.
 */
export function sansPinces(glyphe: readonly string[]): string[] {
  const g = glyphe.map((l) => l.split(""));
  const plein = (r: number, c: number): boolean => r >= 0 && r < g.length && c >= 0 && g[r]![c] === "1";
  let change = true;
  let garde = 0;
  while (change && garde++ < 50) {
    change = false;
    for (let r = 0; r + 1 < g.length; r++) {
      for (let c = 0; c < g[r]!.length; c++) {
        if (!plein(r, c)) continue;
        for (const dc of [-1, 1]) {
          if (!plein(r + 1, c + dc)) continue;
          if (plein(r + 1, c) || plein(r, c + dc)) continue;
          g[r + 1]![c] = "1";
          change = true;
        }
      }
    }
  }
  return g.map((l) => l.join(""));
}

const CACHE = new Map<string, Glyphe>();

/** Glyphe d'un caractère, accents compris ; `null` : hors de la police. */
export function glypheDe(caractere: string): Glyphe | null {
  const connu = CACHE.get(caractere);
  if (connu) return connu;
  const [lettre = "", ...marques] = MEMES[caractere] ?? caractere.normalize("NFD");
  const base = G[lettre];
  if (!base || marques.some((m) => !ACCENTS[m] && m !== CEDILLE)) return null;
  const accents = marques.flatMap((m) => (ACCENTS[m] ? [ACCENTS[m]] : []));
  const corps = accents.length && lettre === "i" ? SANS_POINT : base;
  // Une minuscule basse porte son accent plus près : une ligne vide entre les deux, comme sur une capitale.
  const basse = corps.slice(0, HAUT_MINUSCULE).every((l) => !l.includes("1"));
  const vide = "0".repeat(corps[0]!.length);
  let lignes = [...(basse && accents.length ? corps.slice(HAUT_MINUSCULE) : corps)], haut = basse && accents.length ? -HAUT_MINUSCULE : 0;
  for (const a of accents) { lignes = [...a, vide, ...lignes]; haut += a.length + 1; }
  if (marques.includes(CEDILLE)) lignes = [...lignes, ...CEDILLE_LIGNES];
  // Les lignes commencent au moins en haut d'une capitale.
  while (haut < 0) { lignes = [vide, ...lignes]; haut++; }
  const g: Glyphe = { lignes: sansPinces(lignes), haut };
  CACHE.set(caractere, g);
  return g;
}

type P = { x: number; y: number };

/** Contours (coordonnées en cellules) d'un glyphe : chaque polygone = [extérieur (anti-horaire), ...trous]. */
export function contoursDuGlyphe({ lignes, haut }: Glyphe): P[][][] {
  const plein = (c: number, r: number): boolean => c >= 0 && lignes[r]?.charAt(c) === "1";
  // Arêtes orientées anti-horaire autour de chaque cellule pleine (y vers le haut : la ligne de base est à 0).
  const aretes = new Map<string, [P, P]>();
  const cle = (a: P, b: P): string => `${a.x},${a.y}>${b.x},${b.y}`;
  const ajouter = (a: P, b: P): void => {
    const inverse = cle(b, a);
    if (aretes.has(inverse)) aretes.delete(inverse);
    else aretes.set(cle(a, b), [a, b]);
  };
  for (let r = 0; r < lignes.length; r++) {
    for (let c = 0; c < lignes[r]!.length; c++) {
      if (!plein(c, r)) continue;
      const x0 = c, x1 = c + 1, y1 = LIGNES + haut - r, y0 = y1 - 1;
      ajouter({ x: x0, y: y0 }, { x: x1, y: y0 });
      ajouter({ x: x1, y: y0 }, { x: x1, y: y1 });
      ajouter({ x: x1, y: y1 }, { x: x0, y: y1 });
      ajouter({ x: x0, y: y1 }, { x: x0, y: y0 });
    }
  }
  // Chaînage : aux sommets de degré 2 (deux arêtes sortantes, cas des coins en diagonale), on tourne à gauche de
  // préférence pour garder des contours simples.
  const sortantes = new Map<string, [P, P][]>();
  for (const e of aretes.values()) {
    const k = `${e[0].x},${e[0].y}`;
    const l = sortantes.get(k);
    if (l) l.push(e);
    else sortantes.set(k, [e]);
  }
  const boucles: P[][] = [];
  while (aretes.size) {
    const premiere = aretes.values().next().value as [P, P];
    const boucle: P[] = [premiere[0]];
    let courante = premiere;
    let garde = 0;
    while (garde++ < 1000) {
      aretes.delete(cle(courante[0], courante[1]));
      const l = (sortantes.get(`${courante[1].x},${courante[1].y}`) ?? []).filter((e) => aretes.has(cle(e[0], e[1])));
      if (courante[1].x === premiere[0].x && courante[1].y === premiere[0].y) break;
      boucle.push(courante[1]);
      if (l.length === 0) break;
      // Tourner à gauche en priorité (produit vectoriel positif), sinon tout droit, sinon à droite.
      const d = { x: courante[1].x - courante[0].x, y: courante[1].y - courante[0].y };
      l.sort((e1, e2) => {
        const v1 = { x: e1[1].x - e1[0].x, y: e1[1].y - e1[0].y };
        const v2 = { x: e2[1].x - e2[0].x, y: e2[1].y - e2[0].y };
        return d.x * v2.y - d.y * v2.x - (d.x * v1.y - d.y * v1.x);
      });
      courante = l[0] as [P, P];
    }
    if (boucle.length >= 3) boucles.push(simplifier(boucle));
  }
  // Extérieurs (aire > 0) et trous (aire < 0), rattachés à l'extérieur qui les contient.
  const aire = (b: P[]): number => b.reduce((s, p, i) => s + (p.x * (b[(i + 1) % b.length] as P).y - (b[(i + 1) % b.length] as P).x * p.y), 0) / 2;
  const dedans = (p: P, b: P[]): boolean => {
    let c = false;
    for (let i = 0, j = b.length - 1; i < b.length; j = i++) {
      const a = b[i] as P, q = b[j] as P;
      if (a.y > p.y !== q.y > p.y && p.x < ((q.x - a.x) * (p.y - a.y)) / (q.y - a.y) + a.x) c = !c;
    }
    return c;
  };
  const exterieurs = boucles.filter((b) => aire(b) > 0).sort((a, b) => aire(a) - aire(b));
  const trous = boucles.filter((b) => aire(b) < 0);
  const r: P[][][] = exterieurs.map((e) => [e]);
  for (const t of trous) {
    const centre = { x: (t[0] as P).x + 0.5, y: (t[0] as P).y + 0.5 };
    // Le plus petit extérieur contenant un point intérieur du trou.
    const k = exterieurs.findIndex((e) => dedans(centre, e) || dedans(t[0] as P, e));
    if (k >= 0) (r[k] as P[][]).push(t);
  }
  return r;
}

function simplifier(b: P[]): P[] {
  const r: P[] = [];
  for (let i = 0; i < b.length; i++) {
    const prev = b[(i - 1 + b.length) % b.length] as P, cur = b[i] as P, next = b[(i + 1) % b.length] as P;
    if ((cur.x - prev.x) * (next.y - cur.y) - (cur.y - prev.y) * (next.x - cur.x) === 0) continue;
    r.push(cur);
  }
  return r;
}

export interface TexteGeometrique {
  /** Polygones (points monde) : [extérieur, ...trous], dans le plan z = 0, lettres de gauche à droite. */
  readonly polygones: readonly (readonly (readonly Vec3[])[])[];
  readonly largeur: number;
  readonly hauteur: number;
  readonly ignores: readonly string[];
}

/**
 * Géométrie d'un texte (plusieurs lignes séparées par \n), hauteur de capitale `hauteur` (m), au sol, origine à gauche sur
 * la ligne de base : accents au-dessus de cette hauteur, cédilles et jambages en dessous.
 */
export function geometrieDuTexte(texte: string, hauteur: number): TexteGeometrique {
  const s = hauteur / LIGNES;
  const polygones: Vec3[][][] = [];
  const ignores: string[] = [];
  let largeur = 0, base = 0, dessous = 0;
  for (const [li, ligne] of texte.normalize("NFC").split(/\r?\n/).entries()) {
    const signes = [...ligne].map((ch) => ({ ch, g: ESPACES.test(ch) ? null : glypheDe(ch) }));
    const haut = Math.max(0, ...signes.map(({ g }) => g?.haut ?? 0));
    if (li > 0) base -= Math.max(INTERLIGNE, dessous + haut + LIGNES + 1);
    dessous = Math.max(0, ...signes.map(({ g }) => (g ? g.lignes.length - g.haut - LIGNES : 0)));
    let x = 0;
    for (const { ch, g } of signes) {
      if (ESPACES.test(ch)) x += (COLONNES - 1) * s;
      else if (!g) ignores.push(ch);
      else {
        for (const poly of contoursDuGlyphe(g)) polygones.push(poly.map((b) => b.map((p) => v3(x + p.x * s, (base + p.y) * s, 0))));
        x += (g.lignes[0]!.length + INTERLETTRE) * s;
      }
    }
    largeur = Math.max(largeur, Math.max(0, x - INTERLETTRE * s));
  }
  return { polygones, largeur, hauteur: hauteur - base * s, ignores };
}
