/**
 * GDE-L11 (règle 7) : triangulation des surfaces L02 côté serveur, en TypeScript, indépendante de la version de la
 * base. `ST_TriangulatePolygon` exige GEOS 3.11 ; l'image PostGIS de la CI et de docker-compose (16-3.4) embarque GEOS
 * 3.9 et répondait 500. Lit le WKB local (2D, Polygon ou MultiPolygon, ordre NDR ou XDR), découpe chaque polygone en
 * oreilles avec ses trous (formes concaves comprises), puis contrôle le résultat : la somme des aires des triangles égale
 * l'aire du polygone, et aucun triangle ne sort du contour ni n'entre dans un trou. Tout écart rend `null` (refus motivé
 * par l'appelant), jamais un maillage approximatif.
 */
import { triangulerFace } from "@parcours/sandbox-planche-model";

type Point = readonly [number, number];
type Anneau = readonly Point[];
export type Polygone = { readonly exterieur: Anneau; readonly trous: readonly Anneau[] };
export type Surface = { positions: number[]; triangles: number[] };

const WKB_POLYGON = 3, WKB_MULTIPOLYGON = 6, DRAPEAU_SRID = 0x20000000, DRAPEAUX_DIMENSION = 0xc0000000;

/** Polygones d'un WKB 2D (Polygon ou MultiPolygon) ; `null` pour tout autre type, une 3D/M ou un WKB tronqué. */
export function lirePolygonesWkb(hex: string): Polygone[] | null {
  if (!/^(?:[0-9a-f]{2})+$/i.test(hex)) return null;
  const octets = Buffer.from(hex, "hex");
  let pos = 0;
  const lire = <T>(n: number, f: (le: boolean) => T, le: boolean): T => {
    if (pos + n > octets.length) throw new RangeError("WKB tronqué");
    const v = f(le); pos += n; return v;
  };
  const u32 = (le: boolean) => lire(4, l => l ? octets.readUInt32LE(pos) : octets.readUInt32BE(pos), le);
  const f64 = (le: boolean) => lire(8, l => l ? octets.readDoubleLE(pos) : octets.readDoubleBE(pos), le);
  const entete = (): { le: boolean; type: number } => {
    const ordre = lire(1, () => octets[pos]!, true);
    if (ordre !== 0 && ordre !== 1) throw new RangeError("ordre d'octets");
    const le = ordre === 1;
    let type = u32(le);
    if (type & DRAPEAUX_DIMENSION) throw new RangeError("dimension Z/M");
    if (type & DRAPEAU_SRID) { type &= ~DRAPEAU_SRID; u32(le); }
    if (type > 1000) throw new RangeError("dimension Z/M (ISO)");
    return { le, type };
  };
  const polygone = (le: boolean): Polygone => {
    const n = u32(le);
    const anneaux: Point[][] = [];
    for (let i = 0; i < n; i++) {
      const m = u32(le);
      const anneau: Point[] = [];
      for (let j = 0; j < m; j++) anneau.push([f64(le), f64(le)]);
      anneaux.push(anneau);
    }
    if (!anneaux.length) throw new RangeError("polygone vide");
    return { exterieur: anneaux[0]!, trous: anneaux.slice(1) };
  };
  try {
    const { le, type } = entete();
    let resultat: Polygone[];
    if (type === WKB_POLYGON) resultat = [polygone(le)];
    else if (type === WKB_MULTIPOLYGON) {
      const n = u32(le);
      resultat = [];
      for (let i = 0; i < n; i++) {
        const sous = entete();
        if (sous.type !== WKB_POLYGON) return null;
        resultat.push(polygone(sous.le));
      }
    } else return null;
    return pos === octets.length ? resultat : null;
  } catch {
    return null;
  }
}

const ouvert = (a: Anneau): Point[] => {
  const r = [...a];
  const [p, q] = [r[0], r[r.length - 1]];
  if (p && q && p[0] === q[0] && p[1] === q[1]) r.pop();
  return r;
};
const aireSignee = (a: readonly Point[]) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const [x1, y1] = a[i]!, [x2, y2] = a[(i + 1) % a.length]!;
    s += x1 * y2 - x2 * y1;
  }
  return s / 2;
};
/** Point strictement dans un anneau (pair-impair). */
function dansAnneau(p: Point, a: readonly Point[]): boolean {
  let dedans = false;
  for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
    const [xi, yi] = a[i]!, [xj, yj] = a[j]!;
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) dedans = !dedans;
  }
  return dedans;
}

/** Aire d'un polygone : contour moins trous (valeurs absolues). */
export function airePolygone(p: Polygone): number {
  return Math.abs(aireSignee(ouvert(p.exterieur))) - p.trous.reduce((s, t) => s + Math.abs(aireSignee(ouvert(t))), 0);
}

/**
 * Triangule un polygone : positions (x, y) et triplets d'indices. `null` si le découpage échoue, si l'aire des
 * triangles s'écarte de celle du polygone, ou si un triangle sort du contour ou entre dans un trou.
 */
export function triangulerPolygone(p: Polygone): Surface | null {
  const exterieur = ouvert(p.exterieur);
  const trous = p.trous.map(ouvert).filter(t => t.length >= 3);
  if (exterieur.length < 3) return null;
  const tous = [exterieur, ...trous].flat();
  if (tous.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) return null;
  const v = (q: Point) => ({ x: q[0], y: q[1], z: 0 });
  const indices = triangulerFace(exterieur.map(v), trous.map(t => t.map(v)), { x: 0, y: 0, z: 1 }, { strict: true });
  if (!indices.length || indices.length % 3) return null;
  const aire = airePolygone(p);
  if (!(aire > 0)) return null;
  let somme = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [tous[indices[i]!]!, tous[indices[i + 1]!]!, tous[indices[i + 2]!]!];
    const t = Math.abs(aireSignee([a, b, c]));
    somme += t;
    // Centre du triangle : dans le contour, hors des trous ; un triangle hors du contour est refusé.
    const g: Point = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3];
    if (t > 0 && (!dansAnneau(g, exterieur) || trous.some(h => dansAnneau(g, h)))) return null;
  }
  if (Math.abs(somme - aire) > 1e-9 * Math.max(1, aire)) return null;
  return { positions: tous.flatMap(([x, y]) => [x, y]), triangles: indices };
}

/** Surface d'un objet L02 (WKB local) : tous ses polygones, indices décalés ; `null` au moindre échec. */
export function triangulerWkb(hex: string): Surface | null {
  const polygones = lirePolygonesWkb(hex);
  if (!polygones?.length) return null;
  const surface: Surface = { positions: [], triangles: [] };
  for (const p of polygones) {
    const s = triangulerPolygone(p);
    if (!s) return null;
    const decalage = surface.positions.length / 2;
    surface.positions.push(...s.positions);
    surface.triangles.push(...s.triangles.map(i => i + decalage));
  }
  return surface;
}
