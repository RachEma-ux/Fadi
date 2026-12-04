/**
 * F02, lot 6 « Plier » (point 89 validé le 30 novembre 2026) — logique pure.
 *
 * Un seul outil à trois modes : **par angle** (défaut ; le rayon est déduit), **par rayon** (l'angle est déduit) et **le
 * long d'une courbe**. L'objet entier se cintre sur sa longueur (l'axe le plus long de sa boîte, hors charnière), la
 * longueur développée étant conservée sur la fibre neutre (milieu de l'épaisseur). Charnière par défaut : l'axe moyen de
 * la boîte ; le pli va vers le troisième axe (sens positif pour un angle positif). Le bout de départ (bas de la boîte le
 * long de la longueur) reste fixe ; un point fixe cliqué près de l'autre bout part de lui. Le long d'une courbe, l'axe long
 * de l'objet se pose sur la courbe depuis son début, la courbe donnant le plan de pliage ; une courbe plus courte que
 * l'objet est refusée. Les faces longues sont redécoupées en segments (12 par défaut, de 1 à 512) dont les arêtes de coupe
 * sont adoucies (socle de Déformer), puis les sommets se déplacent par le socle d'Étirer (géométrie libre, groupes,
 * composants : toutes les occurrences d'une définition). Refus motivés, rien n'est modifié.
 */
import type { Id, Modele, Resultat } from "./geometrie-libre.js";
import type { CheminCopie } from "./copier-chemin-f02.js";
import { type AxeDeformer, trancher } from "./deformer-f02.js";
import { type RegleEtirement, boiteSelection, etirer } from "./etirer-f02.js";
import { type Vec3, add, cross, dist, dot, len, normalize, scale, sub, tourner, v3 } from "./vecteur.js";

export type ModePlier = "angle" | "rayon" | "courbe";
export const MODES_PLIER: readonly ModePlier[] = ["angle", "rayon", "courbe"];
/** Segments par défaut : ceux de Suivez-moi et de Déformer. */
export const SEGMENTS_PLIER = 12;

export interface ReglagesPlier {
  readonly mode: ModePlier;
  /** Par angle : degrés (signe : sens du pli) ; par rayon : mètres sur la fibre neutre ; le long d'une courbe : ignorée. */
  readonly valeur: number;
  /** Charnière ; défaut : l'axe moyen de la boîte de la sélection. */
  readonly charniere?: AxeDeformer;
  readonly segments: number;
  /** Point fixe (contexte d'édition) ; défaut : le bout de départ (bas de la boîte le long de la longueur). */
  readonly pointFixe?: Vec3;
  /** Le long d'une courbe : la courbe (contexte d'édition), parcourue depuis son début. */
  readonly courbe?: CheminCopie;
  /** Le long d'une courbe : partir de la fin de la courbe. */
  readonly depuisFin?: boolean;
}

export class ErreurPlier extends Error {}

const f2 = (x: number, sep: "." | ",") => x.toFixed(2).replace(".", sep);
const f1 = (x: number, sep: "." | ",") => x.toFixed(1).replace(".", sep);
export const ERREUR_PLIER_RIEN = "Plier : sélectionnez d'abord le groupe ou le composant à plier.";
export const ERREUR_PLIER_LONGUEUR = "Plier : l'objet n'a pas de longueur à cintrer.";
export const ERREUR_PLIER_SEGMENTS = "Plier : les segments sont un nombre entier de 1 à 512.";
export const ERREUR_PLIER_VALEUR = "Plier : tapez une valeur (angle en °, rayon en m).";
export const ERREUR_PLIER_NUL = "Plier : cette valeur ne change rien à l'objet.";
export const ERREUR_PLIER_ANGLE = "Plier : l'angle est compris entre -360° et 360°.";
export const ERREUR_PLIER_RAYON = (rayon: number, demi: number, sep: "." | "," = ",") =>
  `Plier : un rayon de ${f2(Math.abs(rayon), sep)} m est plus petit que la demi-épaisseur (${f2(demi, sep)} m) : la face intérieure se retournerait. Tapez un rayon plus grand.`;
