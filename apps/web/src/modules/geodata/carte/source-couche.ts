/**
 * Source MapLibre d'une couche de la composition : faut-il la recréer ? Oui si son type installé ne correspond plus
 * (couche raster connue après coup, revue Codex C #832) ou, pour une source vectorielle, si le mode de regroupement
 * change (D-GD-40). Aucune source installée : rien à recréer.
 */
export function sourceARecreer(
  typeInstalle: string | undefined,
  raster: boolean,
  regroupementInstalle: boolean | undefined,
  regrouper: boolean,
): boolean {
  if (typeInstalle === undefined) return false;
  if (raster) return typeInstalle !== "raster";
  return typeInstalle !== "vector" || regroupementInstalle !== regrouper;
}
