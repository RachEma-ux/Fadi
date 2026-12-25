/**
 * Réduire le maillage d'un groupe ou d'un composant (cas 4, lot C1, suite point 4 : D3-F15b-001 ; maquettes
 * `cas-4/maquettes/c1-suite-4a-reduire.png` et `c1-suite-4b-refus.png`). Pur, sans dépendance.
 *
 * Le contenu de la définition est triangulé (repère local), puis réduit par contraction de demi-arêtes guidée par les
 * quadriques d'erreur (Garland et Heckbert) : un sommet est fondu dans un voisin, jamais déplacé ailleurs, si le
 * voisinage reste une surface (condition de lien) et qu'aucun triangle ne se retourne. Les sommets d'une arête vive
 * (angle dièdre au-delà du réglage), d'un bord ou d'une arête partagée par plus de deux triangles ne bougent pas : les
 * arêtes vives sont gardées. L'écart réel est mesuré dans les deux sens (sommets, milieux et centres d'un maillage
 * jusqu'à la surface de l'autre) ; au-delà de l'écart admis la réduction est refusée (point 18c). La définition est
 * remplacée : toutes ses occurrences changent ensemble (point 18a), en un seul pas.
 */
import { type Contexte, type Id, type Modele, construireMaillageImporte, contexte, remplacerContenuDefinition } from "./geometrie-libre.js";
import { calageDesSommets, uvDuPlacement, type CalageFichier, type CalageTexture } from "./calage-texture.js";
import { triangulerFace } from "./maillage.js";
import { type Vec3, cross, dot, len, scale, sub } from "./vecteur.js";

export interface OptionsReduction {
  /** Part des faces (triangles) gardées, entre 0 et 1 (exclu 0). */
  readonly part: number;
  /** Écart maximal admis entre l'objet et sa réduction, en m. */
  readonly ecartMax: number;
  /** Angle dièdre (degrés) au-delà duquel une arête est vive et préservée. */
  readonly angleVif: number;
}

export type ErreurReduction = "absent" | "verrouille" | "imbrique" | "libres" | "vide" | "matieres" | "reglage" | "ecart" | "inchange";

/** Aperçu d'une réduction : rien n'est modifié. `contenu` est le contenu réduit, prêt à poser. */
export interface ApercuReduction {
  readonly facesAvant: number;
  readonly facesApres: number;
  readonly trianglesAvant: number;
  readonly trianglesApres: number;
  /** Écart réel mesuré, en m. */
  readonly ecart: number;
  readonly aretesVives: number;
  readonly aretesVivesGardees: number;
  /** Occurrences de la définition (toutes changent). */
  readonly occurrences: number;
  /** Matière unique (recto, sans verso) posée sur toutes les faces ; absente pour plusieurs matières (F06, lot 5). */
  readonly materiau?: string;
  /** (F06, lot 5) Matières des faces (recto et verso, sans doublon ; "" : faces sans matière à côté d'autres) ; vide si aucune. */
  readonly matieres: readonly string[];
  /** (F06, lot 5) Arêtes de frontière entre deux matières (recto et verso comptés ensemble), toutes gardées. */
  readonly frontieres: number;
  /** Le contenu d'origine a des arêtes adoucies : les arêtes non vives du résultat le sont aussi. */
  readonly adoucir: boolean;
  readonly contenu: Contexte;
}

export type ResultatApercuReduction = ({ readonly ok: true } & ApercuReduction) | { readonly ok: false; readonly erreur: ErreurReduction; readonly apercu?: ApercuReduction };

// ————————————————————————————————————————————————————————————— Triangulation du contenu

interface MaillageIndexe {
  readonly positions: Vec3[];
  readonly triangles: [number, number, number][];
  /** (F06, lot 5) Matière de chaque triangle (couple recto et verso) ; absente : une seule matière. */
  readonly matieres?: readonly string[];
}

/** Clé de matière d'une face : recto et verso ensemble (point 68). */
const cleMatiere = (f: { readonly materiauRecto?: string; readonly materiauVerso?: string }): string => `${f.materiauRecto ?? ""}\u0000${f.materiauVerso ?? ""}`;

/** Triangles d'un contexte (faces non masquées comprises), sommets partagés par identifiant, sens selon la normale de la face. */
export function trianglesDuContenu(c: Contexte): MaillageIndexe & { readonly placements?: readonly (CalageFichier | null)[] } {
  const index = new Map<Id, number>();
  const positions: Vec3[] = [];
  const idx = (id: Id): number => {
    let i = index.get(id);
    if (i === undefined) {
      i = positions.length;
      positions.push((c.sommets[id] as { position: Vec3 }).position);
      index.set(id, i);
    }
    return i;
  };
  const triangles: [number, number, number][] = [];
  const matieres: string[] = [];
  const placements: (CalageFichier | null)[] = [];
  for (const f of Object.values(c.faces)) {
    const ids = [...f.exterieur, ...f.trous.flat()];
    const pts = ids.map((id) => (c.sommets[id] as { position: Vec3 }).position);
    const ext = pts.slice(0, f.exterieur.length);
    const trous: Vec3[][] = [];
    let k = f.exterieur.length;
    for (const b of f.trous) {
      trous.push(pts.slice(k, k + b.length));
      k += b.length;
    }
    const tri = triangulerFace(ext, trous, f.normale);
    for (let i = 0; i + 2 < tri.length; i += 3) {
      let a = tri[i] as number;
      let b = tri[i + 1] as number;
      const d = tri[i + 2] as number;
      if (dot(cross(sub(pts[b] as Vec3, pts[a] as Vec3), sub(pts[d] as Vec3, pts[a] as Vec3)), f.normale) < 0) [a, b] = [b, a];
      triangles.push([idx(ids[a] as Id), idx(ids[b] as Id), idx(ids[d] as Id)]);
      matieres.push(cleMatiere(f));
      placements.push(f.calage?.projection === "fichier" ? f.calage : null);
    }
  }
  return { positions, triangles, matieres, ...(placements.some(Boolean) ? { placements } : {}) };
}

