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
  numerateur: "Numérateur",
  denominateur: "Dénominateur",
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
};
