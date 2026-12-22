/**
 * Touches de la carte « Objet Escalier BIM » (F07.4, maquette visée le 22.12.2026). La porte Bâtiment n'a plus assez de
 * lettres pour une commande chacune : Ctrl+Maj+Espace, Maj+B, Maj+6 active la carte, puis une seule touche suffit. Ces
 * touches ne valent que si la carte a le focus, jamais dans un champ de saisie.
 */
import type { IdBimEscalier } from "./escaliers-v2-bim-actions";

/** Les sept commandes, dans l'ordre de la carte : le chiffre ne dépend pas de la forme de l'escalier choisi. */
export const TOUCHE_COMMANDE_BIM: Readonly<Record<IdBimEscalier, string>> = {
  "modele-3d": "1", "plans-coupes": "2", quantitatifs: "3", tremies: "4", "ifc-json": "5", controles: "6", "modifier-forme": "7",
};
/** Actions proposées dans un résultat. */
export const TOUCHE_RESULTAT_BIM = { percer: "P", json: "J", ifc: "I", couper: "C", "controler-obstacle": "O" } as const;

export interface ToucheLue {
  readonly key: string; readonly code: string; readonly ctrlKey: boolean; readonly altKey: boolean; readonly metaKey: boolean; readonly shiftKey: boolean; readonly repeat: boolean;
}
/** Touche de la carte lue dans l'événement : chiffre sur la touche physique (AZERTY), lettre sur le caractère ; sinon `null`. */
export function toucheCarteBim(e: ToucheLue): string | null {
  if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.repeat) return null;
  const chiffre = /^(?:Digit|Numpad)([1-7])$/.exec(e.code)?.[1];
  if (chiffre) return chiffre;
  const lettre = e.key.toUpperCase();
  return (Object.values(TOUCHE_RESULTAT_BIM) as string[]).includes(lettre) ? lettre : null;
}