/**
 * (X-398) Maillage dont chaque sommet n'a qu'un (u, v) : un sommet où les images du fichier se coupent est dédoublé. Les
 * arêtes de coupure n'ont alors plus qu'un triangle, donc ne bougent pas, et un sommet gardé garde son (u, v) exact.
 */
function separerPlacements(m: MaillageIndexe, placements: readonly (CalageFichier | null)[]): { readonly maillage: MaillageIndexe; readonly origine: readonly number[]; readonly uv: readonly (readonly [number, number] | null)[] } {
  const positions: Vec3[] = [], origine: number[] = [], uv: ([number, number] | null)[] = [];
  const copies = new Map<number, number[]>();
  const triangles = m.triangles.map((t, i) => t.map((s) => {
    const p = m.positions[s] as Vec3, k = placements[i], x = k ? uvDuPlacement(k, p) : null;
    const l = copies.get(s) ?? copies.set(s, []).get(s)!;
    const deja = l.find((c) => (uv[c] && x ? Math.abs(uv[c]![0] - x[0]) < 1e-4 && Math.abs(uv[c]![1] - x[1]) < 1e-4 : uv[c] === x));
    if (deja !== undefined) return deja;
    l.push(positions.length);
    positions.push(p), origine.push(s), uv.push(x);
    return positions.length - 1;
  }) as [number, number, number]);
  return { maillage: { ...m, positions, triangles }, origine, uv };
}

const cleArete = (a: number, b: number): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

function normaleTri(P: readonly Vec3[], t: readonly number[]): Vec3 {
  const A = P[t[0] as number] as Vec3;
  return cross(sub(P[t[1] as number] as Vec3, A), sub(P[t[2] as number] as Vec3, A));
}

/**
 * Arêtes vives d'un maillage indexé : bordées par deux triangles d'angle dièdre au-delà de `angleVif` (degrés). (F06,
 * lot 5) Une arête entre deux triangles de matières différentes est une frontière : bloquée, donc gardée.
 */
function aretesVivesDe(m: MaillageIndexe, angleVif: number): { vives: Set<string>; bloquees: Set<string>; frontieres: Set<string> } {
  const parArete = new Map<string, number[]>();
  m.triangles.forEach((t, i) => {
    for (let e = 0; e < 3; e++) {
      const k = cleArete(t[e] as number, t[(e + 1) % 3] as number);
      const l = parArete.get(k);
      if (l) l.push(i);
      else parArete.set(k, [i]);
    }
  });
  const cosVif = Math.cos((angleVif * Math.PI) / 180);
  const vives = new Set<string>();
  const bloquees = new Set<string>();
  const frontieres = new Set<string>();
  for (const [k, ts] of parArete) {
    if (ts.length !== 2) {
      bloquees.add(k);
      continue;
    }
    if (m.matieres && m.matieres[ts[0] as number] !== m.matieres[ts[1] as number]) {
      frontieres.add(k);
      bloquees.add(k);
    }
    const n1 = normaleTri(m.positions, m.triangles[ts[0] as number] as number[]);
    const n2 = normaleTri(m.positions, m.triangles[ts[1] as number] as number[]);
    const l1 = len(n1);
    const l2 = len(n2);
    if (l1 < 1e-18 || l2 < 1e-18) continue;
    if (dot(n1, n2) / (l1 * l2) < cosVif - 1e-12) vives.add(k);
  }
  return { vives, bloquees, frontieres };
}

/**
 * (X-398) Triangles d'un contenu, et le moins qu'une réduction peut en laisser. Les sommets d'une arête vive, d'un bord ou
 * d'une coupure d'image restent tous ; un morceau d'un seul tenant (triangles joints par leurs arêtes) qui garde `n` sommets
 * a au moins `n - 2` triangles, et jamais moins d'un.
 */
