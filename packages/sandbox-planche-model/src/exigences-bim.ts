/**
 * (Famille F16, lot 5, point 87 validé le 30.11.2026 ; maquettes `f16-lot-5a-administration.png` et
 * `f16-lot-5b-verifier.png`) Vérification des exigences BIM. Pur : ni React, ni DOM, ni base.
 *
 * Interface ≠ base de données (D-GD-29) : aucune exigence n'est écrite ici. L'administrateur importe un « ensemble
 * d'exigences » sourcé (CSV classe ; jeu ; propriété ; table exigée) ; le serveur le lit avec les règles de ce module, le
 * range en base et archive le fichier tel quel. La Planche copie l'ensemble choisi dans ses annotations
 * (`annotations.exigencesBim`) : la vérification et le contrôle avant émission ne rappellent jamais le serveur.
 *
 * Une ligne exige, pour une classe IFC, une propriété (jeu + propriété) et / ou un code d'une table de classification.
 * Quatre rubriques d'écarts : objets génériques, code exigé absent, propriété exigée absente, propriété exigée non
 * évaluée. Rien n'est corrigé : les écarts se comptent, se parcourent et sélectionnent leurs objets.
 */
import { modifierAnnotations, type Id, type Modele } from "./geometrie-libre.js";
import { classeurIfc, CLASSES_IFC_ECRITES } from "./ifc-structure.js";
import { donneesExtensions, jeuxProprietesDe } from "./proprietes-ifc.js";
import { classificationsDe } from "./classification.js";
import { maillagesPlanche } from "./representation.js";

/** Bornes de forme (choix Fadi) : taille du fichier et des textes. */
export const BORNES_EXIGENCES = { lignes: 2000, texte: 100, nom: 100, edition: 40, source: 500 } as const;

export interface ExigenceBim {
  readonly classe: string;
  /** Jeu et propriété exigés (les deux ou aucun). */
  readonly jeu: string | null;
  readonly propriete: string | null;
  /** Table dont un code est exigé. */
  readonly table: string | null;
}

export interface EnsembleExigences {
  readonly nom: string;
  readonly edition: string;
  readonly source: string;
  readonly exigences: readonly ExigenceBim[];
}

export type MotifRefusExigence = "classe" | "vide" | "jeu" | "propriete" | "texte" | "doublon" | "colonnes";

export interface RefusLigneExigence {
  readonly ligne: number;
  readonly classe: string;
  readonly motif: MotifRefusExigence;
}

export type LectureFichierExigences =
  | { readonly ok: true; readonly exigences: readonly ExigenceBim[]; readonly refus: readonly RefusLigneExigence[]; readonly classes: number }
  | { readonly ok: false; readonly erreur: "vide" | "en-tete" | "trop-de-lignes"; readonly detail: string };

const COLONNES = ["classe", "jeu", "propriete", "table exigee"] as const;
type Colonne = (typeof COLONNES)[number];

const normaliser = (s: string): string =>
  s
    .trim()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ");

const CONTROLE = /[\u0000-\u0008\u000b-\u001f]/;
const estTexte = (v: unknown, max: number): v is string => typeof v === "string" && v.trim().length >= 1 && v.length <= max && !CONTROLE.test(v);
const texteOuNul = (v: unknown, max: number): v is string | null => v === null || estTexte(v, max);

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

/** Classe IFC connue de l'écrivain (casse indifférente) ; `null` sinon. */
function classeConnue(v: string): string | null {
  const t = v.trim().toLowerCase();
  return CLASSES_IFC_ECRITES.find((c) => c.toLowerCase() === t) ?? null;
}

const cleExigence = (e: ExigenceBim): string => [e.classe, e.jeu ?? "", e.propriete ?? "", e.table ?? ""].map((x) => x.toLowerCase()).join("\u0000");

/**
 * Lit un fichier d'exigences : en-tête (classe, jeu, propriété, table exigée ; ordre libre, accents et casse
 * indifférents ; « ; » ou « , »), puis une exigence par ligne. Refusées avec leur numéro de ligne : classe IFC inconnue,
 * ligne sans propriété ni table, jeu sans propriété ou propriété sans jeu, texte trop long, doublon.
 */
