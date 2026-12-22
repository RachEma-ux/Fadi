/**
 * Saisie décimale commune (G1-001) : un champ numérique garde le texte tapé tant qu'il dit le même nombre que la valeur
 * retenue. Sans cela, « 1, » relu 1 se réaffichait « 1 » et la frappe suivante donnait « 15 » au lieu de 1,5, enregistré
 * sans avertissement. Virgule et point sont lus par `lireNombreSaisi`, comme partout ailleurs.
 */
import { lireNombreSaisi } from "@parcours/sandbox-planche-model";
import { useState, type InputHTMLAttributes } from "react";

/** Nombre lu dans un texte saisi : vide → `null`, illisible → `NaN` (jamais un nombre deviné). */
export function lireSaisieDecimale(texte: string): number | null {
  if (texte.trim() === "") return null;
  return lireNombreSaisi(texte) ?? Number.NaN;
}

const memeNombre = (a: number | null, b: number | null) => (a === null || b === null ? a === b : Object.is(a, b) || (Number.isNaN(a) && Number.isNaN(b)) || a === b);

/** Texte à montrer : le brouillon tapé s'il dit la valeur retenue, sinon la valeur (vide si absente ou illisible). */
export function texteSaisieDecimale(brouillon: string | null, valeur: number | null): string {
  if (brouillon !== null && memeNombre(lireSaisieDecimale(brouillon), valeur === null || Number.isFinite(valeur) ? valeur : Number.NaN)) return brouillon;
  return valeur === null || !Number.isFinite(valeur) ? "" : String(valeur);
}

type Attributs = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "inputMode" | "type">;

/** Champ texte décimal : rend `null` pour un champ vide, `NaN` pour un texte illisible, sinon le nombre lu. */
export function ChampDecimal({ valeur, onValeur, ...attrs }: { readonly valeur: number | null; readonly onValeur: (v: number | null) => void } & Attributs) {
  const [brouillon, setBrouillon] = useState<string | null>(null);
  return (
    <input
      {...attrs}
      inputMode="decimal"
      value={texteSaisieDecimale(brouillon, valeur)}
      onChange={(e) => {
        setBrouillon(e.target.value);
        onValeur(lireSaisieDecimale(e.target.value));
      }}
      onBlur={(e) => {
        setBrouillon(null);
        attrs.onBlur?.(e);
      }}
    />
  );
}
