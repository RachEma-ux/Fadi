/**
 * Rampe par tronçons, pente saisie, paliers (famille F07, lot 3 ; maquettes `analyses/familles/F07-Architecture/maquettes/
 * f07-lot3a-trace.png` et `f07-lot3b-rouverte.png`, point 94 validé le 04.12.2026). Pur : ni React, ni DOM.
 *
 * Une rampe (`annotations.rampes`, préfixe « r », repère R1, R2… dans l'ordre de pose) monte du sol fini d'un niveau de
 * départ au sol fini d'un niveau d'arrivée. Le dénivelé est lu sur les niveaux, jamais saisi : sans sol fini, la rampe
 * n'est pas posée (« non évalué »). Largeur, pente, longueur de palier et épaisseur viennent de l'utilisateur ; Fadi n'a
 * aucune pente maximale ni longueur de palier en dur : le contrôle reste « non évalué » tant qu'aucune table sourcée n'est
 * chargée.
 *
 * Tracé (axe de la rampe, en plan) : le premier point est le départ, chaque point suivant la fin d'un tronçon. Entre deux
 * tronçons, un palier plat de la longueur saisie prolonge le tronçon précédent dans sa direction ; le tronçon suivant part
 * du palier, tout droit ou à angle droit (à gauche ou à droite : dans ce lot, pas d'autre angle ni de demi-tour). Le dernier
 * tronçon ne garde que sa direction : sa longueur est calculée pour arriver exactement au niveau d'arrivée. Chaque tronçon
 * et chaque palier est un prisme (dessus incliné ou plat, épaisseur verticale) ; le tout est un groupe ordinaire de la
 * racine, rattaché au niveau de départ ; un groupe modifié à la main n'est plus régénéré (signature, comme les murs).
 */
import { hauteurAFranchir, niveauFini } from "./escaliers.js";
import { type FacesPolygonales, type Id, type Modele, creerGroupeDepuisFaces, effacerEntites, modifierAnnotations, rattacherOccurrencesNiveau } from "./geometrie-libre.js";
import { reprendreAttributs, signatureGroupe } from "./murs.js";
import type { Vec3 } from "./vecteur.js";

export interface ParametresRampe {
  /** Niveau de départ (sol fini). */
  readonly depart: Id;
  /** Niveau d'arrivée (sol fini), plus haut que le départ. */
  readonly arrivee: Id;
  /** Largeur de la rampe et des paliers (m). */
  readonly largeur: number;
  /** Pente de chaque tronçon (rapport : 0,05 pour 5 %). */
  readonly pente: number;
  /** Longueur de chaque palier, dans la direction du tronçon qu'il prolonge (m). */
  readonly palier: number;
  /** Épaisseur verticale sous le dessus (m). */
  readonly epaisseur: number;
}

export interface Rampe extends ParametresRampe {
  readonly id: Id;
  /** Axe en plan : départ, puis fin de chaque tronçon (le dernier donne la direction du dernier tronçon). */
  readonly points: readonly Vec3[];
  readonly occurrence: Id;
  readonly signature: string;
}

export type ErreurRampe =
  | "largeur"
  | "pente"
  | "palier"
  | "epaisseur"
  | "niveaux"
  | "non-evaluee"
  | "chemin"
  | "angle"
  | "trop-haut"
  | "construction"
  | "absent";
export type ResultatRampe = { readonly ok: true; readonly modele: Modele; readonly id: Id } | { readonly ok: false; readonly erreur: ErreurRampe };

/** Nombre maximal de tronçons d'une rampe. */
export const MAX_TRONCONS_RAMPE = 100;
/** Longueur minimale d'un tronçon (m) : en deçà, le clic est confondu avec le précédent. */
export const TRONCON_MIN = 1e-3;

const positif = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x > 0;
const EPS = 1e-6;

