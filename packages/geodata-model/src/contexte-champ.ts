// Projection de lecture sans valeurs de grille, pour qualifier une lecture ponctuelle dans le repère source.
import { capacitesRendu, instantChampValide, niveauScientifique, type CoucheChamp } from "./champs-recit.js";

export function contexteChamp(couche: CoucheChamp) {
  const pas = couche.pas[0];
  const grille = pas && ("grille" in pas ? pas.grille : pas.u);
  const instants = couche.pas.map(p => p.instant);
  const niveau = niveauScientifique(couche.resultat);
  return {
    id: couche.id, revision: couche.revision, niveau, crs: couche.repere.crs, unite: couche.unite,
    methode: couche.resultat.methodologyRef, rapportQualite: couche.resultat.qualityReportId,
    sources: couche.resultat.inputs.map(({ datasetId, versionId }) => ({ datasetId, versionId })),
    instants, animation: capacitesRendu(niveau).animation && instants.length > 1,
    grille: grille ? { x0: grille.x0, y0: grille.y0, dx: grille.dx, dy: grille.dy,
      xmax: grille.x0 + (grille.width - 1) * grille.dx, ymax: grille.y0 + (grille.height - 1) * grille.dy } : null,
  };
}

export type ContexteChamp = ReturnType<typeof contexteChamp>;

export function qualifierLecture(champ: ContexteChamp, x: number, y: number, instant: string, pasMax: number) {
  const g = champ.grille;
  const date = Date.parse(instant);
  const debut = Date.parse(champ.instants[0] ?? "");
  const fin = Date.parse(champ.instants.at(-1) ?? "");
  const territoire = !!g && Number.isFinite(x) && Number.isFinite(y) && x >= g.x0 && x <= g.xmax && y >= g.y0 && y <= g.ymax;
  const periode = instantChampValide(instant) && date >= debut && date <= fin;
  const echelle = !!g && Number.isFinite(pasMax) && pasMax > 0 && Math.max(g.dx, g.dy) <= pasMax;
  return { territoire, periode, echelle, valeurs: territoire && periode && echelle && capacitesRendu(champ.niveau).valeurs };
}