export function trianglesIncompressibles(c: Contexte, angleVif: number): { readonly triangles: number; readonly auMoins: number } {
  const { placements, ...lu } = trianglesDuContenu(c);
  const m = placements ? separerPlacements(lu, placements).maillage : lu;
  const { vives, bloquees } = aretesVivesDe(m, angleVif);
  const gardes = new Set([...vives, ...bloquees].flatMap((k) => k.split("|").map(Number)));
  const parent = m.triangles.map((_, i) => i);
  const racine = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
    return i;
  };
  const parArete = new Map<string, number>();
  m.triangles.forEach((t, i) => {
    for (let e = 0; e < 3; e++) {
      const k = cleArete(t[e]!, t[(e + 1) % 3]!), voisin = parArete.get(k);
      if (voisin === undefined) parArete.set(k, i);
      else parent[racine(i)] = racine(voisin);
    }
  });
  const morceaux = new Map<number, Set<number>>();
  m.triangles.forEach((t, i) => {
    const r = racine(i), l = morceaux.get(r) ?? morceaux.set(r, new Set()).get(r)!;
    for (const s of t) if (gardes.has(s)) l.add(s);
  });
  return { triangles: m.triangles.length, auMoins: [...morceaux.values()].reduce((n, x) => n + Math.max(1, x.size - 2), 0) };
}

// ————————————————————————————————————————————————————————————— Contraction de demi-arêtes (quadriques)

type Quadrique = Float64Array; // 10 coefficients (matrice symétrique 4×4)

function quadriquePlan(n: Vec3, d: number, poids: number): Quadrique {
  const [a, b, c] = [n.x, n.y, n.z];
  return Float64Array.of(a * a, a * b, a * c, a * d, b * b, b * c, b * d, c * c, c * d, d * d).map((x) => x * poids);
}

function evaluer(q: Quadrique, p: Vec3): number {
  const { x, y, z } = p;
  return q[0]! * x * x + 2 * q[1]! * x * y + 2 * q[2]! * x * z + 2 * q[3]! * x + q[4]! * y * y + 2 * q[5]! * y * z + 2 * q[6]! * y + q[7]! * z * z + 2 * q[8]! * z + q[9]!;
}

/** Tas binaire minimal (coût, payload). */
class Tas {
  private readonly c: number[] = [];
  private readonly v: [number, number, number][] = [];
  get taille(): number {
    return this.c.length;
  }
  pousser(cout: number, x: [number, number, number]): void {
    this.c.push(cout);
    this.v.push(x);
    let i = this.c.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if ((this.c[p] as number) <= cout) break;
      this.echanger(i, p);
      i = p;
    }
  }
  tirer(): [number, [number, number, number]] | undefined {
    if (!this.c.length) return undefined;
    const r: [number, [number, number, number]] = [this.c[0] as number, this.v[0] as [number, number, number]];
    const dc = this.c.pop() as number;
    const dv = this.v.pop() as [number, number, number];
    if (this.c.length) {
      this.c[0] = dc;
      this.v[0] = dv;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const rr = l + 1;
        let m = i;
        if (l < this.c.length && (this.c[l] as number) < (this.c[m] as number)) m = l;
        if (rr < this.c.length && (this.c[rr] as number) < (this.c[m] as number)) m = rr;
        if (m === i) break;
        this.echanger(i, m);
        i = m;
      }
    }
    return r;
  }
  private echanger(i: number, j: number): void {
    [this.c[i], this.c[j]] = [this.c[j] as number, this.c[i] as number];
    [this.v[i], this.v[j]] = [this.v[j] as [number, number, number], this.v[i] as [number, number, number]];
  }
}

