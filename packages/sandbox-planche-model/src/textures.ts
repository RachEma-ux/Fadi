/**
 * Textures des matières (famille F12 « Matières, textures », lot 4 ; maquette « Maquette F12.4 — Matière texturée »,
 * écrans F12.4a et F12.4b, validée par Roch le 5.12.2026). Pur : ni React, ni DOM, ni base.
 *
 * Une matière peut porter une image posée à sa taille réelle. Le modèle ne garde jamais les octets : il cite l'image par
 * son empreinte SHA-256, l'image elle-même est rangée par le serveur (base ou stockage objet). Rien n'est inventé :
 * la largeur et la hauteur réelles sont déclarées par la personne, avec la source et la licence de l'image ; sans elles,
 * la texture n'est pas posée (refus motivé). La couleur de la matière reste obligatoire : c'est le repli quand l'image
 * manque (hors ligne, pas encore reçue) et la couleur des plans et coupes 2D.
 *
 * Original et dérivés (décision de Roch du 5.12.2026 : « faire comme si le 3D Engine était déjà là ») : l'original est
 * gardé tel quel (8 192 px de côté et 32 Mo au plus) ; des dérivés vignette, 1K, 2K et 4K, en WebP et en KTX2, sont
 * produits par une tâche du Compute Engine (`TacheDerive`, contrat ci-dessous) et choisis par le moteur 3D selon la
 * taille affichée (`niveauPourAffichage`, `choisirDerive`). Une résolution plus grande que l'original n'est jamais
 * produite.
 */
import type { Materiau } from "./annotations.js";
import { annotationsDe } from "./annotations.js";
import type { Id, Modele } from "./geometrie-libre.js";
import { AXE_X, AXE_Z, cross, dot, len, normalize, type Vec3 } from "./vecteur.js";

/** Licences proposées (choix de l'interface, pas un référentiel) ; « autre » exige une précision. */
export const LICENCES_TEXTURE = ["cc0-1.0", "cc-by-4.0", "cc-by-sa-4.0", "creation-personnelle", "autre"] as const;
export type LicenceTexture = (typeof LICENCES_TEXTURE)[number];

export const ROTATIONS_TEXTURE = [0, 90, 180, 270] as const;
export type RotationTexture = (typeof ROTATIONS_TEXTURE)[number];

/** Types d'image acceptés pour un original. */
export const TYPES_IMAGE_TEXTURE = ["image/png", "image/jpeg", "image/webp"] as const;
export type TypeImageTexture = (typeof TYPES_IMAGE_TEXTURE)[number];

/** Bornes (choix Fadi) : taille de l'original, textes, taille réelle en mètres (1 mm à 1 km). */
export const BORNES_TEXTURE = { cote: 8192, octets: 32 * 1024 * 1024, nomFichier: 120, source: 500, precision: 200, tailleMin: 0.001, tailleMax: 1000 } as const;

export interface PixelsTexture {
  readonly largeur: number;
  readonly hauteur: number;
}

export interface TextureMatiere {
  /** Empreinte SHA-256 (hexadécimal, minuscules) de l'original rangé par le serveur. */
  readonly image: string;
  /** Nom du fichier d'origine (affichage seulement). */
  readonly nomFichier: string;
  /** Taille de l'original en pixels. */
  readonly pixels: PixelsTexture;
  /** Largeur réelle couverte par une répétition de l'image (m), déclarée. */
  readonly largeur: number;
  /** Hauteur réelle couverte par une répétition de l'image (m), déclarée ou tirée des proportions. */
  readonly hauteur: number;
  /** Rotation de l'image sur la face, en degrés. */
  readonly rotation: RotationTexture;
  /** D'où vient l'image (site, ouvrage, photographe…). */
  readonly source: string;
  readonly licence: LicenceTexture;
  /** Précision de la licence, exigée pour « autre ». */
  readonly precisionLicence?: string;
}

export type ErreurTexture = "image" | "nom-fichier" | "pixels" | "largeur" | "hauteur" | "rotation" | "source" | "licence" | "precision-licence";

