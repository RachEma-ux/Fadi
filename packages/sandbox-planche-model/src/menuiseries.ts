/**
 * Tableau des menuiseries (famille F07, lot 2 : D4-F5-008 ; maquettes `analyses/familles/F07-Architecture/maquettes/
 * f07-lot2a-tableau.png` et `f07-lot2b-csv.png`, point 25 validé le 29.11.2026). Pur : ni React, ni DOM.
 *
 * Une ligne par baie posée dans un mur de la Planche, lue sur son mur : rien n'est saisi dans le tableau. Le repère est
 * celui de la baie (P1, F1…, comptés sur toute la Planche), le niveau celui du groupe du mur, le type et l'épaisseur
 * ceux du mur hôte (« sans type » s'il n'en a pas). Aucune colonne inventée : pas de passage utile tant que la
 * menuiserie n'existe pas (lot 5). L'export CSV reprend les lignes filtrées : séparateur « ; », virgule décimale,
 * UTF-8 avec BOM (s'ouvre tel quel dans un tableur français) ; les libellés viennent de l'interface (bilingue).
 */
import type { GenreBaie } from "./annotations.js";
import { type Id, type Modele } from "./geometrie-libre.js";
import { mursDuModele } from "./murs.js";
import { modeleCompte } from "./variantes-vue.js";

export interface LigneMenuiserie {
  /** Repère de la baie (son identifiant : P1, F2, PF1, O1…). */
  readonly repere: Id;
  readonly genre: GenreBaie;
  /** Niveau du mur hôte ; `null` : mur rattaché à aucun niveau. */
  readonly niveau: { readonly id: Id; readonly nom: string; readonly altitude: number } | null;
  readonly largeur: number;
  readonly hauteur: number;
  readonly allege: number;
  /** `null` pour une ouverture (trou seul, sans vantail). */
  readonly vantaux: 1 | 2 | null;
  /** Main et côté de poussée ; `null` quand ils ne s'appliquent pas (ouverture, fenêtre à deux vantaux). */
  readonly sens: { readonly main: "gauche" | "droite"; readonly cote: "gauche" | "droite" } | null;
  readonly mur: Id;
  /** Occurrence (groupe) du mur hôte : la ligne la montre dans la vue. */
  readonly occurrence: Id;
  /** Type du mur hôte ; `null` : sans type. */
  readonly type: { readonly id: Id; readonly nom: string } | null;
  readonly epaisseur: number;
}

export const COLONNES_MENUISERIES = ["repere", "niveau", "genre", "dimensions", "allege", "vantaux", "sens", "mur"] as const;
export type ColonneMenuiseries = (typeof COLONNES_MENUISERIES)[number];

/** Toutes les baies des murs de la Planche (base et variante active), tous niveaux, dans l'ordre des repères. */
export function lignesMenuiseries(m: Modele): LigneMenuiserie[] {
  m = modeleCompte(m);
  const lignes: LigneMenuiserie[] = [];
  for (const w of mursDuModele(m)) {
    const idNiveau = m.racine.occurrences[w.occurrence]?.niveau;
    const n = idNiveau ? m.annotations?.niveaux?.[idNiveau] : undefined;
    const ty = w.type ? m.annotations?.typesMurs?.[w.type] : undefined;
    for (const b of w.baies ?? []) {
      const ouverture = b.genre === "ouverture";
      const sansSens = ouverture || (b.genre === "fenetre" && b.vantaux === 2);
      lignes.push({
        repere: b.id,
        genre: b.genre,
        niveau: n ? { id: n.id, nom: n.nom, altitude: n.altitude } : null,
        largeur: b.largeur,
        hauteur: b.hauteur,
        allege: b.allege,
        vantaux: ouverture ? null : b.vantaux,
        sens: sansSens ? null : { main: b.main, cote: b.cote },
        mur: w.id,
        occurrence: w.occurrence,
        type: ty && w.type ? { id: w.type, nom: ty.nom } : null,
        epaisseur: w.epaisseur,
      });
    }
  }
  return trierMenuiseries(lignes, "repere", 1);
}

/** Repère découpé pour l'ordre naturel : préfixe puis numéro (F2 avant F10). */
function cleRepere(r: string): [string, number, string] {
  const x = /^([^\d]*)(\d+)(.*)$/.exec(r);
  return x ? [x[1]!, Number(x[2]), x[3]!] : [r, 0, ""];
}
function comparerRepere(a: string, b: string): number {
  const [pa, na, sa] = cleRepere(a);
  const [pb, nb, sb] = cleRepere(b);
  return pa.localeCompare(pb, "fr") || na - nb || sa.localeCompare(sb, "fr");
}
const texteSens = (l: LigneMenuiserie) => (l.sens ? `${l.sens.main}-${l.sens.cote}` : "");

