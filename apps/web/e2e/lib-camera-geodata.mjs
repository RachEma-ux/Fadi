/**
 * Caméra de la carte GeoData, `lon,lat,zoom,cap` (D-GD-61) : gardée par la session de l'onglet (`sessionStorage`), jamais
 * par l'adresse. Rend null tant que rien n'est gardé. `LIRE_CAMERA` s'évalue dans la page (waitForFunction).
 */
export const LIRE_CAMERA = `(JSON.parse(sessionStorage.getItem("geodata.vues") ?? "[]").find(([n]) => n === history.state?.vueGeoData)?.[2] ?? null)`;
export const cameraGeoData = (page) => page.evaluate(LIRE_CAMERA);
/** L'adresse affichée porte-t-elle une position ? */
export const adresseSansPosition = (url) => !new URLSearchParams(new URL(url).hash.slice(1)).has("v");
