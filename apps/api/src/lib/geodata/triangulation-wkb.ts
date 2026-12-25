/**
 * GDE-L11 (règle 7) : triangulation des surfaces L02 côté serveur, en TypeScript, indépendante de la version de la
 * base. `ST_TriangulatePolygon` exige GEOS 3.11 ; l'image PostGIS de la CI et de docker-compose (16-3.4) embarque GEOS
 * 3.9 et répondait 500. Lit le WKB local (2D, Polygon ou MultiPolygon, ordre NDR ou XDR) et découpe chaque polygone
 * avec ses trous par earcut (découpage éprouvé, trous qui touchent le contour ou un autre trou compris). earcut ne
 * signale pas un contour invalide : le résultat est contrôlé ici par la somme des aires des triangles, qui doit égaler
 * l'aire du polygone (contour moins trous) à 1e-9 près. C'est un indice fort, pas une preuve qu'aucun triangle ne
 * déborde : un débord exactement compensé par un manque échapperait au contrôle. Le contrôle reste linéaire (un
 * contrôle par triangle contre tout le contour était quadratique : 9 min au plafond de sommets). Tout écart rend
 * `null` (refus motivé par l'appelant), jamais un maillage approximatif. Les sommets se comptent avant tout calcul.
 */
import earcut from "earcut";

type Point = readonly [number, number];
type Anneau = readonly Point[];
export type Polygone = { readonly exterieur: Anneau; readonly trous: readonly Anneau[] };
export type Surface = { positions: number[]; triangles: number[] };

const WKB_POINT = 1, WKB_LINESTRING = 2, WKB_POLYGON = 3, WKB_MULTIPOINT = 4, WKB_MULTILINESTRING = 5, WKB_MULTIPOLYGON = 6, WKB_COLLECTION = 7;
const DRAPEAU_SRID = 0x20000000, DRAPEAUX_DIMENSION = 0xc0000000;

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

/** Sommets et couples de sommets d'une ligne : `segments` relie deux à deux les rangs de `positions` (x, y à la suite). */
export type Ligne = { positions: number[]; triangles: number[]; segments: number[] };

/**
 * Lignes d'un WKB 2D (LineString, MultiLineString) ou d'une collection de lignes et de points. La coupe d'une voie par la
 * zone peut laisser, en plus de ses tronçons, un point où elle touche le bord : ce point n'a aucune longueur et ne se
 * dessine pas. `null` pour toute surface, une 3D/M ou un WKB tronqué.
 */
