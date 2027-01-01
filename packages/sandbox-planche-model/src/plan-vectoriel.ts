/**
 * Plan vectoriel de la Planche (cas 4 du catalogue des extensions, étape 5 : D7-F11-006, D7-S-001, D7-F11-001). Pur : ni
 * React, ni DOM.
 *
 * - Projection d'une vue en dessin 2D (projection parallèle) : lignes cachées éliminées, traits classés « coupé » (contour
 *   de la matière coupée par le plan de coupe actif), « vu » et « caché ». La visibilité est jugée par échantillonnage le
 *   long de chaque arête contre les faces du modèle (en coordonnées monde), du côté conservé par la coupe.
 * - Poché : contours fermés de la matière coupée (intersection des faces avec le plan de coupe), groupés par matière.
 * - Motifs de hachure (`annotations.motifs`, préfixe « h ») : familles de lignes en mm papier, saisies ou lues d'un
 *   fichier .pat. Aucun motif n'est fourni par Fadi. Une matière sans motif est pochée en aplat gris.
 * - Sortie SVG à l'échelle : viewBox en millimètres papier, un groupe par classe de trait.
 */
import { sansFacesCoupe } from "./reference-faces-coupe.js";
import type { FamilleHachure, Materiau, MotifHachure, PlanDeCoupe } from "./annotations.js";
import { type Id, type Modele, type StatutTravaux, modifierAnnotations } from "./geometrie-libre.js";
import { geometrieVisible } from "./inference.js";
import { mursDuModele } from "./murs.js";
import { mursVisibles, traceBaie } from "./baies.js";
import { tiretsDuTrait } from "./balises-l4.js";
import { ficheDe, lignesFiche, revisionDe, texteRevision } from "./versions-l7.js";
import { type Vec3, add, cross, dot, len, normalize, scale, sub } from "./vecteur.js";
import { mentionsTerrainSite } from "./origine-objets.js";
import { replierMention } from "./terrain-site.js";

export type ClasseTrait = "coupe" | "vu" | "cache";
export const CLASSES_TRAIT: readonly ClasseTrait[] = ["coupe", "vu", "cache"];
export interface P2 {
  readonly x: number;
  readonly y: number;
}
export interface SourceTraitDxf {
  readonly occurrence: Id;
  readonly definition: Id;
  /** Faux pour une vue coupée/transformée : conserver tous ses traits en géométrie simple. */
  readonly compatible: boolean;
}
export interface TraitProjete {
  readonly sourceDxf?: SourceTraitDxf;
  readonly a: P2;
  readonly b: P2;
  readonly classe: ClasseTrait;
  /** (Cas 2, lot 4) Balise de l'arête : son épaisseur et son type de trait, s'ils sont saisis, priment à la sortie. */
  readonly balise?: Id;
  /** (C4 étape 5) Statut des travaux de l'objet tracé ; absent = sans statut. */
  readonly statut?: StatutTravaux;
}
export interface PocheProjetee {
  /** Boucles fermées (remplissage pair-impair : une boucle intérieure est un trou). */
  readonly boucles: readonly (readonly P2[])[];
  readonly materiau: Id | null;
  readonly statut?: StatutTravaux;
  /** (C2, D2) Balise dominante de la matière coupée : ses réglages de sortie (calque, demi-teinte, plume) s'y appliquent. */
  readonly balise?: Id;
}
export interface PlanProjete {
  readonly traits: readonly TraitProjete[];
  readonly poches: readonly PocheProjetee[];
  /** Emprise du dessin (m, repère de la vue) ; `null` = rien à dessiner. */
  readonly cadre: { readonly min: P2; readonly max: P2 } | null;
  /** (C2, D3a, D7-F11-003) Contours coupés non fermés (repère de la vue) : signalés, jamais pochés. */
  readonly ouvertes?: readonly (readonly P2[])[];
}
export interface VueProjection {
  /** Direction de visée (de l'œil vers la scène). */
  readonly direction: Vec3;
  /** Haut souhaité (projeté sur le plan de vue) ; absent = l'axe Z, sinon Y pour une vue de dessus. */
  readonly haut?: Vec3;
}

const EPS = 1e-7;

/**
 * (C2, D3c) Transformation de l'espace avant la projection parallèle (axonométrie oblique, perspective) : `vers` envoie
 * un point du monde dans un espace où la vue est une projection parallèle le long de +y (x à droite, z en haut, y
 * profondeur) ; `depuis` est son inverse. Elle doit conserver droites et plans (affine ou projective). `limites` :
 * demi-espaces du monde (valeur ≥ 0 gardée, linéaires), où les arêtes sont découpées (perspective : devant l'œil, dans
 * le champ).
 */
export interface Transformation {
  readonly vers: (p: Vec3) => Vec3;
  readonly depuis: (p: Vec3) => Vec3;
  readonly limites?: readonly ((p: Vec3) => number)[];
}
/** Vue qui accompagne une transformation : projection le long de +y, z en haut. */
export const VUE_TRANSFORMEE: VueProjection = { direction: { x: 0, y: 1, z: 0 }, haut: { x: 0, y: 0, z: 1 } };

/** Normale d'un contour (Newell), non normée ; nulle pour un contour dégénéré. */
function normaleNewell(b: readonly Vec3[]): Vec3 {
  let x = 0;
  let y = 0;
  let z = 0;
  for (let i = 0; i < b.length; i++) {
    const p = b[i]!;
    const q = b[(i + 1) % b.length]!;
    x += (p.y - q.y) * (p.z + q.z);
    y += (p.z - q.z) * (p.x + q.x);
    z += (p.x - q.x) * (p.y + q.y);
  }
  return { x, y, z };
}

