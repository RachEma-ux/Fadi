/**
 * Bibliothèque de matières et palettes (famille F12 « Matières, textures », lot 2 ; maquettes
 * `analyses/familles/F12-Matieres/maquettes/f12-lot2*.png`). Pur : ni React, ni DOM, ni base.
 *
 * Interface ≠ base de données (D-GD-29) : aucune matière n'est écrite ici. L'administrateur charge un fichier sourcé
 * (CSV) ; le serveur le lit avec les règles de ce module, range chaque matière en base (`sandbox_bibliotheque_matieres`)
 * et archive le fichier tel quel (`sandbox_bibliotheque_fichiers`). La Planche relit les matières par l'API avec ces mêmes
 * règles. Les catégories viennent du fichier : Fadi n'en impose aucune.
 *
 * Fichier attendu : une ligne d'en-tête, puis une ligne par matière ; séparateur « ; » (virgule décimale admise) ou « , » ;
 * colonnes (ordre libre, accents et casse indifférents) : identifiant, nom, categorie, couleur (#rrggbb), version, source,
 * puis, facultatives, opacite (de 0,05 à 1, ou en %) et epaisseur (m) ; (F12, lot 5a) image, largeur_m, hauteur_m, licence,
 * auteur : texture de la matière, l'image choisie avec le fichier. Une image exige sa taille réelle et sa licence ;
 * (FAB-176) rugosite (de 0 à 1), image_rugosite, image_relief, sens_relief (opengl ou directx, exigé avec un relief) et
 * image_creux : employées par la présentation ; ces images couvrent le même motif que la colonne image, exigée avec elles.
 * lue_le (AAAA-MM-JJ) : jour de lecture à la source, exigé pour une rugosité ou un relief dont la source est un site.
 *
 * Ajouter une matière au modèle la COPIE avec sa provenance (identifiant, version, source) : une version plus récente
 * dans la bibliothèque ne change jamais une Planche toute seule.
 *
 * Palette (`.palette.json`) : exporte les matières d'une Planche pour les réimporter dans une autre.
 * - Elle transporte : nom, couleur, opacité, épaisseur, source, provenance de bibliothèque (identifiant, version) et
 *   référence de nuancier (nuancier, code, nom, source ; F12, lot 3), paramètres d'une matière paramétrique (F12, lot 7a :
 *   l'interface refait sa texture et sa hachure à l'import).
 * - Elle omet : la hachure de coupe (motif propre à chaque Planche) et l'emploi sur les faces et les objets.
 * À l'import : même nom (ou « Nom (k) » d'un import précédent) et même couleur = déjà présente (rien n'est ajouté) ; même nom et autre couleur = ajoutée sous
 * « Nom (2) » ; aucune matière existante n'est modifiée ; tout se fait en un pas.
 */
import type { Materiau, ReferenceNuancier } from "./annotations.js";
import { decouperLigneCsv, nombreCsv, normaliserEnteteCsv } from "./bibliotheque-elements.js";
import { modifierAnnotations, type Modele } from "./geometrie-libre.js";
import { NOM_MATIERE_MAX, OPACITE_MATIERE_MIN } from "./matieres.js";
import { lireReferenceNuancier } from "./nuanciers.js";
import { cleImageTexture, COTE_ORIGINAL_MAX_PX, dimensionsImage, estImageTexture, estTextureMatiere, imageTextureTient, OCTETS_ORIGINAL_MAX, TEXTE_TEXTURE_MAX, textureEmbarquable, type TextureMatiere } from "./textures.js";
import { estJour, estRugosite, estSensRelief, estSurfaceMatiere, nombreImagesSurface, type CleImageBibliotheque, type ImageSurface, type SensRelief, type SurfaceMatiere } from "./surface-matiere.js";
import { lireParametres, type ParametresMatiere } from "./matieres-parametriques.js";

/** Bornes de forme (choix Fadi, pas des valeurs de matière) : taille du fichier et des textes. */
export const BORNES_MATIERES = { lignes: 2000, identifiant: 64, nom: NOM_MATIERE_MAX, categorie: 40, source: 500, version: 1_000_000, palette: 2000 } as const;

