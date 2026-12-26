/**
 * Sol praticable d'un étage pour la visite virtuelle : les locaux et les dalles natives, privés de ce qui barre le
 * passage. Il relie ce que les contours des locaux seuls ne disent pas : deux locaux voisins sans mur entre eux, une
 * porte dont le contour du local s'arrête à quelques centimètres, une cage d'escalier où aucun local n'est saisi, une
 * cloison à contourner à l'intérieur d'un local.
 *
 * Rien n'est déduit hors d'un local ou d'une dalle native. La grille est un moyen de calcul : elle n'est ni enregistrée
 * ni montrée, et `PAS` et `DEGAGEMENT` ne sont pas des exigences d'accessibilité.
 */
import type { Vec3 } from "./vecteur.js";

/** Côté d'une cellule, en mètres. */
export const PAS = 0.1;
/** Distance gardée entre le visiteur et un obstacle, en mètres : la caméra n'entre pas dans un mur. */
const DEGAGEMENT = 0.2;
/** Au-delà de cette distance, un obstacle n'écarte plus le trajet. */
const CONFORT = 0.5;
/** Sol sans local rattaché au local qu'il touche, en mètres : l'épaisseur d'une cloison ou le jeu entre deux contours. */
const LISIERE = 0.3;
/** Au-delà, l'étage n'a pas de grille : seules les liaisons natives valent. */
const CELLULES_MAX = 4_000_000;
/** Hauteurs contrôlées, en part de la hauteur d'œil : un garde-corps arrête le visiteur, une plinthe non. */
const COUPES = [0.25, 0.5, 1] as const;

export interface FaceObstacle {
  readonly exterieur: readonly Vec3[];
  readonly trous: readonly (readonly Vec3[])[];
  readonly normale: Vec3;
}

export interface SurfaceSol {
  /** Identifiant du local ; `null` pour une dalle. */
  readonly local: string | null;
  readonly boucles: readonly (readonly Vec3[])[];
}

interface Point {
  readonly x: number;
  readonly y: number;
}

/** Morceau d'un seul tenant d'un local ou du sol sans local. */
export interface MorceauSol {
  readonly rang: number;
  readonly local: string | null;
  readonly taille: number;
}

export interface ContactSol {
  readonly de: number;
  readonly vers: number;
  readonly a: Vec3;
  readonly b: Vec3;
}

export interface SolVisite {
  readonly altitude: number;
  readonly morceaux: readonly MorceauSol[];
  readonly contacts: readonly ContactSol[];
  /** Morceau sous le point ; `null` hors du sol libre. */
  morceau(p: Point): number | null;
  /** Point libre du morceau (ou, sans morceau, du sol) le plus proche, à `rayon` au plus. */
  pointLibre(p: Point, rayon: number, morceau?: number): { readonly point: Vec3; readonly morceau: number } | null;
  /** Vrai si le segment reste sur le sol libre. Le départ peut toucher un obstacle : on peut toujours s'en écarter. */
  segmentLibre(a: Point, b: Point): boolean;
  /** Trajet à l'intérieur d'un morceau, par des points visibles l'un depuis l'autre ; `partout` : sur tout le sol libre. */
  trajet(a: Point, b: Point, partout?: boolean): readonly Vec3[] | null;
}

/** Sol d'un étage en cellules, avant ses morceaux : ce qu'il faut pour marcher, sans la géométrie qui l'a donné. */
export interface GrilleSol {
  readonly altitude: number;
  readonly x0: number;
  readonly y0: number;
  readonly nx: number;
  readonly ny: number;
  /** 0 rien, 1 sol sans local, 2 et plus : `locaux[valeur - 2]`. */
  readonly sol: Int32Array;
  /** Distance au plus proche obstacle, bornée à `CONFORT`. */
  readonly ecart: Float32Array;
  readonly locaux: readonly string[];
}

/** Balayage pair-impair : appelle `poser` pour chaque cellule dont le centre est dans les boucles. */
function balayer(boucles: readonly (readonly Point[])[], x0: number, y0: number, nx: number, ny: number, poser: (i: number, x: number, y: number) => void): void {
  let bas = Infinity, haut = -Infinity;
  for (const p of boucles[0] ?? []) { bas = Math.min(bas, p.y); haut = Math.max(haut, p.y); }
  const debut = Math.max(0, Math.ceil((bas - y0) / PAS - 0.5)), fin = Math.min(ny - 1, Math.floor((haut - y0) / PAS - 0.5));
  for (let j = debut; j <= fin; j++) {
    const y = y0 + (j + 0.5) * PAS;
    const coupes: number[] = [];
    for (const boucle of boucles) boucle.forEach((a, k) => {
      const b = boucle[(k + 1) % boucle.length]!;
      if (a.y <= y !== b.y <= y) coupes.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y));
    });
    coupes.sort((a, b) => a - b);
    for (let k = 0; k + 1 < coupes.length; k += 2) {
      const de = Math.max(0, Math.ceil((coupes[k]! - x0) / PAS - 0.5)), a = Math.min(nx - 1, Math.floor((coupes[k + 1]! - x0) / PAS - 0.5));
      for (let i = de; i <= a; i++) poser(j * nx + i, x0 + (i + 0.5) * PAS, y);
    }
  }
}

