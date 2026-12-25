/**
 * Catalogue déclaratif des outils et panneaux de SketchUp pour le Web, tels que relevés dans
 * `docs/planche/reference/*.md` (sessions en direct du 2026-10-06 et documentation officielle).
 *
 * Règles de rédaction :
 * - rien n'est inventé : un fait absent des références vaut `null` ou porte le statut `non-verifie` ;
 * - `consigneSketchUp` est le texte original de la barre d'état (`#prompt`) ; `consigne` en est la traduction
 *   française fidèle ; une consigne non relevée vaut `null` ;
 * - `statutReleve` : `observe` (vu en direct), `instructor` (texte du panneau Instructor, non éprouvé),
 *   `non-verifie` (documentation seule, ou rien de relevé) ;
 * - les modificateurs portent leur propre statut ; `mode` vaut `null` quand la façon d'agir (bascule ou
 *   maintien) n'a pas été constatée ; `appui` désigne une touche qui agit une fois par pression (Ctrl +/-) ;
 * - `raccourci` est le raccourci Web par défaut relevé, en notation canonique française (`Maj+Espace`,
 *   `Ctrl+Maj+E`), ou `null` ;
 * - les commandes sans étape relevée (AI Assistant, AI Render, Make Component, Weld Edges…) ne figurent pas
 *   dans le catalogue des outils.
 */
import type { ContexteSaisie } from "./saisie-vcb.js";

export type FamilleOutil =
  | "selection"
  | "dessin"
  | "modification"
  | "mesure"
  | "annotation"
  | "camera"
  | "solide"
  | "materiau";

/** `menu-contextuel` : commande lancée depuis le clic droit (Divide). */
export type EmplacementOutil = "barre" | "grille" | "menu-contextuel";
/** `fadi` : écart propre à Fadi, absent de SketchUp, déclaré (cahier-planche, légende des statuts). */
export type StatutReleve = "observe" | "instructor" | "non-verifie" | "fadi";
export type Offre = "gratuite" | "payante";

export type ToucheModificatrice =
  | "Maj"
  | "Ctrl"
  | "Alt"
  | "Maj+Ctrl"
  | "Maj+Alt"
  | "Ctrl +"
  | "Ctrl -"
  | "Flèche haut"
  | "Flèche bas"
  | "Flèche gauche"
  | "Flèche droite";

export type ModeModificateur = "bascule" | "maintenu" | "appui";

export type InferenceId =
  | "origine"
  | "extremite"
  | "milieu"
  | "sur-arete"
  | "sur-face"
  | "centre"
  | "axe-rouge"
  | "axe-vert"
  | "axe-bleu"
  | "depuis-point"
  | "parallele"
  | "perpendiculaire"
  | "parallele-arete"
  | "tangente-sommet"
  | "carre"
  | "section-doree"
  | "demi-cercle"
  | "sur-ligne"
  | "contraint-ligne"
  | "contraint-plan"
  | "plan-libre";

/** Libellés originaux des infobulles d'inférence (outils-dessin § 4, § 15.3 ; outils-modification § 0.6). */
export const INFERENCES: Readonly<Record<InferenceId, { readonly libelle: string; readonly libelleSketchUp: string | null }>> = {
  origine: { libelle: "Origine", libelleSketchUp: "Origin" },
  extremite: { libelle: "Extrémité", libelleSketchUp: "Endpoint" },
  milieu: { libelle: "Milieu", libelleSketchUp: "Midpoint" },
  "sur-arete": { libelle: "Sur l'arête", libelleSketchUp: "On Edge" },
  "sur-face": { libelle: "Sur la face", libelleSketchUp: "On Face" },
  centre: { libelle: "Centre", libelleSketchUp: "Center" },
  "axe-rouge": { libelle: "Sur l'axe rouge", libelleSketchUp: "On Red Axis" },
  "axe-vert": { libelle: "Sur l'axe vert", libelleSketchUp: "On Green Axis" },
  "axe-bleu": { libelle: "Sur l'axe bleu", libelleSketchUp: "On Blue Axis" },
  "depuis-point": { libelle: "Depuis le point", libelleSketchUp: "From Point" },
  parallele: { libelle: "Parallèle", libelleSketchUp: null },
  perpendiculaire: { libelle: "Perpendiculaire", libelleSketchUp: null },
  "parallele-arete": { libelle: "Parallèle à l'arête", libelleSketchUp: "Parallel to Edge" },
  "tangente-sommet": { libelle: "Tangente au sommet", libelleSketchUp: "Tangent at Vertex" },
  carre: { libelle: "Carré", libelleSketchUp: "Square" },
  "section-doree": { libelle: "Section dorée", libelleSketchUp: "Golden Section" },
  "demi-cercle": { libelle: "Demi-cercle", libelleSketchUp: "Half Circle" },
  "sur-ligne": { libelle: "Sur la ligne", libelleSketchUp: "On Line" },
  "contraint-ligne": { libelle: "Contraint sur la ligne", libelleSketchUp: "Constrained on Line" },
  "contraint-plan": { libelle: "Contraint sur le plan", libelleSketchUp: "Constrained on Plane" },
  "plan-libre": { libelle: "Plan non verrouillé", libelleSketchUp: "Unlocked plane" },
};

export interface EtapeOutil {
  /** Variante d'état (ex. « avec sélection préalable », « mode copie ») ; null pour l'étape nominale. */
  readonly condition: string | null;
  readonly consigne: string | null;
  readonly consigneSketchUp: string | null;
  readonly libelleMesures: string | null;
  readonly libelleMesuresSketchUp: string | null;
  /** Valeur affichée dans le champ Mesures à l'entrée de l'étape, si relevée. */
  readonly valeurInitiale: string | null;
  /** Ce que le champ Mesures accepte à cette étape ; null si non relevé. */
  readonly saisie: ContexteSaisie | null;
}

export interface Modificateur {
  readonly touche: ToucheModificatrice;
  readonly mode: ModeModificateur | null;
  readonly effet: string;
  readonly statutReleve: StatutReleve;
}

export interface Outil {
  readonly id: string;
  readonly libelle: string;
  readonly libelleSketchUp: string;
  readonly famille: FamilleOutil;
  readonly raccourci: string | null;
  readonly emplacement: EmplacementOutil;
  readonly etapes: readonly EtapeOutil[];
  readonly modificateurs: readonly Modificateur[];
  readonly inferences: readonly InferenceId[];
  readonly apresFin: string | null;
  readonly offre: Offre;
  readonly sourceReference: string;
  readonly statutReleve: StatutReleve;
}

// ---------------------------------------------------------------------------------------------------------
// Aides de rédaction

interface OptionsEtape {
  readonly condition?: string;
  readonly valeurInitiale?: string;
}

function e(
  consigneSketchUp: string | null,
  consigne: string | null,
  libelleMesuresSketchUp: string | null,
  libelleMesures: string | null,
  attendu: ContexteSaisie["attendu"] | null,
  options: OptionsEtape = {},
): EtapeOutil {
  return {
    condition: options.condition ?? null,
    consigne,
    consigneSketchUp,
    libelleMesures,
    libelleMesuresSketchUp,
    valeurInitiale: options.valeurInitiale ?? null,
    saisie: attendu === null ? null : { attendu },
  };
}

const m = (
  touche: ToucheModificatrice,
  mode: ModeModificateur | null,
  effet: string,
  statutReleve: StatutReleve,
): Modificateur => ({ touche, mode, effet, statutReleve });

/** Flèches de verrouillage de direction (→ rouge, ← vert, ↑ bleu, ↓ parallèle/perpendiculaire). */
function flechesDirection(statut: StatutReleve, quoi = "la direction d'inférence"): Modificateur[] {
  return [
    m("Flèche droite", "bascule", `Verrouille ${quoi} sur l'axe rouge (2e appui : déverrouille).`, statut),
    m("Flèche gauche", "bascule", `Verrouille ${quoi} sur l'axe vert (2e appui : déverrouille).`, statut),
    m("Flèche haut", "bascule", `Verrouille ${quoi} sur l'axe bleu (2e appui : déverrouille).`, statut),
    m(
      "Flèche bas",
      "bascule",
      `Verrouille ${quoi} parallèlement/perpendiculairement à la dernière arête survolée.`,
      statut,
    ),
  ];
}

/** Flèches de verrouillage du plan ou de la normale (formes, rapporteur avant le 1er clic). */
function flechesPlan(statut: StatutReleve, quoi = "le plan de dessin"): Modificateur[] {
  return [
    m("Flèche droite", "bascule", `Verrouille ${quoi} perpendiculairement à l'axe rouge.`, statut),
    m("Flèche gauche", "bascule", `Verrouille ${quoi} perpendiculairement à l'axe vert.`, statut),
    m("Flèche haut", "bascule", `Verrouille ${quoi} perpendiculairement à l'axe bleu.`, statut),
    m("Flèche bas", "bascule", `Verrouille ${quoi} parallèlement à la géométrie inférée.`, statut),
  ];
}

const SEGMENTS_PLUS_MOINS = (statut: StatutReleve): Modificateur[] => [
  m("Ctrl +", "appui", "Ajoute un segment (bornes 3 à 999).", statut),
  m("Ctrl -", "appui", "Retire un segment (bornes 3 à 999).", statut),
];

const SEG_EN = "Use Ctrl '+' or Ctrl '-' to change the number of segments.";
const SEG_FR = "Utilisez Ctrl « + » ou Ctrl « - » pour changer le nombre de segments.";
const FLECHES_DIR_EN = "Arrow Keys = Toggle Lock Inference Direction.";
const FLECHES_DIR_FR = "Flèches = Verrouiller/déverrouiller la direction d'inférence.";
const FLECHES_PLAN_EN = "Arrow Keys = Toggle Lock Drawing Plane.";
const FLECHES_PLAN_FR = "Flèches = Verrouiller/déverrouiller le plan de dessin.";

const R_DESSIN = "outils-dessin.md";
const R_MODIF = "outils-modification.md";
const R_COMPL = "complements-modification.md";
const R_MESURE = "mesure-camera-panneaux.md";
const R_DOC = "doc-officielle.md";
const R_PANN = "complements-panneaux.md";

// ---------------------------------------------------------------------------------------------------------
// Outils