export interface MatiereBibliotheque {
  readonly id: string;
  readonly version: number;
  readonly nom: string;
  readonly categorie: string;
  /** Couleur écran `#rrggbb`, en minuscules. */
  readonly couleur: string;
  readonly opacite?: number;
  /** Épaisseur (m), pour les matières-panneaux (F08) ; absente = non déclarée. */
  readonly epaisseur?: number;
  readonly source: string;
  /** (F12, lot 5a) Texture : image archivée (empreinte), taille réelle, licence ; absente = matière unie. */
  readonly texture?: TextureMatiere;
  /** (FAB-176) Rugosité et relief ; absents = non évalués. */
  readonly surface?: SurfaceMatiere;
  /** (FAB-176) Jour de lecture à la source, AAAA-MM-JJ. */
  readonly lueLe?: string;
}

export type MotifRefusMatiere = "identifiant" | "nom" | "categorie" | "couleur" | "version" | "source" | "opacite" | "epaisseur" | "colonnes" | "doublon" | "taille" | "licence" | "auteur" | "image" | "image-format" | "image-bornes" | "rugosite" | "sens-relief" | "surface-sans-image" | "lue-le";
export interface RefusLigneMatiere {
  /** Numéro de la ligne dans le fichier (1 = en-tête). */
  readonly ligne: number;
  readonly motif: MotifRefusMatiere;
}
export type LectureFichierMatieres =
  | { readonly ok: true; readonly matieres: readonly MatiereBibliotheque[]; readonly refus: readonly RefusLigneMatiere[]; readonly textures: readonly DemandeTexture[] }
  | { readonly ok: false; readonly erreur: "vide" | "en-tete" | "trop-de-lignes"; readonly detail: string };

/** (F12, lot 5a) Texture demandée par une ligne : l'image se nomme ; elle est jugée avec les images reçues (`associerImages`). */
export interface DemandeTexture {
  readonly ligne: number;
  /** Matière (identifiant@version). */
  readonly cle: string;
  readonly image: string;
  readonly largeur: number;
  readonly hauteur: number;
  readonly licence: string;
  readonly auteur?: string;
  /** (FAB-176) Images de surface nommées par la ligne. */
  readonly surface: Readonly<Partial<Record<CleImageBibliotheque, string>>>;
}

const COLONNES = ["identifiant", "nom", "categorie", "couleur", "version", "source", "opacite", "epaisseur", "image", "largeur_m", "hauteur_m", "licence", "auteur", "rugosite", "image_rugosite", "image_relief", "sens_relief", "image_creux", "lue_le"] as const;
type Colonne = (typeof COLONNES)[number];
const OBLIGATOIRES: readonly Colonne[] = ["identifiant", "nom", "categorie", "couleur", "version", "source"];
const COLONNES_IMAGES: Readonly<Record<CleImageBibliotheque, Colonne>> = { imageRugosite: "image_rugosite", imageRelief: "image_relief", imageCreux: "image_creux" };
/** La source est-elle un site (adresse web) ? */
const estSite = (source: string): boolean => /https?:\/\/|\bwww\./i.test(source);
const RE_ID = /^[a-z0-9][a-z0-9._-]*$/;
const RE_COULEUR = /^#[0-9a-fA-F]{6}$/;
const CHAMPS = ["id", "version", "nom", "categorie", "couleur", "opacite", "epaisseur", "source", "texture", "surface", "lueLe"];

const estTexte = (v: unknown, max: number): v is string => typeof v === "string" && v.trim().length >= 1 && v.length <= max && !/[\u0000-\u0008\u000b-\u001f]/.test(v);
const estIdentifiant = (v: unknown): v is string => typeof v === "string" && v.length >= 1 && v.length <= BORNES_MATIERES.identifiant && RE_ID.test(v);
const estVersion = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= BORNES_MATIERES.version;
const estOpacite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= OPACITE_MATIERE_MIN && v <= 1;
const estEpaisseur = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

/**
 * Relit une matière (objet rendu par l'API ou rangé en base) avec les règles du fichier ; `null` si elle est mal formée.
 * Une opacité de 1 est rendue absente (opaque), comme dans la Planche.
 */
