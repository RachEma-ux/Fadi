/**
 * Aides communes aux machines des outils de MODIFICATION (lot 3) : Pousser/Tirer, Déplacer, Rotation, Échelle,
 * Décalage, Suivez-moi, Retourner, Diviser. Aucune logique d'outil ici : visée d'un élément, conversion vers le
 * contexte d'édition, boîte englobante, formatage, verrous par flèches.
 */
import { type Contexte, type Id, type Modele, type Matrice4, appliquer, composer, contexte, inverserMatrice, matriceChemin, positionsFace } from "../geometrie-libre.js";
import { boiteDefinition } from "../composants-dynamiques.js";
import { saisieDuProjet } from "../saisie-projet.js";
import { type Inference, type Verrou, etatOutil, geometrieVisible } from "../inference.js";
import { type ContexteSaisie } from "../saisie-vcb.js";
import { type Vec3, add, cross, dot, egal, len, normalize, scale, sub, v3 } from "../vecteur.js";
import { erreurPlanche } from "../diagnostics.js";
import { APERCU_VIDE, type Apercu, etape } from "./commun-formes.js";
import type { ContexteOutil, Rayon, Touche, VueOutil } from "./machine.js";
import { type Cible, type ElementScene, cheminContexte, cibleDans, scene, versContexteEdition, viser } from "./selection.js";

// ————————————————————————————————————————————————————————————— Catalogue

export const consigneDe = (id: string, i: number): string => etape(id, i).consigne ?? "";
export const libelleMesuresDe = (id: string, i: number): string => etape(id, i).libelleMesures ?? "Mesures";

// ————————————————————————————————————————————————————————————— Visée d'un élément

interface Viser {
  readonly rayon: Rayon;
  readonly tolerance: number;
}

/** Élément visé et ce qu'il représente dans le contexte d'édition (arête, face ou occurrence entière). */
export function viseeElement(ctx: ContexteOutil, ev: Viser): { el: ElementScene | null; cible: Cible | null } {
  const el = viser(ctx.modele, ev.rayon, ev.tolerance, undefined, ctx.etatTravaux, ctx.etage, ctx.camera);
  return { el, cible: el ? cibleDans(el, ctx.dans, ctx.chemin) : null };
}

/** Ids de la sélection qui existent dans le contexte d'édition (la sélection de l'interface peut être périmée). */
export function selectionValide(ctx: ContexteOutil): Id[] {
  const c = contexte(ctx.modele, ctx.dans);
  return ctx.selection.filter((id) => c.aretes[id] || c.faces[id] || c.occurrences[id] || c.sommets[id] || c.courbes[id]);
}

/** Conversion monde → contexte d'édition : point, et vecteur appliqué en `origine`. */
export function enLocal(ctx: ContexteOutil): { point: (p: Vec3) => Vec3; vecteur: (origine: Vec3, v: Vec3) => Vec3 } {
  const L = versContexteEdition(ctx);
  return { point: L, vecteur: (o, v) => sub(L(add(o, v)), L(o)) };
}

/** Lot L19 (EX-MODEL-02) : refus nommé d'une opération qu'un contexte déformé ne permet pas de faire juste. */
export const ERREUR_CONTEXTE_DEFORME =
  "Contexte déformé (échelle non uniforme) : cette opération n'y garderait pas ses dimensions. Utilisez un contexte non déformé ou transformez la géométrie explicitement.";

/** Lot L19 (EX-MODEL-02) : déplacement monde `v` exprimé dans le contexte d'édition (partie linéaire seule). */
export function vecteurLocal(ctx: ContexteOutil, v: Vec3): Vec3 {
  return enLocal(ctx).vecteur(v3(0, 0, 0), v);
}

/**
 * Lot L19 (EX-MODEL-02) : distance monde `d` le long de la normale monde `nMonde`, exprimée le long de la normale locale
 * `nLocale` de la même face. Translation, rotation, miroir et échelle uniforme : distance locale exacte (la distance
 * affichée reste en mètres monde). Échelle non uniforme qui ne garde pas la direction : refus nommé, jamais une
 * dimension faussée.
 */
