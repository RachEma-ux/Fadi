/**
 * Ombre sur les voisins (F17, lot 5, maquettes validées le 5 décembre 2026, n° 103) : passage de la sélection de la
 * Planche aux voisins (faces) et au projet (objets de premier niveau), valeurs de la carte. Pur, sans React ni DOM.
 */
import { type ClassesAnalyse, type FaceAnalyse, type Modele, PALETTE_ANALYSE, type PeriodeOmbreVoisins, classeAnalyse, classesAnalyse, contexte } from "@parcours/sandbox-planche-model";

/** Choix de la sélection retenu pour les voisins : clés de faces et préfixes d'objets (comme les heures d'ensoleillement). */
export interface DesignationVoisins {
  readonly cles: readonly string[];
  readonly prefixes: readonly string[];
}

/**
 * Faces voisines : les faces choisies, et toutes les faces des objets choisis sauf celles tournées vers le bas (jamais
 * devant le soleil, elles diluent la moyenne ; même règle que `facesVoisins`).
 */
export function facesVoisinsDesignees(toutes: readonly FaceAnalyse[], d: DesignationVoisins): FaceAnalyse[] {
  const cles = new Set(d.cles);
  return toutes.filter((f) => cles.has(f.cle) || (f.normale.z > -0.999 && d.prefixes.some((p) => f.cle.startsWith(p))));
}

/**
 * Objets du projet désignés par la sélection : chaque objet sélectionné compte pour l'objet de premier niveau qui le porte
 * (celui dont `maillagesPlanche` donne le maillage) ; dans un objet ouvert, c'est l'objet ouvert. Faces et arêtes seules
 * sont ignorées : le projet se désigne par objets.
 */
export function designationProjet(m: Modele, chemin: readonly string[], dans: string | undefined, selection: readonly string[]): readonly string[] {
  const c = contexte(m, dans);
  const ids = new Set<string>();
  for (const id of selection) if (c.occurrences[id]) ids.add(chemin[0] ?? id);
  return [...ids];
}

/** Couleur des points sans ombre ajoutée (gris neutre de la Planche). */
export const COULEUR_SANS_OMBRE = "#e3e9e4";

export type CarteVoisins = "ajoutee" | "avant" | "apres";

/**
 * Valeurs par point de la carte choisie, en heures par jour, et leurs classes : l'ombre ajoutée sur les seuls points qui
 * perdent du soleil (les autres `null`, gris neutre), avant et après sur une légende commune aux deux états.
 */
export function valeursCarteVoisins(p: PeriodeOmbreVoisins, carte: CarteVoisins): { readonly valeurs: readonly (readonly (number | null)[])[]; readonly classes: ClassesAnalyse | null } {
  const j = p.jours > 0 ? p.jours : 1;
  if (carte === "ajoutee") {
    const valeurs = p.ajoutee.map((vs) => vs.map((v) => (v > 1e-9 ? v / j : null)));
    return { valeurs, classes: classesAnalyse(valeurs.flat().filter((v): v is number => v !== null)) };
  }
  const tous = [...p.avant.valeurs.flat(), ...p.apres.valeurs.flat()].map((v) => v / j);
  const etat = carte === "avant" ? p.avant : p.apres;
  return { valeurs: etat.valeurs.map((vs) => vs.map((v) => v / j)), classes: classesAnalyse(tous) };
}

/** Couleur d'un point de la carte. */
export const couleurPointVoisins = (v: number | null, c: ClassesAnalyse | null): string => (v === null || !c ? COULEUR_SANS_OMBRE : PALETTE_ANALYSE[classeAnalyse(v, c.min, c.pas)]!);

/** Date et passe (avant, puis après le projet) en cours, d'après les points faits et les dates de la demande elle-même. */
export function phaseVoisins<D>(a: { readonly faits: number; readonly total: number; readonly dates: readonly D[] }): { readonly date: D | null; readonly apres: boolean } {
  const n = Math.max(1, a.dates.length);
  const points = a.total / (2 * n);
  const passe = points > 0 ? Math.min(2 * n - 1, Math.floor(Math.max(0, a.faits - 1) / points)) : 0;
  return { date: a.dates[Math.floor(passe / 2)] ?? null, apres: passe % 2 === 1 };
}
