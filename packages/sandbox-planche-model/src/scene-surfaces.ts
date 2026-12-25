/**
 * Surfaces de la scène de présentation, lues dans sa géométrie : parts de faces libres déjà recouvertes par un ouvrage, et
 * sous-face de la dalle qui ferme un étage. Le dessin n'est jamais modifié.
 *
 * Tout est calculé dans le repère de la Planche (mètres, Z vers le haut) : la matrice du nœud racine, qui passe au repère
 * glTF, n'est pas appliquée.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;
type Tableau = Float32Array | Uint32Array;
type P = readonly [number, number, number];
type P2 = readonly [number, number];

/** Deux faces à moins de 5 mm l'une de l'autre se disputent les mêmes pixels. */
const ECART_PLAN = 0.005;
const COS_PARALLELE = 0.9999;
/** Reste de découpe négligé : moins d'un centimètre carré, ou plus fin que 2 mm. */
const AIRE_MIN = 1e-4;
const FINESSE_MIN = 1e-3;

export const NOM_GEOMETRIE_LIBRE = "Géométrie libre";

interface Triangle {
  readonly s: readonly [P, P, P];
  readonly n: P;
  readonly aire: number;
}

const moins = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const produit = (a: P, b: P): P => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scalaire = (a: P, b: P): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const IDENTITE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function composer(a: readonly number[], n: Json): number[] {
  const t = n["translation"] as number[] | undefined;
  const b = (n["matrix"] as number[] | undefined) ?? (t ? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, t[0]!, t[1]!, t[2]!, 1] : IDENTITE);
  const r = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let l = 0; l < 4; l++) for (let k = 0; k < 4; k++) r[4 * c + l]! += a[4 * k + l]! * b[4 * c + k]!;
  return r;
}

const appliquer = (m: readonly number[], x: number, y: number, z: number): P => [m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!];

/** Chaque maillage posé, avec sa matrice dans le repère de la Planche. */
function* posesDe(json: Json): Generator<{ readonly noeud: Json; readonly matrice: readonly number[] }> {
  const noeuds = (json["nodes"] ?? []) as Json[];
  function* parcourir(i: number, m: readonly number[], profondeur: number): Generator<{ noeud: Json; matrice: readonly number[] }> {
    const n = noeuds[i];
    if (!n || profondeur > 40) return;
    const w = composer(m, n);
    if (typeof n["mesh"] === "number") yield { noeud: n, matrice: w };
    for (const c of (n["children"] ?? []) as number[]) yield* parcourir(c, w, profondeur + 1);
  }
  for (const s of (json["scenes"] ?? []) as Json[])
    for (const r of (s["nodes"] ?? []) as number[]) for (const c of (noeuds[r]?.["children"] ?? []) as number[]) yield* parcourir(c, IDENTITE, 1);
}

function* trianglesDe(json: Json, tableaux: readonly Tableau[], mesh: number, m: readonly number[], garder?: (primitive: Json) => boolean): Generator<Triangle> {
  for (const pr of (json["meshes"] as Json[])[mesh]!["primitives"] as Json[]) {
    if (garder && !garder(pr)) continue;
    const p = tableaux[(pr["attributes"] as Json)["POSITION"] as number]!, idx = tableaux[pr["indices"] as number]!;
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const s = [0, 1, 2].map((k) => appliquer(m, p[3 * idx[t + k]!]!, p[3 * idx[t + k]! + 1]!, p[3 * idx[t + k]! + 2]!)) as unknown as [P, P, P];
      const n = produit(moins(s[1], s[0]), moins(s[2], s[0]));
      const l = Math.hypot(...n);
      if (l > 1e-10) yield { s, n: [n[0] / l, n[1] / l, n[2] / l], aire: l / 2 };
    }
  }
}

const aire2 = (p: readonly P2[]): number => {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const [x, y] = p[i]!, [u, v] = p[(i + 1) % p.length]!;
    a += x * v - u * y;
  }
  return a / 2;
};

/** Reste d'un polygone convexe : ni trop petit, ni trop fin. */
const compte = (p: readonly P2[]): boolean => {
  if (p.length < 3) return false;
  const a = Math.abs(aire2(p));
  if (a < AIRE_MIN) return false;
  const tour = p.reduce((s, q, i) => s + Math.hypot(q[0] - p[(i + 1) % p.length]![0], q[1] - p[(i + 1) % p.length]![1]), 0);
  return a / tour > FINESSE_MIN / 2;
};

