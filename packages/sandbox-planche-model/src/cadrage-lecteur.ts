/**
 * Cadrage de l'arrivée dans le lecteur : le bâtiment tient en entier dans la partie de l'écran
 * que les textes et les boutons laissent libre. La direction de la vue ne change pas : la caméra avance ou recule sur son
 * axe, et l'image glisse ; ni le plan de vol ni les textes ne bougent.
 */
import type { Vec3 } from "./vecteur.js";
import { optiqueRedressee, placeRedressee } from "./verticales-droites.js";
import type { RectangleEcran } from "./visibilite-etiquettes.js";

export interface CadrageLecteur {
  /** Distance à la visée, en proportion de celle du plan de vol. */
  readonly facteur: number;
  /** Glissement de l'image, en pixels, vers la droite et vers le bas. */
  readonly dx: number;
  readonly dy: number;
}
export const CADRAGE_NEUTRE: CadrageLecteur = { facteur: 1, dx: 0, dy: 0 };

/** Part de la zone libre que le bâtiment occupe au plus. */
const REMPLISSAGE = 0.94;

/** Rectangle libre de l'écran où une image de ce format (largeur / hauteur) tient la plus grande. */
export function zoneLibre(largeur: number, hauteur: number, obstacles: readonly RectangleEcran[], format: number): RectangleEcran {
  const bornes = (max: number, l: readonly number[]) => [...new Set([0, max, ...l.filter((v) => v > 0 && v < max)])].sort((a, b) => a - b);
  const xs = bornes(largeur, obstacles.flatMap((o) => [o.x0, o.x1])), ys = bornes(hauteur, obstacles.flatMap((o) => [o.y0, o.y1]));
  let zone: RectangleEcran = { x0: 0, y0: 0, x1: largeur, y1: hauteur }, max = 0;
  for (const x0 of xs)
    for (const x1 of xs)
      for (const y0 of ys)
        for (const y1 of ys) {
          const l = Math.min(x1 - x0, (y1 - y0) * format);
          if (l <= max + 1e-6 || obstacles.some((o) => o.x0 < x1 && o.x1 > x0 && o.y0 < y1 && o.y1 > y0)) continue;
          max = l;
          zone = { x0, y0, x1, y1 };
        }
  return zone;
}

/** Points extrêmes d'un nuage dans une cinquantaine de directions : assez pour connaître son emprise à l'écran. */
export function pointsExtremes(parcourir: (voir: (x: number, y: number, z: number) => void) => void): Vec3[] {
  const directions: (readonly [number, number, number])[] = [[0, 0, 1], [0, 0, -1]];
  for (let i = 0; i < 16; i++) for (const z of [-0.6, 0, 0.6]) directions.push([Math.cos((i * Math.PI) / 8), Math.sin((i * Math.PI) / 8), z]);
  const max = directions.map(() => -Infinity), points: Vec3[] = [];
  parcourir((x, y, z) => {
    for (let k = 0; k < directions.length; k++) {
      const d = directions[k]!, v = x * d[0] + y * d[1] + z * d[2];
      if (v > max[k]!) {
        max[k] = v;
        points[k] = { x, y, z };
      }
    }
  });
  return points;
}

export interface VueACadrer {
  readonly position: Vec3;
  readonly cible: Vec3;
  /** Champ vertical, en degrés. */
  readonly champ: number;
  readonly largeur: number;
  readonly hauteur: number;
  /** Vue à verticales droites : l'emprise est celle de l'image redressée. */
  readonly verticales?: boolean;
}

/** Emprise à l'écran des points, caméra au facteur donné ; `null` si l'un d'eux passe derrière elle. */
function emprise(v: VueACadrer, points: readonly Vec3[], facteur: number): RectangleEcran | null {
  const { position: p, cible: q } = v;
  const f = [q.x - p.x, q.y - p.y, q.z - p.z], lf = Math.hypot(f[0]!, f[1]!, f[2]!) || 1;
  const a = f.map((x) => x / lf) as [number, number, number];
  // Verticale = Z ; une vue parfaitement verticale garde l'axe des X à droite.
  const h = Math.hypot(a[0], a[1]), d = h > 1e-6 ? [a[1] / h, -a[0] / h, 0] : [1, 0, 0];
  const u = [d[1]! * a[2] - d[2]! * a[1], d[2]! * a[0] - d[0]! * a[2], d[0]! * a[1] - d[1]! * a[0]];
  const o = [q.x - a[0] * lf * facteur, q.y - a[1] * lf * facteur, q.z - a[2] * lf * facteur];
  const redressee = { position: { x: o[0]!, y: o[1]!, z: o[2]! }, cible: q, champDeVision: v.champ };
  const droites = v.verticales === true && optiqueRedressee(redressee) !== null;
  const k = v.hauteur / 2 / Math.tan((v.champ * Math.PI) / 360);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of points) {
    const w = [s.x - o[0]!, s.y - o[1]!, s.z - o[2]!];
    const z = w[0]! * a[0] + w[1]! * a[1] + w[2]! * a[2];
    if (z < 1e-3 * lf) return null;
    let x = v.largeur / 2 + (k * (w[0]! * d[0]! + w[1]! * d[1]! + w[2]! * d[2]!)) / z, y = v.hauteur / 2 - (k * (w[0]! * u[0]! + w[1]! * u[1]! + w[2]! * u[2]!)) / z;
    if (droites) {
      const place = placeRedressee(redressee, s);
      if (!place) return null;
      x = v.largeur / 2 + (place.x * v.hauteur) / 2;
      y = v.hauteur / 2 - (place.y * v.hauteur) / 2;
    }
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1 };
}

