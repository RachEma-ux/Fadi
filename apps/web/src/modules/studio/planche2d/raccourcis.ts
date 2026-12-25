/**
 * Barres et raccourcis de la planche 2D de Studio V1. Règle d'or (AGENTS.md, D-202) appliquée à Studio : chaque outil
 * du registre (`STUDIO_TOOLS`) et chaque commande de l'éditeur a sa propre icône, sa barre et un raccourci unique —
 * contrôlé par `regle-or.test.ts`. Les raccourcis des outils viennent du registre, jamais d'une seconde table.
 * Pur : ni React ni DOM.
 */
import { STUDIO_TOOLS, type StudioToolGroup } from "@parcours/atelier-model";
import { LANGUE, type Langue } from "../../../lib/i18n";

export type StudioToolEntry = (typeof STUDIO_TOOLS)[number];
export type StudioToolId = StudioToolEntry["toolId"];
export type IdCommandeEditeur =
  | "annuler" | "retablir" | "annuler-trace" | "enregistrer" | "tout-selectionner"
  | "terminer-polyligne" | "fermer-polyligne"
  | "zoom-avant" | "zoom-arriere" | "cadrer" | "plein-ecran" | "vue-3d" | "navigation-3d" | "coupe-3d"
  | "accrochage-sommets" | "accrochage-grille"
  | "accrochage-milieu" | "accrochage-centre" | "accrochage-quadrant" | "accrochage-intersection"
  | "accrochage-perpendiculaire" | "accrochage-tangente" | "accrochage-parallele" | "accrochage-proche" | "accrochage-cible-suivante"
  | "reperage-orthogonal" | "reperage-polaire" | "pas-polaire"
  | "importer-dxf" | "importer-ifc" | "importer-planche" | "modeles-externes" | "exporter-svg" | "exporter-dxf" | "exporter-ifc" | "feuille" | "dossier"
  | "exporter-obj" | "exporter-stl" | "exporter-step" | "exporter-gltf" | "exporter-blender"
  | "exporter-png" | "echanges"
  | "illustration" | "agents"
  | "outils" | "palette"
  | "exigences" | "approuver"
  | "fusionner-variantes" | "annuler-fusion";
export type GroupeCommande = "edition" | "vue" | "accrochage" | "reperage" | "visualisation" | "import" | "export" | "presentation" | "catalogue" | "exigences";
export type BarreStudio = StudioToolGroup | GroupeCommande;
export type IconeCommande =
  | "studio-undo" | "studio-redo" | "studio-cancel" | "studio-save" | "studio-select-all"
  | "studio-polyline-finish" | "studio-polyline-close"
  | "studio-zoom-in" | "studio-zoom-out" | "studio-frame" | "studio-fullscreen" | "studio-view-3d" | "studio-nav-plan" | "studio-section-plane"
  | "studio-snap-vertex" | "studio-snap-grid"
  | "studio-snap-midpoint" | "studio-snap-center" | "studio-snap-quadrant" | "studio-snap-intersection"
  | "studio-snap-perpendicular" | "studio-snap-tangent" | "studio-snap-parallel" | "studio-snap-nearest" | "studio-snap-next"
  | "studio-track-ortho" | "studio-track-polar" | "studio-track-polar-step"
  | "studio-import-dxf" | "studio-import-ifc" | "studio-import-planche" | "studio-external-models" | "studio-export-svg" | "studio-export-dxf" | "studio-export-ifc" | "studio-sheet" | "studio-dossier"
  | "studio-export-obj" | "studio-export-stl" | "studio-export-step" | "studio-export-gltf" | "studio-export-blender"
  | "studio-export-png" | "studio-exchanges"
  | "studio-illustration" | "studio-agents"
  | "studio-catalog" | "studio-palette"
  | "studio-requirements" | "studio-approve"
  | "studio-merge-variants" | "studio-merge-undo";

