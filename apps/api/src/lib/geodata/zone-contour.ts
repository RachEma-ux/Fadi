/**
 * Studio 05 / GeoData (migration 0183) : une référence à la révision R d'une zone vaut pour sa révision courante C
 * tant que le contour n'a pas changé depuis R, c'est-à-dire `revision_geometrie <= R <= C`. Un renommage ou un texte
 * changé augmente la révision sans toucher au contour ; une géométrie, une réparation, un archivage le changent.
 */
export function memeContour(zone: { readonly revision: number; readonly revision_geometrie: number | null }, citee: number): boolean {
  const contour = zone.revision_geometrie ?? zone.revision;
  return Number.isSafeInteger(citee) && contour <= citee && citee <= zone.revision;
}

/** Prédicat SQL équivalent sur l'alias `z` : la zone porte le contour de la révision passée en paramètre `$n`. */
export const contourDeRevisionSql = (alias: string, parametre: string) =>
  `${alias}.revision >= ${parametre} AND coalesce(${alias}.revision_geometrie, ${alias}.revision) <= ${parametre}`;
