/**
 * Copie d'une Planche montrée aux membres d'un projet : le dessin, les cotes et les textes, sans aucune position.
 *
 * La copie est composée de ce qui est permis, champ par champ, jamais du modèle privé de ce qui est interdit : une donnée
 * ajoutée plus tard à la Planche reste donc absente tant qu'elle n'est pas nommée ici. N'y figurent ni Emplacement, ni
 * point de base, ni fonds calés, photos situées, références, variantes, repères, données d'extension ou de métier ; le
 * terrain et la parcelle lus d'une source géographique sont retirés avec leur géométrie, et les images perdent leurs
 * métadonnées (un appareil photo y écrit la position).
 *
 * Ce qui reste peut encore dire une position d'une façon que Fadi ne sait pas retirer : un dessin tracé en coordonnées
 * projetées, ou des coordonnées écrites dans un nom ou un texte. La copie est alors refusée, avec un motif qui ne répète
 * pas la donnée. Une adresse postale écrite à la main n'est pas reconnaissable : l'auteur en est averti avant de montrer.
 */
import type { AnnotationsMutables, Cote, Materiau, Scene, TexteAnnotation } from "./annotations.js";
import { lireModelePlanche } from "./delta.js";
import { decoderBase64 } from "./formats-3d.js";
import type { Contexte, Definition, Id, Modele, Occurrence } from "./geometrie-libre.js";
import { terrainSiteDe } from "./terrain-site.js";
import type { ImageTexture } from "./textures.js";

/** `a-republier` : présentation publiée sans la marque de ses objets situés (`presentation-sans-position.ts`). */
export type MotifPosition = "illisible" | "a-republier" | "geometrie-projetee" | "texte-coordonnees" | "image-illisible";
export type GenreObjetSitue = "planche" | "texte" | "cote" | "objet" | "composant" | "scene" | "coupe" | "matiere" | "balise" | "reglage" | "carte" | "presentation" | "local" | "plan" | "son";
/** Objet dont un texte porte des coordonnées, pour que l'auteur le retrouve : ses nombres sont remplacés par « … ». */
export interface ObjetSitue { readonly genre: GenreObjetSitue; readonly texte: string }
/** `objets` : renseigné pour `texte-coordonnees`. À l'auteur seulement, jamais dans une réponse faite à un membre. */
export interface CopieRefusee { readonly ok: false; readonly motif: MotifPosition; readonly objets?: readonly ObjetSitue[] }
export type CopieSansPosition = { readonly ok: true; readonly modele: Modele } | CopieRefusee;

/**
 * Éloignement de l'origine (m) au-delà duquel un dessin est tenu pour tracé en coordonnées projetées : aucune Planche ne
 * couvre 20 km, alors que les grilles nationales comptent en centaines de kilomètres.
 */
export const ELOIGNEMENT_MAX = 20_000;

/** Données posées sur un objet lu d'une source géographique : l'objet entier reste chez son auteur. */
const OBJET_SITUE = /terrain|parcelle|limite|cadastr|site|geodata|emplacement|voirie|osm|kml/i;

/** Imbrication au-delà de laquelle une valeur recopiée est tenue pour piégée ; celles de Fadi n'en comptent pas dix. */
const IMBRICATION_MAX = 64;
export function tropImbrique(racine: unknown): boolean {
  let rang: object[] = typeof racine === "object" && racine ? [racine] : [];
  for (let n = 0; rang.length; n += 1) {
    if (n > IMBRICATION_MAX) return true;
    const suivant: object[] = [];
    for (const x of rang) for (const y of Object.values(x)) if (typeof y === "object" && y !== null) suivant.push(y);
    rang = suivant;
  }
  return false;
}

type Champs<T> = readonly (keyof T)[];
function garder<T extends object>(x: T, champs: Champs<T>): T {
  const r: Partial<T> = {};
  for (const k of champs) if (x[k] !== undefined) r[k] = x[k];
  return r as T;
}
const parId = <T extends { readonly id: Id }>(r: Readonly<Record<Id, T>> | undefined, f: (x: T) => T | null): Record<Id, T> => {
  const sortie: Record<Id, T> = {};
  for (const [id, x] of Object.entries(r ?? {})) {
    const y = f(x);
    if (y) sortie[id] = y;
  }
  return sortie;
};

/** Objet lu d'une source géographique (terrain, parcelle, limite, IfcSite). */
export const estObjetSitue = (o: Occurrence): boolean => Object.keys(o.donnees ?? {}).some((k) => OBJET_SITUE.test(k)) || o.ifc?.classe.toLowerCase() === "ifcsite";