export interface CommandeEditeur {
  readonly id: IdCommandeEditeur;
  readonly libelleFR: string;
  /** Même format que le registre : `Ctrl+` / `Shift+` en tête, touche au format `KeyboardEvent.key`. */
  readonly raccourci: string;
  /** Raccourcis équivalents (Ctrl+Shift+Z pour rétablir). */
  readonly autres?: readonly string[];
  readonly iconeSymbolique: IconeCommande;
  readonly groupe: GroupeCommande;
  /** Indisponible en lecture seule. */
  readonly ecrit: boolean;
  /** Bascule (bouton enfoncé ou non) : accrochages. */
  readonly bascule?: boolean;
  /** Téléchargement par un lien (export) plutôt qu'une action de la page. */
  readonly telechargement?: "svg" | "dxf" | "ifc" | "obj" | "stl" | "step" | "gltf" | "blender";
  /** Le raccourci reste actif quand le focus est dans un champ de saisie. */
  readonly dansUnChamp?: boolean;
}

/** Commandes de l'éditeur : elles ne sont pas des commandes de document (aucune n'est envoyée au serveur telle quelle). */
export const COMMANDES_EDITEUR: readonly CommandeEditeur[] = Object.freeze([
  { id: "annuler", libelleFR: "Annuler", raccourci: "Ctrl+Z", iconeSymbolique: "studio-undo", groupe: "edition", ecrit: true },
  { id: "retablir", libelleFR: "Rétablir", raccourci: "Ctrl+Y", autres: ["Ctrl+Shift+Z"], iconeSymbolique: "studio-redo", groupe: "edition", ecrit: true },
  { id: "annuler-trace", libelleFR: "Annuler / Désélectionner", raccourci: "Escape", iconeSymbolique: "studio-cancel", groupe: "edition", ecrit: false },
  { id: "enregistrer", libelleFR: "Enregistrer", raccourci: "Ctrl+S", iconeSymbolique: "studio-save", groupe: "edition", ecrit: true, dansUnChamp: true },
  { id: "tout-selectionner", libelleFR: "Tout sélectionner", raccourci: "Ctrl+A", iconeSymbolique: "studio-select-all", groupe: "edition", ecrit: false },
  // Polyligne en cours : Entrée la termine ouverte, Maj+Entrée la ferme sur son premier sommet (hors des champs de saisie).
  { id: "terminer-polyligne", libelleFR: "Terminer la polyligne", raccourci: "Enter", iconeSymbolique: "studio-polyline-finish", groupe: "edition", ecrit: true },
  { id: "fermer-polyligne", libelleFR: "Fermer la polyligne", raccourci: "Shift+Enter", iconeSymbolique: "studio-polyline-close", groupe: "edition", ecrit: true },
  { id: "zoom-avant", libelleFR: "Zoom avant", raccourci: "=", autres: ["Shift+=", "+", "Shift++"], iconeSymbolique: "studio-zoom-in", groupe: "vue", ecrit: false },
  { id: "zoom-arriere", libelleFR: "Zoom arrière", raccourci: "-", iconeSymbolique: "studio-zoom-out", groupe: "vue", ecrit: false },
  { id: "cadrer", libelleFR: "Cadrer", raccourci: "Shift+Z", iconeSymbolique: "studio-frame", groupe: "vue", ecrit: false },
  { id: "plein-ecran", libelleFR: "Plein écran / Quitter", raccourci: "Ctrl+Shift+F", iconeSymbolique: "studio-fullscreen", groupe: "vue", ecrit: false },
  // F3 est réservé (recherche du navigateur) et Maj+3 dépend de la disposition du clavier : Maj+D (« 3D »).
  { id: "vue-3d", libelleFR: "Vue 3D", raccourci: "Shift+D", iconeSymbolique: "studio-view-3d", groupe: "vue", ecrit: false, bascule: true },
  // Vue 3D : navigation en plan (vue de dessus, panoramique) ou en orbite (Maj+G) ; coupe horizontale dérivée (Maj+K).
  { id: "navigation-3d", libelleFR: "Vue en plan (3D)", raccourci: "Shift+G", iconeSymbolique: "studio-nav-plan", groupe: "vue", ecrit: false, bascule: true },
  { id: "coupe-3d", libelleFR: "Coupe horizontale (3D)", raccourci: "Shift+K", iconeSymbolique: "studio-section-plane", groupe: "vue", ecrit: false, bascule: true },
  { id: "accrochage-sommets", libelleFR: "Accrocher aux sommets", raccourci: "Shift+S", iconeSymbolique: "studio-snap-vertex", groupe: "accrochage", ecrit: false, bascule: true },
  { id: "accrochage-grille", libelleFR: "Accrocher à la grille", raccourci: "F9", iconeSymbolique: "studio-snap-grid", groupe: "accrochage", ecrit: false, bascule: true },
  // Modes d'accrochage aux objets (moteur `accrochage/`), actifs quand « Accrocher aux sommets » l'est. Raccourcis Fadi
  // (aucun relevé SketchUp pour ces modes) : Maj+H (« half », milieu), Maj+Q (quadrant), Maj+J (« juste à côté », plus
  // proche) ; Maj+R, Maj+T, Maj+A et Maj+G appartenant à Rotation, Texte, Cote angulaire et Vue en plan (3D), les autres
  // modes prennent une lettre seule libre, hors des lettres d'outils SketchUp (Q reste libre) : Y (centre), X (croix :
  // intersection), N (normale : perpendiculaire), U (tangente).
  { id: "accrochage-milieu", libelleFR: "Accrocher aux milieux", raccourci: "Shift+H", iconeSymbolique: "studio-snap-midpoint", groupe: "accrochage", ecrit: false, bascule: true },
  { id: "accrochage-centre", libelleFR: "Accrocher aux centres", raccourci: "Y", iconeSymbolique: "studio-snap-center", groupe: "accrochage", ecrit: false, bascule: true },
  { id: "accrochage-quadrant", libelleFR: "Accrocher aux quadrants", raccourci: "Shift+Q", iconeSymbolique: "studio-snap-quadrant", groupe: "accrochage", ecrit: false, bascule: true },
  { id: "accrochage-intersection", libelleFR: "Accrocher aux intersections", raccourci: "X", iconeSymbolique: "studio-snap-intersection", groupe: "accrochage", ecrit: false, bascule: true },
  { id: "accrochage-perpendiculaire", libelleFR: "Accrocher en perpendiculaire", raccourci: "N", iconeSymbolique: "studio-snap-perpendicular", groupe: "accrochage", ecrit: false, bascule: true },
  { id: "accrochage-tangente", libelleFR: "Accrocher en tangente", raccourci: "U", iconeSymbolique: "studio-snap-tangent", groupe: "accrochage", ecrit: false, bascule: true },
  // Parallèle (EX-053) : Ctrl+Maj+F6, libre et non réservé (Maj+F6 est « Créer un graphisme », lot REND).
  { id: "accrochage-parallele", libelleFR: "Accrocher en parallèle", raccourci: "Ctrl+Shift+F6", iconeSymbolique: "studio-snap-parallel", groupe: "accrochage", ecrit: false, bascule: true },
  { id: "accrochage-proche", libelleFR: "Accrocher au plus proche", raccourci: "Shift+J", iconeSymbolique: "studio-snap-nearest", groupe: "accrochage", ecrit: false, bascule: true },
  // Cas ambigus (AC-004, lot G2) : plusieurs cibles à égalité (objets superposés, extrémités confondues) — la candidate
  // suivante devient le point posé, ou l'objet suivant sous le clic est désigné ; choix explicite, jamais en silence.
  // Ctrl+Maj+F1, libre et non réservé (F1 seul l'est).
  { id: "accrochage-cible-suivante", libelleFR: "Cible d’accrochage suivante", raccourci: "Ctrl+Shift+F1", iconeSymbolique: "studio-snap-next", groupe: "accrochage", ecrit: false },
  // Repérage depuis le dernier point : orthogonal (F8, comme les logiciels de DAO ; Maj tenue l'impose le temps du
  // geste), polaire (F10) et son pas 15° / 30° / 45° / 90° (Maj+Y le fait tourner).
  { id: "reperage-orthogonal", libelleFR: "Mode orthogonal", raccourci: "F8", iconeSymbolique: "studio-track-ortho", groupe: "reperage", ecrit: false, bascule: true },
  { id: "reperage-polaire", libelleFR: "Repérage polaire", raccourci: "F10", iconeSymbolique: "studio-track-polar", groupe: "reperage", ecrit: false, bascule: true },
  { id: "pas-polaire", libelleFR: "Pas polaire suivant", raccourci: "Shift+Y", iconeSymbolique: "studio-track-polar-step", groupe: "reperage", ecrit: false },
  // Rendu du modèle (lot E.5-03) : image PNG de la vue 3D, provenance incluse ; F4, libre et non réservé (F3 l'est).
  { id: "exporter-png", libelleFR: "Exporter le rendu PNG", raccourci: "F4", iconeSymbolique: "studio-export-png", groupe: "visualisation", ecrit: false },
  // Illustration depuis la vue (lot F, décision P-12) : capture du rendu du modèle, puis boîte « Illustration » ; Ctrl+Maj+F4
  // (à côté de F4, l'export du rendu), libre et non réservé. Lecture admise : un lecteur consulte les illustrations archivées.
  { id: "illustration", libelleFR: "Illustration depuis la vue", raccourci: "Ctrl+Shift+F4", iconeSymbolique: "studio-illustration", groupe: "visualisation", ecrit: false },
  // Agents (MCP, lot F) : jetons d'agent, propositions à confirmer, journal ; Ctrl+Maj+F9, libre et non réservé.
  { id: "agents", libelleFR: "Agents (MCP)", raccourci: "Ctrl+Shift+F9", iconeSymbolique: "studio-agents", groupe: "catalogue", ecrit: false },
  // Import DXF vers le brouillon (aperçu, unité, entités non prises) : Maj+U (U comme « upload »), libre et non réservé.
  { id: "importer-dxf", libelleFR: "Importer DXF", raccourci: "Shift+U", iconeSymbolique: "studio-import-dxf", groupe: "import", ecrit: true },
  // Import IFC (lot F3, TEST-028) : Maj+F9 (toutes les combinaisons Maj+lettre sont prises, Ctrl+Maj+U est « Pousser /
  // tirer la face » du lot F1 ; F9 seul est la grille), libre et non réservé. Rapport de pertes et éléments non natifs à
  // l’aperçu ; écriture du brouillon.
  { id: "importer-ifc", libelleFR: "Importer IFC", raccourci: "Shift+F9", iconeSymbolique: "studio-import-ifc", groupe: "import", ecrit: true },
  // Copie d'une Planche du compte (IP-1b) : Inser, la touche qui insère ; la série Ctrl+Maj+F1 à F12 est entièrement prise.
  // Libre et non réservée ; sans effet dans un champ de saisie, comme toute commande sans `dansUnChamp`.
  { id: "importer-planche", libelleFR: "Importer depuis la Planche", raccourci: "Insert", iconeSymbolique: "studio-import-planche", groupe: "import", ecrit: true },
  // Modèles externes (lot F3, TR-EX-066) : réception, comparaison, acceptation ou refus ; Maj+F2 (F2 est « Mettre à jour la
  // scène »), libre et non réservé. Lecture admise (un lecteur consulte la liste et le journal).
  { id: "modeles-externes", libelleFR: "Modèles externes", raccourci: "Shift+F2", iconeSymbolique: "studio-external-models", groupe: "import", ecrit: false },
  { id: "exporter-svg", libelleFR: "Exporter SVG", raccourci: "Shift+V", iconeSymbolique: "studio-export-svg", groupe: "export", ecrit: false, telechargement: "svg" },
  { id: "exporter-dxf", libelleFR: "Exporter DXF", raccourci: "Shift+X", iconeSymbolique: "studio-export-dxf", groupe: "export", ecrit: false, telechargement: "dxf" },
  // IFC4X3 des seuls objets extrudés (Maj+I : I comme IFC, libre et non réservé).
  { id: "exporter-ifc", libelleFR: "Exporter IFC", raccourci: "Shift+I", iconeSymbolique: "studio-export-ifc", groupe: "export", ecrit: false, telechargement: "ifc" },
  // Exports 3D de la révision (E.6-04), chacun son contrat : OBJ (maillage nommé), STL (facettes des solides), STEP
  // (solides exacts nommés, noyau du serveur). Toutes les combinaisons Maj+lettre sont prises : Ctrl+Maj+F7, F8 et F10,
  // libres et non réservées (F7 seul est la navigation au curseur, F10 seul est la barre de menus : les variantes
  // Ctrl+Maj restent à la page). Lecture admise : un lecteur télécharge.
  { id: "exporter-obj", libelleFR: "Exporter OBJ", raccourci: "Ctrl+Shift+F7", iconeSymbolique: "studio-export-obj", groupe: "export", ecrit: false, telechargement: "obj" },
  { id: "exporter-stl", libelleFR: "Exporter STL", raccourci: "Ctrl+Shift+F8", iconeSymbolique: "studio-export-stl", groupe: "export", ecrit: false, telechargement: "stl" },
  { id: "exporter-step", libelleFR: "Exporter STEP", raccourci: "Ctrl+Shift+F10", iconeSymbolique: "studio-export-step", groupe: "export", ecrit: false, telechargement: "step" },
  // Rendu dans Blender : glTF 2.0 (maillage nommé, matériaux tirés des apparences d'affichage, caméras des scènes) et
  // script Blender qui l'importe et prépare la scène (unités, caméra, Cycles, .blend sur demande). Ctrl+Maj+F5 (F5 seul,
  // Maj+F5 et Ctrl+F5 rechargent la page ; la variante Ctrl+Maj reste à la page) et Ctrl+Maj+B (B comme Blender), libres
  // et non réservés. Barre Visualisation, à côté du rendu PNG (ce sont des exports pour le rendu). Lecture admise : un
  // lecteur télécharge.
  { id: "exporter-gltf", libelleFR: "Exporter glTF", raccourci: "Ctrl+Shift+F5", iconeSymbolique: "studio-export-gltf", groupe: "visualisation", ecrit: false, telechargement: "gltf" },
  { id: "exporter-blender", libelleFR: "Exporter vers Blender", raccourci: "Ctrl+Shift+B", iconeSymbolique: "studio-export-blender", groupe: "visualisation", ecrit: false, telechargement: "blender" },
  // Matrice d'échanges (E.6-01 à E.6-05), en lecture seule : Q, dernière lettre seule libre (non réservée, hors des
  // lettres d'outils) ; toutes les combinaisons Maj+lettre sont prises. Lecture admise.
  { id: "echanges", libelleFR: "Matrice d’échanges", raccourci: "Q", iconeSymbolique: "studio-exchanges", groupe: "export", ecrit: false },
  // Feuille de présentation (format, échelle, cartouche) : Maj+P (P comme page) ; Ctrl+P reste l'impression du navigateur.
  { id: "feuille", libelleFR: "Feuille", raccourci: "Shift+P", iconeSymbolique: "studio-sheet", groupe: "presentation", ecrit: false },
  // Feuilles composées et dossier de conception (E.3) : Ctrl+Maj+D (D comme dossier) ; toutes les lettres Maj+… sont
  // prises et Ctrl+D (marque-page) reste au navigateur. Lecture admise : un lecteur consulte et télécharge.
  { id: "dossier", libelleFR: "Feuilles et dossier", raccourci: "Ctrl+Shift+D", iconeSymbolique: "studio-dossier", groupe: "presentation", ecrit: false },
  // Approuver (AC-010, lot G2) : la commande d'approbation d'une publication soumise, découverte par recherche comme toute
  // commande ; le serveur seul juge du droit métier (canApprove) — un concepteur sans ce droit reçoit son refus.
  // Ctrl+Maj+F11, libre et non réservé (F11 seul, plein écran, l'est). Lecture du document admise : l'approbation n'écrit pas la variante.
  { id: "approuver", libelleFR: "Approuver", raccourci: "Ctrl+Shift+F11", iconeSymbolique: "studio-approve", groupe: "presentation", ecrit: false },
  // Fusion de variantes (lot W3-D, X.1-06) : fusion à trois voies d'une variante source dans la variante affichée, conflits
  // tranchés explicitement ; « Annuler la dernière fusion » rend le document d'avant par une nouvelle révision. Ctrl+F10 et
  // Ctrl+F11 (réserve du lot ; F10 seul est le repérage polaire, F11 seul le plein écran du navigateur), libres et non
  // réservés ; barre Édition (elles écrivent une révision de la variante) : indisponibles en lecture seule.
  { id: "fusionner-variantes", libelleFR: "Fusionner une variante", raccourci: "Ctrl+F10", iconeSymbolique: "studio-merge-variants", groupe: "edition", ecrit: true },
  { id: "annuler-fusion", libelleFR: "Annuler la dernière fusion", raccourci: "Ctrl+F11", iconeSymbolique: "studio-merge-undo", groupe: "edition", ecrit: true },
  { id: "outils", libelleFR: "Outils", raccourci: "Shift+O", iconeSymbolique: "studio-catalog", groupe: "catalogue", ecrit: false },
  { id: "palette", libelleFR: "Palette de commandes", raccourci: "Ctrl+K", iconeSymbolique: "studio-palette", groupe: "catalogue", ecrit: false, dansUnChamp: true },
  // Exigences et écarts (E.1) : F comme « fiche d’exigences » (lettre seule libre et non réservée ; V appartient à la Visualisation) ; lecture admise.
  { id: "exigences", libelleFR: "Exigences et écarts", raccourci: "F", iconeSymbolique: "studio-requirements", groupe: "exigences", ecrit: false },
] as const);

