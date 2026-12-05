/**
 * F02, lot 5 « Projeter sur une face » (point 85 validé le 30 novembre 2026) — logique pure.
 *
 * Les arêtes de la sélection (arêtes, contours des faces, arêtes des objets) tombent sur la face cible, perpendiculairement
 * à elle (défaut) ou selon la direction de la vue. Une arête qui sort de la face est coupée à son bord. Résultat : un
 * groupe d'arêtes posé sur la face, qui reste intacte (défaut), ou des arêtes tracées dans la face (elles la découpent).
 * Un seul pas ; refus motivés, rien n'est modifié.
 */
import { type Id, type Matrice4, type Modele, type Resultat, ajouterSegments, appliquer, composer, contexte, effacerEntites, grouperVide } from "./geometrie-libre.js";
import { type Vec3, add, cross, dist, dot, normalize, scale, sub, v3 } from "./vecteur.js";

export type DirectionProjection = "face" | "vue";
export type ResultatProjection = "groupe" | "dans";

export class ErreurProjeter extends Error {}

export const ERREUR_PROJETER_SELECTION = "Projeter sur une face : sélectionnez d'abord les arêtes, faces ou objets à projeter.";
export const ERREUR_PROJETER_PARALLELE = "La direction de la vue est parallèle à la face : tournez la vue ou projetez perpendiculairement.";
export const ERREUR_PROJETER_RIEN = "Aucune arête ne tombe sur la face : choisissez une autre face ou une autre direction.";
export const ERREUR_PROJETER_FACE = "Cliquez une face du contexte d'édition comme cible.";

const IDENTITE: Matrice4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const cleSeg = (a: Id, b: Id) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Arêtes d'une occurrence (et de ses imbriquées), dans le repère où `M` l'amène. */
function aretesOccurrence(m: Modele, occ: Id, M: Matrice4, ctxOcc: { readonly occurrences: Readonly<Record<Id, { readonly definition: Id; readonly transformation: Matrice4 }>> }, vus = new Set<Id>()): [Vec3, Vec3][] {
  const o = ctxOcc.occurrences[occ];
  const def = o ? m.definitions[o.definition] : undefined;
  if (!o || !def || vus.has(def.id)) return [];
  const T = composer(M, o.transformation);
  const c = def.contenu;
  const r: [Vec3, Vec3][] = Object.values(c.aretes).map((a) => [appliquer(T, c.sommets[a.a]!.position), appliquer(T, c.sommets[a.b]!.position)]);
  const suite = new Set(vus).add(def.id);
  for (const x of Object.keys(c.occurrences)) r.push(...aretesOccurrence(m, x, T, c, suite));
  return r;
}

/** Segments à projeter (contexte d'édition) : arêtes choisies, contours des faces choisies, arêtes des objets choisis. */
export function segmentsSource(m: Modele, selection: readonly Id[], cible: Id | null, dans?: Id): [Vec3, Vec3][] {
  const c = contexte(m, dans);
  const vus = new Set<string>();
  const exclues = new Set<string>();
  const fc = cible ? c.faces[cible] : undefined;
  if (fc) for (const b of [fc.exterieur, ...fc.trous]) b.forEach((s, i) => exclues.add(cleSeg(s, b[(i + 1) % b.length]!)));
  const r: [Vec3, Vec3][] = [];
  const ajouter = (x: Id, y: Id) => {
    const k = cleSeg(x, y);
    if (vus.has(k) || exclues.has(k)) return;
    vus.add(k);
    r.push([c.sommets[x]!.position, c.sommets[y]!.position]);
  };
  for (const id of selection) {
    if (c.aretes[id]) ajouter(c.aretes[id]!.a, c.aretes[id]!.b);
    else if (c.faces[id] && id !== cible) for (const b of [c.faces[id]!.exterieur, ...c.faces[id]!.trous]) b.forEach((s, i) => ajouter(s, b[(i + 1) % b.length]!));
    else if (c.occurrences[id]) r.push(...aretesOccurrence(m, id, IDENTITE, c));
  }
  return r;
}

export interface Projection {
  readonly segments: [Vec3, Vec3][];
  readonly projetees: number;
  readonly coupees: number;
  /** Plus longue distance parcourue par un point projeté (m). */
  readonly distance: number;
  readonly aire: number;
  /** Pente de la face (degrés). */
  readonly pente: number;
}

