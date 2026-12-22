/**
 * Bibliothèque d'éléments de la Planche (écart 8 de l'audit de conformité des extensions, décision de Roch du 28.11.2026 à
 * 21 h 48) : murs, portes, fenêtres, portes-fenêtres et ouvertures prêts à poser, chacun avec sa version et sa source.
 * Pur : ni React, ni DOM, ni base.
 *
 * Interface ≠ base de données (D-GD-29) : aucun élément n'est écrit ici. L'administrateur charge un fichier sourcé
 * (CSV) ; le serveur le lit avec les règles de ce module, range chaque élément en base (`sandbox_bibliotheque_elements`)
 * et archive le fichier tel quel (`sandbox_bibliotheque_fichiers`). La Planche relit les éléments par l'API avec ces mêmes
 * règles, et un élément posé ne fait que remplir les valeurs de départ de l'outil Mur ou Baie : la géométrie reste celle
 * des outils existants (`murs.ts`, `baies.ts`), avec leurs contrôles. Aucune dimension minimale ni réglementaire : une
 * valeur absente, illisible ou nulle est refusée avec son motif, jamais remplacée.
 *
 * Fichier attendu : une ligne d'en-tête, puis une ligne par élément ; séparateur « ; » (virgule décimale admise) ou « , » ;
 * colonnes (ordre libre, accents et casse indifférents) : identifiant, genre, nom, version, source, puis épaisseur,
 * hauteur, référence (murs), largeur, hauteur, allège, vantaux (baies), ou appareil, largeur, hauteur (appareils électriques,
 * F21 lot 1). Pour un équipement, largeur, hauteur, profondeur et ports (liste JSON de {id,x,y,z} locaux
 * dans une cellule CSV entre guillemets doubles, chaque guillemet interne doublé). Longueurs en mètres.
 */
import type { GenreBaie } from "./annotations.js";
import { GENRES_BAIE, REFERENCES_MUR, type ReferenceMur } from "./murs.js";
import { GENRES_APPAREIL, type GenreAppareil } from "./reseaux-electriques.js";

/** (F21, lot 1) « appareil » : appareil électrique (prise, interrupteur…), dimensions de sa plaque seulement. */
export const GENRES_ELEMENT = ["mur", ...GENRES_BAIE, "appareil", "equipement"] as const;
export type GenreElement = (typeof GENRES_ELEMENT)[number];

/** Bornes de forme (choix Fadi, pas des seuils de construction) : taille du fichier et des textes. */
export const BORNES_BIBLIOTHEQUE = { lignes: 2000, identifiant: 64, nom: 100, source: 500, version: 1_000_000 } as const;

export interface ParametresElementMur {
  readonly epaisseur: number;
  readonly hauteur: number;
  readonly reference: ReferenceMur;
}
export interface ParametresElementBaie {
  readonly largeur: number;
  readonly hauteur: number;
  readonly allege: number;
  readonly vantaux: 1 | 2;
}

/** (F21, lot 1) Appareil électrique : son genre et les dimensions de sa plaque (m) ; aucune hauteur de pose. */
export interface ParametresElementAppareil {
  readonly appareil: GenreAppareil;
  readonly largeur: number;
  readonly hauteur: number;
}

/** Coordonnées locales des ports dans le fichier source, en mètres. */
export interface PortElementFluide {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}
export interface ParametresElementEquipement {
  readonly largeur: number;
  readonly profondeur: number;
  readonly hauteur: number;
  readonly ports: readonly PortElementFluide[];
}

function lirePorts(v: unknown): PortElementFluide[] | null {
  if (!Array.isArray(v) || !v.length) return null;
  const ids = new Set<string>();
  const ports: PortElementFluide[] = [];
  for (const p of v) {
    if (!p || typeof p !== "object" || Object.keys(p).some(k => !["id", "x", "y", "z"].includes(k))) return null;
    const { id, x, y, z } = p;
    if (typeof id !== "string" || !id.trim() || ids.has(id.trim()) || ![x, y, z].every(Number.isFinite)) return null;
    ids.add(id.trim());
    ports.push({ id: id.trim(), x, y, z });
  }
  return ports;
}

interface ElementCommun {
  readonly id: string;
  readonly version: number;
  readonly nom: string;
  readonly source: string;
}
export type ElementBibliotheque =
  | (ElementCommun & { readonly genre: "mur"; readonly parametres: ParametresElementMur })
  | (ElementCommun & { readonly genre: GenreBaie; readonly parametres: ParametresElementBaie })
  | (ElementCommun & { readonly genre: "equipement"; readonly parametres: ParametresElementEquipement })
  | (ElementCommun & { readonly genre: "appareil"; readonly parametres: ParametresElementAppareil });

