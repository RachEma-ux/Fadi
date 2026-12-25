/**
 * Rugosité et relief d'une matière (FAB-176). Pur : ni React, ni DOM, ni base.
 *
 * Ces données ne servent qu'à la présentation : la vue de dessin et les plans ne changent pas. Fadi n'en estime aucune ;
 * une matière sans rugosité déclarée reste mate, comme avant. Les images couvrent le même motif que la couleur : même
 * taille réelle, même source, même licence. La Planche n'en garde que l'empreinte ; l'image est servie par le serveur.
 */
import { modifierAnnotations, type Id, type Modele } from "./geometrie-libre.js";
import { COTE_ORIGINAL_MAX_PX, type TypeImageTexture } from "./textures.js";

/** (X-398) Pas propre d'une image, relatif à celui de la texture : (u, v) deviennent décalage + échelle × (u, v), v vers le bas. */
export interface PlacementImage {
  readonly decalage: readonly [number, number];
  readonly echelle: readonly [number, number];
}

/** Image de surface : son empreinte et ses pixels ; sa taille réelle est celle de la texture de la matière. */
export interface ImageSurface {
  readonly empreinte: string;
  readonly largeurPx: number;
  readonly hauteurPx: number;
  readonly type: TypeImageTexture;
  /** (X-398) Lu dans un fichier importé ; absent = celui de la texture. */
  readonly placement?: PlacementImage;
}

/** Sens du vert d'une carte de relief : vers le haut (OpenGL) ou vers le bas (DirectX). Un mauvais sens inverse creux et bosses. */
export const SENS_RELIEF = ["opengl", "directx"] as const;
export type SensRelief = (typeof SENS_RELIEF)[number];

export interface SurfaceMatiere {
  /** De 0 (lisse) à 1 (mat) ; absente = non évaluée. */
  readonly rugosite?: number;
  /** Remplace la valeur. */
  readonly imageRugosite?: ImageSurface;
  readonly imageRelief?: ImageSurface;
  /** Présent avec un relief, et seulement avec lui. */
  readonly sensRelief?: SensRelief;
  readonly imageCreux?: ImageSurface;
  /** (X-398) De 0 (non métallique) à 1 (métal), lu dans un fichier importé ; absent = non évalué. */
  readonly metal?: number;
  /** (X-398) Remplace la valeur. */
  readonly imageMetal?: ImageSurface;
}

export const IMAGES_SURFACE = ["imageRugosite", "imageRelief", "imageCreux"] as const;
/** (X-398) Celles d'une matière de la Planche : le métal ne vient que d'un fichier importé, la Bibliothèque ne le porte pas. */
export const IMAGES_MATIERE = [...IMAGES_SURFACE, "imageMetal"] as const;
export type CleImageSurface = (typeof IMAGES_MATIERE)[number];
export type CleImageBibliotheque = (typeof IMAGES_SURFACE)[number];

const objet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const seulement = (o: Record<string, unknown>, cles: readonly string[]): boolean => Object.keys(o).every((k) => cles.includes(k));
const estCote = (v: unknown): boolean => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= COTE_ORIGINAL_MAX_PX;

export const estRugosite = (v: unknown): v is number => typeof v === "number" && v >= 0 && v <= 1;
export const estSensRelief = (v: unknown): v is SensRelief => (SENS_RELIEF as readonly unknown[]).includes(v);

/** Quatre nombres bornés : au-delà de 1 000 répétitions d'écart, le pas n'a plus de sens. */
export function estPlacementImage(v: unknown): v is PlacementImage {
  const paire = (x: unknown): x is number[] => Array.isArray(x) && x.length === 2 && x.every((n) => typeof n === "number" && Math.abs(n) <= 1000);
  return objet(v) && seulement(v, ["decalage", "echelle"]) && paire(v["decalage"]) && paire(v["echelle"]) && v["echelle"].every((n) => n !== 0);
}

export function estImageSurface(v: unknown): v is ImageSurface {
  return objet(v) && seulement(v, ["empreinte", "largeurPx", "hauteurPx", "type", "placement"]) && (v["placement"] === undefined || estPlacementImage(v["placement"])) && typeof v["empreinte"] === "string" && /^[0-9a-f]{64}$/.test(v["empreinte"]) && estCote(v["largeurPx"]) && estCote(v["hauteurPx"]) && (v["type"] === "image/png" || v["type"] === "image/jpeg");
}

/** Surface bien formée et non vide (document, delta, bibliothèque). */
export function estSurfaceMatiere(v: unknown): v is SurfaceMatiere {
  if (!objet(v) || !seulement(v, ["rugosite", "sensRelief", "metal", ...IMAGES_MATIERE]) || !Object.values(v).some((x) => x !== undefined)) return false;
  if (v["rugosite"] !== undefined && !estRugosite(v["rugosite"])) return false;
  if (v["metal"] !== undefined && !estRugosite(v["metal"])) return false;
  if (IMAGES_MATIERE.some((k) => v[k] !== undefined && !estImageSurface(v[k]))) return false;
  return v["imageRelief"] === undefined ? v["sensRelief"] === undefined : estSensRelief(v["sensRelief"]);
}

/** Date de lecture à la source : un jour réel, AAAA-MM-JJ. */
export function estJour(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export const nombreImagesSurface = (s: SurfaceMatiere | undefined): number => IMAGES_MATIERE.filter((k) => s?.[k]).length;

/**
 * Change la rugosité et le relief d'une matière, en un pas ; `null` les retire. Rend `null` si la matière manque, si la
 * surface est mal formée, ou si elle porte une image sans que la matière ait une texture.
 */
export function poserSurfaceMatiere(m: Modele, matiere: Id, surface: SurfaceMatiere | null): Modele | null {
  const x = m.annotations?.materiaux[matiere];
  if (!x || (surface && (!estSurfaceMatiere(surface) || (!x.texture && nombreImagesSurface(surface) > 0)))) return null;
  return modifierAnnotations(m, (a) => {
    const { surface: _, ...reste } = a.materiaux[matiere]!;
    a.materiaux[matiere] = surface ? { ...reste, surface } : reste;
  }).modele;
}
