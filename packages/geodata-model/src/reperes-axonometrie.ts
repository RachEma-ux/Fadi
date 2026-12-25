import type { AnnotationPlan } from "./annotations-plan.js";
import type { CalqueAxonometrie } from "./axonometrie-diagramme.js";

type Position = readonly [number, number];

// Ellipsoïde WGS 84, celui de la projection locale du serveur.
const A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F), E = Math.sqrt(E2);
const RAD = Math.PI / 180;
const q = (sinus: number) =>
  (1 - E2) * (sinus / (1 - E2 * sinus * sinus) - Math.log((1 - E * sinus) / (1 + E * sinus)) / (2 * E));
const QP = q(1);

/** Projection azimutale équivalente (Lambert, ellipsoïde WGS 84), la même que le repère local du serveur. Mètres est, nord. */
export function projeterLaea([lon, lat]: Position, [lon0, lat0]: Position): [number, number] {
  const beta = Math.asin(q(Math.sin(lat * RAD)) / QP);
  const s0 = Math.sin(lat0 * RAD);
  const beta0 = Math.asin(q(s0) / QP);
  const rq = A * Math.sqrt(QP / 2);
  const d = A * Math.cos(lat0 * RAD) / Math.sqrt(1 - E2 * s0 * s0) / (rq * Math.cos(beta0));
  const dl = (lon - lon0) * RAD;
  const b = rq * Math.sqrt(2 / (1 + Math.sin(beta0) * Math.sin(beta) + Math.cos(beta0) * Math.cos(beta) * Math.cos(dl)));
  return [b * d * Math.cos(beta) * Math.sin(dl),
    b / d * (Math.cos(beta0) * Math.sin(beta) - Math.sin(beta0) * Math.cos(beta) * Math.cos(dl))];
}

/** Altitude la plus haute de la surface du calque à la verticale du point ; `null` hors de ses surfaces. */
function altitudeSurface(calque: CalqueAxonometrie, x: number, y: number): number | null {
  let haut: number | null = null;
  for (const { positions: p, indices } of calque.objets) for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]! * 3, b = indices[i + 1]! * 3, c = indices[i + 2]! * 3;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!;
    const det = ux * vy - uy * vx;
    if (det === 0) continue; // Face verticale : aucune altitude unique.
    const s = ((x - p[a]!) * vy - (y - p[a + 1]!) * vx) / det, t = (ux * (y - p[a + 1]!) - uy * (x - p[a]!)) / det;
    if (s < 0 || t < 0 || s + t > 1) continue;
    const z = p[a + 2]! + s * (p[b + 2]! - p[a + 2]!) + t * (p[c + 2]! - p[a + 2]!);
    if (haut === null || z > haut) haut = z;
  }
  return haut;
}

export interface RepereAxonometrie { readonly annotation: AnnotationPlan; readonly position: readonly [number, number, number] }

/** Pose chaque repère sur son calque. Un repère sans position sûre est rendu dans `absents`, jamais placé à peu près. */
export function placerReperes(calques: readonly CalqueAxonometrie[], centre: Position | undefined,
  annotations: readonly AnnotationPlan[]): { places: RepereAxonometrie[]; absents: AnnotationPlan[] } {
  const places: RepereAxonometrie[] = [], absents: AnnotationPlan[] = [];
  for (const annotation of annotations) {
    const calque = calques.find(c => c.coucheId === annotation.coucheId);
    const [x, y] = centre ? projeterLaea(annotation.position, centre) : [NaN, NaN];
    const z = !calque ? null : calque.elevation.mode === "planimetrique" ? 0 : altitudeSurface(calque, x, y);
    if (z === null || !Number.isFinite(x) || !Number.isFinite(y)) absents.push(annotation);
    else places.push({ annotation, position: [x, y, z] });
  }
  return { places, absents };
}
