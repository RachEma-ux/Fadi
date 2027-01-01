/**
 * Ombre sur les voisins (F17, lot 5, maquettes validées le 5 décembre 2026, n° 103) : passage de la sélection de la
 * Planche aux voisins (faces) et au projet (objets de premier niveau), valeurs de la carte. Pur, sans React ni DOM.
 */
import { type FaceAnalyse, type Modele, type PeriodeOmbreVoisins, contexte } from "@parcours/sandbox-planche-model";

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
 * Valeurs par point de la carte choisie, en heures par jour : l'ombre ajoutée (zéro où rien ne change), ou l'état avant ou
 * après avec la plage commune aux deux, pour les comparer sur une même légende.
 */
export function valeursCarteVoisins(p: PeriodeOmbreVoisins, carte: CarteVoisins): { readonly valeurs: readonly (readonly number[])[]; readonly plage?: { readonly min: number; readonly max: number } } {
  const j = p.jours > 0 ? p.jours : 1;
  const parJour = (valeurs: readonly (readonly number[])[]) => valeurs.map((vs) => vs.map((v) => v / j));
  if (carte === "ajoutee") return { valeurs: parJour(p.ajoutee.map((vs) => vs.map((v) => (v > 1e-9 ? v : 0)))) };
  const avant = parJour(p.avant.valeurs), apres = parJour(p.apres.valeurs);
  let min = Number.POSITIVE_INFINITY, max = Number.NEGATIVE_INFINITY;
  for (const vs of [...avant, ...apres]) for (const v of vs) {
    min = Math.min(min, v);
    max = Math.max(max, v);
  }
  return { valeurs: carte === "avant" ? avant : apres, plage: { min, max } };
}

/** Date et passe (avant, puis après le projet) en cours, d'après les points faits et les dates de la demande elle-même. */
export function phaseVoisins<D>(a: { readonly faits: number; readonly total: number; readonly dates: readonly D[] }): { readonly date: D | null; readonly apres: boolean } {
  const n = Math.max(1, a.dates.length);
  const points = a.total / (2 * n);
  const passe = points > 0 ? Math.min(2 * n - 1, Math.floor(Math.max(0, a.faits - 1) / points)) : 0;
  return { date: a.dates[Math.floor(passe / 2)] ?? null, apres: passe % 2 === 1 };
}
