/**
 * Famille F02 « Modification et déformation », lots 0 et 1 (maquettes `analyses/familles/F02-Modification/maquettes/`
 * validées par Roch le 29 novembre 2026, point 23) — fonctions pures, ni React ni DOM :
 *
 * - lecture de la pente d'une face ou d'une arête (D1-F2-012) : pourcentage, degrés, sens de la descente ; une face
 *   gauche (facettes reliées par des arêtes adoucies) donne la plage de ses pentes ;
 * - plan visé et rendu coplanaire des sommets d'une sélection (D1-F2-066) : plan moyen (moindres carrés), plan d'une
 *   face désignée, ou plan horizontal à une altitude saisie ; les faces qui ne restent pas planes sont pliées
 *   (`deplacerSommets`, socle du lot 0).
 *
 * Aucune valeur n'est fournie par Fadi : l'altitude vient de la saisie, le plan de la géométrie.
 */
import { type Contexte, type Id, type Modele, type OptionsContexte, type Resultat, contexte, deplacerSommets } from "./geometrie-libre.js";
import { type Vec3, add, cross, dot, len, normalize, scale, sub, v3 } from "./vecteur.js";

// ————————————————————————————————————————————————————————————— Pente

/** Pente lue sur une face ou une arête (coordonnées monde). */
export interface LecturePente {
  readonly genre: "face" | "arete";
  readonly id: Id;
  /** Occurrences traversées depuis la racine (élément de la scène). */
  readonly chemin: readonly Id[];
  /** Point visé (monde), où s'affiche la lecture. */
  readonly point: Vec3;
  /** Pente en pourcentage (montée / course × 100) ; `null` si l'élément est vertical. */
  readonly pente: number | null;
  /** Angle avec l'horizontale, en degrés (0 à 90). */
  readonly angle: number;
  /** Sens de la descente (monde, unitaire et horizontal pour une arête, dans le plan pour une face) ; `null` si horizontal ou vertical. */
  readonly descente: Vec3 | null;
  /** Face gauche : plus faible et plus forte pente (%) de ses facettes ; `null` pour une face plane ou une arête. */
  readonly gauche: { readonly min: number; readonly max: number } | null;
  /** Longueur caractéristique de l'élément (m), pour dimensionner la flèche de descente. */
  readonly taille: number;
}

const EPS_HORIZONTAL = 1e-9;
const deg = (r: number) => (r * 180) / Math.PI;

/** Pente (%) et angle (°) d'une face de normale `n` (monde) ; `pente` nulle si la face est verticale. */
export function penteDeNormale(n: Vec3): { readonly pente: number | null; readonly angle: number; readonly descente: Vec3 | null } {
  const u = normalize(n);
  const nz = Math.min(1, Math.abs(u.z));
  const angle = deg(Math.acos(nz));
  if (nz < EPS_HORIZONTAL) return { pente: null, angle: 90, descente: null };
  const horiz = Math.hypot(u.x, u.y);
  const pente = (horiz / nz) * 100;
  if (horiz < EPS_HORIZONTAL) return { pente: 0, angle: 0, descente: null };
  // Plus grande pente dans le plan : -Z projeté sur le plan de la face.
  const d = add(v3(0, 0, -1), scale(u, u.z));
  return { pente, angle, descente: len(d) < EPS_HORIZONTAL ? null : normalize(d) };
}

/** Pente (%) et angle (°) d'une arête [a, b] (monde) ; `pente` nulle si l'arête est verticale. */
export function penteDeSegment(a: Vec3, b: Vec3): { readonly pente: number | null; readonly angle: number; readonly descente: Vec3 | null } {
  const d = sub(b, a);
  const h = Math.hypot(d.x, d.y);
  const dz = Math.abs(d.z);
  if (h < EPS_HORIZONTAL * Math.max(1, dz)) return { pente: null, angle: 90, descente: null };
  const pente = (dz / h) * 100;
  if (dz < EPS_HORIZONTAL) return { pente: 0, angle: 0, descente: null };
  const bas = d.z < 0 ? d : scale(d, -1);
  return { pente, angle: deg(Math.atan2(dz, h)), descente: normalize(bas) };
}

