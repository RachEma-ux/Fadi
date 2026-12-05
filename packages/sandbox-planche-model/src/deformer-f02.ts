/**
 * F02, lot 5 « Déformer » (point 85 validé le 30 novembre 2026) — logique pure.
 *
 * Un seul outil à trois modes : **effiler** (l'extrémité opposée au point fixe prend l'échelle tapée ; profil droit, en S
 * ou renflé), **tordre** (chaque tranche tourne autour de l'axe, de 0° au point fixe jusqu'à l'angle tapé), **cisailler**
 * (l'extrémité glisse du décalage tapé le long d'un autre axe). Axe par défaut : le plus long de la boîte de la sélection ;
 * point fixe par défaut : le bas de la boîte le long de l'axe. Les profils courbes et la torsion redécoupent l'objet en
 * tranches (12 par défaut, comme Suivez-moi ; de 1 à 512), dont les arêtes sont adoucies. Le déplacement des sommets passe
 * par le socle d'Étirer (`etirer`) : géométrie libre, groupes et composants (toutes les occurrences d'une définition),
 * faces devenues gauches repliées. Refus motivés, rien n'est modifié.
 */
import { type Id, type Matrice4, type Modele, type Resultat, adoucirAretes, ajouterSegments, appliquer, composer, contexte, effacerEntites, inverserMatrice } from "./geometrie-libre.js";
import { type RegleEtirement, boiteSelection, etirer } from "./etirer-f02.js";
import { sommetsDeLaSelection } from "./modification-f02.js";
import { type Vec3, add, cross, dot, len, normalize, scale, sub, v3 } from "./vecteur.js";

export type ModeDeformer = "effiler" | "tordre" | "cisailler";
export const MODES_DEFORMER: readonly ModeDeformer[] = ["effiler", "tordre", "cisailler"];
export type ProfilEffiler = "droit" | "s" | "renfle";
export const PROFILS_EFFILER: readonly ProfilEffiler[] = ["droit", "s", "renfle"];
export type AxeDeformer = "x" | "y" | "z";
export const AXES_DEFORMER: readonly AxeDeformer[] = ["x", "y", "z"];
/** Tranches par défaut des profils courbes et de la torsion : celles de Suivez-moi avec torsion (L22). */
export const TRANCHES_DEFORMER = 12;

export interface ReglagesDeformer {
  readonly mode: ModeDeformer;
  readonly profil: ProfilEffiler;
  readonly axe: AxeDeformer;
  /** Cisailler : axe le long duquel l'extrémité glisse (différent de `axe`). */
  readonly glissement: AxeDeformer;
  /** Effiler : échelle de l'extrémité (0,5 = 50 %) ; tordre : degrés ; cisailler : mètres (contexte d'édition). */
  readonly valeur: number;
  readonly tranches: number;
  /** Point fixe (contexte d'édition) ; défaut : bas de la boîte le long de l'axe. */
  readonly pointFixe?: Vec3;
}

export class ErreurDeformer extends Error {}

const NOMS_AXE: Readonly<Record<AxeDeformer, string>> = { x: "rouge", y: "vert", z: "bleu" };
export const ERREUR_DEFORMER_RIEN = "Déformer : sélectionnez d'abord l'objet à déformer (groupe, composant ou géométrie).";
export const ERREUR_DEFORMER_ECHELLE = "Effiler : une échelle de 0 % réduirait l'extrémité à un point. Tapez une échelle strictement positive.";
export const ERREUR_DEFORMER_EPAISSEUR = (axe: AxeDeformer) => `Déformer : l'objet n'a pas d'épaisseur le long de l'axe choisi (${NOMS_AXE[axe]}). Choisissez un autre axe.`;
export const ERREUR_DEFORMER_TRANCHES = "Déformer : les tranches sont un nombre entier de 1 à 512.";
export const ERREUR_DEFORMER_GLISSEMENT = "Cisailler : l'extrémité glisse le long d'un autre axe que celui de la déformation.";
export const ERREUR_DEFORMER_VALEUR = "Déformer : tapez une valeur (échelle en %, angle en °, décalage en m).";
export const ERREUR_DEFORMER_NULLE = "Déformer : cette valeur ne change rien à l'objet.";

