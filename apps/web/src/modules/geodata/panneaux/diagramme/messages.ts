import type { RefusAxonometrie } from "../../etat/adaptateur-axonometrie";
import type { MotifCalque, MotifPreparation } from "../../etat/preparer-vue-3d";

export const NOUVELLE_EDITION_SOURCE = "Une nouvelle édition de la source est disponible.";

const refus: Record<RefusAxonometrie, string> = {
  "definition-invalide": "La définition du diagramme est invalide.",
  "lecture-indisponible": "La lecture du diagramme est indisponible.",
  "preuve-incoherente": "La preuve de lecture du diagramme est incohérente.",
  "surface-absente": "Aucun triangle de surface non nulle.",
  "geometrie-indisponible": "La géométrie 3D qualifiée est indisponible.",
  "repere-incompatible": "Le repère de la géométrie 3D est incompatible.",
};

/** PLA-517 : ancienne composition montrée avec la zone telle qu'elle était. */
export const MESSAGES_EPOQUE = {
  voir: "Voir avec la zone de l’époque",
  titre: "Composition d’époque",
  revision: "Révision",
  zone: "Révision de la zone",
  enregistree: "enregistrée le",
  lecture: "Vérification des sources",
  lectureSeule: "Lecture seule : la zone est dessinée telle qu’elle était à l’enregistrement.",
  nonRepris: "Les repères et la mise en page de cette révision ne sont pas montrés.",
  nonConservee: "La forme de la zone à cette révision n’a pas été conservée.",
  indisponible: "Cette composition ne peut plus être montrée : la zone ou une de ses sources a changé d’accès ou d’édition.",
  revenir: "Revenir au diagramme",
} as const;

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
  projections: {
    axonometrie: "Projection orthographique",
    "un-point": "Vue à 1 point de fuite",
    "deux-points": "Vue à 2 points de fuite",
  },
  typeProjection: "Projection de la vue 3D",
  altitude: "Altitude non évaluée pour les calques planimétriques.",
  objet: "Objet sélectionné",
  chargement: "Ouverture de la vue 3D",
  reperes: "Repères du diagramme",
  reperesAbsents: "Repères non placés en 3D, position non évaluée sur leur calque :",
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

export const MESSAGES_EXPORT_GLB = {
  commande: "Exporter en GLB",
  menu: "Commandes du diagramme",
  echanges: "Échanges",
  revision: "Révision",
  presentation: MESSAGES_ECLATEMENT.presentation,
  axonometrie: MESSAGES_AXONOMETRIE.axonometrie,
  eclate: "Éclaté",
  espacement: MESSAGES_ECLATEMENT.espacement,
  attributions: "Attributions",
  verifier: "Vérification des droits et attributions",
  telecharger: "Télécharger le GLB",
  indisponible: MESSAGES_AXONOMETRIE.refus["geometrie-indisponible"],
  enregistrer: "Enregistrez le diagramme avant de l'exporter.",
  ouvrirAxonometrie: "Ouvrez l’axonométrie avant d’exporter.",
  ferme: "Fermer",
} as const;

const calques: Record<MotifCalque, string> = {
  masque: "Calque masqué : affichez-le ou retirez-le",
  raster: "Image ou relief : non découpé",
  filtre: "Calque filtré : retirez le filtre",
  qualification: "Calque non qualifié",
  droits: "Droits insuffisants pour le découpage",
  repere: "Système de coordonnées non pris en charge",
  vide: "Aucun objet dans ce calque",
  "hors-zone": "Aucun objet dans la zone",
};
const echecs: Record<MotifPreparation, string> = {
  calques: "Un calque ne peut pas être découpé.",
  delai: "Délai de calcul dépassé.",
  budget: "La zone ou les calques sont trop détaillés pour ce calcul.",
  feuille: "La mise en page Superposition refuse un de ces calques.",
  indisponible: "La zone, une source ou la carte n’est plus disponible.",
  conflit: "Le diagramme ou sa carte a été modifié ailleurs.",
  panne: "Le calcul n’a pas abouti.",
};
export const MESSAGES_PREPARATION = {
  titre: "Vue 3D à préparer",
  annonce: "Les calques seront découpés dans la zone, puis enregistrés dans une nouvelle révision du brouillon.",
  carte: "Le calcul se rattache à une carte neuve, ajoutée à vos cartes :",
  superposition: "La mise en page deviendra « Superposition », requise par la vue 3D.",
  blocage: "Un calque ne peut pas être découpé. Corrigez-le dans Calques, ou gardez le plan.",
  insuffisant: "La vue 3D demande au moins deux calques. Annulez le retrait ou ajoutez un calque à la carte.",
  fige: "Publication figée : enregistrez un nouveau brouillon pour préparer la vue 3D.",
  aDecouper: "Calques à découper",
  ouvrirCalques: "Ouvrir Calques",
  preparer: "Préparer la vue 3D",
  calcul: "Découpage en cours",
  reessayer: "Réessayer",
  inconnu: "Résultat inconnu : le serveur n’a pas répondu. Réessayez, rien ne sera enregistré deux fois.",
  inchange: "Le diagramme n’a pas été modifié.",
  rien: "Rien n’a été enregistré.",
  carteIncertaine: "Aucune réponse du serveur : cette carte a peut-être été créée, l’essai suivant la reprendra :",
  carteGardee: "Carte gardée pour l’essai suivant :",
  calques, echecs,
} as const;

/** GEO-100 : projection, hauteur d'œil et vue enregistrée. */
export const MESSAGES_POINT_DE_VUE = {
  titre: "Point de vue",
  projections: { axonometrie: "Axonométrie", "un-point": "1 point de fuite", "deux-points": "2 points de fuite" },
  axonometrie: "Vue en axonométrie",
  hauteur: "Hauteur de l’œil (m)",
  depuis: "Mesurée depuis le point le plus bas du diagramme. L’œil reste devant le diagramme, jamais dans un volume.",
  pivot: {
    "un-point": "La vue pivote d’un quart de tour : elle reste face au diagramme.",
    "deux-points": "Les verticales restent verticales. La vue pivote par pas de 15°.",
  },
  refus: {
    vide: "Aucune hauteur saisie.",
    illisible: "Cette hauteur ne se lit pas comme un nombre.",
    negative: "L’œil ne descend pas sous le point le plus bas du diagramme.",
    "trop-haute": "La hauteur de l’œil est limitée à 10 000 m.",
  },
  gardee: "La vue garde la hauteur de",
  plat: "Le diagramme est plat et l’œil est à son niveau : il se réduit à un trait. Saisissez une hauteur.",
  oeil: "œil à",
  direction: "direction",
  enregistrer: "Enregistrer cette vue",
  reprendre: "Reprendre la vue enregistrée",
  aucune: "Aucune vue enregistrée : le diagramme s’ouvre en axonométrie.",
  modifiee: "Vue modifiée, non enregistrée.",
  figee: "Cette révision ne se modifie pas : la vue s’enregistre dans un brouillon à jour.",
  camera: "Caméra",
  ouverture: "Axonométrie d’ouverture",
  gardeeAEnregistrer: "Vue gardée, à enregistrer avec le diagramme",
  enregistree: "Vue enregistrée avec le diagramme",
} as const;
