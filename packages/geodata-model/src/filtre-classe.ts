/**
 * T12 · Filtre par classe d'une lecture à l'emprise : seuls les objets dont la propriété exposée `propriete` vaut l'une
 * des `valeurs`. Une seule définition pour le jeu de contexte, le comptage et la lecture d'import (même règle, mêmes
 * bornes), côté base (`proprietes->>propriete`, texte) comme côté cache OpenStreetMap.
 */

/** Bornes d'un filtre : nombre de valeurs et longueur d'une propriété ou d'une valeur. */
export const BORNES_FILTRE_CLASSE = Object.freeze({ valeursMax: 20, longueurMax: 64 });

export interface FiltreClasse { readonly propriete: string; readonly valeurs: readonly string[] }

/** Un objet est retenu si la valeur de la propriété, lue comme texte (comme `->>` en base), est l'une des valeurs. */
export function objetRetenuParFiltre(proprietes: Readonly<Record<string, unknown>>, filtre: FiltreClasse | null): boolean {
  if (!filtre) return true;
  if (!Object.prototype.hasOwnProperty.call(proprietes, filtre.propriete)) return false;
  const v = proprietes[filtre.propriete];
  if (typeof v !== "string" && typeof v !== "number" && typeof v !== "boolean") return false;
  return filtre.valeurs.includes(String(v));
}

/**
 * Filtre lu d'une requête (`propriete`, `valeurs` séparées par des virgules), ensemble ou pas du tout : `null` sans
 * filtre, `undefined` si la saisie est invalide ou hors bornes.
 */
export function lireFiltreClasse(propriete: string | undefined, valeurs: string | undefined): FiltreClasse | null | undefined {
  if (propriete === undefined && valeurs === undefined) return null;
  const { valeursMax, longueurMax } = BORNES_FILTRE_CLASSE;
  const liste = (valeurs ?? "").split(",").map((v) => v.trim()).filter(Boolean);
  const p = (propriete ?? "").trim();
  if (!p || p.length > longueurMax || liste.length < 1 || liste.length > valeursMax || liste.some((v) => v.length > longueurMax)) return undefined;
  return { propriete: p, valeurs: liste };
}