export function lireLignesWkb(hex: string): Ligne | null {
  if (!/^(?:[0-9a-f]{2})+$/i.test(hex)) return null;
  const octets = Buffer.from(hex, "hex");
  const ligne: Ligne = { positions: [], triangles: [], segments: [] };
  let pos = 0;
  const u32 = (le: boolean) => { const v = le ? octets.readUInt32LE(pos) : octets.readUInt32BE(pos); pos += 4; return v; };
  const f64 = (le: boolean) => { const v = le ? octets.readDoubleLE(pos) : octets.readDoubleBE(pos); pos += 8; return v; };
  const geometrie = (niveau: number): void => {
    const ordre = octets.readUInt8(pos++);
    if (ordre > 1 || niveau > 3) throw new RangeError("WKB");
    const le = ordre === 1;
    let type = u32(le);
    if (type & DRAPEAUX_DIMENSION) throw new RangeError("dimension Z/M");
    if (type & DRAPEAU_SRID) { type &= ~DRAPEAU_SRID; u32(le); }
    if (type === WKB_POINT) { f64(le); f64(le); return; }
    const n = u32(le);
    if (type === WKB_LINESTRING) {
      const debut = ligne.positions.length / 2;
      for (let i = 0; i < n; i++) {
        ligne.positions.push(f64(le), f64(le));
        if (i) ligne.segments.push(debut + i - 1, debut + i);
      }
    } else if (type === WKB_MULTIPOINT || type === WKB_MULTILINESTRING || type === WKB_COLLECTION) {
      for (let i = 0; i < n; i++) geometrie(niveau + 1);
    } else throw new RangeError("type");
  };
  try {
    geometrie(0);
    return pos === octets.length && ligne.segments.length && ligne.positions.every(Number.isFinite) ? ligne : null;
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
/** Aire d'un polygone : contour moins trous (valeurs absolues). */
export function airePolygone(p: Polygone): number {
  return Math.abs(aireSignee(ouvert(p.exterieur))) - p.trous.reduce((s, t) => s + Math.abs(aireSignee(ouvert(t))), 0);
}

/**
 * Bornes lues AVANT le calcul (relecture E-27 de 10983732, P2-1) : sommets d'un objet et sommets de tous les calques
 * d'une lecture (budget GDE). La borne tient la taille, pas le temps : earcut découpe un contour courant de 20 000
 * sommets en 0,2 s, mais une spirale serrée de 20 000 sommets (200 tours) prend 43 s (mesuré le 22.12). Le temps est
 * tenu par l'échéance du travailleur (triangulation-isolee.ts), hors de toute transaction (relecture de e0905982).
 */
export const SOMMETS_PAR_OBJET = 20_000;

/** Nombre de sommets (anneaux ouverts), lu avant tout calcul pour borner la triangulation. */
export function sommetsDesPolygones(polygones: readonly Polygone[]): number {
  return polygones.reduce((n, p) => n + [p.exterieur, ...p.trous].reduce((m, a) => m + ouvert(a).length, 0), 0);
}

/**
 * `sommetsDesPolygones(lirePolygonesWkb(hex))`, lu sur les en-têtes sans bâtir les contours : le comptage de tout un
 * calque se fait dans l'API, à chaque lecture. `null` exactement quand le WKB n'est pas lisible ou n'a aucun polygone.
 */
export function compterSommetsWkb(hex: string): number | null {
  if (!/^(?:[0-9a-f]{2})+$/i.test(hex)) return null;
  const octets = Buffer.from(hex, "hex");
  let pos = 0, sommets = 0;
  const u32 = (le: boolean) => {
    const v = le ? octets.readUInt32LE(pos) : octets.readUInt32BE(pos);
    pos += 4;
    return v;
  };
  const f64 = (le: boolean, p: number) => (le ? octets.readDoubleLE(p) : octets.readDoubleBE(p));
  const entete = () => {
    const ordre = octets.readUInt8(pos++);
    if (ordre > 1) throw new RangeError("ordre d'octets");
    const le = ordre === 1;
    let type = u32(le);
    if (type & DRAPEAUX_DIMENSION) throw new RangeError("dimension Z/M");
    if (type & DRAPEAU_SRID) { type &= ~DRAPEAU_SRID; u32(le); }
    return { le, type };
  };
  const polygone = (le: boolean) => {
    const anneaux = u32(le);
    if (!anneaux) throw new RangeError("polygone vide");
    for (let i = 0; i < anneaux; i++) {
      const n = u32(le), fin = pos + 16 * n;
      if (fin > octets.length) throw new RangeError("WKB tronqué");
      // Un anneau fermé répète son premier point : il ne compte qu'une fois.
      const ferme = n > 0 && f64(le, pos) === f64(le, fin - 16) && f64(le, pos + 8) === f64(le, fin - 8);
      sommets += ferme ? n - 1 : n;
      pos = fin;
    }
  };
  try {
    const { le, type } = entete();
    if (type === WKB_POLYGON) polygone(le);
    else if (type === WKB_MULTIPOLYGON) {
      const n = u32(le);
      if (!n) return null;
      for (let i = 0; i < n; i++) {
        const sous = entete();
        if (sous.type !== WKB_POLYGON) return null;
        polygone(sous.le);
      }
    } else return null;
    return pos === octets.length ? sommets : null;
  } catch {
    return null;
  }
}

/**
 * Triangule un polygone : positions (x, y) et triplets d'indices. `null` si le découpage échoue, si l'aire des
 * triangles s'écarte de celle du polygone.
 */
export function triangulerPolygone(p: Polygone): Surface | null {
  const exterieur = ouvert(p.exterieur);
  const trous = p.trous.map(ouvert).filter(t => t.length >= 3);
  if (exterieur.length < 3) return null;
  const tous = [exterieur, ...trous].flat();
  if (tous.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) return null;
  // Coordonnées recentrées pour le découpage (précision des grandes coordonnées) ; positions rendues telles quelles.
  const [ox, oy] = exterieur[0]!;
  const plat = tous.flatMap(([x, y]) => [x - ox, y - oy]);
  const debutsTrous: number[] = [];
  let n = exterieur.length;
  for (const t of trous) { debutsTrous.push(n); n += t.length; }
  const indices = earcut(plat, debutsTrous, 2);
  if (!indices.length || indices.length % 3) return null;
  const aire = airePolygone(p);
  if (!(aire > 0)) return null;
  let somme = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [tous[indices[i]!]!, tous[indices[i + 1]!]!, tous[indices[i + 2]!]!];
    somme += Math.abs(aireSignee([a, b, c]));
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
    // Boucles, pas de décomposition : des centaines de milliers d'arguments dépassent la pile.
    for (const v of s.positions) surface.positions.push(v);
    for (const i of s.triangles) surface.triangles.push(i + decalage);
  }
  return surface;
}