export type MotifRefusElement =
  | "identifiant"
  | "genre"
  | "nom"
  | "version"
  | "source"
  | "epaisseur"
  | "hauteur"
  | "reference"
  | "largeur"
  | "allege"
  | "vantaux"
  | "appareil"
  | "profondeur"
  | "ports"
  | "champ-hors-genre"
  | "colonnes"
  | "doublon";

export interface RefusLigne {
  /** Numéro de la ligne dans le fichier (1 = en-tête). */
  readonly ligne: number;
  readonly motif: MotifRefusElement;
}

export type LectureFichierBibliotheque =
  | { readonly ok: true; readonly elements: readonly ElementBibliotheque[]; readonly refus: readonly RefusLigne[] }
  | { readonly ok: false; readonly erreur: "vide" | "en-tete" | "trop-de-lignes"; readonly detail: string };

const COLONNES = ["identifiant", "genre", "nom", "version", "source", "epaisseur", "hauteur", "reference", "largeur", "allege", "vantaux", "appareil", "profondeur", "ports"] as const;
type Colonne = (typeof COLONNES)[number];
const OBLIGATOIRES: readonly Colonne[] = ["identifiant", "genre", "nom", "version", "source"];
const CHAMPS_MUR: readonly Colonne[] = ["epaisseur", "hauteur", "reference"];
const CHAMPS_BAIE: readonly Colonne[] = ["largeur", "hauteur", "allege", "vantaux"];
const CHAMPS_EQUIPEMENT: readonly Colonne[] = ["largeur", "hauteur", "profondeur", "ports"];
const CHAMPS_APPAREIL: readonly Colonne[] = ["appareil", "largeur", "hauteur"];

/** Minuscules, sans accents ni espaces de bord : « Fenêtre » → « fenetre », « Allège » → « allege ». */
const normaliser = (s: string): string =>
  s
    .trim()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

const RE_ID = /^[a-z0-9][a-z0-9._-]*$/;
export const estIdentifiantElement = (v: unknown): v is string => typeof v === "string" && v.length >= 1 && v.length <= BORNES_BIBLIOTHEQUE.identifiant && RE_ID.test(v);
const estTexte = (v: unknown, max: number): v is string => typeof v === "string" && v.trim().length >= 1 && v.length <= max && !/[\u0000-\u0008\u000b-\u001f]/.test(v);
const estLongueur = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
const estVersion = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= BORNES_BIBLIOTHEQUE.version;
export const estGenreElement = (v: unknown): v is GenreElement => typeof v === "string" && (GENRES_ELEMENT as readonly string[]).includes(v);

