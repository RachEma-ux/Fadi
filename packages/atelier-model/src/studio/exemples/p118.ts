import type { StudioCommand } from "../composition/types.js";
import { LIMITES_LOCAL_SOURCE, type StudioLocalSource } from "../architecture/locaux-source.js";
import type { StudioPoteauSource } from "../architecture/poteaux-source.js";
import type { StudioOpening, StudioOpeningKind, StudioSlab, StudioWall } from "../architecture/types.js";
import { aireNetteDalle, motifVidesDalle, validerDalle } from "../architecture/structure.js";
import { studioRingSimple, studioSignedArea } from "../courbes.js";
import { geometrieMur, ouverturesSeChevauchent, placerOuverture, type GeometrieMur } from "../architecture/geometrie.js";
import { STUDIO_LIMITS } from "../noyau/limites.js";
import { identifier, StudioValidationError } from "../noyau/validation.js";
import { validerNiveau } from "../batiment/niveaux.js";
import type { StudioNiveau } from "../batiment/niveaux.js";
import type { StudioPoint } from "../noyau/types.js";
import { STUDIO_TEXT_MAX } from "../objets/texte.js";
import { TOLERANCE_AIRE_ABS, TOLERANCE_AIRE_REL } from "../../unites.js";
import { accord } from "../../accord.js";

/**
 * Convertisseur PUR « niveau `floorDesign` de l'exemple P.118 → commandes Studio » (`studio-commands/1`). Il ne produit
 * que ce que `studio-document/1` représente fidèlement : murs d'architecture, ouvertures (portes, fenêtres), cotes,
 * textes, polylignes des tracés (`paths`, trous compris), calques (nom, visibilité, verrou) et leur couleur en apparence
 * d'affichage, propriétés déclarées (nom et type d'un mur, repère et nom d'une ouverture), nom d'un local en étiquette. Tout le reste
 * est déclaré absent dans le rapport (`absents`), jamais simulé ; tout élément refusé par le modèle l'est aussi (`refus`).
 * Les poteaux de source sont préparés séparément des commandes pour l'installation. Ils ne portent aucun corps.
 * Les tracés `role = floor-slab` fermés deviennent des dalles (LOD-S2) : contour et vides en anneaux, base = altitude du
 * niveau + `baseOffset`, `height` en épaisseur de REPRÉSENTATION (`statutEpaisseur`) ; l'épaisseur structurelle, le
 * matériau et toute quantité structurelle restent non évalués, et la valeur `thickness` de l'exemple est rapportée
 * non reprise. Une dalle refusée (motif et identifiant au rapport) reste lisible en polylignes, comme avant.
 * Niveaux (LOD-S3) : chaque feuille définit en tête son niveau de document (identifiant = clé du niveau, nom = `name`,
 * ou la clé quand il manque, signalé ; cote = `elevation`). Murs et dalles y sont rattachés (`niveauId`), les ouvertures
 * par leur mur ; les bases restent absolues (le niveau les référence sans s'y ajouter). Les poteaux de source restent
 * hors document, non rattachés ; les dessins (cotes, textes, polylignes) restent sur la feuille.
 *
 * Rapport EXHAUSTIF : pour chaque famille lue (`niveau`, `layers`, `walls`, `doors`, `windows`, `paths`, `paths · holes`,
 * `dims`, `texts`, `rooms`, `columns`, `stairs`), `CLES_CONSOMMEES_P118` liste les clés que le convertisseur lit ; toute
 * autre clé présente dans l'exemple devient une entrée `absents` (« famille · clé », nombre d'éléments qui la portent,
 * `origine`), avec sa raison propre quand elle est connue. La famille sans représentation (`stairs`) est
 * déclarée absente en entier, avec la liste de ses clés. Un test vérifie que l'union des clés du jeu
 * P.118, moins les clés consommées et déclarées, est vide. `kind` est contrôlé (nature attendue de la famille).
 *
 * Repères : les coordonnées des murs, baies, cotes, textes et tracés sont en mètres dans le repère LOCAL du plan de
 * l'exemple ; elles sont reprises telles quelles dans le `local-2d` de Studio. Le repère cadastral (`nativeParcel`,
 * EPSG:26191) n'est jamais lu. Les polygones des métadonnées `rooms` sont exprimés dans un AUTRE repère (aligné sur les
 * stations de la trame, non déclaré dans l'exemple) : ils ne sont pas convertis, pour ne pas mélanger deux repères ;
 * les locaux sont dessinés par leurs tracés `role = room`, qui sont dans le repère du plan. Le reste des métadonnées
 * (étage, code, nom, aire déclarée, catégorie, notes) est repris en données de source (version 7), comme les poteaux ;
 * le rapport nomme, pour chaque espace, les tracés du même niveau dont le nom commence par son code, ou dit qu'il n'y en a pas.
 *
 * Valeurs : uniquement les nombres de l'exemple. Les seules transformations sont déclarées dans le rapport :
 * position d'une ouverture (bord de début = t × longueur − largeur / 2 ; `t` est la fraction du CENTRE de la baie le long
 * du mur), base d'un mur = altitude du niveau, couleurs mises en minuscules, sommets consécutifs répétés retirés,
 * étiquette d'un local placée au centroïde de son tracé (dérivé, seulement s'il tombe dans le contour et hors de ses
 * trous). Les
 * conventions graphiques indispensables au format (hauteur, rotation et justification d'un texte, qui n'existent pas
 * dans l'exemple) sont nommées dans `conventions` : ce sont des réglages d'affichage, pas des données du projet.
 *
 * Façades (version 6) : les baies du corpus sont celles du projet retenu (lu par `lireFacadeRetenueP118` et passé
 * en option), sur les murs de façade et poteaux du tracé corrigé de 1 cm. Pour un niveau dont les baies portent
 * la clé `role` de cette source, `rapport.facade` rappelle la source et son statut, liste les motifs écrits par la source
 * (`roles`), les baies de façade croisées par un bout de mur ou par un poteau de source (signalé, jamais corrigé) et les
 * éléments de façade du projet retenu que studio-document/1 ne représente pas (`nonRepresentes`). La clé `role` est
 * déclarée absente avec sa raison.
 *
 * Version : `VERSION_CONVERSION_P118` change à chaque évolution du résultat d'installation ; le serveur l'inscrit
 * dans les identifiants de requête et dans le marquage de l'étude installée.
 */

/** Version du convertisseur (à incrémenter dès que le résultat d'installation change). */
export const VERSION_CONVERSION_P118 = 7;

/** Familles de l'exemple inventoriées par le rapport. */
export const FAMILLES_P118 = ["niveau", "layers", "walls", "doors", "windows", "paths", "paths · floor-slab", "paths · holes", "dims", "texts", "rooms", "columns", "stairs"] as const;
export type FamilleP118 = (typeof FAMILLES_P118)[number];
/**
 * Clés LUES par le convertisseur, par famille (converties, contrôlées, ou comptées pour une déclaration de famille). Les
 * familles `rooms` et `stairs` n'ont aucune clé consommée : elles sont déclarées absentes en entier.
 */
export const CLES_CONSOMMEES_P118: Readonly<Record<FamilleP118, readonly string[]>> = Object.freeze({
  niveau: ["id", "name", "elevation", "layers", "walls", "doors", "windows", "paths", "dims", "texts", "rooms", "columns", "stairs"],
  layers: ["color", "visible", "locked"],
  walls: ["id", "kind", "a", "b", "thickness", "height", "layer", "lineRef", "name", "type"],
  doors: ["id", "kind", "hostWallId", "t", "width", "height", "sill", "mark", "name"],
  windows: ["id", "kind", "hostWallId", "t", "width", "height", "sill", "mark", "name"],
  paths: ["id", "kind", "name", "points", "holes", "closed", "role", "layer"],
  "paths · floor-slab": ["id", "kind", "name", "points", "holes", "closed", "role", "layer", "height", "baseOffset"],
  "paths · holes": ["id", "kind", "poly"],
  dims: ["id", "kind", "a", "b", "offset", "layer"],
  texts: ["id", "kind", "x", "y", "text", "layer"],
  rooms: ["level", "code", "name", "area", "category", "notes"],
  columns: ["id", "kind", "p", "width", "depth", "height"],
  stairs: [],
});
/** Nature (`kind`) attendue d'un élément de chaque famille, quand l'exemple la déclare. */
const NATURES: Partial<Record<FamilleP118, string>> = { walls: "wall", doors: "door", windows: "window", paths: "path", "paths · floor-slab": "path", "paths · holes": "poly", dims: "dim", texts: "text", columns: "column" };
const EXTRUSION = "tracés dessinés en plan seulement : solides, dalles de toiture et leurs épaisseurs ou décalages ne sont pas des objets studio-document/1 fidèles (aucune extrusion simulée)";
/** Rôle des tracés repris en dalles (LOD-S2). */
export const ROLE_DALLE_P118 = "floor-slab";
const COULEUR_OBJET = "couleur propre d'un objet non reprise (seule la couleur du calque l'est)";
/**
 * Projet retenu dont viennent les baies du corpus (Façade P.118), lu dans le fichier versé au dépôt
 * (`apps/api/src/data/examples/p118-retenu-peau-flottante.json`) par `lireFacadeRetenueP118` : rien n'est écrit ici.
 * Les textes restent ceux de la source, dans sa langue.
 */