export const OUTILS: readonly Outil[] = [
  // ----- Sélection
  {
    id: "selection",
    libelle: "Sélectionner",
    libelleSketchUp: "Select",
    famille: "selection",
    raccourci: "Espace",
    emplacement: "barre",
    etapes: [
      e(
        "Click or drag to select objects. Shift = Add/Subtract. Ctrl = Add. Shift + Ctrl = Subtract.",
        "Cliquez ou faites glisser pour sélectionner des objets. Maj = Ajouter/Retirer. Ctrl = Ajouter. Maj + Ctrl = Retirer.",
        "Measurements",
        "Mesures",
        "aucune",
      ),
    ],
    modificateurs: [
      m("Maj", "maintenu", "Bascule : ajoute l'élément s'il est absent, le retire s'il est présent.", "observe"),
      m("Ctrl", "maintenu", "Ajoute uniquement (un élément déjà sélectionné le reste).", "observe"),
      m("Maj+Ctrl", "maintenu", "Retire uniquement.", "observe"),
    ],
    inferences: [],
    apresFin:
      "Sans modificateur, un clic remplace la sélection ; clic dans le vide = tout désélectionner. Double-clic sur une face = face + arêtes bordantes ; triple-clic = tout le connecté. Fenêtre gauche → droite = entièrement contenu ; droite → gauche = tout ce qui est touché. Double-clic sur un groupe = l'éditer ; Échap en sort.",
    offre: "gratuite",
    sourceReference: `${R_DESSIN} § 1 ; ${R_COMPL} § 3.2`,
    statutReleve: "observe",
  },
  {
    id: "lasso",
    libelle: "Lasso",
    libelleSketchUp: "Lasso",
    famille: "selection",
    raccourci: "Maj+Espace",
    emplacement: "grille",
    etapes: [
      e(
        "Click or click and drag to draw selection bounds. | Shift = Add/Subtract. | Ctrl = Add. | Shift + Ctrl = Subtract.",
        "Cliquez, ou cliquez et faites glisser, pour tracer le contour de sélection. | Maj = Ajouter/Retirer. | Ctrl = Ajouter. | Maj + Ctrl = Retirer.",
        "Measurements",
        "Mesures",
        "aucune",
      ),
      e(
        "Double click to close selection bounds.",
        "Double-cliquez pour fermer le contour de sélection.",
        "Measurements",
        "Mesures",
        "aucune",
      ),
    ],
    modificateurs: [
      m("Maj", null, "Ajoute/retire (mêmes modificateurs que Sélectionner).", "instructor"),
      m("Ctrl", null, "Ajoute.", "instructor"),
      m("Maj+Ctrl", null, "Retire.", "instructor"),
    ],
    inferences: [],
    apresFin:
      "Contour polygonal par clics, fermé par double-clic. Sens horaire à l'écran = sélection fenêtre ; anti-horaire = sélection croisée.",
    offre: "gratuite",
    sourceReference: `${R_DESSIN} § 2`,
    statutReleve: "observe",
  },
  {
    id: "gomme",
    libelle: "Gomme",
    libelleSketchUp: "Eraser",
    famille: "modification",
    raccourci: "E",
    emplacement: "barre",
    etapes: [
      e(
        "Click or drag to erase items. | Ctrl = Toggle Soften/Smooth. | Alt = Toggle Unsmooth/Unhide. | Shift = Toggle Hide.",
        "Cliquez ou faites glisser pour effacer des éléments. | Ctrl = Adoucir/lisser. | Alt = Annuler le lissage/réafficher. | Maj = Masquer.",
        "Measurements",
        "Mesures",
        "aucune",
      ),
      e(
        "Click or drag to soften/smooth edges.",
        "Cliquez ou faites glisser pour adoucir/lisser des arêtes.",
        "Measurements",
        "Mesures",
        "aucune",
        { condition: "Ctrl maintenu" },
      ),
      e(
        "Click or drag to hide items.",
        "Cliquez ou faites glisser pour masquer des éléments.",
        "Measurements",
        "Mesures",
        "aucune",
        { condition: "Maj maintenu" },
      ),
      e(
        "Click or drag to unsmooth/unhide items.",
        "Cliquez ou faites glisser pour annuler le lissage/réafficher des éléments.",
        "Measurements",
        "Mesures",
        "aucune",
        { condition: "Alt maintenu" },
      ),
    ],
    modificateurs: [
      m("Ctrl", "maintenu", "Adoucit/lisse les arêtes au lieu de les effacer.", "observe"),
      m("Maj", "maintenu", "Masque au lieu d'effacer.", "observe"),
      m("Alt", "maintenu", "Annule le lissage / réaffiche.", "observe"),
      m("Maj+Ctrl", null, "Retire de la liste en cours de gommage.", "instructor"),
    ],
    inferences: [],
    apresFin:
      "L'arête est effacée avec les faces qui en dépendent ; une courbe (polygone, arc) est effacée en entier. En glisser, l'effacement a lieu au relâchement.",
    offre: "gratuite",
    sourceReference: `${R_DESSIN} § 3 ; ${R_COMPL} § 4`,
    statutReleve: "observe",
  },

  // ----- Dessin
  {
    id: "ligne",
    libelle: "Ligne",
    libelleSketchUp: "Line",
    famille: "dessin",
    raccourci: "L",
    emplacement: "barre",
    etapes: [
      e(
        `Click to set first endpoint. | ${FLECHES_DIR_EN}`,
        `Cliquez pour placer la première extrémité. | ${FLECHES_DIR_FR}`,
        "Length",
        "Longueur",
        null,
      ),
      e(
        `Click to set second endpoint or enter length. | Alt = Toggle Linear Inferences (All On). | ${FLECHES_DIR_EN}`,
        `Cliquez pour placer la seconde extrémité ou saisissez la longueur. | Alt = Inférences linéaires (toutes actives). | ${FLECHES_DIR_FR}`,
        "Length",
        "Longueur",
        "longueur-ou-point",
      ),
    ],
    modificateurs: [
      ...flechesDirection("observe"),
      m("Maj", "maintenu", "Verrouille la direction de l'inférence courante.", "observe"),
      m(
        "Alt",
        "bascule",
        "Au relâchement, les inférences linéaires passent tour à tour de toutes actives à toutes désactivées, puis à parallèle/perpendiculaire seulement.",
        "observe",
      ),
    ],
    inferences: [
      "origine",
      "extremite",
      "milieu",
      "sur-arete",
      "sur-face",
      "axe-rouge",
      "axe-vert",
      "axe-bleu",
      "depuis-point",
      "parallele",
      "perpendiculaire",
      "contraint-ligne",
    ],
    apresFin:
      "Enchaînement : le point final devient le départ du segment suivant. Fermer une boucle coplanaire crée la face et termine la chaîne ; une ligne en travers d'une face la coupe en deux.",
    offre: "gratuite",
    sourceReference: `${R_DESSIN} § 4 ; ${R_COMPL} § 7`,
    statutReleve: "observe",
  },
  {
    id: "main-levee",
    libelle: "Main levée",
    libelleSketchUp: "Freehand",
    famille: "dessin",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e(
        `Click and drag to draw a freehand curve. | ${FLECHES_PLAN_EN}`,
        `Cliquez et faites glisser pour tracer une courbe à main levée. | ${FLECHES_PLAN_FR}`,
        "Measurements",
        "Mesures",
        "aucune",
      ),
    ],
    modificateurs: [
      ...flechesPlan("instructor"),
      m("Ctrl -", "appui", "Diminue le nombre de segments de la dernière courbe, juste après sa création.", "instructor"),
      m("Ctrl +", "appui", "Augmente le nombre de segments de la dernière courbe, juste après sa création.", "instructor"),
    ],
    inferences: [],
    apresFin: "Une courbe polyligne est créée le long du trajet ; l'outil reste actif.",
    offre: "gratuite",
    sourceReference: `${R_DESSIN} § 13`,
    statutReleve: "observe",
  },
  {
    id: "rectangle",
    libelle: "Rectangle",
    libelleSketchUp: "Rectangle",
    famille: "dessin",
    raccourci: "R",
    emplacement: "barre",
    etapes: [
      e(
        `Click to set first corner. | Ctrl = Toggle Select Center. | ${FLECHES_PLAN_EN}`,
        `Cliquez pour placer le premier coin. | Ctrl = Partir du centre. | ${FLECHES_PLAN_FR}`,
        "Dimensions",
        "Dimensions",
        null,
      ),
      e(
        `Click to set opposite corner or enter length, width. | Ctrl = Toggle Draw From Center. | ${FLECHES_PLAN_EN}`,
        `Cliquez pour placer le coin opposé ou saisissez longueur, largeur. | Ctrl = Dessiner depuis le centre. | ${FLECHES_PLAN_FR}`,
        "Dimensions",
        "Dimensions",
        "dimensions2",
      ),
      e("Click to set center.", "Cliquez pour placer le centre.", "Dimensions", "Dimensions", null, {
        condition: "mode centre",
      }),
      e(
        "Click to set corner or enter length, width.",
        "Cliquez pour placer un coin ou saisissez longueur, largeur.",
        "Dimensions",
        "Dimensions",
        "dimensions2",
        { condition: "mode centre" },
      ),
    ],
    modificateurs: [
      m("Ctrl", "bascule", "Dessin depuis le centre ; le mode reste actif jusqu'au prochain appui.", "observe"),
      m("Flèche droite", "bascule", "Verrouille le plan de dessin perpendiculairement à l'axe rouge.", "observe"),
      m("Flèche gauche", "bascule", "Verrouille le plan de dessin perpendiculairement à l'axe vert.", "instructor"),
      m("Flèche haut", "bascule", "Verrouille le plan de dessin perpendiculairement à l'axe bleu.", "instructor"),
      m("Flèche bas", "bascule", "Verrouille le plan de dessin parallèlement à la géométrie inférée.", "instructor"),
      m("Maj", "maintenu", "Verrouille le plan inféré courant.", "instructor"),
    ],
    inferences: ["parallele-arete", "carre", "section-doree", "contraint-plan"],
    apresFin:
      "La face est créée ; l'outil reste actif. Le sens suit le quadrant du curseur (1re valeur sur le rouge, 2e sur le vert). Le champ garde la saisie (4m,3m).",
    offre: "gratuite",
    sourceReference: `${R_DESSIN} § 5`,
    statutReleve: "observe",
  },
  {
    id: "rectangle-pivote",
    libelle: "Rectangle pivoté",
    libelleSketchUp: "Rotated Rectangle",
    famille: "dessin",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e("Select first corner.", "Sélectionnez le premier coin.", null, null, null),
      e(
        "Select second corner or enter value. Alt = lock protractor plane.",
        "Sélectionnez le deuxième coin ou saisissez une valeur. Alt = verrouiller le plan du rapporteur.",
        "Length, Angle",
        "Longueur, angle",
        "longueur-angle",
      ),
      e(
        "Select third corner or enter value(s). Alt = set protractor baseline.",
        "Sélectionnez le troisième coin ou saisissez une ou des valeurs. Alt = définir la ligne de base du rapporteur.",
        "Width, Angle",
        "Largeur, angle",
        "longueur-angle",
      ),
    ],
    modificateurs: [
      m("Alt", null, "Après le 1er clic : verrouille le plan du 1er côté ; après le 2e : définit la ligne de base du rapporteur.", "instructor"),
      m("Maj", null, "Verrouille l'inférence.", "instructor"),
      ...flechesPlan("instructor", "l'axe de rotation du rapporteur (avant le 1er clic)"),
    ],
    inferences: ["plan-libre", "sur-ligne"],
    apresFin: "La face est créée ; le champ affiche ensuite « Dimensions » (ex. 3.00 m, 2.00 m).",
    offre: "gratuite",
    sourceReference: `${R_DESSIN} § 6`,
    statutReleve: "observe",
  },
  {
    id: "cercle",
    libelle: "Cercle",
    libelleSketchUp: "Circle",
    famille: "dessin",
    raccourci: "C",
    emplacement: "grille",
    etapes: [
      e(`Select center point. ${SEG_EN}`, `Sélectionnez le centre. ${SEG_FR}`, "Sides", "Côtés", "cotes", {
        valeurInitiale: "24",
      }),
      e(`Select point on edge. ${SEG_EN}`, `Sélectionnez un point sur le bord. ${SEG_FR}`, "Radius", "Rayon", "rayon"),
    ],
    modificateurs: [
      ...SEGMENTS_PLUS_MOINS("observe"),
      m("Flèche gauche", "bascule", "Avant le 1er clic : normale verrouillée sur l'axe vert (cercle vertical).", "observe"),
      m("Flèche droite", "bascule", "Avant le 1er clic : normale verrouillée sur l'axe rouge.", "instructor"),
      m("Flèche haut", "bascule", "Avant le 1er clic : normale verrouillée sur l'axe bleu.", "instructor"),
      m("Flèche bas", "bascule", "Avant le 1er clic : normale parallèle à la géométrie inférée.", "instructor"),
      m("Maj", null, "Verrouille l'inférence.", "instructor"),
    ],
    inferences: [],
    apresFin:
      "La face est créée. Le nombre de côtés est mémorisé pour le cercle suivant ; un rayon ou « Ns » tapé juste après modifie le dernier cercle. Hors bornes, une alerte rappelle que le nombre de segments d'une courbe va de 3 à 999.",
    offre: "gratuite",
    sourceReference: `${R_DESSIN} § 7`,
    statutReleve: "observe",
  },
  {
    id: "polygone",
    libelle: "Polygone",
    libelleSketchUp: "Polygon",
    famille: "dessin",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e(`Select center point. ${SEG_EN}`, `Sélectionnez le centre. ${SEG_FR}`, "Sides", "Côtés", "cotes", {
        valeurInitiale: "6",
      }),
      e(
        `Select point on edge. Ctrl = circumscribed. ${SEG_EN}`,
        `Sélectionnez un point sur le bord. Ctrl = circonscrit. ${SEG_FR}`,
        "Inscribed Radius",
        "Rayon inscrit",
        "rayon",
      ),
      e(
        `Select point on edge. Ctrl = inscribed. ${SEG_EN}`,
        `Sélectionnez un point sur le bord. Ctrl = inscrit. ${SEG_FR}`,
        "Circumscribed Radius",
        "Rayon circonscrit",
        "rayon",
        { condition: "après Ctrl (mode circonscrit)" },
      ),
    ],
    modificateurs: [
      m(
        "Ctrl",
        "bascule",
        "Bascule rayon inscrit (jusqu'à un sommet, défaut) / circonscrit (jusqu'au milieu d'un côté, apothème).",
        "observe",
      ),
      ...SEGMENTS_PLUS_MOINS("instructor"),
      ...flechesPlan("instructor", "la normale (avant le 1er clic)"),
    ],
    inferences: [],
    apresFin: "La face est créée ; le polygone est une seule courbe (la gomme efface tout le polygone et sa face).",
    offre: "gratuite",
    sourceReference: `${R_DESSIN} § 8`,
    statutReleve: "observe",
  },
  {
    id: "arc",
    libelle: "Arc",
    libelleSketchUp: "Arc",
    famille: "dessin",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e(`Select center point. ${SEG_EN}`, `Sélectionnez le centre. ${SEG_FR}`, "Sides", "Côtés", "cotes", {
        valeurInitiale: "12",
      }),
      e(
        "Select first arc point or enter radius.",
        "Sélectionnez le premier point de l'arc ou saisissez le rayon.",
        "Length",
        "Longueur",
        "arc",
      ),
      e(
        "Select second arc point or enter angle.",
        "Sélectionnez le second point de l'arc ou saisissez l'angle.",
        "Angle",
        "Angle",
        "angle-arc",
      ),
    ],
    modificateurs: [
      ...SEGMENTS_PLUS_MOINS("instructor"),
      ...flechesPlan("instructor", "l'axe de rotation du rapporteur (avant le 1er clic)"),
    ],
    inferences: ["plan-libre", "axe-rouge", "extremite"],
    apresFin: "Une courbe seule, sans face ni rayons.",
    offre: "gratuite",
    sourceReference: `${R_DESSIN} § 9`,
    statutReleve: "observe",
  },
  {
    id: "arc-2-points",
    libelle: "Arc 2 points",
    libelleSketchUp: "2 Point Arc",
    famille: "dessin",
    raccourci: "A",
    emplacement: "grille",
    etapes: [
      e(
        `Click to set start point. | ${SEG_EN} | ${FLECHES_DIR_EN}`,
        `Cliquez pour placer le point de départ. | ${SEG_FR} | ${FLECHES_DIR_FR}`,
        "Sides",
        "Côtés",
        "cotes",
        { valeurInitiale: "12" },
      ),
      e(
        "Click to set end point or enter length.",
        "Cliquez pour placer le point final ou saisissez la longueur.",
        "Length",
        "Longueur",
        "arc",
      ),
      e(
        "Click to set bulge or enter distance.",
        "Cliquez pour fixer la flèche ou saisissez la distance.",
        "Bulge",
        "Flèche",
        "arc",
      ),
    ],
    modificateurs: [
      ...SEGMENTS_PLUS_MOINS("observe"),
      m(
        "Alt",
        "bascule",
        "Verrouille la tangence (partant d'une extrémité) : 2 clics suffisent et les arcs tangents s'enchaînent.",
        "observe",
      ),
      ...flechesDirection("instructor", "la direction"),
      m("Maj", null, "Verrouille l'inférence.", "instructor"),
    ],
    inferences: ["extremite", "tangente-sommet", "demi-cercle"],
    apresFin:
      "Une courbe sans face. Un double-clic au point final, depuis l'extrémité d'un arc, crée directement l'arc tangent. « Ns » tapé juste après reconstruit l'arc.",
    offre: "gratuite",
    sourceReference: `${R_DESSIN} § 10 ; ${R_COMPL} § 8`,
    statutReleve: "observe",
  },
  {
    id: "arc-3-points",
    libelle: "Arc 3 points",
    libelleSketchUp: "3 Point Arc",
    famille: "dessin",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e("Click to set start point.", "Cliquez pour placer le point de départ.", "Sides", "Côtés", "cotes", {
        valeurInitiale: "12",
      }),
      e(
        "Click to set second point or enter length.",
        "Cliquez pour placer le deuxième point ou saisissez la longueur.",
        "Length",
        "Longueur",
        "longueur",
      ),
      e(
        "Click to set end point or enter angle.",
        "Cliquez pour placer le point final ou saisissez l'angle.",
        "Angle",
        "Angle",
        "angle-arc",
      ),
    ],
    modificateurs: [
      m("Alt", null, "Verrouille la tangence.", "instructor"),
      m("Maj", null, "Verrouille l'inférence.", "instructor"),
      ...SEGMENTS_PLUS_MOINS("instructor"),
    ],
    inferences: [],
    apresFin: "L'arc passe toujours par le 2e point ; une courbe sans face.",
    offre: "gratuite",
    sourceReference: `${R_DESSIN} § 11`,
    statutReleve: "observe",
  },
  {
    id: "secteur",
    libelle: "Secteur",
    libelleSketchUp: "Pie",
    famille: "dessin",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e(`Select center point. ${SEG_EN}`, `Sélectionnez le centre. ${SEG_FR}`, "Sides", "Côtés", "cotes", {
        valeurInitiale: "12",
      }),
      e(
        "Select first arc point or enter radius.",
        "Sélectionnez le premier point de l'arc ou saisissez le rayon.",
        "Length",
        "Longueur",
        "arc",
      ),
      e(
        "Select second arc point or enter angle.",
        "Sélectionnez le second point de l'arc ou saisissez l'angle.",
        "Angle",
        "Angle",
        "angle-arc",
      ),
    ],
    modificateurs: [...SEGMENTS_PLUS_MOINS("non-verifie")],
    inferences: ["plan-libre"],
    apresFin: "Un secteur fermé (arc + 2 rayons) avec sa face, créée automatiquement.",
    offre: "gratuite",
    sourceReference: `${R_DESSIN} § 12`,
    statutReleve: "observe",
  },
  {
    id: "courbe-bezier",
    libelle: "Courbe de Bézier",
    libelleSketchUp: "—",
    famille: "dessin",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e(
        "Click a corner point, or press and drag a smooth point. Backspace removes the last point; Enter or double-click finishes; click the first point to close.",
        "Cliquez un point d'angle, ou appuyez et glissez pour un point lisse. Retour arrière retire le dernier point ; Entrée ou double-clic termine ; un clic sur le premier point ferme.",
        "Segments",
        "Segments",
        "cotes",
        { valeurInitiale: "48" },
      ),
    ],
    modificateurs: [],
    inferences: ["sur-face"],
    apresFin: "Une seule courbe est créée en un pas, ses segments répartis selon la courbure ; fermée et plane, elle reçoit sa face. L'outil reste actif.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-courbes-libres.md § 1",
    statutReleve: "fadi",
  },
  {
    id: "courbe-points",
    libelle: "Courbe par points",
    libelleSketchUp: "—",
    famille: "dessin",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e(
        "Click the points the curve passes through. Backspace removes the last point; Enter or double-click finishes; click the first point to close.",
        "Cliquez les points par lesquels passe la courbe. Retour arrière retire le dernier point ; Entrée ou double-clic termine ; un clic sur le premier point ferme.",
        "Segments",
        "Segments",
        "cotes",
        { valeurInitiale: "48" },
      ),
    ],
    modificateurs: [],
    inferences: ["sur-face"],
    apresFin: "Une seule courbe est créée en un pas, passant par chaque point ; fermée et plane, elle reçoit sa face. L'outil reste actif.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-courbes-libres.md § 2",
    statutReleve: "fadi",
  },
  {
    id: "modifier-courbe",
    libelle: "Modifier la courbe",
    libelleSketchUp: "—",
    famille: "dessin",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e(
        "Drag a point or a handle; click the curve to add a point; click a point then Delete to remove it; double-click a point to switch corner and smooth. Escape leaves the curve.",
        "Glissez un point ou une poignée ; cliquez la courbe pour ajouter un point ; cliquez un point puis Suppr pour le retirer ; double-cliquez un point pour passer d'angle à lisse. Échap quitte la courbe.",
        "Distance",
        "Distance",
        "longueur",
      ),
    ],
    modificateurs: [],
    inferences: ["sur-face"],
    apresFin: "Chaque geste modifie la courbe en un pas ; sa face, si elle est fermée, est recalculée. L'outil reste actif sur la courbe.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-courbes-libres.md § 6",
    statutReleve: "fadi",
  },
  {
    id: "texte-3d",
    libelle: "Texte 3D",
    libelleSketchUp: "3D Text",
    famille: "dessin",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e(null, null, null, null, null, { condition: "boîte de dialogue « Créer un texte 3D »" }),
      e("Place 3D text 3D Text.", "Placez le texte 3D.", null, null, null),
    ],
    modificateurs: [],
    inferences: ["extremite"],
    apresFin:
      "Le texte (un composant) suit le curseur puis est posé au clic ; il est alors sélectionné et l'outil passe à Déplacer.",
    offre: "gratuite",
    sourceReference: `${R_DESSIN} § 14`,
    statutReleve: "observe",
  },
  {
    id: "profile",
    libelle: "Profilé",
    libelleSketchUp: "Profile",
    famille: "dessin",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e("Click the start of the member.", "Cliquez le début de la pièce.", "Length", "Longueur", "longueur", { condition: "section choisie dans le panneau Profilés" }),
      e("Click the end of the member, or type its length.", "Cliquez la fin de la pièce, ou tapez sa longueur.", "Length", "Longueur", "longueur"),
    ],
    modificateurs: [m("Ctrl", null, "Fait défiler le point de placement de la section.", "fadi"), m("Alt", null, "Tourne la section de 90° autour de l'axe.", "fadi")],
    inferences: ["extremite", "milieu", "sur-arete", "sur-face"],
    apresFin: "La pièce (un composant portant sa section, sa source et son placement) est posée et sélectionnée ; l'outil revient à l'étape 1.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-profiles.md § 1",
    statutReleve: "fadi",
  },
  {
    id: "mur",
    libelle: "Mur",
    libelleSketchUp: "Wall",
    famille: "dessin",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e("Click the start of the wall axis.", "Cliquez le début de l'axe du mur.", "Length", "Longueur", "longueur", { condition: "épaisseur et hauteur saisies dans la barre d'options" }),
      e("Click the next point or type a length; Enter or double-click ends, Esc cancels the current segment.", "Cliquez le point suivant ou tapez une longueur ; Entrée ou double-clic termine, Échap annule le segment en cours.", "Length", "Longueur", "longueur"),
    ],
    modificateurs: [m("Ctrl", null, "Fait défiler le côté de référence : axe, nu intérieur, nu extérieur.", "fadi")],
    inferences: ["extremite", "milieu", "sur-arete", "sur-face"],
    apresFin: "Le mur (un groupe extrudé de sa hauteur, onglets en L, arrêt en T) est posé et sélectionné en un pas ; l'outil revient à l'étape 1.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-murs.md § 1",
    statutReleve: "fadi",
  },
  {
    id: "baie",
    libelle: "Baie",
    libelleSketchUp: "—",
    famille: "dessin",
    raccourci: null,
    emplacement: "grille",
    etapes: [e("Click in a wall to place the opening, or type the distance to the nearest end.", "Cliquez dans un mur pour poser la baie, ou tapez la distance au bout le plus proche.", "Distance", "Distance", "longueur", { condition: "largeur, hauteur et allège saisies dans la barre d'options" })],
    modificateurs: [m("Ctrl", null, "Fait passer la main de la baie de gauche à droite.", "fadi")],
    inferences: ["sur-face"],
    apresFin: "La baie est posée dans le mur, percé de part en part en un pas ; le mur est sélectionné et l'outil reste actif.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-baies.md § 1",
    statutReleve: "fadi",
  },
  {
    id: "dalle",
    libelle: "Dalle",
    libelleSketchUp: "—",
    famille: "dessin",
    raccourci: null,
    emplacement: "grille",
    etapes: [e("Click the next point of the outline; Enter closes the outline. Shift: floor opening.", "Cliquez le point suivant du contour ; Entrée ferme le contour. Maj : trémie.", "Length", "Longueur", "longueur", { condition: "épaisseur et décalage saisis dans la barre d'options" })],
    modificateurs: [m("Maj", null, "Passe du contour de dalle au contour de trémie, et retour.", "fadi")],
    inferences: ["sur-face"],
    apresFin: "La dalle est posée en un pas, dessus au plan de travail plus le décalage, épaisseur vers le bas ; elle est sélectionnée et l'outil reste actif.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-dalles.md § 1",
    statutReleve: "fadi",
  },
  {
    id: "lire-pente",
    libelle: "Lire la pente",
    libelleSketchUp: "Read Slope",
    famille: "modification",
    raccourci: null,
    emplacement: "grille",
    etapes: [e("Hover a face or an edge; click: pin; Esc: quit.", "Survolez une face ou une arête ; clic : épingler ; Échap : quitter.", null, null, null)],
    modificateurs: [],
    inferences: [],
    apresFin: "Lecture seule : la pente de la face ou de l'arête survolée s'affiche en pourcentage et en degrés, avec le sens de la descente ; un clic l'épingle jusqu'à Échap. Rien n'est modifié.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-modification-deformation.md § 1",
    statutReleve: "fadi",
  },
  {
    id: "pinceau-proprietes",
    libelle: "Pinceau de propriétés",
    libelleSketchUp: "Property Painter",
    famille: "materiau",
    raccourci: null,
    emplacement: "grille",
    etapes: [e("Click the model object, then each object to paint; Shift+click: new model; Esc: finish.", "Cliquez l'objet modèle, puis chaque objet à peindre ; Maj+clic : nouveau modèle ; Échap : terminer.", null, null, null)],
    modificateurs: [],
    inferences: [],
    apresFin: "Chaque objet peint reçoit, en un pas, ce qui est coché dans la barre de l'outil : classe IFC et type, jeux de propriétés (un jeu du même nom est remplacé), balise ; un refus est motivé et ne change rien.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-pinceau-proprietes.md § 1",
    statutReleve: "fadi",
  },
  {
    id: "rendre-coplanaire",
    libelle: "Rendre coplanaire",
    libelleSketchUp: "Make Coplanar",
    famille: "modification",
    raccourci: null,
    emplacement: "grille",
    etapes: [e("Select the vertices (faces, edges), choose the target plane; Enter: apply.", "Sélectionnez les sommets (faces, arêtes), choisissez le plan visé ; Entrée : appliquer.", null, null, null)],
    modificateurs: [],
    inferences: [],
    apresFin: "Les sommets de la sélection vont sur le plan visé (plan moyen, face désignée ou altitude saisie) en un pas ; les faces voisines qui ne restent pas planes sont pliées ; un composant posé plusieurs fois change partout.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-modification-deformation.md § 2",
    statutReleve: "fadi",
  },
  {
    id: "etirer",
    libelle: "Étirer",
    libelleSketchUp: "Stretch",
    famille: "modification",
    raccourci: null,
    emplacement: "grille",
    etapes: [e("Click the first plane (arrows: change axis), then the second; type the elongation or click; Enter: apply.", "Cliquez le premier plan (flèches : changer d'axe), puis le second ; tapez l'allongement ou cliquez ; Entrée : appliquer.", "Elongation", "Allongement", "longueur")],
    modificateurs: [],
    inferences: [],
    apresFin: "La partie comprise entre les deux plans s'étire, ce qui est au-delà glisse ; par fenêtre, les points pris bougent ; jusqu'à une cible, la boîte se cale sur deux coins. Un pas ; un mur s'étire par son axe et ses baies suivent.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-modification-deformation.md § 4",
    statutReleve: "fadi",
  },
  {
    id: "copier-chemin",
    libelle: "Copier le long d'un chemin",
    libelleSketchUp: "—",
    famille: "modification",
    raccourci: null,
    emplacement: "grille",
    etapes: [e("Select the objects, click an edge (its continuous chain) or a face (its outline), type the value; Enter: apply.", "Sélectionnez les objets, cliquez une arête (sa chaîne continue) ou une face (son contour), tapez la valeur ; Entrée : appliquer.", "Spacing", "Pas", "longueur")],
    modificateurs: [],
    inferences: [],
    apresFin: "Les copies se posent le long du chemin (par pas, par nombre ou ajustées), debout, tournées selon le chemin ou fixes ; la géométrie libre est copiée en groupes. Un pas.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-modification-deformation.md § 5",
    statutReleve: "fadi",
  },
  {
    id: "projeter-face",
    libelle: "Projeter sur une face",
    libelleSketchUp: "—",
    famille: "modification",
    raccourci: null,
    emplacement: "grille",
    etapes: [e("Select the edges, faces or objects to project, click the target face; Enter: apply.", "Sélectionnez les arêtes, faces ou objets à projeter, cliquez la face cible ; Entrée : appliquer.", null, null, null)],
    modificateurs: [],
    inferences: [],
    apresFin: "Les arêtes tombent sur la face cible, perpendiculairement à elle ou selon la vue, coupées à son bord ; elles forment un groupe posé sur la face intacte, ou la découpent. Un pas.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-modification-deformation.md § 7",
    statutReleve: "fadi",
  },
  {
    id: "deformer",
    libelle: "Déformer",
    libelleSketchUp: "—",
    famille: "modification",
    raccourci: null,
    emplacement: "grille",
    etapes: [e("Select the object, choose the mode; drag the handle or type the value; Enter: apply.", "Sélectionnez l'objet, choisissez le mode ; glissez la poignée ou tapez la valeur ; Entrée : appliquer.", "Value", "Valeur", "texte")],
    modificateurs: [],
    inferences: [],
    apresFin: "L'objet s'effile, se tord ou se cisaille le long de l'axe, depuis le point fixe ; les profils courbes et la torsion le redécoupent en tranches adoucies ; un composant posé plusieurs fois change partout. Un pas.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-modification-deformation.md § 7",
    statutReleve: "fadi",
  },
  {
    id: "plier",
    libelle: "Plier",
    libelleSketchUp: "—",
    famille: "modification",
    raccourci: null,
    emplacement: "grille",
    etapes: [e("Select the object, choose the mode; drag the handle or type the value; Enter: apply.", "Sélectionnez l'objet, choisissez le mode ; glissez la poignée ou tapez la valeur ; Entrée : appliquer.", "Value", "Valeur", "texte")],
    modificateurs: [],
    inferences: [],
    apresFin: "L'objet entier se cintre autour de la charnière, par angle, par rayon ou le long d'une courbe, depuis le bout fixe ; la longueur se conserve sur la fibre neutre ; il est redécoupé en segments adoucis ; un composant posé plusieurs fois change partout. Un pas.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-modification-deformation.md § 8",
    statutReleve: "fadi",
  },
  {
    id: "toiture",
    libelle: "Toiture",
    libelleSketchUp: "—",
    famille: "dessin",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e("Click the next point of the outline; Enter closes the outline.", "Cliquez le point suivant du contour ; Entrée ferme le contour.", "Length", "Longueur", "longueur", { condition: "type, pente, épaisseur et base saisis dans la barre d'options" }),
      e("Click the ridge edge, or Enter for the longest side.", "Cliquez l'arête du faîtage, ou Entrée pour le côté le plus long.", null, null, null, { condition: "toiture monopente ou à deux pans" }),
    ],
    modificateurs: [],
    inferences: ["sur-face"],
    apresFin: "La toiture est posée en un pas, base au plan de travail plus le décalage, épaisseur vers le haut ; elle est sélectionnée et l'outil reste actif.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-toitures.md § 1",
    statutReleve: "fadi",
  },
  {
    id: "escalier",
    libelle: "Escalier",
    libelleSketchUp: "—",
    famille: "dessin",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e("Click the foot of the flight, then its top.", "Cliquez le pied de la volée, puis son arrivée.", null, null, null, { condition: "niveaux, largeur, marches et paillasse saisis dans la barre d'options" }),
      e("Click the top of the flight, or type its length.", "Cliquez l'arrivée de la volée, ou tapez sa longueur.", "Length", "Longueur", "longueur"),
    ],
    modificateurs: [],
    inferences: ["sur-face"],
    apresFin: "L'escalier droit est posé en un pas, du niveau fini de départ au niveau fini d'arrivée ; il est sélectionné et l'outil reste actif.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-escaliers.md § 1",
    statutReleve: "fadi",
  },
  {
    id: "garde-corps",
    libelle: "Garde-corps",
    libelleSketchUp: "—",
    famille: "dessin",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e("Click the points of the path or type a length; Enter or double-click finishes.", "Cliquez les points du chemin ou tapez une longueur ; Entrée ou double-clic termine.", "Length", "Longueur", "longueur", { condition: "suivre un chemin tracé ; valeurs saisies dans la barre d'options" }),
      e("Click a slab or opening edge, then the next one; Enter finishes.", "Cliquez une rive de dalle ou de trémie, puis la voisine ; Entrée termine.", null, null, null, { condition: "suivre une rive de dalle" }),
      e("Click the free edge of a flight: the guardrail follows its slope.", "Cliquez le bord libre d'une volée : le garde-corps suit sa pente.", null, null, null, { condition: "suivre une rive d'escalier" }),
    ],
    modificateurs: [],
    inferences: ["sur-face"],
    apresFin: "Le garde-corps (poteaux, barreaux, main courante) est posé en un pas le long du chemin ; il est sélectionné et l'outil reste actif.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-garde-corps.md § 1 bis",
    statutReleve: "fadi",
  },
  {
    id: "rampe",
    libelle: "Rampe",
    libelleSketchUp: "—",
    famille: "dessin",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e("Click the start of the ramp.", "Cliquez le départ de la rampe.", null, null, null, { condition: "niveaux et valeurs saisis dans la barre d'options" }),
      e("Click the end of each run or type a length or a slope; the ramp stops at the arrival level.", "Cliquez la fin de chaque tronçon ou tapez une longueur ou une pente ; la rampe s'arrête au niveau d'arrivée.", "Length", "Longueur", "longueur"),
    ],
    modificateurs: [],
    inferences: ["sur-face"],
    apresFin: "La rampe (tronçons et paliers) est posée en un pas, du sol fini de départ au sol fini d'arrivée ; elle est sélectionnée et l'outil reste actif.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-rampe.md § 1",
    statutReleve: "fadi",
  },
  {
    id: "menuiserie",
    libelle: "Menuiserie",
    libelleSketchUp: "—",
    famille: "dessin",
    raccourci: null,
    emplacement: "grille",
    etapes: [e("Click an opening: its window or door is generated in the opening.", "Cliquez une baie : sa menuiserie est générée dans la baie.", null, null, null, { condition: "valeurs saisies dans la barre d'options" })],
    modificateurs: [],
    inferences: ["sur-face"],
    apresFin: "La menuiserie (dormant, ouvrants, vitrage, seuil, petits-bois) est générée en un pas dans la baie ; elle est sélectionnée et l'outil reste actif.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-menuiserie.md § 1",
    statutReleve: "fadi",
  },
  {
    id: "sol-plinthes",
    libelle: "Sol et plinthes",
    libelleSketchUp: "—",
    famille: "dessin",
    raccourci: null,
    emplacement: "grille",
    etapes: [e("Click a room: its floor and skirting are generated.", "Cliquez un local : son sol et sa plinthe sont générés.", null, null, null, { condition: "valeurs saisies dans la barre d'options" })],
    modificateurs: [],
    inferences: ["sur-face"],
    apresFin: "Le sol (sur la face du local) et la plinthe (sur son pourtour, coupée aux baies, angles en onglet) sont générés en un pas ; l'outil reste actif.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-sol-plinthes.md § 1",
    statutReleve: "fadi",
  },
  {
    id: "profil-chemin",
    libelle: "Profil le long d'un chemin",
    libelleSketchUp: "—",
    famille: "dessin",
    raccourci: null,
    emplacement: "grille",
    etapes: [e("Draw or pick a path: the sections are swept along it.", "Tracez ou visez un chemin : les sections le suivent.", null, null, null, { condition: "au moins une section choisie dans la barre d'options" })],
    modificateurs: [],
    inferences: ["extremite", "sur-arete"],
    apresFin: "Les sections sont balayées le long du chemin (angles en onglet) et l'élément répété est posé à chaque angle et au pas, en un pas ; l'outil reste actif.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-profil-chemin.md § 1",
    statutReleve: "fadi",
  },
  {
    id: "appareil-electrique",
    libelle: "Poser un appareil électrique",
    libelleSketchUp: "—",
    famille: "dessin",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e("Place a device: click on a face. Measurements: « height ; distance to corner ». Tab changes the reference corner.", "Poser un appareil : cliquez sur une face. Mesures : « hauteur ; distance à l'angle ». Tab change d'angle de référence.", "Height ; distance", "Hauteur ; distance", "dimensions2", { condition: "appareil, circuit et repère choisis dans le panneau Réseaux électriques" }),
    ],
    modificateurs: [],
    inferences: ["sur-face"],
    apresFin: "Le clic fixe la place ; « Poser » (ou Entrée sur un champ Mesures vide) pose l'appareil en un pas, avec la balise Électricité ; l'outil reste actif et le repère suivant est proposé.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-reseaux-electriques.md § 1",
    statutReleve: "fadi",
  },
  {
    id: "conduit-fluide",
    libelle: "Tracer un conduit",
    libelleSketchUp: "—",
    famille: "dessin",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e("Choose a network and a start port.", "Choisissez le réseau puis le port de départ.", "Section (mm)", "Section (mm)", "dimensions2"),
      e("Click corners, then a port or conduit.", "Cliquez les coins puis un port ou un conduit.", "Elevation (m) ; slope (%)", "Altitude (m) ; pente (%)", "dimensions2"),
    ],
    modificateurs: [],
    inferences: [],
    apresFin: "Le conduit est posé en un pas.",
    offre: "gratuite",
    sourceReference: "trace-conduits.md",
    statutReleve: "fadi",
  },
  {
    id: "tracer-cables",
    libelle: "Tracer les câbles",
    libelleSketchUp: "—",
    famille: "dessin",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e("Draw cables: click the start device, then the end device. Measurements: « run ; slack ».", "Tracer les câbles : cliquez l'appareil de départ puis celui d'arrivée. Mesures : « passage ; réserve ».", "Run ; slack", "Passage ; réserve", "dimensions2", { condition: "circuit choisi dans le panneau Réseaux électriques" }),
    ],
    modificateurs: [],
    inferences: [],
    apresFin: "Le chemin mur-plafond-mur s'affiche avec ses coins en poignées ; « Poser » (ou Entrée) pose le câble en un pas, avec la balise Électricité ; l'outil reste actif pour le câble suivant.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-reseaux-electriques.md § 3",
    statutReleve: "fadi",
  },
  {
    id: "panneaux-solaires",
    libelle: "Panneaux solaires",
    libelleSketchUp: "—",
    famille: "dessin",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e("Solar panels: click a roof slope. Measurements: « width ; length ». Tab switches portrait / landscape.", "Panneaux solaires : cliquez sur un pan de toiture. Mesures : « largeur ; longueur ». Tab passe portrait / paysage.", "Width ; length", "Largeur ; longueur", "dimensions2", { condition: "marges, joints, recul et fixations saisis dans le panneau Réseaux électriques" }),
    ],
    modificateurs: [],
    inferences: [],
    apresFin: "Le calepinage s'affiche en aperçu bleu, les panneaux retirés par un obstacle en pointillé ; « Poser » (ou Entrée) pose tous les panneaux en un pas, composants balisés « Solaire » ; l'outil reste actif.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-reseaux-electriques.md § 5",
    statutReleve: "fadi",
  },
  {
    id: "reserve",
    libelle: "Réserve",
    libelleSketchUp: "—",
    famille: "annotation",
    raccourci: null,
    emplacement: "grille",
    etapes: [e("Click the object or point where the snag is pinned; its record is filled in the Snags panel.", "Cliquez l'objet ou le point où épingler la réserve ; la fiche se remplit dans le panneau Réserves.", null, null, null)],
    modificateurs: [],
    inferences: ["extremite", "milieu", "sur-arete", "sur-face"],
    apresFin: "La réserve (ouverte, datée du jour) est épinglée en un pas ; le panneau Réserves s'ouvre sur sa fiche ; l'outil reste actif.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-reserves.md § 1",
    statutReleve: "fadi",
  },
  {
    id: "calage",
    libelle: "Calage",
    libelleSketchUp: "—",
    famille: "annotation",
    raccourci: null,
    emplacement: "grille",
    etapes: [e("Click the backdrop to place the next registration point; its position is entered in the Registered backdrops panel.", "Cliquez le fond pour poser le point de calage suivant ; la position se saisit dans le panneau Fonds calés.", null, null, null)],
    modificateurs: [],
    inferences: [],
    apresFin: "Le point (A, B, C…) est posé au pixel visé en un pas ; le panneau Fonds calés s'ouvre sur son fond ; l'outil reste actif.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-fonds.md § 1",
    statutReleve: "fadi",
  },
  {
    id: "profiles-aretes",
    libelle: "Profilés depuis arêtes",
    libelleSketchUp: "Profiles from Edges",
    famille: "dessin",
    raccourci: null,
    emplacement: "grille",
    etapes: [e("Click in the view (or “Place”) to place a member on each selected edge.", "Cliquez dans la vue (ou « Poser ») pour poser une pièce sur chaque arête sélectionnée.", "End offset", "Décalage des extrémités", "longueur", { condition: "arêtes présélectionnées, section choisie" })],
    modificateurs: [m("Ctrl", null, "Fait défiler la position : centre, extérieur, intérieur.", "fadi"), m("Alt", null, "Tourne la section de 90° autour de l'axe.", "fadi")],
    inferences: [],
    apresFin: "Une pièce par arête (onglets aux sommets partagés, option), toutes posées en un seul pas ; les pièces sont sélectionnées.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-profiles.md § 2",
    statutReleve: "fadi",
  },
  {
    id: "onglet",
    libelle: "Onglet",
    libelleSketchUp: "Miter",
    famille: "modification",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e("Click the first member.", "Cliquez la première pièce.", null, null, "aucune"),
      e("Click the second member: both are mitered.", "Cliquez la seconde pièce : les deux sont recoupées en onglet.", null, null, "aucune"),
    ],
    modificateurs: [],
    inferences: [],
    apresFin: "Les deux pièces sont recoupées par le plan bissecteur de leurs axes ; les angles de coupe sont enregistrés (dérivés). Un pas.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-profiles.md § 4",
    statutReleve: "fadi",
  },
  {
    id: "coupe-profil",
    libelle: "Coupe par profil",
    libelleSketchUp: "Cut by Profile",
    famille: "modification",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e("Click the member to cut.", "Cliquez la pièce à couper.", null, null, "aucune"),
      e("Click the cutting member (it stays in place).", "Cliquez la pièce qui coupe (elle reste en place).", null, null, "aucune"),
    ],
    modificateurs: [],
    inferences: [],
    apresFin: "La pièce est coupée par le volume de l'autre (moteur booléen) ; ses métadonnées sont gardées, la pièce outil reste. Un pas.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-profiles.md § 5",
    statutReleve: "fadi",
  },
  {
    id: "allonger-piece",
    libelle: "Allonger une pièce",
    libelleSketchUp: "Extend Member",
    famille: "modification",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e("Click near the end of the member to extend or shorten.", "Cliquez près de l'extrémité de la pièce à allonger ou raccourcir.", null, null, "aucune"),
      e("Type the extension (negative to shorten), or choose a half section.", "Tapez l'allongement (négatif pour raccourcir), ou choisissez une demi-section.", "Extension", "Allongement", "longueur"),
    ],
    modificateurs: [],
    inferences: [],
    apresFin: "L'extrémité choisie s'allonge ou se raccourcit le long de l'axe ; le lien à l'arête source est gardé. Un pas.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-profiles.md § 6",
    statutReleve: "fadi",
  },
  {
    id: "aligner-face",
    libelle: "Aligner une face",
    libelleSketchUp: "Align Face",
    famille: "modification",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e("Click the face of the member to align.", "Cliquez la face de la pièce à aligner.", null, null, "aucune"),
      e("Click the target face: the member slides to its plane.", "Cliquez la face cible : la pièce glisse jusqu'à son plan.", null, null, "aucune"),
    ],
    modificateurs: [],
    inferences: [],
    apresFin: "La pièce est translatée le long de la normale de la face cible jusqu'à ce que sa face soit coplanaire ; faces non parallèles refusées. Un pas.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-profiles.md § 7",
    statutReleve: "fadi",
  },
  {
    id: "panneau",
    libelle: "Panneau",
    libelleSketchUp: "—",
    famille: "dessin",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e("Click the origin of the board, or type its thickness.", "Cliquez l'origine du panneau, ou tapez son épaisseur.", null, null, "aucune"),
      e("Click the direction of the length, or type « length ; width ; thickness ».", "Cliquez la direction de la longueur, ou tapez « longueur ; largeur ; épaisseur ».", "Length; width; thickness", "Longueur ; largeur ; épaisseur", "longueur"),
      e("Click the width (3rd point) or type the dimensions · Tab flips the thickness · Esc cancels.", "Cliquez la largeur (3ᵉ point) ou tapez les cotes · Tab inverse l'épaisseur · Échap annule.", "Length; width; thickness", "Longueur ; largeur ; épaisseur", "longueur"),
    ],
    modificateurs: [],
    inferences: ["sur-face"],
    apresFin: "Le panneau est posé dans son propre groupe, en un pas ; il est sélectionné et l'outil reste actif avec la même épaisseur, le même retrait et le même côté (« panneau suivant »).",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-panneaux.md § 1",
    statutReleve: "fadi",
  },

  {
    id: "caisson", libelle: "Caisson", libelleSketchUp: "—", famille: "dessin",
    raccourci: null, emplacement: "grille",
    etapes: [
      e("Click the cabinet origin in the view.", "Cliquez l’origine du caisson dans la vue.", "Width; height; depth; thickness", "Largeur ; hauteur ; profondeur ; épaisseur", "longueur"),
      e("Press Enter to confirm the cabinet.", "Appuyez sur Entrée pour confirmer le caisson.", null, null, "aucune"),
    ],
    modificateurs: [], inferences: ["sur-face"],
    apresFin: "Le caisson et ses panneaux de débit sont posés en un seul pas.",
    offre: "gratuite", sourceReference: "ecarts-fadi-panneaux.md § 5", statutReleve: "fadi",
  },
  {
    id: "boite-en-caisson", libelle: "Boîte en caisson", libelleSketchUp: "—", famille: "dessin",
    raccourci: null, emplacement: "grille",
    etapes: [
      e("Click the vertical front face of an orthogonal box.", "Cliquez la face avant verticale d’une boîte orthogonale.", null, null, "aucune"),
      e("Press Enter to confirm the cabinet.", "Appuyez sur Entrée pour confirmer le caisson.", null, null, "aucune"),
    ],
    modificateurs: [], inferences: ["sur-face"],
    apresFin: "La boîte devient un caisson sans perdre son identité.",
    offre: "gratuite", sourceReference: "ecarts-fadi-panneaux.md § 5", statutReleve: "fadi",
  },

  {
    id: "facades-tiroirs", libelle: "Façades et tiroirs", libelleSketchUp: "—", famille: "dessin",
    raccourci: null, emplacement: "grille",
    etapes: [e("Target the unit in the view, then confirm.", "Visez l’ouvrage dans la vue, puis confirmez.", null, null, "aucune")],
    modificateurs: [], inferences: ["sur-face"],
    apresFin: "Les façades ou le tiroir sont posés dans la scène native en un seul pas.",
    offre: "gratuite", sourceReference: "ecarts-fadi-panneaux.md § 6", statutReleve: "fadi",
  },
  {
    id: "lineaire-niche", libelle: "Linéaire et niche", libelleSketchUp: "—", famille: "dessin",
    raccourci: null, emplacement: "grille",
    etapes: [e("Click the two ends of the run.", "Cliquez les deux bornes du linéaire.", "Run length", "Longueur du linéaire", "longueur")],
    modificateurs: [], inferences: ["sur-face"],
    apresFin: "Les caissons standard gardent leurs dimensions et les fileurs suivent la niche relevée.",
    offre: "gratuite", sourceReference: "ecarts-fadi-panneaux.md § 6", statutReleve: "fadi",
  },

  {
    id: "quincaillerie-percages", libelle: "Quincaillerie et perçages", libelleSketchUp: "—", famille: "dessin",
    raccourci: null, emplacement: "grille",
    etapes: [e("Target the top face of the board to drill.", "Visez la face supérieure du panneau à percer.", null, null, "aucune")],
    modificateurs: [], inferences: ["sur-face"],
    apresFin: "Les perçages qualifiés sont réalisés dans le panneau en un seul pas.",
    offre: "gratuite", sourceReference: "ecarts-fadi-panneaux.md § 7", statutReleve: "fadi",
  },

  {
    id: "charpente-bois", libelle: "Charpente", libelleSketchUp: "—", famille: "dessin",
    raccourci: null, emplacement: "grille",
    etapes: [e("Select a roof, then preview its timber framing.", "Choisissez une toiture puis préparez l’aperçu de la charpente.", null, null, "aucune")],
    modificateurs: [], inferences: ["sur-face"],
    apresFin: "Les pièces de charpente rejoignent le Débit de la Planche.",
    offre: "gratuite", sourceReference: "ecarts-fadi-panneaux.md § 9", statutReleve: "fadi",
  },

  {
    id: "assemblage-bois", libelle: "Assemblage bois", libelleSketchUp: "—", famille: "dessin",
    raccourci: null, emplacement: "grille",
    etapes: [
      e("Click the first part, the one whose end is joined.", "Cliquez la première pièce, celle dont le bout s'assemble.", null, null, "aucune"),
      e("Click the second part, the one that receives it.", "Cliquez la seconde pièce, celle qui reçoit.", null, null, "aucune"),
    ],
    modificateurs: [], inferences: ["sur-face"],
    apresFin: "Les deux pièces sont usinées en un seul pas ; l'assemblage reste modifiable depuis la liste de débit.",
    offre: "gratuite", sourceReference: "ecarts-fadi-panneaux.md § 10", statutReleve: "fadi",
  },

  {
    id: "epaissir",
    libelle: "Épaissir",
    libelleSketchUp: "Thicken",
    famille: "modification",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e("Click a face of the surface to thicken (a preselection of faces is thickened as a whole).", "Cliquez une face de la surface à épaissir (une présélection de faces est épaissie d'un bloc).", "Thickness", "Épaisseur", "longueur"),
      e("Click to set the thickness or enter it.", "Cliquez pour fixer l'épaisseur ou saisissez-la.", "Thickness", "Épaisseur", "longueur"),
    ],
    modificateurs: [],
    inferences: [],
    apresFin:
      "La surface devient un volume fermé : chaque face avance de l'épaisseur le long de sa normale (sommets décalés pour que les faces restent planes), des parois ferment les bords. Un pas ; une épaisseur retapée juste après corrige.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-extrusion.md § 1",
    statutReleve: "fadi",
  },

  // Phase 1, lot 1 (26 novembre 2026) : outil de l'extension « Composants dynamiques », d'après Interact de SketchUp
  // (non relevé en direct : écart Fadi déclaré).
  {
    id: "interagir",
    libelle: "Interagir",
    libelleSketchUp: "Interact",
    famille: "selection",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e(
        "Click a dynamic component to trigger its on-click action.",
        "Cliquez un composant dynamique pour déclencher son action au clic.",
        null,
        null,
        "aucune",
      ),
      // (DC-1) « Celle-ci seulement » choisi dans le panneau Composants dynamiques.
      e(
        "Click a dynamic component: only that copy reacts, and is separated from the others.",
        "Cliquez un composant dynamique : seule cette copie réagit, et se sépare des autres.",
        null,
        null,
        "aucune",
      ),
    ],
    modificateurs: [],
    inferences: [],
    apresFin:
      "Le composant visé le plus profond qui porte une action au clic l'exécute : chaque paramètre nommé passe à la valeur suivante de sa liste, puis le composant est redessiné. Un clic = un pas ; une action en erreur ne change rien.",
    offre: "gratuite",
    sourceReference: "ecarts-fadi-dynamiques.md § 1",
    statutReleve: "fadi",
  },

  // ----- Modification
  {
    id: "pousser-tirer",
    libelle: "Pousser/Tirer",
    libelleSketchUp: "Push/Pull",
    famille: "modification",
    raccourci: "P",
    emplacement: "barre",
    etapes: [
      e(
        "Click to select the face that you want to push or pull. | Ctrl = Toggle Create New Starting Face. | Alt = Toggle Stretch Mode.",
        "Cliquez sur la face à pousser ou tirer. | Ctrl = Créer une nouvelle face de départ. | Alt = Mode étirement.",
        "Distance",
        "Distance",
        "longueur",
        { valeurInitiale: "0.00 m" },
      ),
      e(
        "Click to set face or enter distance. | Ctrl = Toggle Create New Starting Face. | Alt = Toggle Stretch Mode.",
        "Cliquez pour fixer la face ou saisissez la distance. | Ctrl = Créer une nouvelle face de départ. | Alt = Mode étirement.",
        "Distance",
        "Distance",
        "longueur",
      ),
    ],
    modificateurs: [
      m("Ctrl", "bascule", "Crée une nouvelle face de départ (arête conservée à l'ancien niveau).", "observe"),
      m("Alt", "bascule", "Mode étirement : étire les faces voisines au lieu d'en créer.", "instructor"),
      m("Alt", "bascule", "Sur une arête : surface des deux côtés.", "fadi"),
      m("Flèche bas", "bascule", "Sur une arête : le long de l'arête, pour l'allonger.", "fadi"),
    ],
    inferences: ["extremite"],
    apresFin:
      "L'outil reste actif à l'étape 1, la face extrudée reste sélectionnée. Une distance tapée juste après redimensionne l'extrusion ; double-clic sur une autre face = répéter la distance ; pousser jusqu'à une face opposée parallèle perce un trou.",
    offre: "gratuite",
    sourceReference: `${R_MODIF} § 1`,
    statutReleve: "observe",
  },
  {
    id: "deplacer",
    libelle: "Déplacer",
    libelleSketchUp: "Move",
    famille: "modification",
    raccourci: "M",
    emplacement: "barre",
    etapes: [
      e(
        `Click something to begin moving it. | Ctrl = Cycle Copy/Stamp/Move. | Alt = Toggle Autofold. | ${FLECHES_DIR_EN}`,
        `Cliquez sur un élément pour commencer à le déplacer. | Ctrl = Copier, tamponner ou déplacer, tour à tour. | Alt = Pliage automatique. | ${FLECHES_DIR_FR}`,
        "Distance",
        "Distance",
        "distance-reseau",
      ),
      e(
        "Click to begin moving the pre-selected items. | Ctrl = Cycle Copy/Stamp/Move.",
        "Cliquez pour commencer à déplacer les éléments présélectionnés. | Ctrl = Copier, tamponner ou déplacer, tour à tour.",
        "Distance",
        "Distance",
        "distance-reseau",
        { condition: "avec sélection préalable" },
      ),
      e(
        `Click to place the items you're moving or enter a distance. | Ctrl = Copy. | Alt = Toggle Autofold. | ${FLECHES_DIR_EN}`,
        `Cliquez pour placer les éléments déplacés ou saisissez une distance. | Ctrl = Copier. | Alt = Pliage automatique. | ${FLECHES_DIR_FR}`,
        "Distance",
        "Distance",
        "distance-reseau",
      ),
      e(
        "Click to begin copying the pre-selected items. | Ctrl = Cycle Copy/Stamp/Move.",
        "Cliquez pour commencer à copier les éléments présélectionnés. | Ctrl = Copier, tamponner ou déplacer, tour à tour.",
        "Distance",
        "Distance",
        "distance-reseau",
        { condition: "mode copie armé avant le clic" },
      ),
      e(
        "Click to place the items you're copying or enter a distance. | Ctrl = Move.",
        "Cliquez pour placer les éléments copiés ou saisissez une distance. | Ctrl = Déplacer.",
        "Distance",
        "Distance",
        "distance-reseau",
        { condition: "pendant une copie" },
      ),
      e(
        "Click to make multiple copies. | Ctrl = Cycle Copy/Stamp/Move.",
        "Cliquez pour faire plusieurs copies. | Ctrl = Copier, tamponner ou déplacer, tour à tour.",
        "Distance",
        "Distance",
        null,
        { condition: "mode tampon" },
      ),
      e(
        `Click to place the items you're moving or enter a distance. | Alt = Toggle Autofold. | ${FLECHES_DIR_EN}`,
        `Cliquez pour placer les éléments déplacés ou saisissez une distance. | Alt = Pliage automatique. | ${FLECHES_DIR_FR}`,
        "Distance",
        "Distance",
        "distance-reseau",
        { condition: "déplacement d'un sommet (pas de copie)" },
      ),
      e(
        "Click to set the rotation or enter angle.",
        "Cliquez pour fixer la rotation ou saisissez l'angle (poignée de rotation de la boîte).",
        "Angle",
        "Angle",
        "angle",
        { condition: "poignée de rotation d'un objet sélectionné (choix Fadi)" },
      ),
    ],
    modificateurs: [
      m("Ctrl", "bascule", "Copier, tamponner puis déplacer, tour à tour (le troisième appui revient à Déplacer).", "observe"),
      m("Alt", "bascule", "Pliage automatique ; au survol d'un objet, fait défiler les poignées.", "instructor"),
      m("Flèche droite", "bascule", "Verrouille le déplacement sur l'axe rouge.", "observe"),
      m("Flèche gauche", "bascule", "Verrouille le déplacement sur l'axe vert.", "observe"),
      m("Flèche haut", "bascule", "Verrouille le déplacement sur l'axe bleu.", "observe"),
      m("Flèche bas", "bascule", "Verrouille parallèlement/perpendiculairement.", "instructor"),
      m("Maj", null, "Verrouille la direction d'inférence courante.", "instructor"),
    ],
    inferences: ["extremite", "milieu", "contraint-ligne"],
    apresFin:
      "Clic-clic, pas de glisser. Un seul objet sélectionné montre 24 poignées de rotation sur sa boîte (4 par face) ; un clic sur l'une fait pivoter l'objet autour de la normale de sa face (choix Fadi). Après un déplacement, la sélection reste active et le champ garde la saisie. Après une copie, « x3 », « 3x » ou « /3 » crée un réseau ; retaper une distance ré-espace tout le réseau ; la sélection est alors vidée. Un réseau s'annule en un seul pas ; en mode tampon, chaque copie est un pas distinct.",
    offre: "gratuite",
    sourceReference: `${R_MODIF} § 2`,
    statutReleve: "observe",
  },
  {
    id: "faire-pivoter",
    libelle: "Faire pivoter",
    libelleSketchUp: "Rotate",
    famille: "modification",
    raccourci: "Q",
    emplacement: "barre",
    etapes: [
      e(
        "Click something to select it and set the center point of rotation. | Ctrl = Toggle Copy. | Arrow Keys = Toggle Lock Rotation Plane.",
        "Cliquez sur un élément pour le sélectionner et fixer le centre de rotation. | Ctrl = Copie. | Flèches = Verrouiller/déverrouiller le plan de rotation.",
        "Angle",
        "Angle",
        null,
      ),
      e(
        "Click to set the center point of rotation. | Ctrl = Toggle Copy. | Arrow Keys = Toggle Lock Rotation Plane.",
        "Cliquez pour fixer le centre de rotation. | Ctrl = Copie. | Flèches = Verrouiller/déverrouiller le plan de rotation.",
        "Angle",
        "Angle",
        null,
        { condition: "avec sélection préalable" },
      ),
      e(
        "Move cursor to locate start point of rotation and click to begin rotating. | Ctrl = Toggle Copy.",
        "Déplacez le curseur jusqu'au point de départ de la rotation et cliquez pour commencer à faire pivoter. | Ctrl = Copie.",
        "Angle",
        "Angle",
        null,
      ),
      e(
        "Click to set the rotation or enter angle. | Ctrl = Toggle Copy.",
        "Cliquez pour fixer la rotation ou saisissez l'angle. | Ctrl = Copie.",
        "Angle",
        "Angle",
        "angle-reseau",
      ),
      e(
        "Click to set the rotated copy or enter angle. | Ctrl = Toggle Copy.",
        "Cliquez pour placer la copie pivotée ou saisissez l'angle. | Ctrl = Copie.",
        "Angle",
        "Angle",
        "angle-reseau",
        { condition: "mode copie" },
      ),
    ],
    modificateurs: [
      m("Ctrl", "bascule", "Copie ; suivie de « xN » ou « /N », donne un réseau polaire.", "observe"),
      m("Flèche gauche", "bascule", "Avant le 1er clic : plan de rotation verrouillé sur le vert.", "observe"),
      m("Flèche droite", "bascule", "Avant le 1er clic : plan de rotation verrouillé sur le rouge.", "instructor"),
      m("Flèche haut", "bascule", "Avant le 1er clic : plan de rotation verrouillé sur le bleu.", "instructor"),
      m("Flèche bas", "bascule", "Avant le 1er clic : plan parallèle ; après : parallèle/perpendiculaire.", "instructor"),
      m("Maj", "maintenu", "Avant le 1er clic : garde le plan du rapporteur tel qu'il est, relâché avec Maj.", "fadi"),
      m("Flèche gauche", "bascule", "Après le 1er clic : branche verrouillée sur l'axe vert projeté dans le plan de rotation.", "fadi"),
      m("Flèche droite", "bascule", "Après le 1er clic : branche verrouillée sur l'axe rouge projeté dans le plan de rotation.", "fadi"),
      m("Flèche haut", "bascule", "Après le 1er clic : branche verrouillée sur l'axe bleu projeté dans le plan de rotation.", "fadi"),
    ],
    inferences: ["origine", "axe-rouge", "axe-vert", "plan-libre"],
    apresFin:
      "Retour à l'étape 1, la sélection est conservée. L'angle s'accroche sur les axes. Sans sélection préalable, un clic sur une face ne sélectionne que cette face (la géométrie connectée est étirée). Un glisser depuis le centre définit un axe de rotation quelconque (choix Fadi).",
    offre: "gratuite",
    sourceReference: `${R_MODIF} § 3`,
    statutReleve: "observe",
  },
  {
    id: "echelle",
    libelle: "Échelle",
    libelleSketchUp: "Scale",
    famille: "modification",
    raccourci: "S",
    emplacement: "barre",
    etapes: [
      e(
        "Click the item or object you want to scale. | Ctrl = Toggle Scale About Center. | Shift = Toggle Uniform Scale.",
        "Cliquez sur l'élément ou l'objet à mettre à l'échelle. | Ctrl = Échelle depuis le centre. | Maj = Échelle uniforme.",
        null,
        null,
        null,
        { condition: "sans sélection" },
      ),
      e(
        "Click a scale grip to begin scaling. | Ctrl = Toggle Scale About Center. | Shift = Toggle Uniform Scale.",
        "Cliquez sur une poignée pour commencer la mise à l'échelle. | Ctrl = Échelle depuis le centre. | Maj = Échelle uniforme.",
        null,
        null,
        null,
      ),
      e(
        "Click to finish scaling uniformly, or enter a scale factor or dimension. | Ctrl = Toggle Scale About Center. | Shift = Toggle Uniform Scale.",
        "Cliquez pour terminer la mise à l'échelle uniforme, ou saisissez un facteur ou une dimension. | Ctrl = Échelle depuis le centre. | Maj = Échelle uniforme.",
        "Scale",
        "Échelle",
        "echelle",
        { condition: "poignée de coin" },
      ),
      e(
        "Click to finish scaling, or enter a scale factor or dimension.",
        "Cliquez pour terminer la mise à l'échelle, ou saisissez un facteur ou une dimension.",
        "Blue Scale",
        "Échelle bleue",
        "echelle",
        { condition: "poignée de face (un axe)" },
      ),
      e(
        "Click to finish scaling about center, or enter a scale factor or dimension.",
        "Cliquez pour terminer la mise à l'échelle depuis le centre, ou saisissez un facteur ou une dimension.",
        "Scale",
        "Échelle",
        "echelle",
        { condition: "après Ctrl (depuis le centre)" },
      ),
    ],
    modificateurs: [
      m("Ctrl", "bascule", "Mise à l'échelle depuis le centre de la boîte.", "observe"),
      m("Maj", "maintenu", "Inverse le mode par défaut de la poignée (uniforme / non uniforme).", "observe"),
    ],
    inferences: [],
    apresFin:
      "Boîte englobante jaune à 26 poignées vertes (8 coins, 12 milieux d'arêtes, 6 centres de faces). Un nombre seul = facteur ; une longueur avec unité = dimension cible. Après la fin, la sélection et les poignées restent.",
    offre: "gratuite",
    sourceReference: `${R_MODIF} § 4`,
    statutReleve: "observe",
  },
  {
    id: "decalage",
    libelle: "Décalage",
    libelleSketchUp: "Offset",
    famille: "modification",
    raccourci: "F",
    emplacement: "grille",
    etapes: [
      e(
        "Select face or edges to offset. Alt = Allow overlap.",
        "Sélectionnez la face ou les arêtes à décaler. Alt = Autoriser le chevauchement.",
        "Distance",
        "Distance",
        null,
      ),
      e(
        "Pick point from which offset will be measured. Alt = Allow overlap.",
        "Choisissez le point à partir duquel le décalage sera mesuré. Alt = Autoriser le chevauchement.",
        "Distance",
        "Distance",
        null,
        { condition: "arêtes présélectionnées" },
      ),
      e(
        "Pick point to define offset or enter value. Alt = Allow overlap.",
        "Choisissez un point pour définir le décalage ou saisissez une valeur. Alt = Autoriser le chevauchement.",
        "Distance",
        "Distance",
        "longueur",
      ),
    ],
    modificateurs: [
      m("Alt", "bascule", "Option Chevauchement : Refusé (défaut ; une boucle qui se recoupe ou en croise une autre est refusée, nommée) / Autorisé (boucles insérées telles quelles). Fadi refuse par défaut.", "fadi"),
    ],
    inferences: [],
    apresFin:
      "La face est divisée (anneau + face intérieure) ; des arêtes donnent une polyligne ouverte sans face. Le sens suit le côté du curseur. Double-clic sur une autre face = même distance. Retour à l'étape 1.",
    offre: "gratuite",
    sourceReference: `${R_MODIF} § 5`,
    statutReleve: "observe",
  },
  {
    id: "suivez-moi",
    libelle: "Suivez-moi",
    libelleSketchUp: "Follow Me",
    famille: "modification",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e(
        "Click the profile that you want to extrude.",
        "Cliquez sur le profil à extruder.",
        "Measurements",
        "Mesures",
        "aucune",
      ),
    ],
    modificateurs: [m("Alt", null, "Utilise le périmètre de la face comme chemin.", "instructor")],
    inferences: [],
    apresFin: "Avec une face présélectionnée, le profil est extrudé sur tout son périmètre (coins à onglet). L'outil reste actif.",
    offre: "gratuite",
    sourceReference: `${R_MODIF} § 6`,
    statutReleve: "observe",
  },
  {
    id: "retourner",
    libelle: "Retourner",
    libelleSketchUp: "Flip",
    famille: "modification",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e(
        "Click or drag a plane to flip the selection. | Ctrl = Toggle Flip / Copy. | Arrow Keys = Flip about a plane.",
        "Cliquez ou faites glisser un plan pour retourner la sélection. | Ctrl = Retourner / copier. | Flèches = Retourner selon un plan.",
        "Distance",
        "Distance",
        null,
      ),
      e(
        "Click or drag a plane to flip and copy the selection.",
        "Cliquez ou faites glisser un plan pour retourner et copier la sélection.",
        "Distance",
        "Distance",
        null,
        { condition: "après Ctrl (copie)" },
      ),
      e(
        "Enter a distance to adjust mirror plane offset.",
        "Saisissez une distance pour ajuster le décalage du plan miroir.",
        "Distance",
        "Distance",
        "longueur",
        { condition: "après glisser d'un plan" },
      ),
    ],
    modificateurs: [
      m("Ctrl", "bascule", "Retourner / copie retournée.", "observe"),
      m("Flèche gauche", null, "Retourne selon le plan vert.", "non-verifie"),
      m("Flèche droite", null, "Retourne selon le plan rouge.", "non-verifie"),
      m("Flèche haut", null, "Retourne selon le plan bleu.", "non-verifie"),
      m("Alt", "bascule", "Option Axes : contexte / objet — plans selon les axes propres d'un seul groupe ou composant, par le centre de sa boîte orientée.", "fadi"),
    ],
    inferences: [],
    apresFin: "Trois plans semi-transparents (rouge, vert, bleu) passent par le centre de la sélection ; clic = miroir en place.",
    offre: "gratuite",
    sourceReference: `${R_MODIF} § 7 ; ${R_DOC} § 3.7`,
    statutReleve: "observe",
  },
  {
    id: "diviser",
    libelle: "Diviser",
    libelleSketchUp: "Divide",
    famille: "modification",
    raccourci: null,
    emplacement: "menu-contextuel",
    etapes: [
      e(
        "Select or enter number of segments.",
        "Sélectionnez ou saisissez le nombre de segments.",
        "Segments",
        "Segments",
        "segments",
        { valeurInitiale: "5" },
      ),
    ],
    modificateurs: [],
    inferences: [],
    apresFin: "L'arête est divisée ; l'outil Sélectionner revient.",
    offre: "gratuite",
    sourceReference: `${R_MODIF} § 10.2`,
    statutReleve: "observe",
  },

  // ----- Solides
  {
    id: "enveloppe-exterieure",
    libelle: "Enveloppe extérieure",
    libelleSketchUp: "Outer Shell",
    famille: "solide",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e("Select first solid.", "Sélectionnez le premier solide.", "Measurements", "Mesures", "aucune"),
      e("Select second solid.", "Sélectionnez le deuxième solide.", "Measurements", "Mesures", "aucune"),
    ],
    modificateurs: [],
    inferences: [],
    apresFin:
      "Un seul groupe solide ; la matière du groupe revient à la matière par défaut, celles des faces sont conservées. Échap ramène au choix du premier solide.",
    offre: "gratuite",
    sourceReference: `${R_COMPL} § 2`,
    statutReleve: "observe",
  },
  ...(
    [
      ["intersection", "Intersection", "Intersect", "Ne garde que le volume commun."],
      ["union", "Union", "Union", "Fusionne en un solide (peut conserver des vides internes)."],
      ["soustraction", "Soustraction", "Subtract", "Le 1er solide cliqué est l'outil de coupe et disparaît ; le 2e garde le creux."],
      ["ajuster", "Ajuster", "Trim", "Comme Soustraction, mais le 1er solide est conservé."],
      ["scinder", "Scinder", "Split", "Découpe selon les intersections en plusieurs groupes."],
    ] as const
  ).map(
    ([id, libelle, libelleSketchUp, effet]): Outil => ({
      id,
      libelle,
      libelleSketchUp,
      famille: "solide",
      raccourci: null,
      emplacement: "grille",
      etapes: [e(null, null, null, null, null)],
      modificateurs: [],
      inferences: [],
      apresFin: effet,
      offre: "payante",
      sourceReference: `${R_DOC} § 3.8 ; ${R_DESSIN} § 0`,
      statutReleve: "non-verifie",
    }),
  ),

  // ----- Matériaux
  {
    id: "peinture",
    libelle: "Pot de peinture",
    libelleSketchUp: "Paint Bucket",
    famille: "materiau",
    raccourci: "B",
    emplacement: "barre",
    etapes: [
      e(
        "Click to paint an item or object. | Alt = Sample Material. | Shift = Paint All Matching. | Ctrl = Paint All Connected. | Shift + Ctrl = Paint All on Same Object.",
        "Cliquez pour peindre un élément ou un objet. | Alt = Prélever la matière. | Maj = Peindre toutes les faces correspondantes. | Ctrl = Peindre tout le connecté. | Maj + Ctrl = Peindre tout sur le même objet.",
        "Measurements",
        "Mesures",
        "aucune",
      ),
      e(
        "Click to paint connected faces with matching material.",
        "Cliquez pour peindre les faces connectées de même matière.",
        "Measurements",
        "Mesures",
        "aucune",
        { condition: "Ctrl maintenu" },
      ),
      e(
        "Click to paint matching faces.",
        "Cliquez pour peindre les faces correspondantes.",
        "Measurements",
        "Mesures",
        "aucune",
        { condition: "Maj maintenu" },
      ),
      e(
        "Click to paint matching faces of the same object.",
        "Cliquez pour peindre les faces correspondantes du même objet.",
        "Measurements",
        "Mesures",
        "aucune",
        { condition: "Maj + Ctrl maintenus" },
      ),
      e(
        "Click a face to load its material into the Paint Bucket.",
        "Cliquez sur une face pour charger sa matière dans le pot de peinture.",
        "Measurements",
        "Mesures",
        "aucune",
        { condition: "Alt maintenu" },
      ),
    ],
    modificateurs: [
      m("Ctrl", "maintenu", "Peint toutes les faces connectées de même matière.", "observe"),
      m("Maj", "maintenu", "Remplace la matière sur toutes les faces correspondantes du modèle.", "observe"),
      m("Maj+Ctrl", "maintenu", "Remplace la matière sur les faces correspondantes du même objet.", "observe"),
      m("Alt", "maintenu", "Prélève la matière de la face cliquée.", "observe"),
    ],
    inferences: [],
    apresFin:
      "Un clic simple ne peint que la face. Peint de l'extérieur, un groupe affiche sa matière sur ses faces sans matière ; la matière d'une face l'emporte sur celle du groupe.",
    offre: "gratuite",
    sourceReference: `${R_COMPL} § 1`,
    statutReleve: "observe",
  },
  {
    id: "echantillon-matiere",
    libelle: "Prélever la matière",
    libelleSketchUp: "Sample Material",
    famille: "materiau",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e(
        "Click a face to load its material into the Paint Bucket.",
        "Cliquez sur une face pour charger sa matière dans le pot de peinture.",
        "Measurements",
        "Mesures",
        "aucune",
      ),
    ],
    modificateurs: [],
    inferences: [],
    apresFin: "La matière est chargée et l'outil bascule aussitôt vers le pot de peinture.",
    offre: "gratuite",
    sourceReference: `${R_COMPL} § 1`,
    statutReleve: "observe",
  },

  // ----- Mesure
  {
    id: "metre",
    libelle: "Mètre",
    libelleSketchUp: "Tape Measure",
    famille: "mesure",
    raccourci: "T",
    emplacement: "barre",
    etapes: [
      e(
        `Click to create a guide. | Ctrl = Cycle Guide Lines/Guide Points/Measure. | ${FLECHES_DIR_EN}`,
        `Cliquez pour créer un guide. | Ctrl = Lignes de guide, points de guide ou mesure seule, tour à tour. | ${FLECHES_DIR_FR}`,
        "Area",
        "Aire",
        null,
        { condition: "mode lignes de guide (défaut)" },
      ),
      e(
        `Double-click or click and measure to create a guide point | Ctrl = Cycle Guide Lines/Guide Points/Measure. | ${FLECHES_DIR_EN}`,
        `Double-cliquez, ou cliquez et mesurez, pour créer un point de guide | Ctrl = Lignes de guide, points de guide ou mesure seule, tour à tour. | ${FLECHES_DIR_FR}`,
        null,
        null,
        null,
        { condition: "mode points de guide" },
      ),
      e(
        `Click an item to measure from. | Ctrl = Cycle Guide Lines/Guide Points/Measure. | ${FLECHES_DIR_EN}`,
        `Cliquez sur l'élément depuis lequel mesurer. | Ctrl = Lignes de guide, points de guide ou mesure seule, tour à tour. | ${FLECHES_DIR_FR}`,
        null,
        null,
        null,
        { condition: "mode mesure seule" },
      ),
      e(
        "Click to place guide or enter distance.",
        "Cliquez pour placer le guide ou saisissez la distance.",
        "Length",
        "Longueur",
        "longueur",
      ),
      e(
        "Click to create a guide or enter distance to resize model.",
        "Cliquez pour créer un guide ou saisissez une distance pour redimensionner le modèle.",
        "Length",
        "Longueur",
        "longueur",
        { condition: "après une mesure point à point" },
      ),
    ],
    modificateurs: [
      m("Ctrl", "bascule", "Lignes de guide, points de guide puis mesure seule, tour à tour.", "observe"),
      m("Maj", "maintenu", "Verrouille la direction d'inférence courante.", "instructor"),
      ...flechesDirection("instructor"),
    ],
    inferences: ["extremite", "milieu", "sur-face", "axe-rouge", "axe-bleu"],
    apresFin:
      "Depuis une arête : ligne de guide infinie parallèle ; depuis un point : guide fini. Au survol d'une face, le champ affiche son aire. Une distance saisie après une mesure point à point redimensionne le modèle (non testé).",
    offre: "gratuite",
    sourceReference: `${R_MESURE} § 1.1`,
    statutReleve: "observe",
  },
  {
    id: "rapporteur",
    libelle: "Rapporteur",
    libelleSketchUp: "Protractor",
    famille: "mesure",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e(
        "Click to set center of Protractor. | Ctrl = Toggle Create Guides. | Arrow Keys = Toggle Lock Rotation Plane.",
        "Cliquez pour placer le centre du rapporteur. | Ctrl = Créer des guides. | Flèches = Verrouiller/déverrouiller le plan de rotation.",
        "Angle",
        "Angle",
        null,
      ),
      e(null, null, "Angle", "Angle", null, { condition: "après le clic du centre" }),
      e(
        "Click to place guide or enter angle. | Ctrl = Toggle Create Guides.",
        "Cliquez pour placer le guide ou saisissez l'angle. | Ctrl = Créer des guides.",
        "Angle",
        "Angle",
        "angle",
        { valeurInitiale: "0.0" },
      ),
    ],
    modificateurs: [
      m("Ctrl", "bascule", "Active ou désactive la création de guides.", "instructor"),
      m("Maj", "maintenu", "Avant le 1er clic : verrouille l'inférence du rapporteur.", "instructor"),
      ...flechesPlan("instructor", "le plan du rapporteur (avant le 1er clic)"),
    ],
    inferences: ["plan-libre"],
    apresFin: "Retour à l'étape 1 ; le champ garde la saisie. Création du guide angulaire non confirmée à l'écran.",
    offre: "gratuite",
    sourceReference: `${R_MESURE} § 1.3`,
    statutReleve: "observe",
  },
  {
    id: "axes",
    libelle: "Axes",
    libelleSketchUp: "Axes",
    famille: "mesure",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e(
        "Click to define new origin or double-click to place axes as currently oriented.",
        "Cliquez pour définir la nouvelle origine ou double-cliquez pour placer les axes avec leur orientation actuelle.",
        "Measurements",
        "Mesures",
        "aucune",
      ),
      e(
        "Click to set red axis or double-click to set axes as oriented. Alt = Alternate axis orientation.",
        "Cliquez pour fixer l'axe rouge ou double-cliquez pour placer les axes tels qu'orientés. Alt = Autre orientation des axes.",
        "Measurements",
        "Mesures",
        "aucune",
      ),
      e(
        "Click to set green axis. Alt = Alternate axis orientation (red axis is locked).",
        "Cliquez pour fixer l'axe vert. Alt = Autre orientation des axes (l'axe rouge est verrouillé).",
        "Measurements",
        "Mesures",
        "aucune",
      ),
    ],
    modificateurs: [m("Alt", null, "Donne l'autre orientation des axes après le clic d'origine.", "instructor")],
    inferences: [],
    apresFin: "Les axes du modèle sont déplacés et l'outil précédent revient ; l'action se défait avec Annuler.",
    offre: "gratuite",
    sourceReference: `${R_MESURE} § 1.4`,
    statutReleve: "observe",
  },

  // ----- Annotation
  {
    id: "cotation",
    libelle: "Cotation",
    libelleSketchUp: "Dimensions",
    famille: "annotation",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e(
        "Select an edge, curve, or two points to dimension, or drag one to move.",
        "Sélectionnez une arête, une courbe ou deux points à coter, ou faites glisser une cote pour la déplacer.",
        "Measurements",
        "Mesures",
        "aucune",
      ),
      e(
        "Select second point for linear dimension.",
        "Sélectionnez le second point de la cote linéaire.",
        "Measurements",
        "Mesures",
        "aucune",
      ),
      e("Place the dimension.", "Placez la cote.", "Measurements", "Mesures", "aucune"),
    ],
    modificateurs: [],
    inferences: ["extremite", "centre"],
    apresFin:
      "La cote est créée (texte centré sur la ligne de cote) et l'outil revient au repos. Un clic sur la courbe d'un cercle donne une cote de diamètre « DIA ».",
    offre: "gratuite",
    sourceReference: `${R_MESURE} § 1.2`,
    statutReleve: "observe",
  },
  {
    id: "texte",
    libelle: "Texte",
    libelleSketchUp: "Text",
    famille: "annotation",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e(
        "Select object to attach text to or position on screen.",
        "Sélectionnez l'objet auquel attacher le texte ou une position à l'écran.",
        null,
        null,
        null,
      ),
      e("Position Text.", "Positionnez le texte.", null, null, null, { condition: "texte avec repère" }),
      e("Enter text string.", "Saisissez le texte.", null, null, null),
    ],
    modificateurs: [],
    inferences: [],
    apresFin:
      "Texte avec repère : texte par défaut = aire de la face. Texte écran (clic dans le vide) : fixe à l'écran. Un clic en dehors valide.",
    offre: "gratuite",
    sourceReference: `${R_MESURE} § 1.5`,
    statutReleve: "observe",
  },
  {
    id: "plan-de-coupe",
    libelle: "Plan de coupe",
    libelleSketchUp: "Section Plane",
    famille: "annotation",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e(
        "Place section plane on face.  Shift = Lock to plane.",
        "Placez le plan de coupe sur une face.  Maj = Verrouiller sur le plan.",
        null,
        null,
        null,
      ),
    ],
    modificateurs: [
      m("Maj", "maintenu", "Avant le 1er clic : verrouille l'orientation.", "instructor"),
      ...flechesPlan("instructor", "l'orientation"),
    ],
    inferences: [],
    apresFin: "La coupe est active tout de suite et l'outil passe à Sélectionner avec le plan sélectionné (orange).",
    offre: "gratuite",
    sourceReference: `${R_MESURE} § 1.6`,
    statutReleve: "observe",
  },
  {
    id: "balise",
    libelle: "Balise",
    libelleSketchUp: "Tag",
    famille: "annotation",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e(
        "Select or sample a tag to begin tagging. | Alt = Toggle Sample Tag.",
        "Sélectionnez ou prélevez une balise pour commencer à baliser. | Alt = Prélever une balise.",
        null,
        null,
        null,
        { condition: "aucune balise choisie" },
      ),
      e(
        "Click an object to apply a tag. | Alt = Toggle Sample Tag. | Shift = Toggle Replace Matching. | Ctrl = Toggle Tag All Instances.",
        "Cliquez sur un objet pour lui appliquer une balise. | Alt = Prélever une balise. | Maj = Remplacer les correspondances. | Ctrl = Baliser toutes les instances.",
        null,
        null,
        null,
        { condition: "balise choisie dans le panneau Balises" },
      ),
    ],
    modificateurs: [
      m("Alt", null, "Prélève la balise d'un objet.", "instructor"),
      m("Maj", null, "Remplace la balise de tous les éléments du contexte qui la partagent.", "instructor"),
      m("Ctrl", null, "Applique la balise à toutes les instances d'un composant.", "instructor"),
    ],
    inferences: [],
    apresFin: null,
    offre: "gratuite",
    sourceReference: `${R_MESURE} § 1.7`,
    statutReleve: "observe",
  },

  // ----- Caméra
  {
    id: "orbite",
    libelle: "Orbite",
    libelleSketchUp: "Orbit",
    famille: "camera",
    raccourci: "O",
    emplacement: "barre",
    etapes: [
      e(
        "Drag to orbit. Shift = Pan, Ctrl = suspend gravity.",
        "Faites glisser pour orbiter. Maj = Panoramique, Ctrl = suspendre la gravité.",
        null,
        null,
        null,
      ),
    ],
    modificateurs: [
      m("Maj", "maintenu", "Passe en panoramique.", "instructor"),
      m("Ctrl", "maintenu", "Suspend la gravité (les verticales ne restent pas verticales).", "instructor"),
    ],
    inferences: [],
    apresFin: "Échap rend l'outil précédent.",
    offre: "gratuite",
    sourceReference: `${R_MESURE} § 2`,
    statutReleve: "observe",
  },
  {
    id: "panoramique",
    libelle: "Panoramique",
    libelleSketchUp: "Pan",
    famille: "camera",
    raccourci: "H",
    emplacement: "barre",
    etapes: [e("Drag in direction to pan", "Faites glisser dans une direction pour vous déplacer", null, null, null)],
    modificateurs: [],
    inferences: [],
    apresFin: "Échap rend l'outil précédent.",
    offre: "gratuite",
    sourceReference: `${R_MESURE} § 2 ; ${R_MODIF} § 12`,
    statutReleve: "observe",
  },
  {
    id: "zoom",
    libelle: "Zoom",
    libelleSketchUp: "Zoom",
    famille: "camera",
    raccourci: "Z",
    emplacement: "grille",
    etapes: [
      e(
        "Drag cursor to zoom.  Up is in, down is out. Shift to change Field of View.",
        "Faites glisser le curseur pour zoomer.  Vers le haut : avant, vers le bas : arrière. Maj pour changer le champ de vision.",
        "Field of View",
        "Champ de vision",
        "champ-vision",
        { valeurInitiale: "35.00 deg." },
      ),
    ],
    modificateurs: [m("Maj", "maintenu", "Change le champ de vision en degrés.", "instructor")],
    inferences: [],
    apresFin: null,
    offre: "gratuite",
    sourceReference: `${R_MESURE} § 2`,
    statutReleve: "observe",
  },
  {
    id: "zoom-etendu",
    libelle: "Zoom étendu",
    libelleSketchUp: "Zoom Extents",
    famille: "camera",
    raccourci: "Ctrl+Maj+E",
    emplacement: "grille",
    etapes: [e(null, null, null, null, null, { condition: "action immédiate" })],
    modificateurs: [],
    inferences: [],
    apresFin: "La vue est cadrée sur tout le modèle (sans tenir compte des panneaux de droite).",
    offre: "gratuite",
    sourceReference: `${R_MESURE} § 2`,
    statutReleve: "observe",
  },
  {
    id: "zoom-fenetre",
    libelle: "Zoom fenêtre",
    libelleSketchUp: "Zoom Window",
    famille: "camera",
    raccourci: "Maj+W",
    emplacement: "grille",
    etapes: [e("Drag window area to zoom to", "Faites glisser une fenêtre sur la zone à agrandir", null, null, null)],
    modificateurs: [],
    inferences: [],
    apresFin: "Zoom sur la zone puis retour à l'outil précédent.",
    offre: "gratuite",
    sourceReference: `${R_MESURE} § 2`,
    statutReleve: "observe",
  },
  {
    id: "positionner-camera",
    libelle: "Positionner la caméra",
    libelleSketchUp: "Position Camera",
    famille: "camera",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e("Select the camera position.", "Sélectionnez la position de la caméra.", "Height Offset", "Hauteur", "longueur", {
        valeurInitiale: "~ 1.68 m",
      }),
    ],
    modificateurs: [],
    inferences: [],
    apresFin: "L'œil est placé au-dessus du point cliqué et Regarder autour s'active automatiquement.",
    offre: "gratuite",
    sourceReference: `${R_MESURE} § 2`,
    statutReleve: "observe",
  },
  {
    id: "regarder-autour",
    libelle: "Regarder autour",
    libelleSketchUp: "Look Around",
    famille: "camera",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e(
        "Drag in direction to turn camera",
        "Faites glisser dans une direction pour tourner la caméra",
        "Eye Height",
        "Hauteur d'œil",
        "longueur",
      ),
    ],
    modificateurs: [],
    inferences: [],
    apresFin: "Échap rend l'outil précédent.",
    offre: "gratuite",
    sourceReference: `${R_MESURE} § 2`,
    statutReleve: "observe",
  },
  {
    id: "marcher",
    libelle: "Marcher",
    libelleSketchUp: "Walk",
    famille: "camera",
    raccourci: null,
    emplacement: "grille",
    etapes: [
      e(
        "Click and drag to walk. Ctrl = run, Shift = move vertically or sideways, Alt = disable collision detection",
        "Cliquez et faites glisser pour marcher. Ctrl = courir, Maj = se déplacer verticalement ou latéralement, Alt = désactiver la détection de collision",
        "Eye Height",
        "Hauteur d'œil",
        "longueur",
      ),
    ],
    modificateurs: [
      m("Ctrl", null, "Courir.", "instructor"),
      m("Maj", null, "Monter/descendre au lieu d'avancer/reculer.", "instructor"),
      m("Alt", null, "Traverser les objets (détection de collision désactivée).", "instructor"),
    ],
    inferences: [],
    apresFin: null,
    offre: "gratuite",
    sourceReference: `${R_MESURE} § 2`,
    statutReleve: "observe",
  },
];