export const ERREUR_PLIER_TOUR = (longueur: number, rayon: number, angle: number, sep: "." | "," = ",") =>
  `Plier : ${f2(longueur, sep)} m sur un rayon de ${f2(Math.abs(rayon), sep)} m dépasse un tour (${f1(Math.abs(angle), sep)}°). Tapez un rayon plus grand.`;
export const ERREUR_PLIER_SANS_COURBE = "Plier : cliquez la courbe à suivre (une arête de sa chaîne continue).";
export const ERREUR_PLIER_COURBE_COURTE = (courbe: number, objet: number, sep: "." | "," = ",") =>
  `Plier : la courbe (${f2(courbe, sep)} m) est plus courte que l'objet (${f2(objet, sep)} m). Choisissez une courbe plus longue, ou pliez par angle.`;
export const ERREUR_PLIER_COURBE_PLANE = "Plier : la courbe n'est pas plane. Choisissez une courbe tracée dans un plan.";

const AXES: Readonly<Record<AxeDeformer, Vec3>> = { x: v3(1, 0, 0), y: v3(0, 1, 0), z: v3(0, 0, 1) };
const TOUS: readonly AxeDeformer[] = ["x", "y", "z"];

/** Repère du pliage : longueur (orientée depuis le bout fixe), charnière, sens du pli ; fibre neutre et bout fixe. */
export interface GeometriePliage {
  readonly longueurAxe: AxeDeformer;
  readonly charniere: AxeDeformer;
  readonly pliAxe: AxeDeformer;
  /** Direction de la longueur, du bout fixe vers l'autre (±1 sur l'axe). */
  readonly L: Vec3;
  readonly C: Vec3;
  readonly D: Vec3;
  /** Centre de la section au bout fixe, sur la fibre neutre. */
  readonly origine: Vec3;
  readonly longueur: number;
  /** Demi-épaisseur le long du sens du pli. */
  readonly demiEpaisseur: number;
  /** Demi-largeur le long de la charnière. */
  readonly demiLargeur: number;
}

/** Charnière par défaut : l'axe moyen de la boîte (le vert à égalité). */
export function charniereParDefaut(m: Modele, selection: readonly Id[], dans?: Id): AxeDeformer {
  const b = boiteSelection(m, selection, dans !== undefined ? { dans } : {});
  if (!b) return "y";
  const d = sub(b.max, b.min);
  const tri = [...TOUS].sort((p, q) => d[q] - d[p] || TOUS.indexOf(p) - TOUS.indexOf(q));
  return tri[1]!;
}

export function geometriePliage(m: Modele, selection: readonly Id[], r: Pick<ReglagesPlier, "charniere" | "pointFixe">, dans?: Id): GeometriePliage {
  const b = boiteSelection(m, selection, dans !== undefined ? { dans } : {});
  if (!b) throw new ErreurPlier(ERREUR_PLIER_RIEN);
  const d = sub(b.max, b.min);
  const charniere = r.charniere ?? charniereParDefaut(m, selection, dans);
  const autres = TOUS.filter((a) => a !== charniere);
  const longueurAxe = d[autres[0]!] >= d[autres[1]!] ? autres[0]! : autres[1]!;
  const pliAxe = autres.find((a) => a !== longueurAxe)!;
  const longueur = d[longueurAxe];
  if (longueur < 1e-9) throw new ErreurPlier(ERREUR_PLIER_LONGUEUR);
  const lo = b.min[longueurAxe];
  const hi = b.max[longueurAxe];
  const depuisHaut = r.pointFixe ? Math.abs(r.pointFixe[longueurAxe] - hi) < Math.abs(r.pointFixe[longueurAxe] - lo) : false;
  const L = scale(AXES[longueurAxe], depuisHaut ? -1 : 1);
  const centre = scale(add(b.min, b.max), 0.5);
  const origine = { ...centre, [longueurAxe]: depuisHaut ? hi : lo } as Vec3;
  return { longueurAxe, charniere, pliAxe, L, C: AXES[charniere], D: AXES[pliAxe], origine, longueur, demiEpaisseur: d[pliAxe] / 2, demiLargeur: d[charniere] / 2 };
}