function base2D(n: Vec3): { u: Vec3; w: Vec3 } {
  const a = Math.abs(n.x) < 0.9 ? v3(1, 0, 0) : v3(0, 1, 0);
  const u = normalize(cross(n, a));
  return { u, w: cross(n, u) };
}

/** Projette les segments sur la face `face` (direction : sa normale, ou `vue`) et les coupe à son bord. */
export function projeter(m: Modele, face: Id, segments: readonly (readonly [Vec3, Vec3])[], vue: Vec3 | null, dans?: Id): Projection {
  const c = contexte(m, dans);
  const f = c.faces[face];
  if (!f) throw new ErreurProjeter(ERREUR_PROJETER_FACE);
  const pos = (b: readonly Id[]) => b.map((s) => c.sommets[s]!.position);
  return projeterSurContour({ exterieur: pos(f.exterieur), trous: f.trous.map(pos), normale: f.normale }, segments, vue);
}

/** Contour plan d'une face, en coordonnées du repère où sont donnés les segments (contexte d'édition ou modèle). */
export interface ContourProjection {
  readonly exterieur: readonly Vec3[];
  readonly trous: readonly (readonly Vec3[])[];
  readonly normale: Vec3;
}

/**
 * Point `p` projeté selon la direction `d` sur le plan (origine `o`, normale `n`) ; `null` si `d` est parallèle au plan.
 * Le même calcul sert « Projeter sur une face » (F02) et « Capturer l'ombre » (F17, lot 4 : direction du soleil).
 */
export function projeterPointSurPlan(p: Vec3, o: Vec3, n: Vec3, d: Vec3): Vec3 | null {
  const dn = dot(d, n);
  if (Math.abs(dn) < 1e-6) return null;
  return sub(p, scale(d, dot(sub(p, o), n) / dn));
}

/**
 * Cœur de la projection, écrit une seule fois (F02 lot 5, repris par F17 lot 4) : projette les segments sur le plan du
 * contour selon `direction` (sa normale si `null`) et les coupe à son bord (trous compris). Les morceaux gardés suivent
 * le sens de leur segment.
 */
