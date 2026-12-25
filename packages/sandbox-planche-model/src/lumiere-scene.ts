/**
 * Lumière des pièces, calculée à la préparation de la scène de présentation (X-357). Pour chaque surface : la lumière du
 * ciel qui l'atteint, celle du soleil renvoyée par les autres surfaces, et leurs rebonds. Le résultat est une image
 * (« carte de lumière ») et une seconde série de coordonnées ; le lecteur la pose sans aucun calcul sur le téléphone.
 *
 * Pur et reproductible : même scène, mêmes réglages, mêmes octets. Aucune mesure photométrique : les couleurs sont celles
 * des matières de la Planche et la lumière celle du lecteur (`eclairageLecteur`). C'est un rendu, pas un calcul d'éclairement.
 */

type V3 = readonly [number, number, number];

/** Triangles d'une primitive posée, dans le repère de la scène (mètres, Y vers le haut). */
export interface SurfaceLumiere {
  readonly positions: ArrayLike<number>;
  readonly indices: ArrayLike<number>;
  /** Couleur diffuse linéaire. */
  readonly couleur: V3;
  /** 1 = opaque ; moins = laisse passer la lumière. */
  readonly opacite: number;
  /** Alentours (relief, voisins) : font de l'ombre et renvoient la lumière, sans rien décider de la finesse des pièces. */
  readonly alentours?: boolean;
}

export interface ReglagesLumiere {
  /** Côté d'une case de lumière, en mètres. */
  readonly pas: number;
  readonly rayons: number;
  readonly rebonds: number;
  readonly ciel: { readonly haut: V3; readonly bas: V3 };
  /** Direction vers le soleil et éclairement perpendiculaire ; `null` = sans soleil. */
  readonly soleil: { readonly vers: V3; readonly eclairement: V3 } | null;
  /** Vues dont l'exposition est à régler (une pièce reçoit bien moins de lumière que la rue). */
  readonly vues?: readonly VueLumiere[];
}

export interface VueLumiere {
  readonly position: V3;
  readonly cible: V3;
  /** Champ vertical, en degrés. */
  readonly champ: number;
}

/** Sommets d'une primitive redécoupée : `origine[k]` = sommet d'origine du sommet k ; `uv` en cases de la carte. */
export interface PieceLumiere {
  readonly origine: Uint32Array;
  readonly indices: Uint32Array;
  readonly uv: Float32Array;
}

export interface CarteLumiere {
  readonly largeur: number;
  readonly hauteur: number;
  /** Éclairement linéaire RVB, ligne du haut en premier. */
  readonly valeurs: Float32Array;
  /** Soleil direct de chaque case, à part : le lecteur le dessine lui-même. */
  readonly soleil: Float32Array;
  readonly pieces: readonly PieceLumiere[];
  readonly cases: number;
  /** Exposition de chaque vue demandée, 1 = extérieur de jour. */
  readonly expositions: readonly number[];
}

/** Luminance moyenne visée dans une pièce, et exposition au-delà de laquelle elle ne suit plus qu'à moitié. */
const LUMINANCE_VISEE = 0.4;
const EXPOSITION_FRANCHE = 16;
/**
 * Exposition retenue pour celle qui donnerait la luminance visée. Un plafond net laissait presque noire une pièce aux matières
 * réelles, qui renvoient bien moins de lumière que des couleurs claires ; à moitié, une cave reste plus sombre qu'un salon.
 */
const expositionRetenue = (voulue: number): number => (voulue <= EXPOSITION_FRANCHE ? Math.max(1, voulue) : Math.sqrt(EXPOSITION_FRANCHE * voulue));
/** Luminance exposée au-delà de laquelle une matière claire vire au blanc, et part de la vue qui a le droit d'y passer. */
const LUMINANCE_CLAIRE = 1.5;
const PART_ECLATANTE = 0.15;
/**
 * Exposition d'une vue, d'après les luminances de ce qu'elle montre. Une vue prise à l'ombre d'un auvent s'expose pour l'ombre ;
 * si le soleil y tient une large place, c'est lui qui la borne, sinon son sol serait blanc. Des taches de soleil ne comptent pas.
 */
export function expositionDeVue(luminances: readonly number[]): number {
  if (!luminances.length) return 1;
  const moyenne = Math.exp(luminances.reduce((s, l) => s + Math.log(l), 0) / luminances.length);
  const forte = [...luminances].sort((a, b) => b - a)[Math.floor(luminances.length * PART_ECLATANTE)]!;
  return Math.max(1, Math.min(expositionRetenue(LUMINANCE_VISEE / moyenne), LUMINANCE_CLAIRE / forte));
}
/**
 * Part de la couleur d'une surface gardée dans la lumière qu'elle renvoie. Dans une pièce, l'œil corrige la teinte de la
 * lumière ambiante ; un écran ne le fait pas, et un parquet y rendrait les murs orangés. La couleur choisie prime.
 */
const COULEUR_RENVOYEE = 0.35;
/** Largeur de la carte : au-delà, elle ne tient plus sur un téléphone ; elle s'allonge alors en hauteur, refusée au même plafond. */
const COTE_CARTE_MAX = 2048;
/** Cases visées : environ une minute de calcul sur un fil, un quart de minute sur quatre. */
const CASES_VISEES = 60_000;
/** Cases laissées en plus aux alentours, tous ensemble : les leurs sont aussi larges qu'il le faut. */
const CASES_ALENTOURS = 10_000;
/** Bâtiment seul ; toutes les surfaces s'il n'y en a pas. */
const batiment = (l: readonly SurfaceLumiere[]) => (l.some((s) => !s.alentours) ? l.filter((s) => !s.alentours) : l);
const COS_PLAN = Math.cos((20 * Math.PI) / 180);

