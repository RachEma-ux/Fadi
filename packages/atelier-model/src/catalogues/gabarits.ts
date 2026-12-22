/**
 * En-têtes des catalogues sourcés par domaine (D-180) — pur. Ce sont les colonnes que les ontologies lisent
 * (`sectionDepuisCatalogue`, `pliage`…), pas des données : un modèle vide n'en porte aucune valeur. Les gabarits du
 * dépôt (`docs/atelier/catalogues/gabarits/*.csv`) ont le même en-tête (test).
 */
export type DomaineCatalogue = "structure" | "timber" | "sheetmetal" | "mep";

export const DOMAINES_CATALOGUE: readonly DomaineCatalogue[] = ["structure", "timber", "sheetmetal", "mep"];

export const ENTETES_CATALOGUE: Readonly<Record<DomaineCatalogue, readonly string[]>> = {
  structure: ["designation", "forme", "hauteur_mm", "largeur_mm", "epaisseur_ame_mm", "epaisseur_aile_mm", "masse_kg_m", "source", "edition", "page"],
  timber: ["designation", "largeur_mm", "hauteur_mm", "essence", "classe_resistance", "type", "source", "edition", "page"],
  sheetmetal: ["materiau", "epaisseur_mm", "rayon_interieur_mm", "facteur_k", "angle_deg", "deduction_pli_mm", "source", "edition", "page"],
  mep: ["designation", "diametre_exterieur_mm", "epaisseur_mm", "diametre_nominal", "fluide", "materiau", "source", "edition", "page"],
};

/** Nom de fichier du modèle vide d'un domaine (celui des gabarits du dépôt). */
export const FICHIER_GABARIT: Readonly<Record<DomaineCatalogue, string>> = {
  structure: "profils-acier.csv", timber: "sections-bois.csv", sheetmetal: "table-pliage.csv", mep: "tubes-raccords.csv",
};

/** Modèle vide : la seule ligne d'en-tête, séparateur « ; », aucune valeur. */
export const modeleCatalogueVide = (d: DomaineCatalogue): string => `${ENTETES_CATALOGUE[d].join(";")}\n`;