/** Première valeur non valable (hors niveaux), ou `null`. Bornes géométriques seulement, aucune règle. */
export function erreurParametresRampe(p: Omit<ParametresRampe, "depart" | "arrivee">): ErreurRampe | null {
  if (!positif(p.largeur) || p.largeur > 50) return "largeur";
  if (!positif(p.pente) || p.pente > 1) return "pente";
  if (!positif(p.palier) || p.palier > 100) return "palier";
  if (!positif(p.epaisseur) || p.epaisseur > 5) return "epaisseur";
  return null;
}

type Plan = { readonly x: number; readonly y: number };
const norme = (v: Plan) => Math.hypot(v.x, v.y);
const unitaire = (v: Plan): Plan => {
  const l = norme(v);
  return { x: v.x / l, y: v.y / l };
};
const gauche = (u: Plan): Plan => ({ x: -u.y, y: u.x });
const plus = (a: Plan, u: Plan, s: number) => ({ x: a.x + u.x * s, y: a.y + u.y * s });

/** Morceau de rampe : tronçon (en pente) ou palier (plat), le long de l'axe de `debut` à `fin`. */
export interface MorceauRampe {
  readonly genre: "troncon" | "palier";
  /** Rang du tronçon ou du palier, à partir de 1 (T1, P1…). */
  readonly rang: number;
  readonly debut: Vec3;
  readonly fin: Vec3;
  /** Direction en plan, unitaire. */
  readonly u: Plan;
  /** Longueur en plan. */
  readonly longueur: number;
}

export interface CalculRampe {
  readonly morceaux: readonly MorceauRampe[];
  /** Points en plan rangés : départ, puis fin réelle de chaque tronçon (le dernier arrive au niveau). */
  readonly points: readonly Vec3[];
  readonly hauteur: number;
  /** Longueur en plan totale (tronçons et paliers). */
  readonly longueurPlan: number;
  /** Hauteur qui reste à monter au bout du dernier tronçon (0 à la pose ; en tracé, ce que les clics n'ont pas encore monté). */
  readonly reste: number;
}

/**
 * Direction du tronçon qui suit un palier, vers le point `c` : tout droit (`u`) ou à angle droit (gauche ou droite de `u`),
 * selon la composante la plus forte vue du pivot (axe du tronçon suivant sur le palier). Sert à l'outil (clic libre) ;
 * `calculRampe` exige des points déjà rangés.
 */
export function directionApresPalier(fin: Plan, u: Plan, palier: number, largeur: number, c: Plan): Plan {
  const o = plus(fin, u, palier - largeur / 2);
  const v = { x: c.x - o.x, y: c.y - o.y };
  const a = v.x * u.x + v.y * u.y;
  const n = gauche(u);
  const b = v.x * n.x + v.y * n.y;
  if (Math.abs(b) > a) return b >= 0 ? n : { x: -n.x, y: -n.y };
  return u;
}

/** Début (sur le palier) du tronçon qui suit un palier, dans la direction `d`. */
export function debutApresPalier(fin: Plan, u: Plan, palier: number, largeur: number, d: Plan): Plan {
  const droit = Math.abs(d.x * u.x + d.y * u.y - 1) <= EPS;
  return droit ? plus(fin, u, palier) : plus(plus(fin, u, palier - largeur / 2), d, largeur / 2);
}

/**
 * Range un point cliqué : fin du tronçon qui suit le dernier point posé (après un palier s'il y a déjà un tronçon), dans
 * la direction permise la plus proche ; sa longueur est la projection du clic. `null` si le tronçon serait trop court.
 */
/** Tronçon en plan : départ, direction unitaire, longueur. */
export interface TronconPlan {
  readonly debut: Plan;
  readonly u: Plan;
  readonly longueur: number;
}

/**
 * Tronçons en plan de points rangés (longueurs cliquées, sans altitude) ; `null` si un point n'est pas sur un axe permis
 * ou si un tronçon est trop court. La direction de chaque tronçon est celle de son axe réel (palier exclu).
 */