// ---------------------------------------------------------------------------------------------------------
// Panneaux

export type TypeChamp =
  | "case"
  | "curseur"
  | "liste"
  | "nombre"
  | "texte"
  | "lecture"
  | "bouton"
  | "boutons-exclusifs"
  | "onglets";

export interface ChampPanneau {
  readonly libelle: string;
  readonly libelleSketchUp: string;
  readonly type: TypeChamp;
  /** Valeur relevée sur un modèle neuf (gabarit « Decimal - Meters ») ; null si non relevée. */
  readonly defaut: string | number | boolean | null;
  readonly min: number | null;
  readonly max: number | null;
  readonly choix: readonly string[] | null;
  readonly note: string | null;
}

export interface SectionPanneau {
  readonly titre: string;
  readonly titreSketchUp: string | null;
  readonly champs: readonly ChampPanneau[];
}

export interface Panneau {
  readonly id: string;
  readonly libelle: string;
  readonly libelleSketchUp: string;
  /** Rang dans la colonne de droite (1 = haut), null si absent de la colonne relevée. */
  readonly ordre: number | null;
  readonly offre: Offre;
  readonly sections: readonly SectionPanneau[];
  readonly sourceReference: string;
  readonly statutReleve: StatutReleve;
}

interface OptionsChamp {
  readonly defaut?: string | number | boolean;
  readonly min?: number;
  readonly max?: number;
  readonly choix?: readonly string[];
  readonly note?: string;
}