export function projeterSurContour(f: ContourProjection, segments: readonly (readonly [Vec3, Vec3])[], direction: Vec3 | null): Projection {
  const n = normalize(f.normale);
  const d = direction ? normalize(direction) : n;
  const dn = dot(d, n);
  if (Math.abs(dn) < 1e-6) throw new ErreurProjeter(ERREUR_PROJETER_PARALLELE);
  const o = f.exterieur[0]!;
  const proj = (p: Vec3) => projeterPointSurPlan(p, o, n, d)!;
  const { u, w } = base2D(n);
  const p2 = (p: Vec3): [number, number] => [dot(sub(p, o), u), dot(sub(p, o), w)];
  const boucles = [f.exterieur, ...f.trous].map((b) => b.map(p2));
  // Aire (formule du lacet) : extérieur moins trous.
  const lacet = (b: [number, number][]) => Math.abs(b.reduce((s, q, i) => s + q[0] * b[(i + 1) % b.length]![1] - b[(i + 1) % b.length]![0] * q[1], 0)) / 2;
  const aire = lacet(boucles[0]!) - boucles.slice(1).reduce((s, b) => s + lacet(b), 0);
  // Un point sur le bord (à la tolérance près) compte comme dedans : une arête posée le long du bord est gardée.
  const surLeBord = (q: [number, number]): boolean =>
    boucles.some((b) =>
      b.some((P, i) => {
        const Q = b[(i + 1) % b.length]!;
        const dx = Q[0] - P[0];
        const dy = Q[1] - P[1];
        const l2 = dx * dx + dy * dy;
        if (l2 < 1e-18) return Math.hypot(q[0] - P[0], q[1] - P[1]) < 1e-7;
        const t = Math.max(0, Math.min(1, ((q[0] - P[0]) * dx + (q[1] - P[1]) * dy) / l2));
        return Math.hypot(q[0] - P[0] - t * dx, q[1] - P[1] - t * dy) < 1e-7;
      }),
    );
  const dedans = (q: [number, number]): boolean => {
    if (surLeBord(q)) return true;
    let x = false;
    for (const b of boucles) {
      for (let i = 0, j = b.length - 1; i < b.length; j = i++) {
        const [xi, yi] = b[i]!;
        const [xj, yj] = b[j]!;
        if (yi > q[1] !== yj > q[1] && q[0] < ((xj - xi) * (q[1] - yi)) / (yj - yi) + xi) x = !x;
      }
    }
    return x;
  };
  const sortie: [Vec3, Vec3][] = [];
  let coupees = 0;
  let distance = 0;
  let projetees = 0;
  for (const [A0, B0] of segments) {
    const A = proj(A0);
    const B = proj(B0);
    if (dist(A, B) < 1e-9) continue;
    const a = p2(A);
    const b = p2(B);
    const ts = [0, 1];
    for (const bl of boucles) {
      for (let i = 0; i < bl.length; i++) {
        const P = bl[i]!;
        const Q = bl[(i + 1) % bl.length]!;
        const r = [b[0] - a[0], b[1] - a[1]];
        const s = [Q[0] - P[0], Q[1] - P[1]];
        const den = r[0]! * s[1]! - r[1]! * s[0]!;
        if (Math.abs(den) < 1e-15) continue;
        const t = ((P[0] - a[0]) * s[1]! - (P[1] - a[1]) * s[0]!) / den;
        const v = ((P[0] - a[0]) * r[1]! - (P[1] - a[1]) * r[0]!) / den;
        if (t > 1e-9 && t < 1 - 1e-9 && v >= -1e-12 && v <= 1 + 1e-12) ts.push(t);
      }
    }
    ts.sort((x, y) => x - y);
    let garde = 0;
    let debut: number | null = null;
    const morceaux: [number, number][] = [];
    for (let i = 0; i + 1 < ts.length; i++) {
      const t0 = ts[i]!;
      const t1 = ts[i + 1]!;
      if (t1 - t0 < 1e-12) continue;
      const tm = (t0 + t1) / 2;
      const ok = dedans([a[0] + (b[0] - a[0]) * tm, a[1] + (b[1] - a[1]) * tm]);
      if (ok) {
        garde += t1 - t0;
        if (debut === null) debut = t0;
        if (i + 2 >= ts.length || !dedans([a[0] + (b[0] - a[0]) * ((t1 + ts[i + 2]!) / 2), a[1] + (b[1] - a[1]) * ((t1 + ts[i + 2]!) / 2)])) {
          morceaux.push([debut, t1]);
          debut = null;
        }
      }
    }
    if (!morceaux.length) continue;
    projetees++;
    if (garde < 1 - 1e-9) coupees++;
    for (const [t0, t1] of morceaux) sortie.push([add(A, scale(sub(B, A), t0)), add(A, scale(sub(B, A), t1))]);
    distance = Math.max(distance, dist(A0, A), dist(B0, B));
  }
  const pente = (Math.acos(Math.min(1, Math.abs(n.z))) * 180) / Math.PI;
  return { segments: sortie, projetees, coupees, distance, aire, pente };
}

export interface ReglagesProjection {
  readonly direction: DirectionProjection;
  /** Direction de la vue (contexte d'édition), pour `direction: "vue"`. */
  readonly vue?: Vec3;
  readonly resultat: ResultatProjection;
}

/** Projette la sélection sur la face, en un pas. Lève `ErreurProjeter` (refus motivé). */
export function projeterSurFace(m: Modele, selection: readonly Id[], face: Id, r: ReglagesProjection, o: { readonly dans?: Id } = {}): Resultat & { extra: Projection & { readonly occurrence: Id | null } } {
  const src = segmentsSource(m, selection, face, o.dans);
  if (!src.length) throw new ErreurProjeter(ERREUR_PROJETER_SELECTION);
  const p = projeter(m, face, src, r.direction === "vue" ? (r.vue ?? null) : null, o.dans);
  if (!p.segments.length) throw new ErreurProjeter(ERREUR_PROJETER_RIEN);
  if (r.resultat === "dans") {
    const res = ajouterSegments(m, p.segments, o);
    return { ...res, extra: { ...p, occurrence: null } };
  }
  const g = grouperVide(m, { ...o, nom: "Projection" });
  const res = ajouterSegments(g.modele, p.segments, { dans: g.occurrence });
  // Groupe d'arêtes seulement : les faces qu'un contour fermé crée de lui-même sont retirées, leurs arêtes restent.
  const faces = Object.keys(contexte(res.modele, g.occurrence).faces);
  const fin = faces.length ? effacerEntites(res.modele, faces, { dans: g.occurrence }).modele : res.modele;
  return { modele: fin, rapport: { ...res.rapport, crees: [...g.rapport.crees, ...res.rapport.crees.filter((id) => !faces.includes(id))] }, extra: { ...p, occurrence: g.occurrence } };
}
