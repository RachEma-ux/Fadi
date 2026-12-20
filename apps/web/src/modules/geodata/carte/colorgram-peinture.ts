// Aucun import de maplibre-gl ici : seul l'adaptateur moteur-maplibre.ts charge le moteur (test d'indépendance GEO 04).
/** Expression de style MapLibre, sous sa forme JSON (tableau). */
export type ExpressionCarte = readonly unknown[];

/** Couleurs du rôle studyBoundary. Aucun autre calque natif n'est limité à une zone. */
const CALQUES_ZONE = new Set(["gd-zones-remplissage", "gd-zones-contour", "gd-zones-points"]);
export const calqueZoneColorgram = (calque: string): boolean => CALQUES_ZONE.has(calque);

/** Expression MapLibre évaluée par entité, sans changer son filtre, sa géométrie ou son opacité. */
export function peintureZoneColorgram(id: string, couleur: string, native: string | ExpressionCarte): ExpressionCarte {
  return ["case", ["==", ["get", "id"], id], couleur, native];
}
