/** F10.C2.1 : vues documentaires d'une occurrence native, isolée sans éditer la scène. */
import type { FormatCote, PlanDeCoupe } from "./annotations.js";
import { cote2D, type CoteDessinee } from "./cotes-feuille.js";
import { formaterLongueurCote } from "./cotes.js";
import { composer, type Id, type Matrice4, type Modele } from "./geometrie-libre.js";
import { geometrieVisible } from "./inference.js";
import { projeterPlan, type P2, type PlanProjete, type VueProjection, VUE_TRANSFORMEE } from "./plan-vectoriel.js";
import { transformationAxo } from "./vues-derivees.js";
import { cross, dot, len, normalize, scale, sub, v3, type Vec3 } from "./vecteur.js";

export const VUES_FICHE_OBJET = ["face", "dessus", "coupe", "isometrique"] as const;
export type GenreVueFicheObjet = (typeof VUES_FICHE_OBJET)[number];
export type VueFicheObjet = { readonly occurrence: Id } & (
  { readonly genre: "face" | "dessus" | "isometrique" } |
  { readonly genre: "coupe"; readonly plan: Id }
);
export type ErreurFicheObjet = "selection" | "objet" | "axes" | "plan" | "coupe-ouverte" | "coupe-vide" | "vide" | "position" | "limite";
export interface DonneesFicheObjet {
  readonly reference: string | null;
  readonly designation: string | null;
  /** En mètres physiques, dans le repère déclaré de l'occurrence ; jamais la boîte monde. */
  readonly dimensions: readonly [number, number, number];
}
type Refus = { readonly ok: false; readonly erreur: ErreurFicheObjet };
const refus = (erreur: ErreurFicheObjet): Refus => ({ ok: false, erreur });
const cle = (v: unknown): v is Id => typeof v === "string" && v.trim().length > 0 && v.length <= 120;
export function estVueFicheObjet(v: unknown): v is VueFicheObjet {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const w = v as Record<string, unknown>;
  return cle(w.occurrence) && VUES_FICHE_OBJET.includes(w.genre as GenreVueFicheObjet) &&
    Object.keys(w).every(k => k === "occurrence" || k === "genre" || (k === "plan" && w.genre === "coupe")) &&
    (w.genre === "coupe" ? cle(w.plan) : w.plan === undefined);
}

const estFinie = (p: Vec3) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
const TOL = 1e-7;
const FACE: VueProjection = { direction: v3(0, 1, 0), haut: v3(0, 0, 1) };
const DESSUS: VueProjection = { direction: v3(0, 0, -1), haut: v3(0, 1, 0) };
function cadre2D(points: readonly P2[]): NonNullable<PlanProjete["cadre"]> | null {
  if (!points.length) return null;
  const min = { x: Infinity, y: Infinity }, max = { x: -Infinity, y: -Infinity };
  for (const p of points) {
    min.x = Math.min(min.x, p.x); min.y = Math.min(min.y, p.y);
    max.x = Math.max(max.x, p.x); max.y = Math.max(max.y, p.y);
  }
  return [min.x, min.y, max.x, max.y].every(Number.isFinite) ? { min, max } : null;
}

function objetIsole(m: Modele, id: Id) {
  const occ = Object.hasOwn(m.racine.occurrences, id) ? m.racine.occurrences[id] : undefined;
  const definition = occ && m.definitions[occ.definition];
  if (!occ || !definition || occ.masquee || (occ.balise && m.annotations?.balises[occ.balise]?.visible === false)) return refus("objet");
  const M = occ.transformation;
  if (M.length !== 16 || !M.every(Number.isFinite)) return refus("axes");
  const a = v3(M[0]!, M[4]!, M[8]!), b = v3(M[1]!, M[5]!, M[9]!), c = v3(M[2]!, M[6]!, M[10]!);
  if ([a,b,c].some(v => len(v) <= TOL)) return refus("axes");
  const x = normalize(a), y = normalize(b), z = normalize(c);
  // Un cisaillement n'a pas de repère orthogonal déclaré : refuser plutôt que coter des longueurs fausses.
  if ([dot(x,y), dot(y,z), dot(x,z)].some(v => Math.abs(v) > TOL)) return refus("axes");
  const t = v3(M[3]!, M[7]!, M[11]!);
  const direction = (p: Vec3) => v3(dot(x,p),dot(y,p),dot(z,p));
  const point = (p: Vec3) => direction(sub(p,t));
  const o = v3(-dot(x,t), -dot(y,t), -dot(z,t));
  const repere: Matrice4 = [x.x,x.y,x.z,o.x,y.x,y.y,y.z,o.y,z.x,z.y,z.z,o.z,0,0,0,1];
  const modele: Modele = {
    ...m, racine: { sommets: {}, aretes: {}, faces: {}, courbes: {}, occurrences: { [id]: { ...occ, transformation: composer(repere, M) } } },
    ...(m.annotations ? { annotations: { ...m.annotations, plansDeCoupe: {} } } : {}),
  };
  return { ok: true as const, modele, occ, definition, direction, point };
}