/** Angle (degrés) du pliage par angle ou par rayon (angle = longueur / rayon). */
export function anglePliage(g: GeometriePliage, r: Pick<ReglagesPlier, "mode" | "valeur">): number {
  return r.mode === "rayon" ? ((g.longueur / r.valeur) * 180) / Math.PI : r.valeur;
}

/** Coordonnées d'un point dans le repère du pliage : abscisse depuis le bout fixe, écarts à la fibre neutre. */
const coordonnees = (g: GeometriePliage, p: Vec3) => {
  const q = sub(p, g.origine);
  return { s: Math.min(g.longueur, Math.max(0, dot(q, g.L))), c: dot(q, g.C), h: dot(q, g.D) };
};

/** Pliage par angle (fraction `t` de l'angle) : chaque section tourne autour de la charnière, fibre neutre conservée. */
function cintrer(g: GeometriePliage, angleDeg: number, t: number): (p: Vec3) => Vec3 {
  const theta = ((angleDeg * Math.PI) / 180) * t;
  return (p) => {
    if (Math.abs(theta) < 1e-12) return p;
    const { s, c, h } = coordonnees(g, p);
    const R = g.longueur / theta;
    const a = s / R;
    // Centre du cintrage à R le long de D depuis le bout fixe : la section à l'abscisse s a tourné de s / R ; un point à
    // l'écart h de la fibre neutre est sur le rayon R - h (pli vers +D pour un angle positif).
    return add(add(g.origine, add(scale(g.L, (R - h) * Math.sin(a)), scale(g.D, R - (R - h) * Math.cos(a)))), scale(g.C, c));
  };
}

/** Courbe polyligne : longueur, point et tangente à l'abscisse `s`. */
interface Polyligne {
  readonly points: readonly Vec3[];
  readonly cumul: readonly number[];
  readonly longueur: number;
}
function polyligne(c: CheminCopie, depuisFin: boolean): Polyligne {
  const pts0 = c.ferme ? [...c.points, c.points[0]!] : [...c.points];
  const points = depuisFin ? [...pts0].reverse() : pts0;
  const cumul = [0];
  for (let i = 1; i < points.length; i++) cumul.push(cumul[i - 1]! + dist(points[i - 1]!, points[i]!));
  return { points, cumul, longueur: cumul[cumul.length - 1]! };
}
function surPolyligne(pl: Polyligne, s: number): { point: Vec3; tangente: Vec3 } {
  const n = pl.points.length;
  let i = 1;
  while (i < n - 1 && pl.cumul[i]! < s - 1e-9) i++;
  const a = pl.points[i - 1]!;
  const b = pl.points[i]!;
  const l = pl.cumul[i]! - pl.cumul[i - 1]!;
  const t = l < 1e-12 ? 0 : (s - pl.cumul[i - 1]!) / l;
  const point = add(a, scale(sub(b, a), Math.min(1, Math.max(0, t))));
  let tangente = normalize(sub(b, a));
  // À un sommet intérieur de la courbe, la tangente est la bissectrice des deux segments.
  if (Math.abs(s - pl.cumul[i]!) < 1e-9 && i < n - 1) tangente = normalize(add(tangente, normalize(sub(pl.points[i + 1]!, b))));
  else if (Math.abs(s - pl.cumul[i - 1]!) < 1e-9 && i > 1) tangente = normalize(add(tangente, normalize(sub(a, pl.points[i - 2]!))));
  return { point, tangente };
}
/** Normale du plan de la courbe (null : droite) ; refus si la courbe n'est pas plane. */
function planCourbe(pl: Polyligne): Vec3 | null {
  // Le plus grand produit vectoriel de deux segments consécutifs donne le plan (une somme s'annulerait sur une courbe en S,
  // relecture Codex #668) ; tous les points sont ensuite contrôlés contre lui.
  let n = v3(0, 0, 0);
  for (let i = 1; i + 1 < pl.points.length; i++) {
    const k = cross(sub(pl.points[i]!, pl.points[i - 1]!), sub(pl.points[i + 1]!, pl.points[i]!));
    if (len(k) > len(n)) n = k;
  }
  if (len(n) < 1e-9) return null;
  n = normalize(n);
  const o = pl.points[0]!;
  if (pl.points.some((p) => Math.abs(dot(sub(p, o), n)) > 1e-6)) throw new ErreurPlier(ERREUR_PLIER_COURBE_PLANE);
  return n;
}