const AXES: Readonly<Record<AxeDeformer, Vec3>> = { x: v3(1, 0, 0), y: v3(0, 1, 0), z: v3(0, 0, 1) };
const composante = (p: Vec3, a: AxeDeformer) => p[a];

/** Axe le plus long de la boîte de la sélection (z à égalité). */
export function axeParDefaut(m: Modele, selection: readonly Id[], dans?: Id): AxeDeformer {
  const b = boiteSelection(m, selection, dans !== undefined ? { dans } : {});
  if (!b) return "z";
  const d = sub(b.max, b.min);
  return d.z >= d.x - 1e-9 && d.z >= d.y - 1e-9 ? "z" : d.x >= d.y ? "x" : "y";
}

/** Premier axe différent de `axe` (rouge, puis vert). */
export const glissementParDefaut = (axe: AxeDeformer): AxeDeformer => (axe === "x" ? "y" : "x");

/** Profil d'effilement : part de l'échelle appliquée en fonction de la position relative `t` (0 au point fixe, 1 à l'autre bout). */
export function partProfil(profil: ProfilEffiler, t: number): number {
  if (profil === "droit") return t;
  const u = Math.min(1, Math.max(0, t));
  // En S : départ et arrivée tangents (lissage cubique) ; renflé : vite au départ, plat à l'arrivée.
  return profil === "s" ? u * u * (3 - 2 * u) : u * (2 - u);
}

export interface GeometrieDeformation {
  readonly axe: Vec3;
  /** Centre de la boîte (ligne d'axe), abscisse du point fixe et de l'autre bout le long de l'axe. */
  readonly centre: Vec3;
  readonly s0: number;
  readonly s1: number;
  readonly min: Vec3;
  readonly max: Vec3;
  /** Poignée : à l'autre bout, sur le bord de la boîte du côté de l'axe de glissement (avant déformation). */
  readonly poignee: Vec3;
}

export function geometrieDeformation(m: Modele, selection: readonly Id[], r: ReglagesDeformer, dans?: Id): GeometrieDeformation {
  const b = boiteSelection(m, selection, dans !== undefined ? { dans } : {});
  if (!b) throw new ErreurDeformer(ERREUR_DEFORMER_RIEN);
  const lo = composante(b.min, r.axe);
  const hi = composante(b.max, r.axe);
  if (hi - lo < 1e-9) throw new ErreurDeformer(ERREUR_DEFORMER_EPAISSEUR(r.axe));
  const a = AXES[r.axe];
  const s0 = r.pointFixe ? composante(r.pointFixe, r.axe) : lo;
  const s1 = hi - s0 >= s0 - lo ? hi : lo;
  const centre = scale(add(b.min, b.max), 0.5);
  const g = AXES[r.glissement === r.axe ? glissementParDefaut(r.axe) : r.glissement];
  const bout = add(sub(centre, scale(a, dot(a, centre))), scale(a, s1));
  const poignee = add(bout, scale(g, Math.abs(dot(g, sub(b.max, centre)))));
  return { axe: a, centre, s0, s1, min: b.min, max: b.max, poignee };
}

/** Règle de déformation (repère du contexte d'édition). */
export function regleDeformer(g: GeometrieDeformation, r: ReglagesDeformer): RegleEtirement {
  const a = g.axe;
  const L = g.s1 - g.s0;
  const t = (p: Vec3) => (dot(a, p) - g.s0) / L;
  const radial = (p: Vec3) => {
    const d = sub(p, g.centre);
    return sub(d, scale(a, dot(a, d)));
  };
  const deplacer = (p: Vec3): Vec3 => {
    const k = t(p);
    if (r.mode === "effiler") return add(sub(p, radial(p)), scale(radial(p), 1 + (r.valeur - 1) * partProfil(r.profil, k)));
    if (r.mode === "tordre") {
      const th = ((r.valeur * Math.PI) / 180) * k;
      const v = radial(p);
      const w = cross(a, v);
      return add(sub(p, v), add(scale(v, Math.cos(th)), scale(w, Math.sin(th))));
    }
    return add(p, scale(AXES[r.glissement], r.valeur * k));
  };
  return {
    appliquer: deplacer,
    genre: (p) => (len(sub(deplacer(p), p)) < 1e-12 ? "fixe" : "etire"),
  };
}