/** Trop de surfaces pour une carte de lumière : la scène garde l'éclairage du lecteur. */
export class SceneTropGrande extends Error {
  constructor() {
    super("trop-grande");
  }
}

/** Côté de case (m) : 25 cm pour une maison, plus large quand le bâtiment grandit, pour garder le même temps de calcul. Les alentours n'y comptent pas. */
export const pasDeLumiere = (surfaces: readonly SurfaceLumiere[]): number => Math.max(0.25, Math.sqrt(aireDe(batiment(surfaces)) / CASES_VISEES));

function aireDe(surfaces: readonly SurfaceLumiere[]): number {
  let aire = 0;
  for (const { positions: p, indices } of surfaces)
    for (let i = 0; i + 2 < indices.length; i += 3) {
      const [a, b, c] = [3 * indices[i]!, 3 * indices[i + 1]!, 3 * indices[i + 2]!];
      const u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!), v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!);
      aire += Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2;
    }
  return aire;
}

/** Découpe une primitive en nappes presque planes (triangles voisins par une arête, normales à moins de 20° de la première). */
function nappes(p: ArrayLike<number>, idx: ArrayLike<number>): { readonly tri: number[]; readonly n: V3 }[] {
  const nt = idx.length / 3;
  const cle = new Map<string, number>();
  const s = new Uint32Array(p.length / 3);
  for (let i = 0; i < s.length; i++) {
    const c = `${Math.round(p[3 * i]! * 1e4)},${Math.round(p[3 * i + 1]! * 1e4)},${Math.round(p[3 * i + 2]! * 1e4)}`;
    let k = cle.get(c);
    if (k === undefined) cle.set(c, (k = cle.size));
    s[i] = k;
  }
  const normales: V3[] = [];
  const aires: number[] = [];
  const aretes = new Map<number, number[]>();
  const N = cle.size;
  for (let t = 0; t < nt; t++) {
    const [a, b, c] = [idx[3 * t]!, idx[3 * t + 1]!, idx[3 * t + 2]!];
    const u = [p[3 * b]! - p[3 * a]!, p[3 * b + 1]! - p[3 * a + 1]!, p[3 * b + 2]! - p[3 * a + 2]!];
    const v = [p[3 * c]! - p[3 * a]!, p[3 * c + 1]! - p[3 * a + 1]!, p[3 * c + 2]! - p[3 * a + 2]!];
    const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    const l = Math.hypot(n[0]!, n[1]!, n[2]!);
    aires.push(l / 2);
    normales.push(l > 0 ? [n[0]! / l, n[1]! / l, n[2]! / l] : [0, 0, 0]);
    for (const [x, y] of [[a, b], [b, c], [c, a]] as const) {
      const [i, j] = [s[x]!, s[y]!];
      const k = i < j ? i * N + j : j * N + i;
      const l2 = aretes.get(k);
      if (l2) l2.push(t);
      else aretes.set(k, [t]);
    }
  }
  const pris = new Uint8Array(nt);
  const r: { tri: number[]; n: V3 }[] = [];
  // Le plus grand triangle d'abord : sa normale est la plus sûre.
  const ordre = Array.from({ length: nt }, (_, i) => i).sort((a, b) => aires[b]! - aires[a]! || a - b);
  for (const g of ordre) {
    if (pris[g]) continue;
    pris[g] = 1;
    const n = normales[g]!;
    const tri = [g];
    for (let q = 0; q < tri.length; q++) {
      const t = tri[q]!;
      for (let e = 0; e < 3; e++) {
        const [i, j] = [s[idx[3 * t + e]!]!, s[idx[3 * t + ((e + 1) % 3)]!]!];
        for (const v of aretes.get(i < j ? i * N + j : j * N + i)!) {
          if (pris[v]) continue;
          const m = normales[v]!;
          if (aires[v]! > 0 && m[0] * n[0] + m[1] * n[1] + m[2] * n[2] < COS_PLAN) continue;
          pris[v] = 1;
          tri.push(v);
        }
      }
    }
    r.push({ tri, n });
  }
  return r;
}

interface Nappe {
  readonly surface: number;
  readonly tri: readonly number[];
  readonly n: V3;
  readonly u: V3;
  readonly v: V3;
  readonly min: readonly [number, number];
  readonly taille: readonly [number, number];
  readonly nx: number;
  readonly ny: number;
  x: number;
  y: number;
}

