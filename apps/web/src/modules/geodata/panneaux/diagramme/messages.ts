import type { RefusAxonometrie } from "../../etat/adaptateur-axonometrie";

export const NOUVELLE_EDITION_SOURCE = "Une nouvelle édition de la source est disponible.";

const refus: Record<RefusAxonometrie, string> = {
  "definition-invalide": "La définition du diagramme est invalide.",
  "lecture-indisponible": "La lecture du diagramme est indisponible.",
  "preuve-incoherente": "La preuve de lecture du diagramme est incohérente.",
  "surface-absente": "Aucun triangle de surface non nulle.",
  "geometrie-indisponible": "La géométrie 3D qualifiée est indisponible.",
  "repere-incompatible": "Le repère de la géométrie 3D est incompatible.",
};

export const MESSAGES_AXONOMETRIE = {
  apercu: "Aperçu",
  mode: "Mode de l’aperçu",
  plan: "Plan",
  axonometrie: "Axonométrie",
  navigation: "Navigation axonométrique",
  gauche: "Pivoter à gauche",
  droite: "Pivoter à droite",
  rapprocher: "Zoom avant",
  eloigner: "Zoom arrière",
  cadrer: "Cadrer",
  selectionCentre: "Sélectionner au centre",
  projection: "Projection orthographique",
  altitude: "Altitude non évaluée pour les calques planimétriques.",
  objet: "Objet sélectionné",
  chargement: "Ouverture de la vue 3D",
  refus,
  rendu: {
    webgl2: "WebGL2 est indisponible. Le plan reste affiché.",
    "contexte-perdu": "Le contexte WebGL2 a été perdu. Le plan reste affiché.",
    rendu: "La vue 3D est indisponible. Le plan reste affiché.",
  },
} as const;

export const MESSAGES_ECLATEMENT = {
  presentation: "Présentation",
  espacement: "Espacement de présentation (m)",
  eclater: "Éclater",
  rassembler: "Rassembler",
  ecarte: "Calques écartés",
  rassemble: "Calques rassemblés",
  saisieInvalide: "Saisissez un espacement positif ou nul.",
  horsCapacite: "Cet espacement dépasse la capacité de rendu de l’aperçu.",
} as const;