const EMPREINTE = /^[0-9a-f]{64}$/;
const NOM_FICHIER_INTERDIT = /[\\/\u0000-\u001f]/;

const enNombre = (x: unknown): number => (typeof x === "number" ? x : Number.NaN);
const tailleValide = (x: number): boolean => Number.isFinite(x) && x >= BORNES_TEXTURE.tailleMin && x <= BORNES_TEXTURE.tailleMax;
const coteValide = (x: number): boolean => Number.isInteger(x) && x >= 1 && x <= BORNES_TEXTURE.cote;

/**
 * Relit une texture (saisie, fichier de palette, Planche enregistrée) : rend la texture normalisée ou le premier motif de
 * refus. Rien n'est complété : une largeur, une hauteur, une source ou une licence absente est un refus.
 */
export function lireTexture(brut: unknown): { readonly ok: true; readonly texture: TextureMatiere } | { readonly ok: false; readonly erreur: ErreurTexture } {
  if (typeof brut !== "object" || brut === null) return { ok: false, erreur: "image" };
  const o = brut as Record<string, unknown>;
  const image = typeof o["image"] === "string" ? o["image"].toLowerCase() : "";
  if (!EMPREINTE.test(image)) return { ok: false, erreur: "image" };
  const nomFichier = typeof o["nomFichier"] === "string" ? o["nomFichier"].trim() : "";
  if (nomFichier.length < 1 || nomFichier.length > BORNES_TEXTURE.nomFichier || NOM_FICHIER_INTERDIT.test(nomFichier)) return { ok: false, erreur: "nom-fichier" };
  const p = (typeof o["pixels"] === "object" && o["pixels"] !== null ? o["pixels"] : {}) as Record<string, unknown>;
  const pixels = { largeur: enNombre(p["largeur"]), hauteur: enNombre(p["hauteur"]) };
  if (!coteValide(pixels.largeur) || !coteValide(pixels.hauteur)) return { ok: false, erreur: "pixels" };
  const largeur = enNombre(o["largeur"]);
  if (!tailleValide(largeur)) return { ok: false, erreur: "largeur" };
  const hauteur = enNombre(o["hauteur"]);
  if (!tailleValide(hauteur)) return { ok: false, erreur: "hauteur" };
  const rotation = enNombre(o["rotation"] ?? 0);
  if (!(ROTATIONS_TEXTURE as readonly number[]).includes(rotation)) return { ok: false, erreur: "rotation" };
  const source = typeof o["source"] === "string" ? o["source"].trim() : "";
  if (source.length < 1 || source.length > BORNES_TEXTURE.source) return { ok: false, erreur: "source" };
  const licence = typeof o["licence"] === "string" ? o["licence"] : "";
  if (!(LICENCES_TEXTURE as readonly string[]).includes(licence)) return { ok: false, erreur: "licence" };
  const precision = typeof o["precisionLicence"] === "string" ? o["precisionLicence"].trim() : "";
  if (precision.length > BORNES_TEXTURE.precision || (licence === "autre" && precision.length === 0)) return { ok: false, erreur: "precision-licence" };
  return {
    ok: true,
    texture: { image, nomFichier, pixels, largeur, hauteur, rotation: rotation as RotationTexture, source, licence: licence as LicenceTexture, ...(precision ? { precisionLicence: precision } : {}) },
  };
}

/** Hauteur réelle tirée de la largeur et des proportions de l'image (m, arrondie au dixième de millimètre). */
export function hauteurProportionnelle(largeur: number, pixels: PixelsTexture): number {
  return Math.round(((largeur * pixels.hauteur) / pixels.largeur) * 10_000) / 10_000;
}

export type ResultatTexture = { readonly ok: true; readonly modele: Modele } | { readonly ok: false; readonly erreur: ErreurTexture | "absente" };

/**
 * Pose (ou remplace) la texture d'une matière, ou la retire (`null`). Un seul pas : la matière garde son nom, sa couleur
 * et tout le reste ; les faces qui la portent montrent la texture.
 */