function c(libelleSketchUp: string, libelle: string, type: TypeChamp, o: OptionsChamp = {}): ChampPanneau {
  return {
    libelle,
    libelleSketchUp,
    type,
    defaut: o.defaut ?? null,
    min: o.min ?? null,
    max: o.max ?? null,
    choix: o.choix ?? null,
    note: o.note ?? null,
  };
}

const s = (titreSketchUp: string | null, titre: string, champs: readonly ChampPanneau[]): SectionPanneau => ({
  titre,
  titreSketchUp,
  champs,
});

/** Polices relevées (Entity Info des cotes et textes, boîte 3D Text). */
export const POLICES: readonly string[] = [
  "Architects Daughter",
  "Concert One",
  "Lato",
  "Lora",
  "Merriweather",
  "Montserrat",
  "Noto Sans",
  "Open Sans",
  "Oswald",
  "PT Sans",
  "Permanent Marker",
  "Playball",
  "Prompt",
  "Raleway",
  "Roboto",
];
const EXTREMITES = ["None", "Slash", "Open arrow", "Closed arrow", "Dot"] as const;
const TAILLES = ["9", "10", "11", "12", "14", "18", "20", "24", "32"] as const;
const MATIERES_TY = [
  "Default material",
  "Ty_Blue1",
  "Ty_Blue2",
  "Ty_Blue3",
  "Ty_Blue4",
  "Ty_Brown1",
  "Ty_Brown2",
  "Ty_Gray1",
  "Ty_Gray2",
  "Ty_Green",
  "Ty_Orange",
  "Ty_Red",
  "Ty_Skin",
  "Ty_Yellow",
] as const;

