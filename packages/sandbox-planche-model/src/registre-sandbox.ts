/**
 * Registre unique du Sandbox (lot 2 de la recommandation `Studio/Sandbox/Recommandation_Sandbox_Architecture.md`,
 * décisions du maître d'ouvrage du 20 octobre 2026) : les 86 entrées du catalogue de référence — 52 outils, 20 commandes
 * et 14 panneaux — avec, pour chacune, son identifiant, son pictogramme, sa famille, son raccourci, son emplacement par
 * défaut et sa disponibilité. Toute l'interface du Sandbox lit ce registre (barres, grille « ⋯ », « Outils ▾ »,
 * recherche, colonne de droite, barre d'actions, clavier) sans en garder de copie. Pur : ni React, ni DOM.
 *
 * Lot 2 : registre sans changement visible. Lot 3 : chaque entrée porte un **pictogramme** — icône Tabler (MIT, paquet
 * `@tabler/icons` à version figée) ou dessin sur mesure de Fadi dans le style Tabler (12 dessins validés le 20 octobre
 * 2026) —, jamais un caractère ni du texte, avec la **teinte de sa famille**. Lot 4 : **disposition par défaut proche
 * de SketchUp** (profil « Standard ») — seize outils essentiels dans la barre gauche, dans l'ordre de SketchUp, et chaque
 * panneau à un clic dans la colonne de droite, Info modèle en bas ; la sous-liste « Objets et vue » disparaît. Les
 * raccourcis restent ceux de l'interface actuelle (harmonisés au lot 6).
 *
 * Les outils sont dérivés du catalogue relevé (`OUTILS` : famille, emplacement, raccourci SketchUp) : le registre n'en
 * recopie rien et ne leur ajoute que ce que le relevé n'a pas — pictogramme et raccourci de la couche Fadi.
 */
import { OUTILS, type EmplacementOutil, type FamilleOutil } from "./catalogue-outils.js";
import { NUMEROS_MACRO } from "./numeros-macro.js";

export type NatureEntree = "outil" | "commande" | "panneau";
/** Familles des commandes (« Outils ▾ », groupe « Objets ») et des panneaux. */
export type FamilleCommandeSandbox = "objet" | "contexte" | "lien" | "navigateur" | "vue" | "debit" | "piece" | "repere" | "controle" | "dynamique" | "emplacement" | "scripts" | "niveau" | "local" | "numerotation" | "mur" | "plan" | "feuille" | "reserve" | "enveloppe" | "consultation" | "fond" | "reference" | "pdf" | "accrochage" | "dxf" | "travaux" | "balise" | "scene" | "gabarit" | "echange" | "version" | "modelisation" | "ifc" | "fabricant" | "kml" | "redressement" | "visionneuse" | "lot" | "nuage" | "telemetre" | "bibliotheque" | "elevation" | "type-mur" | "menuiserie" | "edition-mur" | "session" | "plan-de-vol" | "scene-presentation" | "agent" | "reduction-maillage" | "volume-batiment" | "murs-scan" | "conge" | "lecteur" | "publication" | "volume-compose" | "historique" | "reservation" | "metre" | "matiere" | "productivite" | "reseau" | "fabrication";
export type FamilleEntree = FamilleOutil | FamilleCommandeSandbox | "panneau";
/**
 * Emplacement par défaut : `barre` barre verticale gauche ; `grille` « ⋯ Plus d'outils » ; `menu-contextuel` clic droit ;
 * `actions` barre d'actions flottante ; `fil-ariane` fil d'Ariane d'un groupe ; `outils` « Outils ▾ » seulement ;
 * `panneau-navigateur`, `panneau-debit`, `panneau-controle` barre du panneau ; `barre-piece` bloc de la pièce ; `colonne` colonne de droite,
 * un clic par panneau ; `colonne-bas` bas de la colonne (Info modèle, comme le (i) de SketchUp). Tous les outils et
 * commandes figurent aussi dans « Outils ▾ ».
 */
export type EmplacementEntree = EmplacementOutil | "actions" | "fil-ariane" | "outils" | "panneau-navigateur" | "panneau-debit" | "panneau-controle" | "panneau-dynamique" | "panneau-emplacement" | "panneau-scripts" | "panneau-niveaux" | "panneau-variantes" | "panneau-locaux" | "panneau-numerotation" | "panneau-plan-vectoriel" | "panneau-feuilles" | "panneau-accrochage" | "panneau-metre" | "panneau-info-entite" | "panneau-reserves" | "panneau-enveloppe" | "panneau-consultations" | "panneau-fonds" | "panneau-references" | "panneau-pdf-recu" | "panneau-feuilles-dxf" | "panneau-statut-travaux" | "panneau-balises" | "panneau-scenes" | "panneau-gabarit" | "panneau-natif-image" | "panneau-versions" | "panneau-comparer" | "panneau-brouillon" | "panneau-fiche-projet" | "panneau-extrusion" | "panneau-composants-agence" | "panneau-soustraire" | "panneau-vues-mesures" | "panneau-ifc-structure" | "panneau-import-ifc" | "panneau-import-fabricant" | "panneau-import-kml" | "panneau-redressement" | "panneau-visionneuse" | "panneau-lot-echange" | "panneau-nuage" | "panneau-ombres" | "panneau-plan-de-vol" | "panneau-scene-presentation" | "panneau-publication" | "panneau-plan-decoupe" | "barre-mur" | "barre-piece" | "colonne" | "colonne-bas" | "barre-reperes";
/** `livree` : l'entrée existe dans l'interface ; `prevue` : déclarée, pas encore offerte (aucune à ce jour). */
export type DisponibiliteEntree = "livree" | "prevue";

/**
 * Teinte d'un pictogramme, d'après la famille (validée le 20 octobre 2026) : Dessin bleu, Modification rouge (solides
 * compris), Mesure ocre (annotation comprise, comme la section « Construction » de la grille), Matériau orange, Caméra
 * vert, Sélection et Objets gris-bleu (toutes les commandes), Info gris (les panneaux).
 */
export type TeintePictogramme = "dessin" | "modification" | "mesure" | "materiau" | "camera" | "objets" | "info";
/** Pictogramme : icône Tabler (`nom` = nom Tabler) ou dessin sur mesure de Fadi (`nom` = fichier sans `.svg`). */
export interface Pictogramme {
  readonly source: "tabler" | "fadi";
  readonly nom: string;
  readonly teinte: TeintePictogramme;
}
/** Clé lisible et comparable d'un pictogramme (« tabler:pointer », « fadi:pousser »), sans la teinte. */
export const clePictogramme = (p: Pick<Pictogramme, "source" | "nom">): string => `${p.source}:${p.nom}`;

const TEINTES: Readonly<Record<string, TeintePictogramme>> = {
  dessin: "dessin",
  modification: "modification",
  solide: "modification",
  mesure: "mesure",
  annotation: "mesure",
  materiau: "materiau",
  camera: "camera",
  selection: "objets",
  panneau: "info",
};
export const teinteDeFamille = (famille: FamilleEntree): TeintePictogramme => TEINTES[famille] ?? "objets";

export interface EntreeSandbox {
  readonly nature: NatureEntree;
  readonly id: string;
  readonly famille: FamilleEntree;
  /** Pictogramme affiché (lot 3) : Tabler ou sur mesure, teinté par famille. */
  readonly pictogramme: Pictogramme;
  /** Raccourci canonique (« Alt+Maj+U ») ; `null` pour un panneau (aucun raccourci à ce stade). */
  readonly raccourci: string | null;
  readonly emplacement: EmplacementEntree;
  readonly disponibilite: DisponibiliteEntree;
  /** Hors des 86 entrées du catalogue : commande ajoutée après le relevé (zoom + / −). */
  readonly horsCatalogue?: true;
}

/**
 * Pictogrammes des outils : nom Tabler, ou `fadi:<fichier>` pour un dessin sur mesure (sans équivalent Tabler :
 * Pousser/Tirer, Décalage, Suivez-moi, Rapporteur ; outils propres à Fadi : Profilé, Onglet, Coupe par profil,
 * Allonger une pièce, Aligner une face, Épaissir). Barre gauche reprise de la planche de comparaison validée.
 */
const PICTOS_OUTILS: Readonly<Record<string, string>> = {
  selection: "pointer",
  lasso: "lasso",
  gomme: "eraser",
  ligne: "pencil",
  "main-levee": "scribble",
  rectangle: "rectangle",
  "rectangle-pivote": "square-rotated",
  cercle: "circle",
  polygone: "hexagon",
  arc: "vector-bezier-arc",
  "arc-2-points": "vector-bezier-2",
  "arc-3-points": "vector-bezier-circle",
  secteur: "chart-pie",
  "courbe-bezier": "vector-bezier",
  "courbe-points": "ease-in-out-control-points",
  "modifier-courbe": "ease-in-control-point",
  "texte-3d": "badge-3d",
  profile: "fadi:profile",
  "profiles-aretes": "frame",
  mur: "wall",
  reserve: "pin",
  baie: "door",
  dalle: "stack",
  "lire-pente": "fadi:lire-pente",
  "pinceau-proprietes": "brush",
  "rendre-coplanaire": "fadi:rendre-coplanaire",
  etirer: "fadi:etirer",
  "copier-chemin": "fadi:copier-chemin",
  "projeter-face": "fadi:projeter-face",
  deformer: "fadi:deformer",
  plier: "fadi:plier",
  toiture: "fadi:toiture",
  escalier: "stairs",
  "garde-corps": "fence",
  rampe: "fadi:rampe",
  menuiserie: "fadi:menuiserie",
  "sol-plinthes": "fadi:sol-plinthes",
  "appareil-electrique": "plug",
  "tracer-cables": "plug-connected",
  "panneaux-solaires": "solar-panel",
  calage: "target-arrow",
  onglet: "fadi:onglet",
  "coupe-profil": "fadi:coupe-profil",
  "allonger-piece": "fadi:allonger",
  "aligner-face": "fadi:aligner",
  // F08, lot 0 : panneau de bois (dessin sur mesure : panneau en perspective, fil marqué).
  panneau: "fadi:panneau",
  caisson: "fadi:caisson",
  "quincaillerie-percages": "fadi:quincaillerie-percages",
  "charpente-bois": "fadi:charpente-bois",
  "assemblage-bois": "fadi:assemblage-bois",
  "facades-tiroirs": "fadi:facades-tiroirs",
  "lineaire-niche": "fadi:lineaire-niche",
  "boite-en-caisson": "fadi:boite-en-caisson",
  epaissir: "fadi:epaissir",
  interagir: "hand-click",
  "pousser-tirer": "fadi:pousser",
  deplacer: "arrows-move",
  "faire-pivoter": "rotate-3d",
  echelle: "resize",
  decalage: "fadi:decalage",
  "suivez-moi": "fadi:suivez",
  retourner: "flip-vertical",
  diviser: "divide",
  "enveloppe-exterieure": "box",
  intersection: "layers-intersect",
  union: "layers-union",
  soustraction: "layers-subtract",
  ajuster: "layers-difference",
  scinder: "slice",
  peinture: "bucket-droplet",
  "echantillon-matiere": "color-picker",
  metre: "ruler-measure",
  rapporteur: "fadi:rapporteur",
  axes: "axis-x",
  cotation: "dimensions",
  texte: "typography",
  "plan-de-coupe": "square-half",
  balise: "tag",
  orbite: "orbit",
  panoramique: "hand-move",
  zoom: "zoom-in",
  "zoom-etendu": "maximize",
  "zoom-fenetre": "zoom-in-area",
  "positionner-camera": "camera",
  "regarder-autour": "eye",
  marcher: "walk",
};

/**
 * Couche de raccourcis Fadi (écart Fadi déclaré, D-198, demande du maître d'ouvrage du 10 octobre 2026 : « chaque
 * élément doit avoir un raccourci »). Les raccourcis du catalogue sont le relevé SketchUp et restent intouchés ; un
 * outil dont le `raccourci` relevé vaut `null` reçoit ici une combinaison qui ne recouvre aucun raccourci relevé, ni
 * une touche de la Planche (G, K, Ctrl…, Maj + -), ni la frappe au champ Mesures (X et x en sont, donc Maj + X est
 * exclu) : **Maj + lettre** pour le dessin, la modification, les solides, la matière, la mesure et l'annotation ;
 * **Alt + Maj + lettre** pour les trois outils de caméra restants et les outils propres à Fadi ; **Ctrl + Maj + lettre**
 * (hors combinaisons du navigateur) une fois ces lettres épuisées (phase 1, lot 1).
 */
