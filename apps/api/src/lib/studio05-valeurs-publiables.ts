import type { RevisionEtude } from "@parcours/domain-model";

/** ASP-L16-7 : ce qui interdit de publier les valeurs d'une mesure qui se relit pourtant pour son auteur. */
export type MotifValeursNonPubliables = "export_refuse" | "source_non_retenue" | "zone_etude_remplacee";

/** Ce que la révision publiée retient : ses sources (version et empreinte) et sa zone d'étude GeoData. */
export interface RetenusRevision05 { readonly sources: readonly RevisionEtude[]; readonly zoneEtude: string | null }

/**
 * Les valeurs d'une mesure sortent-elles avec la publication ? Trois conditions, dans cet ordre : la couche mesurée est
 * autorisée à l'export ; elle est parmi les sources de la révision, donc nommée et attribuée dans le dossier ; et la zone
 * mesurée est la zone d'étude que le dossier nomme. Le contour de cette zone est comparé ailleurs, pour la mesure
 * (`confirmerResultat`) comme pour l'étude (`zoneEtudePubliee`).
 */
export function motifValeursNonPubliables(ligne: { zone_id: string; version_id: string; empreinte: string }, retenus: RetenusRevision05,
  exportPermis: boolean): MotifValeursNonPubliables | null {
  if (!exportPermis) return "export_refuse";
  if (!retenus.sources.some((s) => s.id === ligne.version_id && s.revision === ligne.empreinte)) return "source_non_retenue";
  return ligne.zone_id === retenus.zoneEtude ? null : "zone_etude_remplacee";
}
