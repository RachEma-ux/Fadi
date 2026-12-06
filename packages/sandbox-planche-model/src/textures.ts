/**
 * Matières texturées (famille F12, lot 5a, validation 111 ; maquettes
 * `analyses/familles/F12-Matieres/maquettes/f12-lot5a-*.png` à `f12-lot5e-*.png`). Pur : ni React, ni DOM, ni base.
 *
 * Une matière peut porter une texture : une image PNG ou JPEG et la taille réelle de son motif (m), avec sa licence et son
 * auteur. Fadi ne fournit aucune image ni aucune taille (Interface ≠ base de données) : elles viennent du fichier sourcé
 * de la bibliothèque de matières, chargé par l'administrateur (images sous licence libre seulement, licence et taille
 * obligatoires). L'image est gardée une seule fois dans la Planche, sous son empreinte (`annotations.textures`), comme
 * un fond calé ; l'original reste archivé en base.
 *
 * Plaquage par défaut : selon le plan de la face, départ au premier sommet de son contour, motif le long de sa première
 * arête ; une unité de texture = la taille réelle du motif.
 */
import type { Materiau } from "./annotations.js";
import { modifierAnnotations, type Id, type Modele } from "./geometrie-libre.js";
import { COTE_FOND_MAX_PX } from "./fonds.js";
import { cross, dot, len, normalize, sub, type Vec3 } from "./vecteur.js";

/**
 * Bornes d'une image de texture : 4 096 px de côté (comme les fonds calés) et 4 Mio. L'image voyage en base 64 dans le
 * document de la Planche, que le serveur borne à 8 Mo par enregistrement (`LIMITE_PLANCHE`) : une texture seule doit y
 * tenir avec la géométrie, et l'ensemble des images d'une Planche reste sous `IMAGES_TEXTURES_MAX_PLANCHE`.
 */
export const COTE_TEXTURE_MAX_PX = COTE_FOND_MAX_PX;
export const OCTETS_TEXTURE_MAX = 4 * 1024 * 1024;
/** Image encodée en base 64 (data URI) : les octets bornés, plus l'en-tête. */
export const IMAGE_TEXTURE_MAX = Math.ceil((OCTETS_TEXTURE_MAX * 4) / 3) + 64;
/** Taille cumulée (caractères base 64) des images de textures d'une Planche : 6 Mo, sous la limite d'enregistrement. */
export const IMAGES_TEXTURES_MAX_PLANCHE = 6_000_000;
/** Longueur des textes de licence et d'auteur (forme, pas une valeur de matière). */
export const TEXTE_TEXTURE_MAX = 200;

export type TypeImageTexture = "image/png" | "image/jpeg";

/** Texture d'une matière : ce que la Planche garde (l'image est à part, sous son empreinte). */
export interface TextureMatiere {
  /** Empreinte SHA-256 de l'image (hexadécimal, 64 caractères). */
  readonly empreinte: string;
  /** Taille réelle du motif (m), lue dans le fichier. */
  readonly largeur: number;
  readonly hauteur: number;
  readonly licence: string;
  readonly auteur?: string;
  readonly largeurPx: number;
  readonly hauteurPx: number;
  readonly type: TypeImageTexture;
}

/** Image d'une texture, gardée une fois par empreinte dans `annotations.textures`. */
export interface ImageTexture {
  /** `tx-<empreinte>` */
  readonly id: Id;
  readonly empreinte: string;
  /** data:image/png|jpeg;base64,… */
  readonly image: string;
}

export const cleImageTexture = (empreinte: string): Id => `tx-${empreinte}`;

const fini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const RE_EMPREINTE = /^[0-9a-f]{64}$/;
const estTexteCourt = (v: unknown): v is string => typeof v === "string" && v.trim().length >= 1 && v.length <= TEXTE_TEXTURE_MAX && !/[\u0000-\u001f]/.test(v);
const estPx = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= COTE_TEXTURE_MAX_PX;

/** Texture de matière bien formée (document, delta, bibliothèque). */
export function estTextureMatiere(v: unknown): v is TextureMatiere {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const t = v as Record<string, unknown>;
  if (Object.keys(t).some((k) => !["empreinte", "largeur", "hauteur", "licence", "auteur", "largeurPx", "hauteurPx", "type"].includes(k))) return false;
  return (
    typeof t["empreinte"] === "string" && RE_EMPREINTE.test(t["empreinte"]) &&
    fini(t["largeur"]) && t["largeur"] > 0 && fini(t["hauteur"]) && t["hauteur"] > 0 &&
    estTexteCourt(t["licence"]) && (t["auteur"] === undefined || estTexteCourt(t["auteur"])) &&
    estPx(t["largeurPx"]) && estPx(t["hauteurPx"]) &&
    (t["type"] === "image/png" || t["type"] === "image/jpeg")
  );
}

/** Image de texture bien formée, rangée sous `id`. */
export function estImageTexture(id: Id, v: unknown): v is ImageTexture {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const t = v as Record<string, unknown>;
  return (
    typeof t["empreinte"] === "string" && RE_EMPREINTE.test(t["empreinte"]) && t["id"] === id && id === cleImageTexture(t["empreinte"]) &&
    typeof t["image"] === "string" && t["image"].length <= IMAGE_TEXTURE_MAX && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(t["image"])
  );
}

// --- Lecture des en-têtes d'image (PNG, JPEG) ------------------------------------------------------------------------