export function lireMatiereBibliotheque(v: unknown): MatiereBibliotheque | null {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (Object.keys(o).some((k) => !CHAMPS.includes(k))) return null;
  const { id, version, nom, categorie, couleur, opacite, epaisseur, source, texture, surface, lueLe } = o;
  if (texture !== undefined && texture !== null && !estTextureMatiere(texture)) return null;
  if (surface !== undefined && (!estSurfaceMatiere(surface) || (!texture && nombreImagesSurface(surface) > 0))) return null;
  if (lueLe !== undefined && !estJour(lueLe)) return null;
  if (!estIdentifiant(id) || !estVersion(version) || !estTexte(nom, BORNES_MATIERES.nom) || !estTexte(categorie, BORNES_MATIERES.categorie) || !estTexte(source, BORNES_MATIERES.source)) return null;
  if (typeof couleur !== "string" || !RE_COULEUR.test(couleur)) return null;
  if (opacite !== undefined && opacite !== null && !estOpacite(opacite)) return null;
  if (epaisseur !== undefined && epaisseur !== null && !estEpaisseur(epaisseur)) return null;
  return {
    id,
    version,
    nom: nom.trim(),
    categorie: categorie.trim(),
    couleur: couleur.toLowerCase(),
    ...(typeof opacite === "number" && opacite < 1 ? { opacite } : {}),
    ...(typeof epaisseur === "number" ? { epaisseur } : {}),
    source: source.trim(),
    ...(texture ? { texture: texture as TextureMatiere } : {}),
    ...(surface ? { surface: surface as SurfaceMatiere } : {}),
    ...(lueLe ? { lueLe: lueLe as string } : {}),
  };
}

/** Lit une ligne de données déjà découpée selon l'en-tête ; rend la matière ou le motif du refus. */
function lireLigne(valeurs: Readonly<Partial<Record<Colonne, string>>>): { readonly x: MatiereBibliotheque; readonly t?: Omit<DemandeTexture, "ligne" | "cle"> } | MotifRefusMatiere {
  const v = (c: Colonne): string => (valeurs[c] ?? "").trim();
  const id = normaliserEnteteCsv(v("identifiant"));
  if (!estIdentifiant(id)) return "identifiant";
  if (!estTexte(v("nom"), BORNES_MATIERES.nom)) return "nom";
  if (!estTexte(v("categorie"), BORNES_MATIERES.categorie)) return "categorie";
  if (!RE_COULEUR.test(v("couleur"))) return "couleur";
  const version = nombreCsv(v("version"));
  if (version === null || !estVersion(version)) return "version";
  if (!estTexte(v("source"), BORNES_MATIERES.source)) return "source";
  let opacite: number | undefined;
  if (v("opacite") !== "") {
    const brut = v("opacite");
    const n = nombreCsv(brut.replace(/%$/, ""));
    const o = n === null ? null : brut.endsWith("%") || n > 1 ? n / 100 : n;
    if (o === null || !estOpacite(o)) return "opacite";
    opacite = o;
  }
  let epaisseur: number | undefined;
  if (v("epaisseur") !== "") {
    const n = nombreCsv(v("epaisseur"));
    if (n === null || !estEpaisseur(n)) return "epaisseur";
    epaisseur = n;
  }
  // (FAB-176) Le sens du relief n'est pas deviné : un mauvais sens inverse creux et bosses.
  const surface = Object.fromEntries(Object.entries(COLONNES_IMAGES).flatMap(([k, c]) => (v(c) !== "" ? [[k, v(c)]] : []))) as DemandeTexture["surface"];
  const rugosite = v("rugosite") === "" ? undefined : nombreCsv(v("rugosite"));
  if (rugosite !== undefined && !estRugosite(rugosite)) return "rugosite";
  const sens = v("sens_relief").toLowerCase();
  if (surface.imageRelief ? !estSensRelief(sens) : sens !== "") return "sens-relief";
  if (Object.keys(surface).length && v("image") === "") return "surface-sans-image";
  const lueLe = v("lue_le");
  if (lueLe !== "" ? !estJour(lueLe) : estSite(v("source")) && (rugosite !== undefined || Object.keys(surface).length > 0)) return "lue-le";
  let t: Omit<DemandeTexture, "ligne" | "cle"> | undefined;
  if (v("image") !== "") {
    const l = nombreCsv(v("largeur_m")), h = nombreCsv(v("hauteur_m"));
    if (l === null || h === null || !(l > 0) || !(h > 0)) return "taille";
    if (!estTexte(v("licence"), TEXTE_TEXTURE_MAX)) return "licence";
    if (v("auteur") !== "" && !estTexte(v("auteur"), TEXTE_TEXTURE_MAX)) return "auteur";
    t = { image: v("image"), largeur: l, hauteur: h, licence: v("licence"), ...(v("auteur") !== "" ? { auteur: v("auteur") } : {}), surface };
  }
  return {
    x: {
      id,
      version,
      nom: v("nom"),
      categorie: v("categorie"),
      couleur: v("couleur").toLowerCase(),
      ...(opacite !== undefined && opacite < 1 ? { opacite } : {}),
      ...(epaisseur !== undefined ? { epaisseur } : {}),
      source: v("source"),
      // Les images de surface rejoignent la matière avec celle de sa couleur (`associerImages`).
      ...(rugosite !== undefined || surface.imageRelief ? { surface: { ...(rugosite !== undefined ? { rugosite } : {}), ...(surface.imageRelief ? { sensRelief: sens as SensRelief } : {}) } } : {}),
      ...(lueLe !== "" ? { lueLe } : {}),
    },
    ...(t ? { t } : {}),
  };
}

