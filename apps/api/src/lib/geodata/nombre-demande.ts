import type { RequestHandler, Router } from "express";

/**
 * Nombre d'un paramètre d'adresse, écrit en toutes lettres ; `NaN` s'il est absent, vide, fait d'espaces ou répété.
 * `Number("")` et `Number("  ")` valent 0 : une coordonnée oubliée deviendrait un point réel.
 */
export const nombreDemande = (v: unknown): number => (typeof v === "string" && v.trim() !== "" ? Number(v) : NaN);

/**
 * Paramètres d'une lecture à une position. L'interface les envoie dans le corps d'un POST : dans l'adresse, la position
 * resterait dans les journaux d'accès. Le corps seul est alors lu ; un nombre y devient le texte qu'aurait porté l'adresse,
 * toute autre forme est absente. Le GET reste servi pour une application déjà ouverte ou gardée hors ligne.
 */
export function parametresLecture(req: { readonly method: string; readonly body?: unknown; readonly query: Readonly<Record<string, unknown>> }): Readonly<Record<string, unknown>> {
  if (req.method !== "POST") return req.query;
  const corps = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
  return Object.fromEntries(Object.entries(corps).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : typeof v === "number" ? [[k, String(v)]] : [])));
}

/** Déclare une lecture à une position : le même traitement par POST (position dans le corps) et par GET. */
export function lectureAPosition(routeur: Router, chemin: string, ...traitements: RequestHandler<Record<string, string>>[]): void {
  routeur.post(chemin, ...traitements);
  routeur.get(chemin, ...traitements);
}