/** Réduit un maillage indexé jusqu'à `cible` triangles au plus (si possible) ; les sommets `fixes` ne bougent pas. */
export function reduireMaillageIndexe(m: MaillageIndexe, cible: number, angleVif: number): { triangles: [number, number, number][]; fixes: Set<number>; matieres?: string[] } {
  const P = m.positions;
  const tris = m.triangles.map((t) => [...t] as [number, number, number]);
  const vivant = tris.map(() => true);
  const autour: Set<number>[] = P.map(() => new Set<number>());
  tris.forEach((t, i) => t.forEach((s) => autour[s]!.add(i)));
  const { vives, bloquees } = aretesVivesDe(m, angleVif);
  const fixes = new Set<number>();
  for (const k of [...vives, ...bloquees]) for (const s of k.split("|")) fixes.add(Number(s));
  const Q: Quadrique[] = P.map(() => new Float64Array(10));
  tris.forEach((t) => {
    const n = normaleTri(P, t);
    const l = len(n);
    if (l < 1e-18) return;
    const u = scale(n, 1 / l);
    const q = quadriquePlan(u, -dot(u, P[t[0]] as Vec3), l / 2);
    for (const s of t) for (let k = 0; k < 10; k++) Q[s]![k]! += q[k]!;
  });
  // File paresseuse : une entrée (u, v) vaut tant que u n'a pas été fondu ; son coût est recalculé à la sortie.
  const version = P.map(() => 0);
  const tas = new Tas();
  const voisins = (s: number): Set<number> => {
    const r = new Set<number>();
    for (const ti of autour[s]!) for (const x of tris[ti]!) if (x !== s) r.add(x);
    return r;
  };
  const q = new Float64Array(10);
  const cout = (u: number, v: number): number => {
    const a = Q[u]!;
    const b = Q[v]!;
    for (let k = 0; k < 10; k++) q[k] = a[k]! + b[k]!;
    return Math.max(0, evaluer(q, P[v] as Vec3));
  };
  const pousserSommet = (u: number): void => {
    if (fixes.has(u)) return;
    for (const v of voisins(u)) tas.pousser(cout(u, v), [u, v, version[u]!]);
  };
  for (let u = 0; u < P.length; u++) pousserSommet(u);
  let restants = tris.length;
  const valide = (u: number, v: number): boolean => {
    // Condition de lien : voisins communs = sommets opposés des deux triangles partagés.
    const nu = voisins(u);
    const nv = voisins(v);
    let communs = 0;
    for (const x of nu) if (nv.has(x)) communs++;
    let partages = 0;
    for (const ti of autour[u]!) if (tris[ti]!.includes(v)) partages++;
    if (partages !== 2 || communs !== 2) return false;
    for (const ti of autour[u]!) {
      const t = tris[ti]!;
      if (t.includes(v)) continue;
      const avant = normaleTri(P, t);
      const apres = normaleTri(P, t.map((s) => (s === u ? v : s)));
      const la = len(apres);
      if (la < 1e-14 * Math.max(1, len(avant))) return false;
      if (dot(avant, apres) <= 0.2 * len(avant) * la) return false;
    }
    return true;
  };
  while (restants > cible) {
    const e = tas.tirer();
    if (!e) break;
    const [c0, [u, v, ver]] = e;
    if (ver !== version[u] || fixes.has(u) || autour[u]!.size === 0 || autour[v]!.size === 0) continue;
    const c1 = cout(u, v);
    if (c1 > c0 * (1 + 1e-9) + 1e-18) {
      tas.pousser(c1, [u, v, ver]);
      continue;
    }
    if (!valide(u, v)) continue;
    for (const ti of [...autour[u]!]) {
      const t = tris[ti]!;
      if (t.includes(v)) {
        vivant[ti] = false;
        restants--;
        for (const s of t) autour[s]!.delete(ti);
      } else {
        t[t.indexOf(u)] = v;
        autour[v]!.add(ti);
      }
    }
    autour[u]!.clear();
    version[u]!++;
    for (let k = 0; k < 10; k++) Q[v]![k]! += Q[u]![k]!;
    // Seules les arêtes touchant v changent de coût (sa quadrique) : v vers ses voisins et ses voisins vers v.
    for (const x of voisins(v)) {
      if (!fixes.has(v)) tas.pousser(cout(v, x), [v, x, version[v]!]);
      if (!fixes.has(x)) tas.pousser(cout(x, v), [x, v, version[x]!]);
    }
  }
  // Un triangle garde sa matière : seul un sommet intérieur à une matière bouge (les frontières sont fixes).
  return { triangles: tris.filter((_, i) => vivant[i]), fixes, ...(m.matieres ? { matieres: m.matieres.filter((_, i) => vivant[i]) } : {}) };
}

// ————————————————————————————————————————————————————————————— Écart

/**
 * Carré de la distance du point (px, py, pz) au triangle d'indices i, j, k de `X` (coordonnées aplaties) : point le plus
 * proche selon Ericson, « Real-Time Collision Detection », 5.1.5, en scalaires (aucune allocation).
 */
function distance2Triangle(X: Float64Array, i: number, j: number, k: number, px: number, py: number, pz: number): number {
  const ax = X[3 * i]!, ay = X[3 * i + 1]!, az = X[3 * i + 2]!;
  const bx = X[3 * j]!, by = X[3 * j + 1]!, bz = X[3 * j + 2]!;
  const cx = X[3 * k]!, cy = X[3 * k + 1]!, cz = X[3 * k + 2]!;
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d2r = (qx: number, qy: number, qz: number): number => (px - qx) ** 2 + (py - qy) ** 2 + (pz - qz) ** 2;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return d2r(ax, ay, az);
  const bpx = px - bx, bpy = py - by, bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return d2r(bx, by, bz);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return d2r(ax + abx * v, ay + aby * v, az + abz * v);
  }
  const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return d2r(cx, cy, cz);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return d2r(ax + acx * w, ay + acy * w, az + acz * w);
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return d2r(bx + (cx - bx) * w, by + (cy - by) * w, bz + (cz - bz) * w);
  }
  const den = 1 / (va + vb + vc);
  const v = vb * den;
  const w = vc * den;
  return d2r(ax + abx * v + acx * w, ay + aby * v + acy * w, az + abz * v + acz * w);
}

/**
 * Distance d'un point à une surface triangulée, par grille régulière parcourue en couronnes croissantes. `seuil` : la
 * recherche s'arrête dès qu'une distance au plus égale est trouvée (elle ne peut plus relever un maximum).
 */