/**
 * Lit un fichier de matières. Les lignes refusées sont rendues avec leur numéro et leur motif ; les autres sont gardées.
 * Un même identifiant à la même version, deux fois dans le fichier, est refusé à sa seconde occurrence.
 */
export function lireFichierMatieres(texte: string): LectureFichierMatieres {
  const lignes = texte.replace(/^﻿/, "").split(/\r\n|\n|\r/);
  while (lignes.length && lignes[lignes.length - 1]!.trim() === "") lignes.pop();
  if (!lignes.length || lignes[0]!.trim() === "") return { ok: false, erreur: "vide", detail: "aucune ligne d'en-tête" };
  if (lignes.length - 1 > BORNES_MATIERES.lignes) return { ok: false, erreur: "trop-de-lignes", detail: `${BORNES_MATIERES.lignes} matières au plus` };
  const entete = lignes[0]!;
  const sep = entete.includes(";") ? ";" : ",";
  const noms = decouperLigneCsv(entete, sep).map((n) => normaliserEnteteCsv(n));
  const index = new Map<Colonne, number>();
  for (const [i, n] of noms.entries()) {
    if (!(COLONNES as readonly string[]).includes(n) || index.has(n as Colonne)) return { ok: false, erreur: "en-tete", detail: `colonne inconnue ou répétée : « ${n} » (attendues : ${COLONNES.join(", ")})` };
    index.set(n as Colonne, i);
  }
  const manquantes = OBLIGATOIRES.filter((c) => !index.has(c));
  if (manquantes.length) return { ok: false, erreur: "en-tete", detail: `colonnes manquantes : ${manquantes.join(", ")}` };
  const matieres: MatiereBibliotheque[] = [];
  const refus: RefusLigneMatiere[] = [];
  const textures: DemandeTexture[] = [];
  const vus = new Set<string>();
  for (let i = 1; i < lignes.length; i++) {
    const brute = lignes[i]!;
    if (brute.trim() === "") continue;
    const champs = decouperLigneCsv(brute, sep);
    if (champs.length > noms.length) {
      refus.push({ ligne: i + 1, motif: "colonnes" });
      continue;
    }
    const valeurs: Partial<Record<Colonne, string>> = {};
    for (const [c, j] of index) valeurs[c] = champs[j] ?? "";
    const lu = lireLigne(valeurs);
    if (typeof lu === "string") {
      refus.push({ ligne: i + 1, motif: lu });
      continue;
    }
    const cle = `${lu.x.id}@${lu.x.version}`;
    if (vus.has(cle)) {
      refus.push({ ligne: i + 1, motif: "doublon" });
      continue;
    }
    vus.add(cle);
    matieres.push(lu.x);
    if (lu.t) textures.push({ ligne: i + 1, cle, ...lu.t });
  }
  return { ok: true, matieres, refus, textures };
}

/** Image reçue avec le fichier : nom, octets et empreinte SHA-256 (calculée par le serveur). */
export interface ImageRecue {
  readonly nom: string;
  readonly octets: Uint8Array;
  readonly empreinte: string;
}

