/**
 * Noms en clair des analyses, partagés par tous les écrans qui les montrent. Un identifiant technique n'est jamais affiché
 * à la place d'un nom : la porte des producteurs ferme une fiche dont la méthode ou une rubrique n'est pas nommée ici.
 */
export const NOMS_METHODES: Readonly<Record<string, string>> = {
  "terrain-altitude-zone": "Altitudes du relief dans la zone",
  "terrain-courbes-zone": "Courbes de niveau du relief qui traversent la zone",
  "terrain-pente-horn-zone": "Pente par la méthode de Horn",
  // X-228, analyses du territoire (fil « Brancher les fonctions déjà codées de GeoData et de la Planche »).
  "g08.surface-m2": "Surface géodésique de l'unité publiée",
  "g08.densite-km2": "Indicateur publié rapporté à la surface géodésique de l'unité",
  "g08.ratio": "Rapport de deux indicateurs publiés sur la même unité et la même période",
  "g08.evolution-pourcent": "Évolution d'un indicateur publié entre deux périodes de la même unité",
  "g16.classe-au-point": "Classe d'occupation du sol de la cellule au point",
  "g24.lecture-barometre": "Lecture d'un baromètre de prix affichés publié",
  "recensement-population-commune": "Population légale publiée par le recensement",
  "geodata.densite-km2": "Population légale divisée par la surface de la commune",
  "prix-medians-publies": "Médianes publiées par l’éditeur, reprises sans recalcul",
  "geodata.visibilite": "Ciel et surface visibles depuis le point relevé",
};

export const NOMS_RUBRIQUES: Readonly<Record<string, string>> = {
  "altitude-minimale": "Altitude minimale",
  "altitude-maximale": "Altitude maximale",
  "altitude-moyenne": "Altitude moyenne",
  "reference-verticale": "Référence verticale",
  "part-couverte": "Part de la zone couverte",
  equidistance: "Équidistance",
  niveaux: "Niveaux traversés",
  "courbe-basse": "Courbe la plus basse",
  "courbe-haute": "Courbe la plus haute",
  "pente-moyenne": "Pente moyenne",
  "pente-maximale": "Pente maximale",
  "pas-du-relief": "Pas du relief",
  // X-228, analyses du territoire.
  "surface-m2": "Surface de l'unité",
  "densite-km2": "Densité",
  ratio: "Ratio",
  "evolution-pourcent": "Évolution",
  profils: "Profils climatiques",
  utci: "Confort thermique (UTCI)",
  ilots: "Îlots de chaleur",
  "rose-des-vents": "Rose des vents",
  "zones-exposees": "Zones exposées",
  "simulation-lbm-cfd": "Simulation LBM / CFD",
  reseau: "Réseau routable",
  horaires: "Horaires des transports",
  bruit: "Bruit",
  risques: "Risques",
  "couverture-vegetale": "Couverture végétale",
  "occupation-sol": "Occupation du sol",
  barometre: "Baromètre des prix affichés",
  "ciel-visible": "Part du ciel visible",
  "aire-visible": "Surface visible au sol",
  "portee-visibilite": "Portée horizontale",
  "population-legale": "Population légale",
  "densite-population": "Densité de population",
  "prix-m2-vente": "Prix demandé au m², à la vente",
  "prix-m2-location": "Prix demandé au m², à la location",
};

/** Motifs d'une visibilité non évaluée, par code rendu par le calcul. */
export const MOTIFS_VISIBILITE: Readonly<Record<string, string>> = {
  inventaire: "Aucun inventaire unique et vérifié des obstacles à ce point.",
  preuves: "Les archives, les hauteurs ou la couverture ne sont pas attestées.",
  placement: "Position, référence verticale ou droits non vérifiés.",
  couverture: "La couverture ne suffit pas pour la portée demandée.",
  reference: "La référence du relevé ne correspond pas au point choisi.",
  relief: "Le relief mesuré contredit les données de visibilité.",
  revision: "Les preuves ont changé pendant la lecture.",
  budget: "Le relevé dépasse le budget de calcul.",
  annulation: "Lecture interrompue.",
  debit: "Trop de demandes en une minute. Choisissez le point à nouveau dans un instant.",
  indisponible: "Le service de visibilité est indisponible.",
};