/** Axes d'une nappe : le premier suit sa plus longue arête, les cases s'alignent sur les murs. */
function poserNappe(surface: number, s: SurfaceLumiere, tri: readonly number[], n: V3, pas: number): Nappe {
  const p = s.positions, idx = s.indices;
  let u: V3 = Math.abs(n[1]) < 0.9 ? [n[2], 0, -n[0]] : [1, 0, 0];
  let max = 0;
  for (const t of tri)
    for (let e = 0; e < 3; e++) {
      const a = idx[3 * t + e]!, b = idx[3 * t + ((e + 1) % 3)]!;
      const d = [p[3 * b]! - p[3 * a]!, p[3 * b + 1]! - p[3 * a + 1]!, p[3 * b + 2]! - p[3 * a + 2]!];
      const h = d[0]! * n[0] + d[1]! * n[1] + d[2]! * n[2];
      const q: V3 = [d[0]! - h * n[0], d[1]! - h * n[1], d[2]! - h * n[2]];
      const l = Math.hypot(...q);
      if (l > max + 1e-6) {
        max = l;
        u = q;
      }
    }
  const l = Math.hypot(...u) || 1;
  u = [u[0] / l, u[1] / l, u[2] / l];
  const v: V3 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  const min: [number, number] = [Infinity, Infinity], mx = [-Infinity, -Infinity];
  for (const t of tri)
    for (let e = 0; e < 3; e++) {
      const i = 3 * idx[3 * t + e]!;
      const a = p[i]! * u[0] + p[i + 1]! * u[1] + p[i + 2]! * u[2], b = p[i]! * v[0] + p[i + 1]! * v[1] + p[i + 2]! * v[2];
      min[0] = Math.min(min[0], a);
      min[1] = Math.min(min[1], b);
      mx[0] = Math.max(mx[0]!, a);
      mx[1] = Math.max(mx[1]!, b);
    }
  const taille: [number, number] = [mx[0]! - min[0], mx[1]! - min[1]];
  const cases = (d: number) => Math.max(2, Math.min(1024, Math.ceil(d / pas) + 1));
  return { surface, tri, n, u, v, min, taille, nx: cases(taille[0]), ny: cases(taille[1]), x: 0, y: 0 };
}

/** Rangement par étagères, les plus hautes d'abord ; rend la hauteur occupée. */
function ranger(l: Nappe[], largeur: number): number {
  let x = 0, y = 0, h = 0;
  for (const c of [...l].sort((a, b) => b.ny - a.ny || b.nx - a.nx || a.surface - b.surface)) {
    if (x + c.nx > largeur) {
      x = 0;
      y += h;
      h = 0;
    }
    c.x = x;
    c.y = y;
    x += c.nx;
    h = Math.max(h, c.ny);
  }
  return y + h;
}

/** Hiérarchie de boîtes sur les triangles : premier obstacle d'un rayon. */
class Obstacles {
  readonly tri: Float64Array; // sommet, arête 1, arête 2
  private readonly boites: Float64Array;
  private readonly noeuds: Int32Array; // [droite ou premier, nombre (0 = nœud)]
  private readonly ordre: Uint32Array;
  private readonly pile = new Int32Array(128);
  t = 0;
  u = 0;
  v = 0;
  constructor(sommets: Float64Array) {
    const n = sommets.length / 9;
    this.tri = new Float64Array(n * 9);
    const mn = new Float64Array(n * 3), mx = new Float64Array(n * 3);
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 3; k++) {
        const a = sommets[9 * i + k]!, b = sommets[9 * i + 3 + k]!, c = sommets[9 * i + 6 + k]!;
        this.tri[9 * i + k] = a;
        this.tri[9 * i + 3 + k] = b - a;
        this.tri[9 * i + 6 + k] = c - a;
        mn[3 * i + k] = Math.min(a, b, c) - 1e-6;
        mx[3 * i + k] = Math.max(a, b, c) + 1e-6;
      }
    this.ordre = Uint32Array.from({ length: n }, (_, i) => i);
    const boites: number[] = [], noeuds: number[] = [];
    const batir = (de: number, a: number): number => {
      const id = noeuds.length / 2;
      noeuds.push(0, 0);
      const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], c = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (let i = de; i < a; i++)
        for (let k = 0; k < 3; k++) {
          const t = 3 * this.ordre[i]! + k;
          b[k] = Math.min(b[k]!, mn[t]!);
          b[k + 3] = Math.max(b[k + 3]!, mx[t]!);
          const m = mn[t]! + mx[t]!;
          c[k] = Math.min(c[k]!, m);
          c[k + 3] = Math.max(c[k + 3]!, m);
        }
      boites.push(...b);
      const feuille = () => {
        noeuds[2 * id] = de;
        noeuds[2 * id + 1] = a - de;
        return id;
      };
      if (a - de <= 2) return feuille();
      // Meilleure coupe parmi 12 tranches par axe (surface des boîtes × nombre de triangles).
      let cout = Infinity, axe = 0, coupe = 0;
      const B = 12;
      for (let k = 0; k < 3; k++) {
        const e = c[k + 3]! - c[k]!;
        if (e < 1e-9) continue;
        const nb = new Uint32Array(B), bb = Array.from({ length: B }, () => [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
        for (let i = de; i < a; i++) {
          const t = 3 * this.ordre[i]!;
          const q = Math.min(B - 1, Math.floor(((mn[t + k]! + mx[t + k]! - c[k]!) / e) * B));
          nb[q]!++;
          const z = bb[q]!;
          for (let j = 0; j < 3; j++) {
            z[j] = Math.min(z[j]!, mn[t + j]!);
            z[j + 3] = Math.max(z[j + 3]!, mx[t + j]!);
          }
        }
        const balayer = (l: number[]) => {
          const z = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
          let m = 0;
          return l.map((q) => {
            m += nb[q]!;
            for (let j = 0; j < 3; j++) {
              z[j] = Math.min(z[j]!, bb[q]![j]!);
              z[j + 3] = Math.max(z[j + 3]!, bb[q]![j + 3]!);
            }
            if (!m) return 0;
            const [x, y, w] = [z[3]! - z[0]!, z[4]! - z[1]!, z[5]! - z[2]!];
            return m * (x * y + y * w + w * x);
          });
        };
        const g = balayer(Array.from({ length: B }, (_, i) => i)), d = balayer(Array.from({ length: B }, (_, i) => B - 1 - i));
        for (let q = 0; q < B - 1; q++) {
          const w = g[q]! + d[B - 2 - q]!;
          if (g[q]! > 0 && d[B - 2 - q]! > 0 && w < cout) {
            cout = w;
            axe = k;
            coupe = c[k]! + (e * (q + 1)) / B;
          }
        }
      }
      let m = de;
      if (cout < Infinity)
        for (let i = de; i < a; i++) {
          const t = this.ordre[i]!;
          if (mn[3 * t + axe]! + mx[3 * t + axe]! < coupe) {
            this.ordre[i] = this.ordre[m]!;
            this.ordre[m++] = t;
          }
        }
      if (m === de || m === a) {
        if (a - de <= 8) return feuille();
        m = (de + a) >> 1;
      }
      batir(de, m);
      noeuds[2 * id] = batir(m, a);
      return id;
    };
    if (n) batir(0, n);
    this.boites = Float64Array.from(boites);
    this.noeuds = Int32Array.from(noeuds);
  }
  /** Premier triangle touché avant `max` ; −1 sinon. `un` : le premier trouvé suffit. */
  toucher(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, un: boolean): number {
    const { boites: b, noeuds: nd, ordre, tri, pile } = this;
    if (!nd.length) return -1;
    const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz;
    let r = -1, sp = 0, id = 0;
    for (;;) {
      const nb = nd[2 * id + 1]!;
      if (nb > 0) {
        const de = nd[2 * id]!;
        for (let i = de; i < de + nb; i++) {
          const t = ordre[i]!, q = 9 * t;
          const ax = tri[q + 3]!, ay = tri[q + 4]!, az = tri[q + 5]!, bx = tri[q + 6]!, by = tri[q + 7]!, bz = tri[q + 8]!;
          const px = dy * bz - dz * by, py = dz * bx - dx * bz, pz = dx * by - dy * bx;
          const det = ax * px + ay * py + az * pz;
          if (det > -1e-14 && det < 1e-14) continue;
          const inv = 1 / det;
          const sx = ox - tri[q]!, sy = oy - tri[q + 1]!, sz = oz - tri[q + 2]!;
          const u = (sx * px + sy * py + sz * pz) * inv;
          if (u < 0 || u > 1) continue;
          const wx = sy * az - sz * ay, wy = sz * ax - sx * az, wz = sx * ay - sy * ax;
          const v = (dx * wx + dy * wy + dz * wz) * inv;
          if (v < 0 || u + v > 1) continue;
          const d = (bx * wx + by * wy + bz * wz) * inv;
          if (d <= 1e-7 || d >= max) continue;
          max = d;
          r = t;
          this.t = d;
          this.u = u;
          this.v = v;
          if (un) return r;
        }
        if (!sp) return r;
        id = pile[--sp]!;
        continue;
      }
      // Entrée dans chacune des deux boîtes : la plus proche d'abord.
      const g = id + 1, d = nd[2 * id]!;
      const eg = entree(b, 6 * g, ox, oy, oz, ix, iy, iz, max), ed = entree(b, 6 * d, ox, oy, oz, ix, iy, iz, max);
      if (eg < Infinity && ed < Infinity) {
        if (eg <= ed) {
          pile[sp++] = d;
          id = g;
        } else {
          pile[sp++] = g;
          id = d;
        }
      } else if (eg < Infinity) id = g;
      else if (ed < Infinity) id = d;
      else {
        if (!sp) return r;
        id = pile[--sp]!;
      }
    }
  }
}

