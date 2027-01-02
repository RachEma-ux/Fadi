/**
 * X-257 : limite de requêtes qui s'applique à une requête de l'API GeoData (`/geodata/api`).
 *
 * Une carte demande des dizaines de tuiles à chaque déplacement. Toutes les tuiles ont donc la limite des tuiles
 * (`GEODATA_TILE_RATE_LIMIT`) : tuiles vectorielles, étiquettes, images raster, terrain (altitude, pente, ombrage) et
 * courbes de niveau. Avant ce lot, seules `/tuiles/` y passaient : une vue du terrain demandait 523 requêtes en une minute
 * et 129 en 5 s (recette geodata-terrain), au-delà des 300 requêtes par minute de l'API. Le relais des fonds garde sa limite
 * propre ; tout le reste garde la limite de l'API, y compris une écriture envoyée à un chemin de tuile : seules les lectures
 * (GET, HEAD) d'une tuile bien formée, zoom, colonne et ligne compris, ont la limite des tuiles.
 */
export type LimiteGeoData = "tuiles" | "relais" | "api";

const TUILES = [/^\/tuiles\/[^/]+\/\d+\/\d+\/\d+(\.pbf|\.mvt)?$/, /^\/etiquettes\/[^/]+\/\d+\/\d+\/\d+(\.pbf|\.mvt)?$/, /^\/raster\/[^/]+\/\d+\/\d+\/\d+(\.png)?$/,
  /^\/terrain\/tuiles\/[^/]+\/[^/]+\/\d+\/\d+\/\d+(\.png|\.pbf)?$/, /^\/terrain\/courbes\/[^/]+\/\d+\/\d+\/\d+(\.png|\.pbf)?$/];

export function limiteGeoData(methode: string, chemin: string): LimiteGeoData {
  if (methode !== "GET" && methode !== "HEAD") return "api";
  if (chemin.startsWith("/fonds-relais/")) return "relais";
  return TUILES.some((motif) => motif.test(chemin)) ? "tuiles" : "api";
}