/** Polygone découpé par un demi-espace linéaire (Sutherland-Hodgman, monde). */
export function decouperPolygone(b: readonly Vec3[], f: (p: Vec3) => number): Vec3[] {
  const out: Vec3[] = [];
  for (let i = 0; i < b.length; i++) {
    const p = b[i]!;
    const q = b[(i + 1) % b.length]!;
    const fp = f(p);
    const fq = f(q);
    if (fp >= 0) out.push(p);
    if ((fp >= 0) !== (fq >= 0)) out.push(add(p, scale(sub(q, p), fp / (fp - fq))));
  }
  return out;
}

/** Plan de coupe rendu : le dernier plan actif (comme la vue 3D), ou `null`. */
export function planDeCoupeActif(m: Modele): PlanDeCoupe | null {
  const actifs = Object.values(m.annotations?.plansDeCoupe ?? {}).filter((p) => p.actif);
  return actifs[actifs.length - 1] ?? null;
}

/** Distance signée au plan de coupe : positive du côté caché par la coupe. */
const cote = (p: PlanDeCoupe, q: Vec3): number => dot(sub(q, p.origine), p.normale) * (p.inverse ? -1 : 1);

/** Repère de la vue : x à droite, y en haut, z profondeur (vers la scène). */
export function repereVue(v: VueProjection): { x: Vec3; y: Vec3; z: Vec3 } {
  const z = normalize(v.direction);
  const essai = (h: Vec3) => sub(h, scale(z, dot(h, z)));
  let h = essai(v.haut ?? { x: 0, y: 0, z: 1 });
  if (len(h) < 1e-6) h = essai({ x: 0, y: 1, z: 0 });
  const y = normalize(h);
  const x = normalize(cross(z, y));
  return { x, y, z };
}

interface Bord {
  readonly a: Vec3;
  readonly b: Vec3;
  readonly materiau?: Id | null;
  readonly statut?: StatutTravaux;
  readonly balise?: Id;
}

/** Segments d'intersection d'une face plane (contour et trous) avec un plan : pairs de points de franchissement. */
export function coupeFace(boucles: readonly (readonly Vec3[])[], plan: PlanDeCoupe): Bord[] {
  const pts: Vec3[] = [];
  const signe = (v: number): -1 | 0 | 1 => (v > 1e-9 ? 1 : v < -1e-9 ? -1 : 0);
  for (const b of boucles) {
    const s = b.map((p) => signe(cote(plan, p)));
    const pleins = s.map((v, i) => (v !== 0 ? i : -1)).filter((i) => i >= 0);
    // Changement de côté entre deux sommets hors du plan : franchissement interpolé, ou premier sommet posé sur le plan.
    // Un bord couché dans le plan sans changement de côté (paroi qui touche la coupe) ne coupe rien.
    for (let k = 0; k < pleins.length; k++) {
      const i = pleins[k]!;
      const j = pleins[(k + 1) % pleins.length]!;
      if (s[i] === s[j]) continue;
      if ((i + 1) % b.length === j) {
        const p = b[i]!;
        const q = b[j]!;
        const sp = cote(plan, p);
        pts.push(add(p, scale(sub(q, p), sp / (sp - cote(plan, q)))));
      } else pts.push(b[(i + 1) % b.length]!);
    }
  }
  if (pts.length < 2) return [];
  // Les points sont alignés sur la droite d'intersection : tri le long de sa direction, puis par paires.
  const d = sub(pts[pts.length - 1]!, pts[0]!);
  const dir = len(d) > EPS ? normalize(d) : { x: 1, y: 0, z: 0 };
  pts.sort((u, v) => dot(u, dir) - dot(v, dir));
  const r: Bord[] = [];
  for (let i = 0; i + 1 < pts.length; i += 2) if (len(sub(pts[i + 1]!, pts[i]!)) > EPS) r.push({ a: pts[i]!, b: pts[i + 1]! });
  return r;
}

const memeP = (a: Vec3, b: Vec3) => len(sub(a, b)) <= 1e-6;

/** Enchaîne des segments en boucles fermées (les chaînes ouvertes sont abandonnées : rien de faux n'est poché). */
function enBoucles(bords: readonly Bord[], ouvertes?: { points: Vec3[]; bords: Bord[] }[]): { points: Vec3[]; bords: Bord[] }[] {
  const restants = [...bords];
  const boucles: { points: Vec3[]; bords: Bord[] }[] = [];
  while (restants.length) {
    const premier = restants.shift()!;
    const chaine = [premier.a, premier.b];
    const utilises = [premier];
    let progres = true;
    while (progres && !memeP(chaine[0]!, chaine[chaine.length - 1]!)) {
      progres = false;
      const bout = chaine[chaine.length - 1]!;
      const i = restants.findIndex((s) => memeP(s.a, bout) || memeP(s.b, bout));
      if (i >= 0) {
        const s = restants.splice(i, 1)[0]!;
        chaine.push(memeP(s.a, bout) ? s.b : s.a);
        utilises.push(s);
        progres = true;
      }
    }
    if (chaine.length >= 4 && memeP(chaine[0]!, chaine[chaine.length - 1]!)) {
      boucles.push({ points: chaine.slice(0, -1), bords: utilises });
      continue;
    }
    // (C2, D3a, D7-F11-003) Contour non fermé : prolongé aussi par son début, puis signalé, jamais comblé.
    if (!ouvertes) continue;
    progres = true;
    while (progres) {
      progres = false;
      const bout = chaine[0]!;
      const i = restants.findIndex((s) => memeP(s.a, bout) || memeP(s.b, bout));
      if (i >= 0) {
        const s = restants.splice(i, 1)[0]!;
        chaine.unshift(memeP(s.a, bout) ? s.b : s.a);
        utilises.push(s);
        progres = true;
      }
    }
    ouvertes.push({ points: chaine, bords: utilises });
  }
  return boucles;
}

