/**
 * Gabarits des catalogues de messages : `{nom}` est remplacé par le paramètre ; `{nom|objet|objets}` s'écrit au singulier ou
 * au pluriel selon le nombre passé dans `nom` (« {n} {n|objet|objets} »). En français, 0 et 1 sont au singulier, comme
 * `accord` (@parcours/atelier-model) ; en anglais, 1 seul l'est. Pur.
 */
import type { Langue } from ".";

const GABARIT = /\{(\w+)(?:\|([^|{}]*)\|([^|{}]*))?\}/g;

/** Valeur d'un nombre écrit pour l'écran (« 1 234,5 ») ; `NaN` si ce n'en est pas un. */
const valeurEcrite = (v: string | undefined): number => (v ? Number(v.replace(/[\s\u00a0\u202f]/g, "").replace(",", ".")) : NaN);

/** Vrai si le nombre écrit veut le singulier dans cette langue ; un texte qui n'est pas un nombre prend le pluriel. */
export function estSingulier(v: string | undefined, langue: Langue): boolean {
  const n = Math.abs(valeurEcrite(v));
  return langue === "en" ? n === 1 : n < 2;
}

/** Texte du gabarit, paramètres remplacés et noms accordés ; un paramètre non fourni reste visible. */
export function remplirGabarit(texte: string, params: Record<string, string>, langue: Langue): string {
  // Seules les valeurs passées comptent : « {toString|…} » ou « {constructor} » ne lisent pas l'objet lui-même.
  const valeur = (k: string): string | undefined => (Object.hasOwn(params, k) ? String(params[k]) : undefined);
  return texte.replace(GABARIT, (m, k: string, singulier?: string, pluriel?: string) =>
    singulier === undefined ? (valeur(k) ?? m) : estSingulier(valeur(k), langue) ? singulier : pluriel!);
}
