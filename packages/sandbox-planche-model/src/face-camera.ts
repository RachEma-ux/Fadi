/**
 * (PL-05-04, §9) Composant « Toujours face à la caméra » : affichage seulement, le dessin n'est jamais modifié. L'objet
 * tourne sur place, autour de la verticale de son centre (son origine peut être loin, à celle du dessin) ; sa face avant est celle qu'il montre du côté − de son axe vert, donc un
 * composant dessiné de face garde sa droite à droite. Imbriqués, c'est l'objet extérieur qui tourne. Un composant ouvert
 * à l'édition garde son orientation réelle.
 */
import { type Definition, type Id, type Matrice4, type Modele, IDENTITE, appliquer, composer } from "./geometrie-libre.js";
import { type Vec3, v3 } from "./vecteur.js";

/** Caméra d'une vue. Sans `position` : projection parallèle, tous les objets regardent dans la même direction. */
export interface PointDeVue {
  readonly position?: Vec3;
  readonly direction: Vec3;
  readonly haut: Vec3;
  /** Chemin du contexte ouvert (racine → occurrence) : ce qui est édité ne tourne pas. */
  readonly ouvert?: readonly Id[];
}

const AUCUNE: ReadonlySet<Id> = new Set();
const connues = new WeakMap<Modele["definitions"], ReadonlySet<Id>>();

/** Définitions face à la caméra, et celles qui en contiennent une. */
export function definitionsFaceCamera(m: Modele): ReadonlySet<Id> {
  const vues = connues.get(m.definitions);
  if (vues) return vues;
  const toutes = Object.values(m.definitions);
  const r = new Set(toutes.filter((d) => d.faceCamera).map((d) => d.id));
  if (r.size) {
    const parents = new Map<Id, Id[]>();
    for (const d of toutes) for (const o of Object.values(d.contenu.occurrences)) parents.set(o.definition, [...(parents.get(o.definition) ?? []), d.id]);
    for (const id of r) for (const p of parents.get(id) ?? []) r.add(p);
  }
  const sortie = r.size ? r : AUCUNE;
  connues.set(m.definitions, sortie);
  return sortie;
}

/** Objet tournant : sa place réelle `M` et le point autour duquel il tourne (monde). */
export interface ObjetTournant {
  readonly M: Matrice4;
  readonly centre: Vec3;
}

type Boite = { min: Vec3; max: Vec3 } | null;
const boites = new WeakMap<Modele["definitions"], Map<Id, Boite>>();

/** Boîte du contenu d'une définition, dans ses propres axes ; `null` si elle est vide. */
function boiteLocale(m: Modele, id: Id, profondeur = 0): Boite {
  const vues = boites.get(m.definitions) ?? new Map<Id, Boite>();
  boites.set(m.definitions, vues);
  if (vues.has(id)) return vues.get(id)!;
  const c = m.definitions[id]?.contenu;
  if (!c || profondeur > 32) return null;
  const [min, max] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  const garder = (p: Vec3): void => [p.x, p.y, p.z].forEach((x, i) => { min[i] = Math.min(min[i]!, x); max[i] = Math.max(max[i]!, x); });
  for (const s of Object.values(c.sommets)) garder(s.position);
  for (const o of Object.values(c.occurrences)) {
    const b = boiteLocale(m, o.definition, profondeur + 1);
    if (b) for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) garder(appliquer(o.transformation, v3(x, y, z)));
  }
  const r = min[0]! <= max[0]! ? { min: v3(min[0]!, min[1]!, min[2]!), max: v3(max[0]!, max[1]!, max[2]!) } : null;
  vues.set(id, r);
  return r;
}

