/** Échantillonnage commun Site/Planche. L'ordre des appels du générateur fait partie du contrat. */
export type PointPlan = readonly [number, number];
export type IssuePoints<P> = { readonly points: P[] } | { readonly trop: number };
export type IssueEchantillon<P> = IssuePoints<P> | { readonly limite: number };

export function echantillonnerPoints<P>(o: {
  readonly candidats: number;
  readonly maximum: number;
  readonly distanceMin: number;
  readonly dessiner: () => P;
  readonly accepter: (p: P) => boolean;
  readonly distance: (a: P, b: P) => number;
  readonly objectif?: number;
  readonly budgetComparaisons?: number;
}): IssueEchantillon<P> {
  const points: P[] = [];
  let comparaisons = 0;
  for (let j = 0; j < o.candidats; j++) {
    const p = o.dessiner();
    if (!o.accepter(p)) continue;
    if (o.distanceMin > 0) {
      let tropPres = false;
      for (const a of points) {
        if (o.budgetComparaisons !== undefined && ++comparaisons > o.budgetComparaisons) return { limite: points.length };
        if (o.distance(a, p) < o.distanceMin) { tropPres = true; break; }
      }
      if (tropPres) continue;
    }
    points.push(p);
    if (points.length > o.maximum) return { trop: points.length };
    if (points.length === o.objectif) break;
  }
  return { points };
}

function dansPolygone(p: PointPlan, poly: readonly PointPlan[]): boolean {
  let dedans = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!, b = poly[j]!;
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) dedans = !dedans;
  }
  return dedans;
}

export const MAX_CANDIDATS_SITE = 200_000;
export const MAX_INSTANCES_SITE = 2000;

export function pointsSurfaceSite(
  z: { readonly poly: readonly PointPlan[]; readonly aire: number },
  exclusions: readonly (readonly PointPlan[])[],
  r: { readonly densite: number; readonly dmin: number },
  hasard: () => number,
): IssuePoints<PointPlan> {
  const xs = z.poly.map((p) => p[0]), ys = z.poly.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  // Conserver parenthèses et ordre historiques : les poses qui suivent lisent la même suite de tirages.
  const candidats = Math.round((r.densite * (x1 - x0) * (y1 - y0)) / 100);
  if (candidats > MAX_CANDIDATS_SITE) return { trop: Math.round((r.densite * z.aire) / 100) };
  const rPoints = echantillonnerPoints<PointPlan>({
    candidats, maximum: MAX_INSTANCES_SITE, distanceMin: r.dmin,
    dessiner: () => [x0 + hasard() * (x1 - x0), y0 + hasard() * (y1 - y0)],
    accepter: (p) => dansPolygone(p, z.poly) && !exclusions.some((e) => dansPolygone(p, e)),
    distance: (a, p) => Math.hypot(a[0] - p[0], a[1] - p[1]),
  });
  if ("limite" in rPoints) throw new Error("Estimation du Site interrompue.");
  return rPoints;
}