export function lireFichierExigences(texte: string): LectureFichierExigences {
  const lignes = texte.replace(/^﻿/, "").split(/\r\n|\n|\r/);
  while (lignes.length && lignes[lignes.length - 1]!.trim() === "") lignes.pop();
  if (!lignes.length || lignes[0]!.trim() === "") return { ok: false, erreur: "vide", detail: "aucune ligne d'en-tête" };
  if (lignes.length - 1 > BORNES_EXIGENCES.lignes) return { ok: false, erreur: "trop-de-lignes", detail: `${BORNES_EXIGENCES.lignes} exigences au plus` };
  const entete = lignes[0]!;
  const sep = entete.includes(";") ? ";" : ",";
  const noms = decouper(entete, sep).map(normaliser);
  const index = new Map<Colonne, number>();
  for (const [i, n] of noms.entries()) {
    if (!(COLONNES as readonly string[]).includes(n) || index.has(n as Colonne)) return { ok: false, erreur: "en-tete", detail: `colonne inconnue ou répétée : « ${n} » (attendues : classe, jeu, propriété, table exigée)` };
    index.set(n as Colonne, i);
  }
  if (!index.has("classe")) return { ok: false, erreur: "en-tete", detail: "colonne classe obligatoire" };
  const exigences: ExigenceBim[] = [];
  const refus: RefusLigneExigence[] = [];
  const vues = new Set<string>();
  for (let i = 1; i < lignes.length; i++) {
    const brute = lignes[i]!;
    if (brute.trim() === "") continue;
    const champs = decouper(brute, sep);
    const v = (c: Colonne): string => (index.has(c) ? (champs[index.get(c)!] ?? "") : "").trim();
    const nomClasse = v("classe");
    const refuser = (motif: MotifRefusExigence) => refus.push({ ligne: i + 1, classe: nomClasse, motif });
    if (champs.length > noms.length) {
      refuser("colonnes");
      continue;
    }
    const classe = classeConnue(nomClasse);
    if (!classe) {
      refuser("classe");
      continue;
    }
    const jeu = v("jeu") || null;
    const propriete = v("propriete") || null;
    const table = v("table exigee") || null;
    if (!jeu && !propriete && !table) {
      refuser("vide");
      continue;
    }
    if (jeu && !propriete) {
      refuser("propriete");
      continue;
    }
    if (propriete && !jeu) {
      refuser("jeu");
      continue;
    }
    if (![jeu, propriete, table].every((x) => x === null || estTexte(x, BORNES_EXIGENCES.texte))) {
      refuser("texte");
      continue;
    }
    const e: ExigenceBim = { classe, jeu, propriete, table };
    const cle = cleExigence(e);
    if (vues.has(cle)) {
      refuser("doublon");
      continue;
    }
    vues.add(cle);
    exigences.push(e);
  }
  return { ok: true, exigences, refus, classes: new Set(exigences.map((e) => e.classe)).size };
}

/** Exigence relue (API, Planche) ; `null` si mal formée. */
export function lireExigence(v: unknown): ExigenceBim | null {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const { classe, jeu, propriete, table } = v as Record<string, unknown>;
  if (typeof classe !== "string" || !classeConnue(classe)) return null;
  if (!texteOuNul(jeu, BORNES_EXIGENCES.texte) || !texteOuNul(propriete, BORNES_EXIGENCES.texte) || !texteOuNul(table, BORNES_EXIGENCES.texte)) return null;
  if ((jeu === null) !== (propriete === null) || (propriete === null && table === null)) return null;
  return { classe: classeConnue(classe)!, jeu, propriete, table };
}

/** Ensemble relu (API, document) ; `null` s'il est mal formé. */
export function lireEnsembleExigences(v: unknown): EnsembleExigences | null {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const { nom, edition, source, exigences } = v as Record<string, unknown>;
  if (!estTexte(nom, BORNES_EXIGENCES.nom) || !estTexte(edition, BORNES_EXIGENCES.edition) || !estTexte(source, BORNES_EXIGENCES.source) || !Array.isArray(exigences) || exigences.length > BORNES_EXIGENCES.lignes) return null;
  const lues = exigences.map(lireExigence);
  if (lues.some((e) => e === null)) return null;
  return { nom: nom.trim(), edition: edition.trim(), source: source.trim(), exigences: lues as ExigenceBim[] };
}

export const estEnsembleExigences = (v: unknown): v is EnsembleExigences => lireEnsembleExigences(v) !== null;