/** Trace d'une face dans le plan horizontal `z`. */
function couper(f: FaceObstacle, z: number): [Point, Point][] {
  const points: Point[] = [];
  for (const boucle of [f.exterieur, ...f.trous]) boucle.forEach((a, k) => {
    const b = boucle[(k + 1) % boucle.length]!;
    if (a.z <= z === b.z <= z) return;
    const t = (z - a.z) / (b.z - a.z);
    points.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
  });
  const dx = -f.normale.y, dy = f.normale.x;
  points.sort((a, b) => a.x * dx + a.y * dy - b.x * dx - b.y * dy);
  const traits: [Point, Point][] = [];
  for (let k = 0; k + 1 < points.length; k += 2) traits.push([points[k]!, points[k + 1]!]);
  return traits;
}

/**
 * `surfaces` : dalles et locaux de l'étage, dans leur plan. `exclues` : passages déjà portés par une liaison native.
 * Retourne `null` si l'étage n'a pas de sol ou dépasse la taille calculable.
 */
export function construireSolVisite(altitude: number, hauteurOeil: number, surfaces: readonly SurfaceSol[], faces: readonly FaceObstacle[], exclues: readonly (readonly Vec3[])[] = []): SolVisite | null {
  const grille = tracerGrilleSol(altitude, hauteurOeil, surfaces, faces, exclues);
  return grille && solDepuisGrille(grille);
}

/** Cellules de sol et distance aux obstacles d'un étage ; mêmes règles que `construireSolVisite`. */
export function tracerGrilleSol(altitude: number, hauteurOeil: number, surfaces: readonly SurfaceSol[], faces: readonly FaceObstacle[], exclues: readonly (readonly Vec3[])[] = []): GrilleSol | null {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of surfaces) for (const p of s.boucles[0] ?? []) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const nx = Math.ceil((maxX - minX) / PAS), ny = Math.ceil((maxY - minY) / PAS);
  if (!(nx > 0 && ny > 0) || nx * ny > CELLULES_MAX) return null;
  const x0 = minX, y0 = minY, n = nx * ny;

  // Sol : 0 rien, 1 dalle sans local, 2 et plus un local. Un local dans un autre l'emporte : du plus grand au plus petit.
  const sol = new Int32Array(n);
  const locaux: string[] = [];
  const cellules = surfaces.map((s) => {
    const liste: number[] = [];
    balayer(s.boucles, x0, y0, nx, ny, (i) => liste.push(i));
    return { local: s.local, liste };
  });
  for (const c of cellules) if (c.local === null) for (const i of c.liste) sol[i] = 1;
  for (const c of cellules.filter((x) => x.local !== null).sort((a, b) => b.liste.length - a.liste.length)) {
    locaux.push(c.local!);
    for (const i of c.liste) sol[i] = locaux.length + 1;
  }
  for (const b of exclues) balayer([b], x0, y0, nx, ny, (i) => { sol[i] = 0; });

  // Écart au plus proche obstacle, borné à CONFORT ; 0 sous une face trop basse pour passer debout.
  const ecart = new Float32Array(n).fill(CONFORT);
  const bas = altitude + hauteurOeil * COUPES[0], tete = altitude + hauteurOeil;
  const noter = (a: Point, b: Point) => {
    const i0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - CONFORT - x0) / PAS)), i1 = Math.min(nx - 1, Math.floor((Math.max(a.x, b.x) + CONFORT - x0) / PAS));
    const j0 = Math.max(0, Math.floor((Math.min(a.y, b.y) - CONFORT - y0) / PAS)), j1 = Math.min(ny - 1, Math.floor((Math.max(a.y, b.y) + CONFORT - y0) / PAS));
    const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy, l = Math.sqrt(l2);
    for (let j = j0; j <= j1; j++) {
      const py = y0 + (j + 0.5) * PAS - a.y;
      for (let i = i0; i <= i1; i++) {
        const px = x0 + (i + 0.5) * PAS - a.x;
        if (l > 0 && Math.abs(px * dy - py * dx) > CONFORT * l) continue;
        const t = l2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / l2)) : 0;
        const d = Math.hypot(px - t * dx, py - t * dy);
        const c = j * nx + i;
        if (d < ecart[c]!) ecart[c] = d;
      }
    }
  };
  for (const f of faces) {
    let zMin = Infinity, zMax = -Infinity;
    for (const p of f.exterieur) { zMin = Math.min(zMin, p.z); zMax = Math.max(zMax, p.z); }
    if (zMax < bas || zMin > tete) continue;
    for (const part of COUPES) for (const [a, b] of couper(f, altitude + hauteurOeil * part)) noter(a, b);
    if (Math.abs(f.normale.z) < 0.01) continue;
    const p = f.exterieur[0]!;
    balayer([f.exterieur, ...f.trous], x0, y0, nx, ny, (i, x, y) => {
      const z = p.z - (f.normale.x * (x - p.x) + f.normale.y * (y - p.y)) / f.normale.z;
      if (z >= bas && z <= tete) ecart[i] = 0;
    });
  }
  const libre = (i: number): boolean => sol[i] !== 0 && ecart[i]! >= DEGAGEMENT;

  // Lisière : sans elle, chaque jeu de quelques centimètres entre deux contours serait un espace à part.
  let front: number[] = [];
  for (let c = 0; c < n; c++) if (sol[c]! > 1 && libre(c)) front.push(c);
  for (let tour = 0; tour < Math.round(LISIERE / PAS); tour++) {
    const suite: number[] = [];
    for (const c of front) {
      const i = c % nx;
      for (const v of [i > 0 ? c - 1 : -1, i < nx - 1 ? c + 1 : -1, c - nx, c + nx]) {
        if (v < 0 || v >= n || sol[v] !== 1 || !libre(v)) continue;
        sol[v] = sol[c]!;
        suite.push(v);
      }
    }
    front = suite;
  }
  return { altitude, x0, y0, nx, ny, sol, ecart, locaux };
}