function chercheur(X: Float64Array, tris: readonly (readonly number[])[]): (px: number, py: number, pz: number, seuil: number) => number {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (const t of tris) for (const s of t) {
    x0 = Math.min(x0, X[3 * s]!); y0 = Math.min(y0, X[3 * s + 1]!); z0 = Math.min(z0, X[3 * s + 2]!);
    x1 = Math.max(x1, X[3 * s]!); y1 = Math.max(y1, X[3 * s + 1]!); z1 = Math.max(z1, X[3 * s + 2]!);
  }
  const diag = Math.max(Math.hypot(x1 - x0, y1 - y0, z1 - z0), 1e-9);
  const pas = Math.max(diag / Math.max(1, Math.sqrt(tris.length)), 1e-9);
  const nx = Math.floor((x1 - x0) / pas) + 1, ny = Math.floor((y1 - y0) / pas) + 1, nz = Math.floor((z1 - z0) / pas) + 1;
  const cel = (v: number, o: number, n: number): number => Math.min(n - 1, Math.max(0, Math.floor((v - o) / pas)));
  const grille = new Map<number, number[]>();
  tris.forEach((t, i) => {
    const [a, b, c] = t as [number, number, number];
    const lx = cel(Math.min(X[3 * a]!, X[3 * b]!, X[3 * c]!), x0, nx), hx = cel(Math.max(X[3 * a]!, X[3 * b]!, X[3 * c]!), x0, nx);
    const ly = cel(Math.min(X[3 * a + 1]!, X[3 * b + 1]!, X[3 * c + 1]!), y0, ny), hy = cel(Math.max(X[3 * a + 1]!, X[3 * b + 1]!, X[3 * c + 1]!), y0, ny);
    const lz = cel(Math.min(X[3 * a + 2]!, X[3 * b + 2]!, X[3 * c + 2]!), z0, nz), hz = cel(Math.max(X[3 * a + 2]!, X[3 * b + 2]!, X[3 * c + 2]!), z0, nz);
    for (let x = lx; x <= hx; x++) for (let y = ly; y <= hy; y++) for (let z = lz; z <= hz; z++) {
      const k = (x * ny + y) * nz + z;
      const l = grille.get(k);
      if (l) l.push(i);
      else grille.set(k, [i]);
    }
  });
  const vu = new Int32Array(tris.length);
  let tour = 0;
  const nMax = Math.max(nx, ny, nz) + 1;
  return (px, py, pz, seuil) => {
    tour++;
    // Point hors de la boîte : la couronne part de la cellule la plus proche, la distance à la boîte est un minimum.
    const cx = cel(px, x0, nx), cy = cel(py, y0, ny), cz = cel(pz, z0, nz);
    const hors = Math.hypot(Math.max(0, x0 - px, px - x1), Math.max(0, y0 - py, py - y1), Math.max(0, z0 - pz, pz - z1));
    let best2 = Infinity;
    const s2 = seuil * seuil;
    for (let r = 0; r <= nMax; r++) {
      const borne = Math.max(0, (r - 1) * pas + hors);
      if (best2 <= borne * borne || best2 <= s2) break;
      for (let x = Math.max(0, cx - r); x <= Math.min(nx - 1, cx + r); x++)
        for (let y = Math.max(0, cy - r); y <= Math.min(ny - 1, cy + r); y++)
          for (let z = Math.max(0, cz - r); z <= Math.min(nz - 1, cz + r); z++) {
            if (Math.max(Math.abs(x - cx), Math.abs(y - cy), Math.abs(z - cz)) !== r) continue;
            const l = grille.get((x * ny + y) * nz + z);
            if (!l) continue;
            for (const i of l) {
              if (vu[i] === tour) continue;
              vu[i] = tour;
              const t = tris[i] as number[];
              const d2 = distance2Triangle(X, t[0]!, t[1]!, t[2]!, px, py, pz);
              if (d2 < best2) best2 = d2;
            }
          }
    }
    return Math.sqrt(best2);
  };
}

/**
 * Écart (Hausdorff échantillonné, dans les deux sens) entre deux surfaces triangulées de mêmes positions : sommets,
 * milieux d'arêtes et centres des triangles de chacune jusqu'à la surface de l'autre.
 */
export function ecartMaillages(P: readonly Vec3[], a: readonly (readonly number[])[], b: readonly (readonly number[])[]): number {
  if (!a.length || !b.length) return a.length === b.length ? 0 : Infinity;
  const X = new Float64Array(P.length * 3);
  P.forEach((p, i) => ((X[3 * i] = p.x), (X[3 * i + 1] = p.y), (X[3 * i + 2] = p.z)));
  let e = 0;
  const mesurer = (de: readonly (readonly number[])[], vers: readonly (readonly number[])[]): void => {
    const q = chercheur(X, vers);
    const dans = new Uint8Array(P.length);
    for (const t of vers) for (const s of t) dans[s] = 1;
    const vus = new Uint8Array(P.length);
    const point = (x: number, y: number, z: number): void => {
      const d = q(x, y, z, e);
      if (d > e) e = d;
    };
    for (const t of de) {
      const [i, j, k] = t as [number, number, number];
      for (const s of t) if (!vus[s]) {
        vus[s] = 1;
        if (!dans[s]) point(X[3 * s]!, X[3 * s + 1]!, X[3 * s + 2]!);
      }
      const m = (u: number, v: number, c: number): number => (X[3 * u + c]! + X[3 * v + c]!) / 2;
      point(m(i, j, 0), m(i, j, 1), m(i, j, 2));
      point(m(j, k, 0), m(j, k, 1), m(j, k, 2));
      point(m(k, i, 0), m(k, i, 1), m(k, i, 2));
      point((X[3 * i]! + X[3 * j]! + X[3 * k]!) / 3, (X[3 * i + 1]! + X[3 * j + 1]! + X[3 * k + 1]!) / 3, (X[3 * i + 2]! + X[3 * j + 2]! + X[3 * k + 2]!) / 3);
    }
  };
  mesurer(a, b);
  mesurer(b, a);
  return e;
}

