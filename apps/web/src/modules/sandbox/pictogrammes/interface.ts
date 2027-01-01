/**
 * Icônes de l'interface du Sandbox qui ne sont pas des entrées du registre (lot 3 : plus aucun caractère Unicode comme
 * icône) : boutons de la barre, bascules, poignées, fermetures, chevrons. Noms Tabler (`@tabler/icons`).
 */
import { clePictogramme } from "@parcours/sandbox-planche-model";

export const ICONES_INTERFACE = {
  rechercher: "search",
  plusOutils: "dots",
  fichier: "menu-2",
  deplier: "chevrons-right",
  replier: "chevrons-left",
  sousMenu: "chevron-right",
  menu: "chevron-down",
  fermer: "x",
  poignee: "grip-vertical",
  reglages: "settings",
  annuler: "arrow-back",
  retablir: "arrow-forward",
  detacher: "picture-in-picture-on",
  rattacher: "picture-in-picture-off",
  coche: "square-check",
  // Cas 2, lot 1 : pavé numérique de la Cotation au toucher.
  effacerSaisie: "backspace",
  caseVide: "square",
  actions: "dots-vertical",
  cibler: "focus-centered",
  typeGroupe: "folder",
  typeComposant: "puzzle",
  visible: "circle-dot",
  masque: "circle-dashed",
  verrou: "lock",
  // (F02, lot 2) « avant → après » des dimensions du panneau Étirer.
  vers: "arrow-narrow-right",
  // (DC-3) Comportements d'un composant dynamique.
  comportementRepeter: "columns-3",
  comportementMontrer: "eye",
  comportementClic: "hand-click",
  // Menu de la Planche (Ouvrir, Enregistrer, Partager, Exporter, Informations…).
  menuOuvrir: "folder-open",
  menuNouvelle: "file-plus",
  menuEnregistrer: "device-floppy",
  menuEnregistrerSous: "copy",
  menuRenommer: "pencil",
  menuSupprimer: "trash",
  menuPartager: "share",
  menuLienConsultation: "link",
  menuExporter: "file-export",
  menuImporter: "file-import",
  menuImporterFond: "photo-up",
  menuInformations: "info-circle",
  /** STU-213 : contours des variantes d'une étude de site reçue. */
  menuContours: "polygon",
  menuImage: "photo-down",
  menuExtensions: "puzzle",
  menuRetour: "arrow-left",
  menuHistorique: "history",
  // F19, lot 1 : Planche du compte enregistrée depuis un autre appareil (« serveur »).
  menuServeur: "cloud-download",
  // Barre d'état (pied de page façon SketchUp) : langue et périphérique en icônes, la liste s'ouvre au clic.
  langue: "world",
  peripherique: "mouse",
  // Ordre des entrées d'une barre personnelle (panneau « Personnaliser les outils »).
  monter: "arrow-up",
  descendre: "arrow-down",
  // Visite du client, depuis un lien de consultation.
  etageMonter: "stairs-up",
  etageDescendre: "stairs-down",
  // F14, lot 1 : liste « Mes scènes » (nouveau dossier, dupliquer, menu ⋯ d'une ligne).
  dossierNouveau: "folder-plus",
  dupliquer: "copy",
  ligneActions: "dots",
  // Constats du contrôle avant émission (IFC structuré, cas 4, lot C4, étape 6).
  constatOk: "circle-check",
  constatAttention: "alert-triangle",
  /** (F16, lot 1) En-tête de la rubrique BIM d'Info entité. */
  classerIfc: "box",
  // Fenêtre de feuille liée à une autre (C2, D1d).
  fenetreLiee: "link",
  fenetreRemplacements: "layers-difference",
  // Aperçu du plan de vol (cas 4, lot C2, étape P1 : maquette c2-p1b-apercu.jpg).
  volArreter: "player-stop",
  volPleinEcran: "maximize",
  /** Badge « Scène » d'un plan ajouté depuis « Mes scènes » (A16a). */
  volScene: "camera",
  volPrecedent: "player-skip-back",
  volLecture: "player-play",
  volPause: "player-pause",
  volSuivant: "player-skip-forward",
  lecteurQuitter: "x",
  lecteurPrecedent: "chevron-left",
  lecteurSuivant: "chevron-right",
  lecteurSon: "volume",
  lecteurMuet: "volume-off",
  lecteurExplorer: "rotate-3d",
  lecteurReprendre: "player-play",
  // F03, lot 1 : bouton « ↶ Point » du tracé des courbes libres au téléphone (retire le dernier point).
  retirerPoint: "arrow-back-up",
  // F12, lot 7a : ajouter une couleur à la palette d'une matière paramétrique.
  couleurAjouter: "plus",
  // F18 (revue F2 #877) : bouton « Transformation neutre » du panneau Disperser / Varier.
  transformationNeutre: "zoom-reset",
  // Étages éclatés (22 décembre 2026) : boutons « Vues » et « Étages », « Rassembler », poignées et remise en place.
  vues: "augmented-reality",
  etages: "stack-backward",
  rassembler: "arrows-minimize",
  etageAPlat: "arrows-move",
  etageEnHauteur: "arrows-move-vertical",
  etageRemettre: "rotate-2",
  ouvrirHaut: "chevron-up",
  // T12-6 : contexte du site depuis un jeu de contexte GeoData (bascule, lecture, état des couches).
  contexteCoteLibre: "ruler-measure",
  masquerBati: "eye-off",
  reafficherBati: "eye",
  contexteJeu: "stack-2",
  contexteLireJeu: "file-import",
  contexteRelireJeu: "refresh",
  couchePrete: "circle-check",
  coucheDepassement: "alert-triangle",
  coucheNonEvaluee: "circle-dashed",
  // Touches fléchées de la rangée de saisie, au toucher.
  toucheGauche: "arrow-left",
  toucheHaut: "arrow-up",
  toucheDroite: "arrow-right",
  toucheBas: "arrow-down",
  // Visite, lot 7b : points d'intérêt et textes d'étape.
  visiteSuivant: "arrow-right",
  visiteLien: "external-link",
  visiteValider: "check",
} as const;

/** (PL1-192) Icônes d'interface dessinées sur mesure (`sur-mesure/*.svg`) : ce qu'une cote mesure sur une courbe. */
export const ICONES_SUR_MESURE = { rayon: "cote-rayon", diametre: "cote-diametre" } as const satisfies Record<string, string>;

export type IconeInterface = keyof typeof ICONES_INTERFACE | keyof typeof ICONES_SUR_MESURE;

/** Clé du pictogramme d'une icône d'interface. */
export const cleIconeInterface = (nom: IconeInterface): string =>
  nom in ICONES_SUR_MESURE
    ? clePictogramme({ source: "fadi", nom: ICONES_SUR_MESURE[nom as keyof typeof ICONES_SUR_MESURE] })
    : clePictogramme({ source: "tabler", nom: ICONES_INTERFACE[nom as keyof typeof ICONES_INTERFACE] });