export const RACCOURCIS_FADI_OUTILS: Readonly<Record<string, string>> = {
  arc: "Maj+A",
  balise: "Maj+B",
  cotation: "Maj+C",
  diviser: "Maj+D",
  "enveloppe-exterieure": "Maj+E",
  "suivez-moi": "Maj+F",
  scinder: "Maj+G",
  "arc-3-points": "Maj+H",
  intersection: "Maj+I",
  ajuster: "Maj+J",
  "plan-de-coupe": "Maj+K",
  "main-levee": "Maj+L",
  "echantillon-matiere": "Maj+M",
  secteur: "Maj+N",
  rapporteur: "Maj+O",
  polygone: "Maj+P",
  "rectangle-pivote": "Maj+R",
  // Lot 6 : Maj+S passe à la recherche (comme SketchUp) ; D comme « différence », libéré par la commande Diviser.
  soustraction: "Alt+Maj+D",
  texte: "Maj+T",
  union: "Maj+U",
  retourner: "Maj+V",
  axes: "Maj+Y",
  // Lot 6 : Maj+Z passe au Zoom étendu (comme SketchUp) ; Texte 3D garde sa lettre, avec Alt.
  "texte-3d": "Alt+Maj+Z",
  "positionner-camera": "Alt+Maj+P",
  "regarder-autour": "Alt+Maj+L",
  marcher: "Alt+Maj+M",
  // Chaîne des profilés (lots L12 et L13, D-215, D-216) : outils propres à Fadi.
  profile: "Maj+Q",
  "profiles-aretes": "Alt+Maj+Q",
  // Cas 4, étape 4 : murs à épaisseur. Maj+W est le Zoom fenêtre, Maj+X commencerait une saisie : M comme « mur ».
  mur: "Ctrl+Maj+M",
  // Cas 4, lot C1, étape 2 : baies hébergées, dans la famille Bâtiment du menu par familles (Maj+B), B comme « baie ».
  baie: "Ctrl+Maj+Espace, Maj+B, B",
  // Cas 4, lot C1, étape 4a : dalle reprise de l'Atelier, dans la famille Bâtiment : F (L, prévu, est pris par la bibliothèque d'éléments ; D et S sont pris).
  dalle: "Ctrl+Maj+Espace, Maj+B, F",
  // Famille F02 « Modification » (porte Maj+Q, décision de Roch du 29 novembre 2026, point 23) : P comme « pente »,
  // R comme « rendre coplanaire » (registre des lettres : analyses/familles/portes-lettres.md).
  "lire-pente": "Ctrl+Maj+Espace, Maj+Q, P",
  "rendre-coplanaire": "Ctrl+Maj+Espace, Maj+Q, R",
  // Famille F16 BIM, lot 3 (point 78) : pinceau de propriétés dans la porte Échanges, Maj+C (C : Classer l'objet).
  "pinceau-proprietes": "Ctrl+Maj+Espace, Maj+I, Maj+C",
  etirer: "Ctrl+Maj+Espace, Maj+Q, E",
  "copier-chemin": "Ctrl+Maj+Espace, Maj+Q, C",
  "projeter-face": "Ctrl+Maj+Espace, Maj+Q, S",
  deformer: "Ctrl+Maj+Espace, Maj+Q, D",
  plier: "Ctrl+Maj+Espace, Maj+Q, L",
  // Cas 4, lot C1, étape 4b : toiture reprise de l'Atelier, O comme « toiture » (T est pris).
  toiture: "Ctrl+Maj+Espace, Maj+B, O",
  // Cas 4, lot C1, étape 4c : escalier droit repris de l'Atelier, I comme « escalier » (E et S sont pris).
  escalier: "Ctrl+Maj+Espace, Maj+B, I",
  // Famille F07, lot 1 (point 45) : garde-corps le long d'un chemin, dans la famille Bâtiment, Maj+A (règle des portes 21a).
  "garde-corps": "Ctrl+Maj+Espace, Maj+B, Maj+A",
  // Famille F07, lot 3 (point 94) : rampe par tronçons, famille Bâtiment, Maj+R (R est pris par Répéter l'étage).
  rampe: "Ctrl+Maj+Espace, Maj+B, Maj+R",
  // Famille F07, lot 5 (point 99) : menuiserie générée depuis la baie, famille Bâtiment, Maj+F (M est pris par le tableau des menuiseries).
  menuiserie: "Ctrl+Maj+Espace, Maj+B, Maj+F",
  // Famille F07, lot 6 (point 108) : sol et plinthes d'un local, famille Bâtiment, Maj+L (lettre réservée F07).
  "sol-plinthes": "Ctrl+Maj+Espace, Maj+B, Maj+L",
  // Famille F21, lot 1 (point 42, maquette f21-lot1a) : poser un appareil électrique, porte Bâtiment, Maj+E (lettres convenues avec F07).
  "appareil-electrique": "Ctrl+Maj+Espace, Maj+B, Maj+E",
  // Famille F21, lot 2 (maquette f21-lot2a, validation n° 102) : tracer les câbles, porte Bâtiment, Maj+J (lettre convenue au lot 0).
  "tracer-cables": "Ctrl+Maj+Espace, Maj+B, Maj+J",
  // Famille F21, lot 4 (maquettes f21-lot4a et f21-lot4b, validation n° 112) : panneaux solaires, porte Bâtiment, Maj+P (lettre convenue au lot 0).
  "panneaux-solaires": "Ctrl+Maj+Espace, Maj+B, Maj+P",
  // Famille F03 Surfaces libres, lots 0 et 1 (point 33 validé le 29 novembre 2026) : porte Modification (Maj+Q), registre
  // commun des lettres `analyses/familles/portes-lettres.md` : B comme « Bézier », T comme « tracé par points ».
  "courbe-bezier": "Ctrl+Maj+Espace, Maj+Q, B",
  "courbe-points": "Ctrl+Maj+Espace, Maj+Q, T",
  "modifier-courbe": "Ctrl+Maj+Espace, Maj+Q, K",
  // Cas 4, étape 7b : réserves de chantier. Un outil se tape Maj (+ Alt ou Ctrl) + lettre (la maquette disait
  // Ctrl+Alt+Maj+9, forme refusée aux outils) ; parmi les lettres libres de Ctrl+Maj, V est la seule que le navigateur
  // ne garde pas (A, O, P et Q ouvrent ou ferment une fenêtre du navigateur).
  reserve: "Ctrl+Maj+V",
  // Cas 4, lot C4, étape 1 : calage d'image. Toutes les lettres des outils sont prises ; Ctrl+Alt+Maj+F1 à F12 sont la
  // dernière famille libre du cœur (Ctrl+Alt+lettre reste aux extensions).
  calage: "Ctrl+Alt+Maj+F2",
  onglet: "Alt+Maj+O",
  "coupe-profil": "Alt+Maj+B",
  "allonger-piece": "Alt+Maj+A",
  "aligner-face": "Alt+Maj+F",
  // F08, lot 0 (maquette f08-lot0c, validée le 29.11.2026) : famille Bâtiment du menu par familles (règle 21a), 1 (G et T sont pris par l'extension « Sécurité et accessibilité »).
  panneau: "Ctrl+Maj+Espace, Maj+B, 1",
  caisson: "Ctrl+Maj+Espace, Maj+B, 3",
  "quincaillerie-percages": "Ctrl+Maj+Espace, Maj+B, 7",
  "charpente-bois": "Ctrl+Maj+Espace, Maj+B, 8",
  "assemblage-bois": "Ctrl+Maj+Espace, Maj+B, 9",
  "facades-tiroirs": "Ctrl+Maj+Espace, Maj+B, 5",
  "lineaire-niche": "Ctrl+Maj+Espace, Maj+B, 6",
  "boite-en-caisson": "Ctrl+Maj+Espace, Maj+B, 4",
  // Lot L21 (D-202) : outil propre à Fadi.
  epaissir: "Alt+Maj+J",
  // Phase 1, lot 1 : outil de l'extension « Composants dynamiques » (Interact de SketchUp n'a pas de raccourci par
  // défaut). Alt+Maj+F1…F12 restent aux extensions ajoutées ; toutes les lettres avec Maj ou Alt+Maj sont prises.
  interagir: "Ctrl+Maj+F",
};

/**
 * Lot 6 (harmonisation, recommandation §5) : raccourcis alignés sur SketchUp, prioritaires sur le relevé. Le relevé
 * garde ce qu'il a observé ; seul le registre, que lisent l'interface et le clavier, en change.
 */
export const RACCOURCIS_HARMONISES: Readonly<Record<string, string>> = {
  "zoom-etendu": "Maj+Z",
};

/** Recherche d'outil (lot 6) : Maj+S, comme SketchUp (relevé : Maj+-). Ce n'est pas une entrée du registre. */
export const RACCOURCI_RECHERCHE = "Maj+S";

/**
 * Combinaisons que le navigateur se réserve (fenêtre, onglet, outils de développement, lecture, plein écran) : aucune
 * entrée du registre ne les prend (lot 6). Ctrl+Maj+E est l'outil réseau de Firefox, F9 son mode lecture.
 */
export const RACCOURCIS_NAVIGATEUR: readonly string[] = Object.freeze([
  "Ctrl+N", "Ctrl+T", "Ctrl+W", "Ctrl+Q", "Ctrl+L", "Ctrl+R", "Ctrl+P", "Ctrl+F", "Ctrl+U", "Ctrl+O",
  "Ctrl+Maj+N", "Ctrl+Maj+T", "Ctrl+Maj+W", "Ctrl+Maj+R", "Ctrl+Maj+I", "Ctrl+Maj+J", "Ctrl+Maj+C", "Ctrl+Maj+E", "Ctrl+Maj+K", "Ctrl+Maj+S", "Ctrl+Maj+Y",
  "F1", "F3", "F5", "F6", "F7", "F9", "F10", "F11", "F12",
]);

/** Pictogramme d'une entrée : « fadi:<fichier> » désigne un dessin sur mesure, tout autre nom une icône Tabler. */
function pictogramme(nom: string, famille: FamilleEntree): Pictogramme {
  const fadi = nom.startsWith("fadi:");
  return { source: fadi ? "fadi" : "tabler", nom: fadi ? nom.slice(5) : nom, teinte: teinteDeFamille(famille) };
}

/**
 * Barre verticale gauche par défaut (lot 4, profil « Standard ») : les outils essentiels dans l'ordre de SketchUp, puis
 * « ⋯ » ; tout autre outil est dans la grille (ou au clic droit, comme Diviser).
 */
export const BARRE_GAUCHE_SANDBOX: readonly string[] = Object.freeze([
  "selection", "gomme", "ligne", "arc", "rectangle", "pousser-tirer", "decalage", "deplacer", "faire-pivoter", "echelle",
  "metre", "peinture", "orbite", "panoramique", "zoom", "zoom-etendu",
]);

/** Emplacement par défaut d'un outil : la barre gauche s'il y figure, sinon la grille (le clic droit reste le clic droit). */
function emplacementOutil(id: string, releve: EmplacementOutil): EmplacementOutil {
  if (BARRE_GAUCHE_SANDBOX.includes(id)) return "barre";
  return releve === "barre" ? "grille" : releve;
}

/** Outils d'une extension : hors du catalogue de base (comme les commandes et panneaux des extensions). */
const OUTILS_HORS_CATALOGUE: ReadonlySet<string> = new Set(["interagir"]);

const outils: EntreeSandbox[] = OUTILS.map((o) => ({
  nature: "outil",
  id: o.id,
  famille: o.famille,
  pictogramme: pictogramme(PICTOS_OUTILS[o.id] ?? "", o.famille),
  raccourci: RACCOURCIS_HARMONISES[o.id] ?? o.raccourci ?? RACCOURCIS_FADI_OUTILS[o.id] ?? null,
  emplacement: emplacementOutil(o.id, o.emplacement),
  disponibilite: "livree",
  ...(OUTILS_HORS_CATALOGUE.has(o.id) ? { horsCatalogue: true as const } : {}),
}));

const c = (id: string, famille: FamilleCommandeSandbox, picto: string, raccourci: string, emplacement: EmplacementEntree, horsCatalogue = false): EntreeSandbox => ({
  nature: "commande",
  id,
  famille,
  pictogramme: pictogramme(picto, famille),
  raccourci,
  emplacement,
  disponibilite: "livree",
  ...(horsCatalogue ? { horsCatalogue: true as const } : {}),
});