/**
 * Matière coupée par le plan : boucles fermées (monde), par matière. Le contour est fermé toutes faces confondues ; sa
 * matière est la matière déclarée qui en borde la plus grande longueur (une paroi peinte sur une seule face reste pochée
 * entière de sa matière) ; sans matière déclarée, aplat.
 */
export function sectionsDeCoupe(m: Modele, plan: PlanDeCoupe, etat?: "existant" | "projete", etage?: Id | null, ouvertes?: Vec3[][], terrain?: { readonly balises: readonly Id[]; readonly chaines: { points: Vec3[]; balise: Id }[] }): { readonly boucles: Vec3[][]; readonly materiau: Id | null; readonly statut?: StatutTravaux; readonly balise?: Id }[] {
  const bords: Bord[] = [];
  // (Cas 4, lot C1, étape 1a) Étage isolé : seuls ses objets (et ceux sans niveau) sont pochés.
  for (const f of geometrieVisible(sansFacesCoupe(m), { ...(etat ? { etat } : {}), ...(etage ? { etage } : {}) }).faces) {
    // Face couchée dans le plan : déjà au bord de la coupe, elle ne s'y coupe pas.
    if (Math.abs(Math.abs(dot(f.normale, plan.normale)) - 1) < 1e-9 && Math.abs(cote(plan, f.exterieur[0]!)) < 1e-9) continue;
    for (const b of coupeFace([f.exterieur, ...f.trous], plan)) bords.push({ ...b, materiau: f.materiau ?? null, ...(f.statut ? { statut: f.statut } : {}), ...(f.balise ? { balise: f.balise } : {}) });
  }
  // Clé « matière|statut|balise » : matière, statut et balise retenus sont ceux qui bordent la plus grande longueur de la boucle.
  const parCle = new Map<string, { materiau: Id | null; statut?: StatutTravaux; balise?: Id; boucles: Vec3[][] }>();
  const dominant = <T>(boucle: { bords: Bord[] }, f: (b: Bord) => T, prefere: (t: T) => boolean): T => {
    const longueurs = new Map<T, number>();
    for (const b of boucle.bords) longueurs.set(f(b), (longueurs.get(f(b)) ?? 0) + len(sub(b.b, b.a)));
    return [...longueurs.entries()].sort((x, y) => (prefere(x[0]) ? 0 : 1) - (prefere(y[0]) ? 0 : 1) || y[1] - x[1])[0]![0];
  };
  const brutes: { points: Vec3[]; bords: Bord[] }[] = [];
  const boucles = enBoucles(bords, ouvertes ? brutes : undefined);
  // (C2, D3b, D7-F11-073) Une chaîne ouverte d'une balise de terrain désignée est le terrain coupé, pas une section ouverte.
  for (const o of brutes) {
    const balise = dominant(o, (b) => b.balise, (k) => k !== undefined);
    if (balise && terrain?.balises.includes(balise)) terrain.chaines.push({ points: o.points, balise });
    else ouvertes?.push(o.points);
  }
  for (const boucle of boucles) {
    const materiau = dominant(boucle, (b) => b.materiau ?? null, (k) => k !== null);
    const statut = dominant(boucle, (b) => b.statut, (k) => k !== undefined);
    const balise = dominant(boucle, (b) => b.balise, (k) => k !== undefined);
    const cle = `${materiau ?? ""}|${statut ?? ""}|${balise ?? ""}`;
    const g = parCle.get(cle) ?? { materiau, ...(statut ? { statut } : {}), ...(balise ? { balise } : {}), boucles: [] };
    g.boucles.push(boucle.points);
    parCle.set(cle, g);
  }
  return [...parCle.values()];
}

interface Occulteur {
  readonly boucles: readonly (readonly P2[])[];
  readonly min: P2;
  readonly max: P2;
  readonly n: Vec3;
  readonly c: number;
  readonly nz: number;
}

/** Point dans un polygone à trous (pair-impair), strictement à l'intérieur à la tolérance près. */
function dedans(p: P2, boucles: readonly (readonly P2[])[]): boolean {
  let n = false;
  for (const b of boucles) {
    for (let i = 0, j = b.length - 1; i < b.length; j = i++) {
      const a = b[i]!;
      const c = b[j]!;
      if (a.y > p.y !== c.y > p.y && p.x < ((c.x - a.x) * (p.y - a.y)) / (c.y - a.y) + a.x) n = !n;
    }
  }
  return n;
}

/**
 * Retire des traits d'arêtes les parties déjà tracées par un trait plus long, de même classe, statut, balise et source : en
 * vue de face ou de dessus, l'arête avant et l'arête arrière se projettent l'une sur l'autre. Un trait sans doublon garde ses
 * bouts exacts ; deux traits bout à bout ne sont pas réunis ; des traits d'attributs différents restent tous écrits.
 */
