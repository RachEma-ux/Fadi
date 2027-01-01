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

/**
 * Travail fait depuis le chargement : surfaces, morceaux, arêtes, cases et sommets lus. Les essais y lisent si le travail suit
 * la taille du dessin ; un temps dépendrait de la charge de la machine.
 */
export const travailSurfaces = { lectures: 0 };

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

/**
 * Chaque maillage posé, avec sa matrice dans le repère de la Planche. `situe` : lu d'une source géographique, ou posé dessous.
 * `calque` : calque animé de l'objet ; deux surfaces de calques différents se séparent pendant la présentation.
 */
function* posesDe(json: Json): Generator<{ readonly noeud: Json; readonly matrice: readonly number[]; readonly situe: boolean; readonly calque?: string }> {
  const noeuds = (json["nodes"] ?? []) as Json[];
  function* parcourir(i: number, m: readonly number[], profondeur: number, dessus: boolean, porte?: string): Generator<{ noeud: Json; matrice: readonly number[]; situe: boolean; calque?: string }> {
    const n = noeuds[i];
    if (!n || profondeur > 40) return;
    const w = composer(m, n), situe = dessus || n["extras"]?.["situe"] === true;
    const calque = porte ?? (n["extras"]?.["fadi"]?.["calquePresentation"] as string | undefined);
    if (typeof n["mesh"] === "number") yield { noeud: n, matrice: w, situe, ...(calque ? { calque } : {}) };
    for (const c of (n["children"] ?? []) as number[]) yield* parcourir(c, w, profondeur + 1, situe, calque);
  }
  for (const s of (json["scenes"] ?? []) as Json[])
    for (const r of (s["nodes"] ?? []) as number[]) for (const c of (noeuds[r]?.["children"] ?? []) as number[]) yield* parcourir(c, IDENTITE, 1, false);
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
        travailSurfaces.lectures += l.length;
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
    travailSurfaces.lectures += 2 * masques.length;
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
    travailSurfaces.lectures += morceaux.length;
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
 * Un objet situé ne découpe rien : il s'écarte (`ecarterObjetsSitues`). Le dessous d'un calque animé non plus : l'objet levé ou
 * caché, le sol qui le portait se voit.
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
  for (const p of poses) if (!p.situe) for (const t of trianglesDe(json, tableaux, p.noeud["mesh"] as number, p.matrice, p === libre ? (x) => x["material"] !== undefined : undefined)) if (!p.calque || t.n[2] > -COS_PARALLELE) surfaces.ajouter(t, -1);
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
  for (const p of poses) if (p !== libre && !p.situe) for (const t of trianglesDe(json, tableaux, p.noeud["mesh"] as number, p.matrice)) surfaces.ajouter(t, -1);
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

/**
 * Un objet situé (parcelle, voirie, relevé) posé dans le plan d'une face libre s'écarte de 3 mm : au-dessus d'une face nue,
 * au-dessous d'une face peinte. Les autres ouvrages gardent leur place et leur forme, avec ou sans lui. Rend le nombre
 * d'objets écartés.
 */
export function ecarterObjetsSitues(json: Json, tableaux: readonly Tableau[]): number {
  const poses = [...posesDe(json)];
  const libre = poses.find((p) => p.noeud["name"] === NOM_GEOMETRIE_LIBRE && !p.noeud["extras"]);
  if (!libre || !poses.some((p) => p.situe)) return 0;
  const surfaces = new SurfacesParPlan(), peints = new Set<Triangle>();
  for (const peinte of [false, true])
    for (const t of trianglesDe(json, tableaux, libre.noeud["mesh"] as number, libre.matrice, (x) => (x["material"] !== undefined) === peinte)) {
      if (Math.abs(t.n[2]) < COS_PARALLELE) continue;
      surfaces.ajouter(t, -1);
      if (peinte) peints.add(t);
    }
  const noeuds = json["nodes"] as Json[];
  let ecartes = 0;
  // Un objet s'écarte d'un seul tenant, avec ce qu'il contient.
  const racines = ((json["scenes"] ?? []) as Json[]).flatMap((s) => (s["nodes"] ?? []) as number[]).flatMap((r) => (noeuds[r]?.["children"] ?? []) as number[]);
  for (const i of racines) {
    const n = noeuds[i]!;
    if (n["extras"]?.["situe"] !== true) continue;
    let sens = 0;
    for (const p of posesDe({ scenes: [{ nodes: [0] }], nodes: [{ children: [i + 1] }, ...noeuds.map((x) => (x["children"] ? { ...x, children: (x["children"] as number[]).map((c) => c + 1) } : x))] })) {
      for (const t of trianglesDe(json, tableaux, p.noeud["mesh"] as number, p.matrice)) {
        if (Math.abs(t.n[2]) < COS_PARALLELE) continue;
        const contre = surfaces.chercher(t, 0);
        if (contre.length) sens = contre.some((x) => peints.has(x)) ? -1 : 1;
        if (sens < 0) break;
      }
      if (sens < 0) break;
    }
    if (!sens) continue;
    const m = composer(IDENTITE, n);
    m[14]! += DEVANT * sens;
    delete n["translation"];
    n["matrix"] = m;
    ecartes++;
  }
  return ecartes;
}

/** Locaux dont le sol est le dessus d'un objet de calque animé : leur étiquette le suit. `sols` : un point du sol de chaque local. */
export function locauxDesCalques(json: Json, tableaux: readonly Tableau[], sols: readonly { readonly id: string; readonly x: number; readonly y: number; readonly z: number }[]): ReadonlyMap<string, string> {
  const r = new Map<string, string>();
  for (const p of posesDe(json)) {
    if (!p.calque) continue;
    for (const t of trianglesDe(json, tableaux, p.noeud["mesh"] as number, p.matrice))
      if (t.n[2] > COS_PARALLELE)
        for (const s of sols)
          if (!r.has(s.id) && Math.abs(t.s[0][2] - s.z) < SOL_DU_LOCAL && dansTriangle([s.x, s.y], t.s.map(([x, y]): P2 => [x, y]))) r.set(s.id, p.calque);
  }
  return r;
}
/** Entre le sol d'un local et le dessus de sa dalle : un revêtement. */
const SOL_DU_LOCAL = 0.1;

/** Part du plancher de l'étage qu'une sous-face doit couvrir pour le fermer ; en dessous, c'est un palier, une poutre ou un linteau. */
const PART_DALLE = 0.25;
/** La coupe passe juste sous la dalle. */
const JEU_COUPE = 0.01;

/**
 * Hauteur où couper la vue d'un étage : juste sous la plus basse des dalles qui le ferment, lue dans la géométrie. Une dalle
 * est un objet qui a un dessous horizontal dans la moitié haute de l'étage et un dessus au plus haut de l'étage ou plus haut ;
 * une sous-face qui couvre moins du quart du plancher (palier, poutre, linteau) ne compte pas. `null` : aucune dalle au-dessus.
 * `surface` : surface des locaux de l'étage (m²) ; sans local, le plancher se lit dans la géométrie, borné à l'emprise des
 * ouvrages debout dans l'étage : un terrain au même niveau n'est pas un plancher. Un objet situé (bâtiment voisin, relevé)
 * ne compte que si aucune autre dalle ne ferme l'étage.
 */
export function coupesDesEtages(json: Json, tableaux: readonly Tableau[], etages: readonly { readonly altitude: number; readonly hauteur: number; readonly surface?: number }[]): (number | null)[] {
  if (!etages.length) return [];
  const poses = [...posesDe(json)], projet = poses.filter((p) => !p.situe);
  const coupes = coupesSelon(json, tableaux, etages, projet);
  return projet.length === poses.length || !coupes.includes(null) ? coupes : coupesSelon(json, tableaux, etages, poses).map((c, i) => coupes[i] ?? c);
}
function coupesSelon(json: Json, tableaux: readonly Tableau[], etages: Parameters<typeof coupesDesEtages>[2], poses: Iterable<{ readonly noeud: Json; readonly matrice: readonly number[] }>): (number | null)[] {
  const dessus = new Map<number, number>();
  const objets: { readonly bas: Map<number, number>; readonly haut: number }[] = [];
  const debout: { readonly z0: number; readonly z1: number; readonly boite: Boite }[] = [];
  for (const p of poses) {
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

/** Un ouvrage qui affleure s'arrête 5 cm sous la surface qu'il traverse, ou à la moitié de l'épaisseur traversée si elle est plus fine. */
const RETRAIT = 0.05;
/** Un ouvrage dépasse un autre s'il sort de sa hauteur d'au moins 1 cm, vers le haut ou vers le bas. */
const DEPASSE = 0.01;
/** Un sommet recule si l'autre surface le dépasse de 5 mm tout autour ; au bord, il tient la jonction avec ses voisins. */
const AUTOUR = [0, 1, 2, 3, 4, 5, 6, 7].map((k): P2 => [0.005 * Math.cos((k * Math.PI) / 4), 0.005 * Math.sin((k * Math.PI) / 4)]);

const dansTriangle = (q: P2, [a, b, c]: readonly P2[]): boolean => {
  const cote = (u: P2, v: P2) => (v[0] - u[0]) * (q[1] - u[1]) - (v[1] - u[1]) * (q[0] - u[0]);
  const x = cote(a!, b!), y = cote(b!, c!), z = cote(c!, a!);
  return (x >= -1e-9 && y >= -1e-9 && z >= -1e-9) || (x <= 1e-9 && y <= 1e-9 && z <= 1e-9);
};

/** Au-delà de ce nombre de triangles, un maillage importé garde ses faces telles quelles : le chercher partout figerait la page. */
export const TRIANGLES_MAX = 50_000;
const estDense = (json: Json, tableaux: readonly Tableau[], mesh: number): boolean =>
  ((json["meshes"] as Json[])[mesh]!["primitives"] as Json[]).reduce((s, pr) => s + tableaux[pr["indices"] as number]!.length / 3, 0) > TRIANGLES_MAX;

const estOpaque = (json: Json) => (pr: Json): boolean => ((json["materials"] as Json[] | undefined)?.[pr["material"] as number]?.["alphaMode"] ?? "OPAQUE") === "OPAQUE";

/**
 * Un ouvrage qui en dépasse un autre et s'arrête à sa surface (un mur du sous-sol au ras du dessus de la dalle) montre son
 * chant par points tout autour. Si sa face horizontale est entièrement recouverte, elle s'arrête plus bas, dans l'épaisseur
 * traversée : seule la dalle se voit. Un ouvrage contenu dans l'épaisseur de l'autre (une plaque encastrée) n'est jamais
 * caché ; un vitrage, un objet situé ou un objet d'un autre calque animé ne cache rien. Rend le nombre de faces reculées.
 */
export function reculerFacesTraversantes(json: Json, tableaux: readonly Tableau[]): { readonly tableaux: Tableau[]; readonly reculees: number } {
  const sortie = tableaux.slice();
  const poses = [...posesDe(json)];
  const emplois = new Map<number, number>();
  for (const p of poses) emplois.set(p.noeud["mesh"] as number, (emplois.get(p.noeud["mesh"] as number) ?? 0) + 1);
  const surfaces = new SurfacesParPlan();
  const poseDe = new Map<Triangle, number>();
  const hauteurs: { bas: number; haut: number }[] = [];
  const faces: { readonly pose: number; readonly z: number; readonly sens: number; readonly triangles: Triangle[] }[] = [];
  poses.forEach((p, i) => {
    const h = { bas: Infinity, haut: -Infinity };
    hauteurs.push(h);
    if ((p.noeud["name"] === NOM_GEOMETRIE_LIBRE && !p.noeud["extras"]) || p.situe) return;
    // Une face recule dans le repère de son maillage : un maillage posé plusieurs fois ou tourné reste tel quel.
    const mobile = emplois.get(p.noeud["mesh"] as number) === 1 && IDENTITE.every((v, k) => p.matrice[k] === v);
    const plans = new Map<string, (typeof faces)[number]>();
    for (const t of trianglesDe(json, tableaux, p.noeud["mesh"] as number, p.matrice))
      for (const q of t.s) {
        if (q[2] < h.bas) h.bas = q[2];
        if (q[2] > h.haut) h.haut = q[2];
      }
    for (const t of trianglesDe(json, tableaux, p.noeud["mesh"] as number, p.matrice, estOpaque(json))) {
      if (Math.abs(t.n[2]) < COS_PARALLELE) continue;
      poseDe.set(t, i);
      surfaces.ajouter(t, -1);
      if (!mobile) continue;
      const sens = Math.sign(t.n[2]), cle = `${sens},${Math.round(t.s[0][2] * 1000)}`;
      const f = plans.get(cle);
      if (f) f.triangles.push(t);
      else plans.set(cle, { pose: i, z: t.s[0][2], sens, triangles: [t] });
    }
    faces.push(...plans.values());
  });
  const epaisseurDerriere = (pose: number, z: number, sens: number): number => (sens > 0 ? z - hauteurs[pose]!.bas : hauteurs[pose]!.haut - z);
  const depasse = (a: number, b: number): boolean => hauteurs[a]!.bas < hauteurs[b]!.bas - DEPASSE || hauteurs[a]!.haut > hauteurs[b]!.haut + DEPASSE;
  const reculees = new Set<Triangle>();
  const reculs = new Map<number, { readonly recul: number; readonly sommets: Set<string> }[]>();
  const cleDe = (x: number, y: number, z: number) => `${x},${y},${z}`;
  let nombre = 0;
  // Les plus petites d'abord : de deux faces qui se recouvrent, la plus grande reste.
  const triees = faces.map((f) => ({ f, aire: f.triangles.reduce((s, t) => s + t.aire, 0) })).sort((a, b) => a.aire - b.aire);
  for (const { f } of triees) {
    const sommets = new Set<string>();
    let retrait = RETRAIT;
    const couverte = f.triangles.every((t) => {
      const dessus = surfaces.chercher(t, 0).filter((x) => poseDe.get(x) !== f.pose && poses[poseDe.get(x)!]!.calque === poses[f.pose]!.calque && !reculees.has(x) && x.n[2] * f.sens > 0 && depasse(f.pose, poseDe.get(x)!));
      for (const x of dessus) retrait = Math.min(retrait, epaisseurDerriere(poseDe.get(x)!, f.z, f.sens) / 2);
      const masques = dessus.map((x) => {
        const q = x.s.map(([a, b]): P2 => [a, b]);
        if (aire2(q) < 0) q.reverse();
        return { t: q, boite: boiteDe(q) };
      });
      if (!masques.length) return false;
      const p = t.s.map(([a, b]): P2 => [a, b]);
      const reste = horsDesMasques(aire2(p) < 0 ? p.reverse() : p, masques);
      if (!Array.isArray(reste) || reste.length) return false;
      for (const [x, y, z] of t.s) if (AUTOUR.every(([a, b]) => masques.some((m) => dansTriangle([x + a, y + b], m.t)))) sommets.add(cleDe(x, y, z));
      return true;
    });
    if (!couverte) continue;
    for (const t of f.triangles) reculees.add(t);
    if (!sommets.size) continue;
    const mesh = poses[f.pose]!.noeud["mesh"] as number;
    reculs.set(mesh, [...(reculs.get(mesh) ?? []), { recul: retrait * f.sens, sommets }]);
    nombre++;
  }
  for (const [mesh, l] of reculs)
    for (const pr of (json["meshes"] as Json[])[mesh]!["primitives"] as Json[]) {
      const ip = (pr["attributes"] as Json)["POSITION"] as number, p = tableaux[ip]!, r = Float32Array.from(p);
      for (let k = 0; k < p.length; k += 3) for (const { recul, sommets } of l) if (sommets.has(cleDe(p[k]!, p[k + 1]!, p[k + 2]!))) r[k + 2]! -= recul;
      sortie[ip] = r;
    }
  return { tableaux: sortie, reculees: nombre };
}

/**
 * Retire d'un ouvrage opaque les triangles entièrement collés à d'autres ouvrages opaques (le chant d'une dalle contre la
 * façade) : personne ne les voit, mais leur bord perce par points entre les surfaces voisines. Un vitrage ne cache rien, une
 * face libre n'est pas un ouvrage, un objet situé manque dans la copie sans position, deux calques animés se séparent :
 * leurs contacts restent. Rend le nombre de triangles retirés.
 */
export function retirerContacts(json: Json, tableaux: readonly Tableau[]): { readonly tableaux: Tableau[]; readonly retires: number } {
  const sortie = tableaux.slice();
  const opaque = estOpaque(json);
  const toutes = [...posesDe(json)], emplois = new Map<number, number>();
  for (const p of toutes) emplois.set(p.noeud["mesh"] as number, (emplois.get(p.noeud["mesh"] as number) ?? 0) + 1);
  const poses = toutes.filter((p) => !(p.noeud["name"] === NOM_GEOMETRIE_LIBRE && !p.noeud["extras"]) && !p.situe && !estDense(json, tableaux, p.noeud["mesh"] as number));
  const surfaces = new SurfacesParPlan();
  const poseDe = new Map<Triangle, number>();
  poses.forEach((p, i) => {
    for (const t of trianglesDe(json, tableaux, p.noeud["mesh"] as number, p.matrice, opaque)) {
      poseDe.set(t, i);
      surfaces.ajouter(t, -1);
    }
  });
  const cache = (t: Triangle, pose: number): boolean => {
    const contre = surfaces.chercher(t, 0).filter((x) => poseDe.get(x) !== pose && poses[poseDe.get(x)!]!.calque === poses[pose]!.calque && scalaire(x.n, t.n) < 0);
    if (!contre.length) return false;
    const e = moins(t.s[1], t.s[0]), l = Math.hypot(...e), u: P = [e[0] / l, e[1] / l, e[2] / l], v = produit(t.n, u);
    const plan = (q: P): P2 => [scalaire(moins(q, t.s[0]), u), scalaire(moins(q, t.s[0]), v)];
    const reste = horsDesMasques(t.s.map(plan), contre.map((x) => {
      const q = x.s.map(plan);
      if (aire2(q) < 0) q.reverse();
      return { t: q, boite: boiteDe(q) };
    }));
    return Array.isArray(reste) && !reste.length;
  };
  let retires = 0;
  poses.forEach((pose, i) => {
    // Un maillage posé plusieurs fois ne se touche pas partout : il reste entier.
    if (emplois.get(pose.noeud["mesh"] as number) !== 1) return;
    const mesh = (json["meshes"] as Json[])[pose.noeud["mesh"] as number]!;
    for (const pr of mesh["primitives"] as Json[]) {
      if (!opaque(pr)) continue;
      const p = tableaux[(pr["attributes"] as Json)["POSITION"] as number]!, idx = tableaux[pr["indices"] as number]!;
      const garder: number[] = [];
      for (let k = 0; k + 2 < idx.length; k += 3) {
        const ids = [idx[k]!, idx[k + 1]!, idx[k + 2]!];
        const s = ids.map((q) => appliquer(pose.matrice, p[3 * q]!, p[3 * q + 1]!, p[3 * q + 2]!)) as unknown as [P, P, P];
        const n = produit(moins(s[1], s[0]), moins(s[2], s[0])), l = Math.hypot(...n);
        if (l > 1e-10 && cache({ s, n: [n[0] / l, n[1] / l, n[2] / l], aire: l / 2 }, i)) retires++;
        else garder.push(...ids);
      }
      if (garder.length === idx.length) continue;
      // Sommets encore employés seulement.
      const rangs = new Map<number, number>();
      sortie[pr["indices"] as number] = Uint32Array.from(garder, (x) => rangs.get(x) ?? (rangs.set(x, rangs.size), rangs.size - 1));
      for (const a of Object.values(pr["attributes"] as Record<string, number>)) {
        const v = tableaux[a]!, g = (3 * v.length) / p.length;
        sortie[a] = Float32Array.from([...rangs.keys()].flatMap((x) => [...v.subarray(g * x, g * (x + 1))]));
      }
    }
    // Une primitive vidée ne s'écrit pas en glTF ; un nœud sans maillage, si.
    const restent = (mesh["primitives"] as Json[]).filter((x) => sortie[x["indices"] as number]!.length > 0);
    if (restent.length) mesh["primitives"] = restent;
    else delete pose.noeud["mesh"];
  });
  return { tableaux: sortie, retires };
}

/** Un sommet à moins de deux dixièmes de millimètre d'une arête est sur elle. */
const SUR_ARETE = 2e-4;
/** Deux arêtes de même direction (sinus de l'angle). */
const SIN_ALIGNEE = 1e-3;
/** Cases où chercher les sommets proches d'une arête : 50 cm de côté, divisées tant qu'elles en portent trop, jusqu'à 1 mm. */
const CASE = 0.5;
const CASE_MIN = 0.001;
const SOMMETS_PAR_CASE = 32;

/**
 * Une arête longue contre plusieurs courtes laisse passer des points entre les surfaces : l'écran arrondit chaque arête à
 * part. Chaque arête reçoit ici les sommets des surfaces du même plan qui la longent ; formes, normales et motifs ne
 * changent pas. Un objet situé reçoit des sommets et n'en donne pas : ses voisins restent les mêmes avec et sans lui.
 */
export function joindreAretes(json: Json, tableaux: readonly Tableau[]): { readonly tableaux: Tableau[]; readonly ajoutes: number } {
  const sortie = tableaux.slice();
  const poses = [...posesDe(json)].filter((p) => !estDense(json, tableaux, p.noeud["mesh"] as number));
  interface Sommet {
    readonly p: P;
    /** Arêtes qui en partent : direction, et normale de leur surface. */
    readonly aretes: { readonly u: P; readonly n: P }[];
  }
  const sommets = new Map<string, Sommet>();
  const grille = new Map<number, Case>();
  /** Sommets d'une case ; trop nombreux, ils se rangent dans des cases huit fois plus petites. */
  interface Case {
    readonly sommets: Sommet[];
    fines?: Map<number, Case>;
  }
  // Deux cases éloignées de 65 536 côtés peuvent partager une clé : la distance à l'arête les départage.
  const cleCase = (x: number, y: number, z: number) => ((x & 0x1ffff) * 0x20000 + (y & 0x1ffff)) * 0x20000 + (z & 0x1ffff);
  const ranger = (g: Map<number, Case>, cote: number, s: Sommet): void => {
    const cle = cleCase(Math.floor(s.p[0] / cote), Math.floor(s.p[1] / cote), Math.floor(s.p[2] / cote));
    const c = g.get(cle);
    if (!c) return void g.set(cle, { sommets: [s] });
    if (c.fines) return ranger(c.fines, cote / 8, s);
    c.sommets.push(s);
    if (c.sommets.length <= SOMMETS_PAR_CASE || cote < CASE_MIN) return;
    c.fines = new Map();
    for (const x of c.sommets.splice(0)) ranger(c.fines, cote / 8, x);
  };
  /** Lit les sommets des cases proches du segment a → b. */
  const lireAutour = (g: Map<number, Case>, cote: number, a: P, b: P, voir: (s: Sommet) => void): void => {
    const v = moins(b, a), l = Math.hypot(v[0], v[1], v[2]), pas = Math.max(1, Math.ceil(l / cote));
    // Un sommet posé sur l'arête est à moins d'un demi-pas d'un de ces points, mesuré le long de l'arête.
    const demi = v.map((x) => Math.abs(x) / (2 * pas) + SUR_ARETE) as unknown as P;
    const vues = new Set<number>();
    for (let i = 0; i < pas; i++) {
      const f = (i + 0.5) / pas, q: P = [a[0] + v[0] * f, a[1] + v[1] * f, a[2] + v[2] * f];
      for (let x = Math.floor((q[0] - demi[0]) / cote); x <= Math.floor((q[0] + demi[0]) / cote); x++)
        for (let y = Math.floor((q[1] - demi[1]) / cote); y <= Math.floor((q[1] + demi[1]) / cote); y++)
          for (let z = Math.floor((q[2] - demi[2]) / cote); z <= Math.floor((q[2] + demi[2]) / cote); z++) {
            const cle = cleCase(x, y, z);
            if (vues.has(cle)) continue;
            vues.add(cle);
            const c = g.get(cle);
            travailSurfaces.lectures += 1 + (c?.sommets.length ?? 0);
            if (!c) continue;
            if (!c.fines) {
              c.sommets.forEach(voir);
              continue;
            }
            // Part du segment qui traverse la case.
            let t0 = 0, t1 = 1;
            [x, y, z].forEach((k, e) => {
              const bas = k * cote - SUR_ARETE - a[e]!, haut = (k + 1) * cote + SUR_ARETE - a[e]!;
              if (Math.abs(v[e]!) < 1e-12) {
                if (bas > 0 || haut < 0) t1 = -1;
              } else {
                t0 = Math.max(t0, Math.min(bas / v[e]!, haut / v[e]!));
                t1 = Math.min(t1, Math.max(bas / v[e]!, haut / v[e]!));
              }
            });
            const en = (t: number): P => [a[0] + v[0] * t, a[1] + v[1] * t, a[2] + v[2] * t];
            if (t0 <= t1) lireAutour(c.fines, cote / 8, en(t0), en(t1), voir);
          }
    }
  };
  const cleSommet = (p: P) => `${Math.round(p[0] * 1e4)},${Math.round(p[1] * 1e4)},${Math.round(p[2] * 1e4)}`;
  const noter = (p: P, vers: P, n: P) => {
    const l = Math.hypot(...vers);
    if (l < 1e-6) return;
    const cle = cleSommet(p);
    let s = sommets.get(cle);
    if (!s) {
      sommets.set(cle, (s = { p, aretes: [] }));
      ranger(grille, CASE, s);
    }
    const u: P = [vers[0] / l, vers[1] / l, vers[2] / l];
    travailSurfaces.lectures += s.aretes.length;
    if (!s.aretes.some((d) => Math.abs(scalaire(d.u, u)) > 1 - 1e-7 && Math.abs(scalaire(d.n, n)) >= COS_PARALLELE)) s.aretes.push({ u, n });
  };
  for (const p of poses.filter((x) => !x.situe))
    for (const { s, n } of trianglesDe(json, tableaux, p.noeud["mesh"] as number, p.matrice))
      for (let k = 0; k < 3; k++) {
        const a = s[k]!, b = s[(k + 1) % 3]!;
        noter(a, moins(b, a), n);
        noter(b, moins(a, b), n);
      }
  interface Pose {
    readonly t: number;
    readonly s: Sommet;
  }
  const memoire = new Map<string, readonly Pose[]>();
  /** Sommets posés sur l'arête a → b au départ d'une arête qui la longe, dans l'ordre, chacun avec sa place de 0 à 1. */
  const longent = (a: P, b: P, cle: string): readonly Pose[] => {
    const connu = memoire.get(cle);
    if (connu) return connu;
    const v = moins(b, a), l = Math.hypot(v[0], v[1], v[2]), u: P = [v[0] / l, v[1] / l, v[2] / l];
    const r: Pose[] = [];
    if (l > 10 * SUR_ARETE) {
      lireAutour(grille, CASE, a, b, (s) => {
        const x = s.p[0] - a[0], y = s.p[1] - a[1], z = s.p[2] - a[2], t = x * u[0] + y * u[1] + z * u[2];
        if (t < 5 * SUR_ARETE || t > l - 5 * SUR_ARETE || Math.hypot(x - t * u[0], y - t * u[1], z - t * u[2]) > SUR_ARETE) return;
        if (s.aretes.some((d) => Math.hypot(...produit(d.u, u)) < SIN_ALIGNEE)) r.push({ t: t / l, s });
      });
      r.sort((x, y) => x.t - y.t);
    }
    memoire.set(cle, r);
    return r;
  };
  /** Ceux qui bordent une surface du plan de normale `n`. */
  const surArete = (a: P, b: P, n: P): { readonly t: number; readonly p: P }[] => {
    const ka = cleSommet(a), kb = cleSommet(b), l = moins(b, a), long = Math.hypot(...l);
    const inverse = ka > kb, trouves = inverse ? longent(b, a, `${kb}/${ka}`) : longent(a, b, `${ka}/${kb}`);
    if (!trouves.length) return [];
    const u: P = [l[0] / long, l[1] / long, l[2] / long];
    const r = trouves.filter(({ s }) => s.aretes.some((d) => Math.abs(scalaire(d.n, n)) >= COS_PARALLELE && Math.hypot(...produit(d.u, u)) < SIN_ALIGNEE)).map(({ t, s }) => ({ t: inverse ? 1 - t : t, p: s.p }));
    return inverse ? r.reverse() : r;
  };
  let ajoutes = 0;
  const posesParMesh = new Map<number, (readonly number[])[]>();
  for (const p of poses) posesParMesh.set(p.noeud["mesh"] as number, [...(posesParMesh.get(p.noeud["mesh"] as number) ?? []), p.matrice]);
  for (const [mesh, matrices] of posesParMesh)
    for (const pr of (json["meshes"] as Json[])[mesh]!["primitives"] as Json[]) {
      const attributs = Object.values(pr["attributes"] as Record<string, number>);
      const ip = (pr["attributes"] as Json)["POSITION"] as number, ii = pr["indices"] as number;
      const p = tableaux[ip]!, idx = tableaux[ii]!, nSommets = p.length / 3;
      const largeurs = attributs.map((a) => tableaux[a]!.length / nSommets);
      const neufs: number[][] = attributs.map(() => []);
      const ni: number[] = [];
      let total = nSommets;
      const local = (k: number): P => [p[3 * k]!, p[3 * k + 1]!, p[3 * k + 2]!];
      const fixe = matrices.length === 1 && IDENTITE.every((v, k) => matrices[0]![k] === v);
      /** Sommets à ajouter sur l'arête i → j du triangle i, j, k, réunis pour toutes les poses du maillage. */
      const inserer = (i: number, j: number, k: number): number[] => {
        const places = matrices.flatMap((m) => {
          const [a, b, c] = [i, j, k].map((q) => appliquer(m, ...local(q))) as [P, P, P];
          const v = produit(moins(b, a), moins(c, a)), l = Math.hypot(...v);
          return surArete(a, b, [v[0] / l, v[1] / l, v[2] / l]);
        }).sort((x, y) => x.t - y.t);
        const l = Math.hypot(...moins(local(j), local(i)));
        const rangs: number[] = [];
        let avant = -1;
        for (const { t, p: q } of places) {
          if ((t - avant) * l < SUR_ARETE) continue;
          avant = t;
          attributs.forEach((a, k) => {
            const v = tableaux[a]!, w = largeurs[k]!;
            for (let e = 0; e < w; e++) neufs[k]!.push(a === ip && fixe ? q[e]! : v[w * i + e]! + t * (v[w * j + e]! - v[w * i + e]!));
          });
          rangs.push(total++);
        }
        return rangs;
      };
      for (let t = 0; t + 2 < idx.length; t += 3) {
        let ids = [idx[t]!, idx[t + 1]!, idx[t + 2]!];
        const [a, b, c] = ids.map(local) as [P, P, P];
        // Un triangle sans surface ne montre rien : il reste tel quel.
        if (Math.hypot(...produit(moins(b, a), moins(c, a))) < 1e-9) {
          ni.push(...ids);
          continue;
        }
        let sur = [0, 1, 2].map((k) => inserer(ids[k]!, ids[(k + 1) % 3]!, ids[(k + 2) % 3]!));
        // Le premier côté garni ouvre l'éventail depuis le sommet opposé ; les deux autres se partagent ses triangles du bord.
        const k = sur.findIndex((x) => x.length > 0);
        if (k < 0) {
          ni.push(...ids);
          continue;
        }
        ids = [ids[k]!, ids[(k + 1) % 3]!, ids[(k + 2) % 3]!];
        sur = [sur[k]!, sur[(k + 1) % 3]!, sur[(k + 2) % 3]!];
        const [A, B, C] = ids as [number, number, number];
        const base = sur[0]!, premier = base[0]!, dernier = base[base.length - 1]!;
        const eventail = (sommet: number, bord: readonly number[]) => {
          for (let e = 0; e + 1 < bord.length; e++) ni.push(sommet, bord[e]!, bord[e + 1]!);
        };
        eventail(premier, [C, ...sur[2]!, A]);
        eventail(C, base);
        eventail(dernier, [B, ...sur[1]!, C]);
      }
      if (total === nSommets) continue;
      ajoutes += total - nSommets;
      attributs.forEach((a, k) => {
        const r = new Float32Array(tableaux[a]!.length + neufs[k]!.length);
        r.set(tableaux[a]!);
        r.set(neufs[k]!, tableaux[a]!.length);
        sortie[a] = r;
      });
      sortie[ii] = Uint32Array.from(ni);
    }
  return { tableaux: sortie, ajoutes };
}

/** Ferme les bords entre surfaces voisines : plus de chant ni de fond vus par points. */
export function fermerLesBords(json: Json, tableaux: readonly Tableau[]): Tableau[] {
  return joindreAretes(json, retirerContacts(json, reculerFacesTraversantes(json, tableaux).tableaux).tableaux).tableaux;
}