export function distanceLocale(ctx: ContexteOutil, nMonde: Vec3, nLocale: Vec3, d: number): number {
  if (ctx.dans === undefined) return d;
  const v = vecteurLocal(ctx, scale(nMonde, d));
  if (len(v) < 1e-15) return 0;
  if (len(cross(normalize(v), normalize(nLocale))) > 1e-9) throw erreurPlanche("EX_CONTEXT_TRANSFORM_UNSUPPORTED", ERREUR_CONTEXTE_DEFORME);
  return dot(v, normalize(nLocale));
}

/**
 * Revue de #134 : normale monde d'une normale locale du contexte d'édition (transposée de l'inverse de la partie
 * linéaire), à l'orientation près — sert à convertir une distance monde face par face ; le sens vient de la face cliquée.
 */
export function normaleMonde(ctx: ContexteOutil, nLocale: Vec3): Vec3 {
  if (ctx.dans === undefined) return normalize(nLocale);
  const cx = vecteurLocal(ctx, v3(1, 0, 0));
  const cy = vecteurLocal(ctx, v3(0, 1, 0));
  const cz = vecteurLocal(ctx, v3(0, 0, 1));
  return normalize(v3(dot(cx, nLocale), dot(cy, nLocale), dot(cz, nLocale)));
}

/**
 * Revue de #134 : la même distance monde `|d|` pour plusieurs faces du contexte d'édition, exprimée le long de la normale
 * locale de chacune, du côté `signe` (±1) de cette normale — refus nommé dès qu'une face ne garde pas sa normale (échelle
 * non uniforme). À la racine : `signe · |d|` pour toutes.
 */
export function distancesLocales(ctx: ContexteOutil, faces: readonly Id[], signe: number, d: number): number[] {
  const c = contexte(ctx.modele, ctx.dans);
  return faces.map((id) => {
    const f = c.faces[id];
    if (!f) throw erreurPlanche("EX_SOURCE_INVALID", `Face inconnue : ${id}`);
    return (signe < 0 ? -1 : 1) * Math.abs(distanceLocale(ctx, normaleMonde(ctx, f.normale), f.normale, Math.abs(d)));
  });
}

/** Lot L19 : facteur d'échelle du contexte dans un plan (normale monde `n`), ou refus si l'échelle y est non uniforme. */
export function echelleDansPlan(ctx: ContexteOutil, n: Vec3): number {
  if (ctx.dans === undefined) return 1;
  const a = Math.abs(n.x) < 0.9 ? v3(1, 0, 0) : v3(0, 1, 0);
  const u = normalize(cross(n, a));
  const w = normalize(cross(n, u));
  const U = vecteurLocal(ctx, u);
  const W = vecteurLocal(ctx, w);
  if (Math.abs(len(U) - len(W)) > 1e-9 * Math.max(len(U), 1) || Math.abs(dot(U, W)) > 1e-9 * Math.max(len(U) * len(W), 1)) {
    throw erreurPlanche("EX_CONTEXT_TRANSFORM_UNSUPPORTED", ERREUR_CONTEXTE_DEFORME);
  }
  return len(U);
}

/** Sommet du contexte d'édition situé en `p` (monde), s'il existe. */
export function sommetEn(ctx: ContexteOutil, p: Vec3): Id | undefined {
  const L = versContexteEdition(ctx);
  const q = L(p);
  return Object.values(contexte(ctx.modele, ctx.dans).sommets).find((s) => egal(s.position, q))?.id;
}

/** Ids créés par une opération que la sélection de l'interface sait surligner (arêtes, faces, occurrences). */
export const idsSelectionnables = (crees: readonly Id[]): Id[] => crees.filter((id) => /^[afo]/.test(id));

// ————————————————————————————————————————————————————————————— Boîte englobante

export interface Boite {
  readonly min: Vec3;
  readonly max: Vec3;
  readonly centre: Vec3;
}

/**
 * Points monde (extrémités d'arêtes, sommets de faces) des entités ou des occurrences choisies dans le groupe ouvert, lui
 * seul : les autres copies d'un même composant portent les mêmes identifiants.
 */
