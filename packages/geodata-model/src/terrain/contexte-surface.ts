/**
 * Contexte d'une surface (PLA-110) : objets dont un relevé indépendant archivé atteste la place sur la même version de
 * relief. Le serveur relit les relevés ; la demande ne porte que la version et la zone. Un objet sans preuve complète est
 * nommé avec son motif ; un volume dont une cote manque garde `null` et ne s'extrude jamais.
 */
import { espacementMetrique } from "./analyse.js";
import type { DemandeSurface, RecuSurface } from "./surface.js";

export const FORMAT_CONTEXTE_SURFACE = "geodata.contexte-surface/1";
export const THEMES_CONTEXTE = ["bati", "routes", "vegetation", "modeles-importes"] as const;
export type ThemeContexte = (typeof THEMES_CONTEXTE)[number];
/** Objets relus en une demande : chacun relit ses fiches, ses droits et le relief. */
export const PLAFOND_OBJETS_CONTEXTE = 24;

export interface VolumeContexte {
  readonly id: string;
  /** Contour dans le repère natif du relief, non refermé. */
  readonly contour: readonly (readonly [x: number, y: number])[];
  /** Altitudes dans la référence verticale du relief ; `null` : cote non relevée. */
  readonly bas: number | null;
  readonly haut: number | null;
}
export type MotifContexte = "releve" | "relief" | "placement" | "budget";
export type ObjetContexte = { readonly theme: ThemeContexte | null; readonly code: string | null } & (
  | { readonly etat: "place"; readonly position: readonly [x: number, y: number]; readonly altitude: number; readonly volumes: readonly VolumeContexte[]; readonly attribution: string; readonly licence: string }
  | { readonly etat: "non-place"; readonly motif: MotifContexte; readonly detail: string | null });

export interface RecuContexte {
  readonly format: typeof FORMAT_CONTEXTE_SURFACE;
  readonly versionId: string;
  readonly empreinte: string;
  readonly srid: number;
  readonly objets: readonly ObjetContexte[];
  /** D'autres relevés existent dans la zone, au-delà du plafond. */
  readonly tronque: boolean;
}
export type DemandeContexte = Pick<DemandeSurface, "versionId" | "empreinte" | "emprise">;

/** Un volume s'extrude seulement entre deux cotes relevées, la plus haute au-dessus. */
export const volumeExtrudable = (v: VolumeContexte): v is VolumeContexte & { readonly bas: number; readonly haut: number } =>
  v.bas !== null && v.haut !== null && v.haut > v.bas;

/** Le contexte ne se pose que sur la surface exacte pour laquelle il a été relu. */
export const contexteDeLaSurface = (c: RecuContexte, r: RecuSurface): boolean =>
  c.format === FORMAT_CONTEXTE_SURFACE && c.versionId === r.versionId && c.empreinte === r.empreinte && c.srid === r.srid && Array.isArray(c.objets);

/** Position native → mètres locaux de `grilleLocaleSurface` (même origine, mêmes axes). */
export function positionLocaleSurface(r: RecuSurface, [x, y]: readonly [number, number]): { readonly x: number; readonly y: number } {
  const { largeur, hauteur, origine, pas, facteur } = r.grille;
  const latitude = origine[1] - (pas[1] * facteur * hauteur) / 2;
  const metre = r.geographique ? espacementMetrique(latitude, 1, 1) : { pasX: 1, pasY: 1 };
  const colonne = (x - origine[0]) / pas[0] - 0.5, ligne = (origine[1] - y) / pas[1] - 0.5;
  return { x: (colonne - ((largeur - 1) / 2) * facteur) * pas[0] * metre.pasX, y: (((hauteur - 1) / 2) * facteur - ligne) * pas[1] * metre.pasY };
}
