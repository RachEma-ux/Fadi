/**
 * Noms en clair des analyses, partagés par tous les écrans qui les montrent. Un identifiant technique n'est jamais affiché
 * à la place d'un nom : la porte des producteurs ferme une fiche dont la méthode ou une rubrique n'est pas nommée ici.
 */
export const NOMS_METHODES: Readonly<Record<string, string>> = {
  "bati-morphologie": "Bâtiments touchés par la zone, comptés entiers et reliés par leurs contacts",
  "bati-plein-vide": "Bâtiments découpés par la zone, vide compté là où la source est déclarée complète",
  "terrain-altitude-zone": "Altitudes du relief dans la zone",
  "terrain-courbes-zone": "Courbes de niveau du relief qui traversent la zone",
  "terrain-pente-horn-zone": "Pente par la méthode de Horn",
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
  "relief-haute-resolution": "Relief haute résolution",
  "emprise-batie": "Emprise bâtie",
  "part-batie": "Part bâtie de la partie couverte",
  "surface-vide": "Surface sans bâtiment",
  "part-vide": "Part sans bâtiment de la partie couverte",
  cours: "Cours intérieures",
  "surface-cours": "Surface des cours intérieures",
  batiments: "Bâtiments touchés par la zone",
  "ensembles-batis": "Ensembles de bâtiments accolés ou isolés",
  "batiments-accoles": "Bâtiments accolés à un autre",
  "emprise-mediane": "Emprise médiane d’un bâtiment",
  "plus-grand-ensemble": "Plus grand ensemble bâti",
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