/** Placement le long d'une courbe (fraction `t` : rotations et translations partielles), et l'angle total le plus grand. */
function surCourbe(g: GeometriePliage, pl: Polyligne): { regle: (t: number) => (p: Vec3) => Vec3; angleMax: number } {
  const t0 = surPolyligne(pl, 0).tangente;
  let N = planCourbe(pl);
  if (!N) {
    // Courbe droite : le sens du pli de l'objet, rendu perpendiculaire à la courbe.
    const d = sub(g.D, scale(t0, dot(g.D, t0)));
    N = len(d) > 1e-6 ? normalize(d) : normalize(cross(t0, Math.abs(t0.z) < 0.9 ? v3(0, 0, 1) : v3(1, 0, 0)));
  }
  // L'axe de l'objet le plus proche de la normale du plan de la courbe va sur elle (sens conservé) ; l'autre reste dans le plan.
  const An = Math.abs(dot(g.D, N)) >= Math.abs(dot(g.C, N)) - 1e-9 ? g.D : g.C;
  const Nb = dot(An, N) >= 0 ? N : scale(N, -1);
  const angle = (u: Vec3, w: Vec3) => Math.acos(Math.max(-1, Math.min(1, dot(normalize(u), normalize(w)))));
  const cadre = (s: number) => {
    const { point, tangente } = surPolyligne(pl, s);
    // Première rotation : la longueur sur la tangente ; seconde, autour de la tangente : An sur Nb.
    let axe1 = cross(g.L, tangente);
    const a1 = angle(g.L, tangente);
    if (len(axe1) < 1e-9) axe1 = An;
    axe1 = normalize(axe1);
    const An1 = a1 < 1e-12 ? An : tourner(An, v3(0, 0, 0), axe1, a1);
    const signe = dot(cross(An1, Nb), tangente) >= 0 ? 1 : -1;
    const a2 = angle(An1, Nb) * signe;
    return { point, tangente, axe1, a1, a2 };
  };
  let angleMax = 0;
  for (let i = 0; i <= 64; i++) {
    const k = cadre((g.longueur * i) / 64);
    angleMax = Math.max(angleMax, Math.abs(k.a1) + Math.abs(k.a2));
  }
  // Fibre neutre au pas `t` : intégrale des tangentes tournées (même rotation que les sections), depuis le départ déplacé
  // en ligne droite ; l'écart d'échantillonnage est rattrapé linéairement en `t`. Une interpolation linéaire des positions
  // écraserait l'axe à mi-course quand la courbe part à rebours de l'objet (relecture Codex #668).
  const ECHANTILLONS = 256;
  const tangente = (k: ReturnType<typeof cadre>, t: number) => (k.a1 < 1e-12 ? g.L : tourner(g.L, v3(0, 0, 0), k.axe1, k.a1 * t));
  const echantillons = Array.from({ length: ECHANTILLONS + 1 }, (_, i) => cadre((g.longueur * i) / ECHANTILLONS));
  const integrale = (t: number): Vec3[] => {
    const pas = g.longueur / ECHANTILLONS;
    const fibre = [add(g.origine, scale(sub(echantillons[0]!.point, g.origine), t))];
    for (let i = 1; i <= ECHANTILLONS; i++) fibre.push(add(fibre[i - 1]!, scale(add(tangente(echantillons[i - 1]!, t), tangente(echantillons[i]!, t)), pas / 2)));
    return fibre;
  };
  const surFibre = (fibre: readonly Vec3[], s: number): Vec3 => {
    const x = Math.min(ECHANTILLONS, Math.max(0, (s / g.longueur) * ECHANTILLONS));
    const i = Math.min(ECHANTILLONS - 1, Math.floor(x));
    return add(fibre[i]!, scale(sub(fibre[i + 1]!, fibre[i]!), x - i));
  };
  const fibreFinale = integrale(1);
  const regle = (t: number) => {
    const fibre = integrale(t);
    return (p: Vec3) => {
      const { s, c, h } = coordonnees(g, p);
      const k = cadre(s);
      const centre = add(surFibre(fibre, s), scale(sub(k.point, surFibre(fibreFinale, s)), t));
      const ecart = add(scale(g.C, c), scale(g.D, h));
      const r1 = k.a1 < 1e-12 ? ecart : tourner(ecart, v3(0, 0, 0), k.axe1, k.a1 * t);
      const axe2 = k.a1 < 1e-12 ? g.L : tourner(g.L, v3(0, 0, 0), k.axe1, k.a1 * t);
      const r2 = Math.abs(k.a2) < 1e-12 ? r1 : tourner(r1, v3(0, 0, 0), normalize(axe2), k.a2 * t);
      return add(centre, r2);
    };
  };
  return { regle, angleMax };
}

