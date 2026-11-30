/**
 * Report des matières d'origine sur le résultat d'un booléen (lot 6) : lu par les outils de solides et par le volume
 * composé (F04), sans dépendance entre eux.
 */
import { type FacesPolygonales, type Id, type Modele, contexte, matriceMonde, appliquer, positionsFace, transformerNormale } from "../geometrie-libre.js";
import { type Vec3, add, cross, dot, len, normalize, scale, sub, v3 } from "../vecteur.js";

/** Faces monde (avec matière) des solides d'origine, pour reporter les matières sur le résultat (aussi lu par le volume composé, F04). */
export function facesOrigine(m: Modele, occs: readonly Id[]): { exterieur: Vec3[]; normale: Vec3; materiau: string }[] {
  const r: { exterieur: Vec3[]; normale: Vec3; materiau: string }[] = [];
  for (const occ of occs) {
    const c = contexte(m, occ);
    const M = matriceMonde(m, occ);
    for (const f of Object.values(c.faces)) {
      if (!f.materiauRecto) continue;
      const p = positionsFace(c, f);
      r.push({ exterieur: p.exterieur.map((q) => (M ? appliquer(M, q) : q)), normale: normalize(M ? transformerNormale(M, f.normale) : f.normale), materiau: f.materiauRecto });
    }
  }
  return r;
}

function dansPolygone3D(p: Vec3, poly: readonly Vec3[], n: Vec3): boolean {
  // Projection sur le plan : somme des angles / parité par un axe dominant.
  const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
  const p2 = (q: Vec3): { x: number; y: number } => (az >= ax && az >= ay ? { x: q.x, y: q.y } : ax >= ay ? { x: q.y, y: q.z } : { x: q.x, y: q.z });
  const P = p2(p);
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = p2(poly[i] as Vec3), b = p2(poly[j] as Vec3);
    if (a.y > P.y !== b.y > P.y && P.x < ((b.x - a.x) * (P.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}

/** Matière de chaque face du résultat : face d'origine coplanaire (même sens) contenant son centre. */
export function materiauxDuResultat(faces: FacesPolygonales, origines: ReturnType<typeof facesOrigine>): (string | undefined)[] {
  return faces.map((f) => {
    const ext = f[0] as readonly Vec3[];
    let centre = v3(0, 0, 0);
    for (const p of ext) centre = add(centre, p);
    centre = scale(centre, 1 / ext.length);
    let n = v3(0, 0, 0);
    for (let i = 0; i < ext.length; i++) n = add(n, cross(ext[i] as Vec3, ext[(i + 1) % ext.length] as Vec3));
    if (len(n) < 1e-12) return undefined;
    n = normalize(n);
    for (const o of origines) {
      if (dot(o.normale, n) < 0.999) continue;
      if (Math.abs(dot(o.normale, sub(centre, o.exterieur[0] as Vec3))) > 1e-6) continue;
      if (dansPolygone3D(centre, o.exterieur, o.normale)) return o.materiau;
    }
    return undefined;
  });
}
