/** C2 D7 · Les réservations de cette vue sont les trémies des dalles natives de l’étage, pas des verrous de collaboration. */
import type { FenetreVue } from "./annotations.js";
import { dalleIntacte } from "./dalles.js";
import type { Modele } from "./geometrie-libre.js";
import type { P2 } from "./plan-vectoriel.js";

interface ReservationDocumentaire {
  readonly repere: string;
  readonly contour: readonly P2[];
  readonly milieu: P2;
  readonly dimensions: { readonly x: number; readonly y: number } | null;
}
export function reservationsDocumentaires(m: Modele, w: FenetreVue,
  cadre: { min: P2; max: P2 }): readonly ReservationDocumentaire[] {
  const n = w.nature === "plan-etage" && w.etage && m.annotations?.niveaux?.[w.etage.niveau];
  if (!n || n.arase) return []; // Ne pas rattacher arbitrairement une dalle à une arase variable.
  const limites = Object.values(m.annotations?.niveaux ?? {}).filter(l => l.altitude > n.altitude + 1e-6).map(l => l.altitude);
  const haut = Math.min(n.altitude + n.hauteur, ...limites);
  const r: ReservationDocumentaire[] = [];
  for (const d of Object.values(m.annotations?.dalles ?? {})) {
    const o = m.racine.occurrences[d.occurrence];
    if (!o || o.masquee || (o.balise && (w.remplacements?.cachees?.includes(o.balise) || m.annotations?.balises[o.balise]?.visible === false))) continue;
    const z = d.contour[0]?.z;
    if (z === undefined || z < n.altitude - 1e-6 || z >= haut - 1e-6) continue;
    // Les groupes transformés ou édités ne réutilisent jamais d’anciennes coordonnées.
    if (!dalleIntacte(m, d)) continue;
    for (const [i, contour] of d.tremies.entries()) {
      if (contour.length < 3 || !contour.every(p => p.x >= cadre.min.x - 1e-6 && p.x <= cadre.max.x + 1e-6 &&
          p.y >= cadre.min.y - 1e-6 && p.y <= cadre.max.y + 1e-6)) continue;
      const xs = contour.map(p => p.x), ys = contour.map(p => p.y);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const mesure = x1 > x0 && y1 > y0;
      r.push({ repere: `R-${d.id}-${i + 1}`, contour, milieu: {x: (x0 + x1) / 2, y: (y0 + y1) / 2},
        dimensions: mesure ? {x: x1 - x0, y: y1 - y0} : null });
    }
  }
  return r;
}