export function poserTexture(m: Modele, id: Id, brut: unknown | null): ResultatTexture {
  const a = annotationsDe(m.annotations);
  const ancienne = a.materiaux[id];
  if (!ancienne) return { ok: false, erreur: "absente" };
  const { texture: _t, ...reste } = ancienne;
  let nouvelle: Materiau = reste;
  if (brut !== null) {
    const r = lireTexture(brut);
    if (!r.ok) return r;
    nouvelle = { ...reste, texture: r.texture };
  }
  return { ok: true, modele: { ...m, annotations: { ...a, materiaux: { ...a.materiaux, [id]: nouvelle } } } };
}

/** Empreintes des images citées par les matières du modèle (pour les garder hors ligne, les exporter…). */
export function imagesDuModele(m: Modele): readonly string[] {
  return [...new Set(Object.values(annotationsDe(m.annotations).materiaux).flatMap((x) => (x.texture ? [x.texture.image] : [])))].sort();
}

// --- Dérivés et contrat de tâche du Compute Engine --------------------------------------------------------------------

export const NIVEAUX_DERIVES = [
  { id: "vignette", cote: 256 },
  { id: "1k", cote: 1024 },
  { id: "2k", cote: 2048 },
  { id: "4k", cote: 4096 },
] as const;
export type NiveauDerive = (typeof NIVEAUX_DERIVES)[number]["id"];
export const FORMATS_DERIVES = ["webp", "ktx2"] as const;
export type FormatDerive = (typeof FORMATS_DERIVES)[number];
export const MIME_DERIVE: Readonly<Record<FormatDerive, string>> = { webp: "image/webp", ktx2: "image/ktx2" };

const coteDe = (n: NiveauDerive): number => NIVEAUX_DERIVES.find((x) => x.id === n)!.cote;

/** Dimensions d'un dérivé : plus grand côté ramené à la cote du niveau, jamais au-delà de l'original. */
export function dimensionsDerive(pixels: PixelsTexture, niveau: NiveauDerive): PixelsTexture {
  const max = Math.max(pixels.largeur, pixels.hauteur);
  const k = Math.min(1, coteDe(niveau) / max);
  return { largeur: Math.max(1, Math.round(pixels.largeur * k)), hauteur: Math.max(1, Math.round(pixels.hauteur * k)) };
}

/**
 * Niveaux produits pour un original : la vignette, chaque niveau plus petit que l'original et le premier qui l'atteint
 * (ramené à la taille de l'original). Exemples : 4 096 px → vignette, 1K, 2K, 4K ; 3 000 px → vignette, 1K, 2K, 4K
 * (3 000 px) ; 2 048 px → vignette, 1K, 2K ; 500 px → vignette, 1K (500 px).
 */
export function niveauxAProduire(pixels: PixelsTexture): readonly NiveauDerive[] {
  const max = Math.max(pixels.largeur, pixels.hauteur);
  const r: NiveauDerive[] = ["vignette"];
  for (const n of NIVEAUX_DERIVES) {
    if (n.id === "vignette") continue;
    r.push(n.id);
    if (n.cote >= max) break;
  }
  return r;
}

/**
 * Contrat d'une tâche du Compute Engine (méthode, version, paramètres canoniques, références) : produire un dérivé d'une
 * image. Le résultat est déposé par `PUT /sandbox/textures/:image/derives/:niveau.:format` et contrôlé (format, taille)
 * avant d'être servi. La Planche ne dépend que de ce contrat, pas de qui l'exécute.
 */
export interface TacheDerive {
  readonly methode: "texture.derive";
  readonly version: 1;
  readonly image: string;
  readonly niveau: NiveauDerive;
  readonly format: FormatDerive;
  readonly largeur: number;
  readonly hauteur: number;
}

export function tachesDerives(image: string, pixels: PixelsTexture): readonly TacheDerive[] {
  return niveauxAProduire(pixels).flatMap((niveau) => {
    const d = dimensionsDerive(pixels, niveau);
    return FORMATS_DERIVES.map((format) => ({ methode: "texture.derive" as const, version: 1 as const, image, niveau, format, largeur: d.largeur, hauteur: d.hauteur }));
  });
}

