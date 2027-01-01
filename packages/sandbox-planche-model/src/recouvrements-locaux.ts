/** Locaux d'un même étage dont les sols se superposent largement : signalés, jamais corrigés ni écartés. */
import type { Vec3 } from "./vecteur.js";
import { newell } from "./geometrie-libre.js";
import { triangulerFace } from "./maillage.js";

export interface SolDeLocal {
  readonly niveau: string;
  readonly exterieur: readonly Vec3[];
  readonly trous: readonly (readonly Vec3[])[];
}
export interface Recouvrement<T> {
  readonly a: T;
  readonly b: T;
  /** Surface commune (m²). */
  readonly aire: number;
}

/** Part du plus petit des deux sols au-delà de laquelle le recouvrement est signalé. */
export const PART_RECOUVREMENT = 0.5;

type P = readonly [number, number];
type Triangle = readonly [P, P, P];
const produit = (a: P, b: P, c: P) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** Surface commune à deux triangles de sens direct : le premier est coupé par chaque côté du second. */
function aireCommune(t: Triangle, u: Triangle): number {
  let reste: P[] = [...t];
  for (let i = 0; i < 3 && reste.length; i++) {
    const a = u[i]!, b = u[(i + 1) % 3]!;
    const garde: P[] = [];
    reste.forEach((p, k) => {
      const q = reste[(k + 1) % reste.length]!;
      const dp = produit(a, b, p), dq = produit(a, b, q);
      if (dp >= 0) garde.push(p);
      if ((dp > 0 && dq < 0) || (dp < 0 && dq > 0)) {
        const s = dp / (dp - dq);
        garde.push([p[0] + s * (q[0] - p[0]), p[1] + s * (q[1] - p[1])]);
      }
    });
    reste = garde;
  }
  let double = 0;
  for (let i = 1; i + 1 < reste.length; i++) double += produit(reste[0]!, reste[i]!, reste[i + 1]!);
  return double / 2;
}

function preparer(sol: SolDeLocal) {
  const points: P[] = [...sol.exterieur, ...sol.trous.flat()].map((p) => [p.x, p.y]);
  const indices = triangulerFace(sol.exterieur, sol.trous, newell(sol.exterieur), { strict: true });
  const triangles: Triangle[] = [];
  let surface = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [points[indices[i]!]!, points[indices[i + 1]!]!, points[indices[i + 2]!]!];
    const double = produit(a, b, c);
    surface += Math.abs(double) / 2;
    triangles.push(double < 0 ? [a, c, b] : [a, b, c]);
  }
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  return { triangles, surface, boite: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const };
}

/** Paires de sols du même étage dont la partie commune dépasse la moitié du plus petit. */
export function recouvrementsForts<T extends SolDeLocal>(sols: readonly T[]): Recouvrement<T>[] {
  const prets = sols.map((sol) => ({ sol, ...preparer(sol) }));
  const forts: Recouvrement<T>[] = [];
  prets.forEach((a, i) => {
    for (const b of prets.slice(i + 1)) {
      if (a.sol.niveau !== b.sol.niveau || a.boite[0] >= b.boite[2] || b.boite[0] >= a.boite[2]
        || a.boite[1] >= b.boite[3] || b.boite[1] >= a.boite[3]) continue;
      let aire = 0;
      for (const t of a.triangles) for (const u of b.triangles) aire += aireCommune(t, u);
      if (aire > PART_RECOUVREMENT * Math.min(a.surface, b.surface)) forts.push({ a: a.sol, b: b.sol, aire });
    }
  });
  return forts;
}