/** Nombre écrit en texte (virgule ou point décimal) ; `null` = illisible. */
function nombre(texte: string): number | null {
  const t = texte.trim().replace(/\s/g, "").replace(",", ".");
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Découpe une ligne CSV (champs entre guillemets, guillemets doublés). */
function decouper(ligne: string, sep: string): string[] {
  const champs: string[] = [];
  let courant = "";
  let guillemets = false;
  for (let i = 0; i < ligne.length; i++) {
    const c = ligne[i]!;
    if (guillemets) {
      if (c === '"' && ligne[i + 1] === '"') {
        courant += '"';
        i++;
      } else if (c === '"') guillemets = false;
      else courant += c;
    } else if (c === '"' && courant.trim() === "") {
      courant = "";
      guillemets = true;
    } else if (c === sep) {
      champs.push(courant);
      courant = "";
    } else courant += c;
  }
  champs.push(courant);
  return champs;
}

/**
 * Relit un élément (objet rendu par l'API ou rangé en base) avec les règles du fichier ; `null` s'il est mal formé.
 * Le serveur et la Planche s'en servent tous deux : un élément n'existe que s'il passe ces règles.
 */
export function lireElementBibliotheque(v: unknown): ElementBibliotheque | null {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const { id, version, nom, source, genre, parametres } = o;
  if (!estIdentifiantElement(id) || !estVersion(version) || !estTexte(nom, BORNES_BIBLIOTHEQUE.nom) || !estTexte(source, BORNES_BIBLIOTHEQUE.source) || !estGenreElement(genre)) return null;
  if (typeof parametres !== "object" || parametres === null || Array.isArray(parametres)) return null;
  const p = parametres as Record<string, unknown>;
  const commun = { id, version, nom: nom.trim(), source: source.trim() };
  if (genre === "mur") {
    const { epaisseur, hauteur, reference } = p;
    if (!estLongueur(epaisseur) || !estLongueur(hauteur) || typeof reference !== "string" || !(REFERENCES_MUR as readonly string[]).includes(reference)) return null;
    if (Object.keys(p).some((k) => !["epaisseur", "hauteur", "reference"].includes(k))) return null;
    return { ...commun, genre, parametres: { epaisseur, hauteur, reference: reference as ReferenceMur } };
  }
  if (genre === "equipement") {
    const { largeur, hauteur, profondeur } = p;
    const ports = lirePorts(p.ports);
    if (!ports || !estLongueur(largeur) || !estLongueur(hauteur) || !estLongueur(profondeur)) return null;
    if (Object.keys(p).some(k => !CHAMPS_EQUIPEMENT.includes(k as Colonne))) return null;
    return { ...commun, genre, parametres: { largeur, hauteur, profondeur, ports } };
  }
  if (genre === "appareil") {
    const { appareil, largeur, hauteur } = p;
    if (typeof appareil !== "string" || !(GENRES_APPAREIL as readonly string[]).includes(appareil) || !estLongueur(largeur) || !estLongueur(hauteur)) return null;
    if (Object.keys(p).some((k) => !["appareil", "largeur", "hauteur"].includes(k))) return null;
    return { ...commun, genre, parametres: { appareil: appareil as GenreAppareil, largeur, hauteur } };
  }
  const { largeur, hauteur, allege, vantaux } = p;
  if (!estLongueur(largeur) || !estLongueur(hauteur) || typeof allege !== "number" || !Number.isFinite(allege) || allege < 0 || (vantaux !== 1 && vantaux !== 2)) return null;
  if (Object.keys(p).some((k) => !["largeur", "hauteur", "allege", "vantaux"].includes(k))) return null;
  return { ...commun, genre, parametres: { largeur, hauteur, allege, vantaux } };
}

/** Lit une ligne de données déjà découpée selon l'en-tête ; rend l'élément ou le motif du refus. */
function lireLigne(valeurs: Readonly<Partial<Record<Colonne, string>>>): ElementBibliotheque | MotifRefusElement {
  const v = (c: Colonne): string => (valeurs[c] ?? "").trim();
  const id = normaliser(v("identifiant"));
  if (!estIdentifiantElement(id)) return "identifiant";
  const genre = normaliser(v("genre")).replace(/\s+/g, "-");
  if (!estGenreElement(genre)) return "genre";
  if (!estTexte(v("nom"), BORNES_BIBLIOTHEQUE.nom)) return "nom";
  const version = nombre(v("version"));
  if (version === null || !estVersion(version)) return "version";
  if (!estTexte(v("source"), BORNES_BIBLIOTHEQUE.source)) return "source";
  const propres = genre === "mur" ? CHAMPS_MUR : genre === "appareil" ? CHAMPS_APPAREIL : genre === "equipement" ? CHAMPS_EQUIPEMENT : CHAMPS_BAIE;
  for (const c of [...CHAMPS_MUR, ...CHAMPS_BAIE, ...CHAMPS_APPAREIL, ...CHAMPS_EQUIPEMENT]) if (!propres.includes(c) && v(c) !== "") return "champ-hors-genre";
  const commun = { id, version, nom: v("nom"), source: v("source") };
  const longueur = (c: Colonne): number | null => {
    const n = nombre(v(c));
    return n !== null && n > 0 ? n : null;
  };
  if (genre === "mur") {
    const epaisseur = longueur("epaisseur");
    if (epaisseur === null) return "epaisseur";
    const hauteur = longueur("hauteur");
    if (hauteur === null) return "hauteur";
    const ref = normaliser(v("reference"));
    const reference = ref === "" ? "axe" : ref;
    if (!(REFERENCES_MUR as readonly string[]).includes(reference)) return "reference";
    return { ...commun, genre, parametres: { epaisseur, hauteur, reference: reference as ReferenceMur } };
  }
  if (genre === "appareil") {
    const appareil = normaliser(v("appareil")).replace(/\s+/g, "-");
    if (!(GENRES_APPAREIL as readonly string[]).includes(appareil)) return "appareil";
    const largeur = longueur("largeur");
    if (largeur === null) return "largeur";
    const hauteur = longueur("hauteur");
    if (hauteur === null) return "hauteur";
    return { ...commun, genre, parametres: { appareil: appareil as GenreAppareil, largeur, hauteur } };
  }
  const largeur = longueur("largeur");
  if (largeur === null) return "largeur";
  const hauteur = longueur("hauteur");
  if (hauteur === null) return "hauteur";
  if (genre === "equipement") {
    const profondeur = longueur("profondeur");
    if (profondeur === null) return "profondeur";
    // Colonne CSV contenant une liste JSON. Aucun port ni position par défaut.
    let ports: PortElementFluide[] | null;
    try { ports = lirePorts(JSON.parse(v("ports"))); } catch { return "ports"; }
    if (!ports) return "ports";
    return { ...commun, genre, parametres: { largeur, hauteur, profondeur, ports } };
  }
  const allege = nombre(v("allege"));
  if (allege === null || allege < 0) return "allege";
  const vantaux = nombre(v("vantaux"));
  if (vantaux !== 1 && vantaux !== 2) return "vantaux";
  return { ...commun, genre: genre as GenreBaie, parametres: { largeur, hauteur, allege, vantaux } };
}

/**
 * Lit un fichier de bibliothèque. Les lignes refusées sont rendues avec leur numéro et leur motif ; les autres sont
 * gardées. Un même identifiant à la même version, deux fois dans le fichier, est refusé à sa seconde occurrence.
 */
export function lireFichierBibliotheque(texte: string): LectureFichierBibliotheque {
  const lignes = texte.replace(/^﻿/, "").split(/\r\n|\n|\r/);
  while (lignes.length && lignes[lignes.length - 1]!.trim() === "") lignes.pop();
  if (!lignes.length || lignes[0]!.trim() === "") return { ok: false, erreur: "vide", detail: "aucune ligne d'en-tête" };
  if (lignes.length - 1 > BORNES_BIBLIOTHEQUE.lignes) return { ok: false, erreur: "trop-de-lignes", detail: `${BORNES_BIBLIOTHEQUE.lignes} éléments au plus` };
  const entete = lignes[0]!;
  const sep = entete.includes(";") ? ";" : ",";
  const noms = decouper(entete, sep).map((n) => normaliser(n));
  const index = new Map<Colonne, number>();
  for (const [i, n] of noms.entries()) {
    if (!(COLONNES as readonly string[]).includes(n) || index.has(n as Colonne)) return { ok: false, erreur: "en-tete", detail: `colonne inconnue ou répétée : « ${n} » (attendues : ${COLONNES.join(", ")})` };
    index.set(n as Colonne, i);
  }
  const manquantes = OBLIGATOIRES.filter((c) => !index.has(c));
  if (manquantes.length) return { ok: false, erreur: "en-tete", detail: `colonnes manquantes : ${manquantes.join(", ")}` };
  const elements: ElementBibliotheque[] = [];
  const refus: RefusLigne[] = [];
  const vus = new Set<string>();
  for (let i = 1; i < lignes.length; i++) {
    const brute = lignes[i]!;
    if (brute.trim() === "") continue;
    const champs = decouper(brute, sep);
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
    const cle = `${lu.id}@${lu.version}`;
    if (vus.has(cle)) {
      refus.push({ ligne: i + 1, motif: "doublon" });
      continue;
    }
    vus.add(cle);
    elements.push(lu);
  }
  return { ok: true, elements, refus };
}

/** Éléments à jour : la version la plus haute de chaque identifiant, rangés par genre puis par nom. */
export function elementsAJour(elements: readonly ElementBibliotheque[]): readonly ElementBibliotheque[] {
  const derniers = new Map<string, ElementBibliotheque>();
  for (const e of elements) {
    const d = derniers.get(e.id);
    if (!d || e.version > d.version) derniers.set(e.id, e);
  }
  const rang = (g: GenreElement) => GENRES_ELEMENT.indexOf(g);
  return [...derniers.values()].sort((a, b) => rang(a.genre) - rang(b.genre) || a.nom.localeCompare(b.nom, "fr") || a.id.localeCompare(b.id));
}

/**
 * Ce que la pose d'un élément remplit : l'outil à choisir et ses valeurs de départ. Le mur garde son côté de référence ;
 * la baie, son genre. La pose elle-même reste celle de l'outil (clics dans la vue, contrôles du mur et de la baie).
 */
export type PoseElement =
  | { readonly outil: "mur"; readonly epaisseur: number; readonly hauteur: number; readonly reference: ReferenceMur }
  | { readonly outil: "baie"; readonly genre: GenreBaie; readonly largeur: number; readonly hauteur: number; readonly allege: number; readonly vantaux: 1 | 2 }
  | { readonly outil: "equipement"; readonly element: Extract<ElementBibliotheque, { genre: "equipement" }> }
  | { readonly outil: "appareil-electrique"; readonly genre: GenreAppareil; readonly largeur: number; readonly hauteur: number };

export function poseDeElement(e: ElementBibliotheque): PoseElement {
  if (e.genre === "mur") return { outil: "mur", ...e.parametres };
  if (e.genre === "equipement") return { outil: "equipement", element: e };
  if (e.genre === "appareil") return { outil: "appareil-electrique", genre: e.parametres.appareil, largeur: e.parametres.largeur, hauteur: e.parametres.hauteur };
  return { outil: "baie", genre: e.genre, ...e.parametres };
}

/** Aides de lecture CSV partagées avec la bibliothèque de matières (F12, lot 2). */
export { decouper as decouperLigneCsv, nombre as nombreCsv, normaliser as normaliserEnteteCsv };
