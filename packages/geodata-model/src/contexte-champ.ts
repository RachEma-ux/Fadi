// Projection de lecture sans valeurs de grille, pour qualifier une lecture ponctuelle dans le repère source.
import { animationSerie, capacitesRendu, instantChampValide, niveauScientifique, type CoucheChamp } from "./champs-recit.js";
import { contientPointGrille, empriseGrille } from "./grille-reguliere.js";
import { legendeChamp } from "./legende-champ.js";

export function contexteChamp(couche: CoucheChamp) {
  const pas = couche.pas[0];
  const grille = pas && ("grille" in pas ? pas.grille : pas.u);
  const instants = couche.pas.map(p => p.instant);
  const niveau = niveauScientifique(couche.resultat);
  return {
    id: couche.id, revision: couche.revision, niveau, nature: couche.resultat.nature, crs: couche.repere.crs, unite: couche.unite,
    methode: couche.resultat.methodologyRef, rapportQualite: couche.resultat.qualityReportId,
    sources: couche.resultat.inputs.map(({ datasetId, versionId }) => ({ datasetId, versionId })),
    grandeur: couche.grandeur ?? null,
    instants, animation: animationSerie(niveau, couche.resultat.nature, instants.length),
    /** Chaque pas couvre une durée (mois, année) : seuls ses instants exacts se lisent, rien entre deux. */
    parPeriode: couche.pas.some(p => "grille" in p && p.periode !== undefined),
    legende: legendeChamp(couche),
    grille: grille ? empriseGrille(grille) : null,
  };
}

export type ContexteChamp = ReturnType<typeof contexteChamp>;

export function qualifierLecture(champ: ContexteChamp, x: number, y: number, instant: string, pasMax: number) {
  const g = champ.grille;
  const date = Date.parse(instant);
  const debut = Date.parse(champ.instants[0] ?? "");
  const fin = Date.parse(champ.instants.at(-1) ?? "");
  const territoire = !!g && contientPointGrille(g, x, y);
  const periode = instantChampValide(instant) && date >= debut && date <= fin
    && (!champ.parPeriode || champ.instants.some(i => Date.parse(i) === date));
  const echelle = !!g && Number.isFinite(pasMax) && pasMax > 0 && Math.max(g.dx, g.dy) <= pasMax;
  return { territoire, periode, echelle, valeurs: territoire && periode && echelle && capacitesRendu(champ.niveau).valeurs };
}
