/**
 * Plan des étages pour la visite du client, tiré des seules cellules de sol que sa copie contient déjà : aucune donnée de
 * plus ne lui est envoyée. Le visiteur garde ses distances aux murs ; chaque pièce est ici rendue jusqu'à son mur.
 *
 * Les portes ne figurent pas dans la copie : le plan n'en montre pas, plutôt que d'en deviner.
 */
import { orientationDominante, type ContoursPlan, type DonneesPlanVisite, type LocalPlan, type PassageVisite, type PointMiniPlan } from "./plan-visite.js";
import { contoursCellules, PAS } from "./sol-visite.js";
import type { SolVisiteClient, VisiteClient } from "./visite-client.js";

/** Jusqu'où le sol encombré revient à la pièce la plus proche, en cellules : la distance gardée au mur et le mur. */
const AVANCE = 7;
/** Écart au contour, en mètres, sous lequel les marches d'escalier d'une grille deviennent un mur droit. */
const LISSAGE = 2 * PAS;
/** Pente sous laquelle un côté suit un mur dominant, côté de biais trop court pour être un mur, et décalage effacé, en mètres. */
const PENTE = Math.tan(Math.PI / 12), COURT = 0.6, DECALAGE = 0.4;

/** Valeurs des cellules d'un sol, dans l'ordre de la grille. */
export function cellulesDuSol({ nx, ny, suites }: Pick<SolVisiteClient, "nx" | "ny" | "suites">): Int32Array {
  const valeurs = new Int32Array(nx * ny);
  for (let k = 0, i = 0; k < suites.length; k += 2) { valeurs.fill(suites[k]!, i, i + suites[k + 1]!); i += suites[k + 1]!; }
  return valeurs;
}

const voisins = (c: number, nx: number, n: number): number[] => [c % nx > 0 ? c - 1 : -1, c % nx < nx - 1 ? c + 1 : -1, c - nx, c + nx < n ? c + nx : -1].filter((v) => v >= 0);

/** Le sol encombré au bord d'une pièce lui revient ; entre deux pièces, la limite passe au milieu du mur. */
function etendre(valeurs: Int32Array, nx: number): Int32Array {
  const large = valeurs.slice(), n = large.length, source = new Int32Array(n).fill(-1);
  const distance = (c: number, s: number) => ((c % nx) - (s % nx)) ** 2 + (Math.floor(c / nx) - Math.floor(s / nx)) ** 2;
  let front: number[] = [];
  for (let c = 0; c < n; c++) if (large[c]! > 1) { source[c] = c; front.push(c); }
  while (front.length) {
    const suite: number[] = [];
    for (const c of front) for (const v of voisins(c, nx, n)) {
      if (valeurs[v] !== 1) continue;
      const s = source[c]!, d = distance(v, s);
      if (d > AVANCE ** 2 || (source[v]! >= 0 && distance(v, source[v]!) <= d)) continue;
      source[v] = s;
      suite.push(v);
    }
    front = suite;
  }
  for (let c = 0; c < n; c++) if (source[c]! >= 0) large[c] = valeurs[source[c]!]!;
  return large;
}

