/**
 * Copie d'une Planche montrée aux membres d'un projet : le dessin, les cotes et les textes, sans aucune position.
 *
 * La copie est composée de ce qui est permis, champ par champ, jamais du modèle privé de ce qui est interdit : une donnée
 * ajoutée plus tard à la Planche reste donc absente tant qu'elle n'est pas nommée ici. N'y figurent ni Emplacement, ni
 * point de base, ni fonds calés, photos situées, références, variantes, repères, données d'extension ou de métier ; le
 * terrain et la parcelle lus d'une source géographique sont retirés avec leur géométrie, les ombres capturées aussi, et les images perdent leurs
 * métadonnées (un appareil photo y écrit la position).
 *
 * Ce qui reste peut encore dire une position d'une façon que Fadi ne sait pas retirer : un dessin tracé en coordonnées
 * projetées, ou des coordonnées écrites dans un nom ou un texte. La copie est alors refusée, avec un motif qui ne répète
 * pas la donnée. Une adresse postale écrite à la main n'est pas reconnaissable : l'auteur en est averti avant de montrer.
 *
 * Limite : un terrain n'est reconnu que par sa marque ou par l'origine que Fadi en garde. Éclaté avant que cette origine
 * soit enregistrée, ou lu d'un fichier IFC qui ne le déclare pas comme un site, il reste dans la copie comme une géométrie
 * ordinaire. `reliefs-possibles.ts` signale les formes qui y ressemblent, pour une relecture.
 */
import type { AnnotationsMutables, Cote, Materiau, Scene, TexteAnnotation } from "./annotations.js";
import { lireModelePlanche } from "./delta.js";
import { decoderBase64 } from "./formats-3d.js";
import type { Contexte, Definition, Id, Modele, Occurrence } from "./geometrie-libre.js";
import { jpegSansMetadonnees, pngSansMetadonnees } from "./images-sans-metadonnees.js";
import { NOM_BALISE_OMBRES, OMBRE_ECRITE } from "./ombres-capturees.js";
import { tracesSolairesDe } from "./traces-solaires.js";
import { cotesDuGroupe, estCoteDuTerrain, motifOrigine, objetsDuSiteDesignes, originesLibres, originesObjet, type OrigineSuivie } from "./origine-objets.js";
import type { ImageTexture } from "./textures.js";

/** Marque d'une scène publiée dont les objets situés sont reconnus par leur origine, même éclatés (`scene-presentation.ts`). */
export const MARQUE_SITUES = "origines";

/** `visite-indisponible` : visite demandée sur un lien, sans aucun local praticable ; `visite-trop-grande` : sol de plus de cellules que la page du client n'en lit. `a-republier` : présentation publiée sans la marque de ses objets situés (`presentation-sans-position.ts`). */
export type MotifPosition = "illisible" | "a-republier" | "geometrie-projetee" | "texte-coordonnees" | "image-illisible" | "visite-indisponible" | "visite-trop-grande";
export type GenreObjetSitue = "planche" | "texte" | "cote" | "objet" | "composant" | "scene" | "coupe" | "matiere" | "balise" | "reglage" | "carte" | "presentation" | "local" | "plan" | "son";
/** Objet dont un texte porte des coordonnées, pour que l'auteur le retrouve : ses nombres sont remplacés par « … ». */
export interface ObjetSitue { readonly genre: GenreObjetSitue; readonly texte: string }
/** `objets` : renseigné pour `texte-coordonnees`. À l'auteur seulement, jamais dans une réponse faite à un membre. */
export interface CopieRefusee { readonly ok: false; readonly motif: MotifPosition; readonly objets?: readonly ObjetSitue[] }
/**
 * `facesRetirees` : faces sans groupe retirées avec un terrain éclaté parmi elles, celles du bâtiment comprises ; rien ne
 * les distingue plus. Dit à l'auteur avant de montrer.
 */
export type CopieSansPosition = { readonly ok: true; readonly modele: Modele; readonly facesRetirees: number } | CopieRefusee;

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

