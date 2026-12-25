/**
 * Caler la texture (famille F12, lot 5b, validation 111 ; maquettes
 * `analyses/familles/F12-Matieres/maquettes/f12-lot5c-caler.png` et `f12-lot5d-fil-pipette-projection.png`). Pur : ni
 * React, ni DOM, ni base.
 *
 * Le calage d'une face dit comment l'image de sa matière s'y plaque. Il est gardé sur la face, en coordonnées de son
 * contexte (origine et axes absolus) : une face coupée en deux garde le calage, deux faces calées pareil ont des joints
 * continus, la pipette copie un calage tel quel. Sans calage, le plaquage par défaut s'applique (`repereTexture` : départ
 * au premier sommet, motif le long de la première arête, taille réelle de la texture).
 *
 * Projections : plane (un repère dans le plan de la face) ; boîte (un repère commun à un groupe : chaque face prend le
 * plan du repère le plus proche de sa normale, les joints se suivent d'une face à l'autre) ; cylindrique (autour d'un
 * axe : le motif s'enroule, une unité = la taille du motif le long de l'arc). La projection triplanaire est reportée.
 *
 * Réglages montrés (barre « Caler la texture », champ Mesures « décalage u;décalage v;angle ») : décalage et angle
 * relatifs au plaquage par défaut de la face, taille du motif. Aucune valeur n'est fournie : la taille par défaut est la
 * taille réelle lue dans le fichier de la bibliothèque.
 */
import { contexte, poserCalagesFaces, positionsFace, type Face, type Id, type Modele, type OptionsContexte } from "./geometrie-libre.js";
import { coordonneesTexture, repereTexture } from "./textures.js";
import { cross, dot, len, normalize, sub, type Vec3 } from "./vecteur.js";

export type ProjectionTexture = "plane" | "boite" | "cylindrique";

/**
 * (X-398) Placement lu dans un fichier importé : (u, v) y est donné sommet par sommet. Sur une face plane il s'écrit
 * exactement u = u0·x + u1·y + u2·z + u3 (de même v, vers le haut), en coordonnées du contexte de la face.
 */
export type CalageFichier = {
  readonly projection: "fichier";
  readonly u: readonly [number, number, number, number];
  readonly v: readonly [number, number, number, number];
} & { readonly [C in Exclude<keyof CalageMotif, "projection">]?: undefined };
export type CalageTexture = CalageMotif | CalageFichier;

export interface CalageMotif {
  readonly projection: ProjectionTexture;
  /** Origine du motif (plane, boîte) ou point de l'axe (cylindrique), en coordonnées du contexte de la face. */
  readonly origine: Vec3;
  /** Plane et boîte : direction u du motif ; cylindrique : direction radiale de départ (unitaire). */
  readonly axeU: Vec3;
  /** Boîte : seconde direction du repère (unitaire, perpendiculaire à `axeU`). */
  readonly axeV?: Vec3;
  /** Cylindrique : axe du cylindre (unitaire) et rayon (m). */
  readonly axe?: Vec3;
  readonly rayon?: number;
  /** Taille du motif (m) ; absente = taille réelle de la texture. */
  readonly largeur?: number;
  readonly hauteur?: number;
}

const fini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const estVec = (v: unknown): v is Vec3 => typeof v === "object" && v !== null && fini((v as Vec3).x) && fini((v as Vec3).y) && fini((v as Vec3).z);
const unitaire = (v: unknown): v is Vec3 => estVec(v) && Math.abs(len(v) - 1) < 1e-6;
const positif = (v: unknown) => v === undefined || (fini(v) && v > 0 && v < 1e6);

