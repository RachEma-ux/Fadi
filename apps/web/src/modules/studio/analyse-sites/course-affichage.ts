import type { Langue } from "../../../lib/i18n";
import { instantsCivils } from "./soleil";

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

/** Un fuseau est valide s'il est saisi et reconnu pour la date (midi civil de la date existe dans ce fuseau). */
export function fuseauValide(fuseau: string, date: string): boolean {
  return fuseau.trim() !== "" && instantsCivils(`${date}T12:00`, fuseau.trim()).length > 0;
}

/** La lecture animée avance tant qu'elle est demandée, avec un emplacement et un fuseau valides. */
export function lectureAnimee(lecture: boolean, lieuValide: boolean, fuseauOk: boolean): boolean {
  return lecture && lieuValide && fuseauOk;
}

const texte = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
/**
 * Minute suivante de la lecture animée (pas de dix minutes) : une minute civile inexistante (passage à l'heure d'été)
 * ou répétée (retour à l'heure d'hiver) n'a pas d'instant unique ; la lecture la saute au lieu de s'y arrêter sur une
 * alerte et un diagramme vide. Sans aucune minute valide dans la journée, le pas reste de dix minutes.
 */
export function minuteSuivante(minute: number, date: string, fuseau: string): number {
  for (let pas = 1; pas <= 144; pas++) {
    const m = (minute + pas * 10) % 1440;
    if (instantsCivils(`${date}T${texte(m)}`, fuseau).length === 1) return m;
  }
  return (minute + 10) % 1440;
}

/** Lendemain civil d'une date AAAA-MM-JJ. */
function lendemain(date: string): string {
  return new Date(Date.parse(date + "T00:00Z") + 1440 * MINUTE).toISOString().slice(0, 10);
}
/** Début du jour civil dans le fuseau : minuit, ou 01:00 quand minuit n'existe pas (changement d'heure à minuit). */
function debutJour(date: string, fuseau: string): number | undefined {
  return instantsCivils(`${date}T00:00`, fuseau)[0] ?? instantsCivils(`${date}T01:00`, fuseau)[0];
}
/**
 * Bornes de la journée civile dans le fuseau, du début du jour au début du lendemain : 23 heures le jour du passage à
 * l'heure d'été, 25 heures au retour à l'heure d'hiver, 24 sinon (jamais une durée fixe de 24 heures). Null sans
 * début de jour lisible.
 */
export function bornesJournee(date: string, fuseau: string): { debut: number; fin: number } | null {
  const debut = debutJour(date, fuseau), fin = debutJour(lendemain(date), fuseau);
  return debut === undefined || fin === undefined || fin <= debut ? null : { debut, fin };
}

/** Date civile du jour sur l'horloge locale (et non la date UTC, qui est la veille entre minuit et 1 ou 2 h en Suisse). */
export function dateLocale(maintenant: Date): string {
  return `${maintenant.getFullYear()}-${String(maintenant.getMonth() + 1).padStart(2, "0")}-${String(maintenant.getDate()).padStart(2, "0")}`;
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

/** Tous les jours civils d'une année dans le fuseau, ou `null` si le début d'un seul ne se lit pas. */
export function joursCivils(annee: number, fuseau: string): { mois: number; debut: number; fin: number }[] | null {
  const jours: { mois: number; debut: number; fin: number }[] = [];
  let debut = debutJour(`${annee}-01-01`, fuseau);
  for (let rang = 1; rang <= joursDansAnnee(annee); rang++) {
    const date = new Date(Date.UTC(annee, 0, rang)).toISOString().slice(0, 10);
    const fin = debutJour(lendemain(date), fuseau);
    if (debut === undefined || fin === undefined || fin <= debut) return null;
    jours.push({ mois: Number(date.slice(5, 7)), debut, fin });
    debut = fin;
  }
  return jours;
}
