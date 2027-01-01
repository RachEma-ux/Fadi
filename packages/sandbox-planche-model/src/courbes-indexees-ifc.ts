/**
 * (FA-103) Points d'une `IfcIndexedPolyCurve` : ses segments déclarés sont suivis dans leur ordre, un arc (`IfcArcIndex`)
 * par le cercle de ses trois points. Pur. La Planche dessine en facettes : l'arc devient une suite de points pris sur le
 * cercle, à un écart de flèche connu, jamais ses deux cordes.
 */
import { SOMMETS_FACE_IFC } from "./decoupes-ifc.js";
import { add, cross, dot, len, scale, sub, type Vec3 } from "./vecteur.js";

/** Flèche (m) visée entre l'arc et ses facettes, dans les bornes de facettes d'un tour complet. */
export const FLECHE_ARC_IFC = 0.001;
const FACETTES_TOUR = { min: 24, max: 96 };

export interface SegmentIndexeIfc {
  readonly type: string;
  /** Rangs dans la liste de points, à partir de 1. */
  readonly rangs: readonly number[];
}

/** Points de l'arc a → m → b après a ; m et b, déclarés, y sont exactement ; trois points alignés restent deux segments droits. */
export function pointsArcIfc(a: Vec3, m: Vec3, b: Vec3, metresParUnite = 1): Vec3[] {
  const u = sub(m, a), v = sub(b, a), n = cross(u, v), nn = dot(n, n);
  if (!(Math.sqrt(nn) > 1e-9 * len(u) * len(v))) return [m, b];
  // Centre du cercle circonscrit, depuis a.
  const versCentre = scale(add(scale(cross(v, n), dot(u, u)), scale(cross(n, u), dot(v, v))), 1 / (2 * nn));
  const centre = add(a, versCentre), rayon = len(versCentre);
  const x = scale(sub(a, centre), 1 / rayon), axe = scale(n, 1 / Math.sqrt(nn)), y = cross(axe, x);
  const angle = (p: Vec3) => { const d = sub(p, centre), t = Math.atan2(dot(d, y), dot(d, x)); return t < 0 ? t + 2 * Math.PI : t; };
  const pas = Math.min(2 * Math.PI / FACETTES_TOUR.min, Math.max(2 * Math.PI / FACETTES_TOUR.max, 2 * Math.acos(Math.max(-1, 1 - FLECHE_ARC_IFC / (rayon * metresParUnite)))));
  const entre = (debut: number, fin: number): Vec3[] => {
    const nombre = Math.max(1, Math.ceil((fin - debut) / pas - 1e-9));
    return Array.from({ length: nombre - 1 }, (_, i) => {
      const t = debut + ((fin - debut) * (i + 1)) / nombre;
      return add(centre, add(scale(x, rayon * Math.cos(t)), scale(y, rayon * Math.sin(t))));
    });
  };
  // Le sens a → m → b est direct autour de `axe` : les deux angles se suivent.
  const milieu = angle(m);
  return [...entre(0, milieu), m, ...entre(milieu, angle(b)), b];
}

/**
 * Points de la courbe ; sans segments déclarés, la liste elle-même. `null` si un segment est d'un autre type, incomplet,
 * hors de la liste, s'il ne commence pas où finit le précédent, ou si les arcs demandent trop de points : la courbe n'est
 * alors pas devinée.
 */
export function pointsCourbeIndexee(liste: readonly Vec3[], segments: readonly SegmentIndexeIfc[] | null, metresParUnite = 1): { readonly points: Vec3[]; readonly arcs: number } | null {
  if (!segments) return { points: [...liste], arcs: 0 };
  const points: Vec3[] = [];
  let arcs = 0, fin: Vec3 | null = null;
  for (const s of segments) {
    const p: (Vec3 | undefined)[] = s.rangs.map((k) => liste[k - 1]);
    const arc = s.type === "IFCARCINDEX";
    if ((!arc && s.type !== "IFCLINEINDEX") || (arc ? p.length !== 3 : p.length < 2) || !p.every((q): q is Vec3 => !!q)) return null;
    if (fin && len(sub(fin, p[0]!)) * metresParUnite > 1e-6) return null;
    if (!fin) points.push(p[0]!);
    if (arc) {
      arcs++;
      points.push(...pointsArcIfc(p[0]!, p[1]!, p[2]!, metresParUnite));
    } else for (const q of p.slice(1) as Vec3[]) points.push(q);
    if (arcs && points.length > SOMMETS_FACE_IFC) return null;
    fin = p[p.length - 1]!;
  }
  return points.length ? { points, arcs } : null;
}
