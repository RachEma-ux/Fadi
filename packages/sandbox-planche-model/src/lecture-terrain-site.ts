/** Lecture d'altitudes demandée à GeoData : la réponse ne vaut que pour le dessin d'où elle est partie. */
import type { Modele } from "./geometrie-libre.js";
import { annotationsDe } from "./annotations.js";
import { terrainSiteDe } from "./terrain-site.js";

/** Tout ce qui place une altitude lue dans le dessin, au moment de la demande. */
export interface DepartLectureTerrain {
  readonly planche: string;
  readonly zero: number | null;
  readonly systemeVertical: string | null;
  /** Emplacement du dessin (latitude, longitude, nord). */
  readonly emplacement: string;
  /** Terrain chargé : son occurrence et sa source, sans les cotes posées dessus, qui ne le changent pas. */
  readonly terrain: string;
}

export function departLectureTerrain(m: Modele, planche: string, zero: number | null, systemeVertical: string | null): DepartLectureTerrain {
  const e = annotationsDe(m.annotations).reglages?.emplacement;
  const t = terrainSiteDe(m);
  return {
    planche,
    zero,
    systemeVertical: systemeVertical?.trim() || null,
    emplacement: JSON.stringify(e ? [e.latitude, e.longitude, e.nord] : null),
    terrain: JSON.stringify(t ? [t.occurrence, { ...t.info, cotes: undefined, pasCotes: undefined }] : null),
  };
}

/** Faux dès que la Planche, l'emplacement, le ±0,00, son système ou le terrain chargé a changé : la réponse est alors écartée. */
export const memeDepartLecture = (a: DepartLectureTerrain, b: DepartLectureTerrain): boolean =>
  a.planche === b.planche && a.zero === b.zero && a.systemeVertical === b.systemeVertical && a.emplacement === b.emplacement && a.terrain === b.terrain;