/**
 * (F12, lot 5a) Joint les images reçues aux textures demandées : une ligne dont l'image manque, n'est ni PNG ni JPEG, ou
 * dépasse les bornes d'un original (8 192 px de côté, 32 Mo ; lot 5c) est refusée avec son motif (la matière n'est pas rangée). Les autres
 * matières reçoivent leur texture. Les noms d'image se comparent sans casse.
 */
export function associerImages(lu: Extract<LectureFichierMatieres, { ok: true }>, images: readonly ImageRecue[]): { readonly matieres: readonly MatiereBibliotheque[]; readonly refus: readonly RefusLigneMatiere[]; readonly images: readonly ImageRecue[] } {
  const parNom = new Map(images.map((x) => [x.nom.trim().toLowerCase(), x] as const));
  const refus: RefusLigneMatiere[] = [...lu.refus];
  const ecartees = new Set<string>();
  const textures = new Map<string, TextureMatiere>();
  const surfaces = new Map<string, Partial<Record<CleImageBibliotheque, ImageSurface>>>();
  const employees = new Map<string, ImageRecue>();
  for (const d of lu.textures) {
    const lues: ImageRecue[] = [];
    const lire = (nom: string): ImageSurface | MotifRefusMatiere => {
      const img = parNom.get(nom.trim().toLowerCase());
      if (!img) return "image";
      if (img.octets.length > OCTETS_ORIGINAL_MAX) return "image-bornes";
      const dim = dimensionsImage(img.octets);
      if (!dim) return "image-format";
      if (dim.largeurPx > COTE_ORIGINAL_MAX_PX || dim.hauteurPx > COTE_ORIGINAL_MAX_PX) return "image-bornes";
      lues.push(img);
      return { empreinte: img.empreinte, ...dim };
    };
    const couleur = lire(d.image);
    const surface = Object.entries(d.surface).map(([k, nom]) => [k, lire(nom)] as const);
    const motif = [couleur, ...surface.map((x) => x[1])].find((x) => typeof x === "string");
    if (typeof motif === "string") {
      refus.push({ ligne: d.ligne, motif });
      ecartees.add(d.cle);
      continue;
    }
    textures.set(d.cle, { ...(couleur as ImageSurface), largeur: d.largeur, hauteur: d.hauteur, licence: d.licence, ...(d.auteur ? { auteur: d.auteur } : {}) });
    if (surface.length) surfaces.set(d.cle, Object.fromEntries(surface) as Partial<Record<CleImageBibliotheque, ImageSurface>>);
    for (const img of lues) employees.set(img.empreinte, img);
  }
  const matieres = lu.matieres.flatMap((x) => {
    const cle = `${x.id}@${x.version}`;
    if (ecartees.has(cle)) return [];
    const t = textures.get(cle);
    const s = surfaces.get(cle);
    return [{ ...x, ...(t ? { texture: t } : {}), ...(s ? { surface: { ...x.surface, ...s } } : {}) }];
  });
  return { matieres, refus: refus.sort((a, b) => a.ligne - b.ligne), images: [...employees.values()] };
}

/** Matières à jour : la version la plus haute de chaque identifiant, rangées par catégorie puis par nom. */
export function matieresAJour(matieres: readonly MatiereBibliotheque[]): readonly MatiereBibliotheque[] {
  const derniers = new Map<string, MatiereBibliotheque>();
  for (const x of matieres) {
    const d = derniers.get(x.id);
    if (!d || x.version > d.version) derniers.set(x.id, x);
  }
  return [...derniers.values()].sort((a, b) => a.categorie.localeCompare(b.categorie, "fr") || a.nom.localeCompare(b.nom, "fr") || a.id.localeCompare(b.id));
}

