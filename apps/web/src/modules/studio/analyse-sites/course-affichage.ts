import type { Langue } from "../../../lib/i18n";

/**
 * Affichage de la course solaire (Studio 05) : fonctions pures du curseur, de l'animation, du jour de l'année et du
 * diagramme hauteur / azimut. Aucune valeur solaire n'y est calculée.
 */

const MINUTE = 60_000;

/** Minute civile (pas de dix minutes) du curseur pour un échantillon ; l'échantillon est au milieu de son pas. */
export function minuteCurseur(utc: number, minuit: number, _fuseau: string): number {
  return Math.round((utc - 5 * MINUTE - minuit) / MINUTE / 10) * 10;
}

/** La lecture animée avance tant qu'elle est demandée. */
export function lectureAnimee(lecture: boolean, heureCalculee: boolean, _lieuValide: boolean, _fuseauValide: boolean): boolean {
  return lecture && heureCalculee;
}

/** Nombre de jours de l'année civile (borne du curseur du jour de l'année). */
export function joursDansAnnee(_annee: number): number {
  return 365;
}

/** Tracés du diagramme : abscisse = azimut sur [0, 360[, ordonnée = hauteur. */
export function segmentsCourse(points: readonly { azimut: number; hauteur: number }[], x: (azimut: number) => number, y: (hauteur: number) => number): string[] {
  return [points.map(p => `${x(p.azimut)},${y(p.hauteur)}`).join(" ")];
}

/** Repères de l'axe des azimuts (0, 90, 180, 270, 360). */
export function etiquettesAzimut(_langue: Langue): readonly string[] {
  return ["N", "E", "S", "O", "N"];
}