const copierContexte = (c: Contexte): Contexte => ({
  sommets: parId(c.sommets, (s) => garder(s, ["id", "position"])),
  aretes: parId(c.aretes, (a) => garder(a, ["id", "a", "b", "adoucie", "masquee", "courbe", "balise"])),
  faces: parId(c.faces, (f) => garder(f, ["id", "exterieur", "trous", "normale", "materiauRecto", "materiauVerso", "masquee", "balise", "calage"])),
  courbes: parId(c.courbes, (k) => garder(k, ["id", "genre", "aretes", "centre", "rayon", "normale"])),
  occurrences: parId(c.occurrences, (o) => (estObjetSitue(o) ? null : garder(o, ["id", "definition", "transformation", "materiau", "balise", "nom", "masquee", "verrouille"]))),
});

/** Définitions encore posées depuis la racine : celle d'un objet retiré part avec lui. */
function definitionsPosees(racine: Contexte, toutes: Readonly<Record<Id, Definition>>): Record<Id, Definition> {
  const posees: Record<Id, Definition> = {};
  const aVoir: Contexte[] = [racine];
  for (let c = aVoir.pop(); c; c = aVoir.pop()) {
    for (const { definition } of Object.values(c.occurrences)) {
      const d = toutes[definition];
      if (!d || posees[definition]) continue;
      posees[definition] = { ...garder(d, ["id", "nom", "genre", "faceCamera"]), contenu: copierContexte(d.contenu) };
      aVoir.push(posees[definition].contenu);
    }
  }
  return posees;
}

const STYLE_TEXTE = ["police", "hauteurTexte", "alignement"] as const;
const CHAMPS_COTE = [
  "id", "genre", "a", "b", "sommets", "position", "direction", "courbe", "centre", "rayon", "normale", "point", "sommet", "reference",
  "texteForce", "style", "chemin", "balise", ...STYLE_TEXTE,
] as const;

/** Une cote d'altitude se lit au ±0,00 du dessin : ni altitude du site, ni système vertical. */
function copierCote(c: Cote): Cote {
  const copie = garder(c, CHAMPS_COTE as unknown as Champs<Cote>);
  return copie.genre === "niveau" ? { ...copie, reference: "projet" } : copie;
}
const CHAMPS_TEXTE = ["id", "genre", "texte", "balise", "position", "ancre", "entite", "chemin", "ecran", "etiquettePiece", ...STYLE_TEXTE] as const;
const copierTexte = (t: TexteAnnotation): TexteAnnotation => garder(t, CHAMPS_TEXTE as unknown as Champs<TexteAnnotation>);
const copierScene = (s: Scene): Scene => garder(s, ["id", "nom", "position", "cible", "champDeVision", "projection", "ombres", "etat", "echelle", "ordre"]);

/** Une texture dont l'image n'est pas dans le dessin est servie à son seul auteur : la matière garde sa couleur. */
function copierMatiere(m: Materiau, images: Readonly<Record<Id, ImageTexture>>): Materiau {
  const x = garder(m, ["id", "nom", "couleur", "opacite", "texture", "parametrique", "coloris"]);
  if (!x.texture || images[`tx-${x.texture.empreinte}`]) return x;
  return garder(x, ["id", "nom", "couleur", "opacite"]);
}

// ————————————————————————————————————————————————————————————— Images : métadonnées

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
export function enBase64(o: Uint8Array): string {
  const morceaux: string[] = [];
  for (let i = 0; i < o.length; i += 3) {
    const n = (o[i]! << 16) | ((o[i + 1] ?? 0) << 8) | (o[i + 2] ?? 0);
    morceaux.push(ALPHABET[n >> 18]! + ALPHABET[(n >> 12) & 63]! + (i + 1 < o.length ? ALPHABET[(n >> 6) & 63]! : "=") + (i + 2 < o.length ? ALPHABET[n & 63]! : "="));
  }
  return morceaux.join("");
}
function assembler(parts: readonly Uint8Array[]): Uint8Array {
  const r = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) {
    r.set(p, i);
    i += p.length;
  }
  return r;
}