const CHAMPS_MATIERE_BALISE = [
  c("Materials — Front", "Matière — recto", "liste", { defaut: "Default material" }),
  c("Tags", "Balises", "liste", { defaut: "Untagged" }),
];

export const PANNEAUX: readonly Panneau[] = [
  {
    id: "info-entite",
    libelle: "Info entité",
    libelleSketchUp: "Entity Info",
    ordre: 1,
    offre: "gratuite",
    sections: [
      s("No Selection", "Aucune sélection", []),
      s("Face", "Face", [
        c("Area", "Aire", "lecture"),
        c("Materials — Front", "Matière — recto", "liste", { defaut: "Default material" }),
        c("Materials — Back", "Matière — verso", "liste", { defaut: "Default material" }),
        c("Tags", "Balises", "liste", { defaut: "Untagged" }),
        c("Cast Shadows", "Projette des ombres", "case", { defaut: true }),
        c("Receive Shadows", "Reçoit des ombres", "case", { defaut: true }),
      ]),
      s("Arc", "Arc", [
        c("Arc length", "Longueur d'arc", "lecture"),
        c("Radius", "Rayon", "nombre"),
        c("Segments", "Segments", "nombre", { defaut: 12 }),
        ...CHAMPS_MATIERE_BALISE,
        c("Cast Shadows", "Projette des ombres", "case"),
      ]),
      s("Radial Dimension", "Cote", [
        c("Font", "Police", "liste", { defaut: "Architects Daughter", choix: POLICES }),
        c("Style", "Style", "liste", { defaut: "Regular" }),
        c("Size", "Taille", "liste", { defaut: "12", choix: TAILLES }),
        c("Align to", "Aligner sur", "boutons-exclusifs", {
          choix: ["Align text centered on dimension line", "Align text to the screen"],
        }),
        c("Endpoints", "Extrémités", "boutons-exclusifs", { choix: EXTREMITES }),
        ...CHAMPS_MATIERE_BALISE,
      ]),
      s("Text", "Texte avec repère", [
        c("Font", "Police", "liste", { defaut: "Architects Daughter", choix: POLICES }),
        c("Size", "Taille", "liste", { choix: TAILLES }),
        c("Endpoints", "Extrémités", "boutons-exclusifs", {
          defaut: "Closed arrow",
          choix: ["None", "Slash", "Open arrow", "Closed arrow"],
        }),
        c("Align to", "Aligner sur", "boutons-exclusifs", {
          defaut: "Align Leader Text to Pin",
          choix: ["Align Leader Text to the Screen", "Align Leader Text to Pin"],
        }),
        ...CHAMPS_MATIERE_BALISE,
      ]),
      s("Section Plane", "Plan de coupe", [
        c("Instance Name", "Nom d'instance", "texte"),
        c("Symbol", "Symbole", "texte"),
        c("Tags", "Balises", "liste"),
      ]),
      s("Solid Component", "Composant", [
        c("Volume", "Volume", "lecture"),
        c("Instance", "Instance", "texte"),
        c("Definition", "Définition", "texte", { defaut: "Component" }),
        ...CHAMPS_MATIERE_BALISE,
        c("Shadows", "Ombres", "case", { note: "Cast / Receive" }),
        c("Unlocked", "Déverrouillé", "lecture"),
      ]),
    ],
    sourceReference: `${R_MESURE} § 4.1, § 1.2, § 1.5, § 1.6 ; ${R_PANN} « Entity Info (arc) » ; ${R_COMPL} § 3.3`,
    statutReleve: "observe",
  },
  {
    id: "composants",
    libelle: "Composants",
    libelleSketchUp: "Components",
    ordre: 2,
    offre: "gratuite",
    sections: [
      s(null, "Actions", [
        c("Edit Component Details", "Modifier les détails du composant", "bouton", {
          note: "grisé sans composant sélectionné",
        }),
        c("Open 3D Warehouse", "Ouvrir 3D Warehouse", "bouton"),
      ]),
      s(null, "Liste du modèle", [
        c("Overflow", "Menu ⋮", "bouton", { choix: ["Edit Component Details", "Upload to 3D Warehouse"] }),
      ]),
    ],
    sourceReference: `${R_MESURE} § 4.2`,
    statutReleve: "observe",
  },
  {
    id: "instructeur",
    libelle: "Instructeur",
    libelleSketchUp: "Instructor",
    ordre: 3,
    offre: "gratuite",
    sections: [
      s(null, "Contenu", [
        c("Tool Operation", "Fonctionnement de l'outil", "lecture"),
        c("Modifier Keys", "Touches modificatrices", "lecture"),
        c("Tips", "Astuces", "lecture"),
      ]),
    ],
    sourceReference: `${R_MESURE} § 4.3`,
    statutReleve: "observe",
  },
  {
    id: "entrepot-3d",
    libelle: "3D Warehouse",
    libelleSketchUp: "3D Warehouse",
    ordre: 4,
    offre: "gratuite",
    sections: [],
    sourceReference: `${R_MESURE} § 4.4 ; ${R_PANN} § 6`,
    statutReleve: "non-verifie",
  },
  {
    id: "materiaux",
    libelle: "Matériaux",
    libelleSketchUp: "Materials",
    ordre: 5,
    offre: "gratuite",
    sections: [
      s(null, "En-tête", [
        c("Tabs", "Onglets", "onglets", { defaut: "In Model", choix: ["In Model", "Browse", "3D Warehouse"] }),
        c("Delete Materials", "Supprimer des matières", "bouton"),
        c("Import Material", "Importer une matière", "bouton"),
      ]),
      s("Materials In Use", "Matières utilisées", [
        c("Materials In Use", "Matières utilisées", "liste", {
          defaut: "Default material",
          choix: MATIERES_TY,
          note: "grille de vignettes 4 par ligne ; les Ty_* viennent du personnage d'échelle",
        }),
      ]),
      s("Browse", "Parcourir", [
        c("Categories", "Catégories", "liste", {
          choix: [
            "Asphalt & Concrete",
            "Brick",
            "Fabric",
            "Glass",
            "Ground",
            "Metal",
            "Patterns",
            "Plaster",
            "Plastic",
            "Roofing",
            "Solid Colors",
            "Stone",
            "Tile",
            "Wood",
          ],
        }),
      ]),
    ],
    sourceReference: `${R_MESURE} § 4.5 ; ${R_COMPL} § 1`,
    statutReleve: "observe",
  },
  {
    id: "styles",
    libelle: "Styles",
    libelleSketchUp: "Styles",
    ordre: 6,
    offre: "gratuite",
    sections: [],
    sourceReference: `${R_MESURE} § 4.6 ; ${R_PANN} § 1`,
    statutReleve: "non-verifie",
  },
  {
    id: "balises",
    libelle: "Balises",
    libelleSketchUp: "Tags",
    ordre: 7,
    offre: "gratuite",
    sections: [
      s(null, "Barre d'icônes", [
        c("Toggle Master Visibility", "Visibilité générale", "bouton"),
        c("Create Tag", "Créer une balise", "bouton"),
        c("Create Folder", "Créer un dossier", "bouton", { note: "grisé" }),
        c("Sort Tags", "Trier les balises", "bouton"),
        c("Color by Tag", "Couleur par balise", "bouton"),
        c("Purge unused", "Purger les inutilisées", "bouton"),
        c("Search tags...", "Rechercher des balises…", "texte"),
      ]),
      s("Create New Tag", "Créer une balise", [
        c("Tag Name", "Nom de la balise", "texte", { defaut: "Tag1" }),
        c("Choose tag color", "Couleur de la balise", "liste"),
        c("Choose dash pattern", "Motif de pointillé", "liste"),
      ]),
      s(null, "Ligne d'une balise", [
        c("View Tags", "Visibilité", "case"),
        c("Overflow", "Menu ⋮", "bouton", { choix: ["Apply", "Edit", "Delete"] }),
      ]),
    ],
    sourceReference: `${R_MESURE} § 4.7`,
    statutReleve: "observe",
  },
  {
    id: "ombres",
    libelle: "Ombres",
    libelleSketchUp: "Shadows",
    ordre: 8,
    offre: "gratuite",
    sections: [
      s(null, "Ombres", [
        c("Shadows", "Ombres", "case", { defaut: false }),
        c("On face", "Sur les faces", "case", { defaut: true }),
        c("On ground", "Sur le sol", "case", { defaut: true }),
        c("From edges", "Depuis les arêtes", "case", { defaut: false }),
        c("Use sun for shading", "Utiliser le soleil pour l'ombrage", "case", { defaut: false }),
        c("Timezone", "Fuseau horaire", "lecture", { note: "« UTC-7:00 » relevé ; modifiable via Add Location" }),
        c("Time", "Heure", "curseur", {
          min: 0,
          max: 600,
          note: "valeur relevée 406 ≈ 1:30 PM ; bornes affichées selon lever/coucher (6:44 AM – 4:44 PM)",
        }),
        c("Date", "Date", "curseur", { min: 1, max: 365, note: "valeur relevée 312 (11/08)" }),
        c("Light", "Clair", "curseur", { defaut: 80, min: 0, max: 100 }),
        c("Dark", "Sombre", "curseur", { defaut: 45, min: 0, max: 100 }),
        c("Add Location", "Ajouter un lieu", "bouton"),
      ]),
      s("Fog Settings", "Brouillard", [
        c("Show Fog", "Afficher le brouillard", "case", { defaut: false }),
        c("Use Background Color", "Utiliser la couleur de fond", "case", { defaut: true }),
        c("Distance", "Distance", "curseur", { note: "curseur double" }),
      ]),
    ],
    sourceReference: `${R_PANN} « Shadows »`,
    statutReleve: "observe",
  },
  {
    id: "scenes",
    libelle: "Scènes",
    libelleSketchUp: "Scenes",
    ordre: 9,
    offre: "gratuite",
    sections: [
      s(null, "Barre", [
        c("Add Scene", "Ajouter une scène", "bouton"),
        c("Update Active Scene", "Mettre à jour la scène active", "bouton"),
        c("Play Scenes Animation", "Lire l'animation des scènes", "bouton"),
        c("Edit Animation Settings", "Réglages de l'animation", "bouton"),
      ]),
      s("Camera", "Caméra", [
        c("Projection", "Projection", "boutons-exclusifs", {
          choix: ["Perspective", "Parallel Projection", "Two-Point Perspective"],
          note: "Perspective {on} dans la recherche",
        }),
        c("Field Of View (FOV)", "Champ de vision", "curseur", { defaut: 30, min: 0, max: 120 }),
      ]),
      s("Standard Views", "Vues standard", [
        c("Standard Views", "Vues standard", "bouton", {
          choix: [
            "Plan View (Top)",
            "South Elevation (Front)",
            "East Elevation (Right)",
            "North Elevation (Back)",
            "West Elevation (Left)",
            "Bottom View",
            "Iso",
          ],
        }),
      ]),
      s("My Scenes", "Mes scènes", [c("Add Scene", "Ajouter une scène", "bouton")]),
      s("Animation Settings", "Réglages de l'animation", [
        c("Enable Scene Transitions", "Activer les transitions", "case", { defaut: true }),
        c("Transition Time (s)", "Durée de transition (s)", "curseur", { defaut: 2, min: 0, max: 100 }),
        c("Delay Time (s)", "Délai (s)", "curseur", { defaut: 1, min: 0, max: 100 }),
      ]),
    ],
    sourceReference: `${R_PANN} « Scenes »`,
    statutReleve: "observe",
  },
  {
    id: "affichage",
    libelle: "Affichage",
    libelleSketchUp: "Display",
    ordre: 10,
    offre: "gratuite",
    sections: [
      s("Unhide", "Réafficher", [
        c("Unhide", "Réafficher", "bouton", { choix: ["All", "Selected", "Last"] }),
      ]),
      s("View", "Voir", [
        c("Hidden Objects", "Objets masqués", "case", { defaut: false }),
        c("Hidden Geometry", "Géométrie masquée", "case", { defaut: false }),
        c("Color By Tags", "Couleur par balise", "case", { defaut: false }),
        c("Section Planes", "Plans de coupe", "case", { defaut: false }),
        c("Section Cuts", "Coupes", "case", { defaut: true }),
        c("Section Cuts — number", "Coupes — nombre", "nombre", { defaut: 3, min: 1, max: 20 }),
        c("Section Fill", "Remplissage des coupes", "case", { defaut: true }),
        c("Axes", "Axes", "case", { defaut: true }),
        c("True North", "Nord géographique", "case", { defaut: false }),
        c("Guides", "Guides", "case", { defaut: true }),
        c("Delete all guides", "Supprimer tous les guides", "bouton"),
      ]),
      s("Component Edit", "Édition de composant", [
        c("Hide Rest of Model", "Masquer le reste du modèle", "case", { defaut: false }),
        c("Hide Similar Components", "Masquer les composants similaires", "case", { defaut: false }),
      ]),
    ],
    sourceReference: `${R_PANN} « Display »`,
    statutReleve: "observe",
  },
  {
    id: "adoucir-lisser",
    libelle: "Adoucir / Lisser",
    libelleSketchUp: "Soften / Smooth",
    ordre: 11,
    offre: "gratuite",
    sections: [
      s(null, "Arêtes", [
        c("Soften Coplanar Edges", "Adoucir les arêtes coplanaires", "case", { defaut: false }),
        c("Smooth Edges", "Lisser les arêtes", "case", { defaut: false }),
        c("Angle", "Angle", "curseur", { defaut: 30, min: 0, max: 180 }),
        c("Status", "État", "lecture", { choix: ["No softened edges", "No smoothed edges"] }),
      ]),
    ],
    sourceReference: `${R_PANN} « Soften / Smooth »`,
    statutReleve: "observe",
  },
  {
    id: "info-modele",
    libelle: "Info modèle",
    libelleSketchUp: "Model Info",
    ordre: 12,
    offre: "gratuite",
    sections: [
      s("Length Units", "Unités de longueur", [
        c("Format", "Format", "liste", { defaut: "Meter" }),
        c("Display Precision", "Précision d'affichage", "liste", { defaut: "0.00 m" }),
        c("Length Snapping", "Accrochage de longueur", "case", { defaut: true }),
        c("Length Snapping — value", "Accrochage de longueur — pas", "liste", { defaut: "0.01 m" }),
      ]),
      s("Area Units", "Unités d'aire", [
        c("Format", "Format", "liste", { defaut: "Square Meter" }),
        c("Display Precision", "Précision d'affichage", "liste", { defaut: "0.00 m²" }),
      ]),
      s("Volume Units", "Unités de volume", [
        c("Format", "Format", "liste", { defaut: "Cubic Meter" }),
        c("Display Precision", "Précision d'affichage", "liste", { defaut: "0.00 m³" }),
      ]),
      s("Angle Units", "Unités d'angle", [
        c("Precision", "Précision", "liste", { defaut: "0.0" }),
        c("Angle Snapping", "Accrochage d'angle", "case", { defaut: true }),
        c("Angle Snapping — value", "Accrochage d'angle — pas", "liste", { defaut: "15°" }),
      ]),
      s("Text Settings — Screen Text", "Texte écran", [
        c("Font", "Police", "liste", { defaut: "Architects Daughter", choix: POLICES }),
        c("Style", "Style", "liste", { defaut: "Regular" }),
        c("Size", "Taille", "liste", { defaut: "9" }),
        c("Update All Screen Text", "Mettre à jour tous les textes écran", "bouton"),
      ]),
      s("Text Settings — Leader Text", "Texte avec repère", [
        c("Font", "Police", "liste", { defaut: "Architects Daughter", choix: POLICES }),
        c("Style", "Style", "liste", { defaut: "Regular" }),
        c("Size", "Taille", "liste", { defaut: "9" }),
        c("Endpoints", "Extrémités", "boutons-exclusifs", { choix: EXTREMITES }),
        c("Align to", "Aligner sur", "boutons-exclusifs", { choix: ["Screen", "Pin"] }),
        c("Update All Leader Text", "Mettre à jour tous les textes avec repère", "bouton"),
      ]),
      s("Dimensions Settings", "Cotes", [
        c("Font", "Police", "liste", { defaut: "Architects Daughter", choix: POLICES }),
        c("Style", "Style", "liste", { defaut: "Regular" }),
        c("Size", "Taille", "liste", { defaut: "12" }),
        c("Align to", "Aligner sur", "boutons-exclusifs", { choix: ["above", "centered", "outside", "screen"] }),
        c("Endpoints", "Extrémités", "boutons-exclusifs", { choix: EXTREMITES }),
        c("Update All Dimensions", "Mettre à jour toutes les cotes", "bouton"),
      ]),
    ],
    sourceReference: `${R_PANN} « Model Info »`,
    statutReleve: "observe",
  },
  {
    id: "outliner",
    libelle: "Structure (Outliner)",
    libelleSketchUp: "Outliner",
    ordre: null,
    offre: "payante",
    sections: [],
    sourceReference: `${R_MESURE} § 4 ; ${R_PANN} § 7 ; ${R_DOC} § 9`,
    statutReleve: "non-verifie",
  },
  {
    id: "inspecteur-solides",
    libelle: "Inspecteur de solides",
    libelleSketchUp: "Solid Inspector",
    ordre: null,
    offre: "payante",
    sections: [],
    sourceReference: `${R_MESURE} § 4 ; ${R_PANN} § 7 ; ${R_DOC} § 9`,
    statutReleve: "non-verifie",
  },
  {
    id: "commentaires",
    libelle: "Commentaires",
    libelleSketchUp: "Comments",
    ordre: null,
    offre: "payante",
    sections: [],
    sourceReference: `${R_MESURE} § 4 ; ${R_PANN} § 7`,
    statutReleve: "non-verifie",
  },
  {
    id: "environnements",
    libelle: "Environnements",
    libelleSketchUp: "Environments",
    ordre: null,
    offre: "gratuite",
    sections: [],
    sourceReference: `${R_DOC} § 9`,
    statutReleve: "non-verifie",
  },
];