function entree(b: Float64Array, q: number, ox: number, oy: number, oz: number, ix: number, iy: number, iz: number, max: number): number {
  const a = (b[q]! - ox) * ix, z = (b[q + 3]! - ox) * ix;
  const c = (b[q + 1]! - oy) * iy, d = (b[q + 4]! - oy) * iy;
  const e = (b[q + 2]! - oz) * iz, f = (b[q + 5]! - oz) * iz;
  let de = a < z ? a : z, fin = a < z ? z : a;
  if (c < d) {
    if (c > de) de = c;
    if (d < fin) fin = d;
  } else {
    if (d > de) de = d;
    if (c < fin) fin = c;
  }
  if (e < f) {
    if (e > de) de = e;
    if (f < fin) fin = f;
  } else {
    if (f > de) de = f;
    if (e < fin) fin = e;
  }
  return fin >= (de > 0 ? de : 0) && de < max ? de : Infinity;
}

/** Point du triangle (2D) le plus proche de (x, y). */
function plusProche(x: number, y: number, t: readonly number[]): readonly [number, number, number] {
  const [ax, ay, bx, by, cx, cy] = t as [number, number, number, number, number, number];
  const d1 = (bx - ax) * (y - ay) - (by - ay) * (x - ax), d2 = (cx - bx) * (y - by) - (cy - by) * (x - bx), d3 = (ax - cx) * (y - cy) - (ay - cy) * (x - cx);
  if ((d1 >= 0 && d2 >= 0 && d3 >= 0) || (d1 <= 0 && d2 <= 0 && d3 <= 0)) return [x, y, 0];
  let r: [number, number, number] = [ax, ay, Infinity];
  for (const [px, py, qx, qy] of [[ax, ay, bx, by], [bx, by, cx, cy], [cx, cy, ax, ay]] as const) {
    const l = (qx - px) ** 2 + (qy - py) ** 2;
    const k = l > 0 ? Math.min(1, Math.max(0, ((x - px) * (qx - px) + (y - py) * (qy - py)) / l)) : 0;
    const u = px + k * (qx - px), v = py + k * (qy - py), d = (x - u) ** 2 + (y - v) ** 2;
    if (d < r[2]) r = [u, v, d];
  }
  return r;
}