export function tronconsEnPlan(points: readonly Vec3[], p: Pick<ParametresRampe, "largeur" | "palier">): TronconPlan[] | null {
  if (points.length < 2) return null;
  const t: TronconPlan[] = [];
  for (let i = 1; i < points.length; i++) {
    const c = points[i]!;
    const prec = t[t.length - 1];
    let debut: Plan;
    let d: Plan;
    if (!prec) {
      debut = points[0]!;
      const v = { x: c.x - debut.x, y: c.y - debut.y };
      if (!(norme(v) > TRONCON_MIN)) return null;
      d = unitaire(v);
    } else {
      const fin = plus(prec.debut, prec.u, prec.longueur);
      d = directionApresPalier(fin, prec.u, p.palier, p.largeur, c);
      debut = debutApresPalier(fin, prec.u, p.palier, p.largeur, d);
      if (Math.abs((c.x - debut.x) * -d.y + (c.y - debut.y) * d.x) > 1e-4) return null;
    }
    const l = (c.x - debut.x) * d.x + (c.y - debut.y) * d.y;
    if (!(l > TRONCON_MIN)) return null;
    t.push({ debut, u: d, longueur: l });
  }
  return t;
}

/**
 * Points rangés recalculés pour une autre largeur ou un autre palier : chaque tronçon garde sa direction et sa longueur,
 * le départ de chacun suit le nouveau palier. Rend les points d'origine s'ils ne se lisent pas.
 */
export function reconstruirePoints(points: readonly Vec3[], avant: Pick<ParametresRampe, "largeur" | "palier">, apres: Pick<ParametresRampe, "largeur" | "palier">): Vec3[] {
  const t = tronconsEnPlan(points, avant);
  if (!t) return [...points];
  const z = points[0]!.z;
  const res: Vec3[] = [{ x: points[0]!.x, y: points[0]!.y, z }];
  let fin: Plan = points[0]!;
  let u: Plan | null = null;
  for (const tr of t) {
    const debut = u ? debutApresPalier(fin, u, apres.palier, apres.largeur, tr.u) : fin;
    fin = plus(debut, tr.u, tr.longueur);
    u = tr.u;
    res.push({ x: fin.x, y: fin.y, z });
  }
  return res;
}

export function rangerPoint(points: readonly Vec3[], p: Pick<ParametresRampe, "largeur" | "palier">, c: Vec3): Vec3 | null {
  if (points.length === 0) return c;
  const a = points[points.length - 1]!;
  if (points.length === 1) return Math.hypot(c.x - a.x, c.y - a.y) > TRONCON_MIN ? { x: c.x, y: c.y, z: a.z } : null;
  // Direction réelle du dernier tronçon (palier précédent exclu), pas celle des deux derniers points.
  const t = tronconsEnPlan(points, p);
  if (!t) return null;
  const u = t[t.length - 1]!.u;
  const d = directionApresPalier(a, u, p.palier, p.largeur, c);
  const s = debutApresPalier(a, u, p.palier, p.largeur, d);
  const l = (c.x - s.x) * d.x + (c.y - s.y) * d.y;
  if (!(l > TRONCON_MIN)) return null;
  const f = plus(s, d, l);
  return { x: f.x, y: f.y, z: a.z };
}

/**
 * Tronçons et paliers d'une rampe qui monte de `hauteur` depuis l'altitude `z0`. Les tronçons gardent leur longueur sauf
 * le dernier, calculé pour arriver à `z0 + hauteur`. Erreur si les points ne sont pas rangés (angle autre que droit),
 * si un tronçon est trop court, ou si la rampe atteint déjà l'arrivée avant le dernier tronçon (« trop-haut »).
 * En tracé (`trace`), chaque tronçon garde sa longueur cliquée et le calcul s'arrête au tronçon qui atteint l'arrivée
 * (raccourci pour y arriver) : c'est l'aperçu de l'outil, `reste` dit ce qu'il reste à monter.
 */
