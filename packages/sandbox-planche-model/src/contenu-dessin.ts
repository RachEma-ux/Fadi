/**
 * Ce que contient un dessin, en quelques nombres : sert à dire ce que devient chaque version d'une Planche avant de la
 * remplacer. « Vide » est strict : aucune géométrie, aucun composant, aucune annotation ni aucun réglage.
 */
import { modeleVide, type Modele } from "./geometrie-libre.js";
import { nombreObjets, texteCanonique } from "./versions-l7.js";

export interface ContenuDessin {
  readonly vide: boolean;
  /** Objets posés et annotations, comme le nombre montré pour un jalon. */
  readonly objets: number;
  /** Géométrie dessinée hors de tout objet. */
  readonly faces: number;
  readonly aretes: number;
}

const remplie = (v: unknown): boolean => (typeof v === "object" && v !== null ? Object.values(v).some(remplie) : v !== undefined);

export function contenuDessin(m: Modele): ContenuDessin {
  return {
    vide: !remplie(m.racine) && !remplie(m.definitions) && !remplie(m.annotations),
    objets: nombreObjets(m),
    faces: Object.keys(m.racine.faces).length,
    aretes: Object.keys(m.racine.aretes).length,
  };
}

/** Dessin jamais touché : exactement celui d'une Planche neuve (un dessin effacé ensuite ne l'est plus). */
export const dessinVierge = (m: Modele): boolean => texteCanonique(m) === texteCanonique(modeleVide());
