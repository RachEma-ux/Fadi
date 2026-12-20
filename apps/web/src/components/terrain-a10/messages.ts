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
      detail: "Attestation de la version numérique requise pour évaluer le relief.",
    },
    evalue: { titre: "Relief affiché", detail: null },
  },
  source: "Source",
  sourceNonAttestee: "Non attestée",
  couverture: "Couverture",
  couvertureNonEtablie: "Non établie",
  pasNatif: "Pas natif",
  pasNonAtteste: "Non attesté",
  precision: "Précision",
  precisionNonEvaluee: "Non évaluée",
  attribution: "Attribution",
  positionnementNonEvalue: "Positionnement non évalué.",
  positionnementEvalue: "Positionnement évalué.",
} as const;