export interface FacadeRetenueP118 {
  /** Proposition retenue, telle que la source la nomme. */
  proposition: string;
  /** Révision de la source (`revision`), ou null si elle n'en déclare pas. */
  revision: number | null;
  /** Statut écrit par la source. */
  statut: string;
  /**
   * Éléments de façade sans représentation dans studio-document/1 : chaque entrée de `elements`, puis `socle` et
   * `couronnement`, avec leurs propres clés et valeurs telles que la source les écrit (déclarés, jamais dessinés ni
   * approchés). L'écran choisit ses libellés ; rien n'est traduit ni arrondi ici.
   */
  nonRepresentes: ElementNonRepresenteP118[];
}
/** Valeur écrite par la source : texte, nombre ou liste de textes et de nombres, telle quelle. */
export type ValeurSourceP118 = string | number | (string | number)[];
/** Un élément de façade non représenté, tel que la source l'écrit. */
export interface ElementNonRepresenteP118 {
  /** `element` : une entrée de `elements` ; `socle`, `couronnement` : les rubriques de même nom. */
  rubrique: "element" | "socle" | "couronnement";
  /** Type écrit par la source (`type`), ou le nom de la rubrique ; null si l'élément n'en déclare pas de lisible. */
  type: string | null;
  /** Autres clés lisibles, dans l'ordre de la source ; `texte` pour une rubrique écrite comme un seul texte. */
  champs: { cle: string; valeur: ValeurSourceP118 }[];
  /**
   * Données de la source écartées à la lecture (champ booléen, objet, nul ou texte vide, partie illisible d'une liste,
   * type illisible, entrée qui n'est pas un objet) : comptées ici, jamais perdues en silence ni montrées brutes.
   */
  nonLus: number;
}
const RUBRIQUES_NON_REPRESENTEES = ["socle", "couronnement"] as const;
/** Valeur de la source gardée telle quelle si elle est lisible (texte non vide, nombre fini, liste de ceux-là) ; `ecartes` : parties écartées. */
function valeurSource(v: unknown): { valeur: ValeurSourceP118 | null; ecartes: number } {
  if (typeof v === "string") return v.trim() ? { valeur: v, ecartes: 0 } : { valeur: null, ecartes: 1 };
  if (typeof v === "number") return Number.isFinite(v) ? { valeur: v, ecartes: 0 } : { valeur: null, ecartes: 1 };
  if (Array.isArray(v)) {
    const l = v.filter((x): x is string | number => (typeof x === "string" && x.trim() !== "") || (typeof x === "number" && Number.isFinite(x)));
    const ecartes = v.length - l.length;
    return l.length ? { valeur: l, ecartes } : { valeur: null, ecartes: Math.max(ecartes, 1) };
  }
  return { valeur: null, ecartes: 1 };
}
/** Clés et valeurs lisibles d'un objet de la source, dans son ordre, et le nombre de données écartées ; `sauf` : clés lues ailleurs. */
function champsSource(o: Brut, sauf: readonly string[] = []): Pick<ElementNonRepresenteP118, "champs" | "nonLus"> {
  const champs: ElementNonRepresenteP118["champs"] = [];
  let nonLus = 0;
  for (const [cle, v] of Object.entries(o)) {
    if (sauf.includes(cle)) continue;
    const { valeur, ecartes } = valeurSource(v);
    nonLus += ecartes;
    if (valeur !== null) champs.push({ cle, valeur });
  }
  return { champs, nonLus };
}
/** Lit le projet retenu versé ; null si la proposition ou le statut manque (le rapport dit alors « non évalué »). */
export function lireFacadeRetenueP118(brut: unknown): FacadeRetenueP118 | null {
  if (!estObjet(brut)) return null;
  const proposition = chaine(brut["proposition"]), statut = chaine(brut["statut"]);
  if (!proposition || !statut) return null;
  // `elements` qui n'est pas une liste : une entrée illisible (comptée), jamais lue comme un élément.
  const elements = Array.isArray(brut["elements"]) ? (brut["elements"] as unknown[]) : brut["elements"] === undefined ? [] : [null];
  // Une entrée illisible reste un élément non représenté (compté), jamais retirée de la liste.
  const nonRepresentes: ElementNonRepresenteP118[] = elements.map((e): ElementNonRepresenteP118 => {
    if (!estObjet(e)) return { rubrique: "element", type: null, champs: [], nonLus: 1 };
    const type = chaine(e["type"]);
    const lus = champsSource(e, ["type"]);
    return { rubrique: "element", type, champs: lus.champs, nonLus: lus.nonLus + (e["type"] !== undefined && type === null ? 1 : 0) };
  });
  for (const r of RUBRIQUES_NON_REPRESENTEES) {
    const v = brut[r];
    if (v === undefined) continue;
    const lus = estObjet(v) ? champsSource(v) : ((x) => ({ champs: x.valeur === null ? [] : [{ cle: "texte", valeur: x.valeur }], nonLus: x.ecartes }))(valeurSource(v));
    nonRepresentes.push({ rubrique: r, type: r, ...lus });
  }
  return { proposition, revision: nombre(brut["revision"]), statut, nonRepresentes };
}
const RAISON_ROLE = "motif écrit par le projet retenu (vide quand il n'en donne pas) : les motifs écrits sont listés dans rapport.facade.roles, sans représentation dans studio-document/1";
/** Raisons propres des clés non consommées connues ; les autres reçoivent la raison générale. */
const RAISONS_CLES: Partial<Record<FamilleP118, Record<string, string>>> = {
  niveau: {
    height: "hauteur d'étage : studio-document/1 n'a pas de niveau ; chaque mur garde sa propre hauteur",
    exteriorWallIds: "studio-document/1 n'a pas d'attribut « mur extérieur »",
    areas: "surfaces du niveau : pas d'équivalent dans studio-document/1 (aucune surface recalculée ni simulée)",
    meta: "métadonnées du niveau : pas d'équivalent dans studio-document/1",
    activeLayer: "calque actif de l'éditeur de l'exemple : état d'interface, pas une donnée du plan",
  },
  layers: { fill: "studio-document/1 n'a pas de couleur de remplissage de calque" },
  walls: { color: COULEUR_OBJET },
  doors: { layer: "une ouverture Studio suit le calque de son mur : son calque propre n'est pas repris", role: RAISON_ROLE },
  windows: { layer: "une ouverture Studio suit le calque de son mur : son calque propre n'est pas repris", role: RAISON_ROLE },
  paths: { height: EXTRUSION, thickness: EXTRUSION, baseOffset: EXTRUSION, cadSolid: EXTRUSION, topOffsets: EXTRUSION, vertexOffsets: EXTRUSION, color: COULEUR_OBJET },
  "paths · floor-slab": {
    color: COULEUR_OBJET,
    cadSolid: "indicateur de solide de l'exemple : non lu ; la dalle est reprise d'après son rôle, son contour et sa hauteur déclarée",
    structural: "exigences structurelles déclarées par l'exemple (système, portée, charges, statuts) : non reprises ; aucune quantité ni vérification structurelle n'est dérivée",
  },
  columns: {
    angle: "orientation de l'esquisse sans corps de poteau : non reprise",
    shapeId: "forme indicative de l'esquisse : aucune section de poteau reprise",
  },
  rooms: {
    polygons: "contour de l'espace déclaré dans un repère distinct du plan (non déclaré) : non repris pour ne pas mélanger les repères ; les locaux sont dessinés par leurs tracés role = room",
    label: "position d'étiquette dans un repère distinct du plan (non déclaré) : non reprise",
  },
};
const RAISON_GENERALE = "attribut de l'exemple sans équivalent dans studio-document/1 : non repris (aucune valeur simulée)";
/** Familles sans représentation fidèle, déclarées absentes en entier (avec la liste de leurs clés). */
const FAMILLES_ABSENTES: Partial<Record<FamilleP118, string>> = {
  stairs: "studio-document/1 n'a pas d'escalier (volées, contremarches, niveaux de départ et d'arrivée) ; seuls ses tracés d'accessoires (paths) sont dessinés",
};

/** Hauteur d'affichage des textes (m) : convention graphique du convertisseur, l'exemple ne donne aucune taille. */
export const CONVENTION_HAUTEUR_TEXTE_P118 = 0.3;
/** Calque créé par le convertisseur pour les noms des locaux (étiquettes dérivées des tracés `role = room`). */
export const CALQUE_NOMS_LOCAUX_P118 = Object.freeze({ id: "p118-noms-locaux", name: "Noms des locaux (étiquettes dérivées)" });
/** Source déclarée des propriétés reprises de l'exemple. */
export const SOURCE_PROPRIETES_P118 = "Exemple P.118 (floorDesign)";

type Brut = Record<string, unknown>;

export interface LigneConversion {
  famille: string;
  /** Éléments lus dans l'exemple. */
  source: number;
  /** Éléments produits (objets Studio). */
  cible: number;
  transformations: string[];
}
export interface AbsentConversion {
  famille: string;
  nombre: number;
  raison: string;
  /** Clés de l'exemple couvertes par cette déclaration (inventaire exhaustif des clés non consommées). */
  origine?: { famille: FamilleP118; cles: string[] };
}
export type CodeRefusPoteauP118 =
  | "entree-invalide" | "identifiant-invalide" | "niveau-invalide" | "nature-invalide"
  | "implantation-invalide" | "identifiant-duplique" | "liste-invalide";
/** Motifs codés du refus d'une dalle de source (LOD-S2). */
export type CodeRefusDalleP118 = "contour-invalide" | "vide-invalide" | "vides-incompatibles" | "identifiant-duplique" | "niveau-invalide";
export interface RefusConversion {
  famille: string;
  id: string;
  raison: string;
  code?: CodeRefusPoteauP118 | CodeRefusDalleP118;
  /** Identifiant natif validé d'un poteau source refusé. */
  sourceId?: string;
  /** Repère lisible d'un identifiant natif renseigné mais invalide (`repereSource`) : une désignation, jamais une identité. */
  repere?: string;
}
export interface ConventionConversion {
  nom: string;
  valeur: string;
  raison: string;
}
export interface ComptesConversion {
  calques: number;
  apparences: number;
  murs: number;
  portes: number;
  fenetres: number;
  cotes: number;
  textes: number;
  polylignes: number;
  nomsLocaux: number;
  proprietes: number;
  /** Dalles reprises (LOD-S2). */
  dalles: number;
}
/** Espace déclaré par le programme, repris en donnée de source, et tracés du plan qui portent son code. */
export interface LocalP118 {
  id: string;
  code: string;
  nom: string;
  /** Aire déclarée (m²), null si la source n'en donne pas. */
  aireDeclaree: number | null;
  /** Identifiants des tracés de locaux du même niveau dont le nom commence par le code ; vide : aucun tracé. */
  traces: string[];
  /** Aire nette en plan de ces tracés (m²), dérivée de leur géométrie ; null sans tracé, ou si un trou est illisible. */
  aireTraces: number | null;
}
export interface RapportLocauxP118 {
  source: number;
  repris: number;
  refuses: number;
  airesDeclarees: number;
  sansTrace: number;
  /** Espaces dont l'aire déclarée et celle du plan diffèrent au-delà de la tolérance de l'Atelier (0,5 m² ou 2 %). */
  airesEnEcart: number;
  locaux: LocalP118[];
}
export interface RapportPoteauxP118 {
  source: number;
  convertis: number;
  refuses: number;
  sectionsNonEvaluees: number;
  hauteursDeclarees: number;
  hauteursNonEvaluees: number;
  materiauxNonEvalues: number;
}
/** Dalle reprise d'un niveau (LOD-S2) : grandeurs en plan dérivées de la géométrie de l'exemple, jamais saisies. */
export interface DalleP118 {
  id: string;
  sommets: number;
  /** Identifiants des vides reportés dans la dalle. */
  vides: string[];
  /** Aire du contour et aire nette en plan (contour moins vides), m². */
  aireContour: number;
  aireNette: number;
  /** Base dessinée (altitude du niveau + baseOffset) et épaisseur de représentation (height), m. */
  base: number;
  epaisseurRepresentation: number;
  /** Valeur `thickness` de l'exemple, non reprise (null si absente). */
  epaisseurDeclaree: number | null;
}
export interface RapportDallesP118 {
  source: number;
  converties: number;
  refusees: number;
  /** Dalles sans hauteur ou décalage déclarés : dessinées en plan seulement (polylignes), sans extrusion. */
  planSeul: number;
  vides: number;
  videsConvertis: number;
  epaisseursStructurellesNonEvaluees: number;
  materiauxNonEvalues: number;
  dalles: DalleP118[];
}
/** Niveau de l'exemple refusé en entier : aucune commande, aucune variante ; son rapport garde les motifs. */
export interface NiveauRefuseP118 {
  niveauId: string;
  nom: string;
  rapport: ConversionNiveauP118["rapport"];
}
export interface ConversionNiveauP118 {
  niveauId: string;
  nom: string;
  /** Altitude du niveau (m), telle que déclarée par l'exemple : base des murs. */
  elevation: number;
  commandes: StudioCommand[];
  poteauxSource: StudioPoteauSource[];
  locauxSource: StudioLocalSource[];
  comptes: ComptesConversion;
  rapport: {
    convertis: LigneConversion[];
    absents: AbsentConversion[];
    refus: RefusConversion[];
    conventions: ConventionConversion[];
    poteaux?: RapportPoteauxP118;
    /** Conversion 7 : espaces déclarés repris en données de source. */
    locaux?: RapportLocauxP118;
    dalles?: RapportDallesP118;
    facade?: RapportFacadeP118;
  };
}
/** Baie de façade croisée par un bout de mur ou un poteau de source : signalée, jamais corrigée. */
export interface CroisementBaieP118 {
  baieId: string;
  repere: string | null;
  murHoteId: string;
  /** Mur dont un bout tombe dans la baie, ou poteau de source ; nom et type tels que la source les écrit (sinon null). */
  par: { famille: "walls" | "columns"; id: string; nom: string | null; type: string | null };
  /** Position du bout (ou du centre du poteau) le long du mur hôte, depuis le centre de la baie (m, signe du sens a → b). */
  distanceCentre: number;
}
/**
 * Porte de façade qui ouvrirait sur la trémie de la rampe du sous-sol : au niveau où la rampe part, la trémie entre dans la
 * bande de SEUIL_RAMPE_P118 devant la porte (sur sa largeur, depuis la face du mur hôte, d'un côté ou de l'autre).
 * Signalée, jamais déplacée (positions lues dans la source, faciles à changer).
 */
