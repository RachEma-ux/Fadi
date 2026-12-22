/**
 * Revue D #881 (concept 06 §9) : une source de l'étude devenue indisponible (retrait, empreinte, droits relus à
 * l'ouverture) requalifie les usages qui en dépendent. Pour l'analyse seulement, une valeur observée sur cette source
 * devient « non accessible » : elle n'est plus chiffrée dans l'estimation, les flux, la comparaison, l'agrégation ni la
 * demande. Le document enregistré n'est jamais modifié : l'édition part toujours des valeurs relues.
 */
import { createContext, useContext } from "react";
import type { DiagnosticTerritorial, ScenarioEconomique, ValeurEconomique } from "@parcours/domain-model";
import { motifSource, type SourceVue } from "./donnees-etude";
import { MESSAGES_ESTIMATION as M } from "./messages";

/** Sources indisponibles de l'étude, avec la raison affichée. */
export type Indisponibles = ReadonlyMap<string, string>;

export function indisponiblesDe(sources: readonly SourceVue[]): Indisponibles {
  return new Map(sources.filter((s) => !s.disponible).map((s) => [s.id, motifSource(s)]));
}

const AUCUNE: Indisponibles = new Map();
export const SourcesIndisponibles = createContext<Indisponibles>(AUCUNE);
export const useIndisponibles = () => useContext(SourcesIndisponibles);

/** Raison d'indisponibilité de la source d'une observation, ou `null` si la valeur reste utilisable. */
export function sourceIndisponible(v: ValeurEconomique, ind: Indisponibles): string | null {
  return v.etat === "observee" ? ind.get(v.source.id) ?? null : null;
}

function requalifier(v: ValeurEconomique, ind: Indisponibles): ValeurEconomique {
  return sourceIndisponible(v, ind) === null ? v : { etat: "non-accessible", motif: M.sourceIndisponible };
}

export function requalifierScenarios(scenarios: readonly ScenarioEconomique[], ind: Indisponibles): ScenarioEconomique[] {
  if (ind.size === 0) return [...scenarios];
  return scenarios.map((s) => ({
    ...s,
    postes: s.postes.map((p) => {
      const v = p.valorisation;
      return {
        ...p,
        valorisation: v.mode === "forfait"
          ? { ...v, montant: requalifier(v.montant, ind) }
          : { ...v, quantite: requalifier(v.quantite, ind), prixUnitaire: requalifier(v.prixUnitaire, ind) },
      };
    }),
  }));
}

export function requalifierDiagnostic(d: DiagnosticTerritorial, ind: Indisponibles): DiagnosticTerritorial {
  if (ind.size === 0) return d;
  return {
    ...d,
    indicateurs: d.indicateurs.map((i) => ({ ...i, valeur: requalifier(i.valeur, ind) })),
    demandes: d.demandes.map((x) => ({ ...x, etapes: x.etapes.map((e) => ({ ...e, taux: requalifier(e.taux, ind) })) })),
  };
}