/** Commandes : elles agissent sur la sélection sans changer d'outil (groupe « Objets » d'« Outils ▾ »). */
const commandes: EntreeSandbox[] = [
  // Objets (O-1, O-3) : barre d'actions flottante, dans cet ordre.
  c("groupe", "objet", "brackets-contain", "Ctrl+G", "actions"),
  c("composant", "objet", "components", "G", "actions"),
  c("eclater", "objet", "fadi:eclater", "Ctrl+Maj+G", "actions"),
  c("rendre-unique", "objet", "fingerprint", "Alt+Maj+U", "actions"),
  // Lot 6 : la commande Diviser, doublon de l'outil Diviser, a disparu ; la barre d'actions et le clic droit lancent
  // l'outil (Maj+D), qui prend l'arête sélectionnée et demande le nombre de segments, comme SketchUp.
  c("diviser-courbe", "objet", "line-dashed", "Alt+Maj+C", "actions"),
  // Famille F05, lot 1 (point 37, 29 novembre 2026) : Filtrer la sélection, porte « Modification » (Maj+Q), touche N ;
  // dans la barre d'actions seulement quand la sélection mêle au moins deux types.
  c("filtrer-selection", "objet", "filter", "Ctrl+Maj+Espace, Maj+Q, N", "actions", true),
  c("boucle-faces", "objet", "circle-dashed", "Ctrl+Maj+Espace, Maj+Q, O", "actions", true),
  c("jeu-voisins", "objet", "arrow-narrow-right", "Ctrl+Maj+Espace, Maj+Q, Z", "actions", true),
  c("reinitialiser-echelle", "objet", "square", "Ctrl+Maj+Espace, Maj+Q, G", "actions", true),
  c("reinitialiser-inclinaison", "objet", "skew-x", "Ctrl+Maj+Espace, Maj+Q, H", "actions", true),
  // PL1-212 : V comme Coller, Maj pour « au même endroit ».
  c("coller-meme-endroit", "objet", "fadi:coller-meme-endroit", "Ctrl+Maj+Espace, Maj+Q, Maj+V", "actions", true),
  // Contexte d'édition (O-2) : fil d'Ariane.
  c("fermer", "contexte", "arrow-back-up", "Maj+Échap", "fil-ariane"),
  c("fermer-tout", "contexte", "arrow-bar-to-up", "Maj+Origine", "fil-ariane"),
  // Liens d'extrusion (O-2).
  c("detacher-lien", "lien", "unlink", "Alt+Maj+K", "outils"),
  // Famille F04, lot 1 (maquette f04-lot1c, lettre F de la porte Modification) : Finaliser le volume composé. Sa barre est la
  // barre d'état, où le recours d'une retouche refusée l'offre ; elle figure aussi dans « Outils ▾ » (groupe Objets).
  c("finaliser-volume", "volume-compose", "layers-selected", "Ctrl+Maj+Espace, Maj+Q, F", "outils", true),
  // F04.2 (revue #761) : les gestes de la liste « Opérations du volume » sont des commandes, sur la ligne courante.
  c("changer-operation-volume", "volume-compose", "switch-horizontal", "Ctrl+Maj+Espace, Maj+Q, Maj+O", "outils", true),
  c("activer-operation-volume", "volume-compose", "toggle-right", "Ctrl+Maj+Espace, Maj+Q, Maj+A", "outils", true),
  c("monter-operation-volume", "volume-compose", "arrow-bar-up", "Ctrl+Maj+Espace, Maj+Q, Maj+H", "outils", true),
  c("descendre-operation-volume", "volume-compose", "arrow-bar-down", "Ctrl+Maj+Espace, Maj+Q, Maj+B", "outils", true),
  c("annuler-recalcul-volume", "volume-compose", "calculator-off", "Ctrl+Maj+Espace, Maj+Q, Maj+C", "outils", true),
  // Navigateur (O-4).
  c("groupe-vide", "navigateur", "folder-plus", "Alt+Maj+G", "panneau-navigateur"),
  c("deplacer-vers", "navigateur", "folder-symlink", "Alt+Maj+V", "panneau-navigateur"),
  c("renommer", "navigateur", "cursor-text", "F2", "panneau-navigateur"),
  // F05.2 (revue F2 de #866, décision du coordinateur 21.12) : Remonter d'un niveau, porte Modification, lettre M
  // (registre des lettres : « M = Remonter d'un niveau, F05 lot 2 »), sans nouvelle porte (règle 21a).
  c("remonter-navigateur", "navigateur", "corner-left-up", "Ctrl+Maj+Espace, Maj+Q, M", "panneau-navigateur"),
  // Vue (O-5).
  c("isoler", "vue", "focus-2", "Alt+Maj+I", "actions"),
  c("masquer-reste", "vue", "eye-off", "Alt+Maj+R", "outils"),
  // Zoom avant / arrière par pas (lot 4) : barre d'actions flottante au toucher, clavier partout ; hors des 86 entrées.
  // Lot 6 : F8, touche libre que ni Chrome ni Firefox ne se réservent (Alt+Maj+Z passe au Texte 3D).
  c("zoom-plus", "vue", "plus", "F8", "actions", true),
  c("zoom-moins", "vue", "minus", "Alt+Maj+Y", "actions", true),
  // Liste de débit (L14) : barre du panneau Débit.
  c("liste-debit", "debit", "fadi:debit", "Alt+Maj+T", "panneau-debit"),
  c("renumeroter", "debit", "list-numbers", "Alt+Maj+N", "panneau-debit"),
  c("etiquettes", "debit", "tags", "Alt+Maj+E", "panneau-debit"),
  c("effacer-etiquettes", "debit", "tag-off", "Alt+Maj+W", "panneau-debit"),
  c("exporter-debit", "debit", "file-export", "Alt+Maj+X", "panneau-debit"),
  // F08, lot 2 (validation 101) : optimiser la découpe des panneaux, exporter les plans de coupe ; porte Mise en page.
  c("optimiser-decoupe", "debit", "chart-treemap", "Ctrl+Maj+Espace, Maj+S, O", "outils", true),
  c("exporter-plans-decoupe", "debit", "layout-board", "Ctrl+Maj+Espace, Maj+S, Maj+O", "panneau-plan-decoupe", true),
  c("plan-atelier-bois", "debit", "fadi:plan-atelier-bois", "Ctrl+Maj+Espace, Maj+S, J", "outils", true),
  c("liste-commande-bois", "debit", "fadi:liste-commande-bois", "Ctrl+Maj+Espace, Maj+S, Maj+J", "outils", true),
  // Édition d'une pièce (L17) : bloc de la pièce dans l'Info entité.
  c("piece-section", "piece", "arrows-left-right", "Alt+Maj+S", "barre-piece"),
  c("piece-rotation", "piece", "rotate", "Alt+Maj+H", "barre-piece"),
  // Chantier Axes (AX-2, décision AX-D6) : barre « Axes et repères », hors des 86 entrées du catalogue. Toutes les
  // combinaisons Alt + Maj + lettre étant prises, Alt + Maj + chiffre (touche physique) et F4 ; Placer reste l'outil
  // Axes (Maj + Y). Dessins sur mesure dans le style Tabler (trièdre étiqueté par ses flèches).
  c("choisir-repere", "repere", "fadi:repere-actif", "Alt+Maj+1", "barre-reperes", true),
  c("aligner-repere", "repere", "fadi:repere-aligner", "Alt+Maj+2", "barre-reperes", true),
  c("pivoter-repere", "repere", "fadi:repere-pivoter", "Alt+Maj+3", "barre-reperes", true),
  c("plan-de-travail", "repere", "fadi:plan-travail", "Alt+Maj+4", "barre-reperes", true),
  c("verrouiller-plan", "repere", "fadi:plan-verrou", "Alt+Maj+5", "barre-reperes", true),
  c("vue-normale-plan", "repere", "fadi:vue-normale", "Alt+Maj+6", "barre-reperes", true),
  c("repere-precedent", "repere", "fadi:repere-precedent", "Alt+Maj+7", "barre-reperes", true),
  c("repere-modele", "repere", "fadi:repere-modele", "Alt+Maj+8", "barre-reperes", true),
  c("affichage-axes", "repere", "fadi:axes-affichage", "F4", "barre-reperes", true),
  // AX-3 : repères enregistrés (le gestionnaire est le panneau « Repères », même pictogramme, partage déclaré).
  c("enregistrer-repere", "repere", "fadi:repere-enregistrer", "Alt+Maj+9", "barre-reperes", true),
  c("gerer-reperes", "repere", "fadi:reperes-liste", "Alt+Maj+0", "barre-reperes", true),
  // AX-4 : origine et axes d'un composant (édition d'objet, menu contextuel « Changer les axes »).
  c("origine-composant", "repere", "fadi:origine-composant", "Maj+F4", "barre-reperes", true),
  // Extension « Contrôle et nettoyage » (25 novembre 2026) : barre de son panneau, hors des 86 entrées du catalogue.
  c("controler", "controle", "stethoscope", "Maj+F8", "panneau-controle", true),
  c("nettoyer", "controle", "sparkles", "Maj+F2", "panneau-controle", true),
  // Cas 2 du catalogue, lot 3 (27 novembre 2026) : parcours et correction des défauts, fond DAO, volumes, pièces du permis.
  // Ctrl+Maj+F2 à F6 et F12 étaient libres (F7 à F11 sont pris par les paquets d'essai d'extensions).
  c("defaut-precedent", "controle", "player-track-prev", "Ctrl+Maj+F2", "panneau-controle", true),
  c("defaut-suivant", "controle", "player-track-next", "Ctrl+Maj+F3", "panneau-controle", true),
  c("corriger-defaut", "controle", "tool", "Ctrl+Maj+F4", "panneau-controle", true),
  c("preparer-fond-dao", "controle", "vector-triangle", "Ctrl+Maj+F5", "panneau-controle", true),
  // F06 Réparation et nettoyage, lot 1 : désigner un point pour la cote d'aplatissement du fond DAO (famille Échanges, Maj+I).
  c("designer-cote-fond-dao", "controle", "focus-centered", "Ctrl+Maj+Espace, Maj+I, H", "panneau-controle", true),
  // F22, lot 2 : contrôler le périmètre avant impression 3D.
  c("controle-impression-3d", "controle", "hexagon-3d", "Ctrl+Maj+Espace, Maj+I, Maj+D", "panneau-controle", true),
  // G21-b : contrôler la découpe laser des contours d'une couche du site (document K1), dans le panneau Contrôle.
  c("controle-decoupe-laser", "controle", "fadi:decoupe-laser", "Ctrl+Maj+Espace, Maj+I, I", "panneau-controle", true),
  // F06, lot 3 (point 67) : réparer un solide ouvert, diagnostic par motif et réparation en un pas.
  c("reparer-solide", "controle", "bandage", "Ctrl+Maj+Espace, Maj+I, O", "panneau-controle", true),
  // F06, lot 4 (point 68) : objets les plus lourds, classés par faces sans seuil.
  c("objets-lourds", "controle", "weight", "Ctrl+Maj+Espace, Maj+I, W", "panneau-controle", true),
  // F16, lot 5 (point 87) : vérifier les exigences BIM d'un ensemble importé par l'administrateur ; rien n'est corrigé.
  c("verifier-exigences-bim", "controle", "checklist", "Ctrl+Maj+Espace, Maj+I, X", "panneau-controle", true),
  c("fusionner-volumes", "controle", "box-multiple", "Ctrl+Maj+F6", "panneau-controle", true),
  c("pieces-permis", "controle", "file-certificate", "Ctrl+Maj+F12", "panneau-controle", true),
  // Extension « Composants dynamiques » (25 novembre 2026) : barre de son panneau, hors des 86 entrées du catalogue.
  c("disperser-faces", "dynamique", "chart-dots-3", "Ctrl+Maj+Espace, Maj+Q, I", "panneau-dynamique", true),
  c("varier-hasard", "dynamique", "arrows-random", "Ctrl+Maj+Espace, Maj+Q, V", "panneau-dynamique", true),
  c("ajuster-face-dynamique", "dynamique", "adjustments-alt", "Ctrl+Maj+Espace, Maj+Q, A", "panneau-dynamique", true),
  c("varier-loi", "dynamique", "math-integral", "Ctrl+Maj+Espace, Maj+Q, Y", "panneau-dynamique", true),
  c("composant-dynamique", "dynamique", "math-function", "Maj+F7", "panneau-dynamique", true),
  c("redessiner-composant", "dynamique", "refresh", "Maj+F11", "panneau-dynamique", true),
  // Extension « Emplacement » (25 novembre 2026) : barre de son panneau, hors des 86 entrées du catalogue.
  c("emplacement", "emplacement", "map-pin", "Maj+F1", "panneau-emplacement", true),
  c("nord-arete", "emplacement", "compass", "Maj+F9", "panneau-emplacement", true),
  c("afficher-nord", "emplacement", "navigation-north", "Maj+F12", "panneau-emplacement", true),
  c("point-de-base", "emplacement", "current-location", "Ctrl+Maj+B", "panneau-emplacement", true),
  // Cas 2, lot 5 (n° 110) : course solaire et masques depuis un point cliqué, barre du panneau Ombres.
  c("course-solaire", "emplacement", "sunset-2", "Ctrl+Maj+Espace, Maj+T, S", "panneau-ombres", true),
  // Famille F17 « Analyses », lots 1 et 2 (29 novembre 2026, point 34) : étude solaire en scènes, série d'images, diagramme
  // solaire 3D et sa pose dans le modèle ; famille Site du menu par familles (règle 21a, touches convenues avec F09).
  c("etude-solaire", "emplacement", "calendar-time", "Ctrl+Maj+Espace, Maj+T, E", "panneau-ombres", true),
  c("exporter-serie-soleil", "emplacement", "library-photo", "Ctrl+Maj+Espace, Maj+T, Maj+E", "panneau-scenes", true),
  c("diagramme-solaire-3d", "emplacement", "sunrise", "Ctrl+Maj+Espace, Maj+T, D", "panneau-ombres", true),
  c("poser-diagramme-solaire", "emplacement", "sun-high", "Ctrl+Maj+Espace, Maj+T, Maj+D", "panneau-ombres", true),
  // Famille F17, socle 0 et lot 3 (4 décembre 2026, validation n° 95) : heures d'ensoleillement par face et leur CSV.
  // H est à la plateforme de l'extension Site (F09) : Maj+H (heures) et Maj+X (export) sont libres sous la porte Site.
  c("heures-ensoleillement", "emplacement", "clock-hour-4", "Ctrl+Maj+Espace, Maj+T, Maj+H", "panneau-ombres", true),
  c("exporter-ensoleillement-csv", "emplacement", "file-spreadsheet", "Ctrl+Maj+Espace, Maj+T, Maj+X", "panneau-ombres", true),
  // Famille F17, lot 4 (5 décembre 2026, validation n° 105) : capturer l'ombre sur une face, série d'une journée, ombres
  // cumulées. O est à F09 : F (capturer), Maj+S (série ; S seul reste la course solaire), Maj+O (cumulées).
  c("capturer-ombre", "emplacement", "shadow", "Ctrl+Maj+Espace, Maj+T, F", "panneau-ombres", true),
  c("capturer-serie-ombres", "emplacement", "clock-play", "Ctrl+Maj+Espace, Maj+T, Maj+S", "panneau-ombres", true),
  c("ombres-cumulees", "emplacement", "brightness-half", "Ctrl+Maj+Espace, Maj+T, Maj+O", "panneau-ombres", true),
  // Famille F17, lot 5 (5 décembre 2026, validation n° 103) : ombre ajoutée sur les voisins, avant et après projet.
  // V (proposé par la feuille de route) est à l'extension Site (F09) ; Maj+N est libre sous la porte Site.
  c("ombre-voisins", "emplacement", "building-community", "Ctrl+Maj+Espace, Maj+T, Maj+N", "panneau-ombres", true),
  // Famille F17, lot 6 (5 décembre 2026, validation n° 104) : irradiation depuis un fichier météo EPW sourcé. I comme
  // « irradiation », L comme « lire » (L seul est à F09), J libre (Maj+X est le CSV du lot 3). Icônes distinctes : le
  // nuage et le tableur sont déjà pris, d'où `temperature-sun` (fichier météo) et `file-type-csv`.
  c("irradiation", "emplacement", "sun-electricity", "Ctrl+Maj+Espace, Maj+T, Maj+I", "panneau-ombres", true),
  c("lire-fichier-meteo", "emplacement", "temperature-sun", "Ctrl+Maj+Espace, Maj+T, Maj+L", "panneau-ombres", true),
  c("exporter-irradiation-csv", "emplacement", "file-type-csv", "Ctrl+Maj+Espace, Maj+T, Maj+J", "panneau-ombres", true),
  // Terrain du site depuis GeoData (cas 4, lot C3, étape 1 : D6-F8-040, D6-S-005, D6-S-009 ; point 50), porte Site
  // (Maj+T) : G comme « GeoData », A comme « altitude », N comme « NGF » (lettres inscrites au registre des portes).
  c("terrain-site", "emplacement", "mountain", "Ctrl+Maj+Espace, Maj+T, G", "outils", true),
  c("altitude-terrain", "emplacement", "chart-area-line", "Ctrl+Maj+Espace, Maj+T, A", "outils", true),
  c("grille-cotes-terrain", "emplacement", "grid-dots", "Ctrl+Maj+Espace, Maj+T, N", "outils", true),
  c("inserer-position", "emplacement", "map-pin-share", "Ctrl+Maj+Espace, Maj+T, Maj+U", "outils", true),
  c("limite-coordonnees", "emplacement", "polygon", "Ctrl+Maj+Espace, Maj+T, Maj+B", "outils", true),
  c("parcelle-fadi", "emplacement", "map-pin-down", "Ctrl+Maj+Espace, Maj+T, Maj+K", "outils", true),
  c("fusionner-leve", "emplacement", "topology-full", "Ctrl+Maj+Espace, Maj+T, Y", "outils", true),
  // F09.9 (plan visé le 21.12.2026) : contexte (voirie) lu dans GeoData autour de l'Emplacement. Maj+W, seule lettre
  // retenue parmi les libres de la porte Site (registre des portes `docs/planche/analyses/familles/portes-lettres.md`) ;
  // `map-down`, icône Tabler inutilisée jusqu'ici.
  // MODES de cette commande (décision du coordinateur, 22 décembre 2026, revue E-27 T12-6) : « Côté libre » (F09.9) et
  // « Jeu de contexte » (T12-6) sont deux modes de la même commande, choisis dans sa boîte par deux boutons atteignables
  // au clavier. Un mode n'est pas une commande : aucune entrée de registre, aucun raccourci, aucune entrée de menu propre.
  c("contexte-emplacement", "emplacement", "map-down", "Ctrl+Maj+Espace, Maj+T, Maj+W", "outils", true),
  // Extension « Scripts » (25 novembre 2026) : barre de son panneau, hors des 86 entrées du catalogue.
  c("scripts", "scripts", "code", "Maj+F3", "panneau-scripts", true),
  c("executer-script", "scripts", "player-play", "Maj+F6", "panneau-scripts", true),
  // Cas 2 du catalogue, lot 1 (27 novembre 2026) : numérotation en série, barre de son panneau, hors des 86 entrées.
  c("numerotation", "numerotation", "numbers", "Alt+F6", "panneau-numerotation", true),
  c("numeroter-serie", "numerotation", "sort-ascending-numbers", "Alt+F7", "panneau-numerotation", true),
  // Niveaux d'étage (cas 4 du catalogue, étape 1, 27 novembre 2026) : barre du panneau « Niveaux », hors des 86 entrées
  // du catalogue. Combinaisons libres : Ctrl + Maj + L et Ctrl + Maj + X (aucune n'est réservée par le navigateur),
  // Maj + F5 et Maj + F10 (dernières Maj + F libres).
  c("niveaux", "niveau", "stack-2", "Ctrl+Maj+L", "panneau-niveaux", true),
  c("ajouter-niveau", "niveau", "stack-push", "Maj+F5", "panneau-niveaux", true),
  c("travailler-niveau", "niveau", "stack-front", "Maj+F10", "panneau-niveaux", true),
  c("rattacher-niveau", "niveau", "layers-linked", "Ctrl+Maj+X", "panneau-niveaux", true),
  c("supprimer-niveau", "niveau", "stack-pop", "Ctrl+F2", "panneau-niveaux", true),
  // Cas 4, lot C1, étape 1a (D4-F5-002) : sélecteur d'étage posé dans la vue (isole l'étage, coupe à la hauteur de plan).
  c("etage", "niveau", "stack-middle", "Ctrl+Maj+Espace, Maj+B, E", "outils", true),
  // Lot C1, étape 1c (D4-F5-117) : étages répétés liés à un étage courant.
  c("repeter-etage", "niveau", "copy-plus", "Ctrl+Maj+Espace, Maj+B, R", "panneau-niveaux", true),
  c("retablir-exceptions", "niveau", "restore", "Ctrl+Maj+Espace, Maj+B, X", "panneau-niveaux", true),
  c("detacher-etage", "niveau", "link-minus", "Ctrl+Maj+Espace, Maj+B, D", "panneau-niveaux", true),
  // Lot C1, étape 1c, deuxième partie (D4-F23-046) : altitude variable (arase relevée par zone, raccord au niveau neuf).
  c("altitude-variable", "niveau", "ripple", "Ctrl+Maj+Espace, Maj+B, A", "panneau-niveaux", true),
  // Lot C1, étape 5 (D3-F3-027) : variantes nommées de toute la Planche (panneau et sélecteur posé dans la vue) ; recopier un
  // objet de la base dans la variante active.
  c("variantes", "niveau", "arrows-split-2", "Ctrl+Maj+Espace, Maj+B, Maj+V", "outils", true),
  c("recopier-variante", "niveau", "copy-check", "Ctrl+Maj+Espace, Maj+B, Maj+C", "panneau-variantes", true),
  c("nouvelle-variante", "niveau", "circle-plus", "Ctrl+Maj+Espace, Maj+B, Maj+N", "panneau-variantes", true),
  c("comparer-variantes", "niveau", "layout-columns", "Ctrl+Maj+Espace, Maj+B, Maj+Q", "panneau-variantes", true),
  c("retenir-variante", "niveau", "arrow-merge", "Ctrl+Maj+Espace, Maj+B, Maj+T", "panneau-variantes", true),
  c("supprimer-variante", "niveau", "square-x", "Ctrl+Maj+Espace, Maj+B, Maj+X", "panneau-variantes", true),
  c("locaux", "local", "layout-board-split", "Ctrl+Maj+U", "panneau-locaux", true),
  c("trouver-pieces", "local", "fadi:trouver-pieces", "Ctrl+Maj+Espace, Maj+B, Maj+7", "panneau-locaux", true),
  c("creer-local", "local", "square-plus", "Ctrl+Maj+D", "panneau-locaux", true),
  c("supprimer-local", "local", "square-minus", "Ctrl+F3", "panneau-locaux", true),
  // Famille F17, lot 7 (validation 107, maquettes f17-lot7) : zones thermiques dans le panneau Locaux, porte Bâtiment
  // (Maj+B, Maj+Z ; Z va aux Métrés de F11) ; export vers la simulation énergétique (gbXML), porte Échanges (Maj+I, E).
  c("zones-thermiques", "local", "layout-grid-add", "Ctrl+Maj+Espace, Maj+B, Maj+Z", "panneau-locaux", true),
  c("exporter-energie", "local", "file-code", "Ctrl+Maj+Espace, Maj+I, E", "panneau-locaux", true),
  c("surfaces-regles", "local", "file-analytics", "Ctrl+Maj+Espace, Maj+B, Maj+S", "panneau-locaux", true),
  c("unite-de-vie", "local", "home-move", "Ctrl+Maj+Espace, Maj+B, 0", "panneau-locaux", true),
  c("cheminement-accessible", "local", "route-square-2", "Ctrl+Maj+Espace, Maj+B, Maj+0", "panneau-locaux", true),
  c("hauteurs-libres", "local", "arrows-move-vertical", "Ctrl+Maj+Espace, Maj+B, Maj+W", "panneau-locaux", true),
  c("fiche-programme", "local", "clipboard-data", "Ctrl+Maj+Espace, Maj+B, Maj+B", "panneau-locaux", true),
  c("confronter-surfaces", "local", "report-search", "Ctrl+Maj+Espace, Maj+B, Maj+D", "panneau-locaux", true),
  c("plan-surfaces", "local", "map-search", "Ctrl+Maj+Espace, Maj+B, Maj+K", "panneau-locaux", true),
  c("attestation-surfaces", "local", "signature", "Ctrl+Maj+Espace, Maj+B, Maj+I", "panneau-locaux", true),
  // Murs à épaisseur (cas 4, étape 4) : depuis la barre d'options de l'outil Mur.
  c("murs-depuis-aretes", "mur", "border-outer", "Ctrl+Maj+H", "barre-mur", true),
  // Plan vectoriel (cas 4, étape 5) : projection 2D, export SVG, motifs de hachure ; fonction du noyau.
  c("plan-vectoriel", "plan", "background", "Ctrl+F7", "panneau-plan-vectoriel", true),
  c("exporter-plan-svg", "plan", "file-vector", "Ctrl+F8", "panneau-plan-vectoriel", true),
  c("exporter-facades-communes", "plan", "panorama-horizontal", "Ctrl+Maj+Espace, Maj+S, F", "panneau-plan-vectoriel", true),
  c("poser-facades-feuille", "plan", "fadi:facades-feuille", "Ctrl+Maj+Espace, Maj+S, Maj+F", "panneau-plan-vectoriel", true),
  c("rafraichir-plan", "plan", "reload", "Ctrl+F1", "panneau-plan-vectoriel", true),
  c("motifs-hachure", "plan", "texture", "Ctrl+F9", "panneau-plan-vectoriel", true),
  c("nouveau-motif", "plan", "row-insert-bottom", "Ctrl+F10", "panneau-plan-vectoriel", true),
  c("importer-motif", "plan", "file-import", "Ctrl+F11", "panneau-plan-vectoriel", true),
  c("supprimer-motif", "plan", "row-remove", "Ctrl+F12", "panneau-plan-vectoriel", true),
  // Feuilles (cas 4, étape 6) : feuilles ISO, fenêtres de vue, PDF vectoriel ; ouvert depuis le panneau Plan vectoriel.
  c("feuilles", "feuille", "files", "Ctrl+Alt+Maj+1", "panneau-plan-vectoriel", true),
  c("fiche-objet", "feuille", "fadi:fiche-objet", "Ctrl+Maj+Espace, Maj+S, I", "panneau-feuilles", true),
  c("habiller-feuille", "feuille", "fadi:habiller-feuille", "Ctrl+Maj+Espace, Maj+S, H", "panneau-feuilles", true),
  c("nouvelle-feuille", "feuille", "file-plus", "Ctrl+Alt+Maj+2", "panneau-feuilles", true),
  c("supprimer-feuille", "feuille", "file-minus", "Ctrl+Alt+Maj+3", "panneau-feuilles", true),
  c("ajouter-fenetre", "feuille", "browser-plus", "Ctrl+Alt+Maj+4", "panneau-feuilles", true),
  c("supprimer-fenetre", "feuille", "browser-x", "Ctrl+Alt+Maj+5", "panneau-feuilles", true),
  c("exporter-feuille-pdf", "feuille", "file-type-pdf", "Ctrl+Alt+Maj+6", "panneau-feuilles", true),
  c("exporter-jeu-pdf", "feuille", "file-stack", "Ctrl+Alt+Maj+7", "panneau-feuilles", true),
  // Sorties de la feuille (C2, volet D, D2 : D7-F11-010, -144, -148), famille « Matières et rendu » (Maj+M), point 66.
  c("exporter-feuille-svg", "feuille", "file-type-svg", "Ctrl+Maj+Espace, Maj+M, X", "panneau-feuilles", true),
  c("exporter-feuille-html", "feuille", "world-off", "Ctrl+Maj+Espace, Maj+M, H", "panneau-feuilles", true),
  c("controler-lisibilite", "feuille", "zoom-check", "Ctrl+Maj+Espace, Maj+M, T", "panneau-feuilles", true),
  c("imprimer-feuille", "feuille", "printer", "Ctrl+Maj+Espace, Maj+M, K", "panneau-feuilles", true),
  c("echelle-vraie", "feuille", "device-desktop-check", "Ctrl+Maj+Espace, Maj+M, W", "panneau-feuilles", true),
  c("proposer-echelle-format", "feuille", "scale-outline", "Ctrl+Maj+Espace, Maj+M, Maj+E", "panneau-feuilles", true),
  c("lier-fenetres", "feuille", "arrows-right-left", "Ctrl+Maj+Espace, Maj+M, Maj+A", "panneau-feuilles", true),
  // Vues dérivées (C2, volet D, D3b : D7-F11-060), point 69 : extraire un détail lié d'une coupe ou d'un plan d'étage.
  c("extraire-detail", "feuille", "zoom-scan", "Ctrl+Maj+Espace, Maj+M, C", "panneau-feuilles", true),
  c("profil-en-long", "feuille", "chart-line", "Ctrl+Maj+Espace, Maj+M, N", "panneau-feuilles", true),
  c("coter-fenetre", "feuille", "viewport-wide", "Ctrl+Maj+Espace, Maj+M, Maj+D", "panneau-feuilles", true),
  c("coter-niveaux", "feuille", "line-height", "Ctrl+Maj+Espace, Maj+M, Q", "panneau-feuilles", true),
  c("cote-controle", "feuille", "clipboard-check", "Ctrl+Maj+Espace, Maj+M, Maj+K", "panneau-feuilles", true),
  // Repérage sur la feuille (C2, volet D, D4c), point 70 : points coordonnés, notes repérées, surfaces hachurées, symboles 2D.
  c("points-coordonnes", "feuille", "map-pin-pin", "Ctrl+Maj+Espace, Maj+M, Y", "panneau-feuilles", true),
  c("noter-objet", "feuille", "note", "Ctrl+Maj+Espace, Maj+M, Z", "panneau-feuilles", true),
  c("surface-hachuree", "feuille", "hexagons", "Ctrl+Maj+Espace, Maj+M, Maj+H", "panneau-feuilles", true),
  c("poser-symbole", "feuille", "trees", "Ctrl+Maj+Espace, Maj+M, Maj+S", "panneau-feuilles", true),
  // Présentation (C2, volet D, D5) : trio axonométrie, dessus et coupe sur la feuille vide ; jeu de trois feuilles coché.
  c("installer-trio", "feuille", "layout-cards", "Ctrl+Maj+Espace, Maj+M, I", "panneau-feuilles", true),
  c("preparer-jeu-trio", "feuille", "stack-forward", "Ctrl+Maj+Espace, Maj+M, P", "panneau-feuilles", true),
  // Réserves de chantier (cas 4, étape 7b) : panneau hors colonne (Outils ▾ et raccourci), outil Réserve (Ctrl+Maj+V).
  c("reserves", "reserve", "clipboard-list", "Ctrl+Alt+Maj+8", "outils", true),
  c("lever-reserve", "reserve", "circle-check", "Ctrl+Alt+1", "panneau-reserves", true),
  c("supprimer-reserve", "reserve", "trash-x", "Ctrl+Alt+2", "panneau-reserves", true),
  // Contrôle de l'enveloppe (cas 4, étape 7c) : panneau hors colonne (Outils ▾ et raccourci), désigner l'enveloppe,
  // basculer le contrôle, ajouter / supprimer une règle de hauteur (seuils saisis avec leur source).
  c("enveloppe", "enveloppe", "home-shield", "Ctrl+Alt+Maj+0", "outils", true),
  c("definir-enveloppe", "enveloppe", "square-check", "Ctrl+Alt+3", "panneau-enveloppe", true),
  c("controler-enveloppe", "enveloppe", "shield-check", "Ctrl+Alt+4", "panneau-enveloppe", true),
  c("ajouter-regle-hauteur", "enveloppe", "playlist-add", "Ctrl+Alt+5", "panneau-enveloppe", true),
  c("supprimer-regle-hauteur", "enveloppe", "playlist-x", "Ctrl+Alt+6", "panneau-enveloppe", true),
  // Liens de consultation (cas 4, étape 7d) : copie figée en lecture seule, ouvrable sans compte ; panneau ouvert par
  // Fichier ▸ Partager un lien, Outils ▾ et son raccourci ; créer, copier et révoquer un lien.
  c("partager-lien", "consultation", "link", "Ctrl+Alt+7", "outils", true),
  c("creer-lien", "consultation", "link-plus", "Ctrl+Alt+Maj+9", "panneau-consultations", true),
  c("copier-lien", "consultation", "copy", "Ctrl+Alt+9", "panneau-consultations", true),
  c("revoquer-lien", "consultation", "link-off", "Ctrl+Alt+8", "panneau-consultations", true),
  // Fonds calés (cas 4, lot C4, étape 1) : panneau hors colonne (Fichier ▸ Importer un fond, Outils ▾ et raccourci),
  // outil Calage (Ctrl+Alt+Maj+F2) ; Ctrl+Alt+Maj+F1 à F12, dernière famille libre du cœur.
  c("fonds", "fond", "photo", "Ctrl+Alt+Maj+F1", "outils", true),
  c("importer-fond", "fond", "photo-plus", "Ctrl+Alt+Maj+F3", "panneau-fonds", true),
  c("caler-fond", "fond", "ruler-measure-2", "Ctrl+Alt+Maj+F4", "panneau-fonds", true),
  c("verrouiller-fond", "fond", "lock-square", "Ctrl+Alt+Maj+F5", "panneau-fonds", true),
  c("supprimer-point-calage", "fond", "point-off", "Ctrl+Alt+Maj+F6", "panneau-fonds", true),
  c("supprimer-fond", "fond", "photo-x", "Ctrl+Alt+Maj+F7", "panneau-fonds", true),
  // Lot C4, étape 2 : fiche de calage du projet et orthophoto posée d'après son fichier de calage d'image (F8 à F12 ;
  // Ctrl+Alt+Maj+F est alors épuisée ; Alt+F6 à F12 et Ctrl+Maj+F1 à F12 sont pris ou réservés : Alt+F3 pour Ignorer,
  // Alt+F2 pour Poser ; certains bureaux Linux gardent Alt+F2, la commande reste dans le panneau et la liste Outils).
  c("exporter-fiche", "fond", "file-description", "Ctrl+Alt+Maj+F8", "panneau-fonds", true),
  c("importer-fiche", "fond", "file-search", "Ctrl+Alt+Maj+F9", "panneau-fonds", true),
  c("importer-orthophoto", "fond", "map-2", "Ctrl+Alt+Maj+F10", "panneau-fonds", true),
  c("exporter-calage-fond", "fond", "grid-scan", "Ctrl+Alt+Maj+F11", "panneau-fonds", true),
  c("appliquer-fiche", "fond", "file-check", "Ctrl+Alt+Maj+F12", "panneau-fonds", true),
  c("ignorer-fiche", "fond", "file-x", "Alt+F3", "panneau-fonds", true),
  c("poser-orthophoto", "fond", "map-check", "Alt+F2", "panneau-fonds", true),
  // Lot C4, étape 3 : références verrouillées et contrôle de récolement ; raccourcis en deux temps (décision du maître
  // d'ouvrage du 27 novembre 2026 : Ctrl+Maj+Espace, puis une touche).
  c("references", "reference", "box-model-2", "Ctrl+Maj+Espace, R", "outils", true),
  c("charger-reference", "reference", "file-3d", "Ctrl+Maj+Espace, C", "panneau-references", true),
  c("recharger-reference", "reference", "refresh-dot", "Ctrl+Maj+Espace, Maj+C", "panneau-references", true),
  c("verrouiller-reference", "reference", "lock-cog", "Ctrl+Maj+Espace, L", "panneau-references", true),
  c("afficher-reference", "reference", "eye-table", "Ctrl+Maj+Espace, M", "panneau-references", true),
  c("controler-recolement", "reference", "radar-2", "Ctrl+Maj+Espace, K", "panneau-references", true),
  c("supprimer-reference", "reference", "box-off", "Ctrl+Maj+Espace, S", "panneau-references", true),
  // Cas 4, C5 groupe 1 (056, revue Codex de #836) : écarts pour le visa et pièce de visa, porte Échanges (Maj+I, J et Q).
  c("reperer-ecarts-visa", "reference", "viewfinder", "Ctrl+Maj+Espace, Maj+I, J", "panneau-references", true),
  c("piece-visa", "reference", "certificate", "Ctrl+Maj+Espace, Maj+I, Q", "panneau-references", true),
  // Lot C4, étape 4 : PDF reçu (page vectorielle en arêtes, échelle proposée puis confirmée, page scannée en fond).
  c("pdf-recu", "pdf", "file-arrow-right", "Ctrl+Maj+Espace, P", "outils", true),
  c("ouvrir-pdf", "pdf", "file-upload", "Ctrl+Maj+Espace, Maj+P", "panneau-pdf-recu", true),
  c("mesurer-pdf", "pdf", "ruler", "Ctrl+Maj+Espace, E", "panneau-pdf-recu", true),
  c("barre-echelle-pdf", "pdf", "arrows-horizontal", "Ctrl+Maj+Espace, B", "panneau-pdf-recu", true),
  c("confirmer-echelle-pdf", "pdf", "checks", "Ctrl+Maj+Espace, Maj+E", "panneau-pdf-recu", true),
  c("inserer-pdf", "pdf", "arrow-autofit-content", "Ctrl+Maj+Espace, I", "panneau-pdf-recu", true),
  c("poser-fond-pdf", "pdf", "photo-scan", "Ctrl+Maj+Espace, F", "panneau-pdf-recu", true),
  // Lot C4, étape 5 : feuilles en DXF (un fichier par feuille, calques normalisés) et statut des travaux (SIA 400).
  c("feuilles-dxf", "dxf", "vector", "Ctrl+Maj+Espace, D", "outils", true),
  c("exporter-dxf", "dxf", "file-download", "Ctrl+Maj+Espace, Maj+D", "panneau-feuilles-dxf", true),
  c("statut-travaux", "travaux", "home-cog", "Ctrl+Maj+Espace, T", "outils", true),
  c("statut-existant", "travaux", "home-check", "Ctrl+Maj+Espace, X", "panneau-statut-travaux", true),
  c("statut-a-demolir", "travaux", "home-x", "Ctrl+Maj+Espace, A", "panneau-statut-travaux", true),
  c("statut-projete", "travaux", "home-plus", "Ctrl+Maj+Espace, J", "panneau-statut-travaux", true),
  // Lot C4, étape 6 : IFC structuré (export par classes et géoréférencé, contrôle, import des étages et de la trame).
  c("ifc-structure", "ifc", "building-skyscraper", "Ctrl+Maj+Espace, U", "outils", true),
  c("exporter-ifc", "ifc", "cube-send", "Ctrl+Maj+Espace, Maj+U", "panneau-ifc-structure", true),
  c("controler-ifc", "ifc", "list-check", "Ctrl+Maj+Espace, Maj+K", "panneau-ifc-structure", true),
  c("import-ifc", "ifc", "cube-unfolded", "Ctrl+Maj+Espace, O", "outils", true),
  c("importer-ifc", "ifc", "cube-plus", "Ctrl+Maj+Espace, Maj+O", "panneau-import-ifc", true),
  // F16 BIM, lot 1 (point 72) : classer l'objet, famille Échanges (Maj+I) ; ouvre Info entité sur la rubrique BIM.
  c("classer-objet-ifc", "ifc", "category-2", "Ctrl+Maj+Espace, Maj+I, C", "panneau-info-entite", true),
  // Lot C4, étape 7a : formats des fabricants (glTF, GLB, 3MF, COLLADA, 3DS, PLY) et relevé au capteur en référence.
  c("import-fabricant", "fabricant", "package-import", "Ctrl+Maj+Espace, N", "outils", true),
  c("importer-fabricant", "fabricant", "box-multiple-3", "Ctrl+Maj+Espace, Maj+N", "panneau-import-fabricant", true),
  c("releve-capteur", "fabricant", "scan", "Ctrl+Maj+Espace, H", "outils", true),
  c("poser-releve", "fabricant", "scan-eye", "Ctrl+Maj+Espace, Maj+H", "panneau-import-fabricant", true),
  // Lot C4, étape 7b : KML / KMZ projeté dans le système du projet (définition connue de Fadi ou .prj fourni).
  c("import-kml", "kml", "world-upload", "Ctrl+Maj+Espace, W", "outils", true),
  c("importer-kml", "kml", "map-pin-plus", "Ctrl+Maj+Espace, Maj+W", "panneau-import-kml", true),
  c("definition-systeme", "kml", "map-cog", "Ctrl+Maj+Espace, Y", "panneau-import-kml", true),
  c("redresser-photo", "redressement", "perspective", "Ctrl+Maj+Espace, Z", "outils", true),
  c("poser-redressee", "redressement", "photo-check", "Ctrl+Maj+Espace, Maj+R", "panneau-redressement", true),
  c("effacer-points-redressement", "redressement", "circle-dashed-x", "Ctrl+Maj+Espace, Maj+X", "panneau-redressement", true),
  // Visionneuse hors ligne (cas 4, lot C4, étape 7d) : premières commandes en trois temps, famille Échanges (Maj+I).
  c("visionneuse", "visionneuse", "eye-share", "Ctrl+Maj+Espace, Maj+I, V", "outils", true),
  c("exporter-visionneuse", "visionneuse", "file-type-html", "Ctrl+Maj+Espace, Maj+I, Maj+V", "panneau-visionneuse", true),
  // Lot d'échange daté (cas 4, lot C4, étape 7e), famille Échanges (Maj+I).
  c("lot-echange", "lot", "archive", "Ctrl+Maj+Espace, Maj+I, L", "outils", true),
  c("emettre-lot", "lot", "file-zip", "Ctrl+Maj+Espace, Maj+I, Maj+L", "panneau-lot-echange", true),
  // Cas 4, C5 groupe 4 (D12-F16-040, D11-S-002 ; revue Codex de #838) : jeu préparé depuis un jalon figé, partagé avec le
  // projet puis publié, porte Échanges (Maj+I, Y, Maj+Y et Z ; lettres validées par le coordinateur le 20.12).
  c("preparer-jalon", "lot", "package", "Ctrl+Maj+Espace, Maj+I, Y", "panneau-lot-echange", true),
  c("partager-jalon", "lot", "folder-share", "Ctrl+Maj+Espace, Maj+I, Maj+Y", "panneau-lot-echange", true),
  c("publier-jalon", "lot", "send", "Ctrl+Maj+Espace, Maj+I, Z", "panneau-lot-echange", true),
  // Nuage de points (cas 4, lot C4, étape 7f), famille Échanges (Maj+I) : tranche, accrochage aux points mesurés, plan ajusté.
  c("nuage", "nuage", "grain", "Ctrl+Maj+Espace, Maj+I, N", "outils", true),
  c("ajuster-plan-nuage", "nuage", "trending-up", "Ctrl+Maj+Espace, Maj+I, Maj+N", "panneau-nuage", true),
  // F15.5 (revue Codex de #775, règle d'or D-202) : poser le plan ajusté, lettres accordées par le coordinateur (7.12).
  c("plan-travail-nuage", "nuage", "border-horizontal", "Ctrl+Maj+Espace, Maj+I, A", "panneau-nuage", true),
  c("poser-face-nuage", "nuage", "square-dot", "Ctrl+Maj+Espace, Maj+I, Maj+A", "panneau-nuage", true),
  // Télémètre laser Bluetooth (cas 4, lot C1, étape 3 : D1-F19-028), famille Échanges (Maj+I) : associer ou déconnecter.
  c("telemetre", "telemetre", "bluetooth", "Ctrl+Maj+Espace, Maj+I, T", "outils", true),
  // F15, lot 4b : exporter la Planche en glTF binaire (.glb), famille Échanges (Maj+I) ; B comme « binaire ». Ouvre le
  // panneau Exporter au format glTF (même chemin que Planche > Exporter > glTF).
  c("exporter-gltf", "echange", "package-export", "Ctrl+Maj+Espace, Maj+I, B", "outils", true),
  // Ouvrir un fichier SVG avec ses groupes (F15 Import/export, lot 1, point 32 validé par Roch le 29.11.2026), famille
  // Échanges (Maj+I) : S comme « SVG ». Le panneau est celui de « Coller un tracé ».
  c("importer-svg", "echange", "file-code-2", "Ctrl+Maj+Espace, Maj+I, S", "outils", true),
  // Présentation 3D (cas 4, lot C2, volet P, étape 1 : plan de vol), famille « Matières et rendu » (Maj+M).
  c("plan-de-vol", "plan-de-vol", "route", "Ctrl+Maj+Espace, Maj+M, F", "outils", true),
  c("lire-plan-de-vol", "plan-de-vol", "presentation", "Ctrl+Maj+Espace, Maj+M, J", "panneau-plan-de-vol", true),
  c("recalculer-plan-de-vol", "plan-de-vol", "route-scan", "Ctrl+Maj+Espace, Maj+M, Maj+C", "panneau-plan-de-vol", true),
  c("accepter-plan-de-vol", "plan-de-vol", "route-square", "Ctrl+Maj+Espace, Maj+M, Maj+F", "panneau-plan-de-vol", true),
  // Designer de présentation (voie A, lot A16a, plan et maquette visés le 20.12.2026) : boutons du panneau Plan de vol.
  // Lettres A à Z de la porte Maj+M toutes prises ou accordées au registre portes-lettres : chiffres 1 à 4.
  c("ajouter-scene-vol", "plan-de-vol", "video-plus", "Ctrl+Maj+Espace, Maj+M, 1", "panneau-plan-de-vol", true),
  c("retirer-plan-vol", "plan-de-vol", "trash", "Ctrl+Maj+Espace, Maj+M, 2", "panneau-plan-de-vol", true),
  c("monter-plan-vol", "plan-de-vol", "arrow-up", "Ctrl+Maj+Espace, Maj+M, 3", "panneau-plan-de-vol", true),
  c("descendre-plan-vol", "plan-de-vol", "arrow-down", "Ctrl+Maj+Espace, Maj+M, 4", "panneau-plan-de-vol", true),
  // Étape 6 du volet P (lot AP-2) : demande portée à son assistant, puis proposition prévisualisée, acceptée ou refusée.
  c("copier-demande-vol", "plan-de-vol", "message-circle-share", "Ctrl+Maj+Espace, Maj+M, 7", "panneau-plan-de-vol", true),
  c("previsualiser-proposition-vol", "plan-de-vol", "message-circle-search", "Ctrl+Maj+Espace, Maj+M, 8", "panneau-plan-de-vol", true),
  c("accepter-proposition-vol", "plan-de-vol", "message-circle-check", "Ctrl+Maj+Espace, Maj+M, 9", "panneau-plan-de-vol", true),
  c("refuser-proposition-vol", "plan-de-vol", "message-circle-x", "Ctrl+Maj+Espace, Maj+M, 0", "panneau-plan-de-vol", true),
  // Étape 2 du volet P (point 58) : préparer la scène de présentation (versions complète et allégée), la télécharger.
  c("scene-presentation", "scene-presentation", "cube-spark", "Ctrl+Maj+Espace, Maj+M, G", "outils", true),
  c("telecharger-scene", "scene-presentation", "download", "Ctrl+Maj+Espace, Maj+M, Maj+G", "panneau-scene-presentation", true),
  // Étape 3 du volet P (point 59) : lire la présentation, lecteur plein écran sur la scène préparée.
  c("lire-presentation", "lecteur", "device-tv", "Ctrl+Maj+Espace, Maj+M, A", "outils", true),
  // A13 : sélecteur de profils de rendu dans la vue, lettre réservée dans la porte Matières et rendu.
  c("profils-rendu", "matiere", "filters", "Ctrl+Maj+Espace, Maj+M, Maj+J", "outils", true),
  // Étape 5 du volet P (point 61) : publier la présentation (lien réservé aux organisations du propriétaire, ou fichier
  // hors ligne), copier le lien, révoquer.
  c("publier-presentation", "publication", "world-share", "Ctrl+Maj+Espace, Maj+M, U", "outils", true),
  c("envoyer-publication", "publication", "cloud-upload", "Ctrl+Maj+Espace, Maj+M, Maj+U", "panneau-publication", true),
  c("copier-lien-presentation", "publication", "clipboard-copy", "Ctrl+Maj+Espace, Maj+M, Maj+L", "panneau-publication", true),
  c("revoquer-presentation", "publication", "share-off", "Ctrl+Maj+Espace, Maj+M, Maj+X", "panneau-publication", true),
  // Lot A17 (publication interactive, privée par défaut) : changer l'audience d'un lien actif sans le révoquer.
  c("restreindre-presentation", "publication", "user-shield", "Ctrl+Maj+Espace, Maj+M, 5", "panneau-publication", true),
  c("ouvrir-presentation-organisations", "publication", "users-group", "Ctrl+Maj+Espace, Maj+M, 6", "panneau-publication", true),
  // Bibliothèque d'éléments (écart 8 de l'audit des extensions, 28.11.2026), famille Bâtiment (Maj+B) : murs, portes et
  // fenêtres lus en base, posés par les outils Mur et Baie. L comme « liste » / « library ».
  c("bibliotheque", "bibliotheque", "books", "Ctrl+Maj+Espace, Maj+B, L", "outils", true),
  // Élévations développées cotées (cas 4, lot C1, étape 8 : D5-F6-032), famille Bâtiment (Maj+B) : un à trois murs
  // raccordés, déroulés et cotés, posés sur une feuille. V comme « vue développée ».
  c("elevations", "elevation", "fold", "Ctrl+Maj+Espace, Maj+B, N", "outils", true),
  // Famille F12 « Matières, textures », lot 1 (29.11.2026, point 31) : porte Maj+M « Matières et rendu », partagée avec
  // les scènes (F14 : R, D, O, L, P, I, V). M ouvre le panneau Matériaux, E remplace une matière, S sélectionne ses faces.
  c("materiaux", "matiere", "color-swatch", "Ctrl+Maj+Espace, Maj+M, M", "outils", true),
  c("remplacer-materiau", "matiere", "arrows-exchange", "Ctrl+Maj+Espace, Maj+M, E", "outils", true),
  c("selectionner-materiau", "matiere", "select-all", "Ctrl+Maj+Espace, Maj+M, S", "outils", true),
  // F12, lot 2 (validation #93) : bibliothèque de matières (onglet du panneau Matériaux) et palettes.
  c("bibliotheque-materiaux", "matiere", "library", "Ctrl+Maj+Espace, Maj+M, Maj+M", "outils", true),
  c("exporter-palette", "matiere", "transfer-out", "Ctrl+Maj+Espace, Maj+M, Maj+P", "outils", true),
  c("importer-palette", "matiere", "transfer-in", "Ctrl+Maj+Espace, Maj+M, Maj+I", "outils", true),
  // F12 lot 3 (validation 98) : nuanciers chargés par l'administrateur, teintes du modèle (ΔE 2000).
  c("nuanciers", "matiere", "book-2", "Ctrl+Maj+Espace, Maj+M, Maj+N", "outils", true),
  c("teintes-du-modele", "matiere", "color-filter", "Ctrl+Maj+Espace, Maj+M, Maj+T", "outils", true),
  // F12 lot 4 (validation 100) : calepiner un revêtement sur la face choisie (barre dans la vue, groupe posé en un pas).
  c("calepiner", "matiere", "grid-pattern", "Ctrl+Maj+Espace, Maj+M, Maj+R", "outils", true),
  // F12, lot 5b (validation 111) : Caler la texture d'une face (barre, poignées, Fil du bois, Pipette, projections).
  c("caler-texture", "matiere", "transform", "Ctrl+Maj+Espace, Maj+M, L", "outils", true),
  // F12, lot 7a (maquette validée le 6.12.2026) : matière paramétrique (brique, carrelage, parquet, pierre), onglet
  // « Paramétrique » du panneau Matériaux. Maj+W comme « wallpaper » (B reste à C2, Maj+P est Exporter la palette).
  c("matiere-parametrique", "matiere", "wallpaper", "Ctrl+Maj+Espace, Maj+M, Maj+W", "outils", true),
  // F12, lot 7b : décliner un coloris de la matière choisie pour la Peinture (une matière texturée). Maj+O comme « cOloris ».
  c("decliner-coloris", "matiere", "contrast-2", "Ctrl+Maj+Espace, Maj+M, Maj+O", "outils", true),
  // Types de murs en couches (cas 4, lot C1, suite point 2 : D4-F5-004, D4-F5-123), famille Bâtiment (Maj+B) : types de
  // la Planche, une couche changée pour tous les murs du type, remplacement dans Info entité. Y comme « tYpe ».
  c("types-murs", "type-mur", "columns-3", "Ctrl+Maj+Espace, Maj+B, Y", "outils", true),
  // Scinder et joindre des murs (cas 4, lot C1, suite point 3 : D4-F5-073), famille Bâtiment (Maj+B) : baies réaffectées à
  // leur place, raccords recalculés, cotes qui ne suivent pas « à réparer ». K comme « couper », J comme « joindre ».
  c("scinder-mur", "edition-mur", "scissors", "Ctrl+Maj+Espace, Maj+B, K", "outils", true),
  c("joindre-murs", "edition-mur", "arrows-join", "Ctrl+Maj+Espace, Maj+B, J", "outils", true),
  // Réseaux électriques (famille F21, lot 0, point 42 validé le 29.11.2026), famille Bâtiment (Maj+B) en Maj+lettre
  // (partage avec F07) : « Nomenclature électrique » ouvre le panneau Réseaux électriques (circuits, appareils, nomenclature).
  c("reseaux-electriques", "reseau", "bolt", "Ctrl+Maj+Espace, Maj+B, Maj+O", "outils", true),
  // Famille F21, lot 1 (maquette f21-lot1b) : trame de luminaires dans un local (porte Bâtiment, Maj+G).
  c("trame-luminaires", "reseau", "bulb", "Ctrl+Maj+Espace, Maj+B, Maj+G", "outils", true),
  // Extension « Fabrication » (F22) sous Échanges (Maj+I) : G met à plat, Maj+G exporte le gabarit (SVG, DXF), D déplie le volume.
  c("mettre-a-plat", "fabrication", "box-align-bottom", "Ctrl+Maj+Espace, Maj+I, G", "outils", true),
  c("exporter-gabarit", "fabrication", "file-scissors", "Ctrl+Maj+Espace, Maj+I, Maj+G", "outils", true),
  c("deplier", "fabrication", "fold-down", "Ctrl+Maj+Espace, Maj+I, D", "outils", true),
  // F22.4 : chaque modification du patron est accessible dans Outils et depuis l’Info entité.
  c("reunir-patron", "fabrication", "arrows-join-2", "Ctrl+Maj+Espace, Maj+I, U", "outils", true),
  c("separer-patron", "fabrication", "page-break", "Ctrl+Maj+Espace, Maj+I, P", "outils", true),
  c("editer-languette", "fabrication", "sticker-2", "Ctrl+Maj+Espace, Maj+I, F", "outils", true),
  // Dessiner à plusieurs (cas 4, lot C1, étape 6 : D1-F19-034, option 11a), famille Bâtiment (Maj+B) : session de dessin
  // ouverte sur la Planche, membres du projet invités. M comme « multi » (maquette 6b).
  c("session-dessin", "session", "users", "Ctrl+Maj+Espace, Maj+B, M", "outils", true),
  // Agents de la Planche (famille F23, lot 1 ; points 44 et 47 accordés par le maître d'ouvrage le 29.11.2026) : jetons
  // de l'assistant de la personne et journal de ce qu'il a lu. Ouverte par le bouton « Agents » du coin bas droit de la
  // vue ; famille Collaboration (Maj+L), A comme « agents », gardé sans être mis en avant (règle d'or).
  c("agents", "agent", "robot", "Ctrl+Maj+Espace, Maj+L, A", "outils", true),
  c("propositions", "agent", "fadi:propositions", "Ctrl+Maj+Espace, Maj+L, P", "outils", true),
  c("blender", "agent", "photo-down", "Ctrl+Maj+Espace, Maj+L, B", "outils", true),
  // Historique d'un objet (famille F19, lot 2 ; point 73 validé le 30.11.2026) : section d'Info entité, rétablir cet objet
  // seul ; famille Collaboration (Maj+L), H comme « historique ». Aussi au clic droit sur l'objet.
  c("historique-objet", "historique", "history-toggle", "Ctrl+Maj+Espace, Maj+L, H", "outils", true),
  // Planche du compte en référence liée et « Extraire en Planche liée » (famille F19, lot 3 ; point 74 validé le 30.11.2026) :
  // panneau Références ; famille Collaboration (Maj+L), I comme « inclure », X comme « extraire ». Extraire est aussi au
  // clic droit sur les objets.
  c("reference-planche", "reference", "file-symlink", "Ctrl+Maj+Espace, Maj+L, I", "panneau-references", true),
  c("extraire-planche-liee", "reference", "squares-diagonal", "Ctrl+Maj+Espace, Maj+L, X", "outils", true),
  // Réserver un groupe, un composant ou une balise en session de dessin (famille F19, lot 4 ; point 79 validé le
  // 30.11.2026) : à nouveau, « Libérer » ; V comme « verrou ». Aussi au clic droit et dans le panneau Balises.
  c("reserver-objet", "reservation", "lock-share", "Ctrl+Maj+Espace, Maj+L, V", "outils", true),
  // Réduire le maillage d'un objet importé (cas 4, lot C1, suite point 4 : D3-F15b-001), famille Échanges (Maj+I) : part des
  // faces gardées, écart maximal admis, arêtes vives préservées ; un composant change partout. R comme « réduire ».
  c("reduire-maillage", "reduction-maillage", "cube-3d-sphere", "Ctrl+Maj+Espace, Maj+I, R", "outils", true),
  // Volume vers bâtiment (cas 4, lot C1, suite point 5a : D4-F5-023), famille Bâtiment (Maj+B) : un volume d'esquisse devient
  // niveaux, dalles et murs ; surface brute indicative. W (U et V sont pris).
  c("volume-batiment", "volume-batiment", "building-plus", "Ctrl+Maj+Espace, Maj+B, W", "outils", true),
  // Murs depuis un plan scanné (cas 4, lot C1, suite point 5b : D4-F23-036), famille Bâtiment (Maj+B) : murs et baies relevés
  // sur un fond calé, proposés un par un. Q (P est pris par l'extension Coordination et structure).
  c("murs-scan", "murs-scan", "line-scan", "Ctrl+Maj+Espace, Maj+B, Q", "outils", true),
  // Congé et chanfrein (cas 4, lot C1, suite point 6 : D2-F1-001, D1-F2-035), famille Modification (Maj+Q) : arêtes d'un
  // volume, angles d'une face ou deux arêtes concourantes. W, lettre réservée au point 6 (P et R sont au fil F02).
  c("conge", "conge", "border-corner-rounded", "Ctrl+Maj+Espace, Maj+Q, W", "outils", true),
  // Tableau des menuiseries (famille F07, lot 2 : D4-F5-008, point 25), famille Bâtiment (Maj+B) : une ligne par baie des
  // murs, tri, filtres, baie montrée dans la vue, export CSV. Maj+M comme « Menuiseries » (règle des portes 21a).
  c("menuiseries", "menuiserie", "table", "Ctrl+Maj+Espace, Maj+B, Maj+M", "outils", true),
  // F08, lot 0 (maquette f08-lot0c, validée le 29.11.2026), famille Bâtiment (Maj+B, règle 21a) : une boîte déjà dessinée
  // devient une pièce panneau (plus petite cote = épaisseur, plus grande = longueur et sens du fil).
  c("declarer-panneau", "piece", "fadi:declarer-panneau", "Ctrl+Maj+Espace, Maj+B, 2", "outils", true),
  // Métrés (famille F11, lots 0 et 1, point 41 du 29.11.2026), famille Bâtiment (Maj+B) : panneau « Métrés », métré de la
  // sélection ou de tout le modèle. Z : dernière lettre libre de Bâtiment (règle des portes 21a). Bâtons encadrés.
  c("metres", "metre", "fadi:metres", "Ctrl+Maj+Espace, Maj+B, Z", "outils", true),
  c("metre-classe", "metre", "report-analytics", "Ctrl+Maj+Espace, Maj+B, Maj+5", "outils", true),
  c("chiffrage", "metre", "calculator", "Ctrl+Maj+Espace, Maj+B, Maj+4", "outils", true),
  // Famille F20 Interface et productivité, lot 0 (point 38 de Roch, 29 novembre 2026), famille Collaboration (Maj+L,
  // règle des portes 21a) : relance la dernière commande des récentes, ou reprend le dernier outil. R comme « répéter ».
  c("repeter-commande", "productivite", "repeat", "Ctrl+Maj+Espace, Maj+L, R", "outils", true),
  ...NUMEROS_MACRO.map(n=>c(`macro-${n}`, "productivite", `square-number-${n}`, `Ctrl+Maj+Espace, Maj+L, ${n}`, "panneau-scripts", true)),
  // Cas 2 du catalogue, lot 2 (27 novembre 2026) : accrochage et saisie, hors des 86 entrées. Panneaux contextuels
  // (« Accrochage », « Mètre · Mesure ») ouverts par leur commande : la colonne garde ses dix-sept panneaux. Alt + 1 à 6
  // forcent un seul genre d'accrochage pour le prochain point (n° 111) ; Alt + F8 à F12 étaient libres.
  c("accrochage", "accrochage", "magnet", "Alt+F8", "panneau-accrochage", true),
  c("forcer-sommet", "accrochage", "point", "Alt+1", "panneau-accrochage", true),
  c("forcer-milieu", "accrochage", "circle-half", "Alt+2", "panneau-accrochage", true),
  c("forcer-intersection", "accrochage", "crosshair", "Alt+3", "panneau-accrochage", true),
  c("forcer-quadrant", "accrochage", "circle-dot", "Alt+4", "panneau-accrochage", true),
  c("forcer-axe", "accrochage", "separator-vertical", "Alt+5", "panneau-accrochage", true),
  c("forcer-guide", "accrochage", "ruler-2", "Alt+6", "panneau-accrochage", true),
  c("metre-mesure", "accrochage", "ruler-3", "Alt+F9", "panneau-metre", true),
  c("guide-reseau", "accrochage", "layout-distribute-horizontal", "Alt+F10", "panneau-metre", true),
  c("repartir", "accrochage", "spacing-horizontal", "Alt+F11", "panneau-metre", true),
  c("remettre-echelle", "accrochage", "scale", "Alt+F12", "panneau-info-entite", true),
  // Cas 2 du catalogue, lot 4 (27 novembre 2026) : balises, scènes, plans de coupe et gabarit d'agence, hors des 86 entrées.
  // Ctrl + Alt + Maj + F1 à F12 étaient libres (Ctrl + Alt + lettre reste aux extensions et à AltGr des claviers suisses).
  c("verrouiller-balise", "balise", "lock", "Ctrl+Maj+1", "panneau-balises", true),
  c("balises-phase", "balise", "versions", "Ctrl+Maj+2", "panneau-balises", true),
  c("classer-selection", "balise", "tag-starred", "Ctrl+Maj+3", "panneau-balises", true),
  c("vue-etat", "balise", "eye-check", "Ctrl+Maj+4", "panneau-balises", true),
  c("scenes-types", "scene", "template", "Ctrl+Maj+5", "panneau-scenes", true),
  c("avancer-coupe", "scene", "chevrons-up", "Ctrl+Maj+6", "panneau-info-entite", true),
  c("reculer-coupe", "scene", "chevrons-down", "Ctrl+Maj+7", "panneau-info-entite", true),
  c("scene-face-coupe", "scene", "camera-plus", "Ctrl+Maj+8", "panneau-info-entite", true),
  c("creer-faces-coupe", "scene", "layers-intersect-2", "Ctrl+Maj+Espace, Maj+S, C", "panneau-info-entite", true),
  c("actualiser-faces-coupe", "scene", "rotate-rectangle", "Ctrl+Maj+Espace, Maj+S, A", "panneau-info-entite", true),
  c("grille-niveaux-faces-coupe", "scene", "grid-4x4", "Ctrl+Maj+Espace, Maj+S, N", "panneau-info-entite", true),
  // Famille F14, lots 0 et 1 (29 novembre 2026, point 36) : liste « Mes scènes » organisée, porte Maj+M « Matières et rendu »
  // partagée avec F12 (règle 21a), rubrique « Scènes ».
  c("renommer-scene", "scene", "forms", "Ctrl+Maj+Espace, Maj+M, R", "panneau-scenes", true),
  c("dupliquer-scene", "scene", "squares", "Ctrl+Maj+Espace, Maj+M, D", "panneau-scenes", true),
  c("dossier-scenes", "scene", "folders", "Ctrl+Maj+Espace, Maj+M, O", "panneau-scenes", true),
  c("visite-virtuelle", "scene", "navigation", "Ctrl+Maj+Espace, Maj+M, Maj+Z", "outils", true),
  c("exporter-images-scenes", "scene", "photo-share", "Ctrl+Maj+Espace, Maj+M, V", "panneau-scenes", true),
  c("recalculer-vignettes-scenes", "scene", "photo-up", "Ctrl+Maj+Espace, Maj+M, Maj+V", "panneau-scenes", true),
  c("gabarit", "gabarit", "file-settings", "Ctrl+Maj+9", "panneau-gabarit", true),
  c("importer-gabarit", "gabarit", "file-arrow-left", "Ctrl+Maj+0", "panneau-gabarit", true),
  c("enregistrer-gabarit", "gabarit", "file-pencil", "Alt+7", "panneau-gabarit", true),
  c("creer-planche-gabarit", "gabarit", "file-star", "Alt+8", "panneau-gabarit", true),
  // Cas 2 du catalogue, lot 6 (27 novembre 2026) : Planche complète au format natif (empreinte) et image de la vue ;
  // Alt + F1 était la dernière touche simple libre (les suivantes passent aux raccourcis en deux temps).
  c("natif-image", "echange", "file-database", "Alt+F1", "panneau-natif-image", true),
  // Cas 2 du catalogue, lot 7 (27 novembre 2026) : versions, jalons et brouillon ; raccourcis en deux temps
  // (Ctrl+Maj+Espace puis une touche), secondes touches accordées avec le cas 4 le 27 novembre.
  c("versions", "version", "history", "Ctrl+Maj+Espace, V", "panneau-versions", true),
  c("poser-jalon", "version", "flag", "Ctrl+Maj+Espace, Maj+J", "panneau-versions", true),
  c("consultation", "version", "lock-access", "Ctrl+Maj+Espace, G", "panneau-versions", true),
  c("comparer", "version", "git-compare", "Ctrl+Maj+Espace, Q", "panneau-comparer", true),
  c("brouillon", "version", "git-branch", "Ctrl+Maj+Espace, Maj+V", "panneau-brouillon", true),
  c("fiche-projet", "version", "id-badge-2", "Ctrl+Maj+Espace, Maj+F", "panneau-fiche-projet", true),
  // Brouillon ouvert (revue de #514, règle d'or) : appliquer, garder comme variante, abandonner.
  c("appliquer-brouillon", "version", "git-merge", "Ctrl+Maj+Espace, Maj+A", "panneau-brouillon", true),
  c("garder-brouillon", "version", "git-fork", "Ctrl+Maj+Espace, Maj+G", "panneau-brouillon", true),
  c("abandonner-brouillon", "version", "git-branch-deleted", "Ctrl+Maj+Espace, Maj+Z", "panneau-brouillon", true),
  // Cas 2 du catalogue, lot 8 (27 novembre 2026) : outils de modélisation et composants ; secondes touches en chiffres
  // (maquettes lot8-1 à lot8-4 acceptées), Maj+5 et Maj+6 pour les deux commandes ajoutées à la mise en œuvre.
  c("extrusion-hauteur", "modelisation", "arrow-autofit-height", "Ctrl+Maj+Espace, 1", "panneau-extrusion", true),
  c("creer-couches", "modelisation", "stack-3", "Ctrl+Maj+Espace, 2", "panneau-extrusion", true),
  c("prolonger-arete", "modelisation", "arrow-bar-to-right", "Ctrl+Maj+Espace, 3", "panneau-extrusion", true),
  c("composants-agence", "modelisation", "window", "Ctrl+Maj+Espace, 4", "panneau-composants-agence", true),
  c("ajuster-baie", "modelisation", "aspect-ratio", "Ctrl+Maj+Espace, 5", "panneau-composants-agence", true),
  c("remplacer-occurrences", "modelisation", "replace", "Ctrl+Maj+Espace, 6", "panneau-composants-agence", true),
  c("soustraire-garder", "modelisation", "cut", "Ctrl+Maj+Espace, 7", "panneau-soustraire", true),
  c("caler-deux-points", "modelisation", "vector-spline", "Ctrl+Maj+Espace, 8", "panneau-soustraire", true),
  c("selection-altitudes", "modelisation", "arrows-vertical", "Ctrl+Maj+Espace, 9", "panneau-soustraire", true),
  c("selection-boite", "modelisation", "box-margin", "Ctrl+Maj+Espace, Maj+9", "panneau-soustraire", true),
  c("miroir-lisible", "modelisation", "flip-horizontal", "Ctrl+Maj+Espace, 0", "panneau-soustraire", true),
  c("ecreter-enveloppe", "modelisation", "crop", "Ctrl+Maj+Espace, Maj+0", "panneau-soustraire", true),
  c("vue-ortho", "modelisation", "perspective-off", "Ctrl+Maj+Espace, Maj+1", "panneau-vues-mesures", true),
  c("verticales-droites", "modelisation", "building-pavilion", "Ctrl+Maj+Espace, Maj+S, V", "panneau-vues-mesures", true),
  c("eclater-axonometrie", "modelisation", "stack-backward", "Ctrl+Maj+Espace, Maj+2", "panneau-vues-mesures", true),
  c("echelle-graphique", "modelisation", "tallymarks", "Ctrl+Maj+Espace, Maj+3", "panneau-vues-mesures", true),
  c("aire-projetee", "modelisation", "chart-area", "Ctrl+Maj+Espace, Maj+4", "panneau-vues-mesures", true),
];

