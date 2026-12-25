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

/**
 * Retire des faces libres sans matière la part recouverte par une autre surface du même plan (la face d'un local sur le
 * dessus de sa dalle). Les deux surfaces s'afficheraient l'une à travers l'autre, par taches. La part non recouverte reste.
 * Rend les tableaux à écrire et la surface retirée (m²).
 */
export function retirerSurfacesEnDouble(json: Json, tableaux: readonly Tableau[]): { readonly tableaux: Tableau[]; readonly retiree: number } {
  const sortie = tableaux.slice();
  const poses = [...posesDe(json)];
  const libre = poses.find((p) => p.noeud["name"] === NOM_GEOMETRIE_LIBRE && !p.noeud["extras"]);
  const mesh = libre && (json["meshes"] as Json[])[libre.noeud["mesh"] as number]!;
  const nues = ((mesh?.["primitives"] ?? []) as Json[]).filter((p) => p["material"] === undefined);
  if (!libre || !nues.length) return { tableaux: sortie, retiree: 0 };
  const parPlan = new Map<string, Triangle[]>();
  const couvrir = (t: Triangle) => {
    const c = cases(t.n, scalaire(t.n, t.s[0])).join();
    const l = parPlan.get(c);
    if (l) l.push(t);
    else parPlan.set(c, [t]);
  };
  // Couvrent une face libre nue : les objets, les faces libres qui portent une matière, puis chaque face nue déjà traitée.
  for (const p of poses) for (const t of trianglesDe(json, tableaux, p.noeud["mesh"] as number, p.matrice, p === libre ? (x) => x["material"] !== undefined : undefined)) couvrir(t);
  const [ox, oy, oz] = [libre.matrice[12]!, libre.matrice[13]!, libre.matrice[14]!];
  let retiree = 0;
  for (const pr of nues) {
    const ip = (pr["attributes"] as Json)["POSITION"] as number, inn = (pr["attributes"] as Json)["NORMAL"] as number, ii = pr["indices"] as number;
    const p = tableaux[ip]!, nm = tableaux[inn]!, idx = tableaux[ii]!;
    const np: number[] = Array.from(p), nn: number[] = Array.from(nm), ni: number[] = [];
    let change = false;
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const ids = [idx[t]!, idx[t + 1]!, idx[t + 2]!];
      const s = ids.map((i) => [p[3 * i]! + ox, p[3 * i + 1]! + oy, p[3 * i + 2]! + oz] as P);
      const e = moins(s[1]!, s[0]!), n0 = produit(e, moins(s[2]!, s[0]!)), l = Math.hypot(...n0);
      if (!(l > 1e-10)) {
        ni.push(...ids);
        continue;
      }
      const n: P = [n0[0] / l, n0[1] / l, n0[2] / l], le = Math.hypot(...e);
      const u: P = [e[0] / le, e[1] / le, e[2] / le], v = produit(n, u);
      const plan = (q: P): P2 => {
        const r = moins(q, s[0]!);
        return [scalaire(r, u), scalaire(r, v)];
      };
      let morceaux: P2[][] = [s.map(plan)];
      const avant = l / 2;
      const [a, b, c, d] = cases(n, scalaire(n, s[0]!));
      const vus = new Set<Triangle>();
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) for (let h = -1; h <= 1; h++)
        for (const x of parPlan.get([a + i, b + j, c + k, d + h].join()) ?? []) vus.add(x);
      let touche = false;
      for (const x of vus) {
        if (Math.abs(scalaire(x.n, n)) < COS_PARALLELE || x.s.some((q) => Math.abs(scalaire(moins(q, s[0]!), n)) > ECART_PLAN)) continue;
        const q = x.s.map(plan);
        if (aire2(q) < 0) q.reverse();
        morceaux = morceaux.flatMap((m) => {
          const r = retrancher(m, q);
          if (r) touche = true;
          return r ?? [m];
        });
        if (!morceaux.length) break;
      }
      couvrir({ s: s as [P, P, P], n, aire: l / 2 });
      const apres = morceaux.reduce((z, m) => z + Math.abs(aire2(m)), 0);
      if (!touche || avant - apres < AIRE_MIN) {
        ni.push(...ids);
        continue;
      }
      change = true;
      retiree += avant - apres;
      for (const m of morceaux) {
        const base = np.length / 3;
        for (const [x, y] of m) {
          np.push(...[0, 1, 2].map((k) => p[3 * ids[0]! + k]! + x * u[k]! + y * v[k]!));
          nn.push(...[0, 1, 2].map((k) => nm[3 * ids[0]! + k]!));
        }
        for (let k = 1; k + 1 < m.length; k++) ni.push(base, base + k, base + k + 1);
      }
    }
    if (!change) continue;
    // Sommets encore employés seulement.
    const rang = new Map<number, number>();
    const idx2 = ni.map((i) => rang.get(i) ?? (rang.set(i, rang.size), rang.size - 1));
    const garder = (l: readonly number[]) => Float32Array.from([...rang.keys()].flatMap((i) => [l[3 * i]!, l[3 * i + 1]!, l[3 * i + 2]!]));
    sortie[ip] = garder(np);
    sortie[inn] = garder(nn);
    sortie[ii] = Uint32Array.from(idx2);
  }
  // Une primitive vidée ne s'écrit pas en glTF ; un nœud sans maillage, si.
  const restent = ((mesh!["primitives"] as Json[]).filter((x) => sortie[x["indices"] as number]!.length > 0));
  if (restent.length) mesh!["primitives"] = restent;
  else delete libre.noeud["mesh"];
  return { tableaux: sortie, retiree };
}