export interface ConflitRampeP118 {
  baieId: string;
  repere: string | null;
  murHoteId: string;
  rampeId: string;
  /** Distance de la face de la porte au bord de la trémie, dans la bande devant la porte (m). */
  distanceBord: number;
}
/** Profondeur de la bande contrôlée devant une porte, et distance d'information au bord de la fosse (m) : un repère de contrôle, pas une règle. */
export const SEUIL_RAMPE_P118 = 1;
/**
 * Écart d'altitude toléré entre un niveau et la cote de départ de la rampe (m) : en deçà, le niveau est celui du
 * départ (une cote arrondie ne fait pas sauter le contrôle) ; au-delà, la règle ne s'y applique pas.
 */
export const TOLERANCE_ALTITUDE_RAMPE_P118 = 0.01;
/** Rampe du sous-sol telle que l'exemple la déclare (`floorDesign.meta.basementAccess`). */
interface RampeP118 { id: string; niveauDepart: number; tremie: StudioPoint[] }
/** Pourquoi le contrôle de la rampe n'a pas pu se faire. */
export type MotifRampeNonEvalueeP118 = "acces-sous-sol-absent" | "identifiant-absent" | "cote-depart-absente" | "tremie-absente" | "tremie-illisible";
/**
 * État du contrôle de la rampe pour un niveau : contrôlé (niveau de départ, à la tolérance près), sans objet (autre
 * niveau), ou non évalué avec son motif. Jamais un « aucun conflit » quand rien n'a été contrôlé.
 */
export type ControleRampeP118 =
  | { etat: "controle"; rampeId: string; niveauDepart: number }
  | { etat: "autre-niveau"; rampeId: string; niveauDepart: number }
  | { etat: "non-evalue"; motif: MotifRampeNonEvalueeP118 };
/** Façades d'un niveau dont les baies viennent de la source d'architecture (version 6). */
export interface RapportFacadeP118 {
  /** Proposition retenue et sa révision, lues dans la source ; null si elle n'a pas été lue (non évalué). */
  source: { proposition: string; revision: number | null } | null;
  /** Statut écrit par la source ; null si elle n'a pas été lue. */
  statut: string | null;
  /** Motifs écrits par la source (champ `role`), baie par baie. */
  roles: { baieId: string; repere: string | null; motif: string }[];
  croisements: CroisementBaieP118[];
  /** Contrôle de la rampe sur ce niveau ; `conflitsRampe` et `prochesFosse` ne valent que s'il est « controle ». */
  rampe: ControleRampeP118;
  /** Portes qui ouvriraient sur la trémie de la rampe du sous-sol (signalées, non corrigées) ; null hors contrôle. */
  conflitsRampe: ConflitRampeP118[] | null;
  /**
   * Information, distincte des conflits : portes qui n'ouvrent pas sur la trémie mais dont une face est à moins de
   * SEUIL_RAMPE_P118 de son bord (plus courte distance, toutes directions) : protection à prévoir (estimé).
   */
  prochesFosse: ConflitRampeP118[] | null;
  /** Éléments de façade du projet retenu non représentés, lus dans la source ; null si elle n'a pas été lue. */
  nonRepresentes: ElementNonRepresenteP118[] | null;
}

