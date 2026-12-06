import { pointsSurfaceSite, type PointPlan } from "./points-dispersion.js";
import { creerTirage } from "./variation.js";

const BORNES_COORDONNEES = 50_000;
export function tirerSurfaceSiteLocale(zone: unknown, exclusions: unknown, options: unknown) {
  const obj = (o: unknown): o is Record<string, unknown> => typeof o === "object" && o !== null && !Array.isArray(o);
  const nombre = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
  const plan = (v: unknown): v is PointPlan => Array.isArray(v) && v.length === 2 && v.every(nombre);
  const poly = (v: unknown): v is PointPlan[] => Array.isArray(v) && v.length >= 3 && v.length <= BORNES_COORDONNEES && v.every(plan);
  if (!obj(zone) || !poly(zone.poly) || !nombre(zone.aire) || zone.aire < 0 ||
      !Array.isArray(exclusions) || exclusions.length > BORNES_COORDONNEES || !exclusions.every(poly) ||
      !obj(options) || !nombre(options.densite) || options.densite < 0 || !nombre(options.dmin) || options.dmin < 0 ||
      !nombre(options.graine) || !Number.isInteger(options.graine) || options.graine < 0 || options.graine > 0xffffffff) return null;
  if (zone.poly.length + exclusions.reduce((s, p) => s + p.length, 0) > BORNES_COORDONNEES) return null;
  const tirage = creerTirage(options.graine);
  const r = pointsSurfaceSite({ poly: zone.poly, aire: zone.aire }, exclusions, { densite: options.densite, dmin: options.dmin }, tirage.suivant);
  // Cette fonction vit dans le Worker. Aucun appel à la Planche ni à un autre module à la reprise.
  return Object.freeze({ ...r, suivant: tirage.suivant });
}