/** Contours des cellules retenues, en boucles fermées (extérieurs et trous), sans point au milieu d'un côté droit. */
export function contoursCellules(g: Pick<GrilleSol, "x0" | "y0" | "nx" | "ny">, dedans: (i: number) => boolean): readonly (readonly Point[])[] {
  const { x0, y0, nx, ny } = g, large = nx + 1;
  const est = (i: number, j: number) => i >= 0 && j >= 0 && i < nx && j < ny && dedans(j * nx + i);
  // Côtés orientés, l'intérieur à gauche : chaque nœud a autant de départs que d'arrivées.
  const suites = new Map<number, number[]>();
  const poser = (a: number, b: number) => { const l = suites.get(a); if (l) l.push(b); else suites.set(a, [b]); };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (!est(i, j)) continue;
    const bas = j * large + i, haut = bas + large;
    if (!est(i, j - 1)) poser(bas, bas + 1);
    if (!est(i + 1, j)) poser(bas + 1, haut + 1);
    if (!est(i, j + 1)) poser(haut + 1, haut);
    if (!est(i - 1, j)) poser(haut, bas);
  }
  const boucles: Point[][] = [];
  for (const [debut, departs] of suites) while (departs.length) {
    const noeuds = [debut];
    let ici = departs.pop()!;
    while (ici !== debut) { noeuds.push(ici); ici = suites.get(ici)!.pop()!; }
    const coins = noeuds.filter((c, k) => c - noeuds.at(k - 1)! !== noeuds[(k + 1) % noeuds.length]! - c);
    boucles.push(coins.map((c) => ({ x: x0 + (c % large) * PAS, y: y0 + Math.floor(c / large) * PAS })));
  }
  return boucles;
}

/** Une cellule où le visiteur peut se tenir. */
export const celluleLibre = (g: GrilleSol, i: number): boolean => g.sol[i] !== 0 && g.ecart[i]! >= DEGAGEMENT;

/**
 * Grille relue d'une copie qui ne garde que le sol et les cellules libres : la distance aux obstacles y est refaite
 * depuis les cellules libres, de proche en proche. Elle ne sert qu'à éloigner un trajet des murs.
 */
