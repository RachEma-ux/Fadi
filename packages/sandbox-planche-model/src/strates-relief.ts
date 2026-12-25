import type { ClasseContour, Point2 } from "./contours-decoupe.js";
import { lacunesRelief, type GrilleRelief } from "./relief-solide.js";

/**
 * GWS-274 : relief d'un site découpé en strates d'une matière d'épaisseur saisie, à empiler. Pur, sans DOM.
 *
 * La strate k (1 en bas) occupe les hauteurs (k − 1)·e à k·e au-dessus du point le plus bas ; son contour entoure les
 * endroits où le terrain atteint sa base. L'empilement enveloppe donc le terrain, sans jamais passer dessous. Le terrain
 * est lu sur les mêmes triangles que le solide imprimé (`solideDuRelief`) : rien n'est lissé ni interpolé autrement.
 * Une lacune refuse. L'épaisseur et la largeur du trait laser sont saisies, jamais fournies.
 */
export const STRATES_MAX = 200;
export interface ContourStrate { readonly classe: ClasseContour; readonly points: readonly Point2[] }
export interface Strate {
  /** 1 pour la strate du bas. */
  readonly numero: number;
  /** Contours en mètres, dans le repère de la pièce (coin bas de la grille en 0, 0) ; extérieurs directs, trous inverses. */
  readonly contours: readonly ContourStrate[];
}
export type StratesRelief =
  | { readonly ok: true; readonly strates: readonly Strate[]; readonly hauteurReliefM: number; readonly empriseM: readonly [number, number];
    /** Hauteur la plus basse du relief, dans le repère de la grille. */
    readonly basM: number }
  | { readonly ok: false; readonly motif: "grille" | "epaisseur" }
  | { readonly ok: false; readonly motif: "nombre"; readonly nombre: number; readonly max: number }
  | { readonly ok: false; readonly motif: "lacunes"; readonly manquants: number; readonly total: number };

type Sommet = Point2 & { readonly cle: string };
const aireSignee = (p: readonly Point2[]) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]!; return s + a.x * b.y - b.x * a.y; }, 0) / 2;

/** Nombre de strates : la hauteur du relief divisée par l'épaisseur, arrondie au-dessus ; un relief plat en compte une. */
export const nombreStrates = (hauteurReliefM: number, epaisseurM: number): number =>
  Math.max(1, Math.ceil(hauteurReliefM / epaisseurM - 1e-9));

/** Sommets plus proches que cela : le même point, à l'arrondi du calcul près (0,1 µm de terrain). */
const CONFONDUS_M = 1e-7;
/**
 * Retire les sommets confondus puis ceux alignés avec leurs voisins (bords droits de la grille) ; la forme ne change pas.
 * L'ordre compte : sur un palier à la hauteur d'une strate, un coin peut porter deux sommets confondus. Chacun se verrait
 * aligné avec l'autre, les deux partiraient, et le coin serait coupé.
 */
function sansAlignes(boucle: readonly Point2[]): Point2[] {
  const loin = (a: Point2, b: Point2) => Math.hypot(b.x - a.x, b.y - a.y) > CONFONDUS_M;
  const points: Point2[] = [];
  for (const p of boucle) if (!points.length || loin(points[points.length - 1]!, p)) points.push(p);
  while (points.length > 1 && !loin(points[points.length - 1]!, points[0]!)) points.pop();
  const n = points.length;
  return points.filter((p, i) => {
    const a = points[(i + n - 1) % n]!, b = points[(i + 1) % n]!;
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    return l === 0 || Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) > 1e-9 * l;
  });
}

