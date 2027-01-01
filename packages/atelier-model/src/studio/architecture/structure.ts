import { studioRingSimple, studioSegmentsTouch, studioSignedArea, studioTriangulate } from "../courbes.js";
import { prism, prismeAvecVides, type Geometrie3d } from "../exporteurs/maillage.js";
import type { StudioPoint } from "../noyau/types.js";
import { array, fail, finite, identifier, layerRef, point, record, same } from "../noyau/validation.js";
import type { StudioTransformation } from "../transformations.js";
import { aireSection, contourSectionStructure, sectionRef, transformerSection } from "./section.js";
import type { StudioBeam, StudioColumn, StudioSection, StudioSlab, StudioStructuralElement } from "./types.js";

/**
 * Éléments structurels typés (lot W3-B, X.1-04 ; REF-02 §18.2 S4 « structure ») : **poteau**, **poutre** et **dalle**.
 * Ils sont créés comme tels par l'utilisateur (`studio.structure.element`) et rangés dans `StudioDocument.architecture`
 * (extension additive) ; aucune signification n'est jamais acquise par une boîte ou un prisme libre (A.3-09).
 *
 * **Géométrie seulement** : ni vérification structurelle, ni matériau, ni masse, ni constante normative (aucune section,
 * hauteur, portée ou épaisseur par défaut, aucun catalogue de profils) ; toutes les dimensions sont **saisies**.
 * Géométrie dérivée, jamais stockée : emprise en plan (`local-2d`), prisme droit en volume (`local-3d`, z = cote), métré
 * des seules valeurs saisies. Pur : ni React, ni DOM.
 */

/** Borne technique (pas une valeur métier) : dimensions finies, loin de tout débordement flottant. */
const BORNE = 1e6;
/** Contour de dalle : borne technique de contrôle (simplicité du contour). */
export const STUDIO_LIMITES_STRUCTURE = Object.freeze({ contourSommets: 1024, vides: 1024 } as const);

const net = (v: number) => (Object.is(v, -0) ? 0 : Math.abs(v) < 1e-15 ? 0 : v);
const pt = (x: number, y: number): StudioPoint => ({ x: net(x), y: net(y) });

function positif(value: unknown, path: string, nom: string): number {
  const v = finite(value, path);
  if (v <= 0) fail(path, `${nom} strictement positive attendue`);
  if (v > BORNE) fail(path, `${nom} de 1 000 000 m au plus`);
  return v;
}
function cote(value: unknown, path: string): number {
  const v = finite(value, path);
  if (Math.abs(v) > BORNE) fail(path, "cote de 1 000 000 m au plus en valeur absolue");
  return Object.is(v, -0) ? 0 : v;
}
/** Rattachement facultatif à un niveau : identifiant seulement (l'existence du niveau est contrôlée sur le document). */
export function niveauRef(o: Record<string, unknown>, path: string): { niveauId?: string } {
  return Object.hasOwn(o, "niveauId") ? { niveauId: identifier(o.niveauId, `${path}.niveauId`) } : {};
}

export function validerPoteau(value: unknown, path: string): StudioColumn {
  const o = record(value, ["id", "type", "position", "rotation", "width", "depth", "height", "base"], path, ["layerId", "niveauId", "section"]);
  if (o.type !== "column") fail(`${path}.type`, "poteau attendu");
  const rotation = finite(o.rotation, `${path}.rotation`);
  if (rotation < 0 || rotation >= 2 * Math.PI) fail(`${path}.rotation`, "orientation dans [0 ; 2π[ attendue (radians)");
  const height = positif(o.height, `${path}.height`, "hauteur");
  const base = cote(o.base, `${path}.base`);
  const width = positif(o.width, `${path}.width`, "largeur de section"), depth = positif(o.depth, `${path}.depth`, "profondeur de section");
  return {
    id: identifier(o.id, `${path}.id`), type: "column", ...layerRef(o, path), ...niveauRef(o, path), position: point(o.position, `${path}.position`),
    rotation: Object.is(rotation, -0) ? 0 : rotation, width, depth,
    height, base, ...sectionRef(o, width, depth, path),
  };
}