const estObjet = (v: unknown): v is Brut => !!v && typeof v === "object" && !Array.isArray(v);
const nombre = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const chaine = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const liste = (src: Brut, k: string): Brut[] => (Array.isArray(src[k]) ? (src[k] as unknown[]).filter(estObjet) : []);
/** Caractères que PostgreSQL refuse dans un texte `jsonb` : caractère nul et demi-codet UTF-16 isolé. */
const HORS_JSONB = /[\0\p{Cs}]/gu;
const echapper = (c: string): string => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`;
/** Copie d'une valeur JSON dont chaque texte est représentable en `jsonb` (caractères refusés écrits « \\uXXXX »). */
function representable<T>(v: T): T {
  if (typeof v === "string") return v.replace(HORS_JSONB, echapper) as T;
  if (Array.isArray(v)) return v.map(representable) as T;
  if (estObjet(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, representable(x)])) as T;
  return v;
}
/** Repère d'un identifiant invalide : caractères de contrôle rendus visibles, longueur bornée ; null s'il n'est pas renseigné. */
function repereSource(v: unknown): string | null {
  const brut = typeof v === "number" ? String(v) : chaine(v);
  if (brut === null) return null;
  const signes = [...brut];
  const debut = signes.slice(0, LONGUEUR_REPERE).join("").replace(/[\p{Cc}\p{Cs}]/gu, echapper);
  return signes.length > LONGUEUR_REPERE ? `${debut}…` : debut;
}
const LONGUEUR_REPERE = 128;
function identifiantPoteau(v: unknown): string | null {
  if (typeof v !== "string" || v !== v.trim() || /\p{Cs}/u.test(v)) return null;
  try {
    return identifier(v, "columns.id");
  } catch (err) {
    if (err instanceof StudioValidationError) return null;
    throw err;
  }
}

function identifiantsPoteauxAmbigus(niveaux: Iterable<unknown>): Set<string> {
  const vus = new Set<string>();
  const ambigus = new Set<string>();
  for (const niveau of niveaux) {
    if (!estObjet(niveau)) continue;
    for (const brut of liste(niveau, "columns")) {
      const id = identifiantPoteau(brut["id"]);
      if (id === null) continue;
      if (vus.has(id)) ambigus.add(id);
      vus.add(id);
    }
  }
  return ambigus;
}

function dimensionDeclaree(v: unknown): number | null {
  const n = nombre(v);
  return n !== null && n > 0 ? n : null;
}
function point(v: unknown): StudioPoint | null {
  if (!Array.isArray(v) || v.length < 2) return null;
  const x = nombre(v[0]), y = nombre(v[1]);
  return x === null || y === null ? null : { x, y };
}
/** Sommets d'un tracé, sommets consécutifs répétés (et fermeture répétée) retirés ; `retires` compte les retraits. */
function sommets(v: unknown, ferme: boolean): { points: StudioPoint[]; retires: number } | null {
  if (!Array.isArray(v)) return null;
  const pts: StudioPoint[] = [];
  let retires = 0;
  for (const brut of v) {
    const p = point(brut);
    if (!p) return null;
    const prec = pts[pts.length - 1];
    if (prec && prec.x === p.x && prec.y === p.y) { retires++; continue; }
    pts.push(p);
  }
  while (ferme && pts.length > 1 && pts[0]!.x === pts[pts.length - 1]!.x && pts[0]!.y === pts[pts.length - 1]!.y) { pts.pop(); retires++; }
  return { points: pts, retires };
}
/** Texte d'une ligne pour un contenu Studio (une seule ligne, sans caractère de contrôle, 500 caractères au plus). */
function contenuTexte(v: unknown): string | null {
  const s = chaine(v);
  if (!s || /[\u0000-\u001F\u007F]/.test(s) || [...s].length > STUDIO_TEXT_MAX) return null;
  return s;
}
/** Identifiant de calque stable, lisible (ASCII), unique dans le niveau. */
function slug(nom: string): string {
  const s = nom.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return s || "calque";
}
const aireSignee = (p: readonly StudioPoint[]): number => {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const u = p[i]!, v = p[(i + 1) % p.length]!;
    a += u.x * v.y - v.x * u.y;
  }
  return a / 2;
};
function centroide(p: readonly StudioPoint[]): StudioPoint | null {
  const a = aireSignee(p);
  if (!(Math.abs(a) > 0)) return null;
  let cx = 0, cy = 0;
  for (let i = 0; i < p.length; i++) {
    const u = p[i]!, v = p[(i + 1) % p.length]!;
    const k = u.x * v.y - v.x * u.y;
    cx += (u.x + v.x) * k;
    cy += (u.y + v.y) * k;
  }
  return { x: cx / (6 * a), y: cy / (6 * a) };
}
function dansContour(q: StudioPoint, p: readonly StudioPoint[]): boolean {
  let dedans = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i]!, b = p[j]!;
    if ((a.y > q.y) !== (b.y > q.y) && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x) dedans = !dedans;
  }
  return dedans;
}
const COULEUR = /^#[0-9a-f]{6}$/;

/**
 * Convertit un niveau de `floorDesign.levels` en commandes Studio. `niveau` est l'objet brut de l'exemple (`id`, `name`,
 * `elevation`, `walls`, `doors`, `windows`, `dims`, `texts`, `paths`, `layers`, …). Ordre des commandes : calques
 * (déverrouillés), apparences, murs, ouvertures, propriétés, cotes, polylignes, textes, étiquettes des locaux, puis
 * verrouillage des calques déclarés verrouillés (un calque verrouillé refuse toute création). Pur et déterministe.
 */
export function convertirNiveauP118(niveau: unknown): ConversionNiveauP118 {
  return convertirNiveauAvecPoteaux(niveau, identifiantsPoteauxAmbigus([niveau]));
}

/** Rampe déclarée par l'exemple : identifiant, cote de départ et trémie (`excavationNative`, repère du plan), ou le motif qui l'empêche. */
function rampeP118(fd: Brut | null): RampeP118 | { motif: MotifRampeNonEvalueeP118 } {
  const r = fd && estObjet(fd["meta"]) && estObjet(fd["meta"]["basementAccess"]) ? fd["meta"]["basementAccess"] : null;
  if (!r) return { motif: "acces-sous-sol-absent" };
  const id = chaine(r["id"]), niveauDepart = nombre(r["startLevelM"]);
  if (!id) return { motif: "identifiant-absent" };
  if (niveauDepart === null) return { motif: "cote-depart-absente" };
  if (r["excavationNative"] === undefined) return { motif: "tremie-absente" };
  const tremie = sommets(r["excavationNative"], true);
  return tremie && tremie.retires === 0 && tremie.points.length >= 3 ? { id, niveauDepart, tremie: tremie.points } : { motif: "tremie-illisible" };
}

/** Distance entre deux segments du plan (0 s'ils se coupent). */
function distanceSegments(p: StudioPoint, q: StudioPoint, r: StudioPoint, s: StudioPoint): number {
  const orient = (a: StudioPoint, b: StudioPoint, c: StudioPoint) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  if (orient(p, q, r) * orient(p, q, s) < 0 && orient(r, s, p) * orient(r, s, q) < 0) return 0;
  const point = (m: StudioPoint, a: StudioPoint, b: StudioPoint) => {
    const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
    const t = l > 0 ? Math.max(0, Math.min(1, ((m.x - a.x) * dx + (m.y - a.y) * dy) / l)) : 0;
    return Math.hypot(m.x - a.x - t * dx, m.y - a.y - t * dy);
  };
  return Math.min(point(p, r, s), point(q, r, s), point(r, p, q), point(s, p, q));
}

/** Polygone découpé par le rectangle [u0, u1] × [v0, v1] (Sutherland-Hodgman, rectangle convexe) ; vide s'ils sont disjoints. */
function decoupeRectangle(poly: readonly StudioPoint[], u0: number, u1: number, v0: number, v1: number): StudioPoint[] {
  let res = [...poly];
  const bords: [(p: StudioPoint) => number, (a: StudioPoint, b: StudioPoint) => StudioPoint][] = [
    [(p) => p.x - u0, (a, b) => ({ x: u0, y: a.y + ((u0 - a.x) / (b.x - a.x)) * (b.y - a.y) })],
    [(p) => u1 - p.x, (a, b) => ({ x: u1, y: a.y + ((u1 - a.x) / (b.x - a.x)) * (b.y - a.y) })],
    [(p) => p.y - v0, (a, b) => ({ x: a.x + ((v0 - a.y) / (b.y - a.y)) * (b.x - a.x), y: v0 })],
    [(p) => v1 - p.y, (a, b) => ({ x: a.x + ((v1 - a.y) / (b.y - a.y)) * (b.x - a.x), y: v1 })],
  ];
  for (const [dedans, coupe] of bords) {
    const entree = res;
    res = [];
    for (const [i, b] of entree.entries()) {
      const a = entree[(i + entree.length - 1) % entree.length]!;
      if (dedans(b) >= 0) { if (dedans(a) < 0) res.push(coupe(a, b)); res.push(b); }
      else if (dedans(a) >= 0) res.push(coupe(a, b));
    }
    if (res.length === 0) break;
  }
  return res;
}

function convertirNiveauAvecPoteaux(
  niveau: unknown, ambigus: ReadonlySet<string>, niveauAttendu?: string,
  rampe: RampeP118 | { motif: MotifRampeNonEvalueeP118 } = { motif: "acces-sous-sol-absent" }, retenue: FacadeRetenueP118 | null = null,
): ConversionNiveauP118 {
  if (!estObjet(niveau)) throw new Error("niveau floorDesign attendu");
  // La clé d'inventaire fait foi quand elle est connue ; l'identifiant interne ne sert alors qu'au contrôle.
  const niveauId = niveauAttendu ?? chaine(niveau["id"]);
  const elevation = nombre(niveau["elevation"]);
  if (!niveauId) throw new Error("niveau sans identifiant");
  if (elevation === null) throw new Error(`niveau ${niveauId} : altitude (elevation) absente`);
  const nom = representable(chaine(niveau["name"]) ?? niveauId);
  const commandes: StudioCommand[] = [];
  const convertis: LigneConversion[] = [];
  const absents: AbsentConversion[] = [];
  const refus: RefusConversion[] = [];
  const conventions: ConventionConversion[] = [];
  const comptes: ComptesConversion = { calques: 0, apparences: 0, murs: 0, portes: 0, fenetres: 0, cotes: 0, textes: 0, polylignes: 0, nomsLocaux: 0, proprietes: 0, dalles: 0 };
  const ids = new Set<string>();
  const refuser = (famille: string, id: string, raison: string, code?: CodeRefusPoteauP118 | CodeRefusDalleP118) =>
    refus.push({ famille, id, raison, ...(code ? { code } : {}) });
  const niveauConcordant = niveauAttendu === undefined || niveau["id"] === niveauAttendu;
  if (!niveauConcordant) refuser("niveau", niveauId, "identifiant interne du niveau absent ou différent de sa clé dans floorDesign.levels : plan converti sous sa clé, poteaux de source refusés");
  // ——— Niveau de document de la feuille (LOD-S3), en tête : murs et dalles y sont rattachés ———
  const nomSource = chaine(niveau["name"]);
  let niveauDoc: StudioNiveau | null = null;
  try {
    niveauDoc = validerNiveau({ id: niveauId, nom, cote: elevation }, "niveau");
  } catch (e) {
    if (!(e instanceof StudioValidationError)) throw e;
    refuser("niveau", niveauId, `niveau de document non créé (${e.message}) : objets laissés sur la feuille, à leur cote absolue`);
  }
  if (niveauDoc) {
    ids.add(niveauDoc.id);
    commandes.push({ toolId: "studio.niveau.definir", params: niveauDoc });
  }
  const rattache = niveauDoc ? { niveauId: niveauDoc.id } : {};
  const refuserPoteauIdentifie = (id: string, raison: string, code: CodeRefusPoteauP118) =>
    refus.push({ famille: "columns", id, raison, code, sourceId: id });
  const libre = (famille: string, id: string): boolean => {
    if (ids.has(id)) {
      const raison = "identifiant déjà employé dans le niveau";
      if (famille === "columns") refuserPoteauIdentifie(id, raison, "identifiant-duplique");
      else refuser(famille, id, raison);
      return false;
    }
    ids.add(id);
    return true;
  };
  /** `kind` déclaré et différent de la nature attendue de la famille : élément refusé (jamais réinterprété). */
  const natureRefusee = (famille: FamilleP118, id: string, o: Brut): boolean => {
    const k = o["kind"];
    if (k === undefined || k === NATURES[famille]) return false;
    const raison = `nature « ${String(k)} » inattendue (attendue : « ${NATURES[famille]} »)`;
    if (famille === "columns") refuserPoteauIdentifie(id, raison, "nature-invalide");
    else refuser(famille, id, raison);
    return true;
  };

  // ——— Calques (nom, visibilité, verrou ; couleur de trait en apparence d'affichage) ———
  const calquesBruts = estObjet(niveau["layers"]) ? Object.entries(niveau["layers"]).filter((e): e is [string, Brut] => estObjet(e[1])) : [];
  const calqueDe = new Map<string, string>();
  const verrouilles: { id: string; name: string; visible: boolean }[] = [];
  const pris = new Set<string>([CALQUE_NOMS_LOCAUX_P118.id]);
  let couleurs = 0, sansCouleur = 0;
  for (const [nomCalque, l] of calquesBruts) {
    if (nomCalque.length > STUDIO_LIMITS.layerName || !nomCalque.trim()) { refuser("layers", nomCalque, `nom de calque vide ou de plus de ${STUDIO_LIMITS.layerName} caractères`); continue; }
    if (typeof l["visible"] !== "boolean" || typeof l["locked"] !== "boolean") { refuser("layers", nomCalque, "visibilité ou verrou non déclaré"); continue; }
    let id = `p118-${slug(nomCalque)}`;
    for (let k = 2; pris.has(id); k++) id = `p118-${slug(nomCalque)}-${k}`;
    pris.add(id);
    calqueDe.set(nomCalque, id);
    commandes.push({ toolId: "studio.calque.creer", params: { id, name: nomCalque, visible: l["visible"], locked: false } });
    comptes.calques++;
    if (l["locked"]) verrouilles.push({ id, name: nomCalque, visible: l["visible"] });
    const couleur = chaine(l["color"])?.toLowerCase() ?? null;
    if (couleur && COULEUR.test(couleur)) {
      commandes.push({ toolId: "studio.apparence.definir", params: { id: `${id}-couleur`, type: "appearance", target: { kind: "layer", id }, color: couleur } });
      comptes.apparences++;
      couleurs++;
    } else sansCouleur++;
  }
  convertis.push({ famille: "layers", source: calquesBruts.length, cible: comptes.calques, transformations: ["nom, visibilité et verrou conservés (verrou posé en fin de lot)", `couleur de trait → apparence d'affichage du calque (${couleurs}, minuscules)`] });
  if (sansCouleur) absents.push({ famille: "layers · color", nombre: sansCouleur, raison: "couleur absente ou hors forme #rrggbb : aucune apparence" });
  const calque = (o: Brut): { layerId?: string } => {
    const id = calqueDe.get(chaine(o["layer"]) ?? "");
    return id ? { layerId: id } : {};
  };
  let sansCalque = 0;
  const noteCalque = (o: Brut) => { if (chaine(o["layer"]) && !calqueDe.has(chaine(o["layer"])!)) sansCalque++; };
  const proprietes: StudioCommand[] = [];
  const propriete = (cibleId: string, nomP: string, valeur: unknown) => {
    const v = chaine(valeur);
    if (!v || v !== v.trim()) return;
    proprietes.push({ toolId: "studio.propriete.definir", params: { cibleId, nom: nomP, valeur: v, source: SOURCE_PROPRIETES_P118 } });
  };

  // ——— Murs ———
  const murs = new Map<string, { mur: StudioWall; g: GeometrieMur; poses: StudioOpening[]; nom: string | null; type: string | null }>();
  const mursBruts = liste(niveau, "walls");
  let lineRefAbsent = 0;
  for (const w of mursBruts) {
    const id = chaine(w["id"]) ?? "";
    const a = point(w["a"]), b = point(w["b"]), thickness = nombre(w["thickness"]), height = nombre(w["height"]);
    if (!id) { refuser("walls", "(sans identifiant)", "mur sans identifiant"); continue; }
    if (natureRefusee("walls", id, w)) continue;
    if (!a || !b || (a.x === b.x && a.y === b.y)) { refuser("walls", id, "axe a → b absent ou de longueur nulle"); continue; }
    if (thickness === null || thickness <= 0) { refuser("walls", id, "épaisseur absente ou nulle (non évaluée)"); continue; }
    if (height === null || height <= 0) { refuser("walls", id, "hauteur absente ou nulle (non évaluée)"); continue; }
    const lineRef = w["lineRef"];
    if (lineRef !== undefined && lineRef !== "axe") { refuser("walls", id, `référence de tracé « ${String(lineRef)} » non représentée (seul l'axe l'est)`); continue; }
    if (lineRef === undefined) lineRefAbsent++;
    const mur: StudioWall = { id, type: "wall", ...calque(w), ...rattache, axis: [a, b], thickness, height, base: elevation, justification: "center" };
    const g = geometrieMur(mur);
    if (!g.ok) { refuser("walls", id, g.raison); continue; }
    if (!libre("walls", id)) continue;
    noteCalque(w);
    commandes.push({ toolId: "studio.architecture.mur", params: mur });
    murs.set(id, { mur, g: g.valeur, poses: [], nom: chaine(w["name"]), type: chaine(w["type"]) });
    comptes.murs++;
    propriete(id, "Nom", w["name"]);
    propriete(id, "Type", w["type"]);
  }
  convertis.push({ famille: "walls", source: mursBruts.length, cible: comptes.murs, transformations: ["axe a → b, épaisseur et hauteur conservées", `base = altitude du niveau (${elevation} m)`, "lineRef « axe » → justification centrée", ...(lineRefAbsent ? [`lineRef absent (${lineRefAbsent}) → axe centré, même lecture que l'import natif de l'Atelier`] : []), "name, type → propriétés déclarées « Nom », « Type »"] });

  // ——— Ouvertures (portes, fenêtres) ———
  const exterieurs = new Set(Array.isArray(niveau["exteriorWallIds"]) ? (niveau["exteriorWallIds"] as unknown[]).filter((x): x is string => typeof x === "string") : []);
  let baiesSource = false;
  const motifsFacade: RapportFacadeP118["roles"] = [];
  const baiesFacade: { id: string; famille: "doors" | "windows"; repere: string | null; hostId: string; centre: number; width: number }[] = [];
  for (const [famille, kind, cle] of [["doors", "porte", "portes"], ["windows", "fenetre", "fenetres"]] as const) {
    const bruts = liste(niveau, famille);
    for (const q of bruts) {
      const id = chaine(q["id"]) ?? "";
      const hostId = chaine(q["hostWallId"]) ?? "";
      const t = nombre(q["t"]), width = nombre(q["width"]), height = nombre(q["height"]), sill = nombre(q["sill"]);
      if (!id) { refuser(famille, "(sans identifiant)", "ouverture sans identifiant"); continue; }
      if (natureRefusee(famille, id, q)) continue;
      const hote = murs.get(hostId);
      if (!hote) { refuser(famille, id, `mur hôte « ${hostId} » absent ou non converti`); continue; }
      if (t === null || width === null || width <= 0 || height === null || height <= 0 || sill === null || sill < 0) { refuser(famille, id, "t, largeur, hauteur ou allège absente (non évaluée)"); continue; }
      let position = t * hote.g.longueur - width / 2;
      // Arrondi flottant seulement (borne technique 1e-9 × longueur) : jamais un recalage d'une baie qui déborde.
      if (position < 0 && position > -hote.g.tolerance) position = 0;
      if (position < 0) { refuser(famille, id, `bord de début avant le début du mur (t × longueur − largeur / 2 = ${position} m)`); continue; }
      const o: StudioOpening = { id, type: "opening", hostId, position, width, height, sill, kind: kind as StudioOpeningKind };
      const p = placerOuverture(hote.mur, hote.g, o);
      if (!p.ok) { refuser(famille, id, p.raison); continue; }
      const voisine = hote.poses.find((x) => ouverturesSeChevauchent(x, o, hote.g.tolerance));
      if (voisine) { refuser(famille, id, `chevauche l'ouverture ${voisine.id} sur le mur ${hostId}`); continue; }
      if (!libre(famille, id)) continue;
      hote.poses.push(o);
      if (typeof q["role"] === "string") {
        baiesSource = true;
        const motif = chaine(q["role"]);
        if (motif) motifsFacade.push({ baieId: id, repere: chaine(q["mark"]), motif });
      }
      if (exterieurs.has(hostId)) baiesFacade.push({ id, famille, repere: chaine(q["mark"]), hostId, centre: t * hote.g.longueur, width });
      commandes.push({ toolId: "studio.architecture.ouverture", params: o });
      comptes[cle]++;
      propriete(id, "Repère", q["mark"]);
      propriete(id, "Nom", q["name"]);
    }
    convertis.push({ famille, source: bruts.length, cible: comptes[cle], transformations: ["position = t × longueur du mur − largeur / 2 (bord de début ; t = fraction du centre)", "largeur, hauteur, allège conservées", `type déclaré « ${kind} »`, "mark, name → propriétés déclarées « Repère », « Nom »"] });
  }
  commandes.push(...proprietes);
  comptes.proprietes = proprietes.length;

  // ——— Cotes (libres : l'exemple ne les rattache pas) ———
  const dims = liste(niveau, "dims");
  for (const d of dims) {
    const id = chaine(d["id"]) ?? "";
    const a = point(d["a"]), b = point(d["b"]), offset = nombre(d["offset"]);
    if (!id || !a || !b || (a.x === b.x && a.y === b.y) || offset === null) { refuser("dims", id || "(sans identifiant)", "extrémités ou décalage absents, ou cote de longueur nulle"); continue; }
    if (natureRefusee("dims", id, d)) continue;
    if (!libre("dims", id)) continue;
    noteCalque(d);
    commandes.push({ toolId: "studio.dessin.cote", params: { id, type: "dimension", ...calque(d), start: a, end: b, offset, links: { start: null, end: null }, toResolve: false } });
    comptes.cotes++;
  }
  convertis.push({ famille: "dims", source: dims.length, cible: comptes.cotes, transformations: ["a, b, offset conservés ; cotes libres (non liées)"] });

  // ——— Tracés (paths) → polylignes fermées, trous en polylignes distinctes ———
  const paths = liste(niveau, "paths");
  let trous = 0, trousConvertis = 0, retires = 0, nomsTraces = 0;
  // Dalles (LOD-S2) : contour et vides d'un tracé floor-slab fermé, en un seul objet ; jamais doublés en polylignes.
  const dallesSource = paths.filter((p) => p["role"] === ROLE_DALLE_P118);
  const dalles: DalleP118[] = [];
  let dallesRefusees = 0, dallesPlanSeul = 0;
  // Tous les vides de source comptent, ceux des dalles non reprises compris : reprises + refusées + plan seul = source.
  const videsDalles = dallesSource.reduce((n, d) => n + (Array.isArray(d["holes"]) ? d["holes"].length : 0), 0);
  const FAMILLE_DALLE = "paths · floor-slab";
  /** Dalle reprise (true), ou false : le tracé suit le chemin des polylignes (plan seul, ou trace lisible d'un refus). */
  const convertirDalle = (id: string, p: Brut, contour: StudioPoint[], ferme: boolean): boolean => {
    const holes = Array.isArray(p["holes"]) ? (p["holes"] as unknown[]).filter(estObjet) : [];
    const refuserDalle = (raison: string, code: CodeRefusDalleP118, vide?: string) => {
      dallesRefusees++;
      if (vide) refus.push({ famille: `${FAMILLE_DALLE} · holes`, id: vide, raison, code });
      refus.push({ famille: FAMILLE_DALLE, id, raison: vide ? `vide ${vide} : ${raison}` : raison, code });
      return false;
    };
    if (ids.has(id)) { dallesRefusees++; refuser(FAMILLE_DALLE, id, "identifiant déjà employé dans le niveau", "identifiant-duplique"); return true; }
    if (!ferme) return refuserDalle("contour de dalle déclaré ouvert", "contour-invalide");
    if (contour.length < 3 || !studioRingSimple(contour)) return refuserDalle("contour de dalle non fermé simple (croisement, aire nulle ou moins de trois sommets)", "contour-invalide");
    const vides: StudioPoint[][] = [], idsVides: string[] = [];
    for (const [i, h] of holes.entries()) {
      const hid = chaine(h["id"]) ?? `${id}-H${i}`;
      const k = h["kind"];
      if (k !== undefined && k !== NATURES["paths · holes"]) return refuserDalle(`nature « ${String(k)} » inattendue (attendue : « ${NATURES["paths · holes"]} »)`, "vide-invalide", hid);
      const hs = sommets(h["poly"], true);
      if (!hs || hs.points.length < 3 || !studioRingSimple(hs.points)) return refuserDalle("vide non fermé simple (sommets absents, croisement ou aire nulle)", "vide-invalide", hid);
      if (ids.has(hid) || idsVides.includes(hid)) return refuserDalle("identifiant de vide déjà employé dans le niveau", "identifiant-duplique", hid);
      vides.push(hs.points); idsVides.push(hid);
    }
    const motif = motifVidesDalle(contour, vides);
    if (motif) return refuserDalle(motif.raison.replace(/le vide (\d+)$/, (_, j: string) => `le vide ${idsVides[Number(j)]}`), "vides-incompatibles", idsVides[motif.indice]);
    const height = nombre(p["height"]), baseOffset = nombre(p["baseOffset"]);
    if (height === null || height <= 0 || baseOffset === null) { dallesPlanSeul++; return false; }
    const dalle: StudioSlab = {
      id, type: "slab", ...calque(p), ...rattache, contour, ...(vides.length ? { holes: vides } : {}),
      thickness: height, statutEpaisseur: "representation", base: elevation + baseOffset,
    };
    try { validerDalle(dalle, "dalle"); } catch (e) {
      if (!(e instanceof StudioValidationError)) throw e;
      return refuserDalle(`dalle refusée par le modèle : ${e.message}`, "contour-invalide");
    }
    ids.add(id);
    for (const hid of idsVides) ids.add(hid);
    noteCalque(p);
    commandes.push({ toolId: "studio.structure.element", params: dalle });
    comptes.dalles++;
    const nomDalle = chaine(p["name"]);
    if (nomDalle && nomDalle === nomDalle.trim()) {
      commandes.push({ toolId: "studio.propriete.definir", params: { cibleId: id, nom: "Nom", valeur: nomDalle, source: SOURCE_PROPRIETES_P118 } });
      comptes.proprietes++;
    }
    const aireContour = Math.abs(studioSignedArea(contour));
    dalles.push({
      id, sommets: contour.length, vides: idsVides, aireContour, aireNette: aireNetteDalle(dalle),
      base: dalle.base, epaisseurRepresentation: height, epaisseurDeclaree: nombre(p["thickness"]),
    });
    return true;
  };
  const locaux: { id: string; nom: string; contour: StudioPoint[]; trous: StudioPoint[][]; trouIllisible: boolean }[] = [];
  const roles = new Map<string, number>();
  const ajouterPolyligne = (id: string, pts: StudioPoint[], ferme: boolean, o: Brut, famille: string): boolean => {
    if (pts.length < (ferme ? 3 : 2)) { refuser(famille, id, `${accord(pts.length, "sommet distinct", "sommets distincts")} : contour non représentable`); return false; }
    if (pts.length > STUDIO_LIMITS.polylinePoints) { refuser(famille, id, `plus de ${STUDIO_LIMITS.polylinePoints} sommets`); return false; }
    if (!libre(famille, id)) return false;
    noteCalque(o);
    commandes.push({ toolId: "studio.dessin.polyligne", params: { id, type: "polyline", ...calque(o), points: pts, closed: ferme } });
    comptes.polylignes++;
    return true;
  };
  for (const p of paths) {
    const id = chaine(p["id"]) ?? "";
    const dalle = p["role"] === ROLE_DALLE_P118;
    if (!id) { if (dalle) dallesRefusees++; refuser(dalle ? FAMILLE_DALLE : "paths", "(sans identifiant)", "tracé sans identifiant"); continue; }
    if (natureRefusee(dalle ? FAMILLE_DALLE : "paths", id, p)) { if (dalle) dallesRefusees++; continue; }
    const ferme = p["closed"] !== false;
    const s = sommets(p["points"], ferme);
    if (!s) { if (dalle) dallesRefusees++; refuser(dalle ? FAMILLE_DALLE : "paths", id, "sommets absents ou non numériques"); continue; }
    const role = chaine(p["role"]) ?? "solid";
    if (dalle && convertirDalle(id, p, s.points, ferme)) {
      retires += s.retires;
      continue;
    }
    retires += s.retires;
    roles.set(role, (roles.get(role) ?? 0) + 1);
    if (!ajouterPolyligne(id, s.points, ferme, p, "paths")) continue;
    if (chaine(p["name"]) && !(role === "room" && ferme)) nomsTraces++;
    const local = role === "room" && ferme ? { id, nom: chaine(p["name"]) ?? "", contour: s.points, trous: [] as StudioPoint[][], trouIllisible: false } : null;
    if (local) locaux.push(local);
    const holes = Array.isArray(p["holes"]) ? (p["holes"] as unknown[]).filter(estObjet) : [];
    holes.forEach((h, i) => {
      trous++;
      const hid = chaine(h["id"]) ?? `${id}-H${i}`;
      if (natureRefusee("paths · holes", hid, h)) { if (local) local.trouIllisible = true; return; }
      const hs = sommets(h["poly"], true);
      if (!hs) { if (local) local.trouIllisible = true; refuser("paths · holes", hid, "sommets du trou absents ou non numériques"); return; }
      retires += hs.retires;
      // Un trou exclut l'étiquette du local même s'il n'est pas représentable (aucune position dans un vide).
      if (local && hs.points.length >= 3) local.trous.push(hs.points);
      if (ajouterPolyligne(hid, hs.points, true, p, "paths · holes")) trousConvertis++;
    });
  }
  if (dallesSource.length) {
    convertis.push({ famille: FAMILLE_DALLE, source: dallesSource.length, cible: comptes.dalles, transformations: [
      "contour et vides → une dalle percée (vides en anneaux intérieurs, relation contour / vide conservée ; aucune polyligne en double)",
      `base = altitude du niveau (${elevation} m) + baseOffset`,
      "height → épaisseur de représentation (statut « representation ») ; épaisseur structurelle, matériau et quantités structurelles non évalués",
      "name → propriété déclarée « Nom »",
      ...(dallesPlanSeul ? [`hauteur ou décalage absent (${dallesPlanSeul}) → dessinée en plan seulement, sans extrusion`] : []),
    ] });
    const videsConvertis = dalles.reduce((n, d) => n + d.vides.length, 0);
    if (videsDalles) convertis.push({ famille: `${FAMILLE_DALLE} · holes`, source: videsDalles, cible: videsConvertis, transformations: ["chaque vide devient un anneau intérieur de sa dalle (aire nette = contour moins vides)"] });
    if (dallesPlanSeul) absents.push({ famille: FAMILLE_DALLE, nombre: dallesPlanSeul, raison: "dalle sans hauteur ou sans décalage de base déclarés : dessinée en plan seulement, aucune extrusion simulée" });
  }
  convertis.push({ famille: "paths", source: paths.length - comptes.dalles, cible: comptes.polylignes - trousConvertis, transformations: [`rôles : ${[...roles].map(([r, n]) => `${r} (${n})`).join(", ") || "aucun"} — chaque tracé devient une polyligne de son calque`, ...(retires ? [`sommets consécutifs répétés retirés (${retires})`] : [])] });
  if (trous) convertis.push({ famille: "paths · holes", source: trous, cible: trousConvertis, transformations: ["chaque trou devient une polyligne fermée distincte (la relation contour / trou n'est pas représentée)"] });
  // `name` d'un tracé n'est lu que pour un local (étiquette) : une polyligne n'admet pas de propriété déclarée.
  if (nomsTraces) absents.push({ famille: "paths · name (hors locaux)", nombre: nomsTraces, raison: "nom d'un tracé qui n'est pas un local : une polyligne studio-document/1 n'a ni nom ni propriété déclarée (seuls murs, ouvertures et objets extrudés en portent)" });

  // ——— Textes ———
  const texts = liste(niveau, "texts");
  for (const t of texts) {
    const id = chaine(t["id"]) ?? "";
    const x = nombre(t["x"]), y = nombre(t["y"]), content = contenuTexte(t["text"]);
    if (!id || x === null || y === null || !content) { refuser("texts", id || "(sans identifiant)", "position ou contenu absent, ou contenu hors d'une ligne de 500 caractères"); continue; }
    if (natureRefusee("texts", id, t)) continue;
    if (!libre("texts", id)) continue;
    noteCalque(t);
    commandes.push({ toolId: "studio.dessin.texte", params: { id, type: "text", ...calque(t), position: { x, y }, height: CONVENTION_HAUTEUR_TEXTE_P118, rotation: 0, content, justification: "left" } });
    comptes.textes++;
  }
  convertis.push({ famille: "texts", source: texts.length, cible: comptes.textes, transformations: ["x, y, texte conservés"] });

  // ——— Noms des locaux (aucune entité « local » dans studio-document/1) ———
  if (locaux.length) {
    const etiquettes: StudioCommand[] = [];
    for (const l of locaux) {
      const content = contenuTexte(l.nom);
      const c = centroide(l.contour);
      if (!content) { refuser("paths · room (nom)", l.id, "local sans nom"); continue; }
      if (!c || !dansContour(c, l.contour)) { refuser("paths · room (nom)", l.id, "centroïde hors du contour : étiquette non placée (aucune position inventée)"); continue; }
      if (l.trous.some((trou) => dansContour(c, trou))) { refuser("paths · room (nom)", l.id, "centroïde dans un trou du contour : étiquette non placée (aucune position inventée)"); continue; }
      const id = `${l.id}-nom`;
      if (!libre("paths · room (nom)", id)) continue;
      etiquettes.push({ toolId: "studio.dessin.texte", params: { id, type: "text", layerId: CALQUE_NOMS_LOCAUX_P118.id, position: c, height: CONVENTION_HAUTEUR_TEXTE_P118, rotation: 0, content, justification: "center" } });
    }
    if (etiquettes.length) {
      commandes.push({ toolId: "studio.calque.creer", params: { id: CALQUE_NOMS_LOCAUX_P118.id, name: CALQUE_NOMS_LOCAUX_P118.name, visible: true, locked: false } });
      comptes.calques++;
      commandes.push(...etiquettes);
      comptes.nomsLocaux = etiquettes.length;
    }
    convertis.push({ famille: "paths · room (nom)", source: locaux.length, cible: comptes.nomsLocaux, transformations: ["nom du tracé → texte centré au centroïde du contour (dérivé), calque « Noms des locaux (étiquettes dérivées) »"] });
  }
  if (sansCalque) absents.push({ famille: "layer non déclaré", nombre: sansCalque, raison: "calque cité mais absent de layers : objet placé sur le calque implicite" });

  // Poteaux relevés sur la source. Les dimensions indicatives ne sont jamais transformées en section.
  const poteauxSource: StudioPoteauSource[] = [];
  const columns: unknown[] | null = Array.isArray(niveau["columns"]) ? niveau["columns"] : null;
  const niveauPoteauValide = identifiantPoteau(niveauId) !== null && niveauConcordant;
  if (columns) {
    for (const [indice, brut] of columns.entries()) {
      const emplacement = `columns[${indice}]`;
      if (!estObjet(brut)) { refuser("columns", emplacement, "entrée de poteau source non objet", "entree-invalide"); continue; }
      const id = identifiantPoteau(brut["id"]);
      if (!id) {
        const repere = repereSource(brut["id"]);
        refus.push({ famille: "columns", id: repere ?? emplacement, raison: "identifiant de poteau source absent ou invalide", code: "identifiant-invalide", ...(repere ? { repere } : {}) });
        continue;
      }
      if (!niveauPoteauValide) { refuserPoteauIdentifie(id, "niveau de poteau source invalide ou divergent", "niveau-invalide"); continue; }
      if (natureRefusee("columns", id, brut)) continue;
      const p = brut["p"];
      const position = Array.isArray(p) && p.length === 2 ? point(p) : null;
      if (!position) { refuserPoteauIdentifie(id, "implantation de poteau source sans paire de coordonnées finies", "implantation-invalide"); continue; }
      if (ambigus.has(id)) { refuserPoteauIdentifie(id, "identifiant de poteau source dupliqué", "identifiant-duplique"); continue; }
      if (!libre("columns", id)) continue;
      poteauxSource.push({
        id, niveauId, position,
        provenance: {
          exampleId: "p118-exemple-complet",
          width: dimensionDeclaree(brut["width"]),
          depth: dimensionDeclaree(brut["depth"]),
          height: dimensionDeclaree(brut["height"]),
        },
      });
    }
  } else if (niveau["columns"] !== undefined) refuser("columns", "columns", "liste de poteaux source invalide", "liste-invalide");
  const hauteursDeclarees = poteauxSource.filter(p => p.provenance.height !== null).length;
  const poteaux: RapportPoteauxP118 | undefined = columns ? {
    source: columns.length,
    convertis: poteauxSource.length,
    refuses: columns.length - poteauxSource.length,
    sectionsNonEvaluees: poteauxSource.length,
    hauteursDeclarees,
    hauteursNonEvaluees: poteauxSource.length - hauteursDeclarees,
    materiauxNonEvalues: poteauxSource.length,
  } : undefined;

  // Espaces déclarés : données du programme, reprises sans leur contour (autre repère) ni aucune aire mesurée.
  const locauxSource: StudioLocalSource[] = [];
  const rooms: unknown[] | null = Array.isArray(niveau["rooms"]) ? niveau["rooms"] : null;
  for (const [indice, brut] of (rooms ?? []).entries()) {
    const emplacement = `rooms[${indice}]`;
    if (!estObjet(brut)) { refuser("rooms", emplacement, "entrée d'espace non objet"); continue; }
    const code = chaine(brut["code"])?.trim();
    if (!code || code.length > LIMITES_LOCAL_SOURCE.code) { refuser("rooms", emplacement, "code de l'espace absent ou trop long : aucune identité"); continue; }
    const id = identifiantPoteau(`${niveauId}-espace-${code}`);
    if (!id || !niveauPoteauValide || (brut["level"] !== undefined && brut["level"] !== niveauId)) { refuser("rooms", code, "niveau de l'espace invalide ou divergent"); continue; }
    const nomLocal = chaine(brut["name"]), categorie = chaine(brut["category"]), notes = chaine(brut["notes"]);
    if (!nomLocal?.trim() || nomLocal.length > LIMITES_LOCAL_SOURCE.nom) { refuser("rooms", code, "nom de l'espace absent ou trop long"); continue; }
    if ((categorie?.length ?? 0) > LIMITES_LOCAL_SOURCE.nom || (notes?.length ?? 0) > LIMITES_LOCAL_SOURCE.notes) { refuser("rooms", code, "catégorie ou notes de l'espace trop longues"); continue; }
    if (!libre("rooms", id)) continue;
    locauxSource.push({
      id, niveauId, code, nom: nomLocal,
      provenance: {
        exampleId: "p118-exemple-complet", aireDeclaree: dimensionDeclaree(brut["area"]),
        categorie: categorie?.trim() ? categorie : null, notes: notes?.trim() ? notes : null,
      },
    });
  }
  if (!rooms && niveau["rooms"] !== undefined) refuser("rooms", "rooms", "liste d'espaces invalide");
  const rapportLocaux: RapportLocauxP118 | undefined = rooms?.length ? {
    source: rooms.length, repris: locauxSource.length, refuses: rooms.length - locauxSource.length,
    airesDeclarees: locauxSource.filter((l) => l.provenance.aireDeclaree !== null).length,
    sansTrace: 0, airesEnEcart: 0,
    locaux: locauxSource.map((l) => {
      const traces = locaux.filter((t) => t.nom.split(" · ").length > 1 && t.nom.split(" · ")[0]!.trim() === l.code);
      const lisible = traces.length > 0 && !traces.some((t) => t.trouIllisible);
      const aire = (p: StudioPoint[]) => Math.abs(studioSignedArea(p));
      return {
        id: l.id, code: l.code, nom: l.nom, aireDeclaree: l.provenance.aireDeclaree, traces: traces.map((t) => t.id),
        aireTraces: lisible ? traces.reduce((s, t) => s + aire(t.contour) - t.trous.reduce((n, h) => n + aire(h), 0), 0) : null,
      };
    }),
  } : undefined;
  if (rapportLocaux) {
    rapportLocaux.sansTrace = rapportLocaux.locaux.filter((l) => !l.traces.length).length;
    rapportLocaux.airesEnEcart = rapportLocaux.locaux.filter(({ aireDeclaree: d, aireTraces: t }) =>
      d !== null && t !== null && Math.abs(t - d) > Math.max(TOLERANCE_AIRE_ABS, TOLERANCE_AIRE_REL * Math.max(t, d))).length;
  }

  // ——— Verrous des calques déclarés verrouillés, en dernier ———
  for (const v of verrouilles) commandes.push({ toolId: "studio.calque.modifier", params: { id: v.id, name: v.name, visible: v.visible, locked: true } });

  // ——— Inventaire exhaustif des clés : familles absentes en entier, puis clés non consommées ———
  for (const [famille, objets] of objetsParFamille(niveau)) {
    const cles = new Map<string, number>();
    for (const o of objets) for (const [k, v] of Object.entries(o)) if (v !== undefined) cles.set(k, (cles.get(k) ?? 0) + 1);
    const entiere = FAMILLES_ABSENTES[famille];
    if (entiere) {
      if (objets.length) absents.push({ famille, nombre: objets.length, raison: entiere, origine: { famille, cles: [...cles.keys()].sort() } });
      continue;
    }
    const consommees = new Set(CLES_CONSOMMEES_P118[famille]);
    for (const [k, n] of [...cles].sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))) {
      if (consommees.has(k)) continue;
      const raison = famille === "paths · floor-slab" && k === "thickness" ? raisonEpaisseurDalle(objets) : RAISONS_CLES[famille]?.[k] ?? RAISON_GENERALE;
      absents.push({ famille: `${famille} · ${k}`, nombre: n, raison, origine: { famille, cles: [k] } });
    }
  }

  conventions.push(
    { nom: "texte · hauteur", valeur: `${CONVENTION_HAUTEUR_TEXTE_P118} m`, raison: "l'exemple ne donne aucune taille de texte ; hauteur d'affichage exigée par le format" },
    { nom: "texte · rotation", valeur: "0", raison: "l'exemple ne donne aucune rotation de texte" },
    { nom: "texte · justification", valeur: "gauche (textes de l'exemple), centre (noms des locaux)", raison: "l'exemple ne donne aucune justification" },
    { nom: "calque · noms des locaux", valeur: "visible, déverrouillé", raison: "calque créé par le convertisseur pour les étiquettes dérivées" },
  );
  if (niveauDoc) {
    conventions.push(
      { nom: "niveau · document", valeur: `${niveauDoc.nom} · cote ${niveauDoc.cote} m`, raison: "un niveau par feuille, lu de floorDesign.levels ; murs et dalles rattachés, ouvertures par leur mur ; bases absolues, la cote n'est pas ajoutée ; poteaux de source hors document, non rattachés ; cotes, textes et polylignes restent sur la feuille" },
      { nom: "IFC · Niveau de référence", valeur: "étage vide à z = 0", raison: "écrit par tout export Studio comme repère local ; ce n'est pas un niveau de P.118" },
    );
    if (!nomSource) conventions.push({ nom: "niveau · nom", valeur: niveauDoc.nom, raison: "nom absent dans la source : l'identifiant du niveau sert de nom" });
  }
  // ——— Façades : baies croisées par un bout de mur ou un poteau de source (dans l'épaisseur du mur hôte) ———
  let facade: RapportFacadeP118 | undefined;
  if (baiesSource) {
    const croisements: CroisementBaieP118[] = [];
    for (const b of baiesFacade) {
      const hote = murs.get(b.hostId)!.mur;
      const [a, z] = hote.axis as [StudioPoint, StudioPoint];
      const L = Math.hypot(z.x - a.x, z.y - a.y);
      const ux = (z.x - a.x) / L, uy = (z.y - a.y) / L;
      const local = (p: StudioPoint) => ({ u: (p.x - a.x) * ux + (p.y - a.y) * uy, v: -(p.x - a.x) * uy + (p.y - a.y) * ux });
      const debut = b.centre - b.width / 2, fin = b.centre + b.width / 2;
      const croise = (p: StudioPoint, demi: number, par: CroisementBaieP118["par"]) => {
        const { u, v } = local(p);
        if (Math.abs(v) <= hote.thickness / 2 + demi && u + demi > debut + 1e-6 && u - demi < fin - 1e-6) {
          croisements.push({ baieId: b.id, repere: b.repere, murHoteId: b.hostId, par, distanceCentre: Math.round((u - b.centre) * 1000) / 1000 });
        }
      };
      for (const [murId, { mur, nom, type }] of murs) if (murId !== b.hostId) for (const p of mur.axis) croise(p, mur.thickness / 2, { famille: "walls", id: murId, nom, type });
      for (const c of poteauxSource) croise(c.position, Math.max(c.provenance.width ?? 0, c.provenance.depth ?? 0) / 2, { famille: "columns", id: c.id, nom: null, type: null });
    }
    // Portes du niveau de départ de la rampe dont la bande de dégagement (largeur de la porte × SEUIL_RAMPE_P118 depuis la
    // face) reçoit la trémie : elles ouvriraient sur la rampe. Repère local du mur hôte : u le long de l'axe, v vers sa gauche.
    const controle: ControleRampeP118 = "motif" in rampe ? { etat: "non-evalue", motif: rampe.motif }
      : { etat: Math.abs(elevation - rampe.niveauDepart) <= TOLERANCE_ALTITUDE_RAMPE_P118 ? "controle" : "autre-niveau", rampeId: rampe.id, niveauDepart: rampe.niveauDepart };
    const conflitsRampe: ConflitRampeP118[] = [];
    const prochesFosse: ConflitRampeP118[] = [];
    if (!("motif" in rampe) && controle.etat === "controle") {
      for (const b of baiesFacade.filter((x) => x.famille === "doors")) {
        const hote = murs.get(b.hostId)!.mur;
        const [a, z] = hote.axis as [StudioPoint, StudioPoint];
        const L = Math.hypot(z.x - a.x, z.y - a.y);
        const ux = (z.x - a.x) / L, uy = (z.y - a.y) / L;
        const local = rampe.tremie.map((p): StudioPoint => ({ x: (p.x - a.x) * ux + (p.y - a.y) * uy, y: -(p.x - a.x) * uy + (p.y - a.y) * ux }));
        const debut = b.centre - b.width / 2, fin = b.centre + b.width / 2, face = hote.thickness / 2;
        let d = Infinity;
        for (const [v0, v1] of [[face, face + SEUIL_RAMPE_P118], [-face - SEUIL_RAMPE_P118, -face]] as const) {
          for (const p of decoupeRectangle(local, debut, fin, v0, v1)) d = Math.min(d, Math.abs(p.y) - face);
        }
        if (d < Infinity) { conflitsRampe.push({ baieId: b.id, repere: b.repere, murHoteId: b.hostId, rampeId: rampe.id, distanceBord: Math.round(d * 1000) / 1000 }); continue; }
        // Hors de la bande : plus courte distance des faces de la porte au bord de la fosse, pour information.
        const n = local.length;
        let proche = Infinity;
        for (const v of [face, -face]) for (const [i, q] of local.entries()) proche = Math.min(proche, distanceSegments({ x: debut, y: v }, { x: fin, y: v }, local[(i + n - 1) % n]!, q));
        if (proche < SEUIL_RAMPE_P118) prochesFosse.push({ baieId: b.id, repere: b.repere, murHoteId: b.hostId, rampeId: rampe.id, distanceBord: Math.round(proche * 1000) / 1000 });
      }
    }
    const evalue = controle.etat === "controle";
    facade = {
      source: retenue ? { proposition: retenue.proposition, revision: retenue.revision } : null, statut: retenue?.statut ?? null,
      roles: motifsFacade, croisements, rampe: controle, conflitsRampe: evalue ? conflitsRampe : null, prochesFosse: evalue ? prochesFosse : null,
      nonRepresentes: retenue ? [...retenue.nonRepresentes] : null,
    };
  }
  const rapportDalles: RapportDallesP118 | undefined = dallesSource.length ? {
    source: dallesSource.length, converties: dalles.length, refusees: dallesRefusees, planSeul: dallesPlanSeul,
    vides: videsDalles, videsConvertis: dalles.reduce((n, d) => n + d.vides.length, 0),
    epaisseursStructurellesNonEvaluees: dalles.length, materiauxNonEvalues: dalles.length, dalles,
  } : undefined;
  return { niveauId, nom, elevation, commandes, poteauxSource, locauxSource, comptes, rapport: representable({ convertis, absents, refus, conventions, ...(poteaux ? { poteaux } : {}), ...(rapportLocaux ? { locaux: rapportLocaux } : {}), ...(rapportDalles ? { dalles: rapportDalles } : {}), ...(facade ? { facade } : {}) }) };
}