type Triangle = readonly [number, number, number];
/** Triangle voisin par chaque côté (0-1, 1-2, 2-0), ou −1 au bord de la grille. */
function voisinsDe(triangles: readonly Triangle[], sommets: number): Int32Array {
  const cotes = new Map<number, number>(), voisins = new Int32Array(triangles.length * 3).fill(-1);
  triangles.forEach((t, n) => {
    for (let k = 0; k < 3; k++) {
      const i = t[k]!, j = t[(k + 1) % 3]!, autre = cotes.get(j * sommets + i);
      if (autre === undefined) cotes.set(i * sommets + j, n * 3 + k);
      else { voisins[n * 3 + k] = Math.floor(autre / 3); voisins[autre] = n; }
    }
  });
  return voisins;
}

/** Contours fermés de la partie du terrain à `niveau` ou plus haut. */
function contoursAuDessus(pts: readonly { x: number; y: number; z: number }[], triangles: readonly Triangle[], voisins: Int32Array, niveau: number): ContourStrate[] {
  const haut = Uint8Array.from(pts, (p) => (p.z >= niveau ? 1 : 0));
  const entier = (n: number) => { const t = triangles[n]!; return haut[t[0]]! + haut[t[1]]! + haut[t[2]]! === 3; };
  const aretes = new Map<string, { a: Sommet; b: Sommet }>();
  const noeud = (i: number): Sommet => ({ x: pts[i]!.x, y: pts[i]!.y, cle: String(i) });
  // Le passage du niveau est calculé depuis le plus petit indice : deux triangles voisins trouvent le même point.
  const passage = (i: number, j: number): Sommet => {
    const [u, v] = i < j ? [i, j] : [j, i];
    const p = pts[u]!, q = pts[v]!, t = (niveau - p.z) / (q.z - p.z);
    if (t <= 0) return noeud(u);
    if (t >= 1) return noeud(v);
    return { x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y), cle: `${u}|${v}` };
  };
  const poser = (a: Sommet, b: Sommet) => { if (!aretes.delete(`${b.cle}>${a.cle}`)) aretes.set(`${a.cle}>${b.cle}`, { a, b }); };
  triangles.forEach((tri, n) => {
    if (entier(n)) {
      // Un côté commun à deux triangles entiers s'annule : seuls les autres comptent.
      for (let k = 0; k < 3; k++) { const v = voisins[n * 3 + k]!; if (v < 0 || !entier(v)) poser(noeud(tri[k]!), noeud(tri[(k + 1) % 3]!)); }
      return;
    }
    if (haut[tri[0]]! + haut[tri[1]]! + haut[tri[2]]! === 0) return;
    const poly: Sommet[] = [];
    for (let k = 0; k < 3; k++) {
      const i = tri[k]!, j = tri[(k + 1) % 3]!;
      const di = pts[i]!.z >= niveau, dj = pts[j]!.z >= niveau;
      if (di) poly.push(noeud(i));
      if (di !== dj) poly.push(passage(i, j));
    }
    const net = poly.filter((s, k) => s.cle !== poly[(k + 1) % poly.length]!.cle);
    if (net.length >= 3) net.forEach((a, k) => poser(a, net[(k + 1) % net.length]!));
  });
  const suivants = new Map<string, { a: Sommet; b: Sommet }[]>();
  for (const e of aretes.values()) suivants.set(e.a.cle, [...(suivants.get(e.a.cle) ?? []), e]);
  const contours: ContourStrate[] = [];
  for (const depart of aretes.values()) {
    if (!suivants.get(depart.a.cle)?.includes(depart)) continue;
    const boucle: Sommet[] = [];
    let e: { a: Sommet; b: Sommet } | undefined = depart;
    while (e) {
      const liste: { a: Sommet; b: Sommet }[] = suivants.get(e.a.cle)!;
      liste.splice(liste.indexOf(e), 1);
      boucle.push(e.a);
      if (e.b.cle === depart.a.cle) break;
      // Deux morceaux qui se touchent par un nœud restent deux contours : le virage le plus à gauche ferme le plus court.
      const courant: { a: Sommet; b: Sommet } = e, dx = courant.b.x - courant.a.x, dy = courant.b.y - courant.a.y;
      const angle = (s: { a: Sommet; b: Sommet }) => { const ux = s.b.x - s.a.x, uy = s.b.y - s.a.y; return Math.atan2(dx * uy - dy * ux, dx * ux + dy * uy); };
      e = [...(suivants.get(courant.b.cle) ?? [])].sort((u, v) => angle(v) - angle(u))[0];
    }
    const points = sansAlignes(boucle.map(({ x, y }) => ({ x, y })));
    const aire = points.length >= 3 ? aireSignee(points) : 0;
    if (aire !== 0) contours.push({ classe: aire > 0 ? "exterieure" : "interieure", points });
  }
  return contours;
}