/** Plans de découpe (abscisses le long de l'axe) : aucun pour les déformations affines (effiler droit, cisailler). */
export function plansDeTranches(g: GeometrieDeformation, r: ReglagesDeformer, axe: AxeDeformer): number[] {
  const courbe = r.mode === "tordre" || (r.mode === "effiler" && r.profil !== "droit");
  if (!courbe || r.tranches <= 1) return [];
  const lo = composante(g.min, axe);
  const hi = composante(g.max, axe);
  return Array.from({ length: r.tranches - 1 }, (_, i) => lo + ((hi - lo) * (i + 1)) / r.tranches);
}

/** Segments de coupe d'une face (boucles en positions) par le plan a·p = c. */
function coupesFace(boucles: readonly (readonly Vec3[])[], normale: Vec3, a: Vec3, c: number): [Vec3, Vec3][] {
  const u = cross(normale, a);
  if (len(u) < 1e-9) return [];
  const pts: Vec3[] = [];
  for (const b of boucles) {
    for (let i = 0; i < b.length; i++) {
      const P = b[i] as Vec3;
      const Q = b[(i + 1) % b.length] as Vec3;
      const dp = dot(a, P) - c;
      const dq = dot(a, Q) - c;
      if (dp < 0 !== dq < 0) pts.push(add(P, scale(sub(Q, P), dp / (dp - dq))));
    }
  }
  pts.sort((x, y) => dot(u, x) - dot(u, y));
  const r: [Vec3, Vec3][] = [];
  for (let i = 0; i + 1 < pts.length; i += 2) if (len(sub(pts[i + 1] as Vec3, pts[i] as Vec3)) > 1e-9) r.push([pts[i] as Vec3, pts[i + 1] as Vec3]);
  return r;
}

/** Découpe en tranches la géométrie libre sélectionnée et le contenu des objets, puis adoucit les arêtes de coupe. */
export function trancher(m0: Modele, selection: readonly Id[], axe: AxeDeformer, plans: readonly number[], dans?: Id): { modele: Modele; selection: Id[] } {
  if (!plans.length) return { modele: m0, selection: [...selection] };
  const a = AXES[axe];
  let m = m0;
  const sel = new Set(selection);
  const memePlanDeCoupe = (ps: readonly Vec3[]) => plans.some((c) => ps.every((p) => Math.abs(dot(a, p) - c) < 1e-7));
  const decouper = (o: { dans?: Id }, M: Matrice4 | null, faces: readonly Id[], garder: boolean) => {
    const c = contexte(m, o.dans);
    const Minv = M ? inverserMatrice(M) : null;
    const monde = (p: Vec3) => (M ? appliquer(M, p) : p);
    const local = (p: Vec3) => (Minv ? appliquer(Minv, p) : p);
    const segs: [Vec3, Vec3][] = [];
    for (const id of faces) {
      const f = c.faces[id];
      if (!f) continue;
      const boucles = [f.exterieur, ...f.trous].map((b) => b.map((s) => monde(c.sommets[s]!.position)));
      const n0 = monde(add(c.sommets[f.exterieur[0]!]!.position, f.normale));
      const n = normalize(sub(n0, monde(c.sommets[f.exterieur[0]!]!.position)));
      for (const cc of plans) for (const [p, q] of coupesFace(boucles, n, a, cc)) segs.push([local(p), local(q)]);
    }
    if (!segs.length) return;
    const r = ajouterSegments(m, segs, o);
    m = r.modele;
    // Les coupes d'un volume se referment en contour : la face qui s'y crée d'elle-même (section intérieure) est retirée.
    const c1 = contexte(m, o.dans);
    const sections = r.rapport.crees.filter((id) => {
      const f = c1.faces[id];
      return f !== undefined && memePlanDeCoupe(f.exterieur.map((s) => monde(c1.sommets[s]!.position)));
    });
    if (sections.length) m = effacerEntites(m, sections, o).modele;
    const c2 = contexte(m, o.dans);
    const douces = r.rapport.crees.filter((id) => {
      const ar = c2.aretes[id];
      return ar !== undefined && memePlanDeCoupe([monde(c2.sommets[ar.a]!.position), monde(c2.sommets[ar.b]!.position)]);
    });
    if (douces.length) m = adoucirAretes(m, douces, true, o).modele;
    if (garder) for (const id of r.rapport.crees) if (c2.faces[id] || c2.aretes[id]) sel.add(id);
  };
  // Géométrie libre : les faces dont tous les sommets sont pris.
  const o = dans !== undefined ? { dans } : {};
  const libres = new Set(sommetsDeLaSelection(m, selection, o));
  const c = contexte(m, dans);
  const facesLibres = Object.values(c.faces).filter((f) => [f.exterieur, ...f.trous].flat().every((s) => libres.has(s))).map((f) => f.id);
  if (facesLibres.length) decouper(o, null, facesLibres, true);
  // Objets : le contenu de leur définition (une seule fois par définition), objets imbriqués compris, chacun dans le
  // repère que lui donnent les transformations composées depuis le contexte d'édition.
  const faites = new Set<Id>();
  const objet = (id: Id, parent: Matrice4, parents: readonly Id[]) => {
    const occ = contexte(m, parents.length ? parents[parents.length - 1] : dans).occurrences[id];
    if (!occ || faites.has(occ.definition)) return;
    faites.add(occ.definition);
    const M = composer(parent, occ.transformation);
    if (!m.definitions[occ.definition]) return;
    decouper({ dans: id }, M, Object.keys(m.definitions[occ.definition]!.contenu.faces), false);
    for (const x of Object.keys(m.definitions[occ.definition]!.contenu.occurrences)) objet(x, M, [...parents, id]);
  };
  for (const id of selection) objet(id, IDENTITE_, []);
  return { modele: m, selection: [...sel] };
}

