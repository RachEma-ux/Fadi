import type { RevisionEtude } from "@parcours/domain-model";
import type { diagrammeZone } from "@parcours/geodata-model";
import { motifVueContour, type VueEtude } from "./vues-resultat";
import fiches from "./registre-gde.json";

/** Entrée documentaire de la matrice d'audit, indépendante de la capacité de rendu. */
export interface FicheGde {
  readonly repereAudit: string;
  readonly idCanonique: string | null;
  readonly domaine: string;
  readonly famille: string;
  readonly reemploi: string;
  readonly prerequis: string;
  readonly donneesVerifiees: string;
  readonly producteur: string;
  readonly rendu2D: string;
  readonly rendu3D: string;
  readonly qualification: string;
  readonly consommateurPropose: string;
  readonly recetteRejouee: string;
  readonly preuveQualification: string;
  readonly preuvesCode: string;
  readonly commit: string;
}

export const registreGde: readonly FicheGde[] = fiches;

export function estSituationGde(fiche: Pick<FicheGde, "domaine" | "famille">): boolean {
  return fiche.domaine === "Territoire" && fiche.famille === "situation";
}

export type PlanZoneGde = NonNullable<ReturnType<typeof diagrammeZone>>;

export type MotifIndisponibiliteGde =
  | "gabarit-non-atteste"
  | "vue-non-prise-en-charge"
  | "zone-non-retenue"
  | "plan-indisponible"
  | "revision-zone-differente";

export type DisponibiliteGde =
  | { readonly etat: "disponible"; readonly plan: PlanZoneGde }
  | { readonly etat: "indisponible"; readonly motif: MotifIndisponibiliteGde };

export function disponibiliteGde(
  fiche: Pick<FicheGde, "domaine" | "famille">,
  { vue, zone, plan }: { vue: string; zone: RevisionEtude | null; plan: PlanZoneGde | null },
): DisponibiliteGde {
  if (!estSituationGde(fiche)) return { etat: "indisponible", motif: "gabarit-non-atteste" };
  if (motifVueContour(vue as VueEtude)) return { etat: "indisponible", motif: "vue-non-prise-en-charge" };
  if (!zone) return { etat: "indisponible", motif: "zone-non-retenue" };
  if (!plan) return { etat: "indisponible", motif: "plan-indisponible" };

  const definition = plan.definition;
  if (definition.zoneId !== zone.id || String(definition.revision) !== zone.revision) {
    return { etat: "indisponible", motif: "revision-zone-differente" };
  }
  return { etat: "disponible", plan };
}