/** Calage bien formé (document, delta). */
export function estCalageTexture(v: unknown): v is CalageTexture {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const c = v as Record<string, unknown>;
  const forme = (x: unknown) => Array.isArray(x) && x.length === 4 && x.every(fini);
  if (c["projection"] === "fichier") return Object.keys(c).length === 3 && forme(c["u"]) && forme(c["v"]);
  if (Object.keys(c).some((k) => !["projection", "origine", "axeU", "axeV", "axe", "rayon", "largeur", "hauteur"].includes(k))) return false;
  if (!estVec(c["origine"]) || !unitaire(c["axeU"]) || !positif(c["largeur"]) || !positif(c["hauteur"])) return false;
  if (c["projection"] === "plane") return c["axeV"] === undefined && c["axe"] === undefined && c["rayon"] === undefined;
  if (c["projection"] === "boite") return unitaire(c["axeV"]) && Math.abs(dot(c["axeU"] as Vec3, c["axeV"] as Vec3)) < 1e-6 && c["axe"] === undefined && c["rayon"] === undefined;
  if (c["projection"] === "cylindrique") return unitaire(c["axe"]) && fini(c["rayon"]) && (c["rayon"] as number) > 0 && Math.abs(dot(c["axeU"] as Vec3, c["axe"] as Vec3)) < 1e-6 && c["axeV"] === undefined;
  return false;
}

const projeter = (d: Vec3, n: Vec3): Vec3 => sub(d, { x: n.x * dot(d, n), y: n.y * dot(d, n), z: n.z * dot(d, n) });

/** Taille du motif retenue : celle du calage, sinon la taille réelle de la texture. */
export const tailleMotif = (t: { readonly largeur: number; readonly hauteur: number }, c?: CalageTexture): { largeur: number; hauteur: number } => (c && c.projection !== "fichier" ? { largeur: c.largeur ?? t.largeur, hauteur: c.hauteur ?? t.hauteur } : { largeur: t.largeur, hauteur: t.hauteur });

type Forme = CalageFichier["u"];
const valeur = (f: Forme, p: Vec3): number => f[0] * p.x + f[1] * p.y + f[2] * p.z + f[3];

/**
 * Placement d'un triangle d'après les (u, v) de ses trois sommets, v vers le haut ; `null` s'il est dégénéré. Sept chiffres
 * suffisent aux pentes ; le reste est repris au centre du triangle, pour que l'arrondi ne dépende pas de sa position.
 */
export function calageDesSommets(points: readonly [Vec3, Vec3, Vec3], uv: readonly (readonly [number, number])[]): CalageFichier | null {
  const [a, b, c] = points, e = sub(b, a), f = sub(c, a);
  const ee = dot(e, e), ff = dot(f, f), ef = dot(e, f), det = ee * ff - ef * ef;
  if (!(det > 0)) return null;
  const g = { x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3, z: (a.z + b.z + c.z) / 3 };
  const forme = (k: 0 | 1): Forme => {
    const d1 = uv[1]![k] - uv[0]![k], d2 = uv[2]![k] - uv[0]![k];
    const p = (d1 * ff - d2 * ef) / det, q = (d2 * ee - d1 * ef) / det;
    const pente = (x: number, y: number) => Number((p * x + q * y).toPrecision(7));
    const r: [number, number, number, number] = [pente(e.x, f.x), pente(e.y, f.y), pente(e.z, f.z), 0];
    r[3] = Number(((uv[0]![k] + uv[1]![k] + uv[2]![k]) / 3 - valeur(r, g)).toFixed(6));
    return r;
  };
  const r: CalageFichier = { projection: "fichier", u: forme(0), v: forme(1) };
  return estCalageTexture(r) ? r : null;
}

/** Vrai si deux placements donnent le même (u, v) à chacun de ces points. */
export const memePlacement = (a: CalageFichier, b: CalageFichier, points: readonly Vec3[], ecart = 1e-4): boolean =>
  points.every((p) => Math.abs(valeur(a.u, p) - valeur(b.u, p)) < ecart && Math.abs(valeur(a.v, p) - valeur(b.v, p)) < ecart);

/** (u, v) d'un placement au point `p`, v vers le haut. */
export const uvDuPlacement = (k: CalageFichier, p: Vec3): [number, number] => [valeur(k.u, p), valeur(k.v, p)];

/** Le même calage dans un repère dont l'origine est en `d`. */
export function decalerCalage(k: CalageTexture, d: Vec3): CalageTexture {
  if (k.projection !== "fichier") return { ...k, origine: sub(k.origine, d) };
  const f = (x: Forme): Forme => [x[0], x[1], x[2], valeur(x, d)];
  return { ...k, u: f(k.u), v: f(k.v) };
}

