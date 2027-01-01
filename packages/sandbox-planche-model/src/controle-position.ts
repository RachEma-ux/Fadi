/**
 * Écart entre la parcelle et le bâtiment (D20, PLA-016) : des points de contrôle **saisis**, connus à la fois sur la
 * parcelle et dans le dessin. La position connue est ramenée dans le dessin par le repère déclaré (point de base, ou
 * Emplacement avec un nord évalué) ; l'écart est cette position moins celle du dessin, en plan et en mètres. Pur.
 *
 * Aucun point n'est fourni ni déduit, aucune tolérance n'est appliquée, rien n'est déplacé. Un point sans repère, ou moins
 * de deux points indépendants : « non évalué », avec le motif. La règle d'écart et d'indépendance est celle du contrat K1.
 */
import type { Emplacement } from "./emplacement.js";
import { depuisProjete, SYSTEME_MAX, type PointDeBase } from "./point-de-base.js";
import { lireNombreSaisi } from "./saisies-extensions.js";
import { versDessin } from "./terrain-site.js";

export interface PointEnPlan {
  readonly x: number;
  readonly y: number;
}

/** Position de la parcelle : projetée dans le système déclaré, ou géographique (WGS 84). Les deux ne se mélangent pas. */
export type PositionConnue =
  | { readonly repere: "cadastral"; readonly systeme: string; readonly e: number; readonly n: number }
  | { readonly repere: "geographic"; readonly longitude: number; readonly latitude: number };

export interface PointControlePosition {
  /** Nom saisi, unique parmi les points. */
  readonly nom: string;
  readonly connue: PositionConnue;
  readonly dessin: PointEnPlan;
  /** D'où vient la position connue (plan, relevé, date) : jamais vide. */
  readonly source: string;
}

export const POINTS_CONTROLE_MAX = 50;
export const NOM_POINT_CONTROLE_MAX = 40;
export const SOURCE_POINT_MAX = 120;
/**
 * Domaine du calcul en longitude et latitude : le plan tangent de l'Emplacement y reste juste au centimètre (l'essai le
 * compare au calcul rigoureux sur l'ellipsoïde). Au-delà, l'erreur du calcul se confondrait avec l'écart.
 */
export const RAYON_GEOGRAPHIQUE = 250;
export const LATITUDE_GEOGRAPHIQUE = 60;

const fini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const texteBorne = (v: unknown, max: number): v is string => typeof v === "string" && v.trim() !== "" && v.length <= max;
const objet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function estPositionConnue(v: unknown): v is PositionConnue {
  if (!objet(v)) return false;
  if (v["repere"] === "cadastral") return texteBorne(v["systeme"], SYSTEME_MAX) && fini(v["e"]) && fini(v["n"]);
  return v["repere"] === "geographic" && fini(v["longitude"]) && Math.abs(v["longitude"]) <= 180 && fini(v["latitude"]) && Math.abs(v["latitude"]) <= 90;
}

/** Même position connue, dans le même repère : un point répété ne prouve rien de plus. */
const memePosition = (a: PositionConnue, b: PositionConnue): boolean =>
  a.repere === "cadastral"
    ? b.repere === "cadastral" && a.systeme === b.systeme && a.e === b.e && a.n === b.n
    : b.repere === "geographic" && a.longitude === b.longitude && a.latitude === b.latitude;

/** Points reçus (document, delta) : jamais crus sur parole. */
export function sontPointsControle(v: unknown): v is readonly PointControlePosition[] {
  if (!Array.isArray(v) || v.length > POINTS_CONTROLE_MAX) return false;
  const lisibles = v.every((p) => objet(p) && texteBorne(p["nom"], NOM_POINT_CONTROLE_MAX) && texteBorne(p["source"], SOURCE_POINT_MAX)
    && estPositionConnue(p["connue"]) && objet(p["dessin"]) && fini(p["dessin"]["x"]) && fini(p["dessin"]["y"]));
  return lisibles && new Set(v.map((p: PointControlePosition) => p.nom)).size === v.length;
}

export interface SaisiePointControle {
  readonly nom: string;
  readonly repere: PositionConnue["repere"];
  /** Est ou longitude. */
  readonly a: string;
  /** Nord ou latitude. */
  readonly b: string;
  readonly x: string;
  readonly y: string;
  readonly source: string;
}

export type ErreurPointControle = "nom" | "nom-pris" | "a" | "b" | "x" | "y" | "source" | "position-prise" | "trop";