// ————————————————————————————————————————————————————————————— Commande

function trouverOccurrence(m: Modele, occurrence: Id, dans?: Id) {
  try {
    return contexte(m, dans).occurrences[occurrence];
  } catch {
    return undefined;
  }
}

/** Définition à réduire et ses occurrences, ou le refus (contrôles rapides, faits dans le fil principal). */
export function cibleReductionMaillage(m: Modele, occurrence: Id, o: OptionsReduction, dans?: Id): { ok: true; contenu: Contexte; nom: string; occurrences: number; echelle: number } | { ok: false; erreur: ErreurReduction } {
  const occ = trouverOccurrence(m, occurrence, dans);
  const def = occ ? m.definitions[occ.definition] : undefined;
  if (!occ || !def) return { ok: false, erreur: "absent" };
  if (occ.verrouille) return { ok: false, erreur: "verrouille" };
  if (!(o.part > 0 && o.part <= 1) || !(o.ecartMax >= 0) || !(o.angleVif >= 0 && o.angleVif <= 180)) return { ok: false, erreur: "reglage" };
  if (Object.keys(def.contenu.occurrences).length) return { ok: false, erreur: "imbrique" };
  // Arêtes ou sommets hors de toute face : le contenu est reconstruit depuis les triangles, ils disparaîtraient. Refusé.
  if (geometrieLibre(def.contenu)) return { ok: false, erreur: "libres" };
  let occurrences = 0;
  const compter = (x: Contexte): void => {
    for (const y of Object.values(x.occurrences)) if (y.definition === def.id) occurrences++;
  };
  compter(m.racine);
  for (const d of Object.values(m.definitions)) compter(d.contenu);
  return { ok: true, contenu: def.contenu, nom: def.nom, occurrences, echelle: echelleMaxDefinition(m, def.id) };
}

/** Vrai si une arête ou un sommet du contenu n'appartient à aucun contour de face. */
export function geometrieLibre(c: Contexte): boolean {
  const sommets = new Set<Id>();
  const cotes = new Set<string>();
  const cle = (a: Id, b: Id): string => (a < b ? `${a}|${b}` : `${b}|${a}`);
  for (const f of Object.values(c.faces))
    for (const boucle of [f.exterieur, ...f.trous])
      boucle.forEach((s, i) => {
        sommets.add(s);
        cotes.add(cle(s, boucle[(i + 1) % boucle.length]!));
      });
  if (Object.keys(c.sommets).some((s) => !sommets.has(s))) return true;
  return Object.values(c.aretes).some((a) => !cotes.has(cle(a.a, a.b)));
}

/** Plus grand facteur d'échelle linéaire d'une matrice (lignes : [m00 m01 m02 tx, …]) : norme maximale de ses colonnes. */
const echelleMatrice = (t: readonly number[]): number => Math.max(Math.hypot(t[0]!, t[4]!, t[8]!), Math.hypot(t[1]!, t[5]!, t[9]!), Math.hypot(t[2]!, t[6]!, t[10]!));

/**
 * Plus grand agrandissement, dans le dessin, d'une définition sur toutes ses occurrences (occurrences dans d'autres
 * définitions comprises, échelles composées) : l'écart mesuré dans son repère est multiplié par ce facteur.
 */
export function echelleMaxDefinition(m: Modele, definition: Id): number {
  const memo = new Map<Id, number>();
  const enCours = new Set<Id>();
  const de = (id: Id): number => {
    const vu = memo.get(id);
    if (vu !== undefined) return vu;
    if (enCours.has(id)) return 1;
    enCours.add(id);
    let e = 0;
    const parcourir = (x: Contexte, facteur: number): void => {
      for (const o of Object.values(x.occurrences)) if (o.definition === id) e = Math.max(e, facteur * echelleMatrice(o.transformation));
    };
    parcourir(m.racine, 1);
    for (const d of Object.values(m.definitions)) if (d.id !== id && Object.values(d.contenu.occurrences).some((o) => o.definition === id)) parcourir(d.contenu, de(d.id));
    enCours.delete(id);
    const r = e > 0 ? e : 1;
    memo.set(id, r);
    return r;
  };
  return de(definition);
}

/**
 * (F06, lot 5) Contenu réduit d'un objet à plusieurs matières : chaque matière est reconstruite à part (ses faces
 * coplanaires regroupées), puis les morceaux sont réunis par la position de leurs sommets ; chaque face reprend sa
 * matière (recto et verso). Un sommet de frontière retiré d'un côté (alignement) mais gardé de l'autre est remis dans
 * le contour qui le longe : aucune jonction en T.
 */