export interface ConversionExempleP118 {
  /** `VERSION_CONVERSION_P118` du convertisseur qui a produit ces données. */
  version: number;
  niveaux: ConversionNiveauP118[];
  /** Niveaux annoncés ou présents dans l'exemple, mais non convertibles : jamais retirés en silence. */
  niveauxRefuses: NiveauRefuseP118[];
}

/** Éléments bruts de chaque famille inventoriée d'un niveau (les éléments non-objets sont ignorés). */
function objetsParFamille(niveau: Brut): [FamilleP118, Brut[]][] {
  const calques = estObjet(niveau["layers"]) ? Object.values(niveau["layers"]).filter(estObjet) : [];
  const paths = liste(niveau, "paths");
  const trous = paths.flatMap((p) => (Array.isArray(p["holes"]) ? (p["holes"] as unknown[]).filter(estObjet) : []));
  const dalles = paths.filter((p) => p["role"] === ROLE_DALLE_P118);
  const autres = paths.filter((p) => p["role"] !== ROLE_DALLE_P118);
  return FAMILLES_P118.map((f) => [f, f === "niveau" ? [niveau] : f === "layers" ? calques : f === "paths · holes" ? trous
    : f === "paths" ? autres : f === "paths · floor-slab" ? dalles : liste(niveau, f)]);
}

