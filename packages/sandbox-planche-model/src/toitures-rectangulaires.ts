/** Géométrie pure partagée par l'outil natif et embarquée dans « Toitures et combles » ; aucun import. */
export type TypePansRectangulaires = "1" | "2" | "4";
export type PointPanRectangulaire = readonly [x: number, y: number, z: number];
export interface ToitureRectangulaire {
  egout: number;
  faitage: number;
  couverture: number;
  comble: number;
  pans: PointPanRectangulaire[][];
  hauteur: (x: number, y: number) => number;
  faitiere: readonly [PointPanRectangulaire, PointPanRectangulaire] | null;
}

export function calculToitureRectangulaire(L: number, W: number, type: TypePansRectangulaires, t: number, d: number): ToitureRectangulaire {
  const demi = Math.min(L, W) / 2;
  const h = (type === "4" ? demi : W / 2) * t;
  const egout = -d * t;
  const faitage = type === "1" ? (W + d) * t : h;
  const couverture = (L + 2 * d) * (W + 2 * d) * Math.sqrt(1 + t * t);
  const comble = type === "1" ? L * W * W * t / 2 : type === "4" ? h * Math.min(L, W) * (3 * Math.max(L, W) - Math.min(L, W)) / 6 : L * W * h / 2;
  const hauteur = (x: number, y: number) => t * (type === "1" ? y : type === "2" ? Math.min(y, W-y) : Math.min(x, L-x, y, W-y));
  const faitiere: ToitureRectangulaire["faitiere"] = type === "1" ? null
    : type === "2" ? [[-d, W/2, h], [L+d, W/2, h]]
    : Math.abs(L-W) <= 1e-9 ? null : L>W ? [[demi, W/2, h], [L-demi, W/2, h]]
    : [[L/2, demi, h], [L/2, W-demi, h]];
  let pans: PointPanRectangulaire[][];
  if (type === "1") {
    pans = [[[-d, -d, egout], [L + d, -d, egout], [L + d, W + d, faitage], [-d, W + d, faitage]]];
  } else if (type === "2") {
    pans = [
      [[-d, -d, egout], [L + d, -d, egout], [L + d, W / 2, h], [-d, W / 2, h]],
      [[-d, W + d, egout], [-d, W / 2, h], [L + d, W / 2, h], [L + d, W + d, egout]],
    ];
  } else if (L < W) {
    // Même ordre de parois après une rotation ; le faîtage suit le côté long.
    pans = calculToitureRectangulaire(W, L, type, t, d).pans.map(p => p.map(([s, r, z]) => [L - r, s, z]));
  } else {
    const s0: PointPanRectangulaire = [demi, W / 2, h];
    const s1: PointPanRectangulaire = [L - demi, W / 2, h];
    const avecFaitiere = L - 2 * demi > 1e-9;
    pans = [
      [[-d, -d, egout], [L + d, -d, egout], ...(avecFaitiere ? [s1, s0] : [s0])],
      [[L + d, W + d, egout], [-d, W + d, egout], ...(avecFaitiere ? [s0, s1] : [s0])],
      [[-d, W + d, egout], [-d, -d, egout], s0],
      [[L + d, -d, egout], [L + d, W + d, egout], avecFaitiere ? s1 : s0],
    ];
  }
  return { egout, faitage, couverture, comble, pans, hauteur, faitiere };
}