/** Ce qui vient du site dans un dessin : ses objets, et les faces et arêtes nues d'un contexte (`null` : la racine). */
export interface Situes { readonly objet: (o: Occurrence) => boolean; readonly libre: (d: Definition | null) => boolean }
const duSite = (origines: readonly OrigineSuivie[]): boolean => origines.some((o) => motifOrigine(o) === "site");
/** Balises des ombres capturées : leur tracé, à une date et une heure dites, se calcule depuis la latitude et le nord du terrain. */
const balisesOmbres = (m: Modele): ReadonlySet<Id> => new Set(Object.values(m.annotations?.balises ?? {}).filter((b) => b.nom === NOM_BALISE_OMBRES).map((b) => b.id));
/**
 * Objet lu d'une source géographique (terrain, parcelle, limite, IfcSite), ou qui en garde l'origine : éclaté, regroupé, rangé
 * ailleurs ; ombre capturée et diagramme solaire (`tracesSolairesDe`).
 */
export function situesDe(m: Modele): Situes {
  const designes = objetsDuSiteDesignes(m), traces = tracesSolairesDe(m);
  return {
    objet: (o) => {
      if (traces.ombre(o) || traces.diagramme(o)) return true;
      const d = m.definitions[o.definition];
      return [...Object.keys(o.donnees ?? {}), ...Object.keys(d?.donnees ?? {})].some((k) => OBJET_SITUE.test(k)) || o.ifc?.classe.toLowerCase() === "ifcsite" || duSite(originesObjet(o, d, designes));
    },
    libre: (d) => duSite(originesLibres(m, d)),
  };
}

/** `nu` : les faces et arêtes propres au contexte viennent du site ; seuls ses objets sont gardés. */
const copierContexte = (c: Contexte, situes: Situes, nu: boolean): Contexte => ({
  sommets: nu ? {} : parId(c.sommets, (s) => garder(s, ["id", "position"])),
  aretes: nu ? {} : parId(c.aretes, (a) => garder(a, ["id", "a", "b", "adoucie", "masquee", "courbe", "balise"])),
  faces: nu ? {} : parId(c.faces, (f) => garder(f, ["id", "exterieur", "trous", "normale", "materiauRecto", "materiauVerso", "masquee", "balise", "calage"])),
  courbes: nu ? {} : parId(c.courbes, (k) => garder(k, ["id", "genre", "aretes", "centre", "rayon", "normale"])),
  occurrences: parId(c.occurrences, (o) => (situes.objet(o) ? null : garder(o, ["id", "definition", "transformation", "materiau", "balise", "nom", "masquee", "verrouille"]))),
});

/** Définitions encore posées depuis la racine : celle d'un objet retiré part avec lui. */
function definitionsPosees(racine: Contexte, toutes: Readonly<Record<Id, Definition>>, situes: Situes): Record<Id, Definition> {
  const posees: Record<Id, Definition> = {};
  const aVoir: Contexte[] = [racine];
  for (let c = aVoir.pop(); c; c = aVoir.pop()) {
    for (const { definition } of Object.values(c.occurrences)) {
      const d = toutes[definition];
      if (!d || posees[definition]) continue;
      posees[definition] = { ...garder(d, ["id", "nom", "genre", "faceCamera"]), contenu: copierContexte(d.contenu, situes, situes.libre(d)) };
      aVoir.push(posees[definition].contenu);
    }
  }
  return posees;
}

const STYLE_TEXTE = ["police", "hauteurTexte", "alignement"] as const;
const CHAMPS_COTE = [
  "id", "genre", "a", "b", "sommets", "position", "direction", "courbe", "centre", "rayon", "normale", "mesure", "point", "sommet", "reference",
  "texteForce", "style", "chemin", "balise", ...STYLE_TEXTE,
] as const;