const metres = (v: number) => `${String(v).replace(".", ",")} m`;
/** Motif de la valeur `thickness` d'une dalle, non reprise : l'écart avec la hauteur dessinée est montré, jamais masqué. */
function raisonEpaisseurDalle(dalles: readonly Brut[]): string {
  const valeurs = (cle: string) => [...new Set(dalles.map((d) => nombre(d[cle])).filter((v): v is number => v !== null))].sort((a, b) => a - b).map(metres).join(", ");
  const h = valeurs("height");
  // Sans hauteur, rien n'est repris de la hauteur : la dalle reste en plan seul.
  if (!h) return `épaisseur déclarée ${valeurs("thickness") || "illisible"} non reprise : height absente, dalle dessinée en plan seul, sans épaisseur de représentation ; l'épaisseur structurelle (BET) reste non évaluée`;
  const differe = dalles.some((d) => nombre(d["thickness"]) !== null && nombre(d["height"]) !== null && nombre(d["thickness"]) !== nombre(d["height"]));
  return `épaisseur déclarée ${valeurs("thickness") || "illisible"} non reprise : ${differe ? "elle diffère de la hauteur dessinée" : "seule est reprise la hauteur dessinée"} (height = ${h})${differe ? ", seule reprise" : ""}, comme épaisseur de représentation ; l'épaisseur structurelle (BET) reste non évaluée`;
}

