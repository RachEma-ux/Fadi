import { studioShapeBoundPoints, type StudioPoint, type StudioShape } from "@parcours/atelier-model";
import type { Cadre } from "./geometrie-2d";
import type { Boite2D } from "./index-spatial";

const BOITE_INCONNUE: Boite2D = {
  min: { x: -Infinity, y: -Infinity },
  max: { x: Infinity, y: Infinity },
};

// Trait SVG sélectionné de 3,5 px, demi-trait au rapport de pointe par défaut de 4 (7 px).
// Ajouter le contour de focus et son décalage (3 + 3 px), puis un pixel de rastérisation.
// Cette marge couvre aussi le trait Canvas de 1 px, dont le rapport de pointe par défaut est de 10.
const MARGE_ENCRE_PX = 14;

export function boiteRendu(points: Iterable<StudioPoint>): Boite2D {
  let xMin = Infinity, yMin = Infinity, xMax = -Infinity, yMax = -Infinity;
  for (const { x, y } of points) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return BOITE_INCONNUE;
    xMin = Math.min(xMin, x); yMin = Math.min(yMin, y);
    xMax = Math.max(xMax, x); yMax = Math.max(yMax, y);
  }
  if (xMin === Infinity) return BOITE_INCONNUE;
  // Le tracé SVG des polylignes est écrit au nanomètre.
  const arrondi = 1e-9;
  return { min: { x: xMin - arrondi, y: yMin - arrondi }, max: { x: xMax + arrondi, y: yMax + arrondi } };
}

export function boiteFormeRendu(forme: StudioShape): Boite2D {
  // Le SVG peut réajuster les paramètres d'un arc lors de la lecture du chemin arrondi.
  if (forme.type === "arc" || (forme.type === "polyline" && forme.bulges?.some((b) => b !== 0))) return BOITE_INCONNUE;
  return boiteRendu(studioShapeBoundPoints(forme));
}

/** Cadre réellement visible avec le placement SVG centré, proportions préservées. */
export function zoneRendu(cadre: Cadre, largeur: number, hauteur: number): Boite2D | null {
  const echelle = Math.min(largeur / cadre.w, hauteur / cadre.h);
  if (!Number.isFinite(echelle) || echelle <= 0) return null;
  const cx = cadre.x + cadre.w / 2, cy = cadre.y + cadre.h / 2;
  const dx = (largeur / 2 + MARGE_ENCRE_PX) / echelle, dy = (hauteur / 2 + MARGE_ENCRE_PX) / echelle;
  if (![cx, cy, dx, dy].every(Number.isFinite)) return null;
  return { min: { x: cx - dx, y: cy - dy }, max: { x: cx + dx, y: cy + dy } };
}