/** Point lu d'une saisie ; le premier champ refusé est nommé, rien n'est corrigé en silence. `systeme` : celui du point de base. */
export function lirePointControle(s: SaisiePointControle, systeme: string, existants: readonly PointControlePosition[]): { readonly point: PointControlePosition } | { readonly erreur: ErreurPointControle } {
  if (existants.length >= POINTS_CONTROLE_MAX) return { erreur: "trop" };
  const nom = s.nom.trim();
  if (!texteBorne(nom, NOM_POINT_CONTROLE_MAX)) return { erreur: "nom" };
  if (existants.some((p) => p.nom === nom)) return { erreur: "nom-pris" };
  const a = lireNombreSaisi(s.a);
  if (a === null || (s.repere === "geographic" && Math.abs(a) > 180)) return { erreur: "a" };
  const b = lireNombreSaisi(s.b);
  if (b === null || (s.repere === "geographic" && Math.abs(b) > 90)) return { erreur: "b" };
  const x = lireNombreSaisi(s.x);
  if (x === null) return { erreur: "x" };
  const y = lireNombreSaisi(s.y);
  if (y === null) return { erreur: "y" };
  const source = s.source.trim();
  if (!texteBorne(source, SOURCE_POINT_MAX)) return { erreur: "source" };
  const connue: PositionConnue = s.repere === "geographic" ? { repere: "geographic", longitude: a, latitude: b } : { repere: "cadastral", systeme, e: a, n: b };
  if (existants.some((p) => memePosition(p.connue, connue))) return { erreur: "position-prise" };
  return { point: { nom, connue, dessin: { x, y }, source } };
}

/** Écart en plan : position calculée moins position du dessin, dans les axes du dessin. */
export function ecartEnPlan(calcule: PointEnPlan, dessin: PointEnPlan): { readonly ecart: PointEnPlan; readonly distance: number } {
  const ecart = { x: calcule.x - dessin.x, y: calcule.y - dessin.y };
  return { ecart, distance: Math.hypot(ecart.x, ecart.y) };
}

/** Des points vus de l'origine dans deux directions au moins : alignés avec elle, ils laisseraient passer un dessin retourné. */
export function deuxDirections(points: readonly PointEnPlan[]): boolean {
  const premier = points.find((p) => p.x !== 0 || p.y !== 0);
  if (!premier) return false;
  const longueur = Math.hypot(premier.x, premier.y);
  // Sinus de l'angle entre les deux directions : au-dessous, seul l'arrondi du calcul les distingue.
  return points.some((p) => {
    const l = Math.hypot(p.x, p.y);
    return l > 0 && Math.abs((premier.x / longueur) * (p.y / l) - (premier.y / longueur) * (p.x / l)) > 1e-12;
  });
}

export type MotifPoint = "sans-point-de-base" | "autre-systeme" | "sans-emplacement" | "nord-non-evalue" | "hors-domaine";
export type MotifControle = "aucun-point" | "un-seul-point" | "points-alignes";

export type MesurePoint =
  | { readonly etat: "evalue"; readonly point: PointControlePosition; readonly ecart: PointEnPlan; readonly distance: number }
  | { readonly etat: "non-evalue"; readonly point: PointControlePosition; readonly motif: MotifPoint };

export interface ControlePosition {
  readonly points: readonly MesurePoint[];
  readonly bilan:
    | { readonly etat: "evalue"; readonly ecartMax: number; readonly nom: string; readonly nombre: number }
    | { readonly etat: "non-evalue"; readonly motif: MotifControle };
}

export interface ReperesControle {
  readonly pointDeBase: PointDeBase | null;
  readonly emplacement: Emplacement | null;
  /** Le nord de l'Emplacement est déclaré ou calculé d'une source, pas un 0° laissé par défaut. */
  readonly nordEvalue: boolean;
}

function dansLeDessin(p: PositionConnue, r: ReperesControle): PointEnPlan | MotifPoint {
  if (p.repere === "cadastral") {
    if (!r.pointDeBase) return "sans-point-de-base";
    if (r.pointDeBase.systeme.trim() !== p.systeme.trim()) return "autre-systeme";
    const { x, y } = depuisProjete(r.pointDeBase, { e: p.e, n: p.n, h: 0 }, 0)!;
    return { x, y };
  }
  if (!r.emplacement) return "sans-emplacement";
  if (!r.nordEvalue) return "nord-non-evalue";
  if (Math.abs(r.emplacement.latitude) > LATITUDE_GEOGRAPHIQUE) return "hors-domaine";
  const q = versDessin(r.emplacement, p.longitude, p.latitude);
  return Math.hypot(q.x, q.y) <= RAYON_GEOGRAPHIQUE ? q : "hors-domaine";
}

/** Écart de chaque point, et le plus grand ; un point non évalué ne compte ni comme zéro ni comme juste. */
export function controlerPosition(points: readonly PointControlePosition[], reperes: ReperesControle): ControlePosition {
  const mesures = points.map((point): MesurePoint => {
    const q = dansLeDessin(point.connue, reperes);
    return typeof q === "string" ? { etat: "non-evalue", point, motif: q } : { etat: "evalue", point, ...ecartEnPlan(q, point.dessin) };
  });
  const evalues = mesures.filter((m) => m.etat === "evalue");
  const bilan = (): ControlePosition["bilan"] => {
    if (evalues.length < 2) return { etat: "non-evalue", motif: evalues.length === 1 ? "un-seul-point" : "aucun-point" };
    if (!deuxDirections(evalues.map((m) => m.point.dessin))) return { etat: "non-evalue", motif: "points-alignes" };
    const pire = evalues.reduce((a, b) => (b.distance > a.distance ? b : a));
    return { etat: "evalue", ecartMax: pire.distance, nom: pire.point.nom, nombre: evalues.length };
  };
  return { points: mesures, bilan: bilan() };
}