export function validerPoutre(value: unknown, path: string): StudioBeam {
  const o = record(value, ["id", "type", "start", "end", "width", "height", "base"], path, ["layerId", "niveauId", "section"]);
  if (o.type !== "beam") fail(`${path}.type`, "poutre attendue");
  const start = point(o.start, `${path}.start`), end = point(o.end, `${path}.end`);
  if (same(start, end)) fail(`${path}.end`, "axe de poutre de longueur nulle (deux points distincts attendus)");
  const width = positif(o.width, `${path}.width`, "largeur de section"), height = positif(o.height, `${path}.height`, "hauteur de section");
  return {
    id: identifier(o.id, `${path}.id`), type: "beam", ...layerRef(o, path), ...niveauRef(o, path), start, end,
    width, height, base: cote(o.base, `${path}.base`), ...sectionRef(o, width, height, path),
  };
}

function anneauDalle(value: unknown, path: string, nom: string): StudioPoint[] {
  const raw = array(value, path);
  if (raw.length < 3) fail(path, "trois sommets au moins attendus");
  if (raw.length > STUDIO_LIMITES_STRUCTURE.contourSommets) fail(path, `${STUDIO_LIMITES_STRUCTURE.contourSommets} sommets au plus (borne technique de contrôle)`);
  const ring = raw.map((p, i) => point(p, `${path}[${i}]`));
  for (const [i, p] of ring.entries()) if (Math.abs(p.x) > BORNE || Math.abs(p.y) > BORNE) fail(`${path}[${i}]`, "coordonnée de 1 000 000 m au plus en valeur absolue");
  for (let i = 0; i < ring.length; i++) if (same(ring[i]!, ring[(i + 1) % ring.length]!)) fail(`${path}[${(i + 1) % ring.length}]`, "sommets consécutifs confondus");
  if (!studioRingSimple(ring)) fail(path, `${nom} fermé simple attendu (sans croisement, aire non nulle)`);
  return ring;
}

export function validerDalle(value: unknown, path: string): StudioSlab {
  const o = record(value, ["id", "type", "contour", "thickness", "base"], path, ["layerId", "niveauId", "holes", "statutEpaisseur"]);
  if (o.type !== "slab") fail(`${path}.type`, "dalle attendue");
  const contour = anneauDalle(o.contour, `${path}.contour`, "contour");
  let holes: StudioPoint[][] | undefined;
  if (Object.hasOwn(o, "holes")) {
    const raw = array(o.holes, `${path}.holes`);
    if (raw.length > STUDIO_LIMITES_STRUCTURE.vides) fail(`${path}.holes`, `${STUDIO_LIMITES_STRUCTURE.vides} vides au plus (borne technique de contrôle)`);
    holes = raw.map((h, i) => anneauDalle(h, `${path}.holes[${i}]`, "vide"));
    const motif = motifVidesDalle(contour, holes);
    if (motif) fail(`${path}.holes[${motif.indice}]`, motif.raison);
  }
  if (Object.hasOwn(o, "statutEpaisseur") && o.statutEpaisseur !== "representation") fail(`${path}.statutEpaisseur`, "statut d'épaisseur « representation » attendu (ou absent)");
  return {
    id: identifier(o.id, `${path}.id`), type: "slab", ...layerRef(o, path), ...niveauRef(o, path), contour,
    ...(holes ? { holes } : {}),
    thickness: positif(o.thickness, `${path}.thickness`, "épaisseur"),
    ...(o.statutEpaisseur === "representation" ? { statutEpaisseur: "representation" as const } : {}),
    base: cote(o.base, `${path}.base`),
  };
}

// ——— Vides d'une dalle (LOD-S2) ———

/** Position d'un point par rapport à un anneau simple : strictement dedans, sur le bord, ou dehors (calcul exact). */
export function positionDansAnneau(q: StudioPoint, ring: readonly StudioPoint[]): "dedans" | "bord" | "dehors" {
  let dedans = false;
  for (let i = 0, k = ring.length - 1; i < ring.length; k = i++) {
    const a = ring[i]!, b = ring[k]!;
    if (studioSegmentsTouch(a, b, q, q)) return "bord";
    if ((a.y > q.y) !== (b.y > q.y) && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x) dedans = !dedans;
  }
  return dedans ? "dedans" : "dehors";
}