/** La définition `id` posée par `M`, prête à tourner. */
export function objetTournant(m: Modele, id: Id, M: Matrice4): ObjetTournant {
  const b = boiteLocale(m, id);
  return { M, centre: appliquer(M, b ? v3((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2) : v3(0, 0, 0)) };
}

/** Ce qui ne bouge pas quand l'objet tourne : son centre et son axe vertical, du bas au haut de l'objet (monde). */
export interface AxeTournant {
  readonly centre: Vec3;
  readonly bas: Vec3;
  readonly haut: Vec3;
}

/** Axe d'un objet posé par `M` ; `null` s'il ne tourne jamais (sa face avant est à plat). */
export function axeTournant(m: Modele, id: Id, { M, centre }: ObjetTournant): AxeTournant | null {
  const b = boiteLocale(m, id);
  if (!b || !avantDe(M)) return null;
  const z = [b.min.x, b.max.x].flatMap((x) => [b.min.y, b.max.y].flatMap((y) => [b.min.z, b.max.z].map((k) => appliquer(M, v3(x, y, k)).z)));
  return { centre, bas: v3(centre.x, centre.y, Math.min(...z)), haut: v3(centre.x, centre.y, Math.max(...z)) };
}

/** Point de l'axe à la hauteur de `p`. */
export const surAxeTournant = (a: AxeTournant, p: Vec3): Vec3 => v3(a.centre.x, a.centre.y, Math.min(a.haut.z, Math.max(a.bas.z, p.z)));

/** L'occurrence au bout de `chemin` tourne-t-elle ? Pas si elle est ouverte à l'édition, ou contient ce qui l'est. */
export function tourneVersCamera(d: Definition | undefined, chemin: readonly Id[], ouvert: readonly Id[] = []): boolean {
  return d?.faceCamera === true && !(ouvert.length >= chemin.length && chemin.every((id, i) => ouvert[i] === id));
}

/** Objet tournant auquel appartient ce qui est au bout de `chemin` : son chemin et sa place ; `null` : aucun. */
export function objetFaceCamera(m: Modele, chemin: readonly Id[], ouvert?: readonly Id[]): (ObjetTournant & { readonly chemin: readonly Id[]; readonly definition: Id }) | null {
  let c = m.racine;
  let M: Matrice4 = IDENTITE;
  for (let i = 0; i < chemin.length; i++) {
    const o = c.occurrences[chemin[i]!];
    const d = o && m.definitions[o.definition];
    if (!o || !d) return null;
    M = composer(M, o.transformation);
    const ici = chemin.slice(0, i + 1);
    if (tourneVersCamera(d, ici, ouvert)) return { chemin: ici, definition: d.id, ...objetTournant(m, d.id, M) };
    c = d.contenu;
  }
  return null;
}

/** Face avant de l'objet, à plat sur le sol ; `null` si elle n'a pas de direction (objet couché). */
function avantDe(M: Matrice4): { readonly x: number; readonly y: number } | null {
  const g = (i: number) => M[i] ?? 0;
  const avant = { x: -g(1), y: -g(5) };
  return Math.hypot(avant.x, avant.y) > 1e-6 * Math.hypot(avant.x, avant.y, g(9)) ? avant : null;
}

/** Angle (rad, autour de la verticale) qui amène l'objet face à la caméra ; 0 si sa face avant est à plat. */
export function angleFaceCamera({ M, centre }: ObjetTournant, vue: PointDeVue): number {
  const avant = avantDe(M);
  if (!avant) return 0;
  const vers = vue.position ? { x: vue.position.x - centre.x, y: vue.position.y - centre.y, z: vue.position.z - centre.z } : { x: -vue.direction.x, y: -vue.direction.y, z: -vue.direction.z };
  // Vue à l'aplomb : le bas de l'écran tient lieu de caméra, comme juste avant d'y arriver.
  const plat = Math.hypot(vers.x, vers.y) > 1e-4 * Math.hypot(vers.x, vers.y, vers.z) ? vers : { x: -vue.haut.x, y: -vue.haut.y };
  if (Math.hypot(plat.x, plat.y) === 0) return 0;
  const a = Math.atan2(plat.y, plat.x) - Math.atan2(avant.y, avant.x);
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/** Rotation de `angle` autour de la verticale de `centre`. */
export function rotationSurPlace({ x, y }: Vec3, angle: number): Matrice4 {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return [c, -s, 0, x - c * x + s * y, s, c, 0, y - s * x - c * y, 0, 0, 1, 0, 0, 0, 0, 1];
}

/** Place affichée d'un objet, tourné vers la caméra. */
export function placeAffichee(o: ObjetTournant, vue: PointDeVue): Matrice4 {
  return composer(rotationSurPlace(o.centre, angleFaceCamera(o, vue)), o.M);
}