/** Catégories présentes (telles que le fichier les écrit), avec leur nombre de matières, rangées par nom. */
export function categoriesMatieres(matieres: readonly MatiereBibliotheque[]): readonly { readonly nom: string; readonly n: number }[] {
  const n = new Map<string, number>();
  for (const x of matieres) n.set(x.categorie, (n.get(x.categorie) ?? 0) + 1);
  return [...n.entries()].map(([nom, k]) => ({ nom, n: k })).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

/** Matière du modèle copiée depuis cette entrée de bibliothèque (même identifiant), s'il y en a une. */
export function matiereIssueDe(m: Modele, id: string): Materiau | undefined {
  return Object.values(m.annotations?.materiaux ?? {}).find((x) => x.bibliotheque?.id === id);
}

const memeNom = (a: string, b: string) => a.trim().toLocaleLowerCase("fr") === b.trim().toLocaleLowerCase("fr");

/** « Nom (k) », tronqué pour rester dans la longueur d'un nom de matière. */
const nomNumerote = (nom: string, k: number) => nom.slice(0, NOM_MATIERE_MAX - ` (${k})`.length) + ` (${k})`;

/** Premier nom libre : « Nom », sinon « Nom (2) », « Nom (3) »… (borné à la longueur d'un nom de matière). */
export function nomLibre(pris: readonly string[], nom: string): string {
  if (!pris.some((p) => memeNom(p, nom))) return nom;
  for (let k = 2; ; k++) {
    const essai = nomNumerote(nom, k);
    if (!pris.some((p) => memeNom(p, essai))) return essai;
  }
}

/** `existant` est `nom` ou l'un de ses renommages « Nom (k) » produits par `nomLibre`, troncature comprise. */
function memeNomOuRenomme(existant: string, nom: string): boolean {
  if (memeNom(existant, nom)) return true;
  const k = /\((\d+)\)\s*$/.exec(existant)?.[1];
  return k !== undefined && Number(k) >= 2 && memeNom(existant, nomNumerote(nom.trim(), Number(k)));
}

/** Ce que la Planche garde d'une matière de bibliothèque (la catégorie reste dans la bibliothèque). */
function versMateriau(id: string, x: MatiereBibliotheque, nom: string): Materiau {
  return {
    id,
    nom,
    couleur: x.couleur,
    ...(x.opacite !== undefined ? { opacite: x.opacite } : {}),
    ...(x.epaisseur !== undefined ? { epaisseur: x.epaisseur } : {}),
    source: x.source,
    bibliotheque: { id: x.id, version: x.version },
    ...(x.texture ? { texture: x.texture } : {}),
    ...(x.surface ? { surface: x.surface } : {}),
    ...(x.lueLe ? { lueLe: x.lueLe } : {}),
  };
}

export type AjoutBibliotheque = { readonly deja: true; readonly id: string } | { readonly deja: false; readonly id: string; readonly modele: Modele };

/**
 * Ajoute une matière de bibliothèque au modèle, en un pas. Si une matière du modèle en vient déjà (même identifiant de
 * bibliothèque), rien n'est ajouté et son identifiant est rendu. Un nom déjà pris reçoit « (2) ».
 */
export function ajouterDepuisBibliotheque(m: Modele, x: MatiereBibliotheque, image?: string): AjoutBibliotheque {
  const existante = matiereIssueDe(m, x.id);
  if (existante) return { deja: true, id: existante.id };
  const pris = Object.values(m.annotations?.materiaux ?? {}).map((y) => y.nom);
  // (F12, lot 5c) La matière entre toujours avec sa texture : l'image est servie par le serveur (dérivés choisis par le
  // moteur 3D). Une copie (data URI, gardée une fois par empreinte) voyage en plus dans la Planche quand elle tient dans
  // ses bornes : elle sert hors ligne et dans le fichier natif.
  const cleImage = x.texture ? cleImageTexture(x.texture.empreinte) : null;
  const embarquee = !!x.texture && !m.annotations?.textures?.[cleImage!] && image !== undefined && textureEmbarquable(x.texture) && estImageTexture(cleImage!, { id: cleImage, empreinte: x.texture.empreinte, image }) && imageTextureTient(m, x.texture.empreinte, image);
  const r = modifierAnnotations(m, (a, id) => {
    const k = id("m");
    const { texture: _, ...sans } = versMateriau(k, x, nomLibre(pris, x.nom));
    a.materiaux[k] = x.texture ? { ...sans, texture: x.texture } : sans;
    if (embarquee) a.textures[cleImage!] = { id: cleImage!, empreinte: x.texture!.empreinte, image: image! };
    return k;
  });
  return { deja: false, id: r.extra, modele: r.modele };
}

// --- Palettes ---------------------------------------------------------------------------------------------------------

export const FORMAT_PALETTE = "fadi-palette" as const;
export const VERSION_PALETTE = 1 as const;

/** Une matière de palette : ce que le fichier transporte (voir l'en-tête du module pour ce qu'il omet). */
export interface MatierePalette {
  readonly nom: string;
  readonly couleur: string;
  readonly opacite?: number;
  readonly epaisseur?: number;
  readonly source?: string;
  readonly bibliotheque?: { readonly id: string; readonly version: number };
  /** (F12, lot 3) Référence de nuancier de la matière. */
  readonly nuancier?: ReferenceNuancier;
  /** (F12, lot 7a) Paramètres d'une matière paramétrique : sa texture et sa hachure sont refaites à l'import. */
  readonly parametrique?: ParametresMatiere;
}
export interface Palette {
  readonly format: typeof FORMAT_PALETTE;
  readonly version: typeof VERSION_PALETTE;
  readonly matieres: readonly MatierePalette[];
}

/** Palette d'une Planche : toutes ses matières, rangées par nom. La hachure et l'emploi ne sont pas transportés. */
export function exporterPalette(m: Modele): Palette {
  const matieres = Object.values(m.annotations?.materiaux ?? {})
    .slice()
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr") || a.id.localeCompare(b.id))
    .map(
      (x): MatierePalette => ({
        nom: x.nom,
        couleur: x.couleur.toLowerCase(),
        ...(x.opacite !== undefined ? { opacite: x.opacite } : {}),
        ...(x.epaisseur !== undefined ? { epaisseur: x.epaisseur } : {}),
        ...(x.source !== undefined ? { source: x.source } : {}),
        ...(x.bibliotheque ? { bibliotheque: { id: x.bibliotheque.id, version: x.bibliotheque.version } } : {}),
        ...(x.nuancier ? { nuancier: { ...x.nuancier } } : {}),
        ...(x.parametrique ? { parametrique: x.parametrique } : {}),
      }),
    );
  return { format: FORMAT_PALETTE, version: VERSION_PALETTE, matieres };
}

/** Texte du fichier `.palette.json` (indenté, lisible). */
export const textePalette = (p: Palette): string => `${JSON.stringify(p, null, 2)}\n`;

export type MotifRefusPalette = "json" | "format" | "version" | "trop" | "matiere";
export type LecturePalette = { readonly ok: true; readonly palette: Palette } | { readonly ok: false; readonly erreur: MotifRefusPalette; readonly detail?: string };

/** Lit un fichier de palette. Tout ou rien : une matière mal formée refuse le fichier entier, avec son rang. */
export function lirePalette(texte: string): LecturePalette {
  let brut: unknown;
  try {
    brut = JSON.parse(texte.replace(/^﻿/, ""));
  } catch {
    return { ok: false, erreur: "json" };
  }
  if (typeof brut !== "object" || brut === null || Array.isArray(brut)) return { ok: false, erreur: "format" };
  const o = brut as Record<string, unknown>;
  if (o["format"] !== FORMAT_PALETTE || !Array.isArray(o["matieres"])) return { ok: false, erreur: "format" };
  if (o["version"] !== VERSION_PALETTE) return { ok: false, erreur: "version", detail: String(o["version"]) };
  const liste = o["matieres"] as unknown[];
  if (liste.length > BORNES_MATIERES.palette) return { ok: false, erreur: "trop", detail: `${BORNES_MATIERES.palette} matières au plus` };
  const matieres: MatierePalette[] = [];
  for (const [i, x] of liste.entries()) {
    const lu = lireMatierePalette(x);
    if (!lu) return { ok: false, erreur: "matiere", detail: String(i + 1) };
    matieres.push(lu);
  }
  return { ok: true, palette: { format: FORMAT_PALETTE, version: VERSION_PALETTE, matieres } };
}

function lireMatierePalette(v: unknown): MatierePalette | null {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (Object.keys(o).some((k) => !["nom", "couleur", "opacite", "epaisseur", "source", "bibliotheque", "nuancier", "parametrique"].includes(k))) return null;
  const { nom, couleur, opacite, epaisseur, source, bibliotheque, nuancier, parametrique } = o;
  const param = parametrique === undefined ? undefined : lireParametres(parametrique);
  if (param === null) return null;
  if (!estTexte(nom, BORNES_MATIERES.nom) || typeof couleur !== "string" || !RE_COULEUR.test(couleur)) return null;
  if (opacite !== undefined && !(estOpacite(opacite) && opacite < 1)) return null;
  if (epaisseur !== undefined && !estEpaisseur(epaisseur)) return null;
  if (source !== undefined && !estTexte(source, BORNES_MATIERES.source)) return null;
  let b: { id: string; version: number } | undefined;
  if (bibliotheque !== undefined) {
    if (typeof bibliotheque !== "object" || bibliotheque === null) return null;
    const { id, version, ...reste } = bibliotheque as Record<string, unknown>;
    if (!estIdentifiant(id) || !estVersion(version) || Object.keys(reste).length) return null;
    b = { id, version };
  }
  let ref: ReferenceNuancier | undefined;
  if (nuancier !== undefined) {
    const r = lireReferenceNuancier(nuancier);
    if (!r) return null;
    ref = r;
  }
  return {
    nom: nom.trim(),
    couleur: couleur.toLowerCase(),
    ...(opacite !== undefined ? { opacite } : {}),
    ...(epaisseur !== undefined ? { epaisseur } : {}),
    ...(source !== undefined ? { source: source.trim() } : {}),
    ...(b ? { bibliotheque: b } : {}),
    ...(ref ? { nuancier: ref } : {}),
    ...(param ? { parametrique: param } : {}),
  };
}

export type ResultatImportLigne = "deja" | "ajoutee" | "renommee";
export interface LigneImportPalette {
  readonly nom: string;
  readonly couleur: string;
  readonly resultat: ResultatImportLigne;
  /** Nom sous lequel la matière entre dans le modèle (« Enduit blanc (2) ») ; égal à `nom` sauf si renommée. */
  readonly nomFinal: string;
}

/**
 * Bilan d'import, ligne par ligne, sans rien changer : même nom et même couleur (déjà là) ; nom libre (ajoutée) ; nom
 * pris avec une autre couleur (ajoutée sous « Nom (2) »). Deux matières identiques dans la palette ne comptent qu'une fois.
 */
export function bilanImportPalette(m: Modele, p: Palette): readonly LigneImportPalette[] {
  const existantes = Object.values(m.annotations?.materiaux ?? {});
  const pris = existantes.map((x) => x.nom);
  const ajoutees: { nom: string; couleur: string }[] = [];
  const lignes: LigneImportPalette[] = [];
  for (const x of p.matieres) {
    // Même couleur et même nom, ou le nom renommé d'un import précédent (« Nom (2) ») : réimporter ne duplique rien.
    const identique = (y: { nom: string; couleur: string }) => y.couleur.toLowerCase() === x.couleur && memeNomOuRenomme(y.nom, x.nom);
    if (existantes.some(identique) || ajoutees.some(identique)) {
      lignes.push({ nom: x.nom, couleur: x.couleur, resultat: "deja", nomFinal: x.nom });
      continue;
    }
    const nomFinal = nomLibre(pris, x.nom);
    pris.push(nomFinal);
    ajoutees.push({ nom: x.nom, couleur: x.couleur });
    lignes.push({ nom: x.nom, couleur: x.couleur, resultat: nomFinal === x.nom ? "ajoutee" : "renommee", nomFinal });
  }
  return lignes;
}

/** Importe une palette en un pas selon son bilan ; aucune matière existante n'est modifiée. `null` = rien à ajouter. */
export function importerPalette(m: Modele, p: Palette): { readonly modele: Modele; readonly ajoutees: number } | null {
  const bilan = bilanImportPalette(m, p);
  const a = bilan.flatMap((l, i) => (l.resultat === "deja" ? [] : [{ l, x: p.matieres[i]! }]));
  if (!a.length) return null;
  const r = modifierAnnotations(m, (ann, id) => {
    for (const { l, x } of a) {
      const k = id("m");
      ann.materiaux[k] = {
        id: k,
        nom: l.nomFinal,
        couleur: x.couleur,
        ...(x.opacite !== undefined ? { opacite: x.opacite } : {}),
        ...(x.epaisseur !== undefined ? { epaisseur: x.epaisseur } : {}),
        ...(x.source !== undefined ? { source: x.source } : {}),
        ...(x.bibliotheque ? { bibliotheque: x.bibliotheque } : {}),
        ...(x.nuancier ? { nuancier: x.nuancier } : {}),
        ...(x.parametrique ? { parametrique: x.parametrique } : {}),
      };
    }
  });
  return { modele: r.modele, ajoutees: a.length };
}