/** Coupe d'un polygone convexe par la droite a → b : partie à gauche, partie à droite. */
function couper(p: readonly P2[], a: P2, b: P2): readonly [P2[], P2[]] {
  const g: P2[] = [], d: P2[] = [];
  const cote = p.map((q) => (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]));
  p.forEach((q, i) => {
    const j = (i + 1) % p.length, c = cote[i]!, e = cote[j]!;
    if (c >= 0) g.push(q);
    if (c <= 0) d.push(q);
    if ((c > 0 && e < 0) || (c < 0 && e > 0)) {
      const k = c / (c - e), r = p[j]!;
      const x: P2 = [q[0] + k * (r[0] - q[0]), q[1] + k * (r[1] - q[1])];
      g.push(x);
      d.push(x);
    }
  });
  return [g, d];
}

/** Morceaux du polygone convexe `p` hors du triangle `t` (sens direct) ; `null` si le triangle ne le recouvre pas. */
function retrancher(p: readonly P2[], t: readonly P2[]): P2[][] | null {
  const hors: P2[][] = [];
  let reste: P2[] = [...p];
  for (let i = 0; i < 3; i++) {
    const [dedans, dehors] = couper(reste, t[i]!, t[(i + 1) % 3]!);
    if (!compte(dedans)) return null;
    if (compte(dehors)) hors.push(dehors);
    reste = dedans;
  }
  return hors;
}

const cases = (n: P, d: number): readonly [number, number, number, number] => {
  // Un plan et son opposé ont la même clé.
  const s = (Math.abs(n[2]) > 1e-3 ? n[2] : Math.abs(n[1]) > 1e-3 ? n[1] : n[0]) < 0 ? -1 : 1;
  return [Math.round(n[0] * s * 50), Math.round(n[1] * s * 50), Math.round(n[2] * s * 50), Math.round((d * s) / (2 * ECART_PLAN))];
};

/** Boîte à deux axes : x bas, y bas, x haut, y haut. */
type Boite = readonly [number, number, number, number];
const boiteDe = (p: readonly P2[]): Boite => {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const [x, y] of p) {
    if (x < a) a = x;
    if (y < b) b = y;
    if (x > c) c = x;
    if (y > d) d = y;
  }
  return [a, b, c, d];
};
/** Un contact de moins d'un dixième de millimètre n'est pas un recouvrement. */
const seTouchent = (a: Boite, b: Boite): boolean => a[0] < b[2] - 1e-4 && b[0] < a[2] - 1e-4 && a[1] < b[3] - 1e-4 && b[1] < a[3] - 1e-4;

interface Couvrante {
  readonly t: Triangle;
  /** Rang d'une face nue parmi les faces nues, −1 pour les autres surfaces. */
  readonly rang: number;
  readonly boite: Boite;
}
interface Plan {
  readonly axes: readonly [number, number];
  readonly entrees: Couvrante[];
  /** Grille posée à la première recherche : surfaces par case, et surfaces trop grandes pour y entrer. */
  grille?: { readonly pas: number; readonly cases: Map<string, Couvrante[]>; readonly grandes: Couvrante[] };
}

/** Surfaces rangées par plan puis par emprise : une recherche ne lit que celles qui touchent la surface donnée. */
class SurfacesParPlan {
  private readonly plans = new Map<string, Plan>();
  private readonly voisins = new Map<string, Plan[]>();

  ajouter(t: Triangle, rang: number): void {
    const cle = cases(t.n, scalaire(t.n, t.s[0])).join();
    let p = this.plans.get(cle);
    if (!p) {
      const [x, y, z] = t.n.map(Math.abs) as [number, number, number];
      this.plans.set(cle, (p = { axes: z >= x && z >= y ? [0, 1] : y >= x ? [0, 2] : [1, 2], entrees: [] }));
    }
    p.entrees.push({ t, rang, boite: boiteDe(t.s.map((q) => [q[p.axes[0]]!, q[p.axes[1]]!] as const)) });
  }