function ecartAuSegment(p: PointMiniPlan, a: PointMiniPlan, b: PointMiniPlan): number {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/** Garde les points qui s'écartent de la ligne (Douglas-Peucker) : un mur de biais n'est plus un escalier de cellules. */
function lisser(boucle: readonly PointMiniPlan[]): readonly PointMiniPlan[] {
  if (boucle.length <= 4) return boucle;
  let oppose = 0, loin = -1;
  boucle.forEach((p, i) => {
    const d = Math.hypot(p.x - boucle[0]!.x, p.y - boucle[0]!.y);
    if (d > loin) { loin = d; oppose = i; }
  });
  const ferme = [...boucle, boucle[0]!], garde = new Set([0, oppose]);
  const pile: [number, number][] = [[0, oppose], [oppose, boucle.length]];
  while (pile.length) {
    const [i, j] = pile.pop()!;
    let k = -1, max = LISSAGE;
    for (let m = i + 1; m < j; m++) {
      const d = ecartAuSegment(ferme[m]!, ferme[i]!, ferme[j]!);
      if (d > max) { max = d; k = m; }
    }
    if (k < 0) continue;
    garde.add(k);
    pile.push([i, k], [k, j]);
  }
  const lisse = boucle.filter((_, i) => garde.has(i));
  return lisse.length > 2 ? lisse : boucle;
}

interface Cote {
  /** Côté le long de x (`y` constant), le long de y (`x` constant), ou de biais. */
  readonly sens: "x" | "y" | "biais";
  readonly fixe: number;
  readonly longueur: number;
  readonly a: PointMiniPlan;
  readonly b: PointMiniPlan;
}

const aire = (b: readonly PointMiniPlan[]): number => b.reduce((s, p, i) => { const q = b[(i + 1) % b.length]!; return s + (p.x * q.y - q.x * p.y) / 2; }, 0);

/** Rencontre de deux côtés prolongés ; deux côtés de même sens gardent leur décalage. */
function rencontre(e: Cote, f: Cote): readonly PointMiniPlan[] {
  if (e.sens === "biais" && f.sens === "biais") return [e.b];
  if (e.sens === f.sens) return e.sens === "x" ? [{ x: e.b.x, y: e.fixe }, { x: e.b.x, y: f.fixe }] : [{ x: e.fixe, y: e.b.y }, { x: f.fixe, y: e.b.y }];
  if (e.sens !== "biais" && f.sens !== "biais") return [e.sens === "x" ? { x: f.fixe, y: e.fixe } : { x: e.fixe, y: f.fixe }];
  const [droit, biais] = e.sens === "biais" ? [f, e] : [e, f], { a, b } = biais;
  return [droit.sens === "x"
    ? { x: a.x + ((b.x - a.x) * (droit.fixe - a.y)) / (b.y - a.y), y: droit.fixe }
    : { x: droit.fixe, y: a.y + ((b.y - a.y) * (droit.fixe - a.x)) / (b.x - a.x) }];
}

/** Aligne sur les murs dominants (`angle`) les côtés qui les suivent presque ; un vrai biais reste de biais. */
function aligner(boucle: readonly PointMiniPlan[], angle: number): readonly PointMiniPlan[] {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const tournee = boucle.map((p) => ({ x: p.x * cos + p.y * sin, y: p.y * cos - p.x * sin }));
  let cotes = tournee.flatMap((a, i): Cote[] => {
    const b = tournee[(i + 1) % tournee.length]!, dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y), longueur = Math.hypot(dx, dy);
    const sens = dy <= PENTE * dx ? "x" : dx <= PENTE * dy ? "y" : "biais";
    return sens === "biais" && longueur < COURT ? [] : [{ sens, fixe: sens === "x" ? (a.y + b.y) / 2 : (a.x + b.x) / 2, longueur, a, b }];
  });
  for (let i = 0; i < cotes.length && cotes.length > 3;) {
    const j = (i + 1) % cotes.length, e = cotes[i]!, f = cotes[j]!;
    if (e.sens === "biais" || e.sens !== f.sens || Math.abs(e.fixe - f.fixe) > DECALAGE) { i++; continue; }
    const longueur = e.longueur + f.longueur, reuni: Cote = { sens: e.sens, fixe: (e.fixe * e.longueur + f.fixe * f.longueur) / longueur, longueur, a: e.a, b: f.b };
    cotes = cotes.flatMap((c, k) => (k === i ? [reuni] : k === j ? [] : [c]));
    i = Math.max(0, i - 1);
  }
  const suite = cotes.flatMap((e, i) => rencontre(e, cotes[(i + 1) % cotes.length]!));
  const avant = aire(tournee), apres = aire(suite);
  // Un contour trop petit ou trop découpé pour être aligné sans le déformer reste tel quel.
  if (suite.length < 3 || !(Math.abs(apres - avant) <= 0.1 * Math.abs(avant))) return boucle;
  return suite.map((p) => ({ x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos }));
}