/** Ordre et nom des barres, toutes rangées dans la barre « Outils de dessin ». */
export const BARRES_STUDIO: readonly { id: BarreStudio; libelleFR: string }[] = Object.freeze([
  { id: "dessin", libelleFR: "Dessin" },
  { id: "modification", libelleFR: "Modification" },
  { id: "calques", libelleFR: "Calques" },
  { id: "volume", libelleFR: "Volume" },
  { id: "volume-libre", libelleFR: "Volume libre" },
  { id: "architecture", libelleFR: "Architecture" },
  { id: "proprietes", libelleFR: "Propriétés" },
  { id: "exigences", libelleFR: "Exigences" },
  { id: "non-natifs", libelleFR: "Éléments non natifs" },
  { id: "graphismes", libelleFR: "Graphismes" },
  { id: "reperes", libelleFR: "Repères" },
  { id: "sources", libelleFR: "Sources importées" },
  { id: "batiment", libelleFR: "Bâtiment" },
  { id: "blocs", libelleFR: "Blocs" },
  { id: "contraintes", libelleFR: "Contraintes" },
  { id: "edition", libelleFR: "Édition" },
  { id: "vue", libelleFR: "Vue" },
  { id: "accrochage", libelleFR: "Accrochage" },
  { id: "reperage", libelleFR: "Repérage" },
  { id: "visualisation", libelleFR: "Visualisation" },
  { id: "import", libelleFR: "Importer" },
  { id: "export", libelleFR: "Exporter" },
  { id: "presentation", libelleFR: "Présentation" },
  { id: "catalogue", libelleFR: "Catalogue" },
]);

