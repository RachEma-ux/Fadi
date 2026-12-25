/**
 * Deux coques fermées sont-elles à l'écart l'une de l'autre ? Oui si aucun triangle de l'une ne vient à moins de `ecart` d'un
 * triangle de l'autre, et si aucune n'est dans l'autre. Vaut pour des formes creuses, qu'aucun plan ne sépare (un L et le
 * poteau de son creux). Des coques qui se touchent ne sont pas prouvées ici.
 */
import type { Face } from "./geometrie-libre.js";
import { triangulerFaceControlee } from "./maillage.js";
import { cross, dot, len, sub, type Vec3 } from "./vecteur.js";

type Triangle = readonly [Vec3, Vec3, Vec3];
export interface CoqueTriangulee { readonly triangles: readonly { readonly t: Triangle; readonly min: readonly number[]; readonly max: readonly number[] }[] }
const xyz = (p: Vec3): readonly [number, number, number] => [p.x, p.y, p.z];

/** Triangles d'une coque, tournés du même côté ; `null` si une face ne se découpe pas exactement. */
export function triangulerCoque(faces: readonly { readonly face: Face; readonly exterieur: readonly Vec3[]; readonly trous: readonly (readonly Vec3[])[]; readonly retournee: boolean }[]): CoqueTriangulee | null {
  const triangles: CoqueTriangulee["triangles"][number][] = [];
  for (const { face, exterieur, trous, retournee } of faces) {
    const r = triangulerFaceControlee(exterieur, trous, face.normale), pts = [...exterieur, ...trous.flat()];
    if (!r.exacte) return null;
    for (let i = 0; i < r.triangles.length; i += 3) {
      const [a, b, c] = [pts[r.triangles[i]!]!, pts[r.triangles[i + 1]!]!, pts[r.triangles[i + 2]!]!];
      const t: Triangle = (dot(cross(sub(b, a), sub(c, a)), face.normale) < 0) !== retournee ? [a, c, b] : [a, b, c];
      const p = t.map(xyz);
      triangles.push({ t, min: [0, 1, 2].map((k) => Math.min(p[0]![k]!, p[1]![k]!, p[2]![k]!)), max: [0, 1, 2].map((k) => Math.max(p[0]![k]!, p[1]![k]!, p[2]![k]!)) });
    }
  }
  return { triangles };
}

/** Un axe laisse plus de `ecart` entre les deux triangles : leurs plans, leurs côtés deux à deux, et leurs côtés dans leur plan. */
function eloignes(a: Triangle, b: Triangle, ecart: number): boolean {
  const cotes = (t: Triangle) => [sub(t[1], t[0]), sub(t[2], t[1]), sub(t[0], t[2])];
  const [ea, eb] = [cotes(a), cotes(b)], na = cross(ea[0]!, ea[1]!), nb = cross(eb[0]!, eb[1]!);
  const vide = (axe: Vec3): boolean => {
    const l = len(axe);
    if (!(l > 1e-12)) return false;
    const [pa, pb] = [a.map((p) => dot(axe, sub(p, a[0])) / l), b.map((p) => dot(axe, sub(p, a[0])) / l)];
    return Math.min(...pb) - Math.max(...pa) > ecart || Math.min(...pa) - Math.max(...pb) > ecart;
  };
  return vide(na) || vide(nb) || ea.some((x) => eb.some((y) => vide(cross(x, y)))) || ea.some((x) => vide(cross(na, x))) || eb.some((y) => vide(cross(nb, y)));
}

/** Le point est-il dans la coque ? Angle solide sous lequel il la voit : une sphère entière dedans, rien dehors. */
function dedans(p: Vec3, c: CoqueTriangulee): boolean {
  let angle = 0;
  for (const { t } of c.triangles) {
    const [a, b, d] = [sub(t[0], p), sub(t[1], p), sub(t[2], p)], [la, lb, ld] = [len(a), len(b), len(d)];
    angle += 2 * Math.atan2(dot(a, cross(b, d)), la * lb * ld + dot(a, b) * ld + dot(b, d) * la + dot(d, a) * lb);
  }
  return Math.abs(angle) > 2 * Math.PI;
}

/** `pas` compte le travail ; à court, rien n'est prouvé. */
export function coquesEloignees(a: CoqueTriangulee, b: CoqueTriangulee, ecart: number, pas: (n: number) => boolean): boolean {
  if (!pas(a.triangles.length * b.triangles.length)) return false;
  for (const x of a.triangles) for (const y of b.triangles) {
    if ([0, 1, 2].some((k) => x.min[k]! > y.max[k]! + ecart || y.min[k]! > x.max[k]! + ecart)) continue;
    if (!pas(20) || !eloignes(x.t, y.t, ecart)) return false;
  }
  const [pa, pb] = [a.triangles[0]?.t[0], b.triangles[0]?.t[0]];
  return pa !== undefined && pb !== undefined && !dedans(pa, b) && !dedans(pb, a);
}