/** Suite de Hammersley, en directions pondérées par le cosinus autour de l'axe z. */
function directions(n: number): Float64Array {
  const r = new Float64Array(3 * n);
  for (let i = 0; i < n; i++) {
    let b = i, v = 0;
    for (let k = 0.5; b; b >>= 1, k /= 2) if (b & 1) v += k;
    const u = (i + 0.5) / n, s = Math.sqrt(u), a = 2 * Math.PI * v;
    r.set([s * Math.cos(a), s * Math.sin(a), Math.sqrt(1 - u)], 3 * i);
  }
  return r;
}

/** Direction horizontale dominante des arêtes, modulo un quart de tour : les boîtes alignées sur les murs trient mieux les rayons. */
function orientation(surfaces: readonly SurfaceLumiere[]): number {
  let c = 0, s = 0;
  for (const { positions: p, indices } of surfaces)
    for (let i = 0; i < indices.length; i++) {
      const a = 3 * indices[i]!, b = 3 * indices[i % 3 === 2 ? i - 2 : i + 1]!;
      const x = p[b]! - p[a]!, z = p[b + 2]! - p[a + 2]!, l = Math.hypot(x, z);
      if (l < 1e-6) continue;
      const t = 4 * Math.atan2(z, x);
      c += l * Math.cos(t);
      s += l * Math.sin(t);
    }
  return Math.atan2(s, c) / 4;
}

/**
 * Calcul découpé : `direct` et `passe` traitent les cases [de, a[ et peuvent se répartir entre plusieurs fils, à condition
 * que chacun garde ses cases d'une passe à l'autre ; `reunir` complète une passe entière, `terminer` rend la carte.
 */
export interface CalculLumiere {
  readonly cases: number;
  readonly passes: number;
  direct(de: number, a: number): Float32Array;
  passe(n: number, avant: Float32Array, soleil: Float32Array, de: number, a: number): Float32Array;
  reunir(valeurs: Float32Array): void;
  terminer(valeurs: Float32Array, soleil: Float32Array): CarteLumiere;
}

/** Lumière de chaque surface, d'un seul tenant. `avancer` reçoit la part faite, de 0 à 1. */
export function calculerLumiere(posees: readonly SurfaceLumiere[], reglages: ReglagesLumiere, avancer?: (part: number) => void): CarteLumiere {
  const c = preparerLumiere(posees, reglages);
  const soleil = c.direct(0, c.cases);
  c.reunir(soleil);
  let avant: Float32Array = new Float32Array(3 * c.cases);
  for (let n = 0; n < c.passes; n++) {
    avant = c.passe(n, avant, soleil, 0, c.cases);
    c.reunir(avant);
    avancer?.((n + 1) / c.passes);
  }
  return c.terminer(avant, soleil);
}