const p = (id: string, picto: string, emplacement: "colonne" | "colonne-bas" | "panneau-plan-vectoriel" | "outils", horsCatalogue = false): EntreeSandbox => ({
  nature: "panneau",
  id,
  famille: "panneau",
  pictogramme: pictogramme(picto, "panneau"),
  raccourci: null,
  emplacement,
  disponibilite: "livree",
  ...(horsCatalogue ? { horsCatalogue: true as const } : {}),
});

/**
 * Panneaux, dans l'ordre de la colonne de droite : chacun à un clic (lot 4, comme le plateau de SketchUp), Info modèle
 * en bas. La sous-liste « Objets et vue », qui demandait deux clics, a disparu.
 */
const panneaux: EntreeSandbox[] = [
  p("instructeur", "help", "colonne"),
  p("info-entite", "list-details", "colonne"),
  p("materiaux", "bucket-droplet", "colonne"),
  p("composants", "packages", "colonne"),
  p("styles", "palette", "colonne"),
  p("balises", "tag", "colonne"),
  p("scenes", "movie", "colonne"),
  p("ombres", "sun", "colonne"),
  p("affichage", "eye-cog", "colonne"),
  p("adoucir", "blur", "colonne"),
  p("navigateur", "list-tree", "colonne"),
  p("debit", "fadi:debit", "colonne"),
  // Chantier Axes (AX-3) : gestionnaire des repères enregistrés, hors des 86 entrées du catalogue.
  p("reperes", "fadi:reperes-liste", "colonne", true),
  // Extension « Contrôle et nettoyage » : relevé de la Planche, hors des 86 entrées du catalogue.
  p("controle", "stethoscope", "colonne", true),
  // Extension « Composants dynamiques » : options et attributs du composant sélectionné.
  p("dynamique", "math-function", "colonne", true),
  // Extension « Emplacement » : position saisie de la Planche et nord vrai.
  p("emplacement", "map-pin", "colonne", true),
  // Niveaux d'étage (cas 4, étape 1) : niveaux nommés, altitude NGF, niveau de travail ; fonction du noyau, pas une extension.
  p("niveaux", "stack-2", "colonne", true),
  // Locaux (cas 4, étape 3) : pièces appuyées sur une face de sol, mesures calculées ; fonction du noyau.
  p("locaux", "layout-board-split", "colonne", true),
  // Métrés (famille F11, point 41) : sous Locaux dans la colonne (maquette f11-lots-0-1-a).
  p("metres", "fadi:metres", "colonne", true),
  p("metre-classe", "report-analytics", "colonne", true),
  p("chiffrage", "calculator", "colonne", true),
  // Plan vectoriel (cas 4, étape 5) : dessin 2D de la vue, coupe pochée, motifs de hachure ; fonction du noyau.
  p("plan-vectoriel", "background", "colonne", true),
  // Feuilles (cas 4, étape 6) : hors de la colonne (pleine), ouvert depuis Plan vectoriel, Outils ▾ et son raccourci.
  p("feuilles", "files", "panneau-plan-vectoriel", true),
  // Réserves (cas 4, étape 7b) : hors de la colonne (pleine), ouvert par Outils ▾, son raccourci et l'outil Réserve.
  p("reserves", "clipboard-list", "outils", true),
  // Enveloppe (cas 4, étape 7c) : hors de la colonne (pleine), ouvert par Outils ▾ et son raccourci.
  p("enveloppe", "home-shield", "outils", true),
  // Liens de consultation (cas 4, étape 7d) : hors de la colonne (pleine).
  p("consultations", "link", "outils", true),
  // Fonds calés (cas 4, lot C4, étape 1) : hors de la colonne (pleine).
  p("fonds", "photo", "outils", true),
  // Références verrouillées (cas 4, lot C4, étape 3) : hors de la colonne (pleine).
  p("references", "box-model-2", "outils", true),
  // PDF reçu (cas 4, lot C4, étape 4) : hors de la colonne (pleine).
  p("pdf-recu", "file-arrow-right", "outils", true),
  // Feuilles en DXF et statut des travaux (cas 4, lot C4, étape 5) : hors de la colonne (pleine).
  p("feuilles-dxf", "vector", "outils", true),
  p("statut-travaux", "home-cog", "outils", true),
  // IFC structuré (cas 4, lot C4, étape 6).
  p("ifc-structure", "building-skyscraper", "outils", true),
  p("import-ifc", "cube-unfolded", "outils", true),
  // Formats des fabricants et relevé au capteur (cas 4, lot C4, étape 7a).
  p("import-fabricant", "package-import", "outils", true),
  // KML / KMZ (cas 4, lot C4, étape 7b).
  p("import-kml", "world-upload", "outils", true),
  p("redressement", "perspective", "outils", true),
  p("visionneuse", "eye-share", "outils", true),
  p("lot-echange", "archive", "outils", true),
  p("nuage", "grain", "outils", true),
  p("telemetre", "bluetooth", "outils", true),
  p("plan-de-vol", "route", "outils", true),
  p("scene-presentation", "cube-spark", "outils", true),
  p("publication", "world-share", "outils", true),
  // Lot C1, étape 5 : panneau « Variantes » (hors colonne : Outils ▾ et Ctrl+Maj+Espace, Maj+B, Maj+V).
  p("variantes", "arrows-split-2", "outils", true),
  p("bibliotheque", "books", "outils", true),
  p("elevations", "fold", "outils", true),
  // Famille F07, lot 1 (point 45) : panneau d'un garde-corps, ouvert par double-clic sur l'objet (hors colonne).
  p("garde-corps", "fence", "outils", true),
  // Famille F07, lot 3 (point 94) : panneau d'une rampe, ouvert par double-clic sur l'objet (hors colonne).
  p("rampe", "fadi:rampe", "outils", true),
  // Famille F07, lot 5 (point 99) : panneau d'une menuiserie générée, ouvert par double-clic sur l'objet (hors colonne).
  p("menuiserie", "fadi:menuiserie", "outils", true),
  // Famille F07, lot 6 (point 108) : panneau du sol et des plinthes d'un local, ouvert par double-clic (hors colonne).
  p("sol-plinthes", "fadi:sol-plinthes", "outils", true),
  p("types-murs", "columns-3", "outils", true),
  p("scinder-mur", "scissors", "outils", true),
  p("joindre-murs", "arrows-join", "outils", true),
  p("reseaux-electriques", "bolt", "outils", true),
  // F08, lot 2 : plan de coupe des panneaux (formats, pièces placées, coupes numérotées).
  p("plan-decoupe", "chart-treemap", "outils", true),
  p("session-dessin", "users", "outils", true),
  p("terrain-site", "mountain", "outils", true),
  // Réglages de navigation (D-157) repris de l'Atelier : ouverts par le menu Caméra, sans raccourci.
  p("navigation", "mouse", "outils", true),
  p("agents", "robot", "outils", true),
  p("propositions", "fadi:propositions", "outils", true),
  p("reduire-maillage", "cube-3d-sphere", "outils", true),
  p("volume-batiment", "building-plus", "outils", true),
  p("murs-scan", "line-scan", "outils", true),
  p("conge", "border-corner-rounded", "outils", true),
  p("menuiseries", "table", "outils", true),
  // Extension « Scripts » : scripts personnels écrits par la personne, exécutés sur une copie du dessin.
  p("scripts", "code", "colonne", true),
  // Cas 2, lot 1 : numérotation en série des locaux, menuiseries ou composants (préfixes, ordre de lecture, niveaux).
  p("numerotation", "numbers", "colonne", true),
  p("info-modele", "info-circle", "colonne-bas"),
];