// ---------------------------------------------------------------------------------------------------------
// Recherche

/** Minuscules, sans accents, espaces réduits. */
export function normaliserTexte(t: string): string {
  return t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9/+]+/g, " ")
    .trim();
}

const ORDRE_MODIFS = ["ctrl", "alt", "maj"] as const;
const SYNONYMES: Readonly<Record<string, string>> = {
  shift: "maj",
  maj: "maj",
  control: "ctrl",
  ctrl: "ctrl",
  alt: "alt",
  space: "espace",
  espace: "espace",
};
const AFFICHAGE: Readonly<Record<string, string>> = { ctrl: "Ctrl", alt: "Alt", maj: "Maj", espace: "Espace" };

/**
 * Raccourcis en deux temps (décision du maître d'ouvrage, 27 novembre 2026) : les touches libres étant épuisées, une
 * commande peut se taper en deux temps, la touche d'entrée puis une touche (« Ctrl+Maj+Espace, R »).
 */
export const ENTREE_DEUX_TEMPS = "Ctrl+Maj+Espace";
/** Seconde touche d'un raccourci en deux temps (« R », « Maj+R »), sinon null. */
export function secondTemps(r: string): string | null {
  const [a, b, ...reste] = r.split(",");
  if (b === undefined || reste.length > 0) return null;
  return normaliserRaccourci(a!) === ENTREE_DEUX_TEMPS ? normaliserRaccourci(b) : null;
}