/** Contexte d'un élément de la scène (racine ou contenu de la définition de la dernière occurrence du chemin). */
function contexteDuChemin(m: Modele, chemin: readonly Id[]): Contexte | null {
  let c: Contexte = m.racine;
  for (const occ of chemin) {
    const o = c.occurrences[occ];
    const d = o ? m.definitions[o.definition] : undefined;
    if (!d) return null;
    c = d.contenu;
  }
  return c;
}

/**
 * Facettes d'une face gauche : faces du même contexte reliées à `face` par des arêtes adoucies (surface lissée). Rend
 * les identifiants, la face comprise ; une face sans voisine adoucie est seule.
 */
export function facettesReliees(m: Modele, chemin: readonly Id[], face: Id): Id[] {
  const c = contexteDuChemin(m, chemin);
  if (!c || !c.faces[face]) return [face];
  const cle = (x: Id, y: Id) => (x < y ? `${x}|${y}` : `${y}|${x}`);
  const adoucies = new Set<string>();
  for (const a of Object.values(c.aretes)) if (a.adoucie) adoucies.add(cle(a.a, a.b));
  if (adoucies.size === 0) return [face];
  const parArete = new Map<string, Id[]>();
  for (const f of Object.values(c.faces)) {
    for (const b of [f.exterieur, ...f.trous]) {
      for (let k = 0; k < b.length; k++) {
        const kk = cle(b[k] as Id, b[(k + 1) % b.length] as Id);
        if (!adoucies.has(kk)) continue;
        parArete.set(kk, [...(parArete.get(kk) ?? []), f.id]);
      }
    }
  }
  const vues = new Set<Id>([face]);
  const file: Id[] = [face];
  while (file.length > 0) {
    const f = c.faces[file.shift() as Id];
    if (!f) continue;
    for (const b of [f.exterieur, ...f.trous]) {
      for (let k = 0; k < b.length; k++) {
        for (const g of parArete.get(cle(b[k] as Id, b[(k + 1) % b.length] as Id)) ?? []) {
          if (!vues.has(g)) {
            vues.add(g);
            file.push(g);
          }
        }
      }
    }
  }
  return [...vues];
}

/** Écart minimal (en %) entre la plus faible et la plus forte pente pour qu'une surface soit dite gauche. */
const ECART_GAUCHE = 0.05;

/**
 * Lecture de la pente d'un élément visé. `normalesMonde` donne la normale monde des facettes du même chemin (scène) :
 * une face reliée à d'autres par des arêtes adoucies, dont les pentes diffèrent, est dite gauche (plage min–max).
 */
export function lirePente(
  m: Modele,
  el:
    | { readonly genre: "arete"; readonly id: Id; readonly chemin: readonly Id[]; readonly a: Vec3; readonly b: Vec3 }
    | { readonly genre: "face"; readonly id: Id; readonly chemin: readonly Id[]; readonly exterieur: readonly Vec3[]; readonly normale: Vec3 },
  point: Vec3,
  normalesMonde: (id: Id) => Vec3 | null = () => null,
): LecturePente {
  if (el.genre === "arete") {
    const p = penteDeSegment(el.a, el.b);
    return { genre: "arete", id: el.id, chemin: el.chemin, point, ...p, gauche: null, taille: len(sub(el.b, el.a)) };
  }
  const p = penteDeNormale(el.normale);
  let taille = 0;
  for (const q of el.exterieur) taille = Math.max(taille, len(sub(q, el.exterieur[0] as Vec3)));
  const facettes = facettesReliees(m, el.chemin, el.id);
  let gauche: LecturePente["gauche"] = null;
  if (facettes.length > 1) {
    const pentes = facettes.map((f) => (f === el.id ? el.normale : normalesMonde(f))).filter((n): n is Vec3 => n !== null).map((n) => penteDeNormale(n).pente);
    if (pentes.every((x): x is number => x !== null)) {
      const min = Math.min(...pentes);
      const max = Math.max(...pentes);
      if (max - min > ECART_GAUCHE) gauche = { min, max };
    }
  }
  return { genre: "face", id: el.id, chemin: el.chemin, point, ...p, gauche, taille };
}