function sansDoublons(traits: TraitProjete[]): void {
  const TOL = 1e-6;
  const o = traits[0]?.a;
  if (!o) return;
  const droites = new Map<string, { readonly a: P2; readonly ux: number; readonly uy: number; readonly couverts: [number, number][] }[]>();
  const restes = new Map<TraitProjete, TraitProjete[]>();
  const longueur = (t: TraitProjete) => Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y);
  for (const { t, l } of traits.map((t) => ({ t, l: longueur(t) })).sort((p, q) => q.l - p.l)) {
    if (l < TOL) continue;
    let [ux, uy] = [(t.b.x - t.a.x) / l, (t.b.y - t.a.y) / l];
    if (ux < -TOL || (Math.abs(ux) <= TOL && uy < 0)) [ux, uy] = [-ux, -uy];
    const ecart = (t.a.x - o.x) * uy - (t.a.y - o.y) * ux;
    const cle = JSON.stringify([t.classe, t.statut, t.balise, t.sourceDxf, Math.round(ux / TOL), Math.round(uy / TOL), Math.round(ecart / TOL)]);
    const memes = droites.get(cle) ?? [];
    if (!memes.length) droites.set(cle, memes);
    const surDroite = (d: (typeof memes)[number], p: P2) => Math.abs((p.x - d.a.x) * d.uy - (p.y - d.a.y) * d.ux) <= TOL;
    const droite = memes.find((d) => surDroite(d, t.a) && surDroite(d, t.b));
    if (!droite) {
      const s = [t.a, t.b].map((p) => (p.x - t.a.x) * ux + (p.y - t.a.y) * uy);
      memes.push({ a: t.a, ux, uy, couverts: [[Math.min(...s), Math.max(...s)]] });
      continue;
    }
    const s = (p: P2) => (p.x - droite.a.x) * droite.ux + (p.y - droite.a.y) * droite.uy;
    const [sa, sb] = [s(t.a), s(t.b)];
    let libres: [number, number][] = [[Math.min(sa, sb), Math.max(sa, sb)]];
    for (const [c0, c1] of droite.couverts)
      libres = libres.flatMap(([x0, x1]): [number, number][] => (c1 <= x0 + TOL || c0 >= x1 - TOL ? [[x0, x1]] : [...(c0 > x0 + TOL ? [[x0, c0] as [number, number]] : []), ...(c1 < x1 - TOL ? [[c1, x1] as [number, number]] : [])]));
    if (libres.length === 1 && libres[0]![0] === Math.min(sa, sb) && libres[0]![1] === Math.max(sa, sb)) {
      droite.couverts.push(libres[0]!);
      continue;
    }
    const point = (x: number): P2 => (x === sa ? t.a : x === sb ? t.b : { x: droite.a.x + x * droite.ux, y: droite.a.y + x * droite.uy });
    restes.set(t, libres.map(([x0, x1]) => ({ ...t, a: point(sa <= sb ? x0 : x1), b: point(sa <= sb ? x1 : x0) })));
    droite.couverts.push(...libres);
  }
  if (!restes.size) return;
  const gardes = traits.flatMap((t) => restes.get(t) ?? [t]);
  traits.length = 0;
  for (const t of gardes) traits.push(t);
}

/**
 * Projette le modèle selon la vue : traits vus et cachés (les arêtes adoucies ne sont pas tracées), contour et poché de
 * la matière coupée par le plan de coupe actif (la partie coupée disparaît).
 */
