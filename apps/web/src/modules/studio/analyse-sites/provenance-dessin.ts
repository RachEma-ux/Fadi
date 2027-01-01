/** Provenance écrite avec une variante dessinée : elle dit d'où vient le contour tel qu'il est créé, pas d'où il est parti. */
interface PointEcrit { readonly x: string; readonly y: string }
export interface OrigineDessin { readonly detail: string; readonly points: readonly PointEcrit[] }

const LONGUEUR_MAX = 200;
const MODIFIE = ", puis modifié";
const memes = (a: readonly PointEcrit[], b: readonly PointEcrit[]) =>
  a.length === b.length && a.every((p, i) => p.x === b[i]!.x && p.y === b[i]!.y);

/** Un contour entièrement effacé ne garde rien de sa source : la suite est un dessin libre. */
export const origineApres = (origine: OrigineDessin | null, points: readonly PointEcrit[]): OrigineDessin | null => points.length ? origine : null;

export function provenanceDuDessin(origine: OrigineDessin | null, points: readonly PointEcrit[]): string {
  if (!origine) return "Studio 05, dessin dans le repère de la zone d’étude";
  const suite = memes(origine.points, points) ? "" : MODIFIE;
  return origine.detail.slice(0, LONGUEUR_MAX - suite.length) + suite;
}