/** JPEG sans ses segments d'application (EXIF, XMP, IPTC) ni commentaires ; le JFIF et l'Adobe, utiles au rendu, restent. */
function jpegSansMetadonnees(o: Uint8Array): Uint8Array | null {
  if (o[0] !== 0xff || o[1] !== 0xd8) return null;
  const parts = [o.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= o.length) {
    if (o[i] !== 0xff) return null;
    const m = o[i + 1]!;
    if (m === 0xff) {
      i += 1;
      continue;
    }
    if (m === 0xda) {
      // Après l'image, tout octet de plus (vignette, seconde image) est laissé.
      let fin = -1;
      for (let j = i + 2; j + 1 < o.length; j += 1) if (o[j] === 0xff && o[j + 1] === 0xd9) { fin = j + 2; break; }
      if (fin < 0) return null;
      return assembler([...parts, o.subarray(i, fin)]);
    }
    const longueur = (o[i + 2]! << 8) | o[i + 3]!;
    if (longueur < 2 || i + 2 + longueur > o.length) return null;
    if (!((m >= 0xe1 && m <= 0xed) || m === 0xef || m === 0xfe)) parts.push(o.subarray(i, i + 2 + longueur));
    i += 2 + longueur;
  }
  return null;
}

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** Blocs PNG nécessaires au rendu ; les autres (textes, EXIF, date, blocs privés) sont laissés. */
const BLOCS_PNG = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "pHYs"]);
function pngSansMetadonnees(o: Uint8Array): Uint8Array | null {
  if (!PNG.every((v, k) => o[k] === v)) return null;
  const parts = [o.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= o.length) {
    const longueur = ((o[i]! << 24) | (o[i + 1]! << 16) | (o[i + 2]! << 8) | o[i + 3]!) >>> 0;
    const fin = i + 12 + longueur;
    if (fin > o.length) return null;
    const type = String.fromCharCode(o[i + 4]!, o[i + 5]!, o[i + 6]!, o[i + 7]!);
    if (BLOCS_PNG.has(type)) parts.push(o.subarray(i, fin));
    if (type === "IEND") return assembler(parts);
    i = fin;
  }
  return null;
}

/** Octets d'une image PNG ou JPEG sans ses métadonnées ; `null` si elle ne se lit pas de bout en bout. */
export const octetsImageSansMetadonnees = (type: string, o: Uint8Array): Uint8Array | null => (type === "image/jpeg" ? jpegSansMetadonnees(o) : type === "image/png" ? pngSansMetadonnees(o) : null);
function imageSansMetadonnees(image: string): string | null {
  const virgule = image.indexOf(",");
  const entete = image.slice(0, virgule + 1);
  const o = decoderBase64(image.slice(virgule + 1));
  const net = entete === "data:image/jpeg;base64," ? jpegSansMetadonnees(o) : entete === "data:image/png;base64," ? pngSansMetadonnees(o) : null;
  return net && entete + enBase64(net);
}

// ————————————————————————————————————————————————————————————— Ce qui ne sait pas être retiré