  /** Surfaces du plan de `t` dont l'emprise touche la sienne, des plus grandes aux plus petites. */
  chercher(t: Triangle, rang: number): Triangle[] {
    const [a, b, c, d] = cases(t.n, scalaire(t.n, t.s[0]));
    const cle = [a, b, c, d].join();
    let plans = this.voisins.get(cle);
    if (!plans) {
      plans = [];
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) for (let h = -1; h <= 1; h++) {
        const p = this.plans.get([a + i, b + j, c + k, d + h].join());
        if (p) plans.push(p);
      }
      this.voisins.set(cle, plans);
    }
    const vues = new Set<Couvrante>();
    for (const p of plans) {
      const boite = boiteDe(t.s.map((q) => [q[p.axes[0]]!, q[p.axes[1]]!] as const));
      const { pas, cases: g, grandes } = (p.grille ??= grilleDe(p.entrees));
      const voir = (l: readonly Couvrante[]) => {
        for (const x of l) if (x.rang < rang && seTouchent(x.boite, boite)) vues.add(x);
      };
      voir(grandes);
      const [x0, y0, x1, y1] = boite.map((v) => Math.floor(v / pas)) as [number, number, number, number];
      if ((x1 - x0 + 1) * (y1 - y0 + 1) > g.size) for (const l of g.values()) voir(l);
      else for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) voir(g.get(`${x},${y}`) ?? []);
    }
    return [...vues]
      .map((x) => x.t)
      .filter((x) => Math.abs(scalaire(x.n, t.n)) >= COS_PARALLELE && x.s.every((q) => Math.abs(scalaire(moins(q, t.s[0]), t.n)) <= ECART_PLAN))
      .sort((x, y) => y.aire - x.aire);
  }
}

/** Une surface qui prendrait plus de cases que cela se range à part. */
const CASES_MAX = 64;
function grilleDe(entrees: readonly Couvrante[]): NonNullable<Plan["grille"]> {
  const pas = Math.max(0.05, Math.sqrt(entrees.reduce((s, x) => s + (x.boite[2] - x.boite[0]) * (x.boite[3] - x.boite[1]), 0) / Math.max(1, entrees.length)));
  const parCase = new Map<string, Couvrante[]>(), grandes: Couvrante[] = [];
  for (const e of entrees) {
    const [x0, y0, x1, y1] = e.boite.map((v) => Math.floor(v / pas)) as [number, number, number, number];
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > CASES_MAX) grandes.push(e);
    else
      for (let x = x0; x <= x1; x++)
        for (let y = y0; y <= y1; y++) {
          const l = parCase.get(`${x},${y}`);
          if (l) l.push(e);
          else parCase.set(`${x},${y}`, [e]);
        }
  }
  return { pas, cases: parCase, grandes };
}

/** Un reste déborde de 2 mm sous l'ouvrage qui l'a découpé : bord à bord, l'écran montrerait par points le chant de l'ouvrage. */
const DEBORD = 0.002;
function deborder(p: readonly P2[], triangle: readonly P2[]): P2[] {
  const [cx, cy] = p.reduce<P2>(([x, y], q) => [x + q[0] / p.length, y + q[1] / p.length], [0, 0]);
  let r: P2[] = p.map(([x, y]) => {
    const l = Math.hypot(x - cx, y - cy) || 1;
    return [x + ((x - cx) / l) * DEBORD, y + ((y - cy) / l) * DEBORD];
  });
  // Jamais hors de la face d'origine.
  for (let i = 0; i < 3; i++) r = couper(r, triangle[i]!, triangle[(i + 1) % 3]!)[0];
  return compte(r) ? r : [...p];
}

interface Masque {
  readonly t: readonly P2[];
  readonly boite: Boite;
}
/** Au-delà, la surface se découpe d'abord en deux : chaque moitié ne voit que les masques qui la touchent. */
const MASQUES_MAX = 48;
/** Au-delà, le reste d'une surface est trop morcelé : elle est laissée entière et comptée. */
const MORCEAUX_MAX = 2000;

/** Parts de `p` hors de tous les masques ; `null` si rien ne la recouvre ; `"morcelee"` au-delà de la limite. */
function horsDesMasques(p: readonly P2[], masques: readonly Masque[]): P2[][] | null | "morcelee" {
  if (masques.length > MASQUES_MAX) {
    const [x0, y0, x1, y1] = boiteDe(p);
    const [a, b]: [P2, P2] = x1 - x0 > y1 - y0 ? [[(x0 + x1) / 2, y0], [(x0 + x1) / 2, y1]] : [[x0, (y0 + y1) / 2], [x1, (y0 + y1) / 2]];
    const moities = couper(p, a, b).filter(compte).map((m) => ({ m, l: masques.filter((x) => seTouchent(x.boite, boiteDe(m))) }));
    if (moities.length === 2 && moities.every((x) => x.l.length < 0.8 * masques.length)) {
      const sortie: P2[][] = [];
      let touche = false;
      for (const { m, l } of moities) {
        const r = horsDesMasques(m, l);
        if (r === "morcelee") return r;
        if (r) touche = true;
        sortie.push(...(r ?? [[...m]]));
      }
      return touche ? sortie : null;
    }
  }
  let morceaux: { readonly p: P2[]; readonly boite: Boite }[] = [{ p: [...p], boite: boiteDe(p) }];
  let touche = false;
  for (const x of masques) {
    morceaux = morceaux.flatMap((m) => {
      const r = seTouchent(m.boite, x.boite) ? retrancher(m.p, x.t) : null;
      if (!r) return [m];
      touche = true;
      return r.map((q) => ({ p: q, boite: boiteDe(q) }));
    });
    if (!morceaux.length) break;
    if (morceaux.length > MORCEAUX_MAX) return "morcelee";
  }
  return touche ? morceaux.map((m) => m.p) : null;
}