/**
 * Menu par familles (décision du maître d'ouvrage, 28 novembre 2026, maquette `c4-deux-temps-familles.png`) : les lettres
 * seules du second temps étant épuisées, une **porte** (Maj + lettre) ouvre la liste d'une famille, où chaque commande a
 * sa touche (« Ctrl+Maj+Espace, Maj+I, N »). Les raccourcis en deux temps existants ne changent pas.
 */
/**
 * Règle des portes 21a (maître d'ouvrage, 29 novembre 2026) : aucune nouvelle porte hors « Modification » (Maj+Q), qui
 * reçoit les commandes des familles d'extensions F02, F03, F04, F05 et F18 ; Maj+Y reste en réserve.
 */
export type FamilleDeuxTemps = "echanges" | "batiment" | "site" | "rendu" | "mise-en-page" | "collaboration" | "modification";
export const FAMILLES_DEUX_TEMPS: readonly { readonly id: FamilleDeuxTemps; readonly porte: string }[] = Object.freeze([
  { id: "echanges", porte: "Maj+I" },
  { id: "batiment", porte: "Maj+B" },
  { id: "site", porte: "Maj+T" },
  { id: "rendu", porte: "Maj+M" },
  { id: "mise-en-page", porte: "Maj+S" },
  { id: "collaboration", porte: "Maj+L" },
  { id: "modification", porte: "Maj+Q" },
]);
/**
 * (F14, lot 0 ; règle des portes 21a du 29.11.2026) Rubriques d'une famille partagée, dans l'ordre d'affichage : chaque
 * commande prend la rubrique de sa famille de commande. Une famille sans rubriques affiche ses commandes d'un bloc.
 */
