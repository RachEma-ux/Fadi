/** Étude des nouvelles typologies de Planche, sans mutation de la scène ni prescription constructive. */
import { TOL, type Vec3 } from "./vecteur.js";

type Point2 = readonly [xM: number, yM: number];
export type MateriauEscalierV2 = "beton" | "bois" | "acier" | "pierre" | "verre" | "mixte" | "autre";
export type ContexteEscalierV2 = "interieur" | "exterieur";
type Donnees = {
  readonly hauteurM: number;
  /** Nombre de hauteurs par parcours départ-arrivée, plancher haut inclus. */
  readonly contremarches: number;
  readonly gironM: number;
  readonly largeurM: number;
  readonly epaisseurM: number;
  /** Informations de conception seulement, aucun dimensionnement ou contrôle réglementaire. */
  readonly materiau: MateriauEscalierV2;
  readonly contexte: ContexteEscalierV2;
  readonly gardeCorps?: { readonly cote: "gauche" | "droite" | "deux"; readonly hauteurM: number };
};
type Radial = {
  readonly rayonInterieurM: number;
  readonly sens: "gauche" | "droite";
  /** Décalage de foulée depuis le bord intérieur. Ancien objet : mi-largeur. */
  readonly fouleeM?: number;
};
export type ParametresTypologieEscalierV2 = Donnees & (
  | ({ readonly type: "courbe" } & Radial)
  | ({
      readonly type: "helicoidal";
      /** Dégagement à vérifier entre tours superposés, déclaré par le concepteur. */
      readonly degagementEntreToursM: number;
    } & Radial)
  | {
      readonly type: "divergent";
      readonly contremarchesAvantPalier: number;
      readonly profondeurPalierM: number;
    }
);
type Volee = "principale" | "gauche" | "droite";
export interface SurfaceEscalierV2 {
  readonly role: "marche" | "palier";
  readonly volee: Volee;
  readonly rang: number;
  /** Contour simple, trigonométrique, sans répéter le premier sommet, dans le repère local (m). */
  readonly contourM: readonly Point2[];
  readonly dessusM: number;
  readonly dessousM: number;
}
export interface AxeGardeCorpsEscalierV2 {
  readonly volee: Volee | "palier";
  readonly cote: "gauche" | "droite";
  /** Axe indicatif, pas un solide ni un contrôle de protection. */
  readonly pointsM: readonly Vec3[];
}
export type ConceptionEscalierV2 = {
  readonly unite: "m";
  readonly type: ParametresTypologieEscalierV2["type"];
  readonly materiau: MateriauEscalierV2;
  readonly contexte: ContexteEscalierV2;
  readonly hauteurMarcheM: number;
  readonly surfaces: readonly SurfaceEscalierV2[];
  readonly axesGardeCorps: readonly AxeGardeCorpsEscalierV2[];
  /** Centres des seuils; ces points ne découpent jamais la dalle et ne représentent pas la trémie. */
  readonly departM: Vec3;
  readonly arriveesM: readonly Vec3[];
};
type Erreur = "dimensions" | "hauteurs" | "typologie" | "rayon" | "rotation" | "degagement" | "palier" | "garde-corps" | "description";
export type ResultatConceptionEscalierV2 =
  | { readonly ok: true; readonly conception: ConceptionEscalierV2 }
  | { readonly ok: false; readonly erreur: Erreur };

const TAU = Math.PI * 2;
const ANGLE_SEGMENT_MAX = Math.PI / 36;
const estDimension = (n: number) => Number.isFinite(n) && n > TOL && n <= 1e4;
const estHauteur = (n: number) => Number.isSafeInteger(n) && n >= 3 && n <= 150;
// Limites numériques du générateur, pas des règles du bâtiment.
const point = ([x, y]: Point2, z: number): Vec3 => ({ x, y, z });
const rect = (x0: number, y0: number, x1: number, y1: number): Point2[] => [[x0,y0], [x1,y0], [x1,y1], [x0,y1]];

/**
 * Repère d'implantation : départ centre (0,0,0), première direction +X, altitude positive.
 * Les N − 1 rangs avant l'arrivée incluent le palier. Chaque parcours divergent atteint
 * la même altitude via N rangs, avec des marches indépendantes après le palier commun.
 * Le giron radial est mesuré le long de l'arc à mi-largeur; le maillage suit ces arcs.
 */
