import { studioTriangulate } from "../courbes.js";
import { surfaceNetteDalle } from "../architecture/vides-dalle.js";
import type { StudioPoint, StudioShapeType } from "../noyau/types.js";

/**
 * Primitives de la vue 3D dérivée (`studioMesh3d`) : repère `local-3d`, conversion explicite depuis le `local-2d`,
 * prisme droit, surface verticale. Utilisées par les volumes par type d'objet (`objets/`). Pur : ni React, ni DOM.
 */

export const STUDIO_FRAME_3D = "local-3d" as const;

/** Point du repère `local-3d` (z vers le haut, mètres). */
export interface StudioPoint3 {
  x: number;
  y: number;
  z: number;
}

/** Conversion explicite `local-2d` → `local-3d` : les axes x et y du plan sont conservés, z est fourni. */
export function studioLocal2dVers3d(p: StudioPoint, z: number): StudioPoint3 {
  return { x: p.x, y: p.y, z };
}

/** Volume d'un objet extrudé : sommets, triangles (indices, faces extérieures en sens direct) et arêtes. */
export interface StudioSolid3d {
  id: string;
  type: StudioShapeType;
  layerId?: string;
  /**
   * `prism` : emprise fermée (rectangle, cercle, polyligne fermée, ligne ou arc avec épaisseur) ; `wall-surface` : ligne,
   * arc ou polyligne ouverte sans épaisseur (surface verticale le long du tracé discrétisé).
   */
  kind: "prism" | "wall-surface";
  vertices: StudioPoint3[];
  /** Triplets d'indices dans `vertices`. */
  triangles: [number, number, number][];
  /** Paires d'indices dans `vertices`. */
  edges: [number, number][];
}

export type Geometrie3d = Pick<StudioSolid3d, "vertices" | "triangles" | "edges">;
/** Volume dérivé d'un objet extrudé, ou null si l'extrusion n'y a pas de sens (jamais pour un document valide). */
export type Volume3d = { kind: StudioSolid3d["kind"]; geometry: Geometrie3d } | null;

const signedArea = (p: readonly StudioPoint[]) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]!; return s + a.x * b.y - b.x * a.y; }, 0) / 2;

/**
 * Prisme droit sur un anneau : faces du dessous et du dessus en éventail pour une emprise convexe (rectangle, mur droit,
 * cercle), par oreilles sinon (polyligne fermée, mur courbe), puis faces latérales.
 */
export function prism(base: StudioPoint[], zMin: number, zMax: number, convexe = true): Geometrie3d {
  const ring = signedArea(base) < 0 ? [...base].reverse() : base;
  const n = ring.length;
  const vertices = [...ring.map((p) => studioLocal2dVers3d(p, zMin)), ...ring.map((p) => studioLocal2dVers3d(p, zMax))];
  const triangles: [number, number, number][] = [];
  const edges: [number, number][] = [];
  const caps: [number, number, number][] = [];
  if (convexe) for (let i = 1; i < n - 1; i++) caps.push([0, i, i + 1]);
  else caps.push(...studioTriangulate(ring));
  for (const [a, b, c] of caps) {
    triangles.push([a, c, b]); // dessous, normale vers -z
    triangles.push([n + a, n + b, n + c]); // dessus, normale vers +z
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    triangles.push([i, j, n + j], [i, n + j, n + i]);
    edges.push([i, j], [n + i, n + j], [i, n + i]);
  }
  return { vertices, triangles, edges };
}

/**
 * Décomposition de la surface nette d'un contour percé de vides en trapèzes (ou triangles) convexes, sens
 * trigonométrique, entre les ordonnées successives des sommets, par la règle pair-impair. Contour et vides sont des
 * anneaux simples, les vides strictement intérieurs et d'intérieurs disjoints (ils peuvent se toucher) : aucun morceau
 * dans un vide, aucune surface comptée deux fois, la somme des aires vaut l'aire nette. Pur.
 */