export function pointsDe(ctx: Pick<ContexteOutil, "modele" | "dans" | "chemin">, ids: readonly Id[]): Vec3[] {
  const chemin = cheminContexte(ctx);
  const set = new Set(ids);
  const r: Vec3[] = [];
  for (const el of scene(ctx.modele)) {
    if (chemin.some((id, k) => el.chemin[k] !== id)) continue;
    if (!set.has(el.id) && !el.chemin.some((x) => set.has(x))) continue;
    if (el.genre === "arete") r.push(el.a, el.b);
    else r.push(...el.exterieur);
  }
  return r;
}

export function boiteDe(points: readonly Vec3[]): Boite | null {
  if (points.length === 0) return null;
  let min = points[0] as Vec3;
  let max = points[0] as Vec3;
  for (const p of points) {
    min = v3(Math.min(min.x, p.x), Math.min(min.y, p.y), Math.min(min.z, p.z));
    max = v3(Math.max(max.x, p.x), Math.max(max.y, p.y), Math.max(max.z, p.z));
  }
  return { min, max, centre: v3((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2) };
}

/** Centre du choix dans le contexte d'édition exact : deux occurrences partagées peuvent porter les mêmes IDs locaux. */
export function centreSelectionRejouable(ctx: ContexteOutil, ids: readonly Id[]): Vec3 | null {
  if (!ids.length) return null;
  // Le témoin ne doit jamais empêcher l'opération validée, même si le repère n'est plus calculable.
  try {
    const c = contexte(ctx.modele, ctx.dans);
    const points: Vec3[] = [];
    const sommetsOcc = (q: Contexte, W: Matrice4, profondeur: number): void => {
      if (profondeur > 60) throw new RangeError("Sélection trop imbriquée.");
      for (const v of Object.values(q.sommets)) points.push(appliquer(W, v.position));
      for (const o of Object.values(q.occurrences)) {
        const d = ctx.modele.definitions[o.definition];
        if (d) sommetsOcc(d.contenu, composer(W, o.transformation), profondeur + 1);
      }
    };
    const extremites = (id: Id): void => {
      const a = c.aretes[id];
      if (!a) return;
      if (c.sommets[a.a]) points.push(c.sommets[a.a]!.position);
      if (c.sommets[a.b]) points.push(c.sommets[a.b]!.position);
    };
    for (const id of new Set(ids)) {
      const v = c.sommets[id], f = c.faces[id], o = c.occurrences[id], courbe = c.courbes[id];
      if (v) points.push(v.position);
      else if (f) for (const p of positionsFace(c, f).exterieur) points.push(p);
      else if (o) {
        const d = ctx.modele.definitions[o.definition];
        if (d) sommetsOcc(d.contenu, o.transformation, 0);
      } else if (courbe) {
        for (const a of courbe.aretes) extremites(a);
      } else extremites(id);
    }
    return boiteDe(points)?.centre ?? null;
  } catch {
    return null;
  }
}

/** Les 12 arêtes de la boîte (polylignes de 2 points). */
export function filaireBoite(b: Boite): Vec3[][] {
  const c = (i: number, j: number, k: number): Vec3 => v3(i ? b.max.x : b.min.x, j ? b.max.y : b.min.y, k ? b.max.z : b.min.z);
  const r: Vec3[][] = [];
  for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) r.push([c(0, j, k), c(1, j, k)]);
  for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) r.push([c(i, 0, k), c(i, 1, k)]);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) r.push([c(i, j, 0), c(i, j, 1)]);
  return r;
}

// ————————————————————————————————————————————————————————————— Axes propres d'un objet

export type AxesPropres = Readonly<Record<"x" | "y" | "z", Vec3>>;
/** Lot L18 : axes monde propres d'un seul groupe ou composant sélectionné, sinon `null`. */
export function axesObjet(ctx: ContexteOutil, ids: readonly Id[]): AxesPropres | null {
  if (ids.length !== 1 || !(ids[0] as Id).startsWith("o")) return null;
  return axesDe(matriceChemin(ctx.modele, [...cheminContexte(ctx), ids[0] as Id]));
}
/** Axes monde (unitaires) d'une transformation, ou `null` si l'un d'eux est écrasé. */
export function axesDe(M: Matrice4 | null): AxesPropres | null {
  if (!M) return null;
  const o = appliquer(M, v3(0, 0, 0));
  const axe = (v: Vec3): Vec3 => normalize(sub(appliquer(M, v), o));
  const r = { x: axe(v3(1, 0, 0)), y: axe(v3(0, 1, 0)), z: axe(v3(0, 0, 1)) };
  return len(r.x) > 0.5 && len(r.y) > 0.5 && len(r.z) > 0.5 ? r : null;
}

