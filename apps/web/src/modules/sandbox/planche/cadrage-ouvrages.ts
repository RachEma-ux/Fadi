/**
 * Cadrage de l'ouverture : la vue se règle sur ce qui a de la hauteur (murs, dalles, toiture, rampe). Ce qui est à plat, la
 * parcelle ou un tracé au sol, ne compte que si rien d'autre n'est dessiné. Et précision de la profondeur selon la
 * distance. Calculs purs, sans three.js.
 */
import type { Vec3 } from "@parcours/sandbox-planche-model";

export type Marges = { readonly gauche: number; readonly droite: number; readonly haut: number; readonly bas: number };
export type Boite = { readonly min: Vec3; readonly max: Vec3 };

/** En deçà (m), un trait est tenu pour horizontal. */
const TOLERANCE_HAUTEUR = 1e-3;

/** Extrémités des arêtes qui ne sont pas horizontales ; vide si le dessin est entièrement à plat. */
export const pointsOuvrages = (aretes: readonly { readonly a: Vec3; readonly b: Vec3 }[]): Vec3[] =>
  aretes.flatMap(({ a, b }) => (Math.abs(a.z - b.z) > TOLERANCE_HAUTEUR ? [a, b] : []));

/** Repère de la caméra : droite et haut de l'écran, direction du regard (trois vecteurs unitaires perpendiculaires). */
export type RepereVue = { readonly droite: Vec3; readonly haut: Vec3; readonly avant: Vec3 };
/** Demi-angles libres autour de l'axe du regard, en tangentes. */
export type Tangentes = Marges;

const scalaire = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;

/**
 * Plus proche position de l'œil, sans tourner la caméra, d'où tous les points tiennent entre les quatre tangentes ; dans le
 * sens qui a de la place, le dessin est centré. `profondeur` : du plan de l'œil au milieu des points.
 */
export function cadrageSerre(points: readonly Vec3[], r: RepereVue, t: Tangentes): { readonly oeil: Vec3; readonly profondeur: number } | null {
  if (points.length === 0) return null;
  const axe = (direction: Vec3, plus: number, moins: number) => {
    let a = -Infinity;
    let b = -Infinity;
    for (const p of points) {
      const u = scalaire(p, direction);
      const w = scalaire(p, r.avant);
      a = Math.max(a, u - plus * w);
      b = Math.max(b, -u - moins * w);
    }
    return { recul: -(a + b) / (plus + moins), centre: (w: number) => (a + plus * w - b - moins * w) / 2 };
  };
  const h = axe(r.droite, t.droite, t.gauche);
  const v = axe(r.haut, t.haut, t.bas);
  let proche = Infinity;
  let loin = -Infinity;
  for (const p of points) {
    const w = scalaire(p, r.avant);
    proche = Math.min(proche, w);
    loin = Math.max(loin, w);
  }
  // Jamais plus près que 0,5 m du premier point : un point seul ou un trait vu en bout reste devant l'œil.
  const w = Math.min(h.recul, v.recul, proche - 0.5);
  const x = h.centre(w);
  const y = v.centre(w);
  return {
    oeil: {
      x: r.droite.x * x + r.haut.x * y + r.avant.x * w,
      y: r.droite.y * x + r.haut.y * y + r.avant.y * w,
      z: r.droite.z * x + r.haut.z * y + r.avant.z * w,
    },
    profondeur: (proche + loin) / 2 - w,
  };
}

/**
 * Tangentes libres de part et d'autre du centre d'une vue de `taille` px, en part de la demi-vue : marges `a` et `b`
 * retirées, puis un vingtième de ce qui reste de chaque côté. Zone de 50 px au moins, même entre deux panneaux larges.
 */
export function zoneLibre(a: number, b: number, taille: number): readonly [number, number] {
  const centre = a + (taille - a - b) / 2;
  const demi = Math.max(50, taille - a - b) * 0.45;
  return [(taille / 2 - (centre - demi)) / (taille / 2), (centre + demi - taille / 2) / (taille / 2)];
}

/** Plan avant de la caméra au plus près (m) : vue intérieure, ou œil au ras du dessin. */
export const PROCHE_MINIMAL = 0.02;
/** Le plan avant reste à un deux-centième de la distance au dessin : rien du dessin ne peut le toucher. */
const PART_PROCHE = 1 / 200;

/**
 * Plan avant selon la distance de l'œil à la boîte du dessin. Un plan avant fixe de 2 cm laisse, à 200 m, un pas de
 * profondeur de plus de 10 cm : les traits de sous une dalle passent alors au travers.
 */
export function planProche(oeil: Vec3, boite: Boite | null): number {
  if (!boite) return PROCHE_MINIMAL;
  const ecart = (p: number, min: number, max: number) => Math.max(min - p, 0, p - max);
  const d = Math.hypot(ecart(oeil.x, boite.min.x, boite.max.x), ecart(oeil.y, boite.min.y, boite.max.y), ecart(oeil.z, boite.min.z, boite.max.z));
  return Math.max(PROCHE_MINIMAL, d * PART_PROCHE);
}