/** Cellule libre la plus loin des bords de sa pièce, au plus près du milieu : le nom s'y pose, le visiteur y arrive. */
function coeurs(valeurs: Int32Array, nx: number): Map<number, number> {
  const n = valeurs.length, profondeur = new Int32Array(n);
  const sommes = new Map<number, { x: number; y: number; n: number }>();
  let front: number[] = [];
  for (let c = 0; c < n; c++) {
    const v = valeurs[c]!;
    if (v < 3) continue;
    const s = sommes.get(v) ?? { x: 0, y: 0, n: 0 };
    sommes.set(v, { x: s.x + (c % nx), y: s.y + Math.floor(c / nx), n: s.n + 1 });
    const autour = voisins(c, nx, n);
    if (autour.length < 4 || autour.some((w) => valeurs[w] !== v)) { profondeur[c] = 1; front.push(c); }
  }
  for (let d = 2; front.length; d++) {
    const suite: number[] = [];
    for (const c of front) for (const w of voisins(c, nx, n)) if (valeurs[w]! > 2 && !profondeur[w]) { profondeur[w] = d; suite.push(w); }
    front = suite;
  }
  const choix = new Map<number, { c: number; d: number; ecart: number }>();
  for (let c = 0; c < n; c++) {
    const v = valeurs[c]!, s = sommes.get(v);
    if (!s) continue;
    const d = profondeur[c]!, ecart = Math.hypot((c % nx) - s.x / s.n, Math.floor(c / nx) - s.y / s.n), deja = choix.get(v);
    if (!deja || d > deja.d || (d === deja.d && ecart < deja.ecart)) choix.set(v, { c, d, ecart });
  }
  return new Map([...choix].map(([v, { c }]) => [v, c]));
}

const degagement = (sol: number): string => `sol:${sol}`;

/** Données du plan ; l'identifiant d'une pièce est son rang dans `locaux`. */
export function donneesPlanClient(v: VisiteClient): DonneesPlanVisite {
  const locaux: LocalPlan[] = [], degagements: { id: string; niveau: string; contours: ContoursPlan }[] = [];
  const grilles = v.sols.map((s, rang) => {
    const valeurs = cellulesDuSol(s), large = etendre(valeurs, s.nx);
    const contours = (valeur: number) => contoursCellules(s, (i) => large[i] === valeur).map(lisser);
    for (const [valeur, c] of coeurs(valeurs, s.nx))
      locaux.push({ id: String(valeur - 3), nom: v.locaux[valeur - 3]!.nom, niveau: s.niveau, contours: contours(valeur),
        centre: { x: s.x0 + ((c % s.nx) + 0.5) * PAS, y: s.y0 + (Math.floor(c / s.nx) + 0.5) * PAS } });
    degagements.push({ id: degagement(rang), niveau: s.niveau, contours: contours(2) });
    return { s, large };
  });
  const lieu = (sol: number, p: PointMiniPlan): string => {
    const { s, large } = grilles[sol]!, valeur = large[Math.floor((p.y - s.y0) / PAS) * s.nx + Math.floor((p.x - s.x0) / PAS)] ?? 0;
    return valeur > 2 ? String(valeur - 3) : degagement(sol);
  };
  const passages = v.montees.map((e, k): PassageVisite => {
    const [a, b] = [e.chemin[0]!, e.chemin.at(-1)!];
    return { id: `montee:${k}`, genre: "escalier", de: lieu(e.de, a), vers: lieu(e.vers, b), point: { x: a.x, y: a.y }, pointVers: { x: b.x, y: b.y } };
  });
  const altitudes = new Map<string, number>();
  for (const s of v.sols) altitudes.set(s.niveau, Math.min(s.altitude, altitudes.get(s.niveau) ?? Infinity));
  const angle = orientationDominante({ niveaux: [], locaux, degagements, passages });
  const droit = (contours: ContoursPlan) => contours.map((b) => aligner(b, angle));
  return { niveaux: v.niveaux.map((n) => ({ id: n.id, nom: n.nom, rang: altitudes.get(n.id) ?? 0 })),
    locaux: locaux.map((l) => ({ ...l, contours: droit(l.contours) })), degagements: degagements.map((d) => ({ ...d, contours: droit(d.contours) })), passages };
}