export function preparerLumiere(posees: readonly SurfaceLumiere[], reglages: ReglagesLumiere): CalculLumiere {
  // 0. Le calcul se fait dans le repère du bâtiment ; le résultat n'en dépend pas (le ciel ne change pas autour de la verticale).
  const angle = orientation(batiment(posees)), ca0 = Math.cos(angle), sa0 = Math.sin(angle);
  const surfaces = posees.map((s) => {
    const q = Float64Array.from(s.positions);
    for (let i = 0; i < q.length; i += 3) {
      const x = q[i]!, z = q[i + 2]!;
      q[i] = x * ca0 + z * sa0;
      q[i + 2] = z * ca0 - x * sa0;
    }
    const gris = 0.2126 * s.couleur[0] + 0.7152 * s.couleur[1] + 0.0722 * s.couleur[2];
    const couleur = s.couleur.map((x) => gris + COULEUR_RENVOYEE * (x - gris)) as unknown as V3;
    return { ...s, couleur, positions: q };
  });
  const so = reglages.soleil;
  const o: ReglagesLumiere = { ...reglages, soleil: so && { ...so, vers: [so.vers[0] * ca0 + so.vers[2] * sa0, so.vers[1], so.vers[2] * ca0 - so.vers[0] * sa0] } };
  // 1. Nappes et rangement.
  const cartes: Nappe[] = [];
  const pasAlentours = Math.max(o.pas, Math.sqrt(aireDe(posees.filter((s) => s.alentours)) / CASES_ALENTOURS));
  surfaces.forEach((s, k) => {
    for (const x of nappes(s.positions, s.indices)) cartes.push(poserNappe(k, s, x.tri, x.n, s.alentours ? pasAlentours : o.pas));
  });
  const cases = cartes.reduce((a, c) => a + c.nx * c.ny, 0);
  const largeur = Math.max(4, ...cartes.map((c) => c.nx), Math.min(COTE_CARTE_MAX, Math.ceil(Math.sqrt(cases * 1.08) / 4) * 4));
  const hauteur = Math.max(4, Math.ceil(ranger(cartes, largeur) / 4) * 4);
  if (hauteur > COTE_CARTE_MAX) throw new SceneTropGrande();
  // 2. Triangles et leurs coordonnées dans la carte.
  const total = surfaces.reduce((a, s) => a + s.indices.length / 3, 0);
  const sommets = new Float64Array(9 * total), uvTri = new Float32Array(6 * total), surfaceDe = new Uint32Array(total), normale = new Float64Array(3 * total);
  const pieces = surfaces.map(() => ({ origine: [] as number[], indices: [] as number[], uv: [] as number[] }));
  const enCases = (c: Nappe, x: number, y: number, z: number): readonly [number, number] => [
    c.x + 0.5 + (c.taille[0] > 0 ? ((x * c.u[0] + y * c.u[1] + z * c.u[2] - c.min[0]) / c.taille[0]) * (c.nx - 1) : 0),
    c.y + 0.5 + (c.taille[1] > 0 ? ((x * c.v[0] + y * c.v[1] + z * c.v[2] - c.min[1]) / c.taille[1]) * (c.ny - 1) : 0),
  ];
  let nt = 0;
  for (const c of cartes) {
    const { positions: p, indices } = surfaces[c.surface]!;
    const piece = pieces[c.surface]!;
    const deja = new Map<number, number>();
    for (const t of c.tri) {
      for (let e = 0; e < 3; e++) {
        const i = indices[3 * t + e]!;
        const uv = enCases(c, p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!);
        let k = deja.get(i);
        if (k === undefined) {
          deja.set(i, (k = piece.origine.length));
          piece.origine.push(i);
          piece.uv.push(...uv);
        }
        piece.indices.push(k);
        for (let a = 0; a < 3; a++) sommets[9 * nt + 3 * e + a] = p[3 * i + a]!;
        uvTri.set(uv, 6 * nt + 2 * e);
      }
      surfaceDe[nt] = c.surface;
      normale.set(c.n, 3 * nt);
      nt++;
    }
  }
  const monde = new Obstacles(sommets);
  // 3. Point et normale de chaque case (le point le plus proche de la nappe, à peine rentré du bord).
  const N = largeur * hauteur;
  const point = new Float64Array(3 * N), carteDe = new Int32Array(N).fill(-1), couverte = new Uint8Array(N);
  cartes.forEach((c, k) => {
    const { positions: p, indices } = surfaces[c.surface]!;
    const tris = c.tri.map((t) => [0, 1, 2].flatMap((e) => {
      const i = 3 * indices[3 * t + e]!;
      return [p[i]! * c.u[0] + p[i + 1]! * c.u[1] + p[i + 2]! * c.u[2], p[i]! * c.v[0] + p[i + 1]! * c.v[1] + p[i + 2]! * c.v[2]];
    }));
    const i0 = 3 * indices[3 * c.tri[0]!]!;
    const h = p[i0]! * c.n[0] + p[i0 + 1]! * c.n[1] + p[i0 + 2]! * c.n[2];
    const pasX = c.taille[0] / (c.nx - 1), pasY = c.taille[1] / (c.ny - 1);
    const rx = Math.min(0.25 * pasX, 0.02), ry = Math.min(0.25 * pasY, 0.02);
    for (let y = 0; y < c.ny; y++)
      for (let x = 0; x < c.nx; x++) {
        const a = Math.min(c.taille[0] - rx, Math.max(rx, x * pasX)) + c.min[0], b = Math.min(c.taille[1] - ry, Math.max(ry, y * pasY)) + c.min[1];
        let m: readonly [number, number, number] = [a, b, Infinity];
        for (const t of tris) {
          const q = plusProche(a, b, t);
          if (q[2] < m[2]) m = q;
          if (!q[2]) break;
        }
        const i = (c.y + y) * largeur + c.x + x;
        carteDe[i] = k;
        // Au-delà d'une case de la nappe, la valeur n'est jamais lue : elle vient des voisines.
        if (m[2] > pasX * pasX + pasY * pasY) continue;
        couverte[i] = 1;
        for (let j = 0; j < 3; j++) point[3 * i + j] = m[0] * c.u[j]! + m[1] * c.v[j]! + (h + 0.004) * c.n[j]!;
      }
  });
  // 4. Soleil direct de chaque case, puis rebonds : chaque passe lit la lumière de la précédente là où le rayon arrive.
  const S = o.soleil;
  /** Part de lumière venue d'une direction, à travers les surfaces translucides. */
  const passage = (x: number, y: number, z: number, d: V3): number => {
    let part = 1;
    for (let n = 0; n < 8; n++) {
      const t = monde.toucher(x, y, z, d[0], d[1], d[2], Infinity, false);
      if (t < 0) return part;
      part *= 1 - surfaces[surfaceDe[t]!]!.opacite;
      if (part < 0.01) return 0;
      const q = monde.t + 1e-4;
      x += d[0] * q;
      y += d[1] * q;
      z += d[2] * q;
    }
    return 0;
  };
  /** Case de la carte où le dernier rayon est arrivé. */
  const caseTouchee = (t: number): number => {
    const f = 1 - monde.u - monde.v;
    const cx = Math.min(largeur - 1, Math.floor(uvTri[6 * t]! * f + uvTri[6 * t + 2]! * monde.u + uvTri[6 * t + 4]! * monde.v));
    const cy = Math.min(hauteur - 1, Math.floor(uvTri[6 * t + 1]! * f + uvTri[6 * t + 3]! * monde.u + uvTri[6 * t + 5]! * monde.v));
    return cy * largeur + cx;
  };
  // Case prise dans un autre volume (sol sous un mur) : jamais vue, elle prendra la valeur de ses voisines.
  const cachee = new Uint8Array(N);
  const direct = (de: number, a: number): Float32Array => {
    const r = new Float32Array(3 * (a - de));
    for (let i = de; i < a; i++) {
      if (!couverte[i]) {
        r[3 * (i - de)] = -1;
        continue;
      }
      if (!S) continue;
      const n = cartes[carteDe[i]!]!.n;
      const cos = n[0] * S.vers[0] + n[1] * S.vers[1] + n[2] * S.vers[2];
      if (cos <= 0) continue;
      const v = passage(point[3 * i]!, point[3 * i + 1]!, point[3 * i + 2]!, S.vers) * cos;
      for (let k = 0; k < 3; k++) r[3 * (i - de) + k] = S.eclairement[k]! * v;
    }
    return r;
  };
  const passe = (numero: number, avant: Float32Array, soleil: Float32Array, de: number, a: number): Float32Array => {
    const apres = new Float32Array(3 * (a - de));
    const nr = numero === o.rebonds - 1 ? o.rayons : Math.max(16, o.rayons >> 2);
    const dirs = directions(nr);
    for (let i = de; i < a; i++) {
      const s0 = 3 * (i - de);
      if (!couverte[i] || cachee[i]) {
        apres[s0] = -1;
        continue;
      }
      const { n, u, v } = cartes[carteDe[i]!]!;
      // Tour propre à chaque case, pour que les cases voisines ne partagent pas les mêmes erreurs.
      const w0 = ((Math.imul(i + 1, 2654435761) >>> 0) / 4294967296) * 2 * Math.PI, ca = Math.cos(w0), sa = Math.sin(w0);
      let r = 0, g = 0, b = 0, dedans = 0;
      for (let j = 0; j < nr; j++) {
        // Seize rayons, presque tous arrêtés de l'intérieur d'un volume : inutile de continuer.
        if (numero === 0 && j === 16 && dedans > 6) break;
        const lx = dirs[3 * j]! * ca - dirs[3 * j + 1]! * sa, ly = dirs[3 * j]! * sa + dirs[3 * j + 1]! * ca, lz = dirs[3 * j + 2]!;
        const dx = u[0] * lx + v[0] * ly + n[0] * lz, dy = u[1] * lx + v[1] * ly + n[1] * lz, dz = u[2] * lx + v[2] * ly + n[2] * lz;
        let x = point[3 * i]!, y = point[3 * i + 1]!, z = point[3 * i + 2]!, part = 1;
        for (let saut = 0; saut < 6; saut++) {
          const t = monde.toucher(x, y, z, dx, dy, dz, Infinity, false);
          if (t < 0) {
            const k = 0.5 * dy + 0.5;
            r += part * (o.ciel.bas[0] + (o.ciel.haut[0] - o.ciel.bas[0]) * k);
            g += part * (o.ciel.bas[1] + (o.ciel.haut[1] - o.ciel.bas[1]) * k);
            b += part * (o.ciel.bas[2] + (o.ciel.haut[2] - o.ciel.bas[2]) * k);
            break;
          }
          const s = surfaces[surfaceDe[t]!]!;
          const dos = normale[3 * t]! * dx + normale[3 * t + 1]! * dy + normale[3 * t + 2]! * dz > 0;
          if (dos && saut === 0 && s.opacite === 1 && monde.t < 2) dedans++;
          if (!dos) {
            const q = 3 * caseTouchee(t), w = part * s.opacite;
            r += w * s.couleur[0] * (avant[q]! + soleil[q]!);
            g += w * s.couleur[1] * (avant[q + 1]! + soleil[q + 1]!);
            b += w * s.couleur[2] * (avant[q + 2]! + soleil[q + 2]!);
          }
          part *= 1 - s.opacite;
          if (part < 0.02) break;
          const l = monde.t + 1e-4;
          x += dx * l;
          y += dy * l;
          z += dz * l;
        }
      }
      if (numero === 0 && dedans > 6 && dedans > 0.4 * Math.min(nr, 16)) {
        cachee[i] = 1;
        apres[s0] = -1;
        continue;
      }
      apres[s0] = r / nr;
      apres[s0 + 1] = g / nr;
      apres[s0 + 2] = b / nr;
    }
    return apres;
  };
  /** Exposition d'une vue : la luminance moyenne (géométrique) de ce qu'elle montre, ciel exclu, ramenée à celle du dehors. */
  const exposer = (vue: VueLumiere, valeurs: Float32Array, soleil: Float32Array): number => {
    const tourner = (q: V3): V3 => [q[0] * ca0 + q[2] * sa0, q[1], q[2] * ca0 - q[0] * sa0];
    const p = tourner(vue.position), c = tourner(vue.cible);
    const lf = Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]) || 1;
    const f: V3 = [(c[0] - p[0]) / lf, (c[1] - p[1]) / lf, (c[2] - p[2]) / lf];
    const ld = Math.hypot(f[2], f[0]) || 1, d: V3 = [-f[2] / ld, 0, f[0] / ld];
    const h: V3 = [d[1] * f[2] - d[2] * f[1], d[2] * f[0] - d[0] * f[2], d[0] * f[1] - d[1] * f[0]];
    const k = Math.tan((vue.champ * Math.PI) / 360);
    const vues: number[] = [];
    for (let i = 0; i < 24; i++)
      for (let j = 0; j < 24; j++) {
        const a = k * ((i + 0.5) / 12 - 1), b = k * ((j + 0.5) / 12 - 1);
        const t = monde.toucher(p[0], p[1], p[2], f[0] + a * d[0] + b * h[0], f[1] + a * d[1] + b * h[1], f[2] + a * d[2] + b * h[2], Infinity, false);
        if (t < 0) continue;
        const s = surfaces[surfaceDe[t]!]!, q = 3 * caseTouchee(t);
        const l = [0.2126, 0.7152, 0.0722].reduce((z, m, e) => z + m * Math.max(0.05, s.couleur[e]!) * (valeurs[q + e]! + soleil[q + e]!), 0) / Math.PI;
        vues.push(Math.max(1e-4, l));
      }
    return expositionDeVue(vues);
  };
  /** Nappes entièrement enfouies, relevées à chaque réunion : `terminer` suit `reunir` sur le même fil. */
  let cachees: ReadonlySet<Nappe> = new Set();
  return {
    cases: N,
    passes: o.rebonds,
    direct,
    passe,
    reunir: (v) => {
      cachees = completer(v, cartes, largeur);
    },
    terminer: (valeurs, soleil) => {
      lisser(valeurs, cartes, largeur, 1);
      lisser(valeurs, cartes, largeur, 2);
      eclairerCachees(valeurs, cartes, cachees, largeur, couverte, point);
      // Les cases hors de toute nappe portent encore leur marque « jamais vue ».
      for (let i = 0; i < valeurs.length; i++) if (valeurs[i]! < 0) valeurs[i] = 0;
      return {
        largeur,
        hauteur,
        valeurs,
        soleil,
        cases,
        expositions: (o.vues ?? []).map((v) => exposer(v, valeurs, soleil)),
        pieces: pieces.map((p) => ({ origine: Uint32Array.from(p.origine), indices: Uint32Array.from(p.indices), uv: Float32Array.from(p.uv) })),
      };
    },
  };
}