/** Motif de refus d'un niveau entier de `floorDesign.levels`, ou null s'il est convertible. */
function motifNiveauRefuse(cle: string, niveau: unknown): string | null {
  if (identifiantPoteau(cle) === null) return "clé du niveau vide ou invalide dans floorDesign.levels";
  if (!estObjet(niveau)) return "niveau non objet dans floorDesign.levels";
  if (nombre(niveau["elevation"]) === null) return "altitude (elevation) absente : base des murs non évaluée";
  return null;
}
function niveauRefuse(cle: string, niveau: unknown, raison: string): NiveauRefuseP118 {
  const niveauId = repereSource(cle) ?? "(clé vide)";
  const brut = estObjet(niveau) ? niveau : {};
  const columns: unknown[] | null = Array.isArray(brut["columns"]) ? brut["columns"] : null;
  const refus: RefusConversion[] = [{ famille: "niveau", id: niveauId, raison: `${raison} ; niveau refusé en entier` }];
  for (const [i, c] of (columns ?? []).entries()) {
    const id = estObjet(c) ? identifiantPoteau(c["id"]) : null;
    const repere = estObjet(c) && !id ? repereSource(c["id"]) : null;
    refus.push({ famille: "columns", id: id ?? repere ?? `columns[${i}]`, raison: "niveau du poteau source refusé", code: "niveau-invalide", ...(id ? { sourceId: id } : {}), ...(repere ? { repere } : {}) });
  }
  const poteaux: RapportPoteauxP118 | undefined = columns
    ? { source: columns.length, convertis: 0, refuses: columns.length, sectionsNonEvaluees: 0, hauteursDeclarees: 0, hauteursNonEvaluees: 0, materiauxNonEvalues: 0 }
    : undefined;
  // Dalles (LOD-S2) : refusées avec leur niveau, chacune par son identifiant.
  const dallesSource = liste(brut, "paths").filter((q) => q["role"] === ROLE_DALLE_P118);
  for (const [i, d] of dallesSource.entries()) refus.push({ famille: "paths · floor-slab", id: chaine(d["id"]) ?? `paths[floor-slab ${i}]`, raison: "niveau de la dalle refusé", code: "niveau-invalide" });
  const vides = dallesSource.reduce((n, d) => n + (Array.isArray(d["holes"]) ? d["holes"].length : 0), 0);
  const dalles: RapportDallesP118 | undefined = dallesSource.length
    ? { source: dallesSource.length, converties: 0, refusees: dallesSource.length, planSeul: 0, vides, videsConvertis: 0, epaisseursStructurellesNonEvaluees: 0, materiauxNonEvalues: 0, dalles: [] }
    : undefined;
  // Espaces déclarés : refusés avec leur niveau, chacun par son code.
  const rooms: unknown[] = Array.isArray(brut["rooms"]) ? brut["rooms"] : [];
  for (const [i, r] of rooms.entries()) refus.push({ famille: "rooms", id: (estObjet(r) ? repereSource(r["code"]) : null) ?? `rooms[${i}]`, raison: "niveau de l'espace refusé" });
  const locaux: RapportLocauxP118 | undefined = rooms.length
    ? { source: rooms.length, repris: 0, refuses: rooms.length, airesDeclarees: 0, sansTrace: 0, airesEnEcart: 0, locaux: [] }
    : undefined;
  return representable({ niveauId, nom: chaine(brut["name"]) ?? niveauId, rapport: { convertis: [], absents: [], refus, conventions: [], ...(poteaux ? { poteaux } : {}), ...(locaux ? { locaux } : {}), ...(dalles ? { dalles } : {}) } });
}