/** Genre et dimensions d'une image PNG ou JPEG lus dans ses octets ; `null` si ce n'est ni l'un ni l'autre, ou illisible. */
export function dimensionsImage(o: Uint8Array): { readonly type: TypeImageTexture; readonly largeurPx: number; readonly hauteurPx: number } | null {
  const u32 = (i: number) => ((o[i]! << 24) | (o[i + 1]! << 16) | (o[i + 2]! << 8) | o[i + 3]!) >>> 0;
  const u16 = (i: number) => (o[i]! << 8) | o[i + 1]!;
  if (o.length >= 24 && o[0] === 0x89 && o[1] === 0x50 && o[2] === 0x4e && o[3] === 0x47 && o[12] === 0x49 && o[13] === 0x48 && o[14] === 0x44 && o[15] === 0x52) {
    const l = u32(16), h = u32(20);
    return l > 0 && h > 0 ? { type: "image/png", largeurPx: l, hauteurPx: h } : null;
  }
  if (o.length >= 4 && o[0] === 0xff && o[1] === 0xd8) {
    let i = 2;
    while (i + 9 < o.length) {
      if (o[i] !== 0xff) return null;
      const m = o[i + 1]!;
      if (m === 0xff) {
        i++;
        continue;
      }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
        i += 2;
        continue;
      }
      const n = u16(i + 2);
      // Marqueurs SOF (0xC0 à 0xCF sauf C4, C8, CC) : hauteur puis largeur.
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        const h = u16(i + 5), l = u16(i + 7);
        return l > 0 && h > 0 ? { type: "image/jpeg", largeurPx: l, hauteurPx: h } : null;
      }
      if (m === 0xd9 || m === 0xda) return null;
      i += 2 + n;
    }
  }
  return null;
}

// --- Poser et retirer une texture ------------------------------------------------------------------------------------

/** Images de texture employées par au moins une matière. */
function imagesEmployees(materiaux: Readonly<Record<Id, Materiau>>): Set<Id> {
  return new Set(Object.values(materiaux).flatMap((x) => (x.texture ? [cleImageTexture(x.texture.empreinte)] : [])));
}

/**
 * Pose une texture sur une matière du modèle, en un pas ; l'image (data URI) n'est rangée qu'une fois par empreinte.
 * `null` si la matière n'existe pas ou si la texture ou l'image sont mal formées.
 */
export function poserTextureMatiere(m: Modele, matiere: Id, texture: TextureMatiere, image: string): Modele | null {
  if (!m.annotations?.materiaux[matiere] || !estTextureMatiere(texture)) return null;
  const cle = cleImageTexture(texture.empreinte);
  const img: ImageTexture = { id: cle, empreinte: texture.empreinte, image };
  if (!m.annotations.textures?.[cle] && (!estImageTexture(cle, img) || !imageTextureTient(m, texture.empreinte, image))) return null;
  return modifierAnnotations(m, (a) => {
    a.materiaux[matiere] = { ...a.materiaux[matiere]!, texture };
    if (!a.textures[cle]) a.textures[cle] = img;
  }).modele;
}

/** Retire la texture d'une matière, en un pas ; l'image qui n'est plus employée quitte la Planche. `null` sans texture. */
export function retirerTextureMatiere(m: Modele, matiere: Id): Modele | null {
  const x = m.annotations?.materiaux[matiere];
  if (!x?.texture) return null;
  return modifierAnnotations(m, (a) => {
    const { texture: _, ...reste } = a.materiaux[matiere]!;
    a.materiaux[matiere] = reste;
    const employees = imagesEmployees(a.materiaux);
    for (const k of Object.keys(a.textures)) if (!employees.has(k)) delete a.textures[k];
  }).modele;
}

/** Image (data URI) de la texture d'une matière, ou `null`. */
export function imageDeTexture(m: Modele, t: TextureMatiere): string | null {
  return m.annotations?.textures?.[cleImageTexture(t.empreinte)]?.image ?? null;
}

// --- Plaquage --------------------------------------------------------------------------------------------------------

/** Repère de plaquage plan d'une face : origine au premier sommet, axe u le long de la première arête non nulle. */
export function repereTexture(exterieur: readonly Vec3[], normale: Vec3): { readonly origine: Vec3; readonly u: Vec3; readonly v: Vec3 } | null {
  if (exterieur.length < 3) return null;
  const n = normalize(normale);
  const o = exterieur[0]!;
  for (let i = 1; i < exterieur.length; i++) {
    const d = sub(exterieur[i]!, o);
    const d2 = sub(d, { x: n.x * dot(d, n), y: n.y * dot(d, n), z: n.z * dot(d, n) });
    if (len(d2) > 1e-9) {
      const u = normalize(d2);
      return { origine: o, u, v: normalize(cross(n, u)) };
    }
  }
  return null;
}

/**
 * Coordonnées de texture (u, v à la suite) de points d'une face, plaquage plan : une unité = la taille réelle du motif.
 * `null` si la face est dégénérée.
 */
export function coordonneesTexture(exterieur: readonly Vec3[], normale: Vec3, t: { readonly largeur: number; readonly hauteur: number }, points: readonly Vec3[]): number[] | null {
  const R = repereTexture(exterieur, normale);
  if (!R) return null;
  const uv: number[] = [];
  for (const p of points) {
    const d = sub(p, R.origine);
    uv.push(dot(d, R.u) / t.largeur, dot(d, R.v) / t.hauteur);
  }
  return uv;
}

/** Taille cumulée (caractères) des images de textures de la Planche. */
export const poidsImagesTextures = (m: Modele): number => Object.values(m.annotations?.textures ?? {}).reduce((s, x) => s + x.image.length, 0);

/** L'image tient-elle encore dans la Planche (budget `IMAGES_TEXTURES_MAX_PLANCHE`) ? Une image déjà rangée tient toujours. */
export function imageTextureTient(m: Modele, empreinte: string, image: string): boolean {
  if (m.annotations?.textures?.[cleImageTexture(empreinte)]) return true;
  return poidsImagesTextures(m) + image.length <= IMAGES_TEXTURES_MAX_PLANCHE;
}