/** Une cote d'altitude se lit au ±0,00 du dessin : ni altitude du site, ni système vertical. */
function copierCote(c: Cote): Cote {
  const copie = garder(c, CHAMPS_COTE as unknown as Champs<Cote>);
  return copie.genre === "niveau" ? { ...copie, reference: "projet" } : copie;
}
const CHAMPS_TEXTE = ["id", "genre", "texte", "balise", "position", "ancre", "entite", "chemin", "ecran", "etiquettePiece", ...STYLE_TEXTE] as const;
const copierTexte = (t: TexteAnnotation): TexteAnnotation => garder(t, CHAMPS_TEXTE as unknown as Champs<TexteAnnotation>);
const copierScene = (s: Scene): Scene => garder(s, ["id", "nom", "position", "cible", "champDeVision", "projection", "verticales", "ombres", "etat", "echelle", "ordre"]);

/** Une texture dont l'image n'est pas dans le dessin est servie à son seul auteur : la matière garde sa couleur. */
function copierMatiere(m: Materiau, images: Readonly<Record<Id, ImageTexture>>, servies: boolean): Materiau {
  const x = garder(m, ["id", "nom", "couleur", "opacite", "texture", "parametrique", "coloris"]);
  if (!x.texture || servies || images[`tx-${x.texture.empreinte}`]) return x;
  return garder(x, ["id", "nom", "couleur", "opacite"]);
}