/** Tri par colonne (1 croissant, -1 décroissant) ; à égalité, ordre des repères. Une ligne sans niveau vient en dernier. */
export function trierMenuiseries(lignes: readonly LigneMenuiserie[], colonne: ColonneMenuiseries, sens: 1 | -1): LigneMenuiserie[] {
  const cle = (a: LigneMenuiserie, b: LigneMenuiserie): number => {
    switch (colonne) {
      case "repere":
        return comparerRepere(a.repere, b.repere);
      case "niveau":
        if (!a.niveau || !b.niveau) return (a.niveau ? -1 : 0) + (b.niveau ? 1 : 0);
        return a.niveau.altitude - b.niveau.altitude || a.niveau.nom.localeCompare(b.niveau.nom, "fr");
      case "genre":
        return a.genre.localeCompare(b.genre, "fr");
      case "dimensions":
        return a.largeur - b.largeur || a.hauteur - b.hauteur;
      case "allege":
        return a.allege - b.allege;
      case "vantaux":
        return (a.vantaux ?? 0) - (b.vantaux ?? 0);
      case "sens":
        return texteSens(a).localeCompare(texteSens(b), "fr");
      case "mur":
        return (a.type?.nom ?? "").localeCompare(b.type?.nom ?? "", "fr") || a.epaisseur - b.epaisseur;
    }
  };
  return [...lignes].sort((a, b) => sens * cle(a, b) || comparerRepere(a.repere, b.repere));
}

/** Filtres du tableau : niveau (`null` = tous ; `""` = sans niveau) et genre (`null` = tous). */
export function filtrerMenuiseries(lignes: readonly LigneMenuiserie[], f: { readonly niveau: Id | null; readonly genre: GenreBaie | null }): LigneMenuiserie[] {
  return lignes.filter((l) => (f.niveau === null || (l.niveau?.id ?? "") === f.niveau) && (f.genre === null || l.genre === f.genre));
}

/** Nombre de baies par genre, dans l'ordre fenêtre, porte, porte-fenêtre, ouverture ; les genres absents sont omis. */
export function totauxMenuiseries(lignes: readonly LigneMenuiserie[]): { readonly genre: GenreBaie; readonly nombre: number }[] {
  const ordre: GenreBaie[] = ["fenetre", "porte", "porte-fenetre", "ouverture"];
  return ordre.map((genre) => ({ genre, nombre: lignes.filter((l) => l.genre === genre).length })).filter((x) => x.nombre > 0);
}

/** Longueur en mètres à virgule : deux décimales, trois si le millimètre compte (1,20 ; 0,835). */
export function texteMetresCsv(v: number): string {
  const mm = Math.round(v * 1000);
  const t = mm % 10 === 0 ? (mm / 1000).toFixed(2) : (mm / 1000).toFixed(3);
  return t.replace(".", ",");
}

/** Libellés de l'export, fournis par l'interface (français ou anglais). */
export interface TextesCsvMenuiseries {
  /** Douze titres : repère, niveau, genre, largeur, hauteur, allège, vantaux, main, poussée, mur, type de mur, épaisseur. */
  readonly entetes: readonly string[];
  readonly genre: Readonly<Record<GenreBaie, string>>;
  readonly cote: Readonly<Record<"gauche" | "droite", string>>;
}

const cellule = (s: string) => (/[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** Texte CSV des lignes données (déjà filtrées et triées) : une valeur par colonne, cellules vides quand rien ne s'applique. */
export function csvMenuiseries(lignes: readonly LigneMenuiserie[], x: TextesCsvMenuiseries): string {
  const corps = lignes.map((l) =>
    [
      l.repere,
      l.niveau?.nom ?? "",
      x.genre[l.genre],
      texteMetresCsv(l.largeur),
      texteMetresCsv(l.hauteur),
      texteMetresCsv(l.allege),
      l.vantaux === null ? "" : String(l.vantaux),
      l.sens ? x.cote[l.sens.main] : "",
      l.sens ? x.cote[l.sens.cote] : "",
      l.mur,
      l.type?.nom ?? "",
      texteMetresCsv(l.epaisseur),
    ]
      .map(cellule)
      .join(";"),
  );
  return "﻿" + [x.entetes.map(cellule).join(";"), ...corps].join("\r\n") + "\r\n";
}