export function projeterPlan(m: Modele, vue: VueProjection, o: { readonly plan?: PlanDeCoupe | null; readonly etat?: "existant" | "projete"; readonly terrains?: readonly Id[]; readonly transformation?: Transformation; readonly sourcesDxf?: boolean } = {}): PlanProjete {
  m = sansFacesCoupe(m);
  const plan = o.plan === undefined ? planDeCoupeActif(m) : o.plan;
  const T = o.transformation;
  const R = repereVue(T ? VUE_TRANSFORMEE : vue);
  // (C2, D3c) Avec une transformation, tout ce qui est projeté passe d'abord par elle ; la coupe reste jugée au monde.
  const X = T ? T.vers : (p: Vec3) => p;
  const pr = (p: Vec3): P2 => {
    const q = X(p);
    return { x: dot(q, R.x), y: dot(q, R.y) };
  };
  const prof = (p: Vec3) => dot(X(p), R.z);
  const limites = T?.limites ?? [];
  const dansLimites = (p: Vec3) => limites.every((f) => f(p) >= -1e-9);
  // (Cas 2, lot 4, n° 59) Profondeur vue limitée : au-delà, rien n'est dessiné.
  const garde = (p: Vec3) => !plan || (cote(plan, p) <= 1e-9 && (plan.profondeur === undefined || -cote(plan, p) <= plan.profondeur + 1e-9));
  const geo = geometrieVisible(m, { ...(o.etat ? { etat: o.etat } : {}), ...(o.sourcesDxf ? { sourcesDxf: true } : {}) });
  const occulteurs: Occulteur[] = [];
  for (const f of geo.faces) {
    // Perspective : une face qui sort des limites (derrière l'œil, hors du champ) n'occulte que par sa partie
    // intérieure, découpée comme les traits ; elle n'est plus écartée en entier (constat Codex #749).
    const decoupe = (b: readonly Vec3[]) => (b.every(dansLimites) ? b : limites.reduce((acc, g) => decouperPolygone(acc, g), b as Vec3[]));
    const exterieur = limites.length ? decoupe(f.exterieur) : f.exterieur;
    if (exterieur.length < 3) continue;
    const trous = limites.length ? f.trous.map(decoupe).filter((b) => b.length >= 3) : f.trous;
    const ext = T ? exterieur.map(X) : exterieur;
    const nb = T ? normaleNewell(ext) : f.normale;
    if (len(nb) < 1e-12) continue;
    const n = T ? normalize(nb) : nb;
    const nz = dot(n, R.z);
    if (Math.abs(nz) < 1e-9) continue;
    const boucles = [exterieur, ...trous].map((b) => b.map(pr));
    const xs = boucles.flat().map((p) => p.x);
    const ys = boucles.flat().map((p) => p.y);
    occulteurs.push({ boucles, min: { x: Math.min(...xs), y: Math.min(...ys) }, max: { x: Math.max(...xs), y: Math.max(...ys) }, n, c: dot(n, ext[0]!), nz });
  }
  const pointVue = (p: P2, t: number): Vec3 => add(add(scale(R.x, p.x), scale(R.y, p.y)), scale(R.z, t));
  const pointMonde = (p: P2, t: number): Vec3 => (T ? T.depuis(pointVue(p, t)) : pointVue(p, t));
  /** Le point P (monde) est-il caché par une face conservée, plus proche de l'œil ? */
  const cache = (P: Vec3): boolean => {
    const p = pr(P);
    const dp = prof(P);
    for (const f of occulteurs) {
      if (p.x < f.min.x - EPS || p.x > f.max.x + EPS || p.y < f.min.y - EPS || p.y > f.max.y + EPS) continue;
      // Profondeur de la face au droit du point : intersection du rayon de vue avec son plan (espace de la vue).
      const base = pointVue(p, 0);
      const t = (f.c - dot(f.n, base)) / f.nz;
      if (t >= dp - 1e-6) continue;
      if (!garde(pointMonde(p, t))) continue;
      if (dedans(p, f.boucles)) return true;
    }
    return false;
  };
  const tous = geo.aretes.filter((a) => !a.adoucie).flatMap((a) => [a.a, a.b]);
  const diag = tous.length ? len(sub(tous.reduce((u, v) => ({ x: Math.max(u.x, v.x), y: Math.max(u.y, v.y), z: Math.max(u.z, v.z) })), tous.reduce((u, v) => ({ x: Math.min(u.x, v.x), y: Math.min(u.y, v.y), z: Math.min(u.z, v.z) })))) : 0;
  const pasEch = Math.max(diag / 400, 1e-4);
  const traits: TraitProjete[] = [];
  for (const ar of geo.aretes) {
    if (ar.adoucie) continue;
    let a = ar.a;
    let b = ar.b;
    // (C2, D3c) Limites de la transformation (devant l'œil, champ) : la partie dehors n'est pas tracée.
    let dehors = false;
    for (const f of limites) {
      const fa = f(a);
      const fb = f(b);
      if (fa < 0 && fb < 0) {
        dehors = true;
        break;
      }
      if (fa < 0) a = add(a, scale(sub(b, a), fa / (fa - fb)));
      else if (fb < 0) b = add(a, scale(sub(b, a), fa / (fa - fb)));
    }
    if (dehors) continue;
    // Découpe par le plan : seule la partie conservée est tracée.
    if (plan) {
      const sa = cote(plan, a);
      const sb = cote(plan, b);
      if (sa > 1e-9 && sb > 1e-9) continue;
      if (sa > 1e-9) a = add(a, scale(sub(b, a), sa / (sa - sb)));
      else if (sb > 1e-9) b = add(a, scale(sub(b, a), sa / (sa - sb)));
      if (plan.profondeur !== undefined) {
        // Second plan, à la profondeur vue : la partie plus lointaine n'est pas tracée.
        const ta = -cote(plan, a) - plan.profondeur;
        const tb = -cote(plan, b) - plan.profondeur;
        if (ta > 1e-9 && tb > 1e-9) continue;
        if (ta > 1e-9) a = add(a, scale(sub(b, a), ta / (ta - tb)));
        else if (tb > 1e-9) b = add(a, scale(sub(b, a), ta / (ta - tb)));
      }
    }
    const pa = pr(a);
    const pb = pr(b);
    const l2 = Math.hypot(pb.x - pa.x, pb.y - pa.y);
    if (l2 < 1e-9) continue;
    const n = Math.min(400, Math.max(1, Math.ceil(l2 / pasEch)));
    let debut = 0;
    let classe: ClasseTrait | null = null;
    const st = {
      ...(ar.statut ? { statut: ar.statut } : {}),
      ...(ar.occurrenceDxf ? { sourceDxf: { ...ar.occurrenceDxf, compatible: !plan && !T } } : {}),
    };
    for (let i = 0; i < n; i++) {
      const milieu = add(a, scale(sub(b, a), (i + 0.5) / n));
      const c: ClasseTrait = cache(milieu) ? "cache" : "vu";
      if (classe === null) classe = c;
      if (c !== classe) {
        traits.push({ a: pr(add(a, scale(sub(b, a), debut / n))), b: pr(add(a, scale(sub(b, a), i / n))), classe, ...st , ...(ar.balise ? { balise: ar.balise } : {}) });
        debut = i;
        classe = c;
      }
    }
    if (classe) traits.push({ a: pr(add(a, scale(sub(b, a), debut / n))), b: pr(b), classe, ...st , ...(ar.balise ? { balise: ar.balise } : {}) });
  }
  sansDoublons(traits);
  // (Cas 4, lot C1, étape 2 : D4-F5-038) Vue de dessus : battants (vus) et arcs d'ouverture (en tirets, classe « caché »)
  // des baies, au niveau fini, du côté conservé par la coupe ; dérivés des baies, hors de la géométrie des murs.
  if (!T && Math.abs(normalize(vue.direction).z) > 0.99) {
    const visibles = mursVisibles(m, geo);
    for (const w of mursDuModele(m)) {
      if (!w.baies?.length || !visibles.has(w.id)) continue;
      for (const b of w.baies) {
        const t = traceBaie(m, w, b);
        if (!t) continue;
        for (const [p, q] of t.battants) if (garde(p) && garde(q)) traits.push({ a: pr(p), b: pr(q), classe: "vu" });
        for (const arc of t.arcs) for (let i = 0; i + 1 < arc.length; i++) if (garde(arc[i]!) && garde(arc[i + 1]!)) traits.push({ a: pr(arc[i]!), b: pr(arc[i + 1]!), classe: "cache" });
      }
    }
  }
  const poches: PocheProjetee[] = [];
  const brutes: Vec3[][] = [];
  if (plan) {
    const terrain = { balises: o.terrains ?? [], chaines: [] as { points: Vec3[]; balise: Id }[] };
    for (const s of sectionsDeCoupe(m, plan, o.etat, null, brutes, terrain)) {
      const boucles = s.boucles.map((bo) => limites.reduce((acc, f) => decouperPolygone(acc, f), bo as Vec3[])).filter((bo) => bo.length >= 3).map((bo) => bo.map(pr));
      if (!boucles.length) continue;
      const st = { ...(s.statut ? { statut: s.statut } : {}), ...(s.balise ? { balise: s.balise } : {}) };
      poches.push({ boucles, materiau: s.materiau, ...st });
      for (const bo of boucles) for (let i = 0; i < bo.length; i++) traits.push({ a: bo[i]!, b: bo[(i + 1) % bo.length]!, classe: "coupe", ...st });
    }
    for (const c of terrain.chaines) {
      if (!c.points.every(dansLimites)) continue;
      const pts = c.points.map(pr);
      for (let i = 0; i + 1 < pts.length; i++) traits.push({ a: pts[i]!, b: pts[i + 1]!, classe: "coupe", balise: c.balise });
    }
  }
  const pts = traits.flatMap((t) => [t.a, t.b]);
  const cadre = pts.length ? { min: { x: Math.min(...pts.map((p) => p.x)), y: Math.min(...pts.map((p) => p.y)) }, max: { x: Math.max(...pts.map((p) => p.x)), y: Math.max(...pts.map((p) => p.y)) } } : null;
  const ouv = brutes.filter((c) => c.every(dansLimites));
  return { traits, poches, cadre, ...(ouv.length ? { ouvertes: ouv.map((c) => c.map(pr)) } : {}) };
}