export function concevoirEscalierV2(p: ParametresTypologieEscalierV2): ResultatConceptionEscalierV2 {
  const echec = (erreur: Erreur): ResultatConceptionEscalierV2 => ({ ok: false, erreur });
  if (p.type !== "courbe" && p.type !== "helicoidal" && p.type !== "divergent") return echec("typologie");
  if (![p.hauteurM, p.gironM, p.largeurM, p.epaisseurM].every(estDimension)) return echec("dimensions");
  if (!estHauteur(p.contremarches)) return echec("hauteurs");
  const h = p.hauteurM / p.contremarches;
  if (h <= TOL || p.epaisseurM > h) return echec("dimensions");
  if (!["beton", "bois", "acier", "pierre", "verre", "mixte", "autre"].includes(p.materiau)
    || !["interieur", "exterieur"].includes(p.contexte)) return echec("description");
  const garde = p.gardeCorps;
  if (garde && (!estDimension(garde.hauteurM) || !["gauche", "droite", "deux"].includes(garde.cote))) return echec("garde-corps");

  const surfaces: SurfaceEscalierV2[] = [];
  const axesGardeCorps: AxeGardeCorpsEscalierV2[] = [];
  const arriveesM: Vec3[] = [];
  const nb = p.contremarches - 1;
  const w = p.largeurM;
  const g = p.gironM;
  const ajouter = (role: SurfaceEscalierV2["role"], volee: Volee, rang: number, contourM: Point2[]) => {
    const dessusM = rang * h;
    surfaces.push({ role, volee, rang, contourM, dessusM, dessousM: dessusM - p.epaisseurM });
  };
  const axe = (volee: AxeGardeCorpsEscalierV2["volee"], cote: AxeGardeCorpsEscalierV2["cote"], pts: readonly Vec3[]) => {
    if (garde && (garde.cote === "deux" || garde.cote === cote)) {
      axesGardeCorps.push({ volee, cote, pointsM: pts.map(q => ({ ...q, z: q.z + garde.hauteurM })) });
    }
  };
  if (p.type === "divergent") {
    const k = p.contremarchesAvantPalier;
    const profondeur = p.profondeurPalierM;
    if (!Number.isSafeInteger(k) || k < 2 || k >= nb || !estDimension(profondeur) || profondeur < w) return echec("palier");
    const debut = (k - 1) * g;
    const fin = debut + profondeur;
    const b = w / 2;
    for (let i = 1; i < k; i++) ajouter("marche", "principale", i, rect((i - 1) * g, -b, i * g, b));
    ajouter("palier", "principale", k, rect(debut, -b, fin, b));
    for (let i = k + 1; i <= nb; i++) {
      const y0 = b + (i - k - 1) * g, y1 = y0 + g;
      ajouter("marche", "gauche", i, rect(fin - w, y0, fin, y1));
      ajouter("marche", "droite", i, rect(fin - w, -y1, fin, -y0));
    }
    const bord = b + (nb - k) * g;
    const z = k * h;
    arriveesM.push(point([fin - w / 2, bord], p.hauteurM), point([fin - w / 2, -bord], p.hauteurM));
    axe("principale", "gauche", [point([0,b], h), point([debut,b], z)]);
    axe("principale", "droite", [point([0,-b], h), point([debut,-b], z)]);
    axe("gauche", "gauche", [point([fin - w,b], z), point([fin - w,bord], p.hauteurM)]);
    axe("gauche", "droite", [point([fin,b], z), point([fin,bord], p.hauteurM)]);
    axe("droite", "gauche", [point([fin,-b], z), point([fin,-bord], p.hauteurM)]);
    axe("droite", "droite", [point([fin - w,-b], z), point([fin - w,-bord], p.hauteurM)]);
    // Bord en face de l'entrée et portions latérales hors des deux passages.
    axe("palier", "gauche", [point([fin,0], z), point([fin,b], z)]);
    axe("palier", "droite", [point([fin,0], z), point([fin,-b], z)]);
    if (profondeur - w > TOL) {
      axe("palier", "gauche", [point([debut,b], z), point([fin-w,b], z)]);
      axe("palier", "droite", [point([debut,-b], z), point([fin-w,-b], z)]);
    }
  } else {
    const r = p.rayonInterieurM;
    const median = r + w / 2;
    const foulee = p.fouleeM ?? w / 2;
    if (!Number.isFinite(foulee) || foulee <= TOL || foulee > w) return echec("rayon");
    const increment = g / (r + foulee);
    const total = nb * increment;
    if (!estDimension(r) || (p.sens !== "gauche" && p.sens !== "droite") || r * increment <= TOL) return echec("rayon");
    if (increment >= Math.PI / 2 || (p.type === "courbe" && total > Math.PI)
      || (p.type === "helicoidal" && (total <= Math.PI || total > TAU * 3))) return echec("rotation");
    if (p.type === "helicoidal" && (!estDimension(p.degagementEntreToursM)
      || (total > TAU && Math.floor(TAU / increment) * h - p.epaisseurM < p.degagementEntreToursM))) return echec("degagement");

    const s = p.sens === "gauche" ? 1 : -1;
    const xy = (rayon: number, angle: number): Point2 => [rayon * Math.sin(angle), s * (median - rayon * Math.cos(angle))];
    const subdivisions = Math.ceil(increment / ANGLE_SEGMENT_MAX);
    const angles = Array.from({ length: nb * subdivisions + 1 }, (_, i) => i % subdivisions === 0
      ? (i / subdivisions) * increment
      : (Math.floor(i / subdivisions) + (i % subdivisions) / subdivisions) * increment);
    for (let i = 0; i < nb; i++) {
      const trajet = angles.slice(i * subdivisions, (i + 1) * subdivisions + 1);
      const contour = [...trajet.map(a => xy(r + w, a)), ...trajet.slice().reverse().map(a => xy(r, a))];
      ajouter("marche", "principale", i + 1, s === 1 ? contour : contour.reverse());
    }
    if (garde) {
      for (const cote of ["gauche", "droite"] as const) {
        const rayon = cote === p.sens ? r : r + w;
        axe("principale", cote, angles.map((a, i) => point(xy(rayon, a), i === angles.length - 1 ? p.hauteurM : h * (1 + i / subdivisions))));
      }
    }
    arriveesM.push(point(xy(median,total), p.hauteurM));
  }
  return { ok: true, conception: {
    unite: "m", type: p.type, materiau: p.materiau, contexte: p.contexte, hauteurMarcheM: h,
    surfaces, axesGardeCorps, departM: point([0,0],0), arriveesM,
  } };
}
