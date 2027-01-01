import type { StudioPoint } from "../noyau/types.js";

/** Critère de coïncidence d'un contour de dalle, en mètres : le même que la qualification des dalles dans la Planche (Q04, D-012). */
export const TOLERANCE_CONTOUR_DALLE_M = 0.001;

/** Ce qu'un contour de dalle a d'anormal dans sa source. Signalé tel quel : le contour attend l'accord du concepteur. */
export interface AnomaliesContourDalle {
  /** Sommets répétés à la suite dans la source, lus une seule fois ; ni la forme ni l'aire n'en changent. */
  sommetsRepetes: number;
  /** Côtés de 1 mm au plus, gardés. */
  cotesCourts: number;
  /** Paires de côtés non voisins à 1 mm au plus l'un de l'autre, gardées. */
  contacts: number;
}

/** Anomalies d'un contour aux sommets répétés déjà retirés (`sommetsRepetes`) ; `null` : aucune. */
export function anomaliesContourDalle(contour: readonly StudioPoint[], sommetsRepetes: number): AnomaliesContourDalle | null {
  const long = (a: StudioPoint, b: StudioPoint) => Math.hypot(b.x - a.x, b.y - a.y) > TOLERANCE_CONTOUR_DALLE_M;
  const cotesCourts = contour.filter((p, i) => !long(p, contour[(i + 1) % contour.length]!)).length;
  // Les voisins d'un côté court se touchent par lui : ils ne sont pas un contact de plus.
  const net = contour.filter((p, i) => long(p, contour[(i + 1) % contour.length]!)), n = net.length;
  let contacts = 0;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    if (distanceSegments(net[i]!, net[i + 1]!, net[j]!, net[(j + 1) % n]!) <= TOLERANCE_CONTOUR_DALLE_M) contacts++;
  }
  return sommetsRepetes || cotesCourts || contacts ? { sommetsRepetes, cotesCourts, contacts } : null;
}

/** Distance entre deux segments du plan (0 s'ils se coupent). */
export function distanceSegments(p: StudioPoint, q: StudioPoint, r: StudioPoint, s: StudioPoint): number {
  const orient = (a: StudioPoint, b: StudioPoint, c: StudioPoint) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  if (orient(p, q, r) * orient(p, q, s) < 0 && orient(r, s, p) * orient(r, s, q) < 0) return 0;
  const point = (m: StudioPoint, a: StudioPoint, b: StudioPoint) => {
    const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
    const t = l > 0 ? Math.max(0, Math.min(1, ((m.x - a.x) * dx + (m.y - a.y) * dy) / l)) : 0;
    return Math.hypot(m.x - a.x - t * dx, m.y - a.y - t * dy);
  };
  return Math.min(point(p, r, s), point(q, r, s), point(r, p, q), point(s, p, q));
}
