import type { CodeRefusPoteauP118 } from "@parcours/atelier-model/studio-exemples";

export const MESSAGES_EXEMPLE_STUDIO = {
  rapport: "Rapport de conversion",
  rapportHistorique: "Rapport de conversion : éléments déclarés absents ({0})",
  aucunAbsent: "Aucun élément déclaré absent.",
  nombreRefus: "Éléments refusés : {0}.",
  poteaux: "Poteaux de source",
  enregistres: "Poteaux de source enregistrés",
  sections: "Sections non évaluées",
  hauteursDeclarees: "Hauteurs déclarées (esquisse)",
  hauteursNonEvaluees: "Hauteurs non évaluées",
  refuses: "Poteaux refusés",
  materiau: "Matériau",
  nonEvalue: "Non évalué",
  source: "Source",
  modelNatif: "Modèle natif P.118",
  typePoteauSource: "Poteau de source",
  fidelitePoteauSource: "Implantation d’esquisse conservée dans la révision",
  refusAutre: "Poteau de source refusé",
} as const;

export const LIBELLES_REFUS_POTEAUX = {
  "entree-invalide": "Entrée invalide",
  "identifiant-invalide": "Identifiant invalide",
  "niveau-invalide": "Niveau invalide",
  "nature-invalide": "Nature de poteau invalide",
  "implantation-invalide": "Implantation invalide",
  "identifiant-duplique": "Identifiant dupliqué",
  "liste-invalide": "Liste de poteaux invalide",
} as const satisfies Record<CodeRefusPoteauP118, string>;
