/**
 * E90 (Studio 05) : forme de la zone d'étude montrée avec une publication, au choix de son auteur. Un contour est une
 * liste de polygones, chacun fait d'anneaux (le premier est l'extérieur), en mètres depuis le centre du contour : x vers
 * l'est, y vers le nord. Il ne porte ni longitude, ni latitude, ni repère.
 */
export type PointForme = readonly [number, number];
export type ContourForme = readonly (readonly (readonly PointForme[])[])[];

const nombre = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const point = (v: unknown): v is PointForme => Array.isArray(v) && v.length === 2 && nombre(v[0]) && nombre(v[1]);

/** Contour relu tel quel ; `null` s'il est mal formé, jamais complété. */
export function lireContourForme(v: unknown): ContourForme | null {
  const ok = Array.isArray(v) && v.length > 0
    && v.every((p) => Array.isArray(p) && p.length > 0 && p.every((a) => Array.isArray(a) && a.length >= 4 && a.every(point)));
  return ok ? v as ContourForme : null;
}

/** État de la forme d'une publication, pour son auteur. */
export type EtatForme = { readonly etat: "montree" } | { readonly etat: "retiree"; readonly retireeLe: string };

export interface DessinForme {
  readonly largeur: number;
  readonly hauteur: number;
  /** Tracé SVG dans la boîte `largeur` × `hauteur`, nord en haut ; remplissage pair-impair pour les trous. */
  readonly trace: string;
  /** Barre d'échelle ronde (1, 2 ou 5 × 10ⁿ mètres) et sa part de la largeur ; `null` sous un mètre. */
  readonly echelle: { readonly metres: number; readonly part: number } | null;
}

const LARGEUR = 320, HAUTEUR = 210, MARGE = 10, BARRE_MAX = 110;

/** Dessin du contour : même facteur dans les deux directions, centré. `null` si le contour n'a aucune étendue. */
export function dessinForme(contour: ContourForme): DessinForme | null {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of contour) for (const a of p) for (const [x, y] of a) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  if (!(x1 > x0 && y1 > y0)) return null;
  const k = Math.min((LARGEUR - 2 * MARGE) / (x1 - x0), (HAUTEUR - 2 * MARGE) / (y1 - y0));
  const f = (n: number) => String(Math.round(n * 100) / 100);
  const trace = contour.flatMap((p) => p.map((a) => "M" + a.slice(0, -1).map(([x, y]) =>
    f(LARGEUR / 2 + (x - (x0 + x1) / 2) * k) + " " + f(HAUTEUR / 2 - (y - (y0 + y1) / 2) * k)).join("L") + "Z")).join("");
  const dispo = BARRE_MAX / k, dix = 10 ** Math.floor(Math.log10(dispo));
  const metres = ([5, 2, 1].find((n) => n * dix <= dispo) ?? 1) * dix;
  return { largeur: LARGEUR, hauteur: HAUTEUR, trace, echelle: metres >= 1 ? { metres, part: metres * k / LARGEUR } : null };
}

/** Longueur d'une barre d'échelle, avec son unité (un nombre rond, identique en français et en anglais). */
export const longueurEchelle = (metres: number) => metres >= 1000 ? `${metres / 1000}\u00a0km` : `${metres}\u00a0m`;