/** Nombre arrondi au dixième, séparateur décimal de la locale. */
export function dixieme(x: number, sep: "." | ","): string {
  const r = Math.round(x * 10) / 10;
  return (Object.is(r, -0) ? 0 : r).toFixed(1).replace(".", sep);
}

/** Genre affiché d'une lecture : face plane, face gauche, face verticale, arête. */
export type GenreLecture = "face-plane" | "face-gauche" | "face-verticale" | "arete";
export function genreLecture(l: LecturePente): GenreLecture {
  if (l.genre === "arete") return "arete";
  if (l.gauche) return "face-gauche";
  return l.pente === null ? "face-verticale" : "face-plane";
}

// ————————————————————————————————————————————————————————————— Rendre coplanaire

export type ModePlan = "moyen" | "face" | "altitude";
export const MODES_PLAN: readonly ModePlan[] = ["moyen", "face", "altitude"];

/** Plan (point et normale unitaire), dans les coordonnées du contexte d'édition. */
export interface PlanVise {
  readonly point: Vec3;
  readonly normale: Vec3;
}

/** Erreurs nommées de « Rendre coplanaire » (clé du catalogue de messages de l'interface). */
export class ErreurCoplanaire extends Error {
  constructor(readonly cle: "sommets" | "plan-moyen" | "face" | "altitude") {
    super(cle);
  }
}

/** Sommets visés par la sélection (faces, arêtes, sommets) dans le contexte d'édition, sans doublon, dans l'ordre. */
export function sommetsDeLaSelection(m: Modele, selection: readonly Id[], o: OptionsContexte = {}): Id[] {
  const c = contexte(m, o.dans);
  const r: Id[] = [];
  const vus = new Set<Id>();
  const ajouter = (s: Id) => {
    if (!vus.has(s) && c.sommets[s]) {
      vus.add(s);
      r.push(s);
    }
  };
  for (const id of selection) {
    const f = c.faces[id];
    if (f) for (const b of [f.exterieur, ...f.trous]) b.forEach(ajouter);
    const a = c.aretes[id];
    if (a) {
      ajouter(a.a);
      ajouter(a.b);
    }
    if (c.sommets[id]) ajouter(id);
  }
  return r;
}

/** Vecteur propre de la plus petite valeur propre d'une matrice 3×3 symétrique (méthode de Jacobi). */
function plusPetitVecteurPropre(a: number[][]): Vec3 {
  const A = a.map((l) => [...l]);
  const V = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  for (let iter = 0; iter < 50; iter++) {
    let p = 0;
    let q = 1;
    let max = Math.abs(A[0]![1]!);
    for (const [i, j] of [
      [0, 2],
      [1, 2],
    ] as const) {
      if (Math.abs(A[i]![j]!) > max) {
        max = Math.abs(A[i]![j]!);
        p = i;
        q = j;
      }
    }
    if (max < 1e-15) break;
    const theta = (A[q]![q]! - A[p]![p]!) / (2 * A[p]![q]!);
    const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
    const c = 1 / Math.sqrt(t * t + 1);
    const s = t * c;
    for (let k = 0; k < 3; k++) {
      const akp = A[k]![p]!;
      const akq = A[k]![q]!;
      A[k]![p] = c * akp - s * akq;
      A[k]![q] = s * akp + c * akq;
    }
    for (let k = 0; k < 3; k++) {
      const apk = A[p]![k]!;
      const aqk = A[q]![k]!;
      A[p]![k] = c * apk - s * aqk;
      A[q]![k] = s * apk + c * aqk;
    }
    for (let k = 0; k < 3; k++) {
      const vkp = V[k]![p]!;
      const vkq = V[k]![q]!;
      V[k]![p] = c * vkp - s * vkq;
      V[k]![q] = s * vkp + c * vkq;
    }
  }
  let i = 0;
  for (let k = 1; k < 3; k++) if (A[k]![k]! < A[i]![i]!) i = k;
  return normalize(v3(V[0]![i]!, V[1]![i]!, V[2]![i]!));
}