/**
 * Remplit les cases jamais vues (−1) par la moyenne de leurs voisines, de proche en proche, sans sortir de la nappe. Rend
 * les nappes dont aucune case n'est vue.
 */
function completer(v: Float32Array, cartes: readonly Nappe[], largeur: number): ReadonlySet<Nappe> {
  const cachees = new Set<Nappe>();
  for (const c of cartes) {
    let reste: number[] = [];
    const vide = new Set<number>();
    for (let y = 0; y < c.ny; y++)
      for (let x = 0; x < c.nx; x++) {
        const i = (c.y + y) * largeur + c.x + x;
        if (v[3 * i]! < 0) {
          reste.push(i);
          vide.add(i);
        }
      }
    if (reste.length === c.nx * c.ny) {
      for (const i of reste) v.fill(0, 3 * i, 3 * i + 3);
      cachees.add(c);
      continue;
    }
    while (reste.length) {
      const suite: number[] = [], faits: [number, number, number, number][] = [];
      for (const i of reste) {
        const x = (i % largeur) - c.x, y = Math.floor(i / largeur) - c.y;
        let n = 0, r = 0, g = 0, b = 0;
        for (const [a, d] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          if (x + a < 0 || x + a >= c.nx || y + d < 0 || y + d >= c.ny) continue;
          const j = i + a + d * largeur;
          if (vide.has(j)) continue;
          n++;
          r += v[3 * j]!;
          g += v[3 * j + 1]!;
          b += v[3 * j + 2]!;
        }
        if (n) faits.push([i, r / n, g / n, b / n]);
        else suite.push(i);
      }
      for (const [i, r, g, b] of faits) {
        vide.delete(i);
        v[3 * i] = r;
        v[3 * i + 1] = g;
        v[3 * i + 2] = b;
      }
      reste = suite;
    }
  }
  return cachees;
}