/** Part du plancher de l'étage qu'une sous-face doit couvrir pour le fermer ; en dessous, c'est un palier, une poutre ou un linteau. */
const PART_DALLE = 0.25;
/** La coupe passe juste sous la dalle. */
const JEU_COUPE = 0.01;

/**
 * Hauteur où couper la vue d'un étage : juste sous la plus basse des dalles qui le ferment, lue dans la géométrie. Une dalle
 * est un objet qui a un dessous horizontal dans la moitié haute de l'étage et un dessus au plus haut de l'étage ou plus haut ;
 * une sous-face qui couvre moins du quart du plancher (palier, poutre, linteau) ne compte pas. `null` : aucune dalle au-dessus.
 */
export function coupesDesEtages(json: Json, tableaux: readonly Tableau[], etages: readonly { readonly altitude: number; readonly hauteur: number }[]): (number | null)[] {
  if (!etages.length) return [];
  const dessus = new Map<number, number>();
  const objets: { readonly bas: Map<number, number>; readonly haut: number }[] = [];
  for (const p of posesDe(json)) {
    const bas = new Map<number, number>();
    let haut = -Infinity;
    for (const t of trianglesDe(json, tableaux, p.noeud["mesh"] as number, p.matrice)) {
      if (Math.abs(t.n[2]) < 0.999) continue;
      const z = Math.round(t.s[0][2] * 1000);
      if (t.n[2] > 0) {
        haut = Math.max(haut, z / 1000);
        dessus.set(z, (dessus.get(z) ?? 0) + t.aire);
      } else bas.set(z, (bas.get(z) ?? 0) + t.aire);
    }
    if (bas.size && haut > -Infinity) objets.push({ bas, haut });
  }
  return etages.map(({ altitude, hauteur }) => {
    const sommet = altitude + hauteur;
    const dessous = new Map<number, number>();
    for (const o of objets) {
      if (o.haut < sommet - 0.1) continue;
      for (const [z, a] of o.bas) if (z / 1000 > altitude + hauteur / 2 && z / 1000 < sommet - ECART_PLAN) dessous.set(z, (dessous.get(z) ?? 0) + a);
    }
    // Plancher de l'étage : la plus grande surface horizontale à son altitude ; sans plancher, la plus grande sous-face.
    const plancher = Math.max(0, ...[...dessus].filter(([z]) => Math.abs(z / 1000 - altitude) <= 0.1).map(([, a]) => a)) || Math.max(0, ...dessous.values());
    const dalles = [...dessous].filter(([, a]) => a >= PART_DALLE * plancher).map(([z]) => z);
    return dalles.length ? Math.min(...dalles) / 1000 - JEU_COUPE : null;
  });
}