export function studioTrapezesPerces(contour: readonly StudioPoint[], vides: readonly (readonly StudioPoint[])[]): StudioPoint[][] {
  const anneaux = [contour, ...vides];
  const cotes = anneaux.flatMap((r) => r.map((a, i) => [a, r[(i + 1) % r.length]!] as const)).filter(([a, b]) => a.y !== b.y)
    .map(([a, b]) => (a.y < b.y ? { bas: a, haut: b } : { bas: b, haut: a }));
  const xEn = (c: { bas: StudioPoint; haut: StudioPoint }, y: number) => (y === c.bas.y ? c.bas.x : y === c.haut.y ? c.haut.x : c.bas.x + ((c.haut.x - c.bas.x) * (y - c.bas.y)) / (c.haut.y - c.bas.y));
  const ys = [...new Set(anneaux.flat().map((p) => p.y))].sort((a, b) => a - b);
  const out: StudioPoint[][] = [];
  for (let k = 0; k + 1 < ys.length; k++) {
    const y0 = ys[k]!, y1 = ys[k + 1]!, ym = (y0 + y1) / 2;
    const coupes = cotes.filter((c) => c.bas.y <= y0 && c.haut.y >= y1).map((c) => ({ x0: xEn(c, y0), x1: xEn(c, y1), xm: xEn(c, ym) })).sort((a, b) => a.xm - b.xm);
    for (let i = 0; i + 1 < coupes.length; i += 2) {
      const g = coupes[i]!, d = coupes[i + 1]!;
      if (d.xm <= g.xm) continue; // deux vides qui se touchent : bande de largeur nulle
      const morceau = [{ x: g.x0, y: y0 }, ...(d.x0 > g.x0 ? [{ x: d.x0, y: y0 }] : []), { x: d.x1, y: y1 }, ...(d.x1 > g.x1 ? [{ x: g.x1, y: y1 }] : [])];
      if (morceau.length >= 3) out.push(morceau);
    }
  }
  return out;
}

/**
 * Prisme droit d'un contour percé de vides (dalle, LOD-S2). Faces latérales sur chaque anneau (vides tournés en sens
 * horaire : normales vers l'intérieur du vide, donc vers l'extérieur du solide) ; dessus et dessous sur la
 * décomposition `studioTrapezesPerces`. Arêtes : celles des anneaux seulement.
 *
 * Maillage conforme (IP-1a) : sommets partagés par position, et chaque côté (d'un anneau ou d'un trapèze) est coupé
 * aux sommets des autres morceaux qui tombent dessus. Aucun sommet en T : chaque arête orientée a sa jumelle inverse,
 * le solide est fermé (STL, OBJ, glTF). Un trapèze dont un côté porte un tel sommet est triangulé en éventail depuis
 * son centre (convexe : aucun triangle dégénéré).
 */
