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
import { cross, dot, len, lerp, normalize, scale, sub, type Vec3 } from "./vecteur.js";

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
/**
 * (F12, lot 5c) Bornes d'un original rangé par le serveur (`/sandbox/textures`, base ou stockage objet) : 8 192 px de côté
 * et 32 Mio (décision de Roch du 5.12.2026, reprise de #699). Une texture plus grande que les bornes d'image ci-dessus
 * n'entre pas dans la Planche : elle est servie par le serveur, en dérivés choisis par le moteur 3D.
 */
export const COTE_ORIGINAL_MAX_PX = 8192;
export const OCTETS_ORIGINAL_MAX = 32 * 1024 * 1024;
/** Types d'un original rangé par le serveur (le WebP en plus des images embarquées). */
export const TYPES_ORIGINAL_TEXTURE = ["image/png", "image/jpeg", "image/webp"] as const;
export type TypeOriginalTexture = (typeof TYPES_ORIGINAL_TEXTURE)[number];
export const BORNES_ORIGINAL_TEXTURE = { cote: COTE_ORIGINAL_MAX_PX, octets: OCTETS_ORIGINAL_MAX, nomFichier: 120 } as const;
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
  /**
   * (F12, lot 6) Copie réduite : pixels de l'image gardée, plus petits que ceux de l'original (`TextureMatiere`), qui
   * reste archivé sous la même empreinte (bibliothèque, serveur) ; absente = copie entière.
   */
  readonly reduction?: ReductionTexture;
}

/** (F12, lot 6) Pixels d'une copie réduite. */
export interface ReductionTexture {
  readonly largeurPx: number;
  readonly hauteurPx: number;
}

export const cleImageTexture = (empreinte: string): Id => `tx-${empreinte}`;

const fini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const RE_EMPREINTE = /^[0-9a-f]{64}$/;
const estTexteCourt = (v: unknown): v is string => typeof v === "string" && v.trim().length >= 1 && v.length <= TEXTE_TEXTURE_MAX && !/[\u0000-\u001f]/.test(v);
const estPx = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= COTE_ORIGINAL_MAX_PX;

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
    typeof t["image"] === "string" && t["image"].length <= IMAGE_TEXTURE_MAX && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(t["image"]) &&
    (t["reduction"] === undefined || estReduction(t["reduction"]))
  );
}