/** Passage du repère d'axes unitaires `a` (origine du monde) vers le monde ; les longueurs restent en mètres le long des axes. */
export const matriceAxes = (a: AxesPropres): Matrice4 => [a.x.x, a.y.x, a.z.x, 0, a.x.y, a.y.y, a.z.y, 0, a.x.z, a.y.z, a.z.z, 0, 0, 0, 0, 1];

/** Repère propre d'un objet du contexte `dans` : axes unitaires, depuis le centre de sa boîte (gestes rejouables). */
export function repereObjet(m: Modele, dans: Id | undefined, id: Id): { readonly versContexte: (v: Vec3) => Vec3; readonly versObjet: (p: Vec3) => Vec3 } | null {
  const o = contexte(m, dans).occurrences[id], axes = axesDe(o?.transformation ?? null), b = o && boiteDefinition(m, o.definition);
  if (!o || !axes || !b) return null;
  const F = matriceAxes(axes), I = inverserMatrice(F), centre = appliquer(o.transformation, scale(add(b.min, b.max), 0.5));
  return I && { versContexte: (v) => add(centre, appliquer(F, v)), versObjet: (p) => appliquer(I, sub(p, centre)) };
}

// ————————————————————————————————————————————————————————————— Verrous par flèches

export const axeDeToucheFleche = (t: Touche): "x" | "y" | "z" | null =>
  t === "FlecheDroite" ? "x" : t === "FlecheGauche" ? "y" : t === "FlecheHaut" ? "z" : null;

export const VECTEUR_AXE: Readonly<Record<"x" | "y" | "z", Vec3>> = { x: v3(1, 0, 0), y: v3(0, 1, 0), z: v3(0, 0, 1) };

export interface VerrouFleche {
  readonly touche: Touche;
  readonly verrou: Verrou;
}

/** Dernière arête survolée (référence de ↓) tirée d'une inférence. */
export function reference(
  ancienne: { readonly a: Vec3; readonly b: Vec3 } | null,
  i: Inference,
  ctx: ContexteOutil,
): { readonly a: Vec3; readonly b: Vec3 } | null {
  if (i.entite === undefined || !["extremite", "milieu", "sur-arete"].includes(i.type)) return ancienne;
  const a = geometrieVisible(ctx.modele, etatOutil(ctx)).aretes.find((x) => x.id === i.entite);
  return a ? { a: a.a, b: a.b } : ancienne;
}

// ————————————————————————————————————————————————————————————— Vue

export interface ArgsVue {
  readonly consigne: string;
  readonly mesures: VueOutil["mesures"];
  readonly inference?: Inference | null;
  readonly apercu?: Apercu;
  readonly ctx: ContexteOutil;
  readonly survol?: readonly string[];
  readonly selection?: readonly string[];
  readonly erreur?: string | null;
}

export function vueModif(a: ArgsVue): VueOutil {
  return {
    consigne: a.consigne,
    mesures: a.mesures,
    inference: a.inference ?? null,
    apercu: a.apercu ?? APERCU_VIDE,
    selection: a.selection ?? a.ctx.selection,
    survol: a.survol ?? [],
    erreur: a.erreur ?? null,
  };
}

export const saisieDe = (attendu: ContexteSaisie["attendu"], ctx: ContexteOutil): ContexteSaisie => ({ ...saisieDuProjet(ctx.modele), attendu, separateurDecimal: ctx.separateurDecimal, ...(ctx.repere ? { repere: ctx.repere } : {}) });

/** Contour d'un polygone (fermé) et segments reliant deux contours : aperçu d'une extrusion. */
export function apercuPrisme(contour: readonly Vec3[], dep: Vec3): Apercu {
  const haut = contour.map((p) => add(p, dep));
  const lignes: Vec3[][] = [[...haut, haut[0] as Vec3]];
  for (let i = 0; i < contour.length; i++) lignes.push([contour[i] as Vec3, haut[i] as Vec3]);
  return { lignes, faces: [haut] };
}

export type { Contexte };