/**
 * Combinaisons que le navigateur se réserve (fenêtre, onglet, navigation, recherche, impression, outils de
 * développement, zoom de la page) : aucun outil ni aucune commande de l'éditeur ne les prend (`regle-or.test.ts`).
 */
export const RACCOURCIS_RESERVES: readonly string[] = Object.freeze([
  "Ctrl+N", "Ctrl+T", "Ctrl+W", "Ctrl+Shift+N", "Ctrl+Shift+T", "Ctrl+Shift+W", "Ctrl+Q", "Ctrl+Tab", "Ctrl+Shift+Tab",
  "Ctrl+L", "Ctrl+R", "Ctrl+Shift+R", "Ctrl+P", "Ctrl+F", "Ctrl+G", "Ctrl+H", "Ctrl+J", "Ctrl+D", "Ctrl+U", "Ctrl+O",
  "Ctrl+Shift+I", "Ctrl+Shift+J", "Ctrl+Shift+C", "Ctrl+Shift+Delete",
  // Outils de développement de Firefox : réseau (Ctrl+Maj+E) et console (Ctrl+Maj+K).
  "Ctrl+Shift+E", "Ctrl+Shift+K", "Ctrl+=", "Ctrl+-", "Ctrl+0",
  "F1", "F3", "F5", "F6", "F7", "F11", "F12",
]);