/** Valide les réglages (refus motivés) et rend l'angle total (degrés) d'un pliage par angle ou par rayon. */
export function validerPlier(g: GeometriePliage, r: ReglagesPlier, sep: "." | "," = ","): number | null {
  if (!Number.isInteger(r.segments) || r.segments < 1 || r.segments > 512) throw new ErreurPlier(ERREUR_PLIER_SEGMENTS);
  if (r.mode === "courbe") {
    if (!r.courbe) throw new ErreurPlier(ERREUR_PLIER_SANS_COURBE);
    const pl = polyligne(r.courbe, !!r.depuisFin);
    if (pl.longueur < g.longueur - 1e-9) throw new ErreurPlier(ERREUR_PLIER_COURBE_COURTE(pl.longueur, g.longueur, sep));
    planCourbe(pl);
    return null;
  }
  if (!Number.isFinite(r.valeur)) throw new ErreurPlier(ERREUR_PLIER_VALEUR);
  if (r.mode === "angle") {
    if (Math.abs(r.valeur) < 1e-12) throw new ErreurPlier(ERREUR_PLIER_NUL);
    if (Math.abs(r.valeur) > 360 + 1e-9) throw new ErreurPlier(ERREUR_PLIER_ANGLE);
    const rayon = g.longueur / ((r.valeur * Math.PI) / 180);
    if (Math.abs(rayon) <= g.demiEpaisseur + 1e-9) throw new ErreurPlier(ERREUR_PLIER_RAYON(rayon, g.demiEpaisseur, sep));
    return r.valeur;
  }
  if (Math.abs(r.valeur) <= g.demiEpaisseur + 1e-9) throw new ErreurPlier(ERREUR_PLIER_RAYON(r.valeur, g.demiEpaisseur, sep));
  const angle = anglePliage(g, r);
  if (Math.abs(angle) > 360 + 1e-9) throw new ErreurPlier(ERREUR_PLIER_TOUR(g.longueur, r.valeur, angle, sep));
  return angle;
}

export interface BilanPlier {
  readonly angle: number | null;
  readonly rayon: number | null;
  readonly longueur: number;
  readonly courbe: number | null;
  readonly segments: number;
  readonly sommets: number;
  readonly pliees: number;
  readonly composantPartage: boolean;
  /** Faces longues redécoupées (chacune en `segments` morceaux) ; `null` sans coupe (un seul segment). */
  readonly longues: number | null;
}