/**
 * Pictogrammes partagés, seules exceptions admises à l'unicité : un outil ou une commande et le panneau qu'il ouvre,
 * quand ils portent le même objet (recommandation §5, liste de départ reprise du catalogue).
 */
export const PICTOGRAMMES_PARTAGES: readonly (readonly [string, string])[] = Object.freeze([
  ["outil:peinture", "panneau:materiaux"],
  ["outil:balise", "panneau:balises"],
  ["commande:liste-debit", "panneau:debit"],
  ["commande:gerer-reperes", "panneau:reperes"],
  ["commande:controler", "panneau:controle"],
  ["commande:composant-dynamique", "panneau:dynamique"],
  ["commande:emplacement", "panneau:emplacement"],
  ["commande:scripts", "panneau:scripts"],
  ["commande:numerotation", "panneau:numerotation"],
  ["commande:niveaux", "panneau:niveaux"],
  ["commande:locaux", "panneau:locaux"],
  ["commande:plan-vectoriel", "panneau:plan-vectoriel"],
  ["commande:feuilles", "panneau:feuilles"],
  ["commande:reserves", "panneau:reserves"],
  ["commande:enveloppe", "panneau:enveloppe"],
  ["commande:partager-lien", "panneau:consultations"],
  ["commande:fonds", "panneau:fonds"],
  ["commande:references", "panneau:references"],
  ["commande:pdf-recu", "panneau:pdf-recu"],
  ["commande:feuilles-dxf", "panneau:feuilles-dxf"],
  ["commande:statut-travaux", "panneau:statut-travaux"],
  ["commande:ifc-structure", "panneau:ifc-structure"],
  ["commande:import-ifc", "panneau:import-ifc"],
  ["commande:import-fabricant", "panneau:import-fabricant"],
  ["commande:import-kml", "panneau:import-kml"],
  ["commande:redresser-photo", "panneau:redressement"],
  ["commande:visionneuse", "panneau:visionneuse"],
  ["commande:lot-echange", "panneau:lot-echange"],
  ["commande:nuage", "panneau:nuage"],
  ["commande:telemetre", "panneau:telemetre"],
  ["commande:plan-de-vol", "panneau:plan-de-vol"],
  ["commande:scene-presentation", "panneau:scene-presentation"],
  ["commande:publier-presentation", "panneau:publication"],
  ["commande:variantes", "panneau:variantes"],
  ["commande:bibliotheque", "panneau:bibliotheque"],
  ["commande:elevations", "panneau:elevations"],
  ["outil:garde-corps", "panneau:garde-corps"],
  ["outil:rampe", "panneau:rampe"],
  ["outil:menuiserie", "panneau:menuiserie"],
  ["outil:sol-plinthes", "panneau:sol-plinthes"],
  ["commande:types-murs", "panneau:types-murs"],
  ["commande:scinder-mur", "panneau:scinder-mur"],
  ["commande:joindre-murs", "panneau:joindre-murs"],
  ["commande:reseaux-electriques", "panneau:reseaux-electriques"],
  ["commande:optimiser-decoupe", "panneau:plan-decoupe"],
  ["commande:session-dessin", "panneau:session-dessin"],
  ["commande:terrain-site", "panneau:terrain-site"],
  ["commande:agents", "panneau:agents"],
  ["commande:propositions", "panneau:propositions"],
  ["commande:reduire-maillage", "panneau:reduire-maillage"],
  ["commande:volume-batiment", "panneau:volume-batiment"],
  ["commande:murs-scan", "panneau:murs-scan"],
  ["commande:conge", "panneau:conge"],
  ["commande:menuiseries", "panneau:menuiseries"],
  ["commande:metres", "panneau:metres"],
  ["commande:metre-classe", "panneau:metre-classe"],
  ["commande:chiffrage", "panneau:chiffrage"],
] as const);