/** Outils « mode » (on les choisit, puis on agit sur la planche ou le formulaire) ; les autres agissent aussitôt. */
export const OUTILS_MODES: ReadonlySet<StudioToolId> = new Set<StudioToolId>([
  "studio.dessin.selection", "studio.dessin.ligne", "studio.dessin.rectangle", "studio.dessin.cercle", "studio.dessin.arc", "studio.dessin.polyligne",
  "studio.dessin.cote", "studio.dessin.deplacer", "studio.dessin.modifier", "studio.dessin.decaler",
  // Volume libre : modes de la vue 3D (poser une boîte, un prisme sur profil, déplacer un solide).
  "studio.solide.boite", "studio.solide.prisme", "studio.solide.deplacer",
  // Lot F1 : édition des faces, pivot et lien du solide sélectionné (formulaires de la vue 3D).
  "studio.solide.face-decaler", "studio.solide.face-diviser", "studio.solide.pivoter", "studio.solide.resoudre",
  // Lot F2 : booléen exact (formulaire de la vue 3D, noyau exact chargé à la demande).
  "studio.solide.booleen",
  // Lot G2 (INV-013) : cote de face 3D (formulaire de la vue 3D, solide sélectionné).
  "studio.solide.cote-face",
  // X.1-05 : surfaces libres NURBS (formulaires de la vue 3D ; épaississement par le noyau exact chargé à la demande).
  "studio.surface.nurbs", "studio.surface.modifier", "studio.surface.epaissir",
  // X.1-05 : surfaces de subdivision (formulaires de la vue 3D ; solidification par le noyau exact).
  "studio.subdivision.creer", "studio.subdivision.solidifier",
  "studio.dessin.copier", "studio.dessin.rotation", "studio.dessin.symetrie", "studio.dessin.echelle",
  "studio.dessin.cote-angulaire", "studio.dessin.texte",
  // Architecture (A.4) : poser l'axe d'un mur, désigner le mur d'une ouverture.
  "studio.architecture.mur", "studio.architecture.ouverture", "studio.architecture.echelle-acces",
  // Lot W3-B : niveaux, composants 3D et éléments structurels (formulaires du panneau « Bâtiment »).
  "studio.niveau.definir", "studio.composant.definir", "studio.composant.placer", "studio.structure.element",
]);
/** Outils du volume libre : ils agissent dans la vue 3D, qu'ils ouvrent. */
export const OUTILS_VOLUME_LIBRE: ReadonlySet<StudioToolId> = new Set<StudioToolId>([
  "studio.solide.boite", "studio.solide.prisme", "studio.solide.deplacer", "studio.solide.supprimer",
  "studio.solide.face-decaler", "studio.solide.face-diviser", "studio.solide.pivoter", "studio.solide.resoudre",
  "studio.solide.booleen", "studio.solide.cote-face",
  "studio.surface.nurbs", "studio.surface.modifier", "studio.surface.epaissir", "studio.subdivision.creer", "studio.subdivision.solidifier",
]);
/** Outils du bâtiment (lot W3-B) : leurs formulaires sont dans le panneau « Bâtiment » des propriétés. */
export const OUTILS_BATIMENT: ReadonlySet<StudioToolId> = new Set<StudioToolId>(["studio.niveau.definir", "studio.composant.definir", "studio.composant.placer", "studio.structure.element"]);
/** Outils qui posent des points sur la planche. */
export const OUTILS_TRACE: ReadonlySet<StudioToolId> = new Set<StudioToolId>(["studio.dessin.ligne", "studio.dessin.rectangle", "studio.dessin.cercle", "studio.dessin.arc", "studio.dessin.polyligne", "studio.dessin.cote", "studio.dessin.cote-angulaire", "studio.dessin.texte", "studio.architecture.mur", "studio.architecture.ouverture", "studio.architecture.echelle-acces"]);