export interface SurfacesSansDouble {
  readonly tableaux: Tableau[];
  /** Surface retirée (m²). */
  readonly retiree: number;
  /** Triangles laissés entiers : trop morcelés pour être découpés. */
  readonly laissees: number;
}

/**
 * Retire des faces libres sans matière la part recouverte par une autre surface du même plan (la face d'un local sur le
 * dessus de sa dalle). Les deux surfaces s'afficheraient l'une à travers l'autre, par taches. La part non recouverte reste.
 */
export function retirerSurfacesEnDouble(json: Json, tableaux: readonly Tableau[]): SurfacesSansDouble {
  const sortie = tableaux.slice();
  const poses = [...posesDe(json)];
  const libre = poses.find((p) => p.noeud["name"] === NOM_GEOMETRIE_LIBRE && !p.noeud["extras"]);
  const mesh = libre && (json["meshes"] as Json[])[libre.noeud["mesh"] as number]!;
  const nues = ((mesh?.["primitives"] ?? []) as Json[]).filter((p) => p["material"] === undefined);
  if (!libre || !nues.length) return { tableaux: sortie, retiree: 0, laissees: 0 };
  // Couvrent une face libre nue : les objets, les faces libres qui portent une matière, puis chaque face nue déjà traitée.
  const surfaces = new SurfacesParPlan();
  for (const p of poses) for (const t of trianglesDe(json, tableaux, p.noeud["mesh"] as number, p.matrice, p === libre ? (x) => x["material"] !== undefined : undefined)) surfaces.ajouter(t, -1);
  let rang = 0;
  const aTraiter = nues.map((pr) => {
    const idx = tableaux[pr["indices"] as number]!, p = tableaux[(pr["attributes"] as Json)["POSITION"] as number]!;
    const l: { readonly ids: readonly [number, number, number]; readonly t: Triangle | null; readonly rang: number }[] = [];
    for (let i = 0; i + 2 < idx.length; i += 3) {
      const ids = [idx[i]!, idx[i + 1]!, idx[i + 2]!] as const;
      const s = ids.map((k) => appliquer(libre.matrice, p[3 * k]!, p[3 * k + 1]!, p[3 * k + 2]!)) as unknown as [P, P, P];
      const n = produit(moins(s[1], s[0]), moins(s[2], s[0])), a = Math.hypot(...n);
      const t: Triangle | null = a > 1e-10 ? { s, n: [n[0] / a, n[1] / a, n[2] / a], aire: a / 2 } : null;
      if (t) surfaces.ajouter(t, rang);
      l.push({ ids, t, rang: rang++ });
    }
    return { pr, l };
  });
  let retiree = 0, laissees = 0;
  for (const { pr, l } of aTraiter) {
    const ip = (pr["attributes"] as Json)["POSITION"] as number, inn = (pr["attributes"] as Json)["NORMAL"] as number, ii = pr["indices"] as number;
    const p = tableaux[ip]!, nm = tableaux[inn]!;
    const np: number[] = Array.from(p), nn: number[] = Array.from(nm), ni: number[] = [];
    let change = false;
    for (const { ids, t, rang: r } of l) {
      const autres = t ? surfaces.chercher(t, r) : [];
      if (!t || !autres.length) {
        ni.push(...ids);
        continue;
      }
      const e = moins(t.s[1], t.s[0]), le = Math.hypot(...e);
      const u: P = [e[0] / le, e[1] / le, e[2] / le], v = produit(t.n, u);
      const plan = (q: P): P2 => {
        const w = moins(q, t.s[0]);
        return [scalaire(w, u), scalaire(w, v)];
      };
      const masques = autres.map((x) => {
        const q = x.s.map(plan);
        if (aire2(q) < 0) q.reverse();
        return { t: q, boite: boiteDe(q) };
      });
      const morceaux = horsDesMasques(t.s.map(plan), masques);
      if (morceaux === "morcelee") laissees++;
      const apres = Array.isArray(morceaux) ? morceaux.reduce((z, m) => z + Math.abs(aire2(m)), 0) : t.aire;
      if (!Array.isArray(morceaux) || t.aire - apres < AIRE_MIN) {
        ni.push(...ids);
        continue;
      }
      change = true;
      retiree += t.aire - apres;
      for (const m of morceaux.map((x) => deborder(x, t.s.map(plan)))) {
        const base = np.length / 3;
        for (const [x, y] of m) for (let k = 0; k < 3; k++) {
          np.push(p[3 * ids[0] + k]! + x * u[k]! + y * v[k]!);
          nn.push(nm[3 * ids[0] + k]!);
        }
        for (let k = 1; k + 1 < m.length; k++) ni.push(base, base + k, base + k + 1);
      }
    }
    if (!change) continue;
    // Sommets encore employés seulement.
    const rangs = new Map<number, number>();
    const idx2 = ni.map((i) => rangs.get(i) ?? (rangs.set(i, rangs.size), rangs.size - 1));
    const garder = (q: readonly number[]) => Float32Array.from([...rangs.keys()].flatMap((i) => [q[3 * i]!, q[3 * i + 1]!, q[3 * i + 2]!]));
    sortie[ip] = garder(np);
    sortie[inn] = garder(nn);
    sortie[ii] = Uint32Array.from(idx2);
  }
  // Une primitive vidée ne s'écrit pas en glTF ; un nœud sans maillage, si.
  const restent = (mesh!["primitives"] as Json[]).filter((x) => sortie[x["indices"] as number]!.length > 0);
  if (restent.length) mesh!["primitives"] = restent;
  else delete libre.noeud["mesh"];
  return { tableaux: sortie, retiree, laissees };
}