export function grilleDepuisCellules(g: Omit<GrilleSol, "ecart">, libre: (i: number) => boolean): GrilleSol {
  const { nx, ny } = g, n = nx * ny, ecart = new Float32Array(n);
  let front: number[] = [];
  for (let c = 0; c < n; c++) if (libre(c)) ecart[c] = CONFORT;
  const voisins = (c: number) => [c % nx > 0 ? c - 1 : -1, c % nx < nx - 1 ? c + 1 : -1, c - nx, c + nx < n ? c + nx : -1];
  for (let c = 0; c < n; c++) if (ecart[c]! > 0 && voisins(c).some((v) => v < 0 || ecart[v] === 0)) front.push(c);
  const vus = new Uint8Array(n);
  for (const c of front) vus[c] = 1;
  for (let d = DEGAGEMENT; d < CONFORT && front.length; d += PAS) {
    const suite: number[] = [];
    for (const c of front) {
      ecart[c] = d;
      for (const v of voisins(c)) if (v >= 0 && !vus[v] && ecart[v]! > 0) { vus[v] = 1; suite.push(v); }
    }
    front = suite;
  }
  return { ...g, ecart };
}

/** Morceaux, contacts et trajets d'une grille. */
export function solDepuisGrille(g: GrilleSol): SolVisite {
  const { altitude, x0, y0, nx, ny, sol, ecart, locaux } = g, n = nx * ny;
  const libre = (i: number): boolean => celluleLibre(g, i);

  // Morceaux d'un seul tenant, puis leurs contacts au point le plus dégagé.
  const morceauDe = new Int32Array(n).fill(-1);
  const morceaux: MorceauSol[] = [];
  const pile: number[] = [];
  for (let depart = 0; depart < n; depart++) {
    if (morceauDe[depart] !== -1 || !libre(depart)) continue;
    const rang = morceaux.length, s = sol[depart]!;
    let taille = 0;
    pile.push(depart);
    morceauDe[depart] = rang;
    while (pile.length) {
      const c = pile.pop()!, i = c % nx;
      taille++;
      for (const v of [i > 0 ? c - 1 : -1, i < nx - 1 ? c + 1 : -1, c - nx, c + nx]) {
        if (v < 0 || v >= n || morceauDe[v] !== -1 || sol[v] !== s || !libre(v)) continue;
        morceauDe[v] = rang;
        pile.push(v);
      }
    }
    morceaux.push({ rang, local: s === 1 ? null : locaux[s - 2]!, taille });
  }
  const centre = (c: number): Vec3 => ({ x: x0 + ((c % nx) + 0.5) * PAS, y: y0 + (Math.floor(c / nx) + 0.5) * PAS, z: altitude });
  const meilleurs = new Map<string, { a: number; b: number; note: number }>();
  for (let c = 0; c < n; c++) {
    const m = morceauDe[c]!;
    if (m < 0) continue;
    for (const v of [c % nx < nx - 1 ? c + 1 : -1, c + nx < n ? c + nx : -1]) {
      const autre = v < 0 ? -1 : morceauDe[v]!;
      if (autre < 0 || autre === m) continue;
      const [a, b] = m < autre ? [c, v] : [v, c];
      const cle = Math.min(m, autre) + ":" + Math.max(m, autre), note = Math.min(ecart[c]!, ecart[v]!);
      const deja = meilleurs.get(cle);
      if (!deja || note > deja.note) meilleurs.set(cle, { a, b, note });
    }
  }
  const contacts = [...meilleurs.values()].map(({ a, b }) => ({ de: morceauDe[a]!, vers: morceauDe[b]!, a: centre(a), b: centre(b) }));

  const cellule = (p: Point): number => {
    const i = Math.floor((p.x - x0) / PAS), j = Math.floor((p.y - y0) / PAS);
    return i < 0 || j < 0 || i >= nx || j >= ny ? -1 : j * nx + i;
  };
  const pointLibre: SolVisite["pointLibre"] = (p, rayon, voulu) => {
    const i = Math.floor((p.x - x0) / PAS), j = Math.floor((p.y - y0) / PAS), r = Math.ceil(rayon / PAS);
    let choix = -1, proche = rayon;
    for (let y = Math.max(0, j - r); y <= Math.min(ny - 1, j + r); y++) for (let x = Math.max(0, i - r); x <= Math.min(nx - 1, i + r); x++) {
      const c = y * nx + x;
      if (morceauDe[c]! < 0 || (voulu !== undefined && morceauDe[c] !== voulu)) continue;
      const q = centre(c), d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d <= proche) { proche = d; choix = c; }
    }
    return choix < 0 ? null : { point: centre(choix), morceau: morceauDe[choix]! };
  };
  const segmentSur = (a: Point, b: Point, accepte: (c: number) => boolean): boolean => {
    const l = Math.hypot(b.x - a.x, b.y - a.y), pas = Math.max(1, Math.ceil((2 * l) / PAS));
    for (let k = 0; k <= pas; k++) {
      const c = cellule({ x: a.x + ((b.x - a.x) * k) / pas, y: a.y + ((b.y - a.y) * k) / pas });
      if (c >= 0 && accepte(c)) continue;
      if (c < 0 || sol[c] === 0 || (l * k) / pas > DEGAGEMENT) return false;
    }
    return true;
  };

  // Le guidage redemande souvent le même tronçon, d'une porte à la suivante.
  const connus = new Map<string, readonly Vec3[] | null>();
  const trajet: SolVisite["trajet"] = (a, b, partout = false) => {
    const cle = [a.x, a.y, b.x, b.y, partout].join(" ");
    const connu = connus.get(cle);
    if (connu !== undefined) return connu;
    const calcule = chercher(a, b, partout);
    connus.set(cle, calcule);
    return calcule;
  };
  const chercher: SolVisite["trajet"] = (a, b, partout) => {
    const de = pointLibre(a, 2 * DEGAGEMENT), vers = pointLibre(b, 2 * DEGAGEMENT, partout ? undefined : de?.morceau);
    if (!de || !vers) return null;
    const permis = (c: number): boolean => (partout ? morceauDe[c]! >= 0 : morceauDe[c] === de.morceau);
    const depart = cellule(de.point), but = cellule(vers.point);
    // En simple précision, un même coût arrondi vers le haut ferait revenir cent fois sur la même cellule.
    const cout = new Float64Array(n).fill(Infinity), avant = new Int32Array(n).fill(-1), vues = new Uint8Array(n);
    // Tas binaire minimal : [estimation, cellule].
    const tas: [number, number][] = [];
    const ajouter = (x: [number, number]) => {
      let k = tas.push(x) - 1;
      while (k > 0) {
        const parent = (k - 1) >> 1;
        if (tas[parent]![0] <= x[0]) break;
        tas[k] = tas[parent]!; tas[parent] = x; k = parent;
      }
    };
    const retirer = (): [number, number] => {
      const premier = tas[0]!, x = tas.pop()!;
      if (!tas.length) return premier;
      let k = 0;
      for (;;) {
        let f = 2 * k + 1;
        if (f >= tas.length) break;
        if (f + 1 < tas.length && tas[f + 1]![0] < tas[f]![0]) f++;
        if (tas[f]![0] >= x[0]) break;
        tas[k] = tas[f]!; k = f;
      }
      tas[k] = x;
      return premier;
    };
    const bx = but % nx, by = Math.floor(but / nx);
    const reste = (c: number) => Math.hypot((c % nx) - bx, Math.floor(c / nx) - by);
    cout[depart] = 0;
    ajouter([reste(depart), depart]);
    while (tas.length) {
      const c = retirer()[1];
      if (c === but) break;
      if (vues[c]) continue;
      vues[c] = 1;
      const i = c % nx;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dy) || i + dx < 0 || i + dx >= nx) continue;
        const v = c + dy * nx + dx;
        if (v < 0 || v >= n || vues[v] || !permis(v)) continue;
        if (dx && dy && (!permis(c + dx) || !permis(c + dy * nx))) continue;
        const total = cout[c]! + (dx && dy ? Math.SQRT2 : 1) * (1 + (CONFORT - ecart[v]!) / CONFORT);
        if (total >= cout[v]!) continue;
        cout[v] = total;
        avant[v] = c;
        ajouter([total + reste(v), v]);
      }
    }
    if (but !== depart && avant[but] === -1) return null;
    const suite = [but];
    while (suite.at(-1) !== depart) suite.push(avant[suite.at(-1)!]!);
    suite.reverse();
    const points: Vec3[] = [centre(depart)];
    for (let k = 0; k < suite.length - 1;) {
      let loin = suite.length - 1;
      while (loin > k + 1 && !segmentSur(centre(suite[k]!), centre(suite[loin]!), permis)) loin = k + Math.max(1, (loin - k) >> 1);
      k = loin;
      points.push(centre(suite[k]!));
    }
    const extremite = (p: Point): Vec3 => ({ x: p.x, y: p.y, z: altitude });
    return [extremite(a), ...points, extremite(b)].filter((p, k, t) => k === 0 || Math.hypot(p.x - t[k - 1]!.x, p.y - t[k - 1]!.y) > 1e-9);
  };

  return {
    altitude, morceaux, contacts, pointLibre, trajet,
    morceau: (p) => { const c = cellule(p); return c < 0 || morceauDe[c]! < 0 ? null : morceauDe[c]!; },
    segmentLibre: (a, b) => segmentSur(a, b, libre),
  };
}
