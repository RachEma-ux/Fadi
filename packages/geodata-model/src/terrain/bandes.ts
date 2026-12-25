/**
 * Bandes d'altitude (GEO-055), logique pure : la personne donne les limites ; une altitude égale à une limite entre dans la
 * bande du dessus ; sans altitude, rien n'est peint. Les couleurs de départ sont un choix d'affichage, à changer librement.
 */
import { couleurContinue, PALETTE_ALTITUDE } from "./services.js";

export const LIMITES_BANDES_MAX = 9;
const COULEUR = /^#[0-9a-fA-F]{6}$/;
const MIN = -12_000, MAX = 10_000;

export interface BandesAltitude {
  /** De 1 à 9 altitudes en mètres, strictement croissantes. */
  readonly limites: readonly number[];
  /** Une couleur par bande : une de plus que les limites, de la plus basse à la plus haute. */
  readonly couleurs: readonly string[];
}

export const limitesValides = (l: readonly number[]): boolean =>
  l.length >= 1 && l.length <= LIMITES_BANDES_MAX && l.every((x, i) => Number.isFinite(x) && x >= MIN && x <= MAX && (i === 0 || x > l[i - 1]!));

export const bandesValides = (b: BandesAltitude): boolean =>
  limitesValides(b.limites) && b.couleurs.length === b.limites.length + 1 && b.couleurs.every((c) => COULEUR.test(c));

/** Couleurs de départ de `n` bandes, prises dans le dégradé d'altitude déjà affiché. */
export function couleursBandes(n: number): string[] {
  return Array.from({ length: n }, (_, i) => `#${couleurContinue(n < 2 ? 0 : i / (n - 1), 0, 1, PALETTE_ALTITUDE).slice(0, 3).map((c) => c.toString(16).padStart(2, "0")).join("")}`);
}

/** Limites écrites à la main : « 200 ; 400,5 ; 600 ». `null` si la liste n'est pas lisible ou pas croissante. */
export function lireLimites(saisie: string): number[] | null {
  const morceaux = saisie.split(";").map((m) => m.trim().replace(/\s/g, "").replace(",", "."));
  if (!morceaux.every((m) => /^-?\d{1,5}(\.\d{1,2})?$/.test(m))) return null;
  const l = morceaux.map(Number);
  return limitesValides(l) ? l : null;
}

/** `n` bandes de même hauteur entre deux altitudes lues, limites au centimètre ; `null` si l'écart est trop petit. */
export function limitesEgales(min: number, max: number, n: number): number[] | null {
  if (!Number.isInteger(n) || n < 2 || n > LIMITES_BANDES_MAX + 1 || !(max > min)) return null;
  const pas = (max - min) / n;
  const l = Array.from({ length: n - 1 }, (_, i) => { const v = min + pas * (i + 1); return pas >= 2 ? Math.round(v) : Math.round(v * 100) / 100; });
  return limitesValides(l) ? l : null;
}

/** Rang de la bande d'une altitude ; `null` sans altitude. */
export function bandeDe(v: number | null, limites: readonly number[]): number | null {
  if (v === null || !Number.isFinite(v)) return null;
  let i = 0;
  while (i < limites.length && v >= limites[i]!) i++;
  return i;
}

/** Couleur RVBA d'une altitude ; sans altitude, transparent. */
export function couleurBande(v: number | null, b: BandesAltitude): [number, number, number, number] {
  const i = bandeDe(v, b.limites);
  if (i === null) return [0, 0, 0, 0];
  const c = b.couleurs[i]!;
  return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16), 255];
}

/** Bandes dans l'adresse d'une tuile, sans `#` ; l'ordre et les valeurs font l'adresse, donc le cache. */
export const ecrireBandes = (b: BandesAltitude): string => `${b.limites.join(",")}~${b.couleurs.map((c) => c.slice(1).toLowerCase()).join(",")}`;

export function lireBandes(texte: unknown): BandesAltitude | null {
  if (typeof texte !== "string" || texte.length > 200) return null;
  const [l, c, ...reste] = texte.split("~");
  if (!l || !c || reste.length) return null;
  const limites = l.split(",").map((x) => (/^-?\d{1,5}(\.\d{1,2})?$/.test(x) ? Number(x) : NaN));
  const b = { limites, couleurs: c.split(",").map((x) => `#${x}`) };
  return bandesValides(b) ? b : null;
}