/** Une face peinte posée sur un ouvrage passe 3 mm devant lui : assez pour que l'écran choisisse, trop peu pour se voir. */
const DEVANT = 0.003;

/**
 * Avance les faces libres qui portent une matière (le revêtement d'un local) devant l'ouvrage du même plan, dont la face
 * se montrerait par taches à travers elles. La personne a peint cette face : c'est elle qui se voit. Rend la surface avancée (m²).
 */
export function avancerFacesPeintes(json: Json, tableaux: readonly Tableau[]): { readonly tableaux: Tableau[]; readonly avancee: number } {
  const sortie = tableaux.slice();
  const poses = [...posesDe(json)];
  const libre = poses.find((p) => p.noeud["name"] === NOM_GEOMETRIE_LIBRE && !p.noeud["extras"]);
  const peintes = libre ? ((json["meshes"] as Json[])[libre.noeud["mesh"] as number]!["primitives"] as Json[]).filter((p) => p["material"] !== undefined) : [];
  if (!libre || !peintes.length) return { tableaux: sortie, avancee: 0 };
  const surfaces = new SurfacesParPlan();
  for (const p of poses) if (p !== libre) for (const t of trianglesDe(json, tableaux, p.noeud["mesh"] as number, p.matrice)) surfaces.ajouter(t, -1);
  let avancee = 0;
  for (const pr of peintes) {
    const ip = (pr["attributes"] as Json)["POSITION"] as number, idx = tableaux[pr["indices"] as number]!, p = tableaux[ip]!;
    /** Par plan de la face : sommets et sens où avancer. Une face avance d'un seul tenant. */
    const plans = new Map<string, { readonly n: P; readonly sommets: Set<number>; sens: number; aire: number }>();
    for (let i = 0; i + 2 < idx.length; i += 3) {
      const ids = [idx[i]!, idx[i + 1]!, idx[i + 2]!];
      const s = ids.map((k) => appliquer(libre.matrice, p[3 * k]!, p[3 * k + 1]!, p[3 * k + 2]!)) as unknown as [P, P, P];
      const n0 = produit(moins(s[1], s[0]), moins(s[2], s[0])), l = Math.hypot(...n0);
      if (!(l > 1e-10)) continue;
      const n: P = [n0[0] / l, n0[1] / l, n0[2] / l];
      const cle = cases(n, scalaire(n, s[0])).join();
      let q = plans.get(cle);
      if (!q) plans.set(cle, (q = { n, sommets: new Set(), sens: 0, aire: 0 }));
      ids.forEach((k) => q.sommets.add(k));
      q.aire += l / 2;
      // Devant = du côté où l'ouvrage montre sa face ; le plus grand décide.
      const dessous = q.sens ? undefined : surfaces.chercher({ s, n, aire: l / 2 }, 0)[0];
      if (dessous) q.sens = scalaire(dessous.n, q.n) > 0 ? 1 : -1;
    }
    const avancees = [...plans.values()].filter((q) => q.sens);
    if (!avancees.length) continue;
    const r = Float32Array.from(p);
    for (const q of avancees) {
      avancee += q.aire;
      for (const k of q.sommets) for (let e = 0; e < 3; e++) r[3 * k + e] = p[3 * k + e]! + DEVANT * q.sens * q.n[e]!;
    }
    sortie[ip] = r;
  }
  return { tableaux: sortie, avancee };
}

