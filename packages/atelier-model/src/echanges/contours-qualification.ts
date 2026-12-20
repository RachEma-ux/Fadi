import { aire, distance, intersectionSegments, pointDansPolygone, projectionSurSegment, type Vec } from "../geometrie.js";
import type { Contour } from "../modele.js";
import { TOLERANCE_REDUCTEUR } from "../unites.js";

type Cote = readonly [Vec, Vec];
const cotes = (p: readonly Vec[]): Cote[] => p.map((a, i) => [a, p[(i + 1) % p.length]!] as const);
const contact = ([a, b]: Cote, [c, d]: Cote): boolean =>
  intersectionSegments(a, b, c, d) !== null
  || projectionSurSegment(a, c, d).distance <= TOLERANCE_REDUCTEUR
  || projectionSurSegment(b, c, d).distance <= TOLERANCE_REDUCTEUR
  || projectionSurSegment(c, a, b).distance <= TOLERANCE_REDUCTEUR
  || projectionSurSegment(d, a, b).distance <= TOLERANCE_REDUCTEUR;
const seTouchent = (a: Cote[], b: Cote[]) => a.some((c) => b.some((d) => contact(c, d)));
const seChevauchent = (a: Cote[], b: Cote[], p: readonly Vec[], q: readonly Vec[]) =>
  seTouchent(a, b) || pointDansPolygone(p[0]!, q) || pointDansPolygone(q[0]!, p);

function anneau(p: readonly Vec[]): { aire: number; cotes: Cote[] } | null {
  if (p.length < 3 || p.some((v) => !Number.isFinite(v.x) || !Number.isFinite(v.y))) return null;
  const surface = aire(p), segments = cotes(p);
  if (!Number.isFinite(surface) || surface <= 0 || segments.some(([a, b]) => distance(a, b) <= TOLERANCE_REDUCTEUR)) return null;
  for (let i = 0; i < segments.length; i++) {
    const [a, b] = segments[i]!;
    const c = segments[(i + 1) % segments.length]![1];
    // Un retour sur le même segment n'est pas un sommet topologique valide.
    if ((a.x - b.x) * (c.x - b.x) + (a.y - b.y) * (c.y - b.y) > 0
      && (projectionSurSegment(c, a, b).distance <= TOLERANCE_REDUCTEUR
        || projectionSurSegment(a, b, c).distance <= TOLERANCE_REDUCTEUR)) return null;
    if (segments.some((d, j) => j > i + 1 && !(i === 0 && j === segments.length - 1) && contact([a, b], d))) return null;
  }
  return { aire: surface, cotes: segments };
}

export type AirePlanQualifiee = { aireM2: number; motif: null } |
  { aireM2: null; motif: "contour-non-qualifie" | "trou-non-qualifie" | "contours-ambigus" };

/** Les boucles natives sont fermées implicitement. Aucun accrochage, réparation ou affectation par proximité. */
export function airePlanQualifiee(polygones: readonly Contour[]): AirePlanQualifiee {
  if (!polygones.length) return { aireM2: null, motif: "contour-non-qualifie" };
  const exterieurs = polygones.map((p) => anneau(p.contour));
  let total = 0;
  for (const [i, p] of polygones.entries()) {
    const ext = exterieurs[i];
    if (!ext) return { aireM2: null, motif: "contour-non-qualifie" };
    for (let j = 0; j < i; j++) {
      const precedent = exterieurs[j]!;
      if (seChevauchent(ext.cotes, precedent.cotes, p.contour, polygones[j]!.contour)) {
        return { aireM2: null, motif: "contours-ambigus" };
      }
    }
    let net = ext.aire;
    const trous = p.trous.map(anneau);
    for (const [j, trou] of p.trous.entries()) {
      const vide = trous[j];
      if (!vide || !trou.every((q) => pointDansPolygone(q, p.contour)) || seTouchent(vide.cotes, ext.cotes)) {
        return { aireM2: null, motif: "trou-non-qualifie" };
      }
      for (let k = 0; k < j; k++) {
        const precedent = trous[k]!;
        if (seChevauchent(vide.cotes, precedent.cotes, trou, p.trous[k]!)) return { aireM2: null, motif: "trou-non-qualifie" };
      }
      net -= vide.aire;
    }
    if (!Number.isFinite(net) || net <= 0) return { aireM2: null, motif: "contour-non-qualifie" };
    total += net;
  }
  return Number.isFinite(total) ? { aireM2: total, motif: null } : { aireM2: null, motif: "contour-non-qualifie" };
}

function memeAnneau(a: readonly Vec[], b: readonly Vec[]): boolean {
  return a.length === b.length && b.some((v, i) => distance(a[0]!, v) <= TOLERANCE_REDUCTEUR
    && [1, -1].some((sens) => a.every((p, j) => distance(p, b[(i + sens * j + b.length) % b.length]!) <= TOLERANCE_REDUCTEUR)));
}

/** Après qualification des boucles : même emprise, trou à trou, sans choix par proximité. */
export function memeEmpriseQualifiee(a: Contour, b: Contour): boolean {
  if (!memeAnneau(a.contour, b.contour) || a.trous.length !== b.trous.length) return false;
  const correspondances = a.trous.map((t) => b.trous.flatMap((v, i) => memeAnneau(t, v) ? [i] : []));
  return correspondances.every((c) => c.length === 1) && new Set(correspondances.map((c) => c[0])).size === b.trous.length;
}