const IDENTITE_: Matrice4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** Valide les réglages (refus motivés). */
export function validerDeformer(r: ReglagesDeformer): void {
  if (!Number.isFinite(r.valeur)) throw new ErreurDeformer(ERREUR_DEFORMER_VALEUR);
  if (!Number.isInteger(r.tranches) || r.tranches < 1 || r.tranches > 512) throw new ErreurDeformer(ERREUR_DEFORMER_TRANCHES);
  if (r.mode === "effiler" && r.valeur <= 0) throw new ErreurDeformer(ERREUR_DEFORMER_ECHELLE);
  if (r.mode === "cisailler" && r.glissement === r.axe) throw new ErreurDeformer(ERREUR_DEFORMER_GLISSEMENT);
  const nulle = r.mode === "effiler" ? Math.abs(r.valeur - 1) < 1e-12 : Math.abs(r.valeur) < 1e-12;
  if (nulle) throw new ErreurDeformer(ERREUR_DEFORMER_NULLE);
}

export interface BilanDeformer {
  readonly sommets: number;
  readonly tranches: number;
  readonly pliees: number;
  readonly composantPartage: boolean;
}

/** Déforme la sélection du contexte d'édition `dans`, en un pas. Lève `ErreurDeformer` (refus motivé). */
export function deformer(m: Modele, selection: readonly Id[], r: ReglagesDeformer, o: { readonly dans?: Id } = {}): Resultat & { extra: BilanDeformer } {
  validerDeformer(r);
  const g = geometrieDeformation(m, selection, r, o.dans);
  const plans = plansDeTranches(g, r, r.axe);
  const t = trancher(m, selection, r.axe, plans, o.dans);
  // Une torsion forte tourne les facettes de plus d'un quart de tour : elle est appliquée par pas de 45° au plus, pour que
  // chaque pli du socle reste dans le sens de sa face (la torsion garde l'abscisse le long de l'axe, les pas se composent).
  const pas = r.mode === "tordre" ? Math.max(1, Math.ceil(Math.abs(r.valeur) / 45)) : 1;
  let m2 = t.modele;
  let res: ReturnType<typeof etirer> | null = null;
  let pliees = 0;
  const rapport = { crees: [] as Id[], supprimes: [] as Id[], modifies: [] as Id[] };
  for (let i = 0; i < pas; i++) {
    res = etirer(m2, t.selection, regleDeformer(g, pas > 1 ? { ...r, valeur: r.valeur / pas } : r), o);
    m2 = res.modele;
    pliees += res.extra.pliees;
    rapport.crees.push(...res.rapport.crees);
    rapport.modifies.push(...res.rapport.modifies);
  }
  const fin = res as ReturnType<typeof etirer>;
  return {
    modele: m2,
    rapport,
    extra: { sommets: fin.extra.etires, tranches: plans.length + 1, pliees, composantPartage: fin.extra.composantPartage },
  };
}