/** Copie l'ensemble choisi dans la Planche (ou le retire : `null`), en un pas. */
export function choisirEnsembleExigences(m: Modele, e: unknown): { readonly ok: true; readonly modele: Modele } | { readonly ok: false } {
  if (e === null) return { ok: true, modele: modifierAnnotations(m, (a) => void delete a.exigencesBim).modele };
  const lu = lireEnsembleExigences(e);
  if (!lu) return { ok: false };
  return { ok: true, modele: modifierAnnotations(m, (a) => void (a.exigencesBim = lu)).modele };
}

export type RubriqueExigence = "generiques" | "code" | "propriete" | "non-evaluee";
export const RUBRIQUES_EXIGENCES: readonly RubriqueExigence[] = ["generiques", "code", "propriete", "non-evaluee"];

export interface EcartExigence {
  readonly rubrique: RubriqueExigence;
  readonly occurrence: Id;
  readonly nom: string;
  readonly classe: string;
  /** « Jeu.Propriété » ou nom de table ; vide pour un générique. */
  readonly detail: string;
}

export interface VerificationExigences {
  readonly ensemble: EnsembleExigences | null;
  /** Écarts dans l'ordre des rubriques, puis des objets. */
  readonly ecarts: readonly EcartExigence[];
  readonly compte: Readonly<Record<RubriqueExigence, number>>;
  /** Objets distincts en écart. */
  readonly objets: number;
}

const sansCasse = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** Vérifie les objets écrits par l'export contre l'ensemble copié dans la Planche. Rien n'est modifié. */
export function verifierExigences(m: Modele): VerificationExigences {
  const ensemble = m.annotations?.exigencesBim ?? null;
  const classeDe = classeurIfc(m);
  const parRubrique: Record<RubriqueExigence, EcartExigence[]> = { generiques: [], code: [], propriete: [], "non-evaluee": [] };
  // Tout ce qu'écrit l'export : objets de la racine et géométrie libre (« racine », écrite en IfcBuildingElementProxy,
  // sans définition : ni code ni jeu ; ses exigences sont donc relevées manquantes, jamais tues).
  const objets = maillagesPlanche(m)
    .filter((x) => x.triangles.length > 0 && (x.id === "racine" || m.racine.occurrences[x.id]))
    .map((x) => ({ id: x.id, nom: x.nom }))
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr") || a.id.localeCompare(b.id));
  for (const o of objets) {
    const classe = classeDe(o.id).classe;
    if (classe === "IfcBuildingElementProxy") parRubrique.generiques.push({ rubrique: "generiques", occurrence: o.id, nom: o.nom, classe, detail: "" });
    if (!ensemble) continue;
    const def = m.racine.occurrences[o.id]?.definition;
    const codes = def ? classificationsDe(m, def) : [];
    // Jeux écrits : ceux de la définition, puis les données d'extension, écrites en jeu « Fadi_<extension> » par l'export.
    const jeux: readonly { readonly nom: string; readonly proprietes: readonly { readonly nom: string; readonly valeur: unknown }[] }[] = def
      ? [
          ...jeuxProprietesDe(m, def),
          ...donneesExtensions(m, o.id)
            .filter((x) => x.valeurs.length > 0)
            .map((x) => ({ nom: `Fadi_${x.extension}`, proprietes: x.valeurs.map(([nom, v]) => ({ nom, valeur: v === "" ? null : v })) })),
        ]
      : [];
    for (const e of ensemble.exigences) {
      if (e.classe !== classe) continue;
      if (e.table && !codes.some((c) => sansCasse(c.table, e.table!))) parRubrique.code.push({ rubrique: "code", occurrence: o.id, nom: o.nom, classe, detail: e.table });
      if (e.jeu && e.propriete) {
        const p = jeux.find((j) => sansCasse(j.nom, e.jeu!))?.proprietes.find((x) => sansCasse(x.nom, e.propriete!));
        const detail = `${e.jeu}.${e.propriete}`;
        if (!p) parRubrique.propriete.push({ rubrique: "propriete", occurrence: o.id, nom: o.nom, classe, detail });
        else if (p.valeur === null) parRubrique["non-evaluee"].push({ rubrique: "non-evaluee", occurrence: o.id, nom: o.nom, classe, detail });
      }
    }
  }
  const ecarts = RUBRIQUES_EXIGENCES.flatMap((r) => parRubrique[r]);
  return {
    ensemble,
    ecarts,
    compte: { generiques: parRubrique.generiques.length, code: parRubrique.code.length, propriete: parRubrique.propriete.length, "non-evaluee": parRubrique["non-evaluee"].length },
    objets: new Set(ecarts.map((x) => x.occurrence)).size,
  };
}