/** Taille réelle moyenne d'une répétition de l'image (m), pondérée par l'aire des faces ; `null` si l'image n'y varie pas. */
export function tailleDuPlacement(faces: readonly { readonly calage: CalageFichier; readonly aire: number }[]): { largeur: number; hauteur: number } | null {
  const cote = (k: "u" | "v"): number => {
    let s = 0, aire = 0;
    for (const f of faces) {
      const pente = Math.hypot(f.calage[k][0], f.calage[k][1], f.calage[k][2]);
      if (pente > 1e-6) (s += f.aire * pente), (aire += f.aire);
    }
    return s > 0 ? Math.round((aire / s) * 1e4) / 1e4 : 0;
  };
  const largeur = cote("u"), hauteur = cote("v");
  return largeur > 0 && hauteur > 0 ? { largeur, hauteur } : null;
}

/** Repère (u, v) d'un plan de projection, u le long de `axe` projeté sur le plan de normale n ; `null` si dégénéré. */
function repereDansPlan(n: Vec3, axe: Vec3): { u: Vec3; v: Vec3 } | null {
  const p = projeter(axe, n);
  if (len(p) < 1e-9) return null;
  const u = normalize(p);
  return { u, v: normalize(cross(n, u)) };
}

/**
 * Coordonnées de texture (u, v à la suite) de points d'une face selon son calage ; sans calage, plaquage par défaut.
 * `null` si la face est dégénérée.
 */
export function coordonneesCalees(exterieur: readonly Vec3[], normale: Vec3, t: { readonly largeur: number; readonly hauteur: number }, calage: CalageTexture | undefined, points: readonly Vec3[]): number[] | null {
  if (!calage) return coordonneesTexture(exterieur, normale, t, points);
  if (calage.projection === "fichier") return points.flatMap((p) => [valeur(calage.u, p), valeur(calage.v, p)]);
  const { largeur: L, hauteur: H } = tailleMotif(t, calage);
  const n = normalize(normale);
  const o = calage.origine;
  const uv: number[] = [];
  if (calage.projection === "cylindrique") {
    const a = calage.axe!;
    const w = normalize(cross(a, calage.axeU));
    const R = calage.rayon!;
    let ref: number | null = null;
    for (const p of points) {
      const d = sub(p, o);
      let th = Math.atan2(dot(d, w), dot(d, calage.axeU));
      // Une face qui chevauche la couture garde des coordonnées continues.
      if (ref === null) ref = th;
      else {
        while (th - ref > Math.PI) th -= 2 * Math.PI;
        while (ref - th > Math.PI) th += 2 * Math.PI;
      }
      uv.push((th * R) / L, dot(d, a) / H);
    }
    return uv;
  }
  let R: { u: Vec3; v: Vec3 } | null;
  if (calage.projection === "boite") {
    const U = calage.axeU, V = calage.axeV!, W = cross(U, V);
    const [du, dv, dw] = [Math.abs(dot(n, U)), Math.abs(dot(n, V)), Math.abs(dot(n, W))];
    // Plan du repère le plus proche de la normale : (u, v) dessus, (v, w) ou (u, w) sur les côtés.
    R = dw >= du && dw >= dv ? { u: U, v: V } : du >= dv ? { u: V, v: W } : { u: U, v: W };
  } else R = repereDansPlan(n, calage.axeU);
  if (!R) return coordonneesTexture(exterieur, normale, t, points);
  for (const p of points) {
    const d = sub(p, o);
    uv.push(dot(d, R.u) / L, dot(d, R.v) / H);
  }
  return uv;
}

// --- Réglages relatifs (barre et Mesures) ----------------------------------------------------------------------------

/** Réglages montrés : décalage (m) et angle (degrés) relatifs au plaquage par défaut, taille du motif (m). */
export interface ReglagesCalage {
  readonly decalageU: number;
  readonly decalageV: number;
  readonly angle: number;
  readonly largeur: number;
  readonly hauteur: number;
}

const arrondi = (x: number, p = 1e-9) => (Math.abs(x) < p ? 0 : x);

