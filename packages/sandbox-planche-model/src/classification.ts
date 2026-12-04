/**
 * (Famille F16, lot 4) Tables de classification de la Planche : lecture d'un fichier sourcé et codes posés sur les
 * composants. Pur : ni React, ni DOM, ni base.
 *
 * Interface ≠ base de données (D-GD-29) : aucune table n'est écrite ici (ni eBKP-H, ni Uniclass, ni aucune autre).
 * L'administrateur importe un fichier CSV (code ; libellé ; parent) en donnant le nom de la table, son édition et sa
 * source ; le serveur le lit avec les règles de ce module, range les codes en base et archive le fichier tel quel. La
 * Planche cherche dans les tables rangées par l'API, puis copie sur la définition la table, l'édition, la source, le code
 * et le libellé : l'export IFC n'appelle jamais le serveur. Un code par table et par composant.
 */
import { modifierDefinition, type ClassificationObjet, type Id, type Modele } from "./geometrie-libre.js";

/** Bornes de forme (choix Fadi) : taille du fichier et des textes. */
export const BORNES_CLASSIFICATION = { lignes: 20000, code: 40, libelle: 200, nom: 100, edition: 40, source: 500 } as const;

export interface CodeTable {
  readonly code: string;
  readonly libelle: string;
  /** Code parent dans la même table ; `null` = premier niveau. */
  readonly parent: string | null;
}

export type MotifRefusCode = "code" | "libelle" | "parent-inconnu" | "doublon" | "colonnes" | "guillemets";

export interface RefusLigneCode {
  /** Numéro de la ligne dans le fichier (1 = en-tête). */
  readonly ligne: number;
  readonly code: string;
  readonly motif: MotifRefusCode;
}

export type LectureFichierClassification =
  | { readonly ok: true; readonly codes: readonly CodeTable[]; readonly refus: readonly RefusLigneCode[]; readonly niveaux: number }
  | { readonly ok: false; readonly erreur: "vide" | "en-tete" | "trop-de-lignes"; readonly detail: string };

const COLONNES = ["code", "libelle", "parent"] as const;
type Colonne = (typeof COLONNES)[number];

const normaliser = (s: string): string =>
  s
    .trim()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

const CONTROLE = /[\u0000-\u0008\u000b-\u001f]/;
export const estTexteClassification = (v: unknown, max: number): v is string => typeof v === "string" && v.trim().length >= 1 && v.length <= max && !CONTROLE.test(v);

/** Champs d'une ligne ; `null` si un champ entre guillemets n'est pas refermé (ligne mal formée, jamais devinée). */
function decouper(ligne: string, sep: string): string[] | null {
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
  if (guillemets) return null;
  champs.push(courant);
  return champs;
}

/**
 * Lit un fichier de table : une ligne d'en-tête (code, libellé, parent ; ordre libre, accents et casse indifférents ;
 * séparateur « ; » ou « , »), puis un code par ligne. Refusés avec leur numéro de ligne : code ou libellé vide ou trop
 * long, code en double (seconde occurrence), parent absent du fichier (et, de proche en proche, ses descendants).
 */