/** Le registre : outils (ordre du catalogue relevé), commandes, panneaux. */
export const REGISTRE_SANDBOX: readonly EntreeSandbox[] = Object.freeze([...outils, ...commandes, ...panneaux]);


/** Le registre est figé : la première entrée de chaque nature et identifiant, comme le ferait une recherche, lue sans parcours. */
let indexDuRegistre: ReadonlyMap<string, EntreeSandbox> | null = null;

/** Entrée du registre par nature et identifiant (`undefined` si absente). */
export function entreeSandbox(nature: NatureEntree, id: string): EntreeSandbox | undefined {
  return indexRegistre().get(`${nature}:${id}`);
}

function indexRegistre(): ReadonlyMap<string, EntreeSandbox> {
  if (indexDuRegistre) return indexDuRegistre;
  const m = new Map<string, EntreeSandbox>();
  for (const e of REGISTRE_SANDBOX) if (!m.has(`${e.nature}:${e.id}`)) m.set(`${e.nature}:${e.id}`, e);
  return (indexDuRegistre = m);
}

function exiger(nature: NatureEntree, id: string): EntreeSandbox {
  const e = entreeSandbox(nature, id);
  if (!e) throw new Error(`Registre du Sandbox : ${nature} « ${id} » absent`);
  return e;
}
/** Entrée d'un outil, d'une commande ou d'un panneau ; une entrée absente est une erreur de programmation. */
export const entreeOutil = (id: string): EntreeSandbox => exiger("outil", id);
export const entreeCommande = (id: string): EntreeSandbox => exiger("commande", id);
export const entreePanneau = (id: string): EntreeSandbox => exiger("panneau", id);

/** Entrées d'une nature, dans l'ordre du registre. */
export const entreesSandbox = (nature: NatureEntree): readonly EntreeSandbox[] => REGISTRE_SANDBOX.filter((e) => e.nature === nature);
