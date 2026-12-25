import { studioPolylinePath } from "../courbes.js";
import type { StudioPoint } from "../noyau/types.js";
import type { StudioPolyline } from "./polyligne.js";

/**
 * Place du nom d'un local dans le plan (IP-4b) : au milieu de sa plus longue largeur libre, vides déduits, au plus près du
 * milieu de sa profondeur. Le nom reste donc dans la pièce, même en L ou autour d'une gaine. Pur : ni React, ni DOM.
 */
export interface StudioPlaceNomLocal { position: StudioPoint; largeur: number }

const PAS = 12;
export function studioPlaceNomLocal(o: Pick<StudioPolyline, "points" | "closed" | "bulges" | "local">): StudioPlaceNomLocal {
  const anneaux = [studioPolylinePath(o), ...(o.local?.vides ?? [])], ys = anneaux[0]!.map((p) => p.y), bas = Math.min(...ys), etendue = Math.max(...ys) - bas;
  const meilleure: StudioPlaceNomLocal = { position: { ...anneaux[0]![0]! }, largeur: 0 };
  let note = -1;
  for (let k = 1; k < PAS; k++) {
    const y = bas + (etendue * k) / PAS;
    const xs = anneaux.flatMap((r) => r.flatMap((a, i) => {
      const b = r[(i + 1) % r.length]!;
      return a.y > y === b.y > y ? [] : [a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y)];
    })).sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const largeur = xs[i + 1]! - xs[i]!, valeur = largeur * (1 - Math.abs((2 * k) / PAS - 1) / 2);
      if (valeur > note + 1e-9) { note = valeur; meilleure.position = { x: (xs[i]! + xs[i + 1]!) / 2, y }; meilleure.largeur = largeur; }
    }
  }
  return meilleure;
}

/** Hauteur du nom écrit dans la pièce (m du dessin) : celle des textes de cote, réduite pour tenir dans la largeur libre. */
export const studioHauteurNomLocal = (largeur: number, signes: number): number => Math.min(0.25, Math.max(0.05, (largeur * 0.9) / (Math.max(1, signes) * 0.58)));
