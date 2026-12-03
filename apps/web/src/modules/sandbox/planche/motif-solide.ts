/** (F06, lot 3) Motif restant d'un diagnostic de solide : le premier qui empêche le solide fermé, traduit. */
import type { DiagnosticSolide } from "@parcours/sandbox-planche-model";
import { t } from "../messages";

export function motifResteSolide(d: DiagnosticSolide): string {
  if (d.sousObjets > 0) return t("planche.solide.reste.sous-objets");
  const nonPlans = d.trous.filter((x) => !x.plan);
  if (nonPlans.length) return t("planche.solide.reste.trous", { n: String(nonPlans.length), aretes: String(nonPlans.reduce((a, x) => a + x.aretes.length, 0)) });
  if (d.multiples.length) return t("planche.solide.reste.multiples", { n: String(d.multiples.length) });
  return t("planche.solide.reste.bords", { n: String(d.bords.length) });
}
