/** F10.C2.3 : projection native de la caméra en traits vectoriels sans coupe ni échelle métrique. */
import type { Modele } from "./geometrie-libre.js";
import { projeterPlan, svgPlan, VUE_TRANSFORMEE, type OptionsSvg } from "./plan-vectoriel.js";
import { ASPECT_PERSPECTIVE, transformationPerspective } from "./vues-derivees.js";
import { len, sub, type Vec3 } from "./vecteur.js";

export interface CameraPerspectiveVectorielle {
  readonly position: Vec3;
  readonly cible: Vec3;
  readonly champDeVision: number;
  readonly projection: "perspective" | "parallele";
  /** (PL1-221) Verticales droites, comme dans la vue. */
  readonly verticales?: boolean;
  /** Plan de découpe avant de la vue (mètres), pour exporter ce que la vue montre près de l'œil. */
  readonly proche?: number;
  /** Vecteur haut de la caméra de la vue (Dessus et Dessous posent +Y) : l'export garde l'orientation de la vue. */
  readonly haut?: Vec3;
}
export function exporterPerspectiveVectorielle(m: Modele, camera: CameraPerspectiveVectorielle,
  o: Pick<OptionsSvg, "traits" | "cachees"> & { readonly label: string; readonly aspect?: number }): { readonly svg: string; readonly classes: number } | null {
  if (camera.projection !== "perspective" || ![camera.position, camera.cible].every(p => [p.x,p.y,p.z].every(Number.isFinite)) ||
    !Number.isFinite(camera.champDeVision) || len(sub(camera.position,camera.cible)) < 1e-6) return null;
  const aspect = o.aspect !== undefined && Number.isFinite(o.aspect) && o.aspect > 0 ? o.aspect : ASPECT_PERSPECTIVE;
  const plan = projeterPlan(m, VUE_TRANSFORMEE, { plan:null, transformation:transformationPerspective(camera,aspect,{ ...(camera.proche !== undefined ? { proche:camera.proche } : {}),...(camera.haut ? { haut:camera.haut } : {}),champExact:true }), terrains: [] });
  if (!plan.cadre || !plan.traits.length) return null;
  // Ce nombre ne représente PAS une échelle. Il ajuste la plus grande dimension de l'image au cadre graphique de 190 mm.
  const v = plan.cadre;
  const dimension = Math.max(v.max.x-v.min.x,v.max.y-v.min.y);
  if (!Number.isFinite(dimension) || dimension <= 1e-8) return null;
  const echelle = dimension * 1000 / 190;
  const visibles = plan.traits.filter(t => t.classe !== "cache" || o.cachees === "pointille");
  return visibles.length ? {
    svg: svgPlan(plan,m,{ ...o,echelle,horsEchelle: o.label.trim() || "Sans échelle" }),
    classes: new Set(visibles.map(t=>t.classe)).size,
  } : null;
}
