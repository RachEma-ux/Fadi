/**
 * Nombre d'un paramètre d'adresse, écrit en toutes lettres ; `NaN` s'il est absent, vide, fait d'espaces ou répété.
 * `Number("")` et `Number("  ")` valent 0 : une coordonnée oubliée deviendrait un point réel.
 */
export const nombreDemande = (v: unknown): number => (typeof v === "string" && v.trim() !== "" ? Number(v) : NaN);
