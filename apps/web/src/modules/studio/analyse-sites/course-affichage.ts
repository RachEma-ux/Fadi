import type { Langue } from "../../../lib/i18n";

/**
 * Affichage de la course solaire (Studio 05) : fonctions pures du curseur, de l'animation, du jour de l'année et du
 * diagramme hauteur / azimut. Aucune valeur solaire n'y est calculée.
 */

const MINUTE = 60_000;

/**
 * Minute civile (pas de dix minutes) du curseur pour un échantillon ; l'échantillon est au milieu de son pas.
 * L'heure est lue dans le fuseau : un jour de changement d'heure compte 23 ou 25 heures depuis minuit, et la
 * différence avec minuit décalerait la minute de 60 (relecture #884, P3).
 */
export function minuteCurseur(utc: number, fuseau: string): number {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: fuseau, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .format(utc - 5 * MINUTE).split(":").map(Number);
  return (Math.round((h! * 60 + m!) / 10) * 10) % 1440;
}

/**
 * La lecture animée avance tant qu'elle est demandée, avec un emplacement et un fuseau valides. Elle traverse une
 * heure inexistante ou répétée (aucune trajectoire calculée à cet instant) au lieu de s'y figer, bouton sur « Pause ».
 */
export function lectureAnimee(lecture: boolean, _heureCalculee: boolean, lieuValide: boolean, fuseauValide: boolean): boolean {
  return lecture && lieuValide && fuseauValide;
}

/** Nombre de jours de l'année civile (borne du curseur du jour de l'année). */
export function joursDansAnnee(annee: number): number {
  return (annee % 4 === 0 && annee % 100 !== 0) || annee % 400 === 0 ? 366 : 365;
}

/**
 * Tracés du diagramme : abscisse = azimut sur [0, 360[, ordonnée = hauteur. La courbe est coupée quand l'azimut
 * passe par le nord (saut de plus de 180° entre deux échantillons) au lieu de traverser tout le diagramme.
 */
export function segmentsCourse(points: readonly { azimut: number; hauteur: number }[], x: (azimut: number) => number, y: (hauteur: number) => number): string[] {
  const segments: string[][] = [];
  points.forEach((p, i) => {
    if (i === 0 || Math.abs(p.azimut - points[i - 1]!.azimut) > 180) segments.push([]);
    segments[segments.length - 1]!.push(`${x(p.azimut)},${y(p.hauteur)}`);
  });
  return segments.map(s => s.join(" "));
}

/** Repères de l'axe des azimuts (0, 90, 180, 270, 360), dans la langue de l'interface : l'ouest est « O » ou « W ». */
const ETIQUETTES_AZIMUT: Readonly<Record<Langue, readonly string[]>> = { fr: ["N", "E", "S", "O", "N"], en: ["N", "E", "S", "W", "N"] };
export function etiquettesAzimut(langue: Langue): readonly string[] {
  return ETIQUETTES_AZIMUT[langue];
}
