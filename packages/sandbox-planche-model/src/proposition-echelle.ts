/**
 * Proposer échelle et format (C2, volet D, étape D1d : D7-F11-063, -149). Pur : ni React, ni DOM.
 *
 * Depuis l'encombrement réel (m) d'une fenêtre de vue, jusqu'à trois couples échelle de la série normalisée et format A
 * (sens de la feuille gardé) qui tiennent dans la zone de dessin, avec leur taux de remplissage. Rien n'est appliqué :
 * la personne choisit.
 */
import { CARTOUCHE, CADRE, type CompositionFeuille, dimensionsFeuille } from "./feuilles.js";
import { ECHELLES_NORMALISEES } from "./echelles.js";
import type { Feuille } from "./annotations.js";

/** Hauteur réservée sous une fenêtre à son titre, à son échelle et à ses symboles (mm papier). */
export const ZONE_TITRE_FENETRE = 22;
/** Bande réservée au-dessus du cartouche à la mire (mm papier). */
const BANDE_MIRE = 10;

export interface PropositionEchelleFormat {
  /** Dénominateur de la série normalisée. */
  readonly echelle: number;
  readonly format: Feuille["format"];
  /** Taux de remplissage de la zone de dessin (0 à 1), sur la plus contrainte des deux directions. */
  readonly remplissage: number;
}

/** Zone de dessin d'un format (mm papier) : cadre ISO 5457 moins cartouche, mire et place du titre. */
export function zoneDessin(f: Pick<Feuille, "format" | "sens">): { readonly largeur: number; readonly hauteur: number } {
  const { largeur, hauteur } = dimensionsFeuille(f);
  return { largeur: largeur - CADRE.reliure - CADRE.marge, hauteur: hauteur - 2 * CADRE.marge - 3 * CARTOUCHE.rang - BANDE_MIRE - ZONE_TITRE_FENETRE };
}

/**
 * Propositions pour une fenêtre composée (encombrement lu à son échelle actuelle) : pour chaque format, la plus grande
 * échelle de la série qui tient ; les trois mieux remplies, triées par dénominateur. Fenêtre vide ou absente : aucune.
 */
export function proposerEchelleFormat(c: CompositionFeuille, fenetre: string, sens: Feuille["sens"]): PropositionEchelleFormat[] {
  const w = c.fenetres.find((x) => x.id === fenetre);
  if (!w || w.vide || w.largeur <= 0 || w.hauteur <= 0) return [];
  // Encombrement réel (m) : mm papier × échelle / 1000.
  const lm = (w.largeur * w.echelle) / 1000;
  const hm = (w.hauteur * w.echelle) / 1000;
  const res: PropositionEchelleFormat[] = [];
  for (const format of [4, 3, 2, 1, 0] as const) {
    const z = zoneDessin({ format, sens });
    if (z.largeur <= 0 || z.hauteur <= 0) continue;
    const echelle = ECHELLES_NORMALISEES.find((e) => (lm * 1000) / e <= z.largeur + 1e-9 && (hm * 1000) / e <= z.hauteur + 1e-9);
    if (echelle === undefined) continue;
    const remplissage = Math.max((lm * 1000) / echelle / z.largeur, (hm * 1000) / echelle / z.hauteur);
    res.push({ echelle, format, remplissage: Math.round(remplissage * 100) / 100 });
  }
  return res
    .sort((a, b) => b.remplissage - a.remplissage || b.format - a.format)
    .slice(0, 3)
    .sort((a, b) => a.echelle - b.echelle || b.format - a.format);
}

/**
 * Position d'une fenêtre ramenée dans la zone de dessin du format proposé : la fenêtre garde sa place si elle y tient,
 * sinon elle est poussée vers l'intérieur (et posée à l'origine de la zone si elle est plus grande qu'elle).
 */
export function positionDansLaZone(f: Pick<Feuille, "format" | "sens">, x: number, y: number, largeur: number, hauteur: number): { readonly x: number; readonly y: number } {
  const z = zoneDessin(f);
  const borne = (v: number, min: number, etendue: number, taille: number) => (taille >= etendue ? min : Math.min(Math.max(v, min), min + etendue - taille));
  return { x: Math.round(borne(x, CADRE.reliure, z.largeur, largeur) * 10) / 10, y: Math.round(borne(y, CADRE.marge, z.hauteur, hauteur) * 10) / 10 };
}