// ————————————————————————————————————————————————————————————— Motifs de hachure

export type ErreurMotif = "nom" | "angle" | "pas" | "absent" | "fichier" | "limite";
export const NOM_MOTIF_MAX = 60;
/** Bornes d'un motif enregistré (lecture du document) : appliquées aussi à la saisie et à l'import, pour qu'un motif accepté se relise toujours. */
export const FAMILLES_MOTIF_MAX = 64;
export const TIRETS_FAMILLE_MAX = 32;

/** Motif reçu (document, delta) : jamais cru sur parole. */
export function estMotif(id: Id, v: unknown): v is MotifHachure {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const w = v as Record<string, unknown>;
  const fini = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
  const famille = (f: unknown): boolean => {
    if (typeof f !== "object" || f === null) return false;
    const g = f as Record<string, unknown>;
    return fini(g["angle"]) && fini(g["x0"]) && fini(g["y0"]) && fini(g["dx"]) && fini(g["dy"]) && g["dy"] !== 0 && Array.isArray(g["tirets"]) && g["tirets"].length <= TIRETS_FAMILLE_MAX && g["tirets"].every(fini);
  };
  const s = w["source"] as Record<string, unknown> | undefined;
  return (
    w["id"] === id &&
    /^h[0-9a-z]+$/.test(id) &&
    typeof w["nom"] === "string" &&
    w["nom"].trim().length > 0 &&
    w["nom"].length <= NOM_MOTIF_MAX &&
    Array.isArray(w["familles"]) &&
    w["familles"].length >= 1 &&
    w["familles"].length <= FAMILLES_MOTIF_MAX &&
    w["familles"].every(famille) &&
    typeof s === "object" &&
    s !== null &&
    // (F12, lot 7a) « parametrique » : hachure tirée de l'appareil d'une matière paramétrique.
    (s["genre"] === "saisie" || s["genre"] === "parametrique" || (s["genre"] === "pat" && typeof s["fichier"] === "string" && s["fichier"].length <= 200))
  );
}

/** Motif simple saisi : une famille de lignes continues, angle (degrés) et pas (mm papier). */
export function familleSimple(angle: number, pas: number): FamilleHachure {
  return { angle, x0: 0, y0: 0, dx: 0, dy: pas, tirets: [] };
}

/**
 * Lecture d'un fichier .pat (motifs de hachure) : « *NOM, description » puis une ligne par famille
 * « angle, x0, y0, dx, dy [, tiret…] ». Les valeurs sont prises en mm papier ; une ligne illisible refuse le fichier
 * avec son numéro, jamais un motif à moitié lu.
 */
export function lirePat(texte: string): { readonly ok: true; readonly motifs: readonly { nom: string; familles: FamilleHachure[] }[] } | { readonly ok: false; readonly ligne: number } {
  const motifs: { nom: string; familles: FamilleHachure[] }[] = [];
  const lignes = texte.replace(/^﻿/, "").split(/\r?\n/);
  for (let i = 0; i < lignes.length; i++) {
    const l = lignes[i]!.replace(/;.*$/, "").trim();
    if (!l) continue;
    if (l.startsWith("*")) {
      const nom = l.slice(1).split(",")[0]!.trim().slice(0, NOM_MOTIF_MAX);
      if (!nom) return { ok: false, ligne: i + 1 };
      motifs.push({ nom, familles: [] });
      continue;
    }
    const courant = motifs[motifs.length - 1];
    const v = l.split(",").map((x) => Number(x.trim()));
    if (!courant || v.length < 5 || v.some((x) => !Number.isFinite(x)) || v[4] === 0) return { ok: false, ligne: i + 1 };
    // Au-delà des bornes du document, le motif ne se relirait pas : la ligne fautive refuse le fichier.
    if (courant.familles.length >= FAMILLES_MOTIF_MAX || v.length - 5 > TIRETS_FAMILLE_MAX) return { ok: false, ligne: i + 1 };
    courant.familles.push({ angle: v[0]!, x0: v[1]!, y0: v[2]!, dx: v[3]!, dy: v[4]!, tirets: v.slice(5) });
  }
  if (!motifs.length || motifs.some((x) => x.familles.length === 0)) return { ok: false, ligne: lignes.length };
  return { ok: true, motifs };
}