function contenuParMatieres(nom: string, P: readonly Vec3[], triangles: readonly (readonly number[])[], cles: readonly string[], frontiere: ReadonlySet<number>, placements?: readonly (CalageFichier | null)[]): Contexte {
  const parCle = new Map<string, { tris: [Vec3, Vec3, Vec3][]; placements: (CalageFichier | null)[] }>();
  triangles.forEach((t, i) => {
    const k = cles[i] as string;
    const l = parCle.get(k) ?? parCle.set(k, { tris: [], placements: [] }).get(k)!;
    l.tris.push(t.map((s) => P[s] as Vec3) as [Vec3, Vec3, Vec3]);
    l.placements.push(placements?.[i] ?? null);
  });
  const sommets: Record<Id, { id: Id; position: Vec3 }> = {};
  const parPosition = new Map<string, Id>();
  const clePos = (p: Vec3) => `${p.x}|${p.y}|${p.z}`;
  let n = 1;
  const sommet = (p: Vec3): Id => {
    const k = clePos(p);
    let id = parPosition.get(k);
    if (id === undefined) {
      id = `s${n++}`;
      parPosition.set(k, id);
      sommets[id] = { id, position: p };
    }
    return id;
  };
  const faces: { id: Id; exterieur: Id[]; trous: Id[][]; normale: Vec3; materiauRecto?: string; materiauVerso?: string; calage?: CalageTexture }[] = [];
  for (const [k, { tris, placements: places }] of parCle) {
    const [recto, verso] = k.split("\u0000") as [string, string];
    const c = construireMaillageImporte(nom, tris, undefined, places).contenu;
    const ren = (id: Id) => sommet((c.sommets[id] as { position: Vec3 }).position);
    for (const f of Object.values(c.faces))
      faces.push({ id: `f${n++}`, exterieur: f.exterieur.map(ren), trous: f.trous.map((b) => b.map(ren)), normale: f.normale, ...(recto ? { materiauRecto: recto } : {}), ...(verso ? { materiauVerso: verso } : {}), ...(f.calage ? { calage: f.calage } : {}) });
  }
  // Jonctions en T le long des frontières : un sommet posé strictement sur un côté d'un contour y est inséré.
  const surFrontiere = new Set([...frontiere].map((i) => parPosition.get(clePos(P[i] as Vec3))).filter((x): x is Id => x !== undefined));
  const ids = [...surFrontiere];
  const pos = (id: Id) => (sommets[id] as { position: Vec3 }).position;
  const inserer = (b: Id[]): Id[] => {
    const r: Id[] = [];
    for (let i = 0; i < b.length; i++) {
      const u = b[i] as Id;
      const w = b[(i + 1) % b.length] as Id;
      r.push(u);
      if (!surFrontiere.has(u) || !surFrontiere.has(w)) continue;
      const U = pos(u);
      const d = sub(pos(w), U);
      const l2 = dot(d, d);
      if (l2 < 1e-18) continue;
      const sur: { id: Id; t: number }[] = [];
      for (const x of ids) {
        if (x === u || x === w) continue;
        const v = sub(pos(x), U);
        const t = dot(v, d) / l2;
        if (t <= 1e-9 || t >= 1 - 1e-9) continue;
        if (len(sub(v, scale(d, t))) > 1e-9 * Math.max(1, Math.sqrt(l2))) continue;
        sur.push({ id: x, t });
      }
      r.push(...sur.sort((a, c) => a.t - c.t).map((s) => s.id));
    }
    return r;
  };
  const aretes: Record<Id, { id: Id; a: Id; b: Id }> = {};
  const vues = new Set<string>();
  const facesFinales: Record<Id, (typeof faces)[number]> = {};
  for (const f of faces) {
    const g = { ...f, exterieur: inserer(f.exterieur), trous: f.trous.map(inserer) };
    facesFinales[g.id] = g;
    for (const b of [g.exterieur, ...g.trous])
      b.forEach((u, i) => {
        const w = b[(i + 1) % b.length] as Id;
        const k = u < w ? `${u}|${w}` : `${w}|${u}`;
        if (vues.has(k)) return;
        vues.add(k);
        const id = `a${n++}`;
        aretes[id] = { id, a: u, b: w };
      });
  }
  return { sommets, aretes, faces: facesFinales, courbes: {}, occurrences: {} } as unknown as Contexte;
}

/**
 * Aperçu de la réduction d'un contenu (repère local) ; rien n'est modifié. Pur et sans modèle : c'est le calcul que le
 * travailleur fait hors du fil principal. `occurrences` est reporté tel quel dans l'aperçu.
 */