const toutesLesFaces = (m: Modele) => Object.keys(m.racine.faces).length + Object.values(m.definitions).reduce((n, d) => n + Object.keys(d.contenu.faces).length, 0);

const cle = (p: Vec3) => `${Math.round(p.x * 1e6)}|${Math.round(p.y * 1e6)}|${Math.round(p.z * 1e6)}`;

/** Plie la sélection du contexte d'édition `dans`, en un pas. Lève `ErreurPlier` (refus motivé). */
export function plier(m: Modele, selection: readonly Id[], r: ReglagesPlier, o: { readonly dans?: Id; readonly separateurDecimal?: "." | "," } = {}): Resultat & { extra: BilanPlier } {
  if (!selection.length) throw new ErreurPlier(ERREUR_PLIER_RIEN);
  const g = geometriePliage(m, selection, r, o.dans);
  const angle = validerPlier(g, r, o.separateurDecimal ?? ",");
  const lo = g.origine[g.longueurAxe];
  const signe = g.L[g.longueurAxe];
  const plans = Array.from({ length: r.segments - 1 }, (_, i) => lo + (signe * (g.longueur * (i + 1))) / r.segments);
  const dans = o.dans !== undefined ? { dans: o.dans } : {};
  const t = trancher(m, selection, g.longueurAxe, plans, o.dans);
  // La forme finale est atteinte par pas de 45° au plus, pour que chaque facette garde son sens (contrôle de pli d'Étirer) :
  // chaque pas part des positions d'origine, retrouvées par la position atteinte au pas précédent.
  let famille: (t: number) => (p: Vec3) => Vec3;
  let angleMax: number;
  let courbe: number | null = null;
  if (r.mode === "courbe") {
    const pl = polyligne(r.courbe!, !!r.depuisFin);
    courbe = pl.longueur;
    const k = surCourbe(g, pl);
    famille = k.regle;
    angleMax = (k.angleMax * 180) / Math.PI;
  } else {
    famille = (f) => cintrer(g, angle!, f);
    angleMax = Math.abs(angle!);
  }
  const pas = Math.max(1, Math.ceil(angleMax / 45 - 1e-9));
  let m2 = t.modele;
  let origines = new Map<string, Vec3>();
  let pliees = 0;
  let res: ReturnType<typeof etirer> | null = null;
  const rapport = { crees: [] as Id[], supprimes: [] as Id[], modifies: [] as Id[] };
  for (let k = 1; k <= pas; k++) {
    const F = famille(k / pas);
    const suivantes = new Map<string, Vec3>();
    const precedentes = origines;
    const premier = k === 1;
    const origine = (q: Vec3): Vec3 | null => (premier ? q : (precedentes.get(cle(q)) ?? null));
    const regle: RegleEtirement = {
      appliquer: (q) => {
        const p0 = origine(q);
        if (!p0) return q;
        const p1 = F(p0);
        suivantes.set(cle(p1), p0);
        return p1;
      },
      genre: (q) => {
        const p0 = origine(q);
        return p0 && dist(F(p0), q) > 1e-12 ? "etire" : "fixe";
      },
    };
    res = etirer(m2, t.selection, regle, dans);
    m2 = res.modele;
    origines = suivantes;
    pliees += res.extra.pliees;
    rapport.crees.push(...res.rapport.crees);
    rapport.modifies.push(...res.rapport.modifies);
  }
  const fin = res as ReturnType<typeof etirer>;
  return {
    modele: m2,
    rapport,
    extra: {
      angle,
      rayon: angle === null ? null : g.longueur / ((angle * Math.PI) / 180),
      longueur: g.longueur,
      courbe,
      segments: r.segments,
      sommets: fin.extra.etires,
      pliees,
      composantPartage: fin.extra.composantPartage,
      longues: r.segments > 1 ? Math.round((toutesLesFaces(t.modele) - toutesLesFaces(m)) / (r.segments - 1)) : null,
    },
  };
}
