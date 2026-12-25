/**
 * Quantités rendues à un agent (`planche_quantites`) : le métré de l'interface sur la version enregistrée, ou la raison
 * pour laquelle il n'est pas évalué ; jamais un total ni une liste partiels sans le dire.
 */
import { BUDGET_METRE_AGENT, metrePourAgent, type Metre } from "./metres.js";

export const MAX_LIGNES_QUANTITES = 200;

export type QuantitesAgent =
  | { readonly etat: "evalue"; readonly unites: { readonly aretes: "m"; readonly faces: "m²"; readonly volume: "m³" };
      readonly total: Metre["total"] & { readonly volumeEtat: "non_evalue" | "partiel" | "evalue" };
      readonly encombrement: Metre["encombrement"]; readonly lignes: Metre["lignes"]; readonly lignesOmises: number }
  | { readonly etat: "non_evalue"; readonly motif: "budget_metres_depasse" | "profondeur_metres_depassee" };

export function quantitesPourAgent(modele: Parameters<typeof metrePourAgent>[0], limite: number = BUDGET_METRE_AGENT): QuantitesAgent {
  const r = metrePourAgent(modele, limite);
  if (!r.ok) return { etat: "non_evalue", motif: r.motif };
  const { total, encombrement, lignes } = r.mesures;
  return {
    etat: "evalue", unites: { aretes: "m", faces: "m²", volume: "m³" },
    total: { ...total, volumeEtat: total.volume === null ? "non_evalue" : total.volumesEvalues < total.nombre ? "partiel" : "evalue" },
    encombrement, lignes: lignes.slice(0, MAX_LIGNES_QUANTITES), lignesOmises: Math.max(0, lignes.length - MAX_LIGNES_QUANTITES),
  };
}
