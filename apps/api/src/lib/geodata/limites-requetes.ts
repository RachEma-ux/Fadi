/**
 * X-257 : limite de requêtes qui s'applique à un chemin de l'API GeoData (`/geodata/api`).
 *
 * Une carte demande des dizaines de tuiles à chaque déplacement. Toutes les tuiles ont donc la limite des tuiles
 * (`GEODATA_TILE_RATE_LIMIT`) : tuiles vectorielles, étiquettes, images raster, terrain (altitude, pente, ombrage) et
 * courbes de niveau. Avant ce lot, seules `/tuiles/` y passaient : une vue du terrain demandait 523 requêtes en une minute
 * et 129 en 5 s (recette geodata-terrain), au-delà des 300 requêtes par minute de l'API. Le relais des fonds garde sa limite
 * propre ; tout le reste garde la limite de l'API.
 */
export type LimiteGeoData = "tuiles" | "relais" | "api";

const TUILES = [/^\/tuiles\//, /^\/etiquettes\/[^/]+\/\d+\/\d+\/\d+$/, /^\/raster\/[^/]+\/\d+\/\d+\/\d+(\.png)?$/,
  /^\/terrain\/tuiles\/[^/]+\/[^/]+\/\d+\/\d+\/\d+$/, /^\/terrain\/courbes\/[^/]+\/\d+\/\d+\/\d+$/];

export function limiteGeoData(chemin: string): LimiteGeoData {
  if (chemin.startsWith("/fonds-relais/")) return "relais";
  return TUILES.some((motif) => motif.test(chemin)) ? "tuiles" : "api";
}