export type ResultatMotif = { readonly ok: true; readonly modele: Modele; readonly ids: readonly Id[] } | { readonly ok: false; readonly erreur: ErreurMotif };

/** Ajoute des motifs (un pas). */
export function ajouterMotifs(m: Modele, motifs: readonly Omit<MotifHachure, "id">[]): ResultatMotif {
  for (const x of motifs) {
    if (!x.nom.trim() || x.nom.length > NOM_MOTIF_MAX) return { ok: false, erreur: "nom" };
    if (!x.familles.length || x.familles.some((f) => !Number.isFinite(f.angle))) return { ok: false, erreur: "angle" };
    if (x.familles.some((f) => !Number.isFinite(f.dy) || f.dy === 0)) return { ok: false, erreur: "pas" };
    if (!estMotif("h0", { ...x, id: "h0" })) return { ok: false, erreur: "limite" };
  }
  const ids: Id[] = [];
  const modele = modifierAnnotations(m, (a, id) => {
    for (const x of motifs) {
      const i = id("h");
      a.motifs[i] = { ...x, nom: x.nom.trim(), id: i };
      ids.push(i);
    }
  }).modele;
  return { ok: true, modele, ids };
}

/** Modifie le nom, l'angle et le pas d'un motif simple (première famille). */
export function modifierMotif(m: Modele, id: Id, v: { readonly nom: string; readonly angle: number; readonly pas: number }): ResultatMotif {
  const x = m.annotations?.motifs?.[id];
  if (!x) return { ok: false, erreur: "absent" };
  if (!v.nom.trim() || v.nom.length > NOM_MOTIF_MAX) return { ok: false, erreur: "nom" };
  if (!Number.isFinite(v.angle)) return { ok: false, erreur: "angle" };
  if (!(Number.isFinite(v.pas) && v.pas > 0)) return { ok: false, erreur: "pas" };
  const [premiere, ...autres] = x.familles;
  const modele = modifierAnnotations(m, (a) => {
    a.motifs[id] = { ...x, nom: v.nom.trim(), familles: [{ ...(premiere ?? familleSimple(0, 1)), angle: v.angle, dy: v.pas }, ...autres] };
  }).modele;
  return { ok: true, modele, ids: [id] };
}

/** Supprime un motif ; les matières qui l'utilisaient reviennent à l'aplat gris (un pas). */
export function supprimerMotif(m: Modele, id: Id): ResultatMotif {
  if (!m.annotations?.motifs?.[id]) return { ok: false, erreur: "absent" };
  const modele = modifierAnnotations(m, (a) => {
    delete a.motifs[id];
    for (const [k, mat] of Object.entries(a.materiaux)) {
      if (mat.motif === id) {
        const { motif: _retire, ...reste } = mat;
        a.materiaux[k] = reste;
      }
    }
  }).modele;
  return { ok: true, modele, ids: [id] };
}

/** Associe (ou retire, `null`) le motif d'une matière (un pas). */
export function associerMotif(m: Modele, materiau: Id, motif: Id | null): ResultatMotif {
  const mat = m.annotations?.materiaux[materiau];
  if (!mat || (motif !== null && !m.annotations?.motifs?.[motif])) return { ok: false, erreur: "absent" };
  const modele = modifierAnnotations(m, (a) => {
    const { motif: _ancien, ...reste } = mat;
    a.materiaux[materiau] = motif === null ? reste : { ...reste, motif };
  }).modele;
  return { ok: true, modele, ids: [materiau] };
}

/** Matières qui utilisent chaque motif. */
export function matieresParMotif(m: Modele): Record<Id, Materiau[]> {
  const r: Record<Id, Materiau[]> = {};
  for (const mat of Object.values(m.annotations?.materiaux ?? {})) if (mat.motif) (r[mat.motif] ??= []).push(mat);
  return r;
}

// ————————————————————————————————————————————————————————————— Sortie SVG

export interface OptionsSvg {
  /** Dénominateur de l'échelle (50 pour 1:50). */
  readonly echelle: number;
  /** Épaisseurs des traits (mm papier). */
  readonly traits: Readonly<Record<ClasseTrait, number>>;
  /** Lignes cachées : en pointillé, ou masquées. */
  readonly cachees: "pointille" | "masquees";
  /** Marge autour du dessin (mm papier). */
  readonly marge?: number;
  /** Légende d’une projection non métrique, dans un cadre en mm papier. */
  readonly horsEchelle?: string;
}

const n3 = (v: number): string => String(Math.round(v * 1000) / 1000);
const APLAT = "rgb(217,217,217)";