export function calculRampe(
  points: readonly Vec3[],
  p: Omit<ParametresRampe, "depart" | "arrivee">,
  z0: number,
  hauteur: number,
  trace = false,
): { readonly ok: true; readonly calcul: CalculRampe } | { readonly ok: false; readonly erreur: ErreurRampe } {
  const e = erreurParametresRampe(p);
  if (e) return { ok: false, erreur: e };
  if (!positif(hauteur) || !Number.isFinite(z0)) return { ok: false, erreur: "niveaux" };
  if (points.length < 2 || points.length > MAX_TRONCONS_RAMPE + 1) return { ok: false, erreur: "chemin" };
  if (!points.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y))) return { ok: false, erreur: "chemin" };
  const morceaux: MorceauRampe[] = [];
  const ranges: Vec3[] = [{ x: points[0]!.x, y: points[0]!.y, z: z0 }];
  let debut: Plan = points[0]!;
  let u: Plan | null = null;
  let z = z0;
  const n = points.length - 1;
  for (let i = 1; i <= n; i++) {
    const c = points[i]!;
    let d: Plan;
    if (u === null) {
      const v = { x: c.x - debut.x, y: c.y - debut.y };
      if (!(norme(v) > TRONCON_MIN)) return { ok: false, erreur: "chemin" };
      d = unitaire(v);
    } else {
      // Palier plat dans la direction du tronçon précédent, puis départ du tronçon suivant.
      const fin = ranges[ranges.length - 1]!;
      const pf = plus(fin, u, p.palier);
      morceaux.push({ genre: "palier", rang: i - 1, debut: { x: fin.x, y: fin.y, z }, fin: { x: pf.x, y: pf.y, z }, u, longueur: p.palier });
      d = directionApresPalier(fin, u, p.palier, p.largeur, c);
      debut = debutApresPalier(fin, u, p.palier, p.largeur, d);
      // Dans un virage, un palier plus court que la largeur ferait chevaucher les deux tronçons.
      if (Math.abs(d.x * u.x + d.y * u.y - 1) > EPS && p.palier < p.largeur - EPS) return { ok: false, erreur: "palier" };
      // Le point doit être sur l'axe permis (tout droit ou à angle droit) : rien n'est redressé ici.
      const lat = (c.x - debut.x) * -d.y + (c.y - debut.y) * d.x;
      if (Math.abs(lat) > 1e-4) return { ok: false, erreur: "angle" };
    }
    const lClic = (c.x - debut.x) * d.x + (c.y - debut.y) * d.y;
    if (!(lClic > TRONCON_MIN)) return { ok: false, erreur: "chemin" };
    const reste = z0 + hauteur - z;
    const arrive = lClic * p.pente >= reste - EPS;
    const dernier = i === n || (trace && arrive);
    if (!dernier && arrive) return { ok: false, erreur: "trop-haut" };
    const l = dernier && (!trace || arrive) ? reste / p.pente : lClic;
    const f = plus(debut, d, l);
    const zf = dernier && (!trace || arrive) ? z0 + hauteur : z + l * p.pente;
    morceaux.push({ genre: "troncon", rang: i, debut: { x: debut.x, y: debut.y, z }, fin: { x: f.x, y: f.y, z: zf }, u: d, longueur: l });
    ranges.push({ x: f.x, y: f.y, z: zf });
    z = zf;
    u = d;
    if (dernier) break;
  }
  const reste = Math.max(0, Math.round((z0 + hauteur - z) * 1e9) / 1e9);
  return { ok: true, calcul: { morceaux, points: ranges, hauteur, longueurPlan: morceaux.reduce((s, m) => s + m.longueur, 0), reste } };
}

