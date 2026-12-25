/**
 * Distances et projection de plan sur l'ellipsoïde WGS 84 (GEO-108). Pur.
 *
 * `distanceEllipsoide` suit la méthode inverse de Vincenty (1975) ; `projectionLocale` est une azimutale équidistante
 * centrée sur la feuille : la distance au centre est vraie, l'écart d'échelle ailleurs croît avec le carré de
 * l'éloignement. Aucune valeur n'est supposée : l'écart d'une feuille se calcule en comparant les deux.
 */
const A = 6_378_137;
const F = 1 / 298.257223563;
const E2 = F * (2 - F);
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

export type LonLat = readonly [number, number];

/** Distance géodésique en mètres ; `null` si le calcul ne converge pas (points presque aux antipodes). */
export function distanceEllipsoide([lon1, lat1]: LonLat, [lon2, lat2]: LonLat): number | null {
  if (lon1 === lon2 && lat1 === lat2) return 0;
  const b = A * (1 - F);
  const u1 = Math.atan((1 - F) * Math.tan(rad(lat1))), u2 = Math.atan((1 - F) * Math.tan(rad(lat2)));
  const l = rad(lon2 - lon1);
  const [s1, c1, s2, c2] = [Math.sin(u1), Math.cos(u1), Math.sin(u2), Math.cos(u2)];
  let lambda = l;
  for (let i = 0; i < 200; i++) {
    const sl = Math.sin(lambda), cl = Math.cos(lambda);
    const ss = Math.hypot(c2 * sl, c1 * s2 - s1 * c2 * cl);
    if (ss === 0) return 0;
    const cs = s1 * s2 + c1 * c2 * cl;
    const sigma = Math.atan2(ss, cs);
    const sa = (c1 * c2 * sl) / ss;
    const ca2 = 1 - sa * sa;
    const c2m = ca2 === 0 ? 0 : cs - (2 * s1 * s2) / ca2;
    const c = (F / 16) * ca2 * (4 + F * (4 - 3 * ca2));
    const avant = lambda;
    lambda = l + (1 - c) * F * sa * (sigma + c * ss * (c2m + c * cs * (2 * c2m * c2m - 1)));
    if (Math.abs(lambda - avant) < 1e-12) {
      const k = (ca2 * (A * A - b * b)) / (b * b);
      const g = 1 + (k / 16384) * (4096 + k * (-768 + k * (320 - 175 * k)));
      const h = (k / 1024) * (256 + k * (-128 + k * (74 - 47 * k)));
      const ds = h * ss * (c2m + (h / 4) * (cs * (2 * c2m * c2m - 1) - (h / 6) * c2m * (4 * ss * ss - 3) * (4 * c2m * c2m - 3)));
      return b * g * (sigma - ds);
    }
  }
  return null;
}

export interface ProjectionLocale {
  /** Mètres vers l'est et vers le nord depuis le centre. */
  readonly projeter: (p: LonLat) => readonly [number, number];
  readonly retrouver: (m: readonly [number, number]) => LonLat;
}

/** Azimutale équidistante centrée en `centre`, nord en haut. */
export function projectionLocale([lon0, lat0]: LonLat): ProjectionLocale {
  const [l0, p0] = [rad(lon0), rad(lat0)];
  const [sl, cl, sp, cp] = [Math.sin(l0), Math.cos(l0), Math.sin(p0), Math.cos(p0)];
  const terre = (lon: number, lat: number) => {
    const n = A / Math.sqrt(1 - E2 * Math.sin(lat) ** 2);
    return [n * Math.cos(lat) * Math.cos(lon), n * Math.cos(lat) * Math.sin(lon), n * (1 - E2) * Math.sin(lat)] as const;
  };
  const [x0, y0, z0] = terre(l0, p0);
  const n0 = A / Math.sqrt(1 - E2 * sp * sp);
  const m0 = (A * (1 - E2)) / (1 - E2 * sp * sp) ** 1.5;
  const projeter = ([lon, lat]: LonLat): readonly [number, number] => {
    const [x, y, z] = terre(rad(lon), rad(lat));
    const [dx, dy, dz] = [x - x0, y - y0, z - z0];
    const est = -sl * dx + cl * dy, nord = -sp * cl * dx - sp * sl * dy + cp * dz;
    const corde = Math.hypot(dx, dy, dz), plan = Math.hypot(est, nord);
    if (plan === 0) return [0, 0];
    // Longueur de l'arc d'après la corde, avec le rayon de l'ellipsoïde dans la direction visée (Euler).
    const r = 1 / ((nord / plan) ** 2 / m0 + (est / plan) ** 2 / n0);
    const arc = 2 * r * Math.asin(Math.min(1, corde / (2 * r)));
    return [(est / plan) * arc, (nord / plan) * arc];
  };
  const retrouver = (cible: readonly [number, number]): LonLat => {
    // Départ sur la sphère, puis corrections successives : la projection elle-même fait foi.
    let lon = lon0 + deg(cible[0] / (n0 * cp)), lat = lat0 + deg(cible[1] / m0);
    lat = Math.max(-89.9, Math.min(89.9, lat));
    for (let i = 0; i < 50; i++) {
      const [e, n] = projeter([lon, lat]);
      const [de, dn] = [cible[0] - e, cible[1] - n];
      if (Math.hypot(de, dn) < 1e-4) break;
      lon += deg(de / (n0 * Math.max(0.01, Math.cos(rad(lat))))) * 0.9;
      lat = Math.max(-89.9, Math.min(89.9, lat + deg(dn / m0) * 0.9));
    }
    return [lon, lat];
  };
  return { projeter, retrouver };
}