/** Dessin SVG à l'échelle : viewBox et dimensions en millimètres papier ; un groupe par classe de trait. */
export function svgPlan(plan: PlanProjete, m: Modele, o: OptionsSvg): string {
  const k = 1000 / o.echelle;
  const marge = o.marge ?? 10;
  const c = plan.cadre ?? { min: { x: 0, y: 0 }, max: { x: 0, y: 0 } };
  const larg = (c.max.x - c.min.x) * k + 2 * marge;
  // Crédits du relief, sous le dessin : repliés à sa largeur, jamais tronqués.
  const credits = mentionsTerrainSite(m).flatMap((t) => replierMention(t, Math.max(24, Math.floor((larg - 2 * marge) / 1.05))));
  const dessin = (c.max.y - c.min.y) * k + 2 * marge + (o.horsEchelle ? 7 : 0);
  const haut = dessin + (credits.length ? credits.length * 2.6 + 2 : 0);
  const X = (p: P2) => n3((p.x - c.min.x) * k + marge);
  const Y = (p: P2) => n3((c.max.y - p.y) * k + marge);
  const motifs = m.annotations?.motifs ?? {};
  const materiaux = m.annotations?.materiaux ?? {};
  const defs: string[] = [];
  const corps: string[] = [];
  const motifsUtilises = new Set<Id>();
  for (const p of plan.poches) {
    const d = p.boucles.map((b) => `M${b.map((q) => `${X(q)} ${Y(q)}`).join(" L")} Z`).join(" ");
    const motif = p.materiau ? materiaux[p.materiau]?.motif : undefined;
    const mo = motif ? motifs[motif] : undefined;
    corps.push(`<path d="${d}" fill="${mo ? "rgb(255,255,255)" : APLAT}" fill-rule="evenodd" stroke="none"/>`);
    if (mo) {
      motifsUtilises.add(mo.id);
      mo.familles.forEach((_f, i) => corps.push(`<path d="${d}" fill="url(#${mo.id}-${i})" fill-rule="evenodd" stroke="none"/>`));
    }
  }
  for (const id of motifsUtilises) {
    const mo = motifs[id]!;
    mo.familles.forEach((f, i) => {
      const pas = Math.abs(f.dy);
      const traits = f.tirets.map((t) => Math.max(Math.abs(t), 0.05));
      const tirets = traits.length ? ` stroke-dasharray="${traits.map(n3).join(" ")}"` : "";
      // Largeur de la tuile : une période de tirets (sinon 1000 mm) ; décalage dx d'une ligne à la suivante rendu par un
      // cisaillement (skewX) de la tuile : la ligne de rang k glisse de k·dx le long de sa direction, comme dans le .pat.
      const periode = traits.length ? traits.reduce((a, b) => a + b, 0) * (traits.length % 2 ? 2 : 1) : 1000;
      const cisaillement = f.dx !== 0 ? ` skewX(${n3((Math.atan2(f.dx, f.dy) * 180) / Math.PI)})` : "";
      // Le motif est en mm papier : indépendant de l'échelle du dessin.
      defs.push(`<pattern id="${id}-${i}" patternUnits="userSpaceOnUse" width="${n3(periode)}" height="${n3(pas)}" patternTransform="rotate(${n3(-f.angle)}) translate(${n3(f.x0)} ${n3(f.y0)})${cisaillement}"><line x1="0" y1="0" x2="${n3(periode)}" y2="0" stroke="rgb(0,0,0)" stroke-width="0.13"${tirets}/></pattern>`);
    });
  }
  // (Cas 2, lot 4, n° 115) Un trait « vu » d'une balise dont l'épaisseur ou le type de trait est saisi est rangé dans un
  // sous-groupe à ses valeurs ; sinon il garde l'épaisseur de sa classe.
  const balises = m.annotations?.balises ?? {};
  const propre = (t: TraitProjete) => t.classe === "vu" && !!t.balise && (balises[t.balise]?.epaisseur !== undefined || (balises[t.balise]?.trait ?? "continu") !== "continu");
  const lignes = (ts: readonly TraitProjete[]) => ts.map((t) => `<line x1="${X(t.a)}" y1="${Y(t.a)}" x2="${X(t.b)}" y2="${Y(t.b)}"/>`).join("");
  const groupe = (cl: ClasseTrait, attrs: string) => {
    const ts = plan.traits.filter((t) => t.classe === cl && !propre(t));
    if (!ts.length || (cl === "cache" && o.cachees === "masquees")) return "";
    return `<g id="${cl}" fill="none" stroke="rgb(0,0,0)" stroke-width="${n3(o.traits[cl])}" stroke-linecap="round"${attrs}>${lignes(ts)}</g>`;
  };
  const parBalise = [...new Set(plan.traits.filter(propre).map((t) => t.balise!))].map((id) => {
    const b = balises[id]!;
    const e = b.epaisseur ?? o.traits.vu;
    const tirets = tiretsDuTrait(b.trait, e);
    return `<g id="vu-${id}" fill="none" stroke="rgb(0,0,0)" stroke-width="${n3(e)}" stroke-linecap="round"${tirets.length ? ` stroke-dasharray="${tirets.map(n3).join(" ")}"` : ""}>${lignes(plan.traits.filter((t) => propre(t) && t.balise === id))}</g>`;
  });
  // (Cas 2, lot 7, n° 109) Fiche du projet et révision reprises dans le fichier (titre et description du SVG).
  const xml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const fiche = ficheDe(m);
  const revision = texteRevision(revisionDe(m));
  const cartouche = `<title>${xml(fiche.projet ?? "non renseigné")}</title><desc>${xml([...lignesFiche(fiche).map(([l, v]) => `${l} : ${v}`), ...(revision ? [`Révision : ${revision}`] : [])].join("\n"))}</desc>`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg"${o.horsEchelle ? ' data-fadi-echelle="aucune"' : ""} width="${n3(larg)}mm" height="${n3(haut)}mm" viewBox="0 0 ${n3(larg)} ${n3(haut)}">`,
    cartouche,
    defs.length ? `<defs>${defs.join("")}</defs>` : "",
    `<g id="poche">${corps.join("")}</g>`,
    groupe("vu", ""),
    ...parBalise,
    groupe("cache", ` stroke-dasharray="${n3(Math.max(o.traits.cache * 8, 1))} ${n3(Math.max(o.traits.cache * 6, 0.8))}"`),
    groupe("coupe", ""),
    o.horsEchelle ? `<text x="${n3(marge)}" y="${n3(dessin - 3)}" font-size="3.5">${xml(o.horsEchelle)}</text>` : "",
    credits.length ? `<g id="credits" font-size="1.8" fill="rgb(90,90,90)">${credits.map((t, i) => `<text x="${n3(marge)}" y="${n3(dessin + i * 2.6)}">${xml(t)}</text>`).join("")}</g>` : "",
    `</svg>`,
  ].join("");
}