/**
 * Tous les niveaux du `floorDesign` de l'exemple. Les clés de `floorDesign.levels` sont l'INVENTAIRE ; `domains.levels`
 * ne donne que l'ordre (sans répétition), les niveaux qu'il n'annonce pas viennent ensuite. Un niveau non convertible,
 * ou annoncé sans plan, est rapporté dans `niveauxRefuses`. Les domaines cadastraux (`nativeParcel`,
 * `buildingFootprint`) ne sont jamais lus.
 */
export function convertirExempleP118(
  domains: { levels?: unknown; floorDesign?: unknown },
  /** `facadeRetenue` : projet retenu lu par `lireFacadeRetenueP118` ; absent, source et non-représentés sont non évalués. */
  options: { facadeRetenue?: FacadeRetenueP118 | null } = {},
): ConversionExempleP118 {
  const fd = estObjet(domains.floorDesign) ? domains.floorDesign : null;
  const inventaire = fd && estObjet(fd["levels"]) ? fd["levels"] : null;
  if (!inventaire) throw new Error("floorDesign.levels attendu");
  const annonces = (Array.isArray(domains.levels) ? (domains.levels as unknown[]) : []).map((l, i) => (estObjet(l) ? chaine(l["id"]) : null) ?? `levels[${i}]`);
  const ambigus = identifiantsPoteauxAmbigus(Object.values(inventaire));
  const rampe = rampeP118(fd);
  const niveaux: ConversionNiveauP118[] = [];
  const niveauxRefuses: NiveauRefuseP118[] = [];
  for (const cle of new Set([...annonces, ...Object.keys(inventaire)])) {
    const niveau = Object.hasOwn(inventaire, cle) ? inventaire[cle] : undefined;
    const motif = Object.hasOwn(inventaire, cle) ? motifNiveauRefuse(cle, niveau) : "niveau annoncé par domains.levels sans plan dans floorDesign.levels";
    if (motif) niveauxRefuses.push(niveauRefuse(cle, niveau, motif));
    else niveaux.push(convertirNiveauAvecPoteaux(niveau, ambigus, cle, rampe, options.facadeRetenue ?? null));
  }
  return { version: VERSION_CONVERSION_P118, niveaux, niveauxRefuses };
}

/** Découpe une liste de commandes en lots d'au plus `taille` commandes, ordre conservé (borne d'enveloppe : 500). */
export function lotsDeCommandes(commandes: readonly StudioCommand[], taille = 500): StudioCommand[][] {
  if (!Number.isInteger(taille) || taille < 1) throw new RangeError("taille entière positive attendue");
  const lots: StudioCommand[][] = [];
  for (let i = 0; i < commandes.length; i += taille) lots.push(commandes.slice(i, i + taille));
  return lots;
}
