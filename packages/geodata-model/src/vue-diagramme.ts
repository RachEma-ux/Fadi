/**
 * Point de vue d'un diagramme en 3D (GEO-100) : axonométrie, vue à 1 ou à 2 points de fuite. Fonctions pures, communes à
 * l'aperçu et au fichier 3D. Repère local en mètres : est, nord, haut.
 *
 * Les verticales restent verticales : la vue à points de fuite regarde toujours à l'horizontale, et l'image se déplace dans
 * son plan au lieu de basculer. L'œil est placé devant le diagramme, à une distance égale à la largeur vue ; il n'entre donc
 * jamais dans un volume, quelle que soit sa hauteur.
 */
import { z } from "zod";

export const TYPES_VUE = ["axonometrie", "un-point", "deux-points"] as const;
export type TypeVue = typeof TYPES_VUE[number];
export const ZOOM_VUE = { min: 0.02, max: 100 } as const;
export const HAUTEUR_OEIL_MAX_M = 10_000;

const commun = {
  /** Du centre du diagramme vers l'œil, depuis l'est, dans le sens direct (comme les chapitres du récit). */
  azimutDeg: z.number().min(0).lt(360),
  zoom: z.number().min(ZOOM_VUE.min).max(ZOOM_VUE.max),
  /** Déplacement du centre de l'image, à droite puis en haut : en rayons du diagramme (axonométrie) ou en demi-images. */
  cadre: z.tuple([z.number(), z.number()]).readonly(),
};
const fuite = { ...commun, hauteurOeilM: z.number().min(0).max(HAUTEUR_OEIL_MAX_M) };

export const schemaVueDiagramme = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("axonometrie"), ...commun, elevationDeg: z.number().min(-90).max(90) }),
  z.strictObject({ type: z.literal("un-point"), ...fuite, azimutDeg: commun.azimutDeg.multipleOf(90) }),
  z.strictObject({ type: z.literal("deux-points"), ...fuite }),
]);
export type VueDiagramme = z.output<typeof schemaVueDiagramme>;
export type VueFuite = Extract<VueDiagramme, { hauteurOeilM: number }>;

/** Vue du sud, face au diagramme ; vue du sud-ouest, direction 35°. Elles s'ouvrent à mi-hauteur du diagramme. */
export const AZIMUT_INITIAL = { "un-point": 270, "deux-points": 235 } as const;
export const PAS_PIVOT_DEG: Readonly<Record<TypeVue, number>> = { axonometrie: 15, "un-point": 90, "deux-points": 15 };
export const angleDeg = (deg: number): number => { const a = Math.round(((deg % 360) + 360) % 360 * 100) / 100; return a === 360 ? 0 : a; };
/** Direction du regard, comptée depuis le nord dans le sens des aiguilles d'une montre. */
export const directionRegard = (azimutDeg: number): number => angleDeg(270 - azimutDeg);

type Vec3 = readonly [number, number, number];
/** Sommets d'un calque ; `ecartM` : son décalage vertical quand les calques sont écartés. */
export interface NuageVue { readonly positions: ArrayLike<number>; readonly ecartM?: number }

export interface BoiteVue { readonly min: Vec3; readonly max: Vec3; readonly centre: Vec3; readonly rayon: number }
export function boiteVue(nuages: readonly NuageVue[]): BoiteVue {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const { positions, ecartM = 0 } of nuages) for (let i = 0; i < positions.length; i++) {
    const axe = i % 3, v = positions[i]! + (axe === 2 ? ecartM : 0);
    if (v < min[axe]!) min[axe] = v;
    if (v > max[axe]!) max[axe] = v;
  }
  return {
    min: min as unknown as Vec3, max: max as unknown as Vec3, centre: min.map((v, i) => (v + max[i]!) / 2) as unknown as Vec3,
    rayon: Math.hypot(max[0]! - min[0]!, max[1]! - min[1]!, max[2]! - min[2]!) / 2,
  };
}

/** Repère de l'image : droite, haut, et arrière (de la cible vers l'œil). */
export function axesVue(azimutDeg: number, elevationDeg = 0): { droite: Vec3; haut: Vec3; arriere: Vec3 } {
  // Les quarts de tour tombent juste : une face parallèle à l'image le reste.
  const trig = (deg: number): [number, number] => {
    const quart = deg / 90, r = deg * Math.PI / 180;
    return Number.isInteger(quart) ? ([[1, 0], [0, 1], [-1, 0], [0, -1]] as const)[((quart % 4) + 4) % 4]!.slice() as [number, number] : [Math.cos(r), Math.sin(r)];
  };
  const [c, s] = trig(azimutDeg), [ce, se] = trig(elevationDeg);
  return { droite: [-s, c, 0], haut: [-c * se, -s * se, ce], arriere: [c * ce, s * ce, se] };
}

const produit = (p: ArrayLike<number>, i: number, axe: Vec3) => p[i]! * axe[0] + p[i + 1]! * axe[1] + p[i + 2]! * axe[2];

