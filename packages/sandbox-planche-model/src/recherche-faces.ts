/**
 * Recherches de la reconstruction d'un plan (`reconstruirePlan`, geometrie-libre.ts) sans comparer chaque face à toutes
 * les autres : avec des milliers de faces séparées dans un même plan, la double boucle bloquait la page. Ces recherches
 * ne décident rien : elles rendent un sur-ensemble des candidats, dans l'ordre d'origine ; l'appelant garde ses tests.
 */

export interface Point2 {
  readonly x: number;
  readonly y: number;
}

/** Au-delà, une région est gardée dans une liste commune au lieu d'être rangée dans chaque case. */
const CASES_MAX = 64;

/**
 * Rend, pour un point, les rangs croissants des polygones dont la boîte (élargie du bruit de calcul) peut le contenir.
 */
export function indexPolygones(polygones: readonly (readonly Point2[])[]): (p: Point2) => readonly number[] {
  const boites = polygones.map((poly) => {
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of poly) {
      if (p.x < x0) x0 = p.x;
      if (p.y < y0) y0 = p.y;
      if (p.x > x1) x1 = p.x;
      if (p.y > y1) y1 = p.y;
    }
    // Une abscisse d'intersection calculée peut dépasser la boîte de quelques bits, proportionnels aux coordonnées.
    const marge = 1e-9 * (1 + Math.max(Math.abs(x0), Math.abs(y0), Math.abs(x1), Math.abs(y1)));
    return { x0: x0 - marge, y0: y0 - marge, x1: x1 + marge, y1: y1 + marge };
  });
  let [gx, gy, dx, dy] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const b of boites) {
    if (b.x0 < gx) gx = b.x0;
    if (b.y0 < gy) gy = b.y0;
    if (b.x1 > dx) dx = b.x1;
    if (b.y1 > dy) dy = b.y1;
  }
  const n = Math.max(1, Math.ceil(Math.sqrt(polygones.length)));
  const px = (dx - gx) / n || 1;
  const py = (dy - gy) / n || 1;
  const colonne = (x: number): number => Math.min(n - 1, Math.max(0, Math.floor((x - gx) / px)));
  const ligne = (y: number): number => Math.min(n - 1, Math.max(0, Math.floor((y - gy) / py)));
  const grands: number[] = [];
  const cases = new Map<number, number[]>();
  boites.forEach((b, rang) => {
    const [i0, i1, j0, j1] = [colonne(b.x0), colonne(b.x1), ligne(b.y0), ligne(b.y1)];
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > CASES_MAX) {
      grands.push(rang);
      return;
    }
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const liste = cases.get(i * n + j);
        if (liste) liste.push(rang);
        else cases.set(i * n + j, [rang]);
      }
    }
  });
  return (p) => {
    if (!(p.x >= gx && p.x <= dx && p.y >= gy && p.y <= dy)) return [];
    const proches = cases.get(colonne(p.x) * n + ligne(p.y));
    if (!proches) return grands;
    return grands.length ? [...grands, ...proches].sort((a, b) => a - b) : proches;
  };
}

/** Sommets d'une boucle, sans départ ni sens : deux boucles égales à une rotation ou une inversion près ont la même clé. */
const cleBoucle = (boucle: readonly string[]): string => [...boucle].sort().join();

/** Rend, pour une boucle, les éléments dont la boucle a les mêmes sommets, dans l'ordre d'origine. */
export function indexBoucles<T>(elements: readonly T[], boucle: (e: T) => readonly string[]): (b: readonly string[]) => readonly T[] {
  const parCle = new Map<string, T[]>();
  for (const e of elements) {
    const cle = cleBoucle(boucle(e));
    const liste = parCle.get(cle);
    if (liste) liste.push(e);
    else parCle.set(cle, [e]);
  }
  return (b) => parCle.get(cleBoucle(b)) ?? [];
}