/** Altitude de départ et dénivelé lus sur les niveaux, ou l'erreur (niveau absent, sol fini non évalué, arrivée pas plus haute). */
export function denivele(m: Modele, depart: Id, arrivee: Id): { readonly ok: true; readonly z0: number; readonly hauteur: number } | { readonly ok: false; readonly erreur: ErreurRampe } {
  const nd = m.annotations?.niveaux?.[depart];
  const na = m.annotations?.niveaux?.[arrivee];
  if (!nd || !na || depart === arrivee) return { ok: false, erreur: "niveaux" };
  const z0 = niveauFini(nd);
  const h = hauteurAFranchir(m, depart, arrivee);
  if (z0 === null || h === null) return { ok: false, erreur: "non-evaluee" };
  if (!(h > 0)) return { ok: false, erreur: "niveaux" };
  return { ok: true, z0, hauteur: h };
}

type Face = Vec3[];
/** Prisme sous un dessus quadrangulaire (coins dans l'ordre), d'épaisseur verticale `e` ; faces orientées vers l'extérieur. */
function prisme(dessus: readonly Vec3[], e: number): Face[] {
  const bas = dessus.map((q) => ({ x: q.x, y: q.y, z: q.z - e }));
  // Dessus tourné vers le haut (sens trigonométrique vu de dessus), dessous à l'inverse, côtés vers l'extérieur.
  let aire = 0;
  for (let i = 0; i < dessus.length; i++) {
    const a = dessus[i]!;
    const b = dessus[(i + 1) % dessus.length]!;
    aire += a.x * b.y - b.x * a.y;
  }
  const haut = aire >= 0 ? [...dessus] : [...dessus].reverse();
  const des = aire >= 0 ? bas : [...bas].reverse();
  const faces: Face[] = [haut, [...des].reverse()];
  for (let i = 0; i < 4; i++) faces.push([des[i]!, des[(i + 1) % 4]!, haut[(i + 1) % 4]!, haut[i]!]);
  return faces;
}

/** Coins du dessus d'un morceau : gauche au début, droite au début, droite à la fin, gauche à la fin. */
function coins(mo: MorceauRampe, largeur: number): Vec3[] {
  const n = gauche(mo.u);
  const w = largeur / 2;
  const c = (q: Vec3, s: number): Vec3 => ({ x: q.x + n.x * w * s, y: q.y + n.y * w * s, z: q.z });
  return [c(mo.debut, 1), c(mo.debut, -1), c(mo.fin, -1), c(mo.fin, 1)];
}

/** Faces de la rampe (monde) : un prisme par tronçon et par palier. */
export function facesRampe(k: CalculRampe, p: Pick<ParametresRampe, "largeur" | "epaisseur">): FacesPolygonales {
  const faces: Face[] = [];
  for (const mo of k.morceaux) faces.push(...prisme(coins(mo, p.largeur), p.epaisseur));
  return faces.map((f) => [f]);
}

const surSegment = (a: Plan, b: Plan, q: Plan) => {
  const l = Math.hypot(b.x - a.x, b.y - a.y);
  const t = ((q.x - a.x) * (b.x - a.x) + (q.y - a.y) * (b.y - a.y)) / (l * l);
  const dist = Math.abs((q.x - a.x) * (b.y - a.y) - (q.y - a.y) * (b.x - a.x)) / l;
  return t >= -EPS && t <= 1 + EPS && dist <= 1e-4;
};
const memePlan = (a: Plan, b: Plan) => Math.hypot(a.x - b.x, a.y - b.y) <= 1e-6;

/**
 * Rive d'une rampe (gauche ou droite en montant), au dessus de la rampe : bord de chaque tronçon et, sur chaque palier, le
 * contour du palier de ce côté jusqu'au départ du tronçon suivant.
 */