/**
 * Plan moyen des points (moindres carrés orthogonaux) : passe par leur centre, normale = direction de plus faible
 * dispersion. Orienté vers le haut (ou vers +x, +y à défaut). Refus si les points sont alignés (aucun plan unique).
 */
export function planMoyen(points: readonly Vec3[]): PlanVise {
  if (points.length < 3) throw new ErreurCoplanaire("sommets");
  const n = points.length;
  const g = scale(points.reduce((s, p) => add(s, p), v3(0, 0, 0)), 1 / n);
  const C = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (const p of points) {
    const d = [p.x - g.x, p.y - g.y, p.z - g.z];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i]![j]! += d[i]! * d[j]!;
  }
  // Points alignés : deux valeurs propres nulles, la normale n'est pas définie.
  let etendue = 0;
  for (const p of points) etendue = Math.max(etendue, len(sub(p, g)));
  const u = plusPetitVecteurPropre(C);
  const dir = (() => {
    // Direction principale (pour tester l'alignement) : le point le plus éloigné du centre.
    let loin = points[0] as Vec3;
    for (const p of points) if (len(sub(p, g)) > len(sub(loin, g))) loin = p;
    return len(sub(loin, g)) < 1e-12 ? null : normalize(sub(loin, g));
  })();
  if (!dir || points.every((p) => len(cross(sub(p, g), dir)) <= 1e-9 * Math.max(1, etendue))) throw new ErreurCoplanaire("plan-moyen");
  const oriente = u.z < -1e-12 || (Math.abs(u.z) <= 1e-12 && (u.x < -1e-12 || (Math.abs(u.x) <= 1e-12 && u.y < 0))) ? scale(u, -1) : u;
  return { point: g, normale: oriente };
}

/** Projection orthogonale d'un point sur un plan. */
export function projeterSurPlan(p: Vec3, pl: PlanVise): Vec3 {
  const n = normalize(pl.normale);
  return sub(p, scale(n, dot(sub(p, pl.point), n)));
}

/** Aperçu de « Rendre coplanaire » : nouvelles positions, sommets déplacés, plus grand déplacement (m). */
export interface ApercuCoplanaire {
  readonly sommets: readonly Id[];
  readonly positions: ReadonlyMap<Id, Vec3>;
  readonly deplaces: number;
  readonly maximum: number;
}

/** Nouvelles positions des sommets, projetés sur le plan visé (contexte d'édition). */
export function apercuCoplanaire(m: Modele, sommets: readonly Id[], plan: PlanVise, o: OptionsContexte = {}): ApercuCoplanaire {
  const c = contexte(m, o.dans);
  const positions = new Map<Id, Vec3>();
  let deplaces = 0;
  let maximum = 0;
  for (const s of sommets) {
    const p = c.sommets[s]?.position;
    if (!p) continue;
    const q = projeterSurPlan(p, plan);
    const d = len(sub(q, p));
    positions.set(s, q);
    if (d > 1e-9) {
      deplaces++;
      maximum = Math.max(maximum, d);
    }
  }
  return { sommets, positions, deplaces, maximum };
}

/** Rend coplanaires les sommets sur le plan visé, en un pas ; les faces qui ne restent pas planes sont pliées. */
export function rendreCoplanaire(m: Modele, sommets: readonly Id[], plan: PlanVise, o: OptionsContexte = {}): Resultat & { extra: { readonly deplaces: number; readonly pliees: number; readonly maximum: number } } {
  if (sommets.length < 3) throw new ErreurCoplanaire("sommets");
  const a = apercuCoplanaire(m, sommets, plan, o);
  const r = deplacerSommets(m, a.positions, o);
  return { ...r, extra: { ...r.extra, maximum: a.maximum } };
}
