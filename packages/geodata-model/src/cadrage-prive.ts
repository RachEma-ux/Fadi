/**
 * Cadrage d'un export quand un site privé est actif (SU-3) : le centre est ramené au nœud le plus proche d'une grille et
 * l'échelle à un palier. Grille et paliers ne dépendent que de la taille du fichier : deux vues voisines donnent le même
 * cadrage, et le décalage reste sous un vingtième du petit côté sur chaque axe.
 */
import type { LonLat } from "./geodesie.js";

const PART = 10;
const METRES_PAR_DEGRE = 111_320;
const LAT_MAX = 85.05;
const RAD = Math.PI / 180;
const net = (v: number) => Number(v.toFixed(9));
const borner = (v: number, max: number) => Math.min(max, Math.max(-max, v));

/** Centre d'une feuille : `petitCoteM` est le petit côté du plan, en mètres du terrain. */
export function centreArrondi([lon, lat]: LonLat, petitCoteM: number): LonLat {
  const pas = petitCoteM / PART / METRES_PAR_DEGRE;
  const y = borner(Math.round(lat / pas) * pas, LAT_MAX);
  const pasLon = pas / Math.cos(y * RAD);
  return [net(borner(Math.round(lon / pasLon) * pasLon, 180)), net(y)];
}

export interface CameraPlane { readonly lon: number; readonly lat: number; readonly zoom: number }
/** Caméra d'une image (Web Mercator, tuiles de 512 px) : zoom ramené au demi-niveau inférieur, la vue entière y reste. */
export function cameraArrondie(c: CameraPlane, taille: { readonly largeur: number; readonly hauteur: number }): CameraPlane {
  const zoom = Math.floor(c.zoom * 2) / 2;
  const monde = 512 * 2 ** zoom, pas = Math.max(1, Math.min(taille.largeur, taille.hauteur) / PART);
  const x = Math.round((c.lon / 360) * monde / pas) * pas;
  const y = Math.round((Math.asinh(Math.tan(borner(c.lat, LAT_MAX) * RAD)) / (2 * Math.PI)) * monde / pas) * pas;
  return { lon: net(borner((x / monde) * 360, 180)), lat: net(borner(Math.atan(Math.sinh((y / monde) * 2 * Math.PI)) / RAD, LAT_MAX)), zoom };
}