export interface OeilVue { readonly position: Vec3; readonly proche: number; readonly lointain: number }
/** Place l'œil devant le diagramme rassemblé, à la hauteur donnée au-dessus de son point le plus bas. */
export function placerOeil(nuages: readonly NuageVue[], azimutDeg: number, hauteurOeilM: number): OeilVue {
  const { droite, arriere } = axesVue(azimutDeg);
  let gauche = Infinity, droit = -Infinity, avant = -Infinity, fond = Infinity, bas = Infinity, haut = -Infinity;
  for (const { positions: p } of nuages) for (let i = 0; i < p.length; i += 3) {
    const lateral = produit(p, i, droite), profondeur = produit(p, i, arriere), z = p[i + 2]!;
    gauche = Math.min(gauche, lateral); droit = Math.max(droit, lateral);
    fond = Math.min(fond, profondeur); avant = Math.max(avant, profondeur);
    bas = Math.min(bas, z); haut = Math.max(haut, z);
  }
  // Un tracé vu par la tranche n'a pas de largeur : sa profondeur sert alors de mesure.
  const recul = Math.max(droit - gauche, haut - bas) || avant - fond || 1;
  const milieu = (gauche + droit) / 2, distance = avant + recul;
  return {
    position: [droite[0] * milieu + arriere[0] * distance, droite[1] * milieu + arriere[1] * distance, bas + hauteurOeilM],
    proche: recul * 0.9, lointain: (distance - fond) * 1.1,
  };
}

/** Rectangle occupé par le diagramme dans l'image, pour un éloignement de 1 : centre et demi-dimensions. */
export interface EmpriseImage { readonly centre: readonly [number, number]; readonly demi: readonly [number, number] }
export function empriseImage(nuages: readonly NuageVue[], azimutDeg: number, oeil: OeilVue): EmpriseImage {
  const { droite, arriere } = axesVue(azimutDeg);
  const ox = produit(oeil.position, 0, droite), od = produit(oeil.position, 0, arriere), oz = oeil.position[2];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const { positions: p, ecartM = 0 } of nuages) for (let i = 0; i < p.length; i += 3) {
    const eloignement = od - produit(p, i, arriere);
    const x = (produit(p, i, droite) - ox) / eloignement, y = (p[i + 2]! + ecartM - oz) / eloignement;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return { centre: [(x0 + x1) / 2, (y0 + y1) / 2], demi: [(x1 - x0) / 2, (y1 - y0) / 2] };
}

const MARGE_IMAGE = 1.06;
/** Fenêtre de projection (gauche, droite, bas, haut) pour un éloignement de 1 : le diagramme remplit la largeur ou la hauteur. */
export function fenetreImage(e: EmpriseImage, vue: Pick<VueFuite, "zoom" | "cadre">, largeurSurHauteur: number):
  { gauche: number; droite: number; bas: number; haut: number; unite: number } {
  const unite = Math.max(...e.demi) || 1;
  const demiHauteur = Math.max(e.demi[1], e.demi[0] / largeurSurHauteur, unite * 1e-6) * MARGE_IMAGE / vue.zoom;
  const x = e.centre[0] + vue.cadre[0] * unite, y = e.centre[1] + vue.cadre[1] * unite;
  return { gauche: x - demiHauteur * largeurSurHauteur, droite: x + demiHauteur * largeurSurHauteur, bas: y - demiHauteur, haut: y + demiHauteur, unite };
}

/** Réglage qui remplit l'image avec une autre emprise (calques écartés), exprimé depuis l'emprise de référence. */
export function cadrerSur(reference: EmpriseImage, cible: EmpriseImage, largeurSurHauteur: number): Pick<VueFuite, "zoom" | "cadre"> {
  const unite = Math.max(...reference.demi) || 1;
  const demi = (e: EmpriseImage) => Math.max(e.demi[1], e.demi[0] / largeurSurHauteur) || 1;
  return {
    zoom: Math.min(ZOOM_VUE.max, Math.max(ZOOM_VUE.min, demi(reference) / demi(cible))),
    cadre: [(cible.centre[0] - reference.centre[0]) / unite, (cible.centre[1] - reference.centre[1]) / unite],
  };
}

export type SaisieHauteur = { readonly ok: true; readonly hauteurOeilM: number } | { readonly ok: false; readonly motif: "vide" | "illisible" | "negative" | "trop-haute" };
/** Hauteur saisie, virgule ou point ; une valeur refusée est dite et ne remplace jamais la hauteur en place. */
export function lireHauteurOeil(texte: string): SaisieHauteur {
  const t = texte.trim().replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
  if (!t) return { ok: false, motif: "vide" };
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return { ok: false, motif: "illisible" };
  const v = Number(t);
  return v < 0 ? { ok: false, motif: "negative" } : v > HAUTEUR_OEIL_MAX_M ? { ok: false, motif: "trop-haute" } : { ok: true, hauteurOeilM: v };
}
