// Le rayon, le triangle et la distance sont calculés en double précision.
// À 17 m, 16 epsilon relatifs couvrent environ 6e-14 m, dont les 5e-15 m
// observés sur deux faces coplanaires. Aucun seuil métrique fixe.
const MARGE_RELATIVE = 16 * Number.EPSILON;

/** Impacts du raycaster par distance croissante. Ancrer la marge sur le
 * premier impact valide empêche une chaîne de quasi-égalités de l'élargir. */
export function choisirImpactVisible<T extends { distance: number; object: { renderOrder: number } }>(
  impacts: readonly T[], resoudre: (impact: T) => string | null,
): string | null {
  let premier: number | undefined;
  let rang = -Infinity;
  let choix: string | null = null;
  for (const impact of impacts) {
    const { distance, object } = impact;
    if (!Number.isFinite(distance) || distance < 0) continue;
    if (premier !== undefined && distance - premier > premier * MARGE_RELATIVE) break;
    const id = resoudre(impact);
    if (id === null) continue;
    premier ??= distance;
    if (object.renderOrder > rang) {
      rang = object.renderOrder;
      choix = id;
    }
  }
  return choix;
}
