/**
 * Textes de la carte (lot C, D-GD-24 ; D-GD-32) : un libellé par entité (son nom) et, quand un indicateur est actif et
 * affiché sur la couche, sa valeur **abrégée** (« 1,2 M », « 35 k », « 12,5 % ») dans un texte distinct. Une valeur
 * absente n'a pas de texte — jamais « 0 » —, le nom reste ; la valeur complète est dans la fiche et la table. Les polices de la carte sont hébergées par
 * Fadi et ne couvrent que l'écriture latine (`CARACTERES_ETIQUETTE`) : un caractère hors de ces plages ne peut pas être
 * tracé, il est retiré du libellé de la carte (le nom complet reste dans la fiche).
 */
import { formatNombre, type LangueNombres } from "./mesures.js";
import type { ValeurIndicateur } from "./valeurs.js";

/** Plages Unicode des glyphes livrés (`apps/web/public/geodata/glyphes/`), par blocs de 256 comme les attend MapLibre. */
export const PLAGES_GLYPHES: readonly (readonly [number, number])[] = [[0, 255], [256, 511], [512, 767], [768, 1023], [7680, 7935], [8192, 8447]];

/** Police unique des libellés (dossier des glyphes). */
export const POLICE_ETIQUETTES = "NotoSans-Regular";

const traceable = (cp: number) => PLAGES_GLYPHES.some(([a, b]) => cp >= a && cp <= b);

/** Le texte peut-il être tracé entièrement avec les glyphes livrés ? */
export const CARACTERES_ETIQUETTE = (texte: string): boolean => [...texte].every((c) => traceable(c.codePointAt(0)!));

/** Garde les seuls caractères traçables ; espaces resserrés. Vide si rien ne reste (le code de l'entité sert alors). */
export function texteTracable(texte: string): string {
  return [...texte].filter((c) => traceable(c.codePointAt(0)!)).join("").replace(/\s+/g, " ").trim();
}

/** Zéros de fin d'une partie décimale (jamais ceux d'un groupe de milliers : à n'appeler que sur un nombre à décimales). */
const sans0 = (s: string) => s.replace(/[.,]0+$/, "");

/**
 * Valeur abrégée pour un libellé de carte : pourcentage à une décimale ; au-delà de 10 000, milliers (k), millions (M)
 * ou milliards (Md, « bn » en anglais) ; sinon le nombre (une décimale au plus). Nombre écrit dans la langue donnée.
 */
export function abregerValeur(x: number, unite: string | null, langue: LangueNombres = "fr"): string {
  if (!Number.isFinite(x)) return "";
  const ecrire = (v: number, d: number) => (d ? sans0(formatNombre(v, d, langue)) : formatNombre(v, d, langue));
  if (unite === "%") return `${ecrire(x, 1)}\u202f%`;
  const a = Math.abs(x);
  if (a >= 1e9) return `${ecrire(x / 1e9, a >= 1e11 ? 0 : 1)}\u202f${langue === "en" ? "bn" : "Md"}`;
  if (a >= 1e6) return `${ecrire(x / 1e6, a >= 1e8 ? 0 : 1)}\u202fM`;
  if (a >= 1e4) return `${ecrire(x / 1e3, a >= 1e5 ? 0 : 1)}\u202fk`;
  return ecrire(x, Number.isInteger(x) ? 0 : 1);
}

/** Valeur abrégée de chaque entité (code → texte) ; les valeurs absentes n'ont pas d'entrée (aucune valeur affichée). */
export function valeursEtiquettes(valeurs: ReadonlyMap<string, ValeurIndicateur>, unite: string | null, langue: LangueNombres = "fr"): Map<string, string> {
  const m = new Map<string, string>();
  for (const [code, v] of valeurs) if (v.valeur !== null) m.set(code, abregerValeur(v.valeur, unite, langue));
  return m;
}