/** Part du plancher de l'étage qu'une sous-face doit couvrir pour le fermer ; en dessous, c'est un palier, une poutre ou un linteau. */
const PART_DALLE = 0.25;
/** La coupe passe juste sous la dalle. */
const JEU_COUPE = 0.01;

/**
 * Hauteur où couper la vue d'un étage : juste sous la plus basse des dalles qui le ferment, lue dans la géométrie. Une dalle
 * est un objet qui a un dessous horizontal dans la moitié haute de l'étage et un dessus au plus haut de l'étage ou plus haut ;
 * une sous-face qui couvre moins du quart du plancher (palier, poutre, linteau) ne compte pas. `null` : aucune dalle au-dessus.
 * `surface` : surface des locaux de l'étage (m²) ; sans local, le plancher se lit dans la géométrie, borné à l'emprise des
 * ouvrages debout dans l'étage : un terrain au même niveau n'est pas un plancher.
 */
export function coupesDesEtages(json: Json, tableaux: readonly Tableau[], etages: readonly { readonly altitude: number; readonly hauteur: number; readonly surface?: number }[]): (number | null)[] {
  if (!etages.length) return [];
  const dessus = new Map<number, number>();
  const objets: { readonly bas: Map<number, number>; readonly haut: number }[] = [];
  const debout: { readonly z0: number; readonly z1: number; readonly boite: Boite }[] = [];
  for (const p of posesDe(json)) {
    const bas = new Map<number, number>();
    let haut = -Infinity, z0 = Infinity, z1 = -Infinity;
    const coins: P2[] = [];
    for (const t of trianglesDe(json, tableaux, p.noeud["mesh"] as number, p.matrice)) {
      for (const [x, y, z] of t.s) {
        coins.push([x, y]);
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
      if (Math.abs(t.n[2]) < 0.999) continue;
      const z = Math.round(t.s[0][2] * 1000);
      if (t.n[2] > 0) {
        haut = Math.max(haut, z / 1000);
        dessus.set(z, (dessus.get(z) ?? 0) + t.aire);
      } else bas.set(z, (bas.get(z) ?? 0) + t.aire);
    }
    debout.push({ z0, z1, boite: boiteDe(coins) });
    if (bas.size && haut > -Infinity) objets.push({ bas, haut });
  }
  return etages.map(({ altitude, hauteur, surface }) => {
    const sommet = altitude + hauteur;
    const dessous = new Map<number, number>();
    for (const o of objets) {
      if (o.haut < sommet - 0.1) continue;
      for (const [z, a] of o.bas) if (z / 1000 > altitude + hauteur / 2 && z / 1000 < sommet - ECART_PLAN) dessous.set(z, (dessous.get(z) ?? 0) + a);
    }
    const milieu = altitude + hauteur / 2;
    const boites = debout.filter((o) => o.z0 < milieu && o.z1 > milieu).map((o) => o.boite);
    const emprise = boites.length ? (([x0, y0, x1, y1]: Boite) => (x1 - x0) * (y1 - y0))(boiteDe(boites.flatMap(([x0, y0, x1, y1]): P2[] => [[x0, y0], [x1, y1]]))) : Infinity;
    const plancher = surface || Math.min(emprise, Math.max(0, ...[...dessus].filter(([z]) => Math.abs(z / 1000 - altitude) <= 0.1).map(([, a]) => a))) || Math.max(0, ...dessous.values());
    const dalles = [...dessous].filter(([, a]) => a >= PART_DALLE * plancher).map(([z]) => z);
    return dalles.length ? Math.min(...dalles) / 1000 - JEU_COUPE : null;
  });
}