export const RUBRIQUES_DEUX_TEMPS: Readonly<Partial<Record<FamilleDeuxTemps, readonly { readonly famille: string; readonly libelle: string }[]>>> = Object.freeze({
  rendu: [
    { famille: "matiere", libelle: "matieres" },
    { famille: "scene", libelle: "scenes" },
  ],
});
/** Raccourci en trois temps (entrée, porte d'une famille, touche) : la famille et la touche, sinon null. */
export function troisTemps(r: string): { readonly famille: FamilleDeuxTemps; readonly touche: string } | null {
  const parts = r.split(",");
  if (parts.length !== 3 || normaliserRaccourci(parts[0]!) !== ENTREE_DEUX_TEMPS) return null;
  const porte = normaliserRaccourci(parts[1]!);
  const f = FAMILLES_DEUX_TEMPS.find((x) => x.porte === porte);
  return f ? { famille: f.id, touche: normaliserRaccourci(parts[2]!) } : null;
}
/** Texte comparé par la recherche de l'encadré : minuscules, sans accents ni espaces superflus. */
export function texteRecherche(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Forme canonique d'un raccourci : modificateurs dans l'ordre Ctrl, Alt, Maj, puis la touche (`Ctrl+Maj+E`) ; en deux
 * temps, chaque temps sous cette forme, séparés par « , » (`Ctrl+Maj+Espace, R`). */
export function normaliserRaccourci(r: string): string {
  if (r.includes(",")) return r.split(",").map((x) => normaliserRaccourci(x)).join(", ");
  const morceaux = r
    .split("+")
    .map((x) => x.trim())
    .filter((x) => x !== "");
  const modifs = new Set<string>();
  let touche = "";
  for (const brut of morceaux) {
    const k = SYNONYMES[brut.toLowerCase()] ?? brut.toLowerCase();
    if ((ORDRE_MODIFS as readonly string[]).includes(k)) modifs.add(k);
    else touche = k;
  }
  const tete = ORDRE_MODIFS.filter((k) => modifs.has(k)).map((k) => AFFICHAGE[k] ?? k);
  const pied = touche === "" ? [] : [AFFICHAGE[touche] ?? touche.toUpperCase()];
  return [...tete, ...pied].join("+");
}

export function outilParId(id: string): Outil | null {
  return OUTILS.find((o) => o.id === id) ?? null;
}

export function outilParRaccourci(raccourci: string): Outil | null {
  const cible = normaliserRaccourci(raccourci);
  if (cible === "") return null;
  return OUTILS.find((o) => o.raccourci !== null && normaliserRaccourci(o.raccourci) === cible) ?? null;
}

export function panneauParId(id: string): Panneau | null {
  return PANNEAUX.find((p) => p.id === id) ?? null;
}

/**
 * Recherche d'outils par libellé français ou anglais (ou identifiant), insensible à la casse et aux accents.
 * Tous les mots de la requête doivent figurer ; tri : correspondance exacte, puis début de libellé, puis le reste.
 */
export function rechercherOutil(texte: string): Outil[] {
  const q = normaliserTexte(texte);
  if (q === "") return [];
  const mots = q.split(" ");
  const notes: { outil: Outil; note: number; rang: number }[] = [];
  OUTILS.forEach((outil, rang) => {
    const libelles = [outil.libelle, outil.libelleSketchUp, outil.id.replace(/-/g, " ")].map(normaliserTexte);
    const tout = libelles.join(" ");
    if (!mots.every((mot) => tout.includes(mot))) return;
    const note = libelles.some((l) => l === q) ? 0 : libelles.some((l) => l.startsWith(q)) ? 1 : 2;
    notes.push({ outil, note, rang });
  });
  return notes.sort((a, b) => a.note - b.note || a.rang - b.rang).map((n) => n.outil);
}
