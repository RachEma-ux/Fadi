export const MESSAGES_TERRAIN_A10 = {
  titre: "Terrain du site",
  statuts: {
    "site-non-renseigne": {
      titre: "Site non renseigné",
      detail: "Renseignez l’emplacement du projet pour évaluer son relief.",
    },
    "relief-indisponible": {
      titre: "Relief indisponible",
      detail: "Aucun terrain numérique disponible pour ce site.",
    },
    "version-numerique-non-attestee": {
      titre: "Version numérique non attestée",
      detail: "Surface du terrain non évaluée. Reçu absent ou invalide.",
    },
    evalue: { titre: "Relief affiché", detail: null },
  },
  ouvrir: "Ouvrir un document K1",
  verification: "Vérification du document K1 en cours.",
  aide: "Le serveur vérifie les droits et relit le terrain avant affichage.",
  echec: "Surface du terrain non évaluée. Maillage indisponible.",
  source: "Source",
  sourceNonAttestee: "Non attestée",
  couverture: "Couverture",
  couvertureNonEtablie: "Non établie",
  pasNatif: "Pas natif",
  pasNonAtteste: "Non attesté",
  precision: "Précision",
  precisionNonEvaluee: "Non évaluée",
  attribution: "Attribution",
  positionnementNonEvalue: "Positionnement non évalué. Aucun appui indépendant qualifié.",
  positionnementEvalue: "Positionnement évalué.",
} as const;
