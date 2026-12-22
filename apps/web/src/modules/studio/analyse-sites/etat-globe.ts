/** État et géométrie du globe de Studio 05, sans React ni Canvas. */
import type { BrouillonEtude } from "./references-etude";

export type EtatGlobe = NonNullable<BrouillonEtude["globe"]>;
export type Camera = EtatGlobe["camera"];

export const cameraOrigine: Camera = { lon: -55, lat: 22, zoom: 1 };
export const globeInitial: EtatGlobe = {
  camera: cameraOrigine, code: "", marqueur: "", categorie: "bld", pays: "", notice: "", catalogue: null,
};

const rad = Math.PI / 180;
const borne = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

/** Caméra acceptée par le document de l'étude : longitude ramenée entre −180 et 180, latitude et zoom bornés. */
export const cameraBornee = ({ lon, lat, zoom }: Camera): Camera => ({
  lon: ((lon + 180) % 360 + 360) % 360 - 180,
  lat: borne(lat, -85, 85),
  zoom: borne(zoom, 0.72, 5),
});

export const memeCamera = (a: Camera, b: Camera) => a.lon === b.lon && a.lat === b.lat && a.zoom === b.zoom;

/** Projection orthographique ; `visible` est faux pour un point de la face cachée. */
export function projeter(camera: Camera, largeur: number, hauteur: number, lon: number, lat: number) {
  const r = Math.min(largeur, hauteur) * 0.42 * camera.zoom;
  const a = (lon - camera.lon) * rad, b = lat * rad, c = camera.lat * rad;
  return {
    x: largeur / 2 + r * Math.cos(b) * Math.sin(a),
    y: hauteur / 2 - r * (Math.cos(c) * Math.sin(b) - Math.sin(c) * Math.cos(b) * Math.cos(a)),
    visible: Math.sin(c) * Math.sin(b) + Math.cos(c) * Math.cos(b) * Math.cos(a) >= 0,
  };
}

/**
 * Tronçons visibles d'une ligne : elle s'interrompt derrière l'horizon, sans jamais relier deux points par la face
 * cachée. Le globe ne trace que ces lignes : un contour n'est jamais rempli.
 */
export function troncons(points: readonly (readonly [number, number])[], camera: Camera, largeur: number, hauteur: number) {
  const sortie: { x: number; y: number }[][] = [];
  let courant: { x: number; y: number }[] | null = null;
  for (const [lon, lat] of points) {
    const { x, y, visible } = projeter(camera, largeur, hauteur, lon, lat);
    if (!visible) { courant = null; continue; }
    if (!courant) sortie.push(courant = []);
    courant.push({ x, y });
  }
  return sortie;
}
