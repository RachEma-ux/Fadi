/**
 * Heures d'ensoleillement (F17, socle 0 et lot 3) : passage de la sélection de la Planche aux faces analysées, poignée du
 * pas de la grille. Pur, sans React ni DOM.
 */
import { type FaceAnalyse, type Modele, PAS_GRILLE_MAX, PAS_GRILLE_MIN, type PointAnalyse, contexte, type Rayon, type Vec3 } from "@parcours/sandbox-planche-model";

/**
 * Clés des faces analysées désignées par la sélection du contexte ouvert : une face sélectionnée donne sa clé, un objet
 * (groupe, composant) donne le préfixe de toutes ses faces. Les autres éléments (arêtes, annotations) sont ignorés.
 */
export function designationFaces(m: Modele, chemin: readonly string[], dans: string | undefined, selection: readonly string[]): { readonly cles: readonly string[]; readonly prefixes: readonly string[] } {
  const c = contexte(m, dans);
  const cles: string[] = [];
  const prefixes: string[] = [];
  for (const id of selection) {
    if (c.faces[id]) cles.push([...chemin, id].join("/"));
    else if (c.occurrences[id]) prefixes.push(`${[...chemin, id].join("/")}/`);
  }
  return { cles, prefixes };
}

/** Faces retenues parmi toutes les faces analysées. */
export function facesDesignees(toutes: readonly FaceAnalyse[], d: { readonly cles: readonly string[]; readonly prefixes: readonly string[] }): FaceAnalyse[] {
  const cles = new Set(d.cles);
  return toutes.filter((f) => cles.has(f.cle) || d.prefixes.some((p) => f.cle.startsWith(p)));
}

const sous = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const long = (a: Vec3): number => Math.hypot(a.x, a.y, a.z);

/** Ancre (premier point de la grille de la première face) et direction de la poignée (première arête de cette face). */
export function ancrePas(faces: readonly FaceAnalyse[], grille: readonly (readonly PointAnalyse[])[] | null): { readonly ancre: Vec3; readonly u: Vec3; readonly face: FaceAnalyse } | null {
  const f = faces[0];
  const p = grille?.[0]?.[0];
  if (!f || !p || f.exterieur.length < 2) return null;
  const e = sous(f.exterieur[1]!, f.exterieur[0]!);
  const l = long(e);
  if (l < 1e-9) return null;
  return { ancre: p.position, u: { x: e.x / l, y: e.y / l, z: e.z / l }, face: f };
}

/** Pas réglé par la poignée : rayon coupé par le plan de la face, distance à l'ancre, bornée et arrondie au décimètre. */
export function pasDepuisRayon(r: Rayon, a: { readonly ancre: Vec3; readonly face: FaceAnalyse }): number | null {
  const n = a.face.normale;
  const q = a.face.exterieur[0]!;
  const den = r.direction.x * n.x + r.direction.y * n.y + r.direction.z * n.z;
  if (Math.abs(den) < 1e-9) return null;
  const k = ((q.x - r.origine.x) * n.x + (q.y - r.origine.y) * n.y + (q.z - r.origine.z) * n.z) / den;
  if (k <= 0) return null;
  const p = { x: r.origine.x + r.direction.x * k, y: r.origine.y + r.direction.y * k, z: r.origine.z + r.direction.z * k };
  return bornerPas(long(sous(p, a.ancre)));
}

export const bornerPas = (v: number): number => Math.min(PAS_GRILLE_MAX, Math.max(PAS_GRILLE_MIN, Math.round(v * 10) / 10));
