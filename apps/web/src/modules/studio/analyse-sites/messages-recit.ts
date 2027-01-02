// Libellés du Récit de Studio 05 (ASP-L13b, maquette visée le 21.12.2026). Le français est la langue source ;
// l'anglais vient du dictionnaire en.json (ASP-L13c). Les valeurs {0}, {1} sont remplies par le code.
import type { MotifDiagrammeIndisponible } from "../../geodata/public/diagramme";

export const MESSAGES_RECIT = {
  titre: "Récit",
  compteVide: "0 carte sur 24",
  compteUne: "{0} carte sur 24",
  comptePlusieurs: "{0} cartes sur 24",
  vide: "Commencez par une vue.",
  texteAuteur: "Texte de l’auteur",
  importee: "Carte importée, sans référence enregistrée",
  importeeTexte: "Elle n’est ni lue dans le lecteur ni transmise au dossier. Rattachez-lui la vue courante, ou retirez-la.",
  modifier: "Modifier",
  monter: "Monter",
  descendre: "Descendre",
  retirer: "Retirer",
  rattacher: "Rattacher la vue courante",
  ajouter: "Ajouter la vue au récit",
  lire: "Lire le récit",
  vueCourante: "Vue courante : {0}, mode {1}, vue {2}.",
  sansReference: "La vue courante n’est adossée à aucune révision enregistrée. Enregistrez l’étude, ou choisissez un diagramme publié dans Vues.",
  modifierTitre: "Modifier la carte {0}",
  champTitre: "Titre",
  compteurTitre: "{0} / 180 caractères",
  compteurTexte: "{0} / 1 200 caractères",
  mode: "Mode",
  vue: "Vue",
  reference: "Référence",
  figesNote: "Mode, vue et référence viennent de la vue enregistrée. Pour en changer, ajoutez une nouvelle carte.",
  enregistrer: "Enregistrer",
  annuler: "Annuler la saisie",
  fermer: "Fermer",
  lecteur: "Récit, carte {0} sur {1}",
  precedent: "Précédent",
  suivant: "Suivant",
  acces: "Accès direct aux cartes",
  auto: "Lecture automatique, 5 s par carte",
  autoCoupee: "Lecture automatique coupée : votre système demande de réduire les animations.",
  clavier: "Clavier : flèches, Page haut, Page bas, Espace, Début, Fin. Échap ferme le lecteur et rétablit la vue de l’étude.",
  glisser: "Glissez à gauche ou à droite pour changer de carte.",
  lecture: "Relecture de la référence",
  indisponibleTitre: "Carte indisponible",
  // Libellés par défaut d'une carte sans titre d'auteur : affichés et traduits, jamais enregistrés.
  titresDefaut: {
    situation: "Situation de la zone d’étude",
    diagramme: "Diagramme GeoData publié",
    resultat: "Résultat enregistré",
  },
  genres: {
    situation: "Situation de la zone, révision {0}",
    diagramme: "Diagramme GeoData publié, révision {0}, zone révision {1}",
    resultat: "Ratio spatial enregistré, résultat révision {0}",
  },
  // ASP-L15d : faits relus d'une carte « résultat » (éditeur, puis lecteur avec la date d'enregistrement).
  faitsResultat: "Ratio spatial enregistré, résultat révision {0}, zone révision {1}",
  faitsResultatDate: "Ratio spatial enregistré, résultat révision {0}, zone révision {1}, enregistré le {2}",
  // Dossier imprimé de Livrer (maquette visée le 21.12.2026) : seules les cartes à référence y figurent.
  dossierVide: "Aucune carte dans le récit.",
  dossierImporteeUne: "{0} carte importée, sans référence enregistrée, ne figure pas au dossier.",
  dossierImporteesPlusieurs: "{0} cartes importées, sans référence enregistrée, ne figurent pas au dossier.",
  // STU-674 : références relues à l'instant de l'impression.
  dossierPerimee: "Référence périmée.",
  dossierRelu: "Références relues à l’impression, le {0} à {1}. Toutes se relisent.",
  dossierReluUne: "Références relues à l’impression, le {0} à {1}. {2} sur {3} ne se relit plus.",
  dossierReluPlusieurs: "Références relues à l’impression, le {0} à {1}. {2} sur {3} ne se relisent plus.",
  dossierNonRelu: "Les références du récit n’ont pas pu être relues. Rien n’est imprimé. Réessayez.",
  refus: {
    invalide: "Cette vue ne peut pas devenir une carte du récit.",
    sans_reference: "La vue courante n’est adossée à aucune révision enregistrée.",
    plein: "Le récit compte déjà 24 cartes.",
    doublon: "Cette vue figure déjà dans le récit avec ce mode et cette vue.",
    identifiant_pris: "Cette vue ne peut pas devenir une carte du récit.",
    introuvable: "Cette carte n’est plus dans le récit.",
    importee: "Une carte importée ne se modifie pas : rattachez-lui la vue courante.",
  },
} as const;