export interface EtatDerive {
  readonly niveau: NiveauDerive;
  readonly format: FormatDerive;
  readonly etat: "a-produire" | "pret";
}

/**
 * Pixels utiles à l'écran pour une répétition de l'image : largeur réelle × pixels d'écran par mètre × densité de
 * l'écran. Le moteur 3D l'évalue pour la face la plus proche qui porte la matière.
 */
export function besoinPixels(largeurReelle: number, pixelsEcranParMetre: number, densite = 1): number {
  if (!(largeurReelle > 0 && pixelsEcranParMetre > 0 && densite > 0)) return 0;
  return Math.ceil(largeurReelle * pixelsEcranParMetre * densite);
}

/** Plus petit niveau produit qui couvre le besoin ; le plus grand produit si aucun ne le couvre. */
export function niveauPourAffichage(besoin: number, pixels: PixelsTexture): NiveauDerive {
  const produits = niveauxAProduire(pixels).filter((n) => n !== "vignette");
  for (const n of produits) {
    const d = dimensionsDerive(pixels, n);
    if (Math.max(d.largeur, d.hauteur) >= besoin) return n;
  }
  return produits[produits.length - 1] ?? "vignette";
}

/**
 * Dérivé à charger : au niveau voulu s'il est prêt (KTX2 d'abord quand l'affichage sait le lire, sinon WebP), sinon le
 * niveau prêt le plus proche (d'abord au-dessus, puis en dessous) ; `null` si aucun n'est prêt (la couleur s'affiche).
 */
export function choisirDerive(derives: readonly EtatDerive[], voulu: NiveauDerive, ktx2: boolean): { readonly niveau: NiveauDerive; readonly format: FormatDerive } | null {
  const formats: readonly FormatDerive[] = ktx2 ? ["ktx2", "webp"] : ["webp"];
  const ordre = NIVEAUX_DERIVES.map((n) => n.id).filter((n) => n !== "vignette");
  const i = Math.max(0, ordre.indexOf(voulu as (typeof ordre)[number]));
  const candidats = [...ordre.slice(i), ...ordre.slice(0, i).reverse(), "vignette" as const];
  for (const niveau of candidats)
    for (const format of formats) if (derives.some((d) => d.niveau === niveau && d.format === format && d.etat === "pret")) return { niveau, format };
  return null;
}

// --- Pose sur une face ------------------------------------------------------------------------------------------------

/**
 * Axes de l'image sur une face : `u` horizontal (le long de la face, à droite vu de devant), `v` vers le haut de la
 * face ; sur une face horizontale, `u` suit x et `v` suit y (vue de dessus).
 */
export function repereTexture(normale: Vec3): { readonly u: Vec3; readonly v: Vec3 } {
  const n = normalize(normale);
  const horizontale = len(cross(n, AXE_Z)) < 1e-6;
  if (horizontale) return { u: AXE_X, v: normalize(cross(n, AXE_X)) };
  const u = normalize(cross(AXE_Z, n));
  return { u, v: normalize(cross(n, u)) };
}

/**
 * Coordonnées de texture d'un point d'une face : distance le long des axes de l'image divisée par la taille réelle d'une
 * répétition, puis rotation de l'image. Une unité = une répétition (l'image se répète au-delà).
 */
export function uvTexture(p: Vec3, repere: { readonly u: Vec3; readonly v: Vec3 }, t: Pick<TextureMatiere, "largeur" | "hauteur" | "rotation">): readonly [number, number] {
  const a = dot(p, repere.u);
  const b = dot(p, repere.v);
  // L'image tournée de 90° couvre sa hauteur le long de u et sa largeur le long de v.
  switch (t.rotation) {
    case 90:
      return [b / t.largeur, -a / t.hauteur];
    case 180:
      return [-a / t.largeur, -b / t.hauteur];
    case 270:
      return [-b / t.largeur, a / t.hauteur];
    default:
      return [a / t.largeur, b / t.hauteur];
  }
}