export const outilsDeBarre = (barre: BarreStudio): StudioToolEntry[] => STUDIO_TOOLS.filter((t) => t.groupe === barre);
export const commandesDeBarre = (barre: BarreStudio): CommandeEditeur[] => COMMANDES_EDITEUR.filter((c) => c.groupe === barre);

interface Touche { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }

/** Combinaison d'un événement clavier au format du registre ; `null` pour un modificateur seul ou avec Alt. */
export function combinaison(e: Touche): string | null {
  if (["Control", "Shift", "Alt", "Meta", "AltGraph"].includes(e.key) || e.altKey) return null;
  const touche = e.key === " " ? "Space" : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  return `${e.ctrlKey || e.metaKey ? "Ctrl+" : ""}${e.shiftKey ? "Shift+" : ""}${touche}`;
}

export type CibleRaccourci = { type: "outil"; toolId: StudioToolId } | { type: "commande"; id: IdCommandeEditeur };

/** Table clavier de l'éditeur : dérivée du registre et des commandes, une combinaison n'y figure qu'une fois. */
export const TABLE_CLAVIER: ReadonlyMap<string, CibleRaccourci> = (() => {
  const table = new Map<string, CibleRaccourci>();
  const poser = (c: string, cible: CibleRaccourci) => {
    if (table.has(c)) throw new Error(`Raccourci en double : ${c}`);
    table.set(c, cible);
  };
  for (const t of STUDIO_TOOLS) poser(t.raccourci, { type: "outil", toolId: t.toolId });
  for (const c of COMMANDES_EDITEUR) for (const r of [c.raccourci, ...(c.autres ?? [])]) poser(r, { type: "commande", id: c.id });
  return table;
})();