export function lireFichierClassification(texte: string): LectureFichierClassification {
  const lignes = texte.replace(/^﻿/, "").split(/\r\n|\n|\r/);
  while (lignes.length && lignes[lignes.length - 1]!.trim() === "") lignes.pop();
  if (!lignes.length || lignes[0]!.trim() === "") return { ok: false, erreur: "vide", detail: "aucune ligne d'en-tête" };
  if (lignes.length - 1 > BORNES_CLASSIFICATION.lignes) return { ok: false, erreur: "trop-de-lignes", detail: `${BORNES_CLASSIFICATION.lignes} codes au plus` };
  const entete = lignes[0]!;
  const sep = entete.includes(";") ? ";" : ",";
  const champsEntete = decouper(entete, sep);
  if (!champsEntete) return { ok: false, erreur: "en-tete", detail: "guillemet non refermé" };
  const noms = champsEntete.map(normaliser);
  const index = new Map<Colonne, number>();
  for (const [i, n] of noms.entries()) {
    if (!(COLONNES as readonly string[]).includes(n) || index.has(n as Colonne)) return { ok: false, erreur: "en-tete", detail: `colonne inconnue ou répétée : « ${n} » (attendues : code, libellé, parent)` };
    index.set(n as Colonne, i);
  }
  if (!index.has("code") || !index.has("libelle")) return { ok: false, erreur: "en-tete", detail: "colonnes code et libellé obligatoires" };
  const lus: (CodeTable & { readonly ligne: number })[] = [];
  const refus: RefusLigneCode[] = [];
  const vus = new Set<string>();
  for (let i = 1; i < lignes.length; i++) {
    const brute = lignes[i]!;
    if (brute.trim() === "") continue;
    const champs = decouper(brute, sep);
    if (!champs) {
      // Guillemet ouvert sans fermeture : la ligne est refusée, son code lu au mieux pour la nommer.
      refus.push({ ligne: i + 1, code: (brute.split(sep)[index.get("code")!] ?? "").replace(/"/g, "").trim(), motif: "guillemets" });
      continue;
    }
    const v = (c: Colonne): string => (index.has(c) ? (champs[index.get(c)!] ?? "") : "").trim();
    const code = v("code");
    if (champs.length > noms.length) {
      refus.push({ ligne: i + 1, code, motif: "colonnes" });
      continue;
    }
    if (!estTexteClassification(code, BORNES_CLASSIFICATION.code)) {
      refus.push({ ligne: i + 1, code, motif: "code" });
      continue;
    }
    if (!estTexteClassification(v("libelle"), BORNES_CLASSIFICATION.libelle)) {
      refus.push({ ligne: i + 1, code, motif: "libelle" });
      continue;
    }
    if (vus.has(code)) {
      refus.push({ ligne: i + 1, code, motif: "doublon" });
      continue;
    }
    vus.add(code);
    lus.push({ ligne: i + 1, code, libelle: v("libelle"), parent: v("parent") || null });
  }
  // Parents : un code dont le parent n'est pas gardé est refusé, de proche en proche.
  let gardes = lus;
  for (;;) {
    const codes = new Set(gardes.map((c) => c.code));
    const suite = gardes.filter((c) => c.parent === null || (c.parent !== c.code && codes.has(c.parent)));
    if (suite.length === gardes.length) break;
    const sortis = new Set(suite);
    for (const c of gardes) if (!sortis.has(c)) refus.push({ ligne: c.ligne, code: c.code, motif: "parent-inconnu" });
    gardes = suite;
  }
  refus.sort((a, b) => a.ligne - b.ligne);
  const parents = new Map(gardes.map((c) => [c.code, c.parent] as const));
  // Profondeur calculée sans récursion : on remonte la chaîne des parents jusqu'à un niveau connu (ou une boucle),
  // puis on redescend en mémorisant ; chaque code n'est parcouru qu'une fois.
  const profondeur = new Map<string, number>();
  let niveaux = 0;
  for (const c of gardes) {
    const chaine: string[] = [];
    const dansChaine = new Set<string>();
    let k: string | null = c.code;
    let base = 0;
    while (k !== null) {
      const connu = profondeur.get(k);
      if (connu !== undefined) {
        base = connu;
        break;
      }
      // Une boucle de parents (A parent de B parent de A) compte comme un niveau ; jamais de parcours sans fin.
      if (dansChaine.has(k)) break;
      chaine.push(k);
      dansChaine.add(k);
      k = parents.get(k) ?? null;
    }
    for (let j = chaine.length - 1; j >= 0; j--) profondeur.set(chaine[j]!, ++base);
    niveaux = Math.max(niveaux, profondeur.get(c.code)!);
  }
  return { ok: true, codes: gardes.map(({ code, libelle, parent }) => ({ code, libelle, parent })), refus, niveaux };
}

/** Code de classification relu (rendu par l'API, posé dans la Planche) ; `null` s'il est mal formé. */
export function lireClassificationObjet(v: unknown): ClassificationObjet | null {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const { table, edition, source, code, libelle } = o;
  if (!estTexteClassification(table, BORNES_CLASSIFICATION.nom) || !estTexteClassification(edition, BORNES_CLASSIFICATION.edition) || !estTexteClassification(source, BORNES_CLASSIFICATION.source)) return null;
  if (!estTexteClassification(code, BORNES_CLASSIFICATION.code) || !estTexteClassification(libelle, BORNES_CLASSIFICATION.libelle)) return null;
  return { table: table.trim(), edition: edition.trim(), source: source.trim(), code: code.trim(), libelle: libelle.trim() };
}

const memeTable = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** Codes posés sur la définition d'un objet. */
export function classificationsDe(m: Modele, definition: Id): readonly ClassificationObjet[] {
  return m.definitions[definition]?.classifications ?? [];
}

/** Pose un code sur la définition de l'objet, en un pas ; un code de la même table remplace l'ancien. */
export function classerCode(m: Modele, occurrence: Id, c: unknown): { readonly ok: true; readonly modele: Modele } | { readonly ok: false; readonly erreur: "objet" | "code" } {
  const occ = m.racine.occurrences[occurrence];
  if (!occ || !m.definitions[occ.definition]) return { ok: false, erreur: "objet" };
  const code = lireClassificationObjet(c);
  if (!code) return { ok: false, erreur: "code" };
  const avant = classificationsDe(m, occ.definition);
  const suite = avant.some((x) => memeTable(x.table, code.table)) ? avant.map((x) => (memeTable(x.table, code.table) ? code : x)) : [...avant, code];
  return { ok: true, modele: modifierDefinition(m, occ.definition, { classifications: suite }).modele };
}

/** Retire le code d'une table, en un pas. */
export function retirerCode(m: Modele, occurrence: Id, table: string): { readonly ok: true; readonly modele: Modele } | { readonly ok: false; readonly erreur: "objet" | "code" } {
  const occ = m.racine.occurrences[occurrence];
  if (!occ || !m.definitions[occ.definition]) return { ok: false, erreur: "objet" };
  const avant = classificationsDe(m, occ.definition);
  if (!avant.some((x) => memeTable(x.table, table))) return { ok: false, erreur: "code" };
  return { ok: true, modele: modifierDefinition(m, occ.definition, { classifications: avant.filter((x) => !memeTable(x.table, table)) }).modele };
}

/** Clé d'une table rangée : nom et édition (une nouvelle édition est une autre table). */
export const cleTable = (c: { readonly table: string; readonly edition: string }): string => `${c.table.toLowerCase()}\u0000${c.edition.toLowerCase()}`;
