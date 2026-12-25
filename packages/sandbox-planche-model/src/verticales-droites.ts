/**
 * PL1-221 : perspective à verticales droites (deux points de fuite), comme un objectif à décentrement. La caméra garde
 * son œil ; elle regarde à l'horizontale et l'image est décalée, si bien que la cible reste au centre et à la même taille.
 */
import { add, dot, len, normalize, scale, sub, type Vec3 } from "./vecteur.js";

/** Jusqu'à cette pente du regard (degrés), les verticales sont exactement droites. */
export const PENTE_VERTICALES_DROITES = 60;
/** À partir de cette pente, la perspective ordinaire : vu d'en haut, un bâtiment redressé serait étiré sans mesure. */
export const PENTE_PERSPECTIVE = 80;

export interface OptiqueRedressee {
  /** Direction de la caméra qui rend l'image (unitaire) ; horizontale quand les verticales sont droites. */
  readonly avant: Vec3;
  /** Champ vertical (degrés) de cette caméra. */
  readonly champ: number;
  /** Tangente de la cible au-dessus de l'axe de cette caméra : le décalage de l'image. */
  readonly decalage: number;
  /** Cosinus de l'angle entre le regard et l'axe : la cible est à `cosinus` × distance le long de l'axe. */
  readonly cosinus: number;
}

/** Optique qui redresse les verticales ; `part` (0 à 1) sert au passage d'une vue à l'autre. `null` : perspective ordinaire. */
export function optiqueRedressee(v: { readonly position: Vec3; readonly cible: Vec3; readonly champDeVision: number }, part = 1): OptiqueRedressee | null {
  const regard = sub(v.cible, v.position);
  const h = Math.hypot(regard.x, regard.y);
  if (!(len(regard) > 1e-9) || !(h > 1e-9 * len(regard))) return null;
  const pente = Math.atan2(regard.z, h);
  const degres = (Math.abs(pente) * 180) / Math.PI;
  const k = Math.min(1, Math.max(0, (PENTE_PERSPECTIVE - degres) / (PENTE_PERSPECTIVE - PENTE_VERTICALES_DROITES)));
  const redresse = pente * k * k * (3 - 2 * k) * Math.min(1, Math.max(0, part));
  if (redresse === 0) return degres < 1e-9 && part > 0 ? { avant: normalize(regard), champ: v.champDeVision, decalage: 0, cosinus: 1 } : null;
  const axe = pente - redresse;
  const c = Math.cos(axe) / h;
  const cosinus = Math.cos(redresse);
  return {
    avant: { x: regard.x * c, y: regard.y * c, z: Math.sin(axe) },
    champ: (Math.atan(Math.tan((v.champDeVision * Math.PI) / 360) / cosinus) * 360) / Math.PI,
    decalage: Math.tan(redresse),
    cosinus,
  };
}

/** Place d'un point dans l'image (−1 à 1 du bas au haut, même unité en largeur) ; pour les contrôles. `null` : derrière l'œil. */
export function placeRedressee(v: { readonly position: Vec3; readonly cible: Vec3; readonly champDeVision: number }, p: Vec3, part = 1): { readonly x: number; readonly y: number } | null {
  const o = optiqueRedressee(v, part);
  if (!o) return null;
  const droite = normalize({ x: o.avant.y, y: -o.avant.x, z: 0 });
  const haut = normalize(add({ x: 0, y: 0, z: 1 }, scale(o.avant, -o.avant.z)));
  const d = sub(p, v.position);
  const z = dot(d, o.avant);
  if (!(z > 1e-9)) return null;
  const t = Math.tan((o.champ * Math.PI) / 360);
  return { x: dot(d, droite) / z / t, y: (dot(d, haut) / z - o.decalage) / t };
}
