/**
 * Texte d'une réponse sans ses dates ISO, avant d'y chercher une position qui ne doit pas s'y trouver.
 *
 * Un motif court comme `7\.12` se lit aussi dans les secondes d'une date (« 12:31:37.128Z ») : l'essai rougissait selon
 * l'heure. Seule une date ISO complète est retirée ; un nombre, un texte ou une heure isolée restent contrôlés.
 */
const DATE_ISO = /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:?\d{2})(?![\d.])/g;

export const sansDates = (texte: string): string => texte.replace(DATE_ISO, "<date>");
