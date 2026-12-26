/** Contrôle d'admission du pilote GeoData : le semis Atelier ne sait pas conserver un masque de lacunes. */
import { trianglesTerrain } from "./batiment-p2.js";
import type { ParamsTerrain } from "./modele.js";

export const PLAFOND_SEMIS_GEODATA_ATELIER = 1_000;

type Triangle = readonly [number, number, number];
type Point = Readonly<ParamsTerrain["points"][number]>;
type Admission =
  | { readonly ok: true; readonly semis: ParamsTerrain["points"] }
  | { readonly ok: false; readonly cause: "lacune" | "hors-pilote" | "entree" | "topologie" };

const cleFacette = (triangle: Triangle): string => [...triangle].sort((a, b) => a - b).join("/");

/**
 * À utiliser après la qualification des sources, axes et références verticales. Les indices sont ceux du semis
 * ordonné, en mètres, dans le repère local de l'Atelier. Aucune conversion de repère ni mutation. On accepte
 * uniquement un semis dont le terrain Atelier a exactement les facettes du témoin (orientations ignorées).
 * Un refus laisse le maillage de référence intact.
 */
export function admettreSemisGeoData(p: {
  readonly points: readonly Point[];
  readonly triangles: readonly Triangle[];
  readonly lacunes: number;
}): Admission {
  const { points, triangles, lacunes } = p;
  if (!Number.isSafeInteger(lacunes) || lacunes < 0) return { ok: false, cause: "entree" };
  if (lacunes > 0) return { ok: false, cause: "lacune" };

  const n = points.length;
  if (n > PLAFOND_SEMIS_GEODATA_ATELIER || triangles.length > 2 * n) return { ok: false, cause: "hors-pilote" };
  if (n < 3 || triangles.length === 0) return { ok: false, cause: "entree" };

  const positions = new Set<string>();
  const semis: ParamsTerrain["points"] = [];
  for (const point of points) {
    if (!point) return { ok: false, cause: "entree" };
    const { x, y, z } = point;
    if (![x, y, z].every(v => Number.isFinite(v) && Math.abs(v) <= 1e7)) return { ok: false, cause: "entree" };
    // Même identité en plan que terrain.creer (commandes/validation.ts).
    // Seule la clé est arrondie. Les points remis à l'Atelier gardent leur précision.
    const xy = `${Math.round(x * 1e6)}|${Math.round(y * 1e6)}`;
    if (positions.has(xy)) return { ok: false, cause: "entree" };
    positions.add(xy);
    semis.push({ x, y, z });
  }

  const attendues = new Set<string>();
  for (const triangle of triangles) {
    if (!triangle || triangle.length !== 3 || new Set(triangle).size !== 3 ||
        ![...triangle].every(i => Number.isSafeInteger(i) && i >= 0 && i < n)) {
      return { ok: false, cause: "entree" };
    }
    const cle = cleFacette(triangle);
    if (attendues.has(cle)) return { ok: false, cause: "entree" };
    attendues.add(cle);
  }

  // Chaque facette du témoin doit être retrouvée une fois et une seule par Delaunay.
  for (const triangle of trianglesTerrain({ points: semis })) {
    if (!attendues.delete(cleFacette(triangle))) return { ok: false, cause: "topologie" };
  }
  if (attendues.size) return { ok: false, cause: "topologie" };
  return { ok: true, semis };
}