const COORDONNEES: readonly RegExp[] = [
  /\bEPSG\b/i,
  /\b(NGF|NGM|EGM ?\d*|WGS ?84|Lambert|Merchich|UTM)\b/i,
  /\b(lat|latitude|lon|lng|longitude)\b\.?\s*[:=]?\s*[-−+]?\d/i,
  /\d{1,3}\s*°\s*\d{1,2}(?:[.,]\d+)?\s*['’′]/,
  /[-−]?\d{1,3}[.,]\d{4,}\s*°?\s*[NSEOW]?[\s,;/|]+[-−]?\d{1,3}[.,]\d{4,}/i,
  /\b\d{6,7}(?:[.,]\d+)?\s*(?:m\b)?[\s,;/|]+(?:[YENX]\s*[:=]?\s*)?\d{6,7}(?:[.,]\d+)?\b/i,
  /\b(geo:|maps\.|goo\.gl|openstreetmap|plus\.codes)/i,
  /\d{1,3}[.,]\d+\s*°?\s*[NS]\b.{0,5}?\d{1,3}[.,]\d+\s*°?\s*[EWO]\b/,
  /\d{1,3}(?:['’]\d{3}){1,2}(?:[.,]\d+)?\s*(?:m\b)?[\s,;/|]+(?:[YENX]\s*[:=]?\s*)?\d{1,3}(?:['’]\d{3}){1,2}\b/i,
  /\b[XYEN]\s*[:=]?\s*\d{6,7}(?:[.,]\d+)?\b/,
  /\b[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}\b/,
];
/** Un texte porte-t-il des coordonnées, un système de repérage ou un lien de carte ? */
export function texteSitue(t: string): boolean {
  // Une suite de blancs vaut un blanc : sinon le temps de lecture croît avec le cube de sa longueur.
  const serre = t.replace(/\s+/g, " ");
  return COORDONNEES.some((r) => r.test(serre));
}

/** Clés dont le texte est un identifiant ou une image, jamais une phrase de l'auteur. */
const HORS_TEXTE = new Set(["id", "definition", "a", "b", "courbe", "balise", "materiau", "materiauRecto", "materiauVerso", "empreinte", "image", "couleur"]);
function textesDe(racine: unknown): string[] {
  const textes: string[] = [];
  const aVoir: unknown[] = [racine];
  while (aVoir.length) {
    const x = aVoir.pop();
    if (typeof x === "string") textes.push(x);
    else if (Array.isArray(x)) for (const y of x) aVoir.push(y);
    else if (x && typeof x === "object") for (const [k, y] of Object.entries(x)) if (!HORS_TEXTE.has(k)) aVoir.push(y);
  }
  return textes;
}

/**
 * Le texte en cause, reconnaissable par son auteur, sans ses nombres ; un repère court (« B1 ») reste. Ce n'est pas une
 * protection : le résultat ne sort que vers l'auteur, jamais vers un membre.
 */
export const masquer = (t: string) => t.replace(/([A-Za-z]\d{1,2}\b(?![.,°]\d))|\d+(?:[.,°'’′"″]\d+)*[°'’′"″]?/g, (_n, repere?: string) => repere ?? "…").trim().slice(0, 80);

function objetsSitues(nom: string, racine: Contexte, definitions: Readonly<Record<Id, Definition>>, a: Partial<AnnotationsMutables>): ObjetSitue[] {
  const contextes = [racine, ...Object.values(definitions).map((d) => d.contenu)];
  const parGenre: readonly (readonly [GenreObjetSitue, readonly unknown[]])[] = [
    ["planche", [nom]],
    ["texte", Object.values(a.textes ?? {})],
    ["cote", Object.values(a.cotes ?? {})],
    ["objet", contextes.flatMap((c) => Object.values(c.occurrences))],
    ["composant", Object.values(definitions).map((d) => d.nom)],
    ["scene", Object.values(a.scenes ?? {})],
    ["coupe", Object.values(a.plansDeCoupe ?? {})],
    ["matiere", Object.values(a.materiaux ?? {})],
    ["balise", Object.values(a.balises ?? {})],
    ["reglage", [a.reglages]],
  ];
  return parGenre.flatMap(([genre, liste]) => liste.flatMap((x) => {
    const texte = textesDe(x).find(texteSitue);
    return texte === undefined ? [] : [{ genre, texte: masquer(texte) }];
  }));
}

const loin = (...n: number[]) => n.some((v) => !Number.isFinite(v) || Math.abs(v) > ELOIGNEMENT_MAX);
const contexteLoin = (c: Contexte) =>
  Object.values(c.sommets).some((s) => loin(s.position.x, s.position.y, s.position.z)) ||
  Object.values(c.faces).some((f) => f.calage?.origine && loin(f.calage.origine.x, f.calage.origine.y, f.calage.origine.z)) ||
  Object.values(c.occurrences).some((o) => loin(o.transformation[3]!, o.transformation[7]!, o.transformation[11]!));

/**
 * Un dessin entier tracé en degrés tient au sol dans quelques centimètres, loin de l'origine, dans les plages de la longitude
 * et de la latitude ; sa hauteur, elle, peut être en mètres. `min` et `max` : les deux axes du sol. Un vrai bâtiment mesure plus de `COTE_EN_DEGRES` ; un petit objet seul, dessiné loin de l'origine, est
 * refusé à tort plutôt que montré.
 */
const COTE_EN_DEGRES = 0.1;
export function enDegres(min: readonly number[], max: readonly number[]): boolean {
  const centre = min.map((v, k) => Math.abs((v + max[k]!) / 2));
  return min.every((v, k) => max[k]! - v < COTE_EN_DEGRES) && centre.some((c) => c >= 1) && centre.every((c) => c <= 180);
}
type Boite = { readonly min: number[]; readonly max: number[] };
/** Boîte de tout ce que pose un contexte, objets compris ; chaque définition n'est mesurée qu'une fois. */
function boiteDe(c: Contexte, definitions: Readonly<Record<Id, Definition>>, deja = new Map<Id, Boite | null>()): Boite | null {
  const b: Boite = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  const ajouter = (q: readonly number[]) => q.forEach((v, k) => {
    b.min[k] = Math.min(b.min[k]!, v);
    b.max[k] = Math.max(b.max[k]!, v);
  });
  for (const { position: p } of Object.values(c.sommets)) ajouter([p.x, p.y, p.z]);
  for (const { definition, transformation: t } of Object.values(c.occurrences)) {
    if (!deja.has(definition)) {
      deja.set(definition, null);
      const d = definitions[definition];
      if (d) deja.set(definition, boiteDe(d.contenu, definitions, deja));
    }
    const e = deja.get(definition);
    if (!e) continue;
    for (let coin = 0; coin < 8; coin += 1) {
      const q = [0, 1, 2].map((k) => ((coin >> k) & 1 ? e.max : e.min)[k]!);
      ajouter([0, 1, 2].map((l) => t[l * 4]! * q[0]! + t[l * 4 + 1]! * q[1]! + t[l * 4 + 2]! * q[2]! + t[l * 4 + 3]!));
    }
  }
  return Number.isFinite(b.min[0]!) ? b : null;
}

/** Points des annotations gardées : une cote ou une scène restée en coordonnées projetées dit aussi la position. */
function pointsLoin(racine: unknown): boolean {
  const aVoir: unknown[] = [racine];
  while (aVoir.length) {
    const x = aVoir.pop();
    if (!x || typeof x !== "object") continue;
    const p = x as Record<string, unknown>;
    if (typeof p["x"] === "number" && typeof p["y"] === "number" && loin(p["x"], p["y"], typeof p["z"] === "number" ? p["z"] : 0)) return true;
    for (const y of Object.values(p)) aVoir.push(y);
  }
  return false;
}

/** Copie montrable d'un modèle rangé, ou le motif du refus. `nom` : nom de la Planche, lu avec les textes. */
export function copieSansPosition(brut: unknown, nom = ""): CopieSansPosition {
  try {
    return copier(brut, nom);
  } catch (e) {
    // Imbrication sans fin raisonnable (pile épuisée) : le contenu est refusé, il ne fait pas échouer la page du projet.
    if (e instanceof RangeError) return { ok: false, motif: "illisible" };
    throw e;
  }
}
function copier(brut: unknown, nom: string): CopieSansPosition {
  const source = lireModelePlanche(brut);
  if (!source) return { ok: false, motif: "illisible" };
  const a = source.annotations;
  const racine = copierContexte(source.racine);
  const definitions = definitionsPosees(racine, source.definitions);
  const materiauxSource = Object.values(a?.materiaux ?? {});
  const images: Record<Id, ImageTexture> = {};
  for (const m of materiauxSource) {
    const t = m.texture && a?.textures?.[`tx-${m.texture.empreinte}`];
    if (!t || images[t.id]) continue;
    const image = imageSansMetadonnees(t.image);
    if (!image) return { ok: false, motif: "image-illisible" };
    images[t.id] = { ...garder(t, ["id", "empreinte", "reduction"]), image };
  }
  // La grille de cotes posée sur un terrain chargé part avec lui.
  const cotesDuTerrain = new Set<Id>(terrainSiteDe(source)?.info.cotes ?? []);
  const annotations: Partial<AnnotationsMutables> = {
    guides: {},
    cotes: parId(a?.cotes, (c) => (cotesDuTerrain.has(c.id) ? null : copierCote(c))),
    textes: parId(a?.textes, copierTexte),
    plansDeCoupe: parId(a?.plansDeCoupe, (p) => garder(p, ["id", "origine", "normale", "u", "w", "demiU", "demiW", "actif", "inverse", "nom", "profondeur", "balise"])),
    materiaux: parId(a?.materiaux, (m) => copierMatiere(m, images)),
    balises: parId(a?.balises, (b) => garder(b, ["id", "nom", "couleur", "visible", "epaisseur", "trait"])),
    scenes: parId(a?.scenes, copierScene),
    textures: images,
    ...(a?.reglages
      ? { reglages: garder(a.reglages, ["accrochageLongueur", "accrochageAngle", "extremitesTexte", "alignerTexte", "extremitesCote", "alignerCote", "formatCote", "styleCote", "stylesCote", "uniteSaisie"]) }
      : {}),
  };
  const boite = boiteDe(racine, definitions);
  if (boite && enDegres(boite.min.slice(0, 2), boite.max.slice(0, 2))) return { ok: false, motif: "geometrie-projetee" };
  if (contexteLoin(racine) || Object.values(definitions).some((d) => contexteLoin(d.contenu)) || pointsLoin(annotations)) return { ok: false, motif: "geometrie-projetee" };
  const objets = objetsSitues(nom, racine, definitions, annotations);
  if (objets.length) return { ok: false, motif: "texte-coordonnees", objets };
  const modele = lireModelePlanche({ racine, definitions, prochainId: source.prochainId, annotations });
  return modele && !tropImbrique(modele) ? { ok: true, modele } : { ok: false, motif: "illisible" };
}
