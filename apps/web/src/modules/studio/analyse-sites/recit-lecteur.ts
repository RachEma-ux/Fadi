// Règles pures du lecteur de récit (ASP-L13b) : navigation C2, glissement tactile, lecture automatique.
import { destinationC2 } from "../../../lib/contrats-projet/navigation-c2";

/** Cadence de la lecture automatique (D4) : jamais liée au temps physique du phénomène. */
export const PAS_LECTURE_MS = 5000;
/** Distance horizontale minimale d'un glissement ; un appui bref ou vertical ne change pas de carte. */
export const SEUIL_GLISSEMENT_PX = 48;

/** Touche du clavier vers l'index de carte, par la table C2 commune ; null si la touche est sans effet. */
export function indexApresTouche(touche: string, index: number, nombre: number): number | null {
  if (nombre <= 0) return null;
  const cible = destinationC2(touche, 0, nombre - 1, sens => {
    const voisin = index + sens;
    return voisin >= 0 && voisin < nombre ? voisin : null;
  });
  return cible === null || cible === index ? null : cible;
}

/** Glissement : vers la gauche = carte suivante, vers la droite = carte précédente. */
export function indexApresGlissement(dx: number, dy: number, index: number, nombre: number): number | null {
  if (Math.abs(dx) < SEUIL_GLISSEMENT_PX || Math.abs(dx) <= Math.abs(dy)) return null;
  const voisin = index + (dx < 0 ? 1 : -1);
  return voisin >= 0 && voisin < nombre ? voisin : null;
}

/** Pas suivant de la lecture automatique : la carte suivante, ou l'arrêt à la dernière. */
export function pasAutomatique(index: number, nombre: number): { index: number; continuer: boolean } {
  return index + 1 < nombre ? { index: index + 1, continuer: true } : { index, continuer: false };
}