/** Croisement propre de deux segments (intérieurs qui se coupent en un point, hors contact et recouvrement). */
function croisementPropre(a: StudioPoint, b: StudioPoint, c: StudioPoint, d: StudioPoint): boolean {
  const x = (o: StudioPoint, p: StudioPoint, q: StudioPoint) => (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
  const d1 = x(c, d, a), d2 = x(c, d, b), d3 = x(a, b, c), d4 = x(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** Un point strictement intérieur d'un anneau simple : centre du premier triangle de sa triangulation. */
function pointInterieur(ring: readonly StudioPoint[]): StudioPoint {
  const r = studioSignedArea(ring) < 0 ? [...ring].reverse() : ring;
  const t = studioTriangulate(r)[0]!;
  return { x: (r[t[0]]!.x + r[t[1]]!.x + r[t[2]]!.x) / 3, y: (r[t[0]]!.y + r[t[1]]!.y + r[t[2]]!.y) / 3 };
}

/**
 * Le bord de `a` entre-t-il dans l'intérieur de `b` ? Chaque côté de `a` est coupé aux sommets de `b` qu'il porte ; le
 * milieu de chaque morceau est situé par rapport à `b`. Un intérieur de `a` contenu dans `b` est aussi détecté.
 */
function entreDans(a: readonly StudioPoint[], b: readonly StudioPoint[]): boolean {
  for (let i = 0; i < a.length; i++) {
    const p = a[i]!, q = a[(i + 1) % a.length]!;
    if (positionDansAnneau(p, b) === "dedans") return true;
    const dx = q.x - p.x, dy = q.y - p.y, l2 = dx * dx + dy * dy;
    const ts = [0, 1, ...b.filter((v) => studioSegmentsTouch(p, q, v, v)).map((v) => ((v.x - p.x) * dx + (v.y - p.y) * dy) / l2)].sort((u, v) => u - v);
    for (let k = 0; k + 1 < ts.length; k++) {
      if (ts[k + 1]! - ts[k]! <= 0) continue;
      const t = (ts[k]! + ts[k + 1]!) / 2;
      if (positionDansAnneau({ x: p.x + t * dx, y: p.y + t * dy }, b) === "dedans") return true;
    }
  }
  return positionDansAnneau(pointInterieur(a), b) !== "dehors";
}

/**
 * Motif de refus des vides d'une dalle, ou null s'ils sont admis : chaque vide est strictement intérieur au contour
 * (aucun contact avec lui) ; deux vides ont des intérieurs disjoints (ils peuvent se toucher, jamais se recouvrir), ce
 * qui garantit que l'aire nette ne compte aucune surface deux fois.
 */
export function motifVidesDalle(contour: readonly StudioPoint[], vides: readonly (readonly StudioPoint[])[]): { indice: number; raison: string } | null {
  for (const [i, v] of vides.entries()) {
    if (v.some((p) => positionDansAnneau(p, contour) !== "dedans")) return { indice: i, raison: "vide hors du contour de la dalle ou au contact de son bord" };
    for (let k = 0; k < v.length; k++) for (let j = 0; j < contour.length; j++) {
      if (studioSegmentsTouch(v[k]!, v[(k + 1) % v.length]!, contour[j]!, contour[(j + 1) % contour.length]!)) return { indice: i, raison: "vide hors du contour de la dalle ou au contact de son bord" };
    }
  }
  for (let i = 0; i < vides.length; i++) for (let j = 0; j < i; j++) {
    const a = vides[i]!, b = vides[j]!;
    let croise = false;
    for (let k = 0; k < a.length && !croise; k++) for (let m = 0; m < b.length && !croise; m++) croise = croisementPropre(a[k]!, a[(k + 1) % a.length]!, b[m]!, b[(m + 1) % b.length]!);
    if (croise || entreDans(a, b) || entreDans(b, a)) return { indice: i, raison: `vide qui recouvre le vide ${j}` };
  }
  return null;
}

/** Aire nette en plan d'une dalle : aire du contour moins celle des vides (d'intérieurs disjoints par validation). */
export function aireNetteDalle(e: Pick<StudioSlab, "contour" | "holes">): number {
  return Math.abs(studioSignedArea(e.contour)) - (e.holes ?? []).reduce((s, h) => s + Math.abs(studioSignedArea(h)), 0);
}

// ——— Géométrie dérivée ———

/** Rectangle centré en `c`, demi-côtés `a` selon `u` et `b` selon la normale à gauche de `u`, sens trigonométrique. */
function rectangle(c: StudioPoint, u: StudioPoint, a: number, b: number): StudioPoint[] {
  const n = { x: -u.y, y: u.x };
  return [
    pt(c.x - a * u.x - b * n.x, c.y - a * u.y - b * n.y), pt(c.x + a * u.x - b * n.x, c.y + a * u.y - b * n.y),
    pt(c.x + a * u.x + b * n.x, c.y + a * u.y + b * n.y), pt(c.x - a * u.x + b * n.x, c.y - a * u.y + b * n.y),
  ];
}

/** Direction unitaire et longueur de l'axe d'une poutre. */
export function axePoutre(b: StudioBeam): { u: StudioPoint; longueur: number } {
  const dx = b.end.x - b.start.x, dy = b.end.y - b.start.y, longueur = Math.hypot(dx, dy);
  return { u: { x: dx / longueur, y: dy / longueur }, longueur };
}

/** Emprise en plan (contour fermé, sens trigonométrique pour un poteau et une poutre). */
export function empriseStructurelle(e: StudioStructuralElement): StudioPoint[] {
  if (e.type === "column" && e.section) {
    const c = Math.cos(e.rotation), s = Math.sin(e.rotation);
    return contourSectionStructure(e.section, e.width, e.depth).map((p) => pt(e.position.x + p.x * c - p.y * s, e.position.y + p.x * s + p.y * c));
  }
  if (e.type === "column") return rectangle(e.position, { x: Math.cos(e.rotation), y: Math.sin(e.rotation) }, e.width / 2, e.depth / 2);
  if (e.type === "beam") {
    const { u, longueur } = axePoutre(e);
    return rectangle({ x: (e.start.x + e.end.x) / 2, y: (e.start.y + e.end.y) / 2 }, u, longueur / 2, e.width / 2);
  }
  return e.contour.map((p) => ({ ...p }));
}

/** Cotes inférieure et supérieure (m, `local-3d`). */
export function cotesStructurelles(e: StudioStructuralElement): { zMin: number; zMax: number } {
  const h = e.type === "slab" ? e.thickness : e.height;
  return { zMin: e.base, zMax: e.base + h };
}

/** Point de la section d'une poutre (x à droite, y vers le haut, vus depuis le début) porté à la distance `z` de ce début. */
export function pointPoutre(b: StudioBeam, p: StudioPoint, z: number): { x: number; y: number; z: number } {
  const { u } = axePoutre(b);
  return { ...pt(b.start.x + z * u.x + p.x * u.y, b.start.y + z * u.y - p.x * u.x), z: net(b.base + b.height / 2 + p.y) };
}

/** Section balayée le long de l'axe d'une poutre. Le repère (droite, haut, axe) est indirect : faces retournées. */
function volumePoutre(b: StudioBeam, s: StudioSection): Geometrie3d {
  const g = prism(contourSectionStructure(s, b.width, b.height), 0, axePoutre(b).longueur, s.type === "round");
  return { ...g, vertices: g.vertices.map((v) => pointPoutre(b, v, v.z)), triangles: g.triangles.map(([i, j, k]) => [i, k, j]) };
}
/** Un cylindre n'a pas d'arête le long de son axe : seuls ses deux cercles se dessinent. */
const sansGeneratrices = (g: Geometrie3d): Geometrie3d => ({ ...g, edges: g.edges.filter(([a, b]) => b - a !== g.vertices.length / 2) });

/** Volume dérivé : prisme droit sur l'emprise, repère `local-3d` ; section d'une poutre balayée le long de son axe. */
export function volumeStructurel(e: StudioStructuralElement): Geometrie3d {
  const { zMin, zMax } = cotesStructurelles(e);
  if (e.type === "slab" && e.holes?.length) return prismeAvecVides(e.contour, e.holes, zMin, zMax);
  if (e.type !== "slab" && e.section) {
    const g = e.type === "beam" ? volumePoutre(e, e.section) : prism(empriseStructurelle(e), zMin, zMax, e.section.type === "round");
    return e.section.type === "round" ? sansGeneratrices(g) : g;
  }
  return prism(empriseStructurelle(e), zMin, zMax, e.type !== "slab");
}

/** Métré d'un élément structurel, des seules valeurs saisies, sans arrondi (aucune masse, aucun matériau). */
export interface MetreStructurel {
  /**
   * Poteau : hauteur ; poutre : hauteur de section ; dalle : épaisseur (m). Null pour une dalle dont l'épaisseur n'est
   * qu'une représentation (`statutEpaisseur`) : non évaluée.
   */
  hauteur: number | null;
  /** Poutre : longueur de l'axe (m) ; absente sinon. */
  longueur?: number;
  /** Dalle : aire nette en plan, contour moins vides (m²), et périmètre du contour (m). */
  surface?: number;
  perimetre?: number;
  /** Section (m²) d'un poteau ou d'une poutre. */
  section?: number;
  /** Null quand l'épaisseur d'une dalle n'est qu'une représentation : aucun volume n'en est dérivé. */
  volume: number | null;
}

export function metreStructurel(e: StudioStructuralElement): MetreStructurel {
  if (e.type === "column") { const section = aireSection(e.section, e.width, e.depth); return { hauteur: e.height, section, volume: section * e.height }; }
  if (e.type === "beam") { const { longueur } = axePoutre(e), section = aireSection(e.section, e.width, e.height); return { hauteur: e.height, longueur, section, volume: section * longueur }; }
  const surface = aireNetteDalle(e);
  let perimetre = 0;
  for (let i = 0; i < e.contour.length; i++) { const a = e.contour[i]!, b = e.contour[(i + 1) % e.contour.length]!; perimetre += Math.hypot(b.x - a.x, b.y - a.y); }
  if (e.statutEpaisseur === "representation") return { hauteur: null, surface, perimetre, volume: null };
  return { hauteur: e.thickness, surface, perimetre, volume: surface * e.thickness };
}

// ——— Transformations (Copier, Rotation, Symétrie, Échelle) ———

const pur = (v: number) => (Object.is(v, -0) ? 0 : v);
function angleNormalise(a: number): number {
  const deuxPi = 2 * Math.PI;
  let r = a % deuxPi;
  if (r < 0) r += deuxPi;
  if (r >= deuxPi || Math.abs(r) < 1e-15) r = 0;
  return pur(r);
}

/**
 * Image d'un élément structurel par une similitude : les points suivent la transformation ; les longueurs en plan
 * (section d'un poteau, largeur d'une poutre) sont multipliées par le facteur ; les grandeurs verticales (hauteur, base,
 * épaisseur) ne changent qu'avec l'échelle « volumes aussi », comme une extrusion. Une symétrie renverse l'ordre du
 * contour d'une dalle (orientation gardée). Une section saisie suit les mêmes facteurs ; une poutre ronde garde son
 * diamètre à l'échelle en plan seule. Non revalidé ici.
 */
export function transformerStructurel<T extends StudioStructuralElement>(e: T, t: StudioTransformation, id: string = e.id): T {
  const k = t.volumes ? t.facteur : 1;
  if (e.type === "column" && e.section) {
    const s = transformerSection(e.section, e.width, e.depth, t.facteur, t.facteur, t.miroir ? "y" : null);
    return { ...e, id, position: t.point(e.position), rotation: angleNormalise(t.angle(e.rotation)), width: s.largeur, depth: s.hauteur, height: e.height * k, base: pur(e.base * k), section: s.section } as T;
  }
  if (e.type === "beam" && e.section) {
    const s = transformerSection(e.section, e.width, e.height, t.facteur, k, t.miroir ? "x" : null);
    return { ...e, id, start: t.point(e.start), end: t.point(e.end), width: s.largeur, height: s.hauteur, base: pur(e.base * k), section: s.section } as T;
  }
  if (e.type === "column") return { ...e, id, position: t.point(e.position), rotation: angleNormalise(t.angle(e.rotation)), width: e.width * t.facteur, depth: e.depth * t.facteur, height: e.height * k, base: pur(e.base * k) } as T;
  if (e.type === "beam") return { ...e, id, start: t.point(e.start), end: t.point(e.end), width: e.width * t.facteur, height: e.height * k, base: pur(e.base * k) } as T;
  const contour = e.contour.map(t.point);
  const holes = e.holes?.map((h) => { const r = h.map(t.point); return t.miroir ? r.reverse() : r; });
  return { ...e, id, contour: t.miroir ? contour.reverse() : contour, ...(holes ? { holes } : {}), thickness: e.thickness * k, base: pur(e.base * k) } as T;
}