export function riveRampe(k: CalculRampe, largeur: number, cote: "gauche" | "droite"): Vec3[] {
  const s = cote === "gauche" ? 1 : -1;
  const w = largeur / 2;
  const bord = (q: Vec3, u: Plan): Vec3 => {
    const n = gauche(u);
    return { x: q.x + n.x * w * s, y: q.y + n.y * w * s, z: q.z };
  };
  const pts: Vec3[] = [];
  const pousser = (q: Vec3) => {
    const d = pts[pts.length - 1];
    if (!d || Math.hypot(d.x - q.x, d.y - q.y, d.z - q.z) > 1e-9) pts.push(q);
  };
  const mo = k.morceaux;
  for (let i = 0; i < mo.length; i++) {
    const m = mo[i]!;
    if (m.genre === "troncon") {
      pousser(bord(m.debut, m.u));
      pousser(bord(m.fin, m.u));
      continue;
    }
    // Palier : contour de ce côté (A, B), puis bout (B, C), puis l'autre côté (C, D) jusqu'au départ du tronçon suivant.
    const suivant = mo[i + 1]!;
    const S = bord(suivant.debut, suivant.u);
    const n = gauche(m.u);
    const A = bord(m.debut, m.u);
    const B = bord(m.fin, m.u);
    const C = { x: m.fin.x - n.x * w * s, y: m.fin.y - n.y * w * s, z: m.fin.z };
    const D = { x: m.debut.x - n.x * w * s, y: m.debut.y - n.y * w * s, z: m.debut.z };
    const tour = [A, B, C, D];
    pousser(A);
    for (let j = 0; j < 3; j++) {
      if (surSegment(tour[j]!, tour[j + 1]!, S)) break;
      pousser(tour[j + 1]!);
    }
    if (!memePlan(pts[pts.length - 1]!, S)) pousser(S);
  }
  return pts;
}

/** Relit une rampe posée : niveaux, puis calcul ; `null` si un niveau a perdu son sol fini ou si la rampe ne tient plus. */
export function lireRampe(m: Modele, r: Rampe): CalculRampe | null {
  const d = denivele(m, r.depart, r.arrivee);
  if (!d.ok) return null;
  const c = calculRampe(r.points, r, d.z0, d.hauteur);
  return c.ok ? c.calcul : null;
}

/**
 * Pose une rampe (un pas d'historique à l'appelant) sur ces points d'axe, rattachée au niveau de départ. Les points
 * sont ceux de `rangerPoint` ; le dernier ne donne que la direction du dernier tronçon.
 */
export function poserRampe(m: Modele, points: readonly Vec3[], p: ParametresRampe): ResultatRampe {
  const e = erreurParametresRampe(p);
  if (e) return { ok: false, erreur: e };
  const d = denivele(m, p.depart, p.arrivee);
  if (!d.ok) return d;
  const c = calculRampe(points, p, d.z0, d.hauteur);
  if (!c.ok) return c;
  let r;
  try {
    r = creerGroupeDepuisFaces(m, facesRampe(c.calcul, p), { nom: "Rampe", tolerance: 1e-6 });
  } catch {
    return { ok: false, erreur: "construction" };
  }
  let modele = rattacherOccurrencesNiveau(r.modele, [r.occurrence], p.depart).modele;
  const signature = signatureGroupe(modele, r.occurrence) ?? "";
  const ranges = c.calcul.points.map((q) => ({ x: q.x, y: q.y, z: 0 }));
  let id = "";
  modele = modifierAnnotations(modele, (an, nouvelId) => {
    id = nouvelId("r");
    an.rampes[id] = { id, depart: p.depart, arrivee: p.arrivee, largeur: p.largeur, pente: p.pente, palier: p.palier, epaisseur: p.epaisseur, points: ranges, occurrence: r.occurrence, signature };
  }).modele;
  return { ok: true, modele, id };
}

export function rampeIntacte(m: Modele, r: Pick<Rampe, "occurrence" | "signature">): boolean {
  return signatureGroupe(m, r.occurrence) === r.signature;
}

/**
 * Régénère une rampe avec ses valeurs changées et, s'ils sont donnés, de nouveaux points (sans changement : relit les
 * niveaux) ; même identifiant, attributs du groupe repris. Les tronçons gardent leur direction et leur longueur, le
 * dernier s'ajuste pour arriver au niveau. Refusé si le groupe a été modifié à la main.
 */