/**
 * Cadre le volume (`points` : ses sommets extrêmes) dans la place laissée par `obstacles`. `approcher` : sur un écran étroit,
 * la caméra peut aussi avancer pour remplir la largeur ; sur un écran large, elle garde sa distance tant que le volume tient.
 */
export function cadrerVolume(v: VueACadrer, points: readonly Vec3[], obstacles: readonly RectangleEcran[], approcher: boolean): CadrageLecteur {
  const depart = points.length ? emprise(v, points, 1) : null;
  if (!(v.largeur > 0) || !(v.hauteur > 0) || (points.length > 0 && !depart && !approcher) || !points.length) return CADRAGE_NEUTRE;
  const reference = depart ?? emprise(v, points, 8);
  if (!reference) return CADRAGE_NEUTRE;
  const zone = zoneLibre(v.largeur, v.hauteur, obstacles, (reference.x1 - reference.x0) / Math.max(1, reference.y1 - reference.y0));
  const tient = (f: number) => {
    const e = emprise(v, points, f);
    return e !== null && e.x1 - e.x0 <= REMPLISSAGE * (zone.x1 - zone.x0) && e.y1 - e.y0 <= REMPLISSAGE * (zone.y1 - zone.y0);
  };
  let facteur = 1;
  if (approcher || !tient(1)) {
    // Plus la caméra est loin, plus l'emprise est petite : dichotomie, de tout près à dix fois plus loin.
    let [pres, loin] = [approcher ? 0.1 : 1, 10];
    if (!tient(loin)) return CADRAGE_NEUTRE;
    for (let i = 0; i < 30; i++) {
      const m = Math.sqrt(pres * loin);
      if (tient(m)) loin = m;
      else pres = m;
    }
    facteur = loin;
  }
  const e = emprise(v, points, facteur)!;
  return { facteur, dx: (zone.x0 + zone.x1 - e.x0 - e.x1) / 2, dy: (zone.y0 + zone.y1 - e.y0 - e.y1) / 2 };
}

/** Part de la largeur d'un écran en hauteur que le bâtiment occupe dans une vue d'ensemble. */
const LARGEUR_ENSEMBLE = 2 / 3;

/**
 * Distance de la vue d'ensemble sur un écran en hauteur (téléphone), en proportion de celle du plan de vol : le bâtiment
 * occupe les deux tiers de la largeur. Il reste aussi dans les deux tiers de la hauteur, sous la marque et sur le titre.
 */
export function facteurEnsemble(v: VueACadrer, points: readonly Vec3[]): number | null {
  if (!(v.largeur > 0) || !(v.hauteur > v.largeur) || !points.length) return null;
  const tient = (f: number) => {
    const e = emprise(v, points, f);
    return e !== null && e.x1 - e.x0 <= LARGEUR_ENSEMBLE * v.largeur && e.y1 - e.y0 <= LARGEUR_ENSEMBLE * v.hauteur;
  };
  let pres = 0.1, loin = 20;
  if (!tient(loin)) return null;
  for (let i = 0; i < 30; i++) {
    const m = Math.sqrt(pres * loin);
    if (tient(m)) loin = m;
    else pres = m;
  }
  return loin;
}

/** Bandes du haut (marque, boutons) et du bas (navigation), en pixels, que le bâtiment levé laisse libres. */
const BANDE = 92;

/**
 * Cadre un bâtiment dont un calque animé s'écarte : ce qui se lève et ce qui reste tiennent dans l'image. La vue du plan ne
 * change pas si tout y tient déjà ; sinon la caméra recule sur son axe et l'image glisse.
 */
export function cadrerLeve(v: VueACadrer, points: readonly Vec3[]): CadrageLecteur {
  if (!(v.largeur > 0) || !(v.hauteur > 3 * BANDE) || !points.length) return CADRAGE_NEUTRE;
  const l = REMPLISSAGE * v.largeur, h = v.hauteur - 2 * BANDE, x0 = (v.largeur - l) / 2;
  const depart = emprise(v, points, 1);
  if (depart && depart.x0 >= x0 && depart.x1 <= x0 + l && depart.y0 >= BANDE && depart.y1 <= BANDE + h) return CADRAGE_NEUTRE;
  const tient = (f: number) => {
    const e = emprise(v, points, f);
    return e !== null && e.x1 - e.x0 <= l && e.y1 - e.y0 <= h;
  };
  let [pres, loin] = [1, 20];
  if (!tient(loin)) return CADRAGE_NEUTRE;
  if (tient(1)) loin = 1;
  else
    for (let i = 0; i < 30; i++) {
      const m = Math.sqrt(pres * loin);
      if (tient(m)) loin = m;
      else pres = m;
    }
  const e = emprise(v, points, loin)!;
  return { facteur: loin, dx: (v.largeur - e.x0 - e.x1) / 2, dy: (v.hauteur - e.y0 - e.y1) / 2 };
}

/** Rapproche le cadrage montré du cadrage voulu, sans à-coup ; il s'y arrête franchement. */
export function amortirCadrage(a: CadrageLecteur, b: CadrageLecteur, dt: number): CadrageLecteur {
  const k = 1 - Math.exp(-6 * dt);
  if (Math.abs(a.facteur - b.facteur) < 1e-3 && Math.abs(a.dx - b.dx) < 0.3 && Math.abs(a.dy - b.dy) < 0.3) return b;
  return { facteur: a.facteur + (b.facteur - a.facteur) * k, dx: a.dx + (b.dx - a.dx) * k, dy: a.dy + (b.dy - a.dy) * k };
}