export function prismeAvecVides(contour: readonly StudioPoint[], vides: readonly (readonly StudioPoint[])[], zMin: number, zMax: number): Geometrie3d {
  // Vides qui se touchent (IP-1b) : anneaux de la surface nette, sans paroi d'épaisseur nulle entre deux vides.
  const { anneaux } = surfaceNetteDalle(contour, vides);
  const morceaux = studioTrapezesPerces(anneaux[0]!, anneaux.slice(1));
  const vertices: StudioPoint3[] = [];
  const triangles: [number, number, number][] = [];
  const edges: [number, number][] = [];
  const index = new Map<string, number>();
  const sommet = (p: StudioPoint, z: number): number => {
    const k = `${p.x},${p.y},${z}`;
    let i = index.get(k);
    if (i === undefined) { i = vertices.length; vertices.push(studioLocal2dVers3d(p, z)); index.set(k, i); }
    return i;
  };
  // Points du plan (anneaux et morceaux), dédoublonnés, pour couper les côtés qui les portent.
  const points = new Map<string, StudioPoint>();
  for (const r of [...anneaux, ...morceaux]) for (const p of r) points.set(`${p.x},${p.y}`, p);
  const tous = [...points.values()];
  /** Côté a → b suivi des points posés strictement dessus, dans l'ordre (b exclu). */
  const coupe = (a: StudioPoint, b: StudioPoint): StudioPoint[] => {
    const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
    if (l2 === 0) return [a];
    const tol = 1e-9 * Math.max(1, Math.sqrt(l2));
    const xMin = Math.min(a.x, b.x) - tol, xMax = Math.max(a.x, b.x) + tol, yMin = Math.min(a.y, b.y) - tol, yMax = Math.max(a.y, b.y) + tol;
    const sur: { p: StudioPoint; t: number }[] = [];
    for (const q of tous) {
      if (q.x < xMin || q.x > xMax || q.y < yMin || q.y > yMax) continue;
      if (Math.abs(dx * (q.y - a.y) - dy * (q.x - a.x)) > tol * Math.sqrt(l2)) continue;
      const t = (dx * (q.x - a.x) + dy * (q.y - a.y)) / l2;
      if (t * Math.sqrt(l2) > tol && (1 - t) * Math.sqrt(l2) > tol) sur.push({ p: q, t });
    }
    return [a, ...sur.sort((u, v) => u.t - v.t).map((s) => s.p)];
  };
  for (const ring of anneaux) {
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const a = ring[i]!, b = ring[(i + 1) % n]!;
      const chaine = [...coupe(a, b), b];
      for (let k = 0; k + 1 < chaine.length; k++) {
        const p = chaine[k]!, q = chaine[k + 1]!;
        triangles.push([sommet(p, zMin), sommet(q, zMin), sommet(q, zMax)], [sommet(p, zMin), sommet(q, zMax), sommet(p, zMax)]);
      }
      edges.push([sommet(a, zMin), sommet(b, zMin)], [sommet(a, zMax), sommet(b, zMax)], [sommet(a, zMin), sommet(a, zMax)]);
    }
  }
  for (const m of morceaux) {
    const poly = m.flatMap((a, i) => coupe(a, m[(i + 1) % m.length]!));
    const n = poly.length;
    if (n === m.length) {
      const bas = poly.map((p) => sommet(p, zMin)), haut = poly.map((p) => sommet(p, zMax));
      for (let i = 1; i < n - 1; i++) triangles.push([bas[0]!, bas[i + 1]!, bas[i]!], [haut[0]!, haut[i]!, haut[i + 1]!]);
      continue;
    }
    const c = { x: poly.reduce((s, p) => s + p.x, 0) / n, y: poly.reduce((s, p) => s + p.y, 0) / n };
    const cb = vertices.length; vertices.push(studioLocal2dVers3d(c, zMin));
    const ch = vertices.length; vertices.push(studioLocal2dVers3d(c, zMax));
    for (let i = 0; i < n; i++) {
      const p = poly[i]!, q = poly[(i + 1) % n]!;
      triangles.push([cb, sommet(q, zMin), sommet(p, zMin)], [ch, sommet(p, zMax), sommet(q, zMax)]);
    }
  }
  return { vertices, triangles, edges };
}

export function wallSurface(a: StudioPoint, b: StudioPoint, zMin: number, zMax: number): Geometrie3d {
  const vertices = [studioLocal2dVers3d(a, zMin), studioLocal2dVers3d(b, zMin), studioLocal2dVers3d(b, zMax), studioLocal2dVers3d(a, zMax)];
  return { vertices, triangles: [[0, 1, 2], [0, 2, 3]], edges: [[0, 1], [1, 2], [2, 3], [3, 0]] };
}

/** Surface verticale le long d'un tracé ouvert discrétisé (arc, polyligne ouverte sans épaisseur). */
export function stripSurface(path: StudioPoint[], zMin: number, zMax: number): Geometrie3d {
  const n = path.length;
  const vertices = [...path.map((p) => studioLocal2dVers3d(p, zMin)), ...path.map((p) => studioLocal2dVers3d(p, zMax))];
  const triangles: [number, number, number][] = [];
  const edges: [number, number][] = [[0, n], [n - 1, 2 * n - 1]];
  for (let i = 0; i < n - 1; i++) {
    triangles.push([i, i + 1, n + i + 1], [i, n + i + 1, n + i]);
    edges.push([i, i + 1], [n + i, n + i + 1]);
  }
  return { vertices, triangles, edges };
}