export function modifierRampe(m: Modele, id: Id, changement: Partial<ParametresRampe> & { readonly points?: readonly Vec3[] } = {}): ResultatRampe {
  const g = m.annotations?.rampes?.[id];
  if (!g || !m.racine.occurrences[g.occurrence]) return { ok: false, erreur: "absent" };
  if (!rampeIntacte(m, g)) return { ok: false, erreur: "construction" };
  const p: ParametresRampe = {
    depart: changement.depart ?? g.depart,
    arrivee: changement.arrivee ?? g.arrivee,
    largeur: changement.largeur ?? g.largeur,
    pente: changement.pente ?? g.pente,
    palier: changement.palier ?? g.palier,
    epaisseur: changement.epaisseur ?? g.epaisseur,
  };
  const ancienne = m.racine.occurrences[g.occurrence];
  const ancienneDef = ancienne ? m.definitions[ancienne.definition] : undefined;
  const sans = effacerEntites(m, [g.occurrence]).modele;
  // Largeur ou palier changés : les tronçons gardent direction et longueur, leurs départs suivent le nouveau palier.
  const points = changement.points ?? (p.largeur !== g.largeur || p.palier !== g.palier ? reconstruirePoints(g.points, g, p) : g.points);
  const r = poserRampe(sans, points, p);
  if (!r.ok) return r;
  const nouvelle = r.modele.annotations!.rampes![r.id]!;
  const repris = reprendreAttributs(r.modele, nouvelle.occurrence, ancienne, ancienneDef);
  const signature = signatureGroupe(repris, nouvelle.occurrence) ?? "";
  return {
    ok: true,
    id,
    modele: modifierAnnotations(repris, (a) => {
      delete a.rampes[r.id];
      a.rampes[id] = { ...nouvelle, id, signature };
    }).modele,
  };
}

const numero = (id: Id) => Number(id.replace(/\D/g, "")) || 0;

/** Rampes du modèle dont le groupe existe encore, dans l'ordre de pose. */
export function rampesDuModele(m: Modele): Rampe[] {
  return Object.values(m.annotations?.rampes ?? {})
    .filter((r) => m.racine.occurrences[r.occurrence])
    .sort((a, b) => numero(a.id) - numero(b.id));
}

export function rampeDeOccurrence(m: Modele, occurrence: Id): Rampe | null {
  return Object.values(m.annotations?.rampes ?? {}).find((r) => r.occurrence === occurrence && m.racine.occurrences[occurrence]) ?? null;
}

/** Repère affiché : R1, R2… dans l'ordre de pose. */
export function repereRampe(m: Modele, id: Id): string {
  const i = rampesDuModele(m).findIndex((r) => r.id === id);
  return `R${i >= 0 ? i + 1 : "?"}`;
}

/**
 * Contrôle de la pente et des paliers : toujours « non évalué » dans ce lot (aucune table de règles sourcée n'est
 * chargée ; Fadi n'a aucune pente maximale ni longueur de palier en dur).
 */
export function controleRampe(): { readonly statut: "non-evalue"; readonly motif: "aucune-table" } {
  return { statut: "non-evalue", motif: "aucune-table" };
}

/** Rampe reçue (document, delta) : jamais crue sur parole. */
export function estRampe(id: Id, v: unknown): v is Rampe {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const d = v as Record<string, unknown>;
  const pts = d["points"];
  return (
    d["id"] === id &&
    typeof d["depart"] === "string" &&
    typeof d["arrivee"] === "string" &&
    d["depart"] !== d["arrivee"] &&
    erreurParametresRampe(d as unknown as ParametresRampe) === null &&
    Array.isArray(pts) &&
    pts.length >= 2 &&
    pts.length <= MAX_TRONCONS_RAMPE + 1 &&
    pts.every((p) => typeof p === "object" && p !== null && [(p as Vec3).x, (p as Vec3).y, (p as Vec3).z].every((x) => typeof x === "number" && Number.isFinite(x))) &&
    typeof d["occurrence"] === "string" &&
    typeof d["signature"] === "string"
  );
}