/** Réglages d'une face (projection plane) : ceux de son calage, sinon ceux du plaquage par défaut (zéros). */
export function reglagesCalage(exterieur: readonly Vec3[], normale: Vec3, t: { readonly largeur: number; readonly hauteur: number }, calage?: CalageTexture): ReglagesCalage | null {
  const D = repereTexture(exterieur, normale);
  if (!D) return null;
  const { largeur, hauteur } = tailleMotif(t, calage);
  if (!calage || calage.projection !== "plane") return { decalageU: 0, decalageV: 0, angle: 0, largeur, hauteur };
  const R = repereDansPlan(normalize(normale), calage.axeU) ?? { u: D.u, v: D.v };
  const angle = (Math.atan2(dot(R.u, D.v), dot(R.u, D.u)) * 180) / Math.PI;
  const d = sub(calage.origine, D.origine);
  return { decalageU: arrondi(dot(d, D.u)), decalageV: arrondi(dot(d, D.v)), angle: arrondi(Math.round(angle * 1e6) / 1e6), largeur, hauteur };
}

/**
 * Calage plan d'une face depuis des réglages relatifs. La taille n'est gardée que si elle diffère de la taille réelle
 * de la texture (sinon la texture la donne). `null` si la face est dégénérée ou les réglages invalides.
 */
export function calageDepuisReglages(exterieur: readonly Vec3[], normale: Vec3, t: { readonly largeur: number; readonly hauteur: number }, r: ReglagesCalage): CalageMotif | null {
  const D = repereTexture(exterieur, normale);
  if (!D || ![r.decalageU, r.decalageV, r.angle, r.largeur, r.hauteur].every(fini) || r.largeur <= 0 || r.hauteur <= 0) return null;
  const a = (r.angle * Math.PI) / 180;
  const u = normalize({ x: D.u.x * Math.cos(a) + D.v.x * Math.sin(a), y: D.u.y * Math.cos(a) + D.v.y * Math.sin(a), z: D.u.z * Math.cos(a) + D.v.z * Math.sin(a) });
  const origine = { x: D.origine.x + D.u.x * r.decalageU + D.v.x * r.decalageV, y: D.origine.y + D.u.y * r.decalageU + D.v.y * r.decalageV, z: D.origine.z + D.u.z * r.decalageU + D.v.z * r.decalageV };
  return {
    projection: "plane",
    origine,
    axeU: u,
    ...(Math.abs(r.largeur - t.largeur) > 1e-9 ? { largeur: r.largeur } : {}),
    ...(Math.abs(r.hauteur - t.hauteur) > 1e-9 ? { hauteur: r.hauteur } : {}),
  };
}

/** Lecture du champ Mesures « décalage u;décalage v;angle » (mm, mm, degrés ; virgule décimale admise). */
export function lireMesuresCalage(texte: string): { readonly decalageU: number; readonly decalageV: number; readonly angle: number } | null {
  const parts = texte.split(";").map((x) => x.trim().replace(",", ".").replace(/\s|°|mm/g, ""));
  if (parts.length !== 3 || parts.some((x) => x === "" || !/^[-+]?\d*\.?\d+$/.test(x))) return null;
  const [u, v, a] = parts.map(Number) as [number, number, number];
  return { decalageU: u / 1000, decalageV: v / 1000, angle: a };
}

// --- Fil du bois, boîte, cylindre ------------------------------------------------------------------------------------

/** Plus longue arête du contour extérieur : départ et direction (unitaire). `null` si dégénérée. */
function arretePlusLongue(exterieur: readonly Vec3[]): { depart: Vec3; direction: Vec3 } | null {
  let meilleure: { depart: Vec3; direction: Vec3; l: number } | null = null;
  for (let i = 0; i < exterieur.length; i++) {
    const a = exterieur[i]!, b = exterieur[(i + 1) % exterieur.length]!;
    const l = len(sub(b, a));
    if (l > 1e-9 && (!meilleure || l > meilleure.l + 1e-9)) meilleure = { depart: a, direction: normalize(sub(b, a)), l };
  }
  return meilleure;
}

/** « Fil du bois » : motif le long de l'arête la plus longue, départ à son premier sommet ; la taille est gardée. */
export function calageFilDuBois(exterieur: readonly Vec3[], normale: Vec3, avant?: CalageTexture): CalageMotif | null {
  const a = arretePlusLongue(exterieur);
  if (!a || exterieur.length < 3) return null;
  const R = repereDansPlan(normalize(normale), a.direction);
  if (!R) return null;
  return { projection: "plane", origine: a.depart, axeU: R.u, ...(avant?.largeur !== undefined ? { largeur: avant.largeur } : {}), ...(avant?.hauteur !== undefined ? { hauteur: avant.hauteur } : {}) };
}