/** `epaisseurM` : épaisseur de la matière ramenée au terrain (mm × N / 1000, converti par l'appelant). */
export function stratesDuRelief(grille: GrilleRelief, epaisseurM: number, max = STRATES_MAX): StratesRelief {
  const lignes = grille.length, colonnes = grille[0]?.length ?? 0;
  if (lignes < 2 || colonnes < 2 || grille.some((r) => r.length !== colonnes)) return { ok: false, motif: "grille" };
  const { manquants, total } = lacunesRelief(grille);
  if (manquants > 0) return { ok: false, motif: "lacunes", manquants, total };
  if (!Number.isFinite(epaisseurM) || epaisseurM <= 0) return { ok: false, motif: "epaisseur" };
  const bruts = grille.flat() as { x: number; y: number; z: number }[];
  if (!bruts.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z))) return { ok: false, motif: "grille" };
  // Même repère de pièce que le solide imprimé : premier rang sur l'axe X, coin bas en 0, 0.
  const o = bruts[0]!, f = bruts[colonnes - 1]!;
  const angle = Math.atan2(f.y - o.y, f.x - o.x), cos = Math.cos(-angle), sin = Math.sin(-angle);
  const tournes = bruts.map((p) => ({ x: (p.x - o.x) * cos - (p.y - o.y) * sin, y: (p.x - o.x) * sin + (p.y - o.y) * cos, z: p.z }));
  const borne = (g: (a: number, b: number) => number, c: "x" | "y" | "z") => tournes.reduce((m, p) => g(m, p[c]), tournes[0]![c]);
  const xmin = borne(Math.min, "x"), ymin = borne(Math.min, "y"), zmin = borne(Math.min, "z");
  const empriseM = [borne(Math.max, "x") - xmin, borne(Math.max, "y") - ymin] as const, hauteurReliefM = borne(Math.max, "z") - zmin;
  const pts = tournes.map((p) => ({ x: p.x - xmin, y: p.y - ymin, z: p.z - zmin }));
  const nombre = nombreStrates(hauteurReliefM, epaisseurM);
  if (nombre > max) return { ok: false, motif: "nombre", nombre, max };
  const id = (i: number, j: number) => i * colonnes + j;
  const a = pts[0]!, b = pts[1]!, c = pts[id(1, 0)]!;
  const orientation = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  if (!(orientation !== 0)) return { ok: false, motif: "grille" };
  const triangles: [number, number, number][] = [];
  for (let i = 0; i < lignes - 1; i++) for (let j = 0; j < colonnes - 1; j++) {
    const p00 = id(i, j), p01 = id(i, j + 1), p10 = id(i + 1, j), p11 = id(i + 1, j + 1);
    triangles.push(...(orientation > 0 ? [[p00, p01, p11], [p00, p11, p10]] : [[p00, p11, p01], [p00, p10, p11]]) as [number, number, number][]);
  }
  const voisins = voisinsDe(triangles, pts.length);
  const strates = Array.from({ length: nombre }, (_, k) => ({ numero: k + 1, contours: contoursAuDessus(pts, triangles, voisins, k * epaisseurM) }));
  return { ok: true, strates, hauteurReliefM, empriseM, basM: zmin };
}
