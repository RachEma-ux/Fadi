/** Motifs du menu Sites, partagés par la Planche et GeoData. */
import type { MotifUniteParcelle } from "@parcours/domain-model";

const regle = "Ce système exige des coordonnées déclarées en mètres (m).";

export const MOTIFS_UNITE_PARCELLE: Readonly<Record<MotifUniteParcelle, string>> = {
  unite_pied: `L'unité en pieds est incompatible avec ce système de coordonnées. ${regle}`,
  unite_degre: `L'unité en degrés est incompatible avec ce système de coordonnées. ${regle}`,
  unite_vide: `Le champ d'unité de la parcelle est vide. ${regle}`,
  unite_blanche: `Le champ d'unité de la parcelle ne contient que des espaces. ${regle}`,
  unite_absente: `L'unité de la parcelle n'est pas déclarée. ${regle}`,
  unite_incompatible: `L'unité de la parcelle est incompatible avec ce système de coordonnées. ${regle}`,
};

export function estMotifUniteParcelle(motif: string | undefined): motif is MotifUniteParcelle {
  return motif !== undefined && Object.hasOwn(MOTIFS_UNITE_PARCELLE, motif);
}

export const motifParcelleNonEvaluee = (motif: MotifUniteParcelle) =>
  `Parcelle non évaluée. ${MOTIFS_UNITE_PARCELLE[motif]}`;