/** Projection boîte d'un ensemble de points : repère du contexte (x, y), origine au coin bas de la boîte englobante. */
export function calageBoite(points: readonly Vec3[]): CalageMotif | null {
  if (!points.length) return null;
  const min = { x: Math.min(...points.map((p) => p.x)), y: Math.min(...points.map((p) => p.y)), z: Math.min(...points.map((p) => p.z)) };
  return { projection: "boite", origine: min, axeU: { x: 1, y: 0, z: 0 }, axeV: { x: 0, y: 1, z: 0 } };
}

/**
 * Projection cylindrique d'un ensemble de points : axe le long de la plus grande dimension de la boîte englobante
 * (z pour un poteau debout), passant par son centre ; rayon = distance moyenne des points à l'axe.
 */
export function calageCylindre(points: readonly Vec3[]): CalageMotif | null {
  if (points.length < 3) return null;
  const min = { x: Math.min(...points.map((p) => p.x)), y: Math.min(...points.map((p) => p.y)), z: Math.min(...points.map((p) => p.z)) };
  const max = { x: Math.max(...points.map((p) => p.x)), y: Math.max(...points.map((p) => p.y)), z: Math.max(...points.map((p) => p.z)) };
  const e = { x: max.x - min.x, y: max.y - min.y, z: max.z - min.z };
  const axe: Vec3 = e.z >= e.x && e.z >= e.y ? { x: 0, y: 0, z: 1 } : e.x >= e.y ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
  const axeU: Vec3 = axe.z === 1 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 0, z: 1 };
  const c = { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, z: (min.z + max.z) / 2 };
  const origine = { x: axe.x ? min.x : c.x, y: axe.y ? min.y : c.y, z: axe.z ? min.z : c.z };
  const rayons = points.map((p) => len(projeter(sub(p, origine), axe)));
  const rayon = rayons.reduce((s, x) => s + x, 0) / rayons.length;
  return rayon > 1e-9 ? { projection: "cylindrique", origine, axeU, axe, rayon } : null;
}

// --- Opérations sur le modèle (un pas chacune) -----------------------------------------------------------------------

function faceDe(m: Modele, id: Id, o: OptionsContexte): { f: Face; ext: Vec3[] } | null {
  const c = contexte(m, o.dans);
  const f = c.faces[id];
  if (!f) return null;
  return { f, ext: positionsFace(c, f).exterieur };
}

/** Pose un calage (ou le retire avec `null`) sur des faces du contexte, en un pas. `null` si aucune face ne change. */
export function calerFaces(m: Modele, faces: readonly Id[], calage: CalageTexture | null, o: OptionsContexte = {}): Modele | null {
  if (calage && !estCalageTexture(calage)) return null;
  const c = contexte(m, o.dans);
  const ids = faces.filter((id) => c.faces[id] && JSON.stringify(c.faces[id]!.calage ?? null) !== JSON.stringify(calage));
  if (!ids.length) return null;
  return poserCalagesFaces(m, new Map(ids.map((id) => [id, calage])), o).modele;
}

/** « Fil du bois » sur des faces : chacune le long de sa propre arête la plus longue, en un pas. */
export function filDuBois(m: Modele, faces: readonly Id[], o: OptionsContexte = {}): Modele | null {
  const calages = new Map<Id, CalageTexture | null>();
  for (const id of faces) {
    const x = faceDe(m, id, o);
    const k = x ? calageFilDuBois(x.ext, x.f.normale, x.f.calage) : null;
    if (k) calages.set(id, k);
  }
  return calages.size ? poserCalagesFaces(m, calages, o).modele : null;
}

/** Pipette : copie le calage de la face source sur les faces cibles (un calage absent se copie aussi), en un pas. */
export function copierCalage(m: Modele, source: Id, cibles: readonly Id[], o: OptionsContexte = {}): Modele | null {
  const s = contexte(m, o.dans).faces[source];
  if (!s) return null;
  return calerFaces(m, cibles.filter((x) => x !== source), s.calage ?? null, o);
}

