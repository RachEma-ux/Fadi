/**
 * Report des matières d'origine sur le résultat d'un booléen (lot 6) : lu par les outils de solides et par le volume
 * composé (F04), sans dépendance entre eux ; aussi par « Soustraire en gardant », « Écrêter » et la coupe d'une pièce.
 */
import { type FacesPolygonales, type Id, type Modele, contexte, matriceMonde, appliquer, positionsFace, transformerNormale } from "../geometrie-libre.js";
import { triangulerFace } from "../maillage.js";
import { type Vec3, add, cross, dot, len, normalize, scale, sub, v3 } from "../vecteur.js";

export interface FaceOrigine { readonly exterieur: Vec3[]; readonly trous: Vec3[][]; readonly normale: Vec3; readonly materiau: string }

/** Faces monde (avec matière) des solides d'origine, pour reporter les matières sur le résultat (aussi lu par le volume composé, F04). */
export function facesOrigine(m: Modele, occs: readonly Id[]): FaceOrigine[] {
  const r: FaceOrigine[] = [];
  for (const occ of occs) {
    const c = contexte(m, occ);
    const M = matriceMonde(m, occ);
    for (const f of Object.values(c.faces)) {
      if (!f.materiauRecto) continue;
      const p = positionsFace(c, f);
      const monde = (b: readonly Vec3[]) => b.map((q) => (M ? appliquer(M, q) : q));
      r.push({ exterieur: monde(p.exterieur), trous: p.trous.map(monde), normale: normalize(M ? transformerNormale(M, f.normale) : f.normale), materiau: f.materiauRecto });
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

const dansFace = (p: Vec3, exterieur: readonly Vec3[], trous: readonly (readonly Vec3[])[], n: Vec3): boolean => dansPolygone3D(p, exterieur, n) && !trous.some((t) => dansPolygone3D(p, t, n));

const milieu = (pts: readonly Vec3[]): Vec3 => scale(pts.reduce(add, v3(0, 0, 0)), 1 / pts.length);

/** Un point de la face elle-même : son centre, ou celui de son plus grand triangle quand elle est creuse ou percée là. */
function pointDansFace(f: FacesPolygonales[number], n: Vec3): Vec3 {
  const [ext, ...trous] = f as readonly [readonly Vec3[], ...(readonly Vec3[])[]];
  const centre = milieu(ext);
  if (dansFace(centre, ext, trous, n)) return centre;
  const pts = [ext, ...trous].flat(), t = triangulerFace(ext, trous, n);
  let meilleur = centre, aire = 0;
  for (let i = 0; i + 2 < t.length; i += 3) {
    const [a, b, c] = [pts[t[i]!]!, pts[t[i + 1]!]!, pts[t[i + 2]!]!];
    const x = len(cross(sub(b, a), sub(c, a)));
    if (x > aire) [meilleur, aire] = [milieu([a, b, c]), x];
  }
  return meilleur;
}

/** Matière de chaque face du résultat : face d'origine coplanaire (même sens) dont elle est un morceau. */
export function materiauxDuResultat(faces: FacesPolygonales, origines: readonly FaceOrigine[]): (string | undefined)[] {
  return faces.map((f) => {
    const ext = f[0] as readonly Vec3[];
    let n = v3(0, 0, 0);
    for (let i = 0; i < ext.length; i++) n = add(n, cross(ext[i] as Vec3, ext[(i + 1) % ext.length] as Vec3));
    if (len(n) < 1e-12) return undefined;
    n = normalize(n);
    const centre = pointDansFace(f, n);
    for (const o of origines) {
      if (dot(o.normale, n) < 0.999) continue;
      if (Math.abs(dot(o.normale, sub(centre, o.exterieur[0] as Vec3))) > 1e-6) continue;
      if (dansFace(centre, o.exterieur, o.trous, o.normale)) return o.materiau;
    }
    return undefined;
  });
}
