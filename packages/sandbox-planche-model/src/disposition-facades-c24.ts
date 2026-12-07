/** Géométrie indépendante du document : le même résultat alimente aperçu et pose atomique. */
export interface RectanglePapierC24 {
  readonly x: number;
  readonly y: number;
  readonly largeur: number;
  readonly hauteur: number;
}
export type QuatreFenêtresC24 = readonly [RectanglePapierC24, RectanglePapierC24, RectanglePapierC24, RectanglePapierC24];

export function disposerFacadesC24(
  zone: RectanglePapierC24, largeur: number, hauteur: number,
  hauteursTitre: readonly [number, number, number, number],
  largeursTitre: readonly [number, number, number, number],
): QuatreFenêtresC24 | null {
  const marge = 8;
  const intervalle = 12;
  if (![zone.x, zone.y, zone.largeur, zone.hauteur, largeur, hauteur, ...hauteursTitre, ...largeursTitre].every(Number.isFinite)
      || largeur <= 0 || hauteur <= 0 || [...hauteursTitre, ...largeursTitre].some(n => n < 0)) return null;
  const cellL = (zone.largeur - 2 * marge - intervalle) / 2;
  const cellH = (zone.hauteur - 2 * marge - intervalle) / 2;
  const reserveTitre = Math.max(...hauteursTitre);
  if (Math.max(largeur, ...largeursTitre) > cellL || hauteur + reserveTitre > cellH) return null;
  const x = zone.x + marge + (cellL - largeur) / 2;
  const y = zone.y + marge + (cellH - hauteur - reserveTitre) / 2;
  const r = (col: number, ligne: number) => ({ x: x + col * (cellL + intervalle), y: y + ligne * (cellH + intervalle), largeur, hauteur });
  return [r(0, 0), r(1, 0), r(0, 1), r(1, 1)];
}
