import type { AcquisitionDistante } from "./terrain/catalogue.js";

/**
 * Occupation du sol à 10 m, lue à la source par fenêtre autour d'une zone (jamais le pays entier). Même produit que la
 * grille publiée de 1,1 km ; c'est l'édition publiée dans GeoData qui ouvre ou ferme cette lecture (droits, légende,
 * retrait). L'adresse est construite d'ici, jamais reçue : elle est dans la liste fermée du service de lecture distante.
 */
export const OCCUPATION_DISTANTE = Object.freeze({
  cle: "esa-worldcover-2021-10m",
  /** Source publiée qui commande les droits, la légende et l’attribution, et le millésime qu’elle doit avoir. */
  clePubliee: "esa-worldcover-mar-occupation-sol",
  periode: "2021",
  edition: "ESA WorldCover 10 m 2021 v200, tuiles d’origine",
  produit: "ESA_WorldCover_10m_2021_v200",
  licence: "Creative Commons Attribution 4.0 International (CC BY 4.0)",
  /** Grille du producteur : 12 000 cellules par degré, alignée sur les degrés entiers ; 0 = sans donnée. */
  cellulesParDegre: 12_000,
  sansDonnee: 0,
  /** Cellules lues au plus autour d'une zone (environ 17 km de côté au Maroc) ; au-delà, la grille publiée suffit. */
  cellulesMax: 4_000_000,
  acquisition: Object.freeze({
    methode: "distant",
    hote: "esa-worldcover.s3.eu-central-1.amazonaws.com",
    modele: "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{lat}{lon}_Map.tif",
    dalles: "3deg",
    dalleReference: "N33W009",
    emprise: Object.freeze({ ouest: -180, sud: -60, est: 180, nord: 84 }),
    conditions: Object.freeze({
      texte: "CC BY 4.0 : gratuit, sans restriction d’usage, attribution demandée (lu le 25 décembre 2026). Les tuiles sans terre émergée ne sont pas publiées.",
      source: "https://esa-worldcover.org/en/data-access",
    }),
    /** Une tuile non publiée répond 404 ; un 403 est un refus de l'origine (« indisponible »), jamais une absence. */
    absenceHttp: Object.freeze([404]),
  }) satisfies AcquisitionDistante,
});

export interface FenetreOccupation { readonly col0: number; readonly lig0: number; readonly largeur: number; readonly hauteur: number }

/** Cellules de la grille du producteur qui couvrent une emprise WGS 84 (colonnes depuis 180° O, lignes depuis 90° N). */
export function fenetreOccupation([ouest, sud, est, nord]: readonly [number, number, number, number]): FenetreOccupation {
  const n = OCCUPATION_DISTANTE.cellulesParDegre;
  const col0 = Math.floor((ouest + 180) * n), lig0 = Math.floor((90 - nord) * n);
  return { col0, lig0, largeur: Math.max(1, Math.ceil((est + 180) * n) - col0), hauteur: Math.max(1, Math.ceil((90 - sud) * n) - lig0) };
}