export function apercuReductionContenu(c: Contexte, nom: string, o: OptionsReduction, occurrences = 1, echelle = 1): ResultatApercuReduction {
  const faces = Object.values(c.faces);
  if (!faces.length) return { ok: false, erreur: "vide" };
  // F06, lot 5 (point 68) : plusieurs matières acceptées, chaque frontière gardée comme une arête vive.
  const cles = [...new Set(faces.map(cleMatiere))];
  const une = cles.length === 1 ? faces[0]! : undefined;
  const materiau = une && !une.materiauVerso ? une.materiauRecto : undefined;
  // Matières nommées par l'aperçu : "" = faces sans matière, comptée seulement à côté d'autres matières.
  const matieres = cles.length > 1 ? [...new Set(faces.flatMap((f) => (f.materiauVerso ? [f.materiauRecto ?? "", f.materiauVerso] : [f.materiauRecto ?? ""])))] : [...new Set(faces.flatMap((f) => [f.materiauRecto, f.materiauVerso]).filter((x): x is string => !!x))];
  const mi0 = trianglesDuContenu(c);
  const mi: MaillageIndexe = cles.length > 1 ? mi0 : { positions: mi0.positions, triangles: mi0.triangles };
  const cible = Math.max(4, Math.ceil(mi.triangles.length * o.part));
  const places = mi0.placements;
  const s = places && separerPlacements(mi, places);
  const reduit = reduireMaillageIndexe(s ? s.maillage : mi, cible, o.angleVif);
  const r = s ? { ...reduit, triangles: reduit.triangles.map((t) => t.map((x) => s.origine[x]!) as [number, number, number]) } : reduit;
  const placements = s && reduit.triangles.map((t) => {
    const uv = t.map((x) => s.uv[x]!);
    return uv.every(Boolean) ? calageDesSommets(t.map((x) => s.maillage.positions[x]) as [Vec3, Vec3, Vec3], uv) : null;
  });
  // Écart dans le dessin : mesuré dans le repère de la définition, multiplié par son plus grand agrandissement.
  const ecart = ecartMaillages(mi.positions, mi.triangles, r.triangles) * echelle;
  const avant = aretesVivesDe(mi, o.angleVif);
  const sommetsFrontiere = new Set([...avant.frontieres].flatMap((k) => k.split("|").map(Number)));
  const brut = cles.length > 1 && r.matieres ? contenuParMatieres(nom, mi.positions, r.triangles, r.matieres, sommetsFrontiere, placements) : construireMaillageImporte(nom, r.triangles.map((t) => t.map((s) => mi.positions[s] as Vec3) as [Vec3, Vec3, Vec3]), undefined, placements).contenu;
  // Une seule paire recto / verso avec un verso : chaque face réduite la reprend (sinon les deux matières se perdraient).
  const verso = une?.materiauVerso;
  const contenu: Contexte = verso ? { ...brut, faces: Object.fromEntries(Object.entries(brut.faces).map(([id, f]) => [id, { ...f, ...(une.materiauRecto ? { materiauRecto: une.materiauRecto } : {}), materiauVerso: verso }])) } : brut;
  const vivesAvant = avant.vives;
  const vivesApres = aretesVivesDe({ positions: mi.positions, triangles: r.triangles }, o.angleVif).vives;
  let gardees = 0;
  for (const k of vivesAvant) if (vivesApres.has(k)) gardees++;
  const apercu: ApercuReduction = {
    facesAvant: faces.length,
    facesApres: Object.keys(contenu.faces).length,
    trianglesAvant: mi.triangles.length,
    trianglesApres: r.triangles.length,
    ecart,
    aretesVives: vivesAvant.size,
    aretesVivesGardees: gardees,
    occurrences,
    ...(materiau ? { materiau } : {}),
    matieres,
    frontieres: avant.frontieres.size,
    adoucir: Object.values(c.aretes).some((x) => x.adoucie),
    contenu,
  };
  if (r.triangles.length >= mi.triangles.length) return { ok: false, erreur: "inchange", apercu };
  if (ecart > o.ecartMax + 1e-12) return { ok: false, erreur: "ecart", apercu };
  return { ok: true, ...apercu };
}

/** Aperçu de la réduction du maillage d'une occurrence (groupe ou composant) ; rien n'est modifié. */
export function apercuReductionMaillage(m: Modele, occurrence: Id, o: OptionsReduction, dans?: Id): ResultatApercuReduction {
  const c = cibleReductionMaillage(m, occurrence, o, dans);
  return c.ok ? apercuReductionContenu(c.contenu, c.nom, o, c.occurrences, c.echelle) : c;
}

/** Réduit le maillage d'une occurrence : la définition est remplacée (toutes ses occurrences), en un seul pas. */
export function reduireMaillage(m: Modele, occurrence: Id, o: OptionsReduction, dans?: Id): { ok: true; modele: Modele; apercu: ApercuReduction } | { ok: false; erreur: ErreurReduction; apercu?: ApercuReduction } {
  const a = apercuReductionMaillage(m, occurrence, o, dans);
  if (!a.ok) return a;
  return { ok: true, modele: appliquerReductionMaillage(m, occurrence, a, o.angleVif, dans), apercu: a };
}

/** Pose un aperçu déjà calculé (hors du fil principal) : remplacement de la définition, arêtes non vives adoucies. */
export function appliquerReductionMaillage(m: Modele, occurrence: Id, a: ApercuReduction, angleVif: number, dans?: Id): Modele {
  return remplacerContenuDefinition(m, occurrence, a.contenu, { ...(dans ? { dans } : {}), ...(a.materiau ? { materiau: a.materiau } : {}), ...(a.adoucir ? { adoucirSous: angleVif } : {}) }).modele;
}
