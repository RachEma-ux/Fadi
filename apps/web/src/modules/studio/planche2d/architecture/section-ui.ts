/**
 * Section d'un poteau ou d'une poutre (STW-1097) : lecture de la saisie, partagée par la création (panneau « Bâtiment ») et
 * la fiche de l'élément choisi. La forme se choisit, aucune n'est proposée ; aucune dimension par défaut, aucun catalogue.
 * Pur : ni React ni DOM.
 */
import { contourSectionStructure, encombrementSection, motifContourSection, motifSectionI, type StudioPoint, type StudioSection } from "@parcours/atelier-model";

export type FormeSection = "rectangle" | StudioSection["type"];
export const LIBELLES_SECTION: Readonly<Record<FormeSection, string>> = { rectangle: "Rectangulaire", round: "Ronde", i: "En I", contour: "Contour saisi" };

/** Largeur et profondeur (poteau) ou hauteur (poutre) vivent dans la saisie de l'élément ; ici, ce que la forme ajoute. */
export interface SaisieSection { section: FormeSection | ""; largeur: number; ame: number; aile: number; contourSection: string }
export const SECTION_VIDE = Object.freeze({ section: "", ame: Number.NaN, aile: Number.NaN, contourSection: "" } as const);

export const ERREUR_FORME_SECTION = "Choisissez la forme de la section : aucune n’est proposée.";
export const ERREUR_DIMENSIONS_SECTION = "Saisissez toutes les dimensions de la section (m), plus grandes que zéro : aucune valeur n’est proposée.";
export const ERREUR_CONTOUR_SECTION = "Contour de la section : saisissez trois points au moins, « x y ; x y ; x y », en mètres.";

type Lire = (t: string) => StudioPoint[] | null;
export type SectionLue = { largeur: number; hauteur: number; section?: StudioSection } | { erreur: string };

/** Section lue de la saisie, ou le motif de son refus. `hauteur` : profondeur d'un poteau, hauteur de section d'une poutre. */
export function lireSection(s: SaisieSection, hauteur: number, lire: Lire): SectionLue {
  const positifs = (...v: number[]) => v.every((x) => Number.isFinite(x) && x > 0);
  if (!s.section) return { erreur: ERREUR_FORME_SECTION };
  if (s.section === "contour") {
    const points = lire(s.contourSection);
    if (!points || points.length < 3) return { erreur: ERREUR_CONTOUR_SECTION };
    const motif = motifContourSection(points);
    return motif ? { erreur: motif } : { ...encombrementSection(points), section: { type: "contour", points } };
  }
  if (s.section === "round") return positifs(s.largeur) ? { largeur: s.largeur, hauteur: s.largeur, section: { type: "round" } } : { erreur: ERREUR_DIMENSIONS_SECTION };
  if (!positifs(s.largeur, hauteur)) return { erreur: ERREUR_DIMENSIONS_SECTION };
  if (s.section === "rectangle") return { largeur: s.largeur, hauteur };
  if (!positifs(s.ame, s.aile)) return { erreur: ERREUR_DIMENSIONS_SECTION };
  const motif = motifSectionI(s.largeur, hauteur, s.ame, s.aile);
  return motif ? { erreur: motif } : { largeur: s.largeur, hauteur, section: { type: "i", web: s.ame, flange: s.aile } };
}

/** Saisie d'une section enregistrée, reprise telle que saisie. */
export function saisieSection(section: StudioSection | undefined): Omit<SaisieSection, "largeur"> {
  return {
    section: section?.type ?? "rectangle", ame: section?.type === "i" ? section.web : Number.NaN, aile: section?.type === "i" ? section.flange : Number.NaN,
    contourSection: section?.type === "contour" ? section.points.map((p) => `${p.x} ${p.y}`).join("; ") : "",
  };
}

/**
 * Aperçu de la section pendant la saisie : son contour, et le motif de refus dès que tout est saisi. Null tant qu'il manque
 * une dimension ou un point : une saisie en cours n'est pas une erreur.
 */
export function apercuSection(s: SaisieSection, hauteur: number, lire: Lire): { points: StudioPoint[]; largeur: number; hauteur: number; motif: string | null } | null {
  const lue = lireSection(s, hauteur, lire);
  if (!("erreur" in lue)) {
    const l = lue.largeur / 2, h = lue.hauteur / 2;
    return { largeur: lue.largeur, hauteur: lue.hauteur, motif: null, points: lue.section ? contourSectionStructure(lue.section, lue.largeur, lue.hauteur) : [{ x: -l, y: -h }, { x: l, y: -h }, { x: l, y: h }, { x: -l, y: h }] };
  }
  if ([ERREUR_FORME_SECTION, ERREUR_DIMENSIONS_SECTION, ERREUR_CONTOUR_SECTION].includes(lue.erreur)) return null;
  const points = s.section === "contour" ? lire(s.contourSection)! : [], e = points.length ? encombrementSection(points) : { largeur: s.largeur, hauteur };
  const x0 = Math.min(...points.map((p) => p.x)), y0 = Math.min(...points.map((p) => p.y));
  return { ...e, motif: lue.erreur, points: points.map((p) => ({ x: p.x - x0 - e.largeur / 2, y: p.y - y0 - e.hauteur / 2 })) };
}