/** Projection boîte ou cylindrique sur un groupe de faces (un repère commun calculé sur leurs sommets), en un pas. */
export function projeterGroupe(m: Modele, faces: readonly Id[], projection: "boite" | "cylindrique", o: OptionsContexte = {}): Modele | null {
  const c = contexte(m, o.dans);
  const pts = faces.flatMap((id) => (c.faces[id] ? positionsFace(c, c.faces[id]!).exterieur : []));
  const k = projection === "boite" ? calageBoite(pts) : calageCylindre(pts);
  return k ? calerFaces(m, faces, k, o) : null;
}

// --- Poignées (barre « Caler la texture ») ---------------------------------------------------------------------------

export type PoigneeCalage = "deplacer" | "tourner" | "etirer";

/** Repère tourné du motif d'une face selon des réglages : origine, u et v (unitaires), dans le plan de la face. */
function repereReglages(exterieur: readonly Vec3[], normale: Vec3, r: ReglagesCalage): { o: Vec3; u: Vec3; v: Vec3; D: { u: Vec3; v: Vec3; origine: Vec3 } } | null {
  const D = repereTexture(exterieur, normale);
  if (!D) return null;
  const a = (r.angle * Math.PI) / 180;
  const c = Math.cos(a), s = Math.sin(a);
  const u = { x: D.u.x * c + D.v.x * s, y: D.u.y * c + D.v.y * s, z: D.u.z * c + D.v.z * s };
  const v = { x: -D.u.x * s + D.v.x * c, y: -D.u.y * s + D.v.y * c, z: -D.u.z * s + D.v.z * c };
  const o = { x: D.origine.x + D.u.x * r.decalageU + D.v.x * r.decalageV, y: D.origine.y + D.u.y * r.decalageU + D.v.y * r.decalageV, z: D.origine.z + D.u.z * r.decalageU + D.v.z * r.decalageV };
  return { o, u, v, D };
}

const plus = (a: Vec3, b: Vec3, k = 1): Vec3 => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });

/** Poignées d'une face (repère de son contexte) : déplacer à l'origine, tourner au bout du motif, étirer en son coin. */
export function poigneesCalage(exterieur: readonly Vec3[], normale: Vec3, r: ReglagesCalage): { readonly deplacer: Vec3; readonly tourner: Vec3; readonly etirer: Vec3; readonly cadre: readonly Vec3[] } | null {
  const R = repereReglages(exterieur, normale, r);
  if (!R) return null;
  const tourner = plus(R.o, R.u, r.largeur);
  const etirer = plus(tourner, R.v, r.hauteur);
  return { deplacer: R.o, tourner, etirer, cadre: [R.o, tourner, etirer, plus(R.o, R.v, r.hauteur)] };
}

/**
 * Réglages après avoir glissé une poignée jusqu'à `p` (point du plan de la face, repère du contexte) : déplacer pose
 * l'origine en p, tourner oriente le motif vers p, étirer donne au motif la taille jusqu'à p (1 mm au moins). Les
 * décalages sont arrondis au millimètre, l'angle au dixième de degré.
 */
export function glisserPoigneeCalage(exterieur: readonly Vec3[], normale: Vec3, r: ReglagesCalage, poignee: PoigneeCalage, p: Vec3): ReglagesCalage {
  const R = repereReglages(exterieur, normale, r);
  if (!R) return r;
  const mm = (x: number) => Math.round(x * 1000) / 1000;
  if (poignee === "deplacer") {
    const d = sub(p, R.D.origine);
    return { ...r, decalageU: mm(dot(d, R.D.u)), decalageV: mm(dot(d, R.D.v)) };
  }
  const d = sub(p, R.o);
  if (poignee === "tourner") {
    if (len(projeter(d, normalize(normale))) < 1e-6) return r;
    const a = (Math.atan2(dot(d, R.D.v), dot(d, R.D.u)) * 180) / Math.PI;
    return { ...r, angle: Math.round(a * 10) / 10 };
  }
  const l = mm(dot(d, R.u)), h = mm(dot(d, R.v));
  return { ...r, largeur: Math.max(0.001, l), hauteur: Math.max(0.001, h) };
}
