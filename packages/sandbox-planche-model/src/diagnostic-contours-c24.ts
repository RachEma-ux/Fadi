import type { Id, Modele } from "./geometrie-libre.js";
import { sectionsDeCoupe } from "./plan-vectoriel.js";
import { len, type Vec3 } from "./vecteur.js";

/** Même calcul que la génération F10.3 ; repères du modèle, jamais des traits inventés. */
export function diagnostiquerContoursC24(m: Modele, planId: Id) {
  const plan = m.annotations?.plansDeCoupe?.[planId];
  if (!plan || !Number.isFinite(len(plan.normale)) || len(plan.normale) < 1e-7) return null;
  const ouvertes: Vec3[][] = [];
  sectionsDeCoupe(m, plan, undefined, undefined, ouvertes);
  const extremites = ouvertes.flatMap(chaine => {
    const debut = chaine[0], fin = chaine[chaine.length - 1];
    return debut && fin ? [{ debut, fin }] : [];
  });
  return { planId, total: extremites.length, extremites };
}
