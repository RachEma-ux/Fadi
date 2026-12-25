import type { PointImmersif, TrajetImmersif } from "./navigation-immersive";

export interface ImageGuide {
  readonly sol: PointImmersif;
  readonly appui: string;
}

export interface CurseurLecture {
  readonly images: readonly ImageGuide[];
  indice: number;
  sol: PointImmersif;
}

export function pointsGuide(trajet: Pick<TrajetImmersif, "troncons">): readonly ImageGuide[] {
  const points = trajet.troncons.flatMap((t) => t.points.map((sol) => ({ sol, appui: t.appui })));
  return points.filter(({ sol }, i) => {
    const p = points[i - 1]?.sol;
    return !p || sol.x !== p.x || sol.y !== p.y || sol.z !== p.z;
  });
}

export const delta = (a: PointImmersif, b: PointImmersif): PointImmersif => ({ x: b.x - a.x, y: b.y - a.y, z: b.z - a.z });
export const norme = (p: PointImmersif): number => Math.hypot(p.x, p.y, p.z);
export const somme = (a: PointImmersif, b: PointImmersif): PointImmersif => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });

export function directionLecture(lecture: CurseurLecture): PointImmersif | undefined {
  const devant = lecture.images.find(({ sol }, i) => i >= lecture.indice && norme(delta(lecture.sol, sol)) > 0);
  return devant && delta(lecture.sol, devant.sol);
}

/** Avance uniquement entre deux points consécutifs déjà qualifiés par A12. */
export function avancerLecture(lecture: CurseurLecture, distance: number, noterAppui?: (appui: string) => void) {
  let reste = Math.max(0, distance);
  let direction: PointImmersif | null = null;
  let dernierPoint: PointImmersif | null = null;
  while (lecture.indice < lecture.images.length) {
    const point = lecture.images[lecture.indice]!;
    const ecart = delta(lecture.sol, point.sol);
    const longueur = norme(ecart);
    if (longueur > 0) direction = ecart;
    if (reste < longueur) {
      const part = reste / longueur;
      lecture.sol = somme(lecture.sol, { x: ecart.x * part, y: ecart.y * part, z: ecart.z * part });
      break;
    }
    lecture.sol = point.sol;
    dernierPoint = point.sol;
    lecture.indice++;
    reste -= longueur;
    noterAppui?.(point.appui);
  }
  return { direction, dernierPoint, arrivee: lecture.indice === lecture.images.length };
}