/**
 * Une nappe jamais vue (chant d'une dalle contre une autre) prend la lumière de la case éclairée la plus proche : l'écran en
 * montre parfois un filet entre deux surfaces qui se touchent, et il y serait noir. Une pièce sans lumière, elle, reste noire.
 */
function eclairerCachees(v: Float32Array, cartes: readonly Nappe[], cachees: ReadonlySet<Nappe>, largeur: number, couverte: Uint8Array, point: Float64Array): void {
  const rang = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const casesDe = function* (c: Nappe) {
    for (let y = 0; y < c.ny; y++) for (let x = 0; x < c.nx; x++) if (couverte[(c.y + y) * largeur + c.x + x]) yield (c.y + y) * largeur + c.x + x;
  };
  const proches = new Map<string, number[]>();
  for (const c of cartes) {
    if (cachees.has(c)) continue;
    for (const i of casesDe(c)) {
      const k = rang(Math.floor(point[3 * i]!), Math.floor(point[3 * i + 1]!), Math.floor(point[3 * i + 2]!));
      const q = proches.get(k);
      if (q) q.push(i);
      else proches.set(k, [i]);
    }
  }
  for (const c of cachees)
    for (const i of casesDe(c)) {
      const [x, y, z] = [point[3 * i]!, point[3 * i + 1]!, point[3 * i + 2]!];
      let min = Infinity, plus = -1;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let e = -1; e <= 1; e++)
        for (const j of proches.get(rang(Math.floor(x) + a, Math.floor(y) + b, Math.floor(z) + e)) ?? []) {
          const d = (point[3 * j]! - x) ** 2 + (point[3 * j + 1]! - y) ** 2 + (point[3 * j + 2]! - z) ** 2;
          if (d < min) {
            min = d;
            plus = j;
          }
        }
      if (plus >= 0) for (let k = 0; k < 3; k++) v[3 * i + k] = v[3 * plus + k]!;
    }
}

/** Efface le grain du tirage : moyenne pondérée des voisines à `ecart` cases, dans la même nappe. */
function lisser(v: Float32Array, cartes: readonly Nappe[], largeur: number, ecart: number): void {
  for (const c of cartes) {
    const w = c.nx, h = c.ny, src = new Float32Array(3 * w * h);
    for (let y = 0; y < h; y++) src.set(v.subarray(3 * ((c.y + y) * largeur + c.x), 3 * ((c.y + y) * largeur + c.x + w)), 3 * y * w);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        for (let k = 0; k < 3; k++) {
          let s = 0, p = 0;
          for (let b = y - ecart; b <= y + ecart; b += ecart)
            for (let a = x - ecart; a <= x + ecart; a += ecart) {
              if (a < 0 || b < 0 || a >= w || b >= h) continue;
              const q = (a === x ? 2 : 1) * (b === y ? 2 : 1);
              s += q * src[3 * (b * w + a) + k]!;
              p += q;
            }
          v[3 * ((c.y + y) * largeur + c.x + x) + k] = s / p;
        }
  }
}