/** Motifs d'une référence relue ; ceux d'une mesure enregistrée (ASP-L15d) ont leurs deux variantes neutres. */
export type MotifRecit = MotifDiagrammeIndisponible | "mesure_divergente" | "mesure_absente" | "zone_hors_liste" | "autre_zone";

/** Motifs d'une référence relue indisponible ; ceux du diagramme reprennent les messages visés pour GDE-L12b. */
export const MOTIFS_RECIT: Record<MotifRecit, string> = {
  absent: "Ce diagramme n’est pas accessible avec votre compte.",
  non_publie: "Seule une révision publiée peut figurer dans une étude.",
  empreinte_divergente: "Le diagramme ne correspond plus à la révision retenue.",
  preuve_alteree: "Le diagramme ne correspond plus à la révision retenue.",
  zone_divergente: "La zone a changé depuis l’enregistrement de cette carte. Retirez-la, ou ajoutez la vue actuelle au récit.",
  actualisation_requise: "La zone a changé depuis l’enregistrement de cette carte. Retirez-la, ou ajoutez la vue actuelle au récit.",
  feuille_indisponible: "La feuille du diagramme n’est plus disponible.",
  indisponible: "Une source de cette carte n’est plus autorisée.",
  mesure_divergente: "La mesure ne correspond plus à la version retenue.",
  mesure_absente: "Cette mesure n’est pas accessible avec votre compte.",
  zone_hors_liste: "Cette zone n’est pas dans la liste lue, limitée aux plus récentes.",
  autre_zone: "Ce diagramme porte sur une autre zone que celle de l’étude. Retirez la carte, ou retenez de nouveau sa zone.",
};

/** Les mêmes motifs pour un lecteur du dossier imprimé : aucun geste à faire, aucun compte cité. */
export const MOTIFS_DOSSIER = {
  absent: "Le diagramme n’est plus accessible.",
  non_publie: "Le diagramme n’est plus publié.",
  diagramme_divergent: MOTIFS_RECIT.empreinte_divergente,
  mesure_divergente: MOTIFS_RECIT.mesure_divergente,
  zone_divergente: "La zone a changé depuis l’enregistrement de cette carte.",
  actualisation_requise: "La zone a changé depuis l’enregistrement de cette carte.",
  zone_absente: "La zone n’est plus disponible.",
  feuille_indisponible: MOTIFS_RECIT.feuille_indisponible,
  resultat_non_enregistre: "La mesure n’est plus disponible.",
  autre: MOTIFS_RECIT.indisponible,
} as const;

/** Remplit un gabarit {0}, {1}. */
export const remplir = (gabarit: string, ...valeurs: (string | number)[]) =>
  gabarit.replace(/\{(\d+)\}/g, (_m, i: string) => String(valeurs[Number(i)] ?? ""));