function texte(v: string | undefined): string | null {
  return v?.trim() ? v.trim() : null;
}

export function donneesFicheObjet(m: Modele, id: Id): Refus | ({ readonly ok: true; readonly donnees: DonneesFicheObjet }) {
  const o = objetIsole(m, id);
  if (!o.ok) return o;
  const geo = geometrieVisible(o.modele);
  const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
  const point = (p: Vec3) => {
    for (const [i,v] of [p.x,p.y,p.z].entries()) { min[i] = Math.min(min[i]!,v); max[i] = Math.max(max[i]!,v); }
  };
  for (const a of geo.aretes) { point(a.a); point(a.b); }
  for (const f of geo.faces) for (const p of f.exterieur) point(p);
  const dx = max[0]! - min[0]!, dy = max[1]! - min[1]!, dz = max[2]! - min[2]!;
  if (![dx,dy,dz].every(Number.isFinite) || Math.max(dx,dy,dz) <= TOL) return refus("vide");
  return {
    ok: true, donnees: {
      reference: texte(o.occ.repere),
      designation: texte(o.occ.nom) ?? texte(o.definition.piece?.designation) ?? texte(o.definition.nom),
      dimensions: [dx,dy,dz],
    },
  };
}

export function sourceVueFicheObjetDisponible(m: Modele, v: VueFicheObjet): boolean {
  return objetIsole(m,v.occurrence).ok && (v.genre !== "coupe" || !!m.annotations?.plansDeCoupe[v.plan]);
}

export function projeterVueFicheObjet(m: Modele, v: VueFicheObjet, echelle: number,
  format?: FormatCote, precision = 2, separateur: "." | "," = ",",
): Refus | { readonly ok: true; readonly plan: PlanProjete; readonly cotes: readonly CoteDessinee[] } {
  const o = objetIsole(m,v.occurrence);
  if (!o.ok) return o;
  let plan: PlanProjete;
  if (v.genre === "coupe") {
    const source = m.annotations?.plansDeCoupe[v.plan];
    if (!source || ![source.origine,source.normale,source.u,source.w].every(estFinie) || len(source.normale) <= TOL || len(source.w) <= TOL) return refus("plan");
    const normale = normalize(o.direction(source.normale)), haut = normalize(o.direction(source.w));
    if (len(cross(normale,haut)) <= TOL) return refus("plan");
    const coupe: PlanDeCoupe = { ...source, origine: o.point(source.origine), normale, u: o.direction(source.u), w: haut };
    plan = projeterPlan(o.modele,{ direction: scale(normale,source.inverse ? 1 : -1), haut },{ plan: coupe, terrains: [] });
    if (plan.ouvertes?.length) return refus("coupe-ouverte");
    if (!plan.poches.length) return refus("coupe-vide");
  } else if (v.genre === "isometrique") {
    plan = projeterPlan(o.modele, VUE_TRANSFORMEE, { plan: null, terrains: [], transformation: transformationAxo({ genre: "isometrique" }) });
  } else {
    plan = projeterPlan(o.modele,v.genre === "face" ? FACE : DESSUS,{ plan: null, terrains: [] });
  }
  if (!plan.cadre || (!plan.traits.length && !plan.poches.length)) return refus("vide");
  if (v.genre === "isometrique") return { ok: true, plan, cotes: [] };
  const c = v.genre === "coupe" ? cadre2D(plan.poches.flatMap(p => p.boucles.flat())) : plan.cadre;
  if (!c || !Number.isFinite(echelle) || echelle <= 0) return refus("position");
  const { min,max } = c, pas = echelle / 1000;
  const mesure = (distance: number) => format
    ? formaterLongueurCote(distance,format,precision,separateur).texte
    : `${new Intl.NumberFormat(separateur === "," ? "fr" : "en", { maximumFractionDigits: 1, useGrouping: false }).format(distance*1000)} mm`;
  // Ancrages sur les limites du contour, cotes repoussées au-delà du dessin et non au milieu des traits de projection.
  const cotes = [
    cote2D(min,{ x: max.x,y: min.y },Math.min(0,plan.cadre.min.y-min.y)-7*pas,mesure(max.x-min.x),pas/2),
    cote2D(min,{ x: min.x,y: max.y },Math.max(0,min.x-plan.cadre.min.x)+7*pas,mesure(max.y-min.y),pas/2),
  ].filter((c): c is CoteDessinee => c !== null);
  const cadre = cadre2D([plan.cadre.min,plan.cadre.max,...cotes.flatMap(c => [...c.lignes.flat(),{ x: c.etiquette.x-8*pas,y: c.etiquette.y },{ x: c.etiquette.x+8*pas,y: c.etiquette.y }])]);
  return { ok: true, plan: { ...plan,cadre },cotes };
}