function estReduction(v: unknown): v is ReductionTexture {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const r = v as Record<string, unknown>;
  return Object.keys(r).every((k) => k === "largeurPx" || k === "hauteurPx") && estPx(r["largeurPx"]) && estPx(r["hauteurPx"]);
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

/**
 * (F12, O71) Pose sur une matière l'image déposée par la personne, en un pas. `image` `null` = l'image ne voyage pas dans
 * la Planche (trop grande, ou budget atteint) : la vue la lit sur le serveur. Ce qui ne valait que pour l'ancienne texture
 * part avec elle : coloris, paramètres, renvoi à la Bibliothèque, image qui n'est plus employée. La source saisie remplace
 * l'ancienne ; laissée vide, l'ancienne ne reste que si elle justifie une épaisseur déclarée. `null` si c'est mal formé.
 */
export function poserTextureDeposee(m: Modele, matiere: Id, texture: TextureMatiere, image: string | null, source: string): Modele | null {
  const x = m.annotations?.materiaux[matiere];
  if (!x || !estTextureMatiere(texture) || source.length > TEXTE_TEXTURE_MAX) return null;
  const cle = cleImageTexture(texture.empreinte);
  const img: ImageTexture | null = image === null ? null : { id: cle, empreinte: texture.empreinte, image };
  if (img && !estImageTexture(cle, img)) return null;
  return modifierAnnotations(m, (a) => {
    const { texture: _t, coloris: _c, parametrique: _p, bibliotheque: _b, source: ancienne, ...reste } = a.materiaux[matiere]!;
    const s = source.trim() || (x.epaisseur !== undefined ? ancienne : undefined);
    a.materiaux[matiere] = { ...reste, texture, ...(s ? { source: s } : {}) };
    if (img && !a.textures[cle]) a.textures[cle] = img;
    const employees = imagesEmployees(a.materiaux);
    for (const k of Object.keys(a.textures)) if (!employees.has(k)) delete a.textures[k];
  }).modele;
}

/** Retire la texture d'une matière, en un pas ; l'image qui n'est plus employée quitte la Planche. `null` sans texture.
 *  (F12, lot 7b) Le coloris, qui ne vaut que pour la texture, part avec elle. */
export function retirerTextureMatiere(m: Modele, matiere: Id): Modele | null {
  const x = m.annotations?.materiaux[matiere];
  if (!x?.texture) return null;
  return modifierAnnotations(m, (a) => {
    const { texture: _, coloris: _c, ...reste } = a.materiaux[matiere]!;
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

/** (F12, lot 5c) La texture peut-elle voyager dans la Planche (côtés dans les bornes des images embarquées) ? */
export const textureEmbarquable = (t: Pick<TextureMatiere, "largeurPx" | "hauteurPx">): boolean => t.largeurPx <= COTE_TEXTURE_MAX_PX && t.hauteurPx <= COTE_TEXTURE_MAX_PX;

// --- (F12, lot 5c) Dérivés et contrat de tâche du Compute Engine (repris de #699) -----------------------------------

/** Taille d'une image en pixels. */
export interface PixelsTexture {
  readonly largeur: number;
  readonly hauteur: number;
}

/**
 * Niveaux des dérivés (choix Fadi, constantes de dessin) : vignette, 1K, 2K, 4K, par le plus grand côté. Une résolution
 * plus grande que l'original n'est jamais produite.
 */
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
 * (ramené à la taille de l'original). 4 096 px → vignette, 1K, 2K, 4K ; 3 000 px → vignette, 1K, 2K, 4K (3 000 px) ;
 * 2 048 px → vignette, 1K, 2K ; 500 px → vignette, 1K (500 px).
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
 * Contrat d'une tâche du Compute Engine : produire un dérivé d'une image. Le résultat est déposé par
 * `PUT /sandbox/textures/:image/derives/:niveau.:format` et contrôlé (format, taille) avant d'être servi. La Planche ne
 * dépend que de ce contrat, pas de qui l'exécute.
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
 * (F12, lot 5c) Point des faces (polygones plans, trous ignorés) le plus proche d'un point (la caméra) : la projection
 * sur le plan d'une face quand elle tombe dans son contour, sinon le plus proche de ses bords ; `null` sans face. Sert à
 * mesurer la résolution utile d'une texture là où elle est vue de plus près (pas seulement à ses sommets).
 */
export function pointLePlusProcheDesFaces(faces: readonly { readonly exterieur: readonly Vec3[]; readonly normale: Vec3 }[], p: Vec3): Vec3 | null {
  let meilleur: Vec3 | null = null;
  let d = Infinity;
  const garder = (q: Vec3) => {
    const e = len(sub(q, p));
    if (e < d) [d, meilleur] = [e, q];
  };
  for (const f of faces) {
    const c = f.exterieur;
    if (c.length < 3) continue;
    const n = normalize(f.normale);
    if (len(n) > 0) {
      const proj = sub(p, scale(n, dot(sub(p, c[0]!), n)));
      // Dans le contour : le signe du produit vectoriel ne change pas d'un bord à l'autre (contour convexe ou non,
      // on compte les croisements dans le plan de la face).
      let dedans = false;
      const u = normalize(sub(c[1]!, c[0]!));
      const v = cross(n, u);
      const x = (q: Vec3) => dot(sub(q, c[0]!), u);
      const y = (q: Vec3) => dot(sub(q, c[0]!), v);
      const px = x(proj);
      const py = y(proj);
      for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
        const [xi, yi, xj, yj] = [x(c[i]!), y(c[i]!), x(c[j]!), y(c[j]!)];
        if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) dedans = !dedans;
      }
      if (dedans) garder(proj);
    }
    for (let i = 0; i < c.length; i++) {
      const a = c[i]!;
      const b = c[(i + 1) % c.length]!;
      const ab = sub(b, a);
      const l2 = dot(ab, ab);
      garder(l2 > 0 ? lerp(a, b, Math.min(1, Math.max(0, dot(sub(p, a), ab) / l2))) : a);
    }
  }
  return meilleur;
}

/** Pixels utiles à l'écran pour une répétition du motif : taille réelle × pixels d'écran par mètre × densité de l'écran. */
export function besoinPixels(tailleReelle: number, pixelsEcranParMetre: number, densite = 1): number {
  if (!(tailleReelle > 0 && pixelsEcranParMetre > 0 && densite > 0)) return 0;
  return Math.ceil(tailleReelle * pixelsEcranParMetre * densite);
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
 * niveau prêt le plus proche (d'abord au-dessus, puis en dessous, la vignette en dernier) ; `null` si aucun n'est prêt.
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

// --- (F12, lot 6) Poids des textures, réduction annulable, textures manquantes ---------------------------------------

/** Octets d'une image en data URI (base64 décodé). */
export function octetsDataUri(image: string): number {
  const i = image.indexOf(",");
  const b64 = i < 0 ? "" : image.slice(i + 1);
  const pad = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - pad);
}

/** Une image employée par les matières du modèle : qui l'emploie, et la copie gardée dans la Planche. */
export interface TextureDuModele {
  readonly empreinte: string;
  /** Texture de la première matière qui l'emploie (pixels et type de l'original, taille réelle, licence). */
  readonly texture: TextureMatiere;
  readonly matieres: readonly { readonly id: Id; readonly nom: string; readonly couleur: string }[];
  /** Faces (recto ou verso) et objets peints avec l'une de ces matières. */
  readonly faces: number;
  readonly objets: number;
  /** Copie gardée dans la Planche (octets et réduction) ; `null` : aucune (servie par le serveur, ou manquante). */
  readonly copie: { readonly octets: number; readonly reduction: ReductionTexture | null } | null;
}

/**
 * Relevé des textures du modèle (Info modèle, section Textures) : une ligne par image employée par au moins une matière,
 * triée par nom de la première matière. `emploi` : faces et objets de chaque matière (`emploiMatieres`).
 */
export function releveTextures(m: Modele, emploi: Readonly<Record<string, { readonly faces: number; readonly objets: number }>>): readonly TextureDuModele[] {
  const par = new Map<string, { texture: TextureMatiere; matieres: { id: Id; nom: string; couleur: string }[]; faces: number; objets: number }>();
  for (const x of Object.values(m.annotations?.materiaux ?? {})) {
    if (!x.texture) continue;
    const l = par.get(x.texture.empreinte) ?? { texture: x.texture, matieres: [], faces: 0, objets: 0 };
    l.matieres.push({ id: x.id, nom: x.nom, couleur: x.couleur });
    l.faces += emploi[x.id]?.faces ?? 0;
    l.objets += emploi[x.id]?.objets ?? 0;
    par.set(x.texture.empreinte, l);
  }
  return [...par.entries()]
    .map(([empreinte, l]) => {
      const img = m.annotations?.textures?.[cleImageTexture(empreinte)];
      return { empreinte, ...l, copie: img ? { octets: octetsDataUri(img.image), reduction: img.reduction ?? null } : null };
    })
    .sort((a, b) => a.matieres[0]!.nom.localeCompare(b.matieres[0]!.nom, "fr"));
}

/** Pixels de la copie gardée (réduite ou entière). */
export const pixelsCopie = (t: TextureMatiere, img: Pick<ImageTexture, "reduction"> | undefined): ReductionTexture => img?.reduction ?? { largeurPx: t.largeurPx, hauteurPx: t.hauteurPx };

/**
 * Niveaux de réduction proposés pour une copie : ceux des dérivés du lot 5c (`NIVEAUX_DERIVES`), strictement plus petits
 * que la copie actuelle, du plus grand au plus petit ; jamais agrandie.
 */
export function niveauxReduction(t: TextureMatiere, img: Pick<ImageTexture, "reduction"> | undefined): readonly { readonly niveau: NiveauDerive; readonly largeurPx: number; readonly hauteurPx: number }[] {
  const actuel = pixelsCopie(t, img);
  const cote = Math.max(actuel.largeurPx, actuel.hauteurPx);
  return NIVEAUX_DERIVES.filter((n) => n.cote < cote)
    .map((n) => {
      const d = dimensionsDerive({ largeur: t.largeurPx, hauteur: t.hauteurPx }, n.id);
      return { niveau: n.id, largeurPx: d.largeur, hauteurPx: d.hauteur };
    })
    .reverse();
}

/** Poids des copies si l'image `cle` était remplacée par `image`. */
const poidsAvec = (m: Modele, cle: Id, image: string): number =>
  Object.values(m.annotations?.textures ?? {}).reduce((s, x) => s + (x.id === cle ? 0 : x.image.length), 0) + image.length;

export type ResultatReduction = { readonly ok: true; readonly modele: Modele } | { readonly ok: false; readonly motif: "sans-copie" | "pixels" | "image" | "budget" };

/**
 * Réduit la copie gardée d'une texture, en un pas : `image` (même type que l'original, aux pixels `pixels`, plus petits
 * que la copie actuelle) remplace la copie sous la même empreinte. Refusé si la texture n'a pas de copie, si les pixels ne
 * réduisent pas, si l'image est mal formée, ou si le total des images dépasserait le budget de la Planche (un nouvel
 * encodage peut peser plus lourd que l'original, même à pixels réduits).
 */
export function reduireTexture(m: Modele, empreinte: string, image: string, pixels: ReductionTexture): ResultatReduction {
  const cle = cleImageTexture(empreinte);
  const img = m.annotations?.textures?.[cle];
  const t = Object.values(m.annotations?.materiaux ?? {}).find((x) => x.texture?.empreinte === empreinte)?.texture;
  if (!img || !t) return { ok: false, motif: "sans-copie" };
  const actuel = pixelsCopie(t, img);
  if (!(pixels.largeurPx <= actuel.largeurPx && pixels.hauteurPx <= actuel.hauteurPx && Math.max(pixels.largeurPx, pixels.hauteurPx) < Math.max(actuel.largeurPx, actuel.hauteurPx))) return { ok: false, motif: "pixels" };
  const nouvelle: ImageTexture = { id: cle, empreinte, image, reduction: { largeurPx: pixels.largeurPx, hauteurPx: pixels.hauteurPx } };
  if (!image.startsWith(`data:${t.type};`) || !estImageTexture(cle, nouvelle)) return { ok: false, motif: "image" };
  if (poidsAvec(m, cle, image) > IMAGES_TEXTURES_MAX_PLANCHE) return { ok: false, motif: "budget" };
  return {
    ok: true,
    modele: modifierAnnotations(m, (a) => {
      a.textures[cle] = nouvelle;
    }).modele,
  };
}

export type RetourOriginal = { readonly ok: true; readonly modele: Modele } | { readonly ok: false; readonly motif: "sans-reduction" | "image" | "trop-grande" | "budget" };

/**
 * Revient à l'original d'une copie réduite, en un pas : `image` (data URI de l'original, dont l'appelant a vérifié
 * l'empreinte) remplace la copie. Refusé si l'original ne voyage pas dans la Planche (plus de 4 096 px) ou ne tient
 * plus dans le budget des images.
 */
export function revenirOriginalTexture(m: Modele, empreinte: string, image: string): RetourOriginal {
  const cle = cleImageTexture(empreinte);
  const img = m.annotations?.textures?.[cle];
  const t = Object.values(m.annotations?.materiaux ?? {}).find((x) => x.texture?.empreinte === empreinte)?.texture;
  if (!img?.reduction || !t) return { ok: false, motif: "sans-reduction" };
  if (!textureEmbarquable(t)) return { ok: false, motif: "trop-grande" };
  const entiere: ImageTexture = { id: cle, empreinte, image };
  if (!image.startsWith(`data:${t.type};`) || !estImageTexture(cle, entiere)) return { ok: false, motif: "image" };
  if (poidsAvec(m, cle, image) > IMAGES_TEXTURES_MAX_PLANCHE) return { ok: false, motif: "budget" };
  return {
    ok: true,
    modele: modifierAnnotations(m, (a) => {
      a.textures[cle] = entiere;
    }).modele,
  };
}
