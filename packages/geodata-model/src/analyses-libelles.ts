/**
 * Noms en clair des analyses, partagés par tous les écrans qui les montrent. Un identifiant technique n'est jamais affiché
 * à la place d'un nom : la porte des producteurs ferme une fiche dont la méthode ou une rubrique n'est pas nommée ici.
 */
export const NOMS_METHODES: Readonly<Record<string, string>> = {
  "terrain-altitude-zone": "Altitudes du relief dans la zone",
  "terrain-courbes-zone": "Courbes de niveau du relief qui traversent la zone",
  "terrain-pente-horn-zone": "Pente par la méthode de Horn",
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
  "relief-haute-resolution": "Relief haute résolution",
};
