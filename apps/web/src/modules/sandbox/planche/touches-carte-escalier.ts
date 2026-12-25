/**
 * Touches de la carte « Objet Escalier BIM » (F07.4, maquette visée le 22.12.2026). La porte Bâtiment n'a plus assez de
 * lettres pour une commande chacune : Ctrl+Maj+Espace, Maj+B, Maj+6 active la carte, puis une seule touche suffit. Ces
 * touches ne valent que si la carte a le focus, jamais dans un champ de saisie.
 */
import type { IdBimEscalier } from "./escaliers-v2-bim-actions";
import { commenceSaisie } from "./outils-planche";

/** Les sept commandes, dans l'ordre de la carte : le chiffre ne dépend pas de la forme de l'escalier choisi. */
export const TOUCHE_COMMANDE_BIM: Readonly<Record<IdBimEscalier, string>> = {
  "modele-3d": "1", "plans-coupes": "2", quantitatifs: "3", tremies: "4", "ifc-json": "5", controles: "6", "modifier-forme": "7",
};
/** Actions proposées dans un résultat. */
export const TOUCHE_RESULTAT_BIM = { percer: "P", json: "J", ifc: "I", couper: "C", "controler-obstacle": "O", "controler-volee": "V" } as const;

export interface ToucheLue {
  readonly key: string; readonly code: string; readonly ctrlKey: boolean; readonly altKey: boolean; readonly metaKey: boolean; readonly shiftKey: boolean; readonly repeat: boolean;
}
/**
 * Touche de la carte lue dans l'événement : chiffre sur la touche physique, avec ou sans Maj (sur un clavier AZERTY, le
 * chiffre s'écrit avec Maj) ; lettre sur le caractère, sans Maj ; sinon `null`.
 */
export function toucheCarteBim(e: ToucheLue): string | null {
  if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return null;
  // Pavé numérique non verrouillé : Numpad3 vaut « page suivante », pas « 3 ».
  const chiffre = /^Digit([1-7])$/.exec(e.code)?.[1] ?? (/^Numpad[1-7]$/.test(e.code) && e.key === e.code.slice(-1) ? e.key : undefined);
  if (chiffre) return chiffre;
  if (e.shiftKey) return null;
  const lettre = e.key.toUpperCase();
  return (Object.values(TOUCHE_RESULTAT_BIM) as string[]).includes(lettre) ? lettre : null;
}
/**
 * Touche que la carte garde pour elle, même sans commande à lancer. Suppr et Retour arrière effaceraient l'escalier
 * choisi, un chiffre ou un signe ouvrirait une saisie dans « Mesures », une touche de la carte maintenue enfoncée partirait au dessin.
 */
export function gardeeParCarteBim(e: ToucheLue): boolean {
  if (e.key === "Delete" || e.key === "Backspace") return true;
  if (e.ctrlKey || e.altKey || e.metaKey) return false;
  return /^Digit[0-9]$/.test(e.code) || commenceSaisie(e.key) || toucheCarteBim({ ...e, repeat: false }) !== null;
}
