/**
 * Noms du projet jamais traduits (D-163) : un nom saisi ou enregistré (objet, composant, balise, matière, niveau…)
 * s'affiche tel quel, l'interface étant en français ou en anglais. La traduction de l'interface agit à l'affichage
 * sur tout texte qui n'est pas marqué `translate="no"` : chaque nom du projet passe par ces éléments communs.
 * Une valeur fournie par Fadi à la place d'un nom absent (« Sans nom », « Par défaut », « Sans balise ») ne passe pas
 * par ici : elle reste un texte d'interface, traduit.
 */
import type { ComponentProps, ReactNode } from "react";

/** Nom du projet dans un texte. */
export function NomProjet({ children, ...p }: { children: ReactNode } & Omit<ComponentProps<"span">, "translate">) {
  return <span {...p} translate="no">{children}</span>;
}

/** Option d'une liste dont le libellé est un nom du projet. */
export function OptionNom(p: Omit<ComponentProps<"option">, "translate">) {
  return <option {...p} translate="no" />;
}