export const cibleRaccourci = (c: string | null): CibleRaccourci | null => (c ? TABLE_CLAVIER.get(c) ?? null : null);

/** Le raccourci reste actif quand le focus est dans un champ de saisie (Enregistrer, Palette de commandes). */
export function actifDansUnChamp(c: string | null): boolean {
  const cible = cibleRaccourci(c);
  return cible?.type === "commande" && COMMANDES_EDITEUR.some((x) => x.id === cible.id && x.dansUnChamp === true);
}

const TOUCHES: Readonly<Record<Langue, Readonly<Record<string, string>>>> = {
  fr: { Shift: "Maj", Delete: "Suppr", Insert: "Inser", Space: "Espace", Escape: "Échap", Enter: "Entrée" },
  en: { Delete: "Del", Insert: "Ins", Escape: "Esc" },
};

/** Libellé affiché d'un raccourci, dans la langue de l'écran : au dictionnaire, « Entrée » seule est une entrée de réseau (« Inlet »). */
export function libelleRaccourci(r: string, langue: Langue = LANGUE): string {
  return r.split("+").map((p) => TOUCHES[langue][p] ?? p).join("+");
}

/** Valeur `aria-keyshortcuts` (WAI-ARIA : Control, Shift, Delete, Space, Escape). */
export function ariaRaccourci(r: string): string {
  return r.split("+").map((p) => (p === "Ctrl" ? "Control" : p)).join("+");
}