/** Matières que porte encore le dessin copié : celle d'un objet retiré part avec lui, son nom et son image compris. */
function matieresPosees(contextes: readonly Contexte[]): ReadonlySet<Id> {
  const posees = new Set<Id>();
  for (const c of contextes) {
    for (const f of Object.values(c.faces)) for (const m of [f.materiauRecto, f.materiauVerso]) if (m) posees.add(m);
    for (const o of Object.values(c.occurrences)) if (o.materiau) posees.add(o.materiau);
  }
  return posees;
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
/** Octets d'une image PNG ou JPEG sans ses métadonnées ; `null` si elle ne se lit pas de bout en bout. */
export const octetsImageSansMetadonnees = (type: string, o: Uint8Array): Uint8Array | null => (type === "image/jpeg" ? jpegSansMetadonnees(o) : type === "image/png" ? pngSansMetadonnees(o) : null);
/** Image d'un dessin (`data:image/…;base64,`) sans ses métadonnées. */
export function imageSansMetadonnees(image: string): string | null {
  const virgule = image.indexOf(",");
  const entete = image.slice(0, virgule + 1);
  const o = decoderBase64(image.slice(virgule + 1));
  const net = entete === "data:image/jpeg;base64," ? jpegSansMetadonnees(o) : entete === "data:image/png;base64," ? pngSansMetadonnees(o) : null;
  return net && entete + enBase64(net);
}

// ————————————————————————————————————————————————————————————— Ce qui ne sait pas être retiré

/**
 * Coordonnée projetée : 6 ou 7 chiffres, d'un seul tenant ou par milliers (espace, apostrophe, point suivi
 * d'une virgule, virgule suivie d'un point).
 * Suivie d'une monnaie ou d'une unité de mesure, c'est un prix ou une quantité.
 */
const ENTIER = String.raw`(?:\d{6,7}|\d{3}[ '’]\d{3}|\d[ '’]\d{3}[ '’]\d{3}|\d{3}\.\d{3}(?=,\d)|\d\.\d{3}\.\d{3}|(?:\d,)?\d{3},\d{3}(?=\.\d))`;
const DECIMALES = String.raw`[.,]\d+(?!\d)`;
const PAS_UNE_QUANTITE = String.raw`(?!\s*(?:DHS?\b|MAD\b|dirhams?\b|€|EUR\b|CHF\b|\$|m[²³]|m[23]\b|ha\b|kg\b|k?Wh?\b|[kMG]?Pa\b|(?:da|k|M)N\b|N\/mm|l\b|BTU\b|%))`;
const PROJETEE = String.raw`(?<![\d.,])${ENTIER}(?:${DECIMALES}|(?![.,]?\d|[ '’]\d{3}(?!\d)))${PAS_UNE_QUANTITE}`;
const AXE = String.raw`(?:(?:[YENX]|Est|Nord|Ouest|Sud)\s*[:=]?\s*)`;

/** Ce qui suit un nombre avant son séparateur : l'unité, puis la lettre d'axe (« 111111.25 m E »). */
const APRES = String.raw`\s*(?:m\b)?\s*(?:(?:[EWONS]|Est|Nord|Ouest|Sud)\b)?`;

/** Deux grands nombres suivis chacun de sa lettre d'axe : l'axe suffit, quels que soient les milliers et la liaison. */
const GRAND = String.raw`(?<![\d.,])(?:\d{6,7}|\d{3}[ '’.,]\d{3}|\d[ '’.,]\d{3}[ '’.,]\d{3})(?:[.,]\d+)?\s*(?:m\b)?\s*\(?`;
const LIAISON = String.raw`\)?[\s,;:/|–—-]*(?:(?:et|and)\s+)?`;

const COORDONNEES: readonly RegExp[] = [
  new RegExp(String.raw`${GRAND}[EO]\b${LIAISON}${GRAND}[NS]\b|${GRAND}[NS]\b${LIAISON}${GRAND}[EOW]\b`),
  new RegExp(String.raw`\b(?:easting|northing)\b\s*(?:\(m\)\s*)?[:=]?\s*${GRAND}`, "i"),
  new RegExp(String.raw`(?<![\p{L}\d])[xyen]\s+(?:\d{6,7}|\d{3}[ '’]\d{3})${DECIMALES}${PAS_UNE_QUANTITE}`, "u"),
  // Identifiants qui désignent un lieu à eux seuls : parcelle suisse, carroyage militaire, trois mots, geohash.
  /\bCH ?\d{12}\b/, /\b\d{1,2}[C-HJ-NP-X] ?[A-HJ-NP-Z]{2} ?(?:(?:\d{2}){2,5}|\d{2,5} \d{2,5})\b/, /\/\/\/\p{L}+\.\p{L}+\.\p{L}+/u, /\bgeohash\b/i,
  /\d{1,3}\s*d\s*\d{1,2}\s*m\s*(?:\d{1,2}(?:[.,]\d+)?\s*s\s*)?[NSEOW]\b/i,
  /\bEPSG\b/i,
  /\b(NGF|NGM|EGM ?\d*|WGS ?84|Lambert|Merchich|UTM)\b/i,
  /\b(lat|latitude|lon|lng|longitude)\b\.?\s*[:=]?\s*[-−+]?\d/i,
  /\d{1,3}\s*(?:°|º|deg\b\.?|degrés?(?!\p{L}))\s*\d{1,2}(?:[.,]\d+)?\s*(?:['’′]|min)/iu,
  /[-−]?\d{1,3}[.,]\d{4,}\s*°?\s*[NSEOW]?[\s,;/|]+[-−]?\d{1,3}[.,]\d{4,}/i,
  new RegExp(String.raw`${PROJETEE}${APRES}\s*[,;/|]\s*${AXE}?${PROJETEE}`, "i"),
  new RegExp(String.raw`(?<![\d.,])(?:\d{6,7}|${ENTIER}${DECIMALES})${APRES}\s+${AXE}?(?:\d{6,7}(?!\d)|${ENTIER}${DECIMALES})${PAS_UNE_QUANTITE}`, "i"),
  // « et » relie aussi deux quantités : il ne compte qu'entre deux nombres à décimales.
  new RegExp(String.raw`(?<![\d.,])${ENTIER}${DECIMALES}${APRES}\s+(?:et|and)\s+${AXE}?${ENTIER}${DECIMALES}${PAS_UNE_QUANTITE}`, "i"),
  new RegExp(String.raw`\b(?:[XYEN]\s*[:=]?|[xyen]\s*[:=]|(?:[Ee]st|[Nn]ord|[Oo]uest|[Ss]ud|EST|NORD|OUEST|SUD|[Aa]bscisse|[Oo]rdonnée)\s*[:=]?)\s*${PROJETEE}`),
  /\b(geo:|maps\.|goo\.gl|openstreetmap|plus\.codes)/i,
  /\d{1,3}[.,]\d+\s*°?\s*[NS](?![A-Za-z]).{0,5}?\d{1,3}[.,]\d+\s*°?\s*[EWO]\b/,
  /\b[NS]\s*\d{1,2}(?:[.,]\d{2,}|[ °]\s?\d{1,2}\b).{0,14}?[EWO]\s*\d{1,3}(?:[.,]\d{2,}|[ °]\s?\d{1,2}\b)/,
  /\b\d{1,2}[ °:]\d{1,2}(?:[ :'’′]\d{1,2})?(?:[.,]\d+)?["”″]?\s*[NS]\b[\s,;/]*\d{1,3}[ °:]\d{1,2}(?:[ :'’′]\d{1,2})?(?:[.,]\d+)?["”″]?\s*[EWO]\b/,
  /\b[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}\b/,
  // Un titre foncier ou une réquisition d'immatriculation désigne un terrain à lui seul.
  /(?:\bT\.? ?F\.?|\b[Tt]itres? [Ff]onciers?|\bTITRE FONCIER|\b[Rr]équisition)(?: d.immatriculation)?\s*(?:[Nn](?:°|º|o|uméro)?\.?\s*)?[:#]?\s*[A-Z]?\d(?:[ .]?\d){2,}/,
];
/** Valeur d'un chiffre décimal de n'importe quelle écriture : chacune range ses dix chiffres à la suite, depuis …0 ou …6. */
function chiffre(c: string): string {
  const n = c.codePointAt(0)!, rang = n & 15;
  return String(rang > 9 || (rang > 5 && !/\p{Nd}/u.test(String.fromCodePoint(n - rang))) ? rang - 6 : rang);
}
/** Un seul signe entre deux chiffres, qui n'est ni une lettre, ni un opérateur, ni un tiret, ni une prime ou une apostrophe d'usage : une virgule. */
const SEPARATEUR_ETRANGER = /(?<![\d.,])(\d{1,3})(?![\p{Ll}\p{Lu}\p{N}\p{Pd}\p{Sm}\p{Sc}\p{So}’′″”])(?: ?\p{M}|`|[^\x00-\x7F])(?=\d)/gu;
/** Même texte, ses nombres écrits d'une seule façon : chiffres, tirets, blancs, signes invisibles, exposants, zéros de tête. */
export function normaliserNombres(t: string): string {
  return t.normalize("NFKC").replace(/\p{Cf}/gu, "").replace(/(?![0-9])\p{Nd}/gu, chiffre).replace(/٫/g, ".").replace(/٬/g, "")
    .replace(SEPARATEUR_ETRANGER, "$1.").replace(/[\p{Pd}−]/gu, "-").replace(/\s+/g, " ")
    .replace(/(?<![\w.,])(\d{1,12}(?:[.,]\d{1,20})?)e([+-]?\d{1,2})(?!\w)/gi, (tout, m: string, e: string) => {
      const n = Number(`${m.replace(",", ".")}e${e}`);
      return Number.isFinite(n) && n < 1e9 && n > 1e-6 ? n.toFixed(20).slice(0, 24).replace(/\.?0+$/, "") : tout;
    })
    .replace(/(?<![\d.,])0+(?=\d)/g, "");
}
/** Un texte porte-t-il des coordonnées, un système de repérage, un lien de carte ou un titre foncier ? */
export function texteSitue(t: string): boolean {
  // Une suite de blancs vaut un blanc : sinon le temps de lecture croît avec le cube de sa longueur.
  const serre = t.replace(/\s+/g, " "), net = normaliserNombres(t);
  return COORDONNEES.some((r) => r.test(serre) || (net !== serre && r.test(net)));
}

/** Chaque lecture possible : dans « 1,2.5,3 », rien ne dit quelle virgule sépare deux nombres. */
const A_VIRGULE = /(?<!\d)(?=(\d{1,3}[.,]\d+)(?!\d))/g;
const PRES = 0.02;
/**
 * Ce texte porte-t-il, même écrit court, le couple de degrés de l'un de ces points (longitude, latitude), dans un ordre ou
 * dans l'autre ? Le signe n'est pas comparé. Une seule décimale est comparée à sa précision. `ecart` : signes au plus entre
 * les deux ; un long document compte trop de nombres pour s'en passer.
 */
export function coupleEcritPresDe(t: string, points: readonly (readonly [number, number])[], ecart = 60): boolean {
  if (!points.length) return false;
  const nombres = [...normaliserNombres(t).matchAll(A_VIRGULE)].map(({ 1: x = "", index }) => ({
    n: Number(x.replace(",", ".")), marge: Math.max(PRES, 1.001 * 10 ** -(x.length - 1 - x.search(/[.,]/))), debut: index, fin: index + x.length,
  }));
  return points.some((point) => {
    // Fin du dernier nombre proche de chaque axe : une seule lecture, quelle que soit la longueur du texte.
    const vus = [-Infinity, -Infinity];
    return nombres.some(({ n, marge, debut, fin }) => {
      const pres = point.map((axe) => Math.abs(n - Math.abs(axe)) < marge);
      const couple = pres.some((oui, k) => oui && vus[1 - k]! > -Infinity && debut - vus[1 - k]! <= ecart);
      pres.forEach((oui, k) => { if (oui) vus[k] = fin; });
      return couple;
    });
  });
}

/** Virgule ou point qui suit un nombre à virgule et en précède un autre : il les sépare. */
const ENTRE_DEUX = /(?<!\d)(\d{1,3}[.,]\d+)[.,](?=\d{1,3}[.,]\d)/g;
const DECIMAL = /(?<![\d.,])([-+]?)(\d{1,3}[.,]\d+)(?![\d.,]\d)( ?(?:[cmk]?m[23²³]?|ha|kg|t|h|min|s|%|€|EUR|CHF|DHS?|MAD|°C|k?W|dB)(?![\p{L}\d]))?/giu;
/** Cotes d'une porte ou d'une petite pièce : « 0,90 x 2,10 ». */
const COTES = /(?<![\d.,+-])\d[.,]\d+ ?[x×*] ?\d[.,]\d+(?![.,]?\d)/gi;
/**
 * Deux nombres à virgule sans unité, dont aucun ne dépasse ce que mesure un angle : là où aucun lieu n'est déclaré, rien ne
 * permet de dire que ce n'en est pas un. Dans le doute, le texte est refusé et son auteur le récrit, avec l'unité.
 */
export function coupleDouteux(t: string): boolean {
  const seuls = [...normaliserNombres(t).replace(COTES, " ").replace(ENTRE_DEUX, "$1 ; ").matchAll(DECIMAL)].filter((m) => !m[3]).map((m) => Number(m[2]!.replace(",", ".")));
  return seuls.filter((n) => n <= 180).length > 1;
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

function objetsSitues(nom: string, racine: Contexte, definitions: Readonly<Record<Id, Definition>>, a: Partial<AnnotationsMutables>, dit: (t: string) => boolean): ObjetSitue[] {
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
    const texte = textesDe(x).find(dit);
    return texte === undefined ? [] : [{ genre, texte: masquer(texte) }];
  }));
}

/**
 * Deux nombres courts dont un seul est négatif, à la suite ou liés par un séparateur : l'écriture d'un point à l'ouest ou au
 * sud. Deux niveaux restent en général sous cinq mètres, ou s'écrivent avec leur « + » ; dans le doute, l'auteur récrit le texte.
 */
const COUPLE_SIGNE = /(?<![\w.,+-])([-+]?)(\d{1,3}[.,]\d{2,}) ?°?(?: ?[,;/|_:·•()]{1,3} ?| )([-+]?)(\d{1,3}[.,]\d{2,})(?!\d| ?(?:m|cm|mm|m2|m3)\b)/g;
const coupleSigne = (t: string): boolean => [...normaliserNombres(t).matchAll(COUPLE_SIGNE)].some(([, s1, a, s2, b]) => {
  const x = Number(a!.replace(",", ".")), y = Number(b!.replace(",", ".")), seuil = s1 === "+" || s2 === "+" ? 15 : 5;
  return (s1 === "-") !== (s2 === "-") && Math.min(x, y) >= seuil && Math.min(x, y) <= 90 && Math.max(x, y) <= 180;
});
/** Lieu en degrés (longitude, latitude) ; `null` : le serveur n'en connaît aucun à quoi comparer un texte. */
export type LieuConnu = readonly (readonly [number, number])[] | null;
/** Texte qui situe ce dessin : par lui-même, ou parce qu'il répète, même écrit court, un lieu que le dessin déclare.
 * `connus` : ce lieu en degrés, calculé ailleurs ; `null` : inconnu, deux nombres sans unité sont alors douteux. */
export function texteDuSite(m: Modele, connus: LieuConnu = []): (t: string) => boolean {
  const e = m.annotations?.reglages?.emplacement;
  const points = [...(connus ?? []), ...(e && Number.isFinite(e.latitude) && Number.isFinite(e.longitude) ? [[e.longitude, e.latitude] as const] : [])];
  return (t) => texteSitue(t) || coupleSigne(t) || coupleEcritPresDe(t, points, Infinity) || (connus === null && coupleDouteux(t));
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

/** Ce qu'une copie garde en plus, sur choix de son auteur ; rien par défaut. */
export interface ReglesCopie {
  /** Emplacement, point de base, objets et cotes du terrain, coordonnées écrites : seulement sur l'accord de l'auteur. */
  readonly position?: boolean;
  /** Ombres capturées : elles disent la position, donc seulement avec elle. */
  readonly ombres?: boolean;
  /** Textures hors du dessin, que le serveur sert aussi à qui lit cette copie. */
  readonly texturesServies?: boolean;
  /** Lieu en degrés, tel que le serveur le connaît. */
  readonly connus?: LieuConnu;
}

/** Copie montrable d'un modèle rangé, ou le motif du refus. `nom` : nom de la Planche, lu avec les textes. */
export function copieSansPosition(brut: unknown, nom = "", regles: ReglesCopie = {}): CopieSansPosition {
  try {
    return copier(brut, nom, regles);
  } catch (e) {
    // Imbrication sans fin raisonnable (pile épuisée) : le contenu est refusé, il ne fait pas échouer la page du projet.
    if (e instanceof RangeError) return { ok: false, motif: "illisible" };
    throw e;
  }
}
function copier(brut: unknown, nom: string, { position = false, ombres = false, texturesServies = false, connus = [] }: ReglesCopie): CopieSansPosition {
  const source = lireModelePlanche(brut);
  if (!source) return { ok: false, motif: "illisible" };
  const a = source.annotations;
  const balisesRetirees = balisesOmbres(source), { ombre } = tracesSolairesDe(source), sansOmbres = !position || !ombres;
  const situes: Situes = position ? { objet: (o) => sansOmbres && ombre(o), libre: () => false } : situesDe(source);
  const racine = copierContexte(source.racine, situes, situes.libre(null));
  const definitions = definitionsPosees(racine, source.definitions, situes);
  // Étude d'ombres incluse : le texte que Fadi écrit sur chaque ombre capturée, jamais un texte de l'auteur.
  if (!sansOmbres) for (const o of Object.values(racine.occurrences)) {
    const d = definitions[o.definition], texte = source.definitions[o.definition]?.description;
    if (d && ombre(o) && texte && OMBRE_ECRITE.test(texte)) definitions[d.id] = { ...d, description: texte };
  }
  const matieres = matieresPosees([racine, ...Object.values(definitions).map((d) => d.contenu)]);
  const materiauxSource = Object.values(a?.materiaux ?? {}).filter((m) => matieres.has(m.id));
  const images: Record<Id, ImageTexture> = {};
  for (const m of materiauxSource) {
    const t = m.texture && a?.textures?.[`tx-${m.texture.empreinte}`];
    if (!t || images[t.id]) continue;
    const image = imageSansMetadonnees(t.image);
    if (!image) return { ok: false, motif: "image-illisible" };
    images[t.id] = { ...garder(t, ["id", "empreinte", "reduction"]), image };
  }
  // Les cotes lues sur le terrain partent avec lui, même quand il a été éclaté, rangé ailleurs ou effacé.
  const contextes = [source.racine, ...Object.values(source.definitions).map((d) => d.contenu)];
  const cotesDuTerrain = new Set<Id>(contextes.flatMap((c) => Object.values(c.occurrences).flatMap((o) => cotesDuGroupe(o).ids)));
  const annotations: Partial<AnnotationsMutables> = {
    guides: {},
    cotes: parId(a?.cotes, (c) => (position ? { ...copierCote(c), ...garder(c, ["reference"] as unknown as Champs<Cote>) } : estCoteDuTerrain(c) || cotesDuTerrain.has(c.id) ? null : copierCote(c))),
    textes: parId(a?.textes, copierTexte),
    plansDeCoupe: parId(a?.plansDeCoupe, (p) => garder(p, ["id", "origine", "normale", "u", "w", "demiU", "demiW", "actif", "inverse", "nom", "profondeur", "balise"])),
    materiaux: parId(a?.materiaux, (m) => (matieres.has(m.id) ? copierMatiere(m, images, texturesServies) : null)),
    balises: parId(a?.balises, (b) => (sansOmbres && balisesRetirees.has(b.id) ? null : garder(b, ["id", "nom", "couleur", "visible", "epaisseur", "trait"]))),
    // Date et heure choisies par l'auteur : elles suivent l'étude d'ombres, et n'ajoutent rien au lieu déjà montré.
    scenes: parId(a?.scenes, (s) => (sansOmbres || !s.soleil ? copierScene(s) : { ...copierScene(s), soleil: garder(s.soleil, ["jour", "heure", "annee"]) })),
    textures: images,
    ...(a?.reglages
      ? { reglages: garder(a.reglages, ["accrochageLongueur", "accrochageAngle", "extremitesTexte", "alignerTexte", "extremitesCote", "alignerCote", "formatCote", "styleCote", "stylesCote", "uniteSaisie", ...(position ? (["emplacement", "pointDeBase"] as const) : [])]) }
      : {}),
  };
  const boite = position ? null : boiteDe(racine, definitions);
  if (boite && enDegres(boite.min.slice(0, 2), boite.max.slice(0, 2))) return { ok: false, motif: "geometrie-projetee" };
  if (!position && (contexteLoin(racine) || Object.values(definitions).some((d) => contexteLoin(d.contenu)) || pointsLoin(annotations))) return { ok: false, motif: "geometrie-projetee" };
  const objets = position ? [] : objetsSitues(nom, racine, definitions, annotations, texteDuSite(source, connus));
  if (objets.length) return { ok: false, motif: "texte-coordonnees", objets };
  const facesRetirees = [null, ...Object.values(source.definitions).filter((d) => definitions[d.id])]
    .reduce((n, d) => n + (situes.libre(d) ? Object.keys((d?.contenu ?? source.racine).faces).length : 0), 0);
  const modele = lireModelePlanche({ racine, definitions, prochainId: source.prochainId, annotations });
  return modele && !tropImbrique(modele) ? { ok: true, modele, facesRetirees } : { ok: false, motif: "illisible" };
}
