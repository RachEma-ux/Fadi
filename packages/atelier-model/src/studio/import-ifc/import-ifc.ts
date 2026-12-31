import { studioRingSimple, studioSignedArea } from "../courbes.js";
import { STUDIO_DEFAULT_LAYER_ID, STUDIO_LIMITS } from "../noyau/limites.js";
import { StudioValidationError } from "../noyau/validation.js";
import type { StudioLayer, StudioPoint } from "../noyau/types.js";
import type { StudioCommand, StudioDocument } from "../composition/types.js";
import { validateStudioDocument } from "../composition/document.js";
import { lateraux } from "../architecture/geometrie.js";
import { anomaliesContourDalle, type AnomaliesContourDalle } from "../architecture/contour-dalle.js";
import { empriseStructurelle, metreStructurel, validerDalle, validerPoteau, validerPoutre } from "../architecture/structure.js";
import type { StudioBeam, StudioColumn, StudioOpening, StudioOpeningKind, StudioSection, StudioSlab, StudioWall } from "../architecture/types.js";
import { encombrementSection } from "../architecture/section.js";
import { controlerArchitecture, validerMur, validerOuverture } from "../architecture/validation.js";
import type { StudioProfilePrism, StudioSolid } from "../objets-3d/solides.js";
import { studioIdsOperandes } from "../objets-3d/exacts.js";
import { directionUnitaire, empriseSolide, profilLocal, studioVecteurSolide, validerSolide } from "../objets-3d/solides.js";
import { validerNonNatif, type StudioNonNatif, type StudioRaisonNonNatif } from "../non-natifs/non-natifs.js";
import { lirePreuvesIfcStudio, type IdentiteIfcStudio } from "./preuves-studio.js";
import { lireStep, type StepEntite, type StepFichier, type StepValeur } from "./step.js";

/**
 * Import IFC vers Studio (lot F3, TEST-028) : du texte STEP physique (IFC2X3, IFC4, IFC4X1 à IFC4X3) à une liste de
 * `StudioCommand` à appliquer au brouillon (rien n'est écrit ici). Pur et déterministe : même texte, même document et
 * mêmes options, mêmes commandes. Lecteur propre (`step.ts`) : ni web-ifc ni WebAssembly ; il n'emprunte rien à la
 * lecture IFC de l'Atelier.
 *
 * Unités : l'unité de longueur est **lue** dans l'`IfcUnitAssignment` du projet (`IfcSIUnit` LENGTHUNIT avec son
 * préfixe, ou `IfcConversionBasedUnit` dont le facteur vers une unité SI de longueur est déclaré dans le fichier) ;
 * absente, illisible ou contradictoire (deux facteurs différents), elle reste **non évaluée** : aucune commande n'est produite (statut `unite-inconnue`), elle n'est
 * jamais supposée. Repère : les coordonnées du fichier, converties en mètres, deviennent celles du repère `local-3d`
 * (x, y du `local-2d`, z vertical) ; une **transformation déclarée** (translation, rotation autour de z, en mètres et
 * radians) s'applique seulement si l'appelant la fournit (modèle partenaire), jamais devinée ; aucun géoréférencement
 * (`IfcMapConversion`) n'est appliqué : il est compté parmi les pertes.
 *
 * Entités prises (géométrie `IfcExtrudedAreaSolid` verticale d'un `IfcRectangleProfileDef` ou d'un
 * `IfcArbitraryClosedProfileDef` à contour `IfcPolyline` / `IfcIndexedPolyCurve` droit, placements `IfcLocalPlacement`
 * tournés autour de z seulement) :
 * - `IfcWall`, `IfcWallStandardCase` à corps rectangulaire → **mur** (axe central, ou l'axe `Axis` du fichier quand il
 *   longe une face ou le milieu : justification déduite ; épaisseur, hauteur, cote de base lues) ; corps non
 *   rectangulaire → **prisme libre** (la sémantique « mur » est comptée parmi les pertes) ;
 * - `IfcSlab` écrit par Studio (jeu `Fadi_StudioSlab` attesté et concordant avec le corps) → **dalle** : même
 *   identifiant, contour, vides, épaisseur et son statut ; preuve ambiguë ou discordante → non natif avec son motif ;
 * - `IfcColumn` et `IfcBeam` écrits par Studio (jeux `Fadi_StudioColumn`, `Fadi_StudioBeam` attestés et concordants avec le
 *   corps, extrusion verticale du poteau ou horizontale de la poutre) → **poteau**, **poutre**, avec leur section :
 *   rectangle, `IfcCircleProfileDef`, `IfcIShapeProfileDef` sans congé ou contour ; preuve ambiguë ou
 *   discordante → non natif avec son motif ;
 * - `IfcBuildingElementProxy` d'un volume libre écrit par Studio (jeu `Fadi_StudioFreeSolid` attesté et concordant avec le
 *   corps) → **boîte** ou **prisme** : même identifiant, placement, basculement, profil et direction ; preuve ambiguë ou
 *   discordante → non natif avec son motif ;
 * - autre `IfcSlab` → **prisme libre** (la sémantique « dalle » est comptée parmi les pertes) ;
 * - `IfcOpeningElement` d'un mur importé (`IfcRelVoidsElement`) → **ouverture** de ce mur ; remplie d'un `IfcDoor` ou
 *   d'un `IfcWindow` (`IfcRelFillsElement`), son type déclaré est `porte` ou `fenetre` ;
 * - `IfcBuildingStorey` → **calque** (nom du niveau) qui reçoit les éléments qu'il contient ;
 * - tout autre produit (`IfcSpace`, poteau ou poutre d'un autre logiciel, `IfcBuildingElementProxy`…), et toute entité ci-dessus que
 *   la géométrie ou le placement ne permettent pas de traduire, est **conservé non natif** (`studio.nonnatif.conserver`)
 *   avec son type, son GlobalId, son nom, la raison et, si la géométrie est lisible, son empreinte en plan.
 * Les informations sans équivalent (jeux de propriétés, matériaux, types, styles, classifications, géoréférencement,
 * structure site / bâtiment) sont **comptées par type** dans le rapport de pertes, jamais écartées en silence.
 *
 * Identifiants tiers : `ifc-<GlobalId>`, suffixé en cas de collision. Pour les murs et baies attestés par un export
 * natif Studio, identité Studio déclarée et unique ; une preuve ou une relation contradictoire donne un non-natif.
 */

export const STUDIO_IFC_SCHEMAS_LUS: readonly string[] = Object.freeze(["IFC2X3", "IFC4", "IFC4X1", "IFC4X2", "IFC4X3", "IFC4X3_ADD1", "IFC4X3_ADD2", "IFC4X3_TC1"]);

/** Transformation déclarée par l'émetteur d'un modèle (mètres, radians autour de +z), appliquée après conversion. */
export interface StudioTransformationDeclaree {
  dx: number;
  dy: number;
  dz: number;
  /** Rotation autour de +z, radians, sens trigonométrique. */
  rotation: number;
}

export interface StudioIfcOptions {
  /** Document qui recevra l'import : identifiants pris, calques existants, limites. Vide par défaut. */
  document?: StudioDocument;
  transformation?: StudioTransformationDeclaree;
}

export interface StudioIfcCalque {
  /** Nom du niveau lu (donnée du fichier), ou `null` pour le calque implicite (éléments hors niveau). */
  nom: string | null;
  cible: "implicite" | "existant" | "cree";
  id?: string;
  objets: number;
}

export type { AnomaliesContourDalle };

/**
 * Motif d'une perte : `prisme-libre` (mur au corps non rectangulaire, dalle : géométrie gardée, sémantique perdue),
 * `axe-decale` (axe du fichier ni au milieu ni sur une face : axe central retenu), `remplissage-non-repris` (géométrie
 * propre d'une porte ou d'une fenêtre), `instance-complexe` (instance STEP complexe non lue), `lien-source` (prisme de
 * Studio lié à un tracé : la géométrie est gardée, le lien ne l'est pas).
 */
export type StudioMotifPerteIfc = "prisme-libre" | "axe-decale" | "remplissage-non-repris" | "instance-complexe" | "lien-source";
export interface StudioIfcPerte { type: string; motif?: StudioMotifPerteIfc; nombre: number }

/** Pourquoi l'unité de longueur d'un fichier reste non évaluée. */
export type StudioMotifUniteIfc = "absente" | "illisible" | "contradictoire";

export interface StudioIfcRapport {
  /** Schéma déclaré (`FILE_SCHEMA`). */
  schema: string;
  /** `motif` : pourquoi l'unité est inconnue ; `contradictoires` : les unités de longueur différentes que le projet déclare. */
  unite: { origine: "fichier" | "inconnue"; nom: string | null; facteur: number | null; motif?: StudioMotifUniteIfc; contradictoires?: { nom: string; facteur: number }[] };
  transformation: StudioTransformationDeclaree | null;
  entites: { murs: number; ouvertures: number; portes: number; fenetres: number; dalles: number; poteaux: number; poutres: number; prismes: number; boites: number; total: number };
  niveaux: number;
  /** Éléments conservés non natifs, par type d'entité (ordre alphabétique). */
  nonNatifs: { type: string; nombre: number }[];
  /** Total des éléments non natifs. */
  nonNatifsTotal: number;
  /**
   * Informations non reprises, par type IFC (donnée) et motif (code ; absent : l'information n'est pas reprise du tout),
   * ordre alphabétique.
   */
  pertes: StudioIfcPerte[];
  /** Dalles lues dont le contour est en anomalie dans le fichier (FA-106), nom du fichier ou `null` ; absent : aucune. */
  contoursDalles?: ({ nom: string | null } & AnomaliesContourDalle)[];
  /** Export de Studio dont le nombre d'ouvertures annoncé n'est pas celui du fichier ; absent : aucun écart. */
  ecartOuvertures?: { annoncees: number; lues: number };
  calques: StudioIfcCalque[];
  /** Bornes en plan des objets natifs, en mètres (`local-2d`) ; null si rien n'est importé ou l'unité est inconnue. */
  bornes: { min: StudioPoint; max: StudioPoint } | null;
}

export interface StudioIfcResultat {
  statut: "pret" | "unite-inconnue";
  /** Vide tant que l'unité est inconnue ; sinon calques créés, murs, ouvertures, prismes, éléments non natifs. */
  commandes: StudioCommand[];
  rapport: StudioIfcRapport;
}

function fail(path: string, message: string): never {
  throw new StudioValidationError(path, message);
}

// ——— Lecture des attributs ———

type Ent = StepEntite;
const attr = (e: Ent, i: number): StepValeur => e.attrs[i] ?? { t: "null" };
const texteDe = (v: StepValeur): string | null => (v.t === "str" && v.v.trim() ? v.v : null);
const nombreDe = (v: StepValeur): number | null => {
  if (v.t === "num") return v.v;
  if (v.t === "typed" && v.v.length === 1 && v.v[0]!.t === "num") return v.v[0]!.v;
  return null;
};
const listeDe = (v: StepValeur): StepValeur[] | null => (v.t === "list" ? v.v : null);

/** Noms usuels des types IFC (casse EXPRESS) ; un type absent garde ses capitales. */
const NOMS: Record<string, string> = Object.fromEntries([
  "IfcWall", "IfcWallStandardCase", "IfcWallElementedCase", "IfcSlab", "IfcSlabStandardCase", "IfcSlabElementedCase", "IfcDoor", "IfcDoorStandardCase", "IfcWindow",
  "IfcWindowStandardCase", "IfcOpeningElement", "IfcOpeningStandardCase", "IfcSpace", "IfcBuildingStorey", "IfcBuilding", "IfcSite", "IfcProject", "IfcColumn",
  "IfcColumnStandardCase", "IfcBeam", "IfcBeamStandardCase", "IfcMember", "IfcPlate", "IfcRoof", "IfcStair", "IfcStairFlight", "IfcRamp", "IfcRampFlight", "IfcRailing",
  "IfcCovering", "IfcCurtainWall", "IfcFooting", "IfcPile", "IfcFurnishingElement", "IfcFurniture", "IfcBuildingElementProxy", "IfcFlowTerminal", "IfcFlowSegment",
  "IfcFlowFitting", "IfcDistributionElement", "IfcAnnotation", "IfcGrid", "IfcVirtualElement", "IfcElementAssembly", "IfcChimney", "IfcShadingDevice", "IfcBuildingElementPart",
  "IfcPropertySet", "IfcElementQuantity", "IfcRelAssociatesMaterial", "IfcRelDefinesByType", "IfcStyledItem", "IfcPresentationLayerAssignment",
  "IfcPresentationLayerWithStyle", "IfcRelAssociatesClassification", "IfcMapConversion", "IfcProjectedCRS", "IfcRelSpaceBoundary", "IfcRelConnectsPathElements",
  "IfcMappedItem", "IfcBooleanClippingResult", "IfcBooleanResult", "IfcFacetedBrep", "IfcTriangulatedFaceSet", "IfcPolygonalFaceSet", "IfcExtrudedAreaSolid",
  "IfcCircleProfileDef", "IfcArbitraryProfileDefWithVoids", "IfcIShapeProfileDef", "IfcSweptDiskSolid", "IfcRevolvedAreaSolid", "IfcGridPlacement",
  "IfcRectangleProfileDef", "IfcArbitraryClosedProfileDef", "IfcCompositeCurve", "IfcTrimmedCurve", "IfcAdvancedBrep", "IfcShellBasedSurfaceModel",
].map((n) => [n.toUpperCase(), n]));
export const nomIfc = (type: string): string => NOMS[type] ?? type;

/** Informations comptées parmi les pertes quand le fichier en contient (type → libellé de perte, donnée). */
const PERTES: Record<string, string> = {
  IFCPROPERTYSET: "IfcPropertySet", IFCELEMENTQUANTITY: "IfcElementQuantity", IFCRELASSOCIATESMATERIAL: "IfcRelAssociatesMaterial",
  IFCRELDEFINESBYTYPE: "IfcRelDefinesByType", IFCSTYLEDITEM: "IfcStyledItem", IFCPRESENTATIONLAYERASSIGNMENT: "IfcPresentationLayerAssignment",
  IFCPRESENTATIONLAYERWITHSTYLE: "IfcPresentationLayerWithStyle", IFCRELASSOCIATESCLASSIFICATION: "IfcRelAssociatesClassification",
  IFCMAPCONVERSION: "IfcMapConversion", IFCRELSPACEBOUNDARY: "IfcRelSpaceBoundary", IFCRELCONNECTSPATHELEMENTS: "IfcRelConnectsPathElements",
  IFCSITE: "IfcSite", IFCBUILDING: "IfcBuilding",
};

// ——— Géométrie : transformations rigides ———

type V3 = [number, number, number];
/** Transformation rigide : colonnes X, Y, Z (repère local dans le repère parent) et origine. */
interface T3 { x: V3; y: V3; z: V3; o: V3 }
const IDENTITE: T3 = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], o: [0, 0, 0] };
const appliquer = (t: T3, p: V3): V3 => [
  t.o[0] + t.x[0] * p[0] + t.y[0] * p[1] + t.z[0] * p[2],
  t.o[1] + t.x[1] * p[0] + t.y[1] * p[1] + t.z[1] * p[2],
  t.o[2] + t.x[2] * p[0] + t.y[2] * p[1] + t.z[2] * p[2],
];
const tourner = (t: T3, v: V3): V3 => [t.x[0] * v[0] + t.y[0] * v[1] + t.z[0] * v[2], t.x[1] * v[0] + t.y[1] * v[1] + t.z[1] * v[2], t.x[2] * v[0] + t.y[2] * v[1] + t.z[2] * v[2]];
const composer = (a: T3, b: T3): T3 => ({ x: tourner(a, b.x), y: tourner(a, b.y), z: tourner(a, b.z), o: appliquer(a, b.o) });
const norme = (v: V3) => Math.hypot(v[0], v[1], v[2]);
const unitaire = (v: V3): V3 | null => { const n = norme(v); return n > 1e-12 && Number.isFinite(n) ? [v[0] / n, v[1] / n, v[2] / n] : null; };
const croix = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scal = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const EPS = 1e-9;
/** Le repère garde z vertical (+z ou −z) : rotation autour de z seulement, éventuellement retournée. */
const vertical = (t: T3): 1 | -1 | 0 => (Math.abs(t.z[0]) < EPS && Math.abs(t.z[1]) < EPS ? (t.z[2] > 0 ? 1 : -1) : 0);
/** Arrondi au nanomètre (même règle que l'import DXF et l'export IFC). */
const nano = (v: number): number => { const r = Math.round(v * 1e9) / 1e9; return Object.is(r, -0) ? 0 : r; };

class Refus extends Error {
  constructor(readonly raison: StudioRaisonNonNatif, readonly detail?: string) { super(raison); }
}

/** L'export STEP arrondit au nm par valeur ; les placements et projections en cumulent quelques-uns. */
const TOL_IDENTITE_IFC_M = 1e-8;
function verifierLongueursStudio(preuve: IdentiteIfcStudio, mesures: Readonly<Record<string, number>>, zDeclare = 0): void {
  for (const [n, v] of Object.entries(mesures)) {
    const attendu = preuve.longueurs.get(n);
    if (attendu === undefined || Math.abs(attendu + (n === "Base" ? zDeclare : 0) - v) > TOL_IDENTITE_IFC_M)
      throw new Refus("dimensions-non-interpretables", "La mesure native Studio ne concorde pas avec le corps IFC : " + n + ".");
  }
}

/** Une projection longitudinale seule ne prouve ni l'épaisseur ni la traversée. */
function verifierEmpriseBaieStudio(c: Corps, mur: StudioWall, a: StudioPoint, t: StudioPoint, ts: readonly number[], debut: number, fin: number): void {
  const offsets = c.anneau.map(p => (p.y - a.y) * t.x - (p.x - a.x) * t.y);
  const min = Math.min(...offsets), max = Math.max(...offsets);
  const { droite, gauche } = lateraux(mur), tol = TOL_IDENTITE_IFC_M;
  const coins = new Set<number>();
  for (const [i, longueur] of ts.entries()) {
    const s = Math.abs(longueur - debut) <= tol ? 0 : Math.abs(longueur - fin) <= tol ? 1 : -1;
    const off = offsets[i]!;
    const u = Math.abs(off - min) <= tol ? 0 : Math.abs(off - max) <= tol ? 1 : -1;
    if (s >= 0 && u >= 0) coins.add(2 * s + u);
  }
  if (c.anneau.length !== 4 || coins.size !== 4 || !studioRingSimple(c.anneau)
      || min > droite + tol || max < gauche - tol || Math.abs(min + max - droite - gauche) > 2 * tol) {
    throw new Refus("dimensions-non-interpretables", "Le profil du vide ne traverse pas le mur hôte à son emplacement déclaré.");
  }
}

function verifierRemplissageStudio(lecture: Lecture, baie: Ent, rempl: Ent, hote: Ent, o: StudioOpening): void {
  const largeur = nombreDe(attr(rempl, 9)), hauteur = nombreDe(attr(rempl, 8));
  if (largeur === null || hauteur === null || Math.abs(largeur - o.width) > TOL_IDENTITE_IFC_M
      || Math.abs(hauteur - o.height) > TOL_IDENTITE_IFC_M || attr(rempl, 6).t !== "null")
    throw new Refus("dimensions-non-interpretables", "Dimensions ou corps du remplissage IFC incompatibles avec le vide.");
  const placementVide = attr(baie, 5), placementRemplissage = attr(rempl, 5), placementHote = attr(hote, 5);
  const parent = (v: StepValeur) => {
    const e = lecture.ent(v);
    return e?.type === "IFCLOCALPLACEMENT" ? attr(e, 0) : null;
  };
  const pVide = parent(placementVide), pRempl = parent(placementRemplissage);
  if (placementHote.t !== "ref" || pVide?.t !== "ref" || pRempl?.t !== "ref" || pVide.n !== placementHote.n || pRempl.n !== placementHote.n)
    throw new Refus("placement-non-interpretable", "Le remplissage et le vide IFC ne partagent pas leur placement dans le mur hôte.");
  const v = lecture.placement(placementVide), r = lecture.placement(placementRemplissage);
  for (const k of ["o", "x", "y", "z"] as const) if (v[k].some((n, i) => Math.abs(n - r[k][i]!) > TOL_IDENTITE_IFC_M))
    throw new Refus("placement-non-interpretable", "Le placement du remplissage IFC ne concorde pas avec celui du vide.");
}

/** Dalle Studio : le corps lu doit concorder avec chaque valeur écrite par l'export (LOD-S2). */
function dalleStudio(c: Corps, preuve: IdentiteIfcStudio, zDeclare: number | undefined): StudioSlab {
  const statut = preuve.etiquettes.get("ThicknessStatus"), representation = statut === "representation";
  const cle = representation ? "RepresentationThickness" : "Thickness", autre = representation ? "Thickness" : "RepresentationThickness";
  if ((statut !== undefined && !representation) || preuve.longueurs.has(autre))
    throw new Refus("dimensions-non-interpretables", "Statut de l’épaisseur Studio absent, inconnu ou ambigu.");
  const dalle = validerDalle({ id: preuve.id, type: "slab", contour: c.anneau, ...(c.vides ? { holes: c.vides } : {}), thickness: c.hauteur,
    ...(representation ? { statutEpaisseur: "representation" } : {}), base: c.base }, "ifc.dalle");
  verifierLongueursStudio(preuve, { [cle]: dalle.thickness, Base: dalle.base }, zDeclare);
  if (preuve.comptes.get("ContourVertices") !== dalle.contour.length || (preuve.comptes.get("Voids") ?? 0) !== (dalle.holes?.length ?? 0))
    throw new Refus("dimensions-non-interpretables", "Le contour ou les vides de la dalle Studio ne concordent pas avec le corps IFC.");
  // Aire nette écrite par l'export. Limite : la preuve ne porte pas de coordonnées. Un sommet déplacé sans changer l'aire
  // ni le nombre de sommets n'est pas décelé ; la dalle revient alors native, avec le contour lu dans le fichier.
  const aire = preuve.aires.get("Area"), lue = metreStructurel(dalle).surface;
  const perimetre = [dalle.contour, ...(dalle.holes ?? [])].reduce((n, a) => n + a.reduce((l, p, i) => l + Math.hypot(p.x - a[(i + 1) % a.length]!.x, p.y - a[(i + 1) % a.length]!.y), 0), 0);
  if (aire === undefined || lue === null || lue === undefined || Math.abs(aire - lue) > TOL_IDENTITE_IFC_M * Math.max(1, perimetre))
    throw new Refus("dimensions-non-interpretables", "L’aire nette de la dalle Studio ne concorde pas avec le corps IFC.");
  return dalle;
}

/** Volume écrit par l'export (dérivé des dimensions) : il doit concorder avec elles. */
function verifierVolumeStudio(preuve: IdentiteIfcStudio, a: number, b: number, c: number): void {
  const volume = preuve.volumes.get("Volume");
  if (volume === undefined || Math.abs(volume - a * b * c) > TOL_IDENTITE_IFC_M * Math.max(1, 2 * (a * b + b * c + a * c)))
    throw new Refus("dimensions-non-interpretables", "Le volume Studio ne concorde pas avec le corps IFC.");
}
/** Longueur écrite par l'export ; absente, la preuve est incomplète. */
function longueurStudio(preuve: IdentiteIfcStudio, nom: string): number {
  const v = preuve.longueurs.get(nom);
  if (v === undefined) throw new Refus("dimensions-non-interpretables", "La mesure native Studio ne concorde pas avec le corps IFC : " + nom + ".");
  return v;
}
/** Sommets du profil lu, pris dans l'ordre où l'export les écrit : l'orientation est contrôlée, pas seulement la forme. */
const memesSommets = (lus: readonly V3[], attendus: readonly V3[]) => lus.length === attendus.length
  && lus.every((p, i) => p.every((v, k) => Math.abs(v - attendus[i]![k]!) <= TOL_IDENTITE_IFC_M));

/** Poteau Studio (FA-099) : section, orientation, hauteur et cote écrites par l'export, contrôlées contre le corps lu. */
function poteauStudio(c: Corps, preuve: IdentiteIfcStudio, declaree: StudioTransformationDeclaree | null): StudioColumn {
  const width = longueurStudio(preuve, "Width"), depth = longueurStudio(preuve, "Depth"), angle = preuve.angles.get("RotationZ");
  if (angle === undefined) throw new Refus("dimensions-non-interpretables", "Orientation du poteau Studio absente.");
  if (c.anneau.length !== 4) throw new Refus("dimensions-non-interpretables", "Le profil IFC n’est pas la section rectangulaire de Studio.");
  const tour = 2 * Math.PI, rotation = declaree ? (((angle + declaree.rotation) % tour) + tour) % tour : angle;
  const milieu = (k: "x" | "y") => nano(c.anneau.reduce((n, p) => n + p[k], 0) / 4);
  const poteau = validerPoteau({ id: preuve.id, type: "column", position: { x: milieu("x"), y: milieu("y") }, rotation, width, depth, height: c.hauteur, base: c.base }, "ifc.poteau");
  verifierLongueursStudio(preuve, { Height: poteau.height, Base: poteau.base }, declaree?.dz);
  if (!memesSommets(c.anneau.map((p): V3 => [p.x, p.y, 0]), empriseStructurelle(poteau).map((p): V3 => [p.x, p.y, 0])))
    throw new Refus("dimensions-non-interpretables", "La section ou l’orientation du poteau Studio ne concorde pas avec le corps IFC.");
  verifierVolumeStudio(preuve, width, depth, poteau.height);
  return poteau;
}

/** Poutre Studio (FA-099) : profil vertical extrudé le long de l'axe horizontal ; mêmes contrôles contre le corps lu.
 * La direction de l'axe est écrite au milliardième : l'extrémité d'une poutre oblique revient au milliardième de sa longueur près. */
function poutreStudio(c: CorpsHorizontal, preuve: IdentiteIfcStudio, declaree: StudioTransformationDeclaree | null): StudioBeam {
  const width = longueurStudio(preuve, "Width"), height = longueurStudio(preuve, "Height");
  if (c.profil.length !== 4) throw new Refus("dimensions-non-interpretables", "Le profil IFC n’est pas la section rectangulaire de Studio.");
  const milieu = (k: number) => c.profil.reduce((n, p) => n + p[k]!, 0) / 4;
  const x = milieu(0), y = milieu(1), base = nano(milieu(2) - height / 2), [ux, uy] = c.direction;
  const poutre = validerPoutre({ id: preuve.id, type: "beam", start: { x: nano(x), y: nano(y) }, end: { x: nano(x + ux * c.longueur), y: nano(y + uy * c.longueur) }, width, height, base }, "ifc.poutre");
  verifierLongueursStudio(preuve, { Length: c.longueur, Base: base }, declaree?.dz);
  // Ordre de l'export : x local du profil vers le haut, y local vers la droite de l'axe.
  const attendus = ([[0, -1], [1, -1], [1, 1], [0, 1]] as const)
    .map(([h, d]): V3 => [x + (d * uy * width) / 2, y - (d * ux * width) / 2, base + h * height]);
  if (!memesSommets(c.profil, attendus))
    throw new Refus("dimensions-non-interpretables", "La section de la poutre Studio ne concorde pas avec le corps IFC.");
  verifierVolumeStudio(preuve, width, height, c.longueur);
  return poutre;
}

/**
 * Section saisie (STW-1097) et encombrement (m) d'un poteau ou d'une poutre Studio, dans le repère de la section
 * (x largeur, y profondeur ou hauteur). Une poutre est écrite x vers le haut : ses deux axes sont échangés.
 */
function sectionStudio(b: Barre, preuve: IdentiteIfcStudio, poutre: boolean): { largeur: number; hauteur: number; section: StudioSection } {
  const p = b.profil;
  if (preuve.etiquettes.get("SectionType") !== p.type) throw new Refus("dimensions-non-interpretables", "Le type de section Studio ne concorde pas avec le profil IFC.");
  if (p.type === "round") return { largeur: nano(p.diametre), hauteur: nano(p.diametre), section: { type: "round" } };
  if (p.type === "contour") {
    const ox = preuve.longueurs.get("SectionOriginX"), oy = preuve.longueurs.get("SectionOriginY"), ordre = preuve.etiquettes.get("SectionOrder");
    if (ox === undefined || oy === undefined || (ordre !== undefined && ordre !== "clockwise")) throw new Refus("dimensions-non-interpretables", "Origine ou sens du contour de section Studio absent ou inconnu.");
    if (preuve.comptes.get("SectionVertices") !== p.points.length) throw new Refus("dimensions-non-interpretables", "Le contour de la section Studio ne concorde pas avec le corps IFC.");
    const points = p.points.map((q) => { const x = q.x - b.centre.x, y = q.y - b.centre.y; return { x: nano((poutre ? y : x) + ox), y: nano((poutre ? x : y) + oy) }; });
    // Tout contour est écrit en sens trigonométrique ; celui d'une poutre, aux axes échangés, se relit retourné.
    if (studioSignedArea(points) < 0) points.reverse();
    if (ordre) points.reverse();
    return { ...encombrementSection(points), section: { type: "contour", points } };
  }
  // Les ailes sont selon la largeur : profil droit pour un poteau, tourné pour une poutre.
  if (p.tourne !== poutre) throw new Refus("placement-non-interpretable", "IfcAxis2Placement2D");
  verifierLongueursStudio(preuve, { WebThickness: p.web, FlangeThickness: p.flange });
  return { largeur: nano(p.largeur), hauteur: nano(p.hauteur), section: { type: "i", web: nano(p.web), flange: nano(p.flange) } };
}
/** Volume écrit par l'export : un point de contour déplacé sans changer l'encombrement y laisse sa trace. */
function verifierVolumeSection(preuve: IdentiteIfcStudio, e: StudioColumn | StudioBeam, longueur: number, hauteur: number): void {
  const volume = preuve.volumes.get("Volume"), lu = metreStructurel(e).volume;
  if (volume === undefined || lu === null || Math.abs(volume - lu) > TOL_IDENTITE_IFC_M * (1 + e.width * hauteur + 2 * longueur * (e.width + hauteur)))
    throw new Refus("dimensions-non-interpretables", "Le volume Studio ne concorde pas avec le corps IFC.");
}

/** Poteau Studio à section ronde, en I ou à contour : corps vertical centré sur son point de pose. */
function poteauSection(b: Barre, preuve: IdentiteIfcStudio, declaree: StudioTransformationDeclaree | null): StudioColumn {
  if (Math.abs(b.z[0]) >= EPS || Math.abs(b.z[1]) >= EPS || b.z[2] <= 0) throw new Refus("placement-non-interpretable", "Position");
  if (Math.hypot(b.centre.x, b.centre.y) > TOL_IDENTITE_IFC_M) throw new Refus("placement-non-interpretable", "La section du poteau Studio n’est pas centrée sur son point de pose.");
  const { largeur, hauteur, section } = sectionStudio(b, preuve, false), angle = preuve.angles.get("RotationZ");
  if (angle === undefined) throw new Refus("dimensions-non-interpretables", "Orientation du poteau Studio absente.");
  const rotation = declaree ? angleTour(angle + declaree.rotation) : angle;
  if (Math.hypot(b.x[0] - Math.cos(rotation), b.x[1] - Math.sin(rotation)) > TOL_IDENTITE_IFC_M) throw new Refus("dimensions-non-interpretables", "La section ou l’orientation du poteau Studio ne concorde pas avec le corps IFC.");
  const poteau = validerPoteau({ id: preuve.id, type: "column", position: { x: nano(b.o[0]), y: nano(b.o[1]) }, rotation, width: largeur, depth: hauteur, height: nano(b.longueur), base: nano(b.o[2]), section }, "ifc.poteau");
  verifierLongueursStudio(preuve, { Width: poteau.width, Depth: poteau.depth, Height: poteau.height, Base: poteau.base }, declaree?.dz);
  verifierVolumeSection(preuve, poteau, poteau.height, poteau.depth);
  return poteau;
}

/** Poutre Studio à section ronde, en I ou à contour : corps horizontal le long de son axe, sous-face à la cote de base. */
function poutreSection(b: Barre, preuve: IdentiteIfcStudio, declaree: StudioTransformationDeclaree | null): StudioBeam {
  if (Math.abs(b.z[2]) >= EPS || Math.abs(b.x[0]) >= EPS || Math.abs(b.x[1]) >= EPS || b.x[2] <= 0) throw new Refus("placement-non-interpretable", "Position");
  const { largeur, hauteur, section } = sectionStudio(b, preuve, true);
  if (Math.abs(b.centre.y) > TOL_IDENTITE_IFC_M || Math.abs(b.centre.x - hauteur / 2) > TOL_IDENTITE_IFC_M) throw new Refus("placement-non-interpretable", "La section de la poutre Studio n’est pas centrée sur son axe.");
  const poutre = validerPoutre({ id: preuve.id, type: "beam", start: { x: nano(b.o[0]), y: nano(b.o[1]) }, end: { x: nano(b.o[0] + b.z[0] * b.longueur), y: nano(b.o[1] + b.z[1] * b.longueur) }, width: largeur, height: hauteur, base: nano(b.o[2]), section }, "ifc.poutre");
  verifierLongueursStudio(preuve, { Width: poutre.width, Height: poutre.height, Base: poutre.base, Length: b.longueur }, declaree?.dz);
  verifierVolumeSection(preuve, poutre, b.longueur, poutre.height);
  return poutre;
}

/** Angle ramené dans [0 ; 2π[ ; un angle nul à la précision d'écriture des directions est nul. */
function angleTour(a: number): number {
  const tour = 2 * Math.PI, r = ((a % tour) + tour) % tour;
  return r < EPS || tour - r < EPS ? 0 : r;
}

/**
 * Volume libre de Studio (boîte ou prisme) : identifiant, dimensions et placement écrits par l'export, contrôlés contre le
 * corps lu. Le basculement n'est écrit que par les axes du placement : il en est relu. Limite : la preuve compte les
 * sommets du profil et ne porte pas leurs coordonnées ; un sommet déplacé revient tel que le fichier le donne.
 */
function volumeStudio(v: VolumeLu, preuve: IdentiteIfcStudio, declaree: StudioTransformationDeclaree | null): StudioSolid {
  const angle = preuve.angles.get("RotationZ"), forme = preuve.etiquettes.get("Shape");
  if (angle === undefined || (forme !== "box" && forme !== "prism")) throw new Refus("dimensions-non-interpretables", "Forme ou orientation du volume Studio absente ou inconnue.");
  const rotation = declaree ? angleTour(angle + declaree.rotation) : angle;
  // Placement écrit : Rz(rotation) · Ry(y) · Rx(x). La rotation retirée, les axes donnent les deux basculements.
  const c = Math.cos(rotation), s = Math.sin(rotation), redresser = ([a, b, z]: V3): V3 => [c * a + s * b, c * b - s * a, z];
  const x = redresser(v.x), y = redresser(v.y), z = redresser(v.z);
  const bascule = { x: angleTour(Math.atan2(-z[1], y[1])), y: angleTour(Math.atan2(-x[2], x[0])) };
  const placement = { origin: { x: nano(v.origine[0]), y: nano(v.origine[1]), z: nano(v.origine[2]) }, rotation, ...(bascule.x || bascule.y ? { basculement: bascule } : {}) };
  const height = longueurStudio(preuve, "Height");
  let solide: StudioSolid, profil: StudioPoint[];
  if (forme === "box") {
    const width = longueurStudio(preuve, "Width"), depth = longueurStudio(preuve, "Depth");
    solide = validerSolide({ id: preuve.id, type: "box", placement, width, depth, height }, "ifc.volume");
    profil = profilLocal(solide);
  } else {
    if (preuve.comptes.get("ProfileVertices") !== v.profil.length) throw new Refus("dimensions-non-interpretables", "Le profil du volume Studio ne concorde pas avec le corps IFC.");
    const d = ["DirectionX", "DirectionY", "DirectionZ"].map((k) => preuve.reels.get(k));
    if (d.some((k) => k === undefined) && d.some((k) => k !== undefined)) throw new Refus("dimensions-non-interpretables", "Direction du volume Studio incomplète.");
    profil = v.profil.map((p) => ({ x: nano(p.x), y: nano(p.y) }));
    solide = validerSolide({ id: preuve.id, type: "prism", placement, profile: profil, height, ...(d[0] !== undefined ? { direction: { x: d[0], y: d[1], z: d[2] } } : {}) }, "ifc.volume");
  }
  const ecart = (a: readonly number[], b: readonly number[]) => a.some((n, i) => Math.abs(n - b[i]!) > TOL_IDENTITE_IFC_M);
  const vecteur = (a: V3) => { const q = studioVecteurSolide(solide.placement, { x: a[0], y: a[1], z: a[2] }); return [q.x, q.y, q.z]; };
  const attendue = new Lecture({ schemas: [], entites: new Map() }, 1, declaree).monde([longueurStudio(preuve, "OriginX"), longueurStudio(preuve, "OriginY"), longueurStudio(preuve, "OriginZ")]);
  if (ecart(v.origine, attendue) || ecart(v.x, vecteur([1, 0, 0])) || ecart(v.y, vecteur([0, 1, 0])) || ecart(v.z, vecteur([0, 0, 1])))
    throw new Refus("placement-non-interpretable", "Le placement du volume Studio ne concorde pas avec le corps IFC.");
  const sens = solide.type === "prism" ? directionUnitaire(solide) : { x: 0, y: 0, z: 1 };
  if (Math.abs(v.longueur - height) > TOL_IDENTITE_IFC_M || ecart(v.sens, [sens.x, sens.y, sens.z])
      || v.profil.length !== profil.length || v.profil.some((p, i) => ecart([p.x, p.y], [profil[i]!.x, profil[i]!.y])))
    throw new Refus("dimensions-non-interpretables", "Les dimensions du volume Studio ne concordent pas avec le corps IFC.");
  return solide;
}

// ——— Interprétation ———

interface Corps {
  /** Contour du profil dans le repère du fichier (mètres, après transformation déclarée), sommets distincts. */
  anneau: StudioPoint[];
  /** Vides du profil, même repère ; seulement quand l'appelant les a demandés. */
  vides?: StudioPoint[][];
  /** Sommets répétés à la suite dans le contour du fichier, lus une seule fois. */
  repetes: number;
  /** Le profil est un rectangle (`IfcRectangleProfileDef` ou contour de 4 sommets à angles droits). */
  base: number;
  hauteur: number;
}

/** Volume libre : origine et axes absolus (transformation déclarée appliquée), profil et sens dans ce repère, longueur (m). */
interface VolumeLu { origine: V3; x: V3; y: V3; z: V3; profil: StudioPoint[]; sens: V3; longueur: number }

/** Extrusion horizontale : sommets du profil de départ, direction unitaire et longueur (mètres, transformation déclarée appliquée). */
interface CorpsHorizontal { profil: V3[]; direction: V3; longueur: number }

/** Extrusion d'une section ronde, en I ou à contour : repère absolu (transformation déclarée appliquée) et profil dans ce repère. */
interface Barre {
  o: V3; x: V3; y: V3; z: V3;
  longueur: number;
  /** Milieu du profil. */
  centre: StudioPoint;
  profil: { type: "round"; diametre: number } | { type: "contour"; points: StudioPoint[] }
    | { type: "i"; largeur: number; hauteur: number; tourne: boolean; web: number; flange: number };
}

class Lecture {
  /** Sommets répétés de la dernière courbe lue. */
  private repetes = 0;
  readonly f: StepFichier;
  readonly facteur: number;
  readonly declaree: StudioTransformationDeclaree | null;
  private placements = new Map<number, T3>();
  constructor(f: StepFichier, facteur: number, declaree: StudioTransformationDeclaree | null) {
    this.f = f;
    this.facteur = facteur;
    this.declaree = declaree;
  }
  ent(v: StepValeur): Ent | null {
    return v.t === "ref" ? this.f.entites.get(v.n) ?? null : null;
  }
  point(v: StepValeur): V3 {
    const e = this.ent(v);
    if (!e || e.type !== "IFCCARTESIANPOINT") throw new Refus("representation-non-interpretable", "IfcCartesianPoint");
    const c = (listeDe(attr(e, 0)) ?? []).map(nombreDe);
    if (c.length < 2 || c.length > 3 || c.some((x) => x === null)) throw new Refus("representation-non-interpretable", "IfcCartesianPoint");
    return [c[0]! * this.facteur, c[1]! * this.facteur, (c[2] ?? 0) * this.facteur];
  }
  direction(v: StepValeur, defaut: V3): V3 {
    if (v.t === "null") return defaut;
    const e = this.ent(v);
    if (!e || e.type !== "IFCDIRECTION") throw new Refus("placement-non-interpretable", "IfcDirection");
    const c = (listeDe(attr(e, 0)) ?? []).map(nombreDe);
    if (c.length < 2 || c.length > 3 || c.some((x) => x === null)) throw new Refus("placement-non-interpretable", "IfcDirection");
    const u = unitaire([c[0]!, c[1]!, c[2] ?? 0]);
    if (!u) throw new Refus("placement-non-interpretable", "IfcDirection");
    return u;
  }
  /** `IfcAxis2Placement3D` (ou 2D, dans le plan) → transformation rigide. */
  axes(v: StepValeur): T3 {
    if (v.t === "null") return IDENTITE;
    const e = this.ent(v);
    if (!e) throw new Refus("placement-non-interpretable");
    if (e.type === "IFCAXIS2PLACEMENT2D") {
      const o = this.point(attr(e, 0));
      const x = this.direction(attr(e, 1), [1, 0, 0]);
      const xx = unitaire([x[0], x[1], 0]);
      if (!xx) throw new Refus("placement-non-interpretable", "IfcAxis2Placement2D");
      return { x: xx, y: [-xx[1], xx[0], 0], z: [0, 0, 1], o: [o[0], o[1], 0] };
    }
    if (e.type !== "IFCAXIS2PLACEMENT3D") throw new Refus("placement-non-interpretable", nomIfc(e.type));
    const o = this.point(attr(e, 0));
    const z = this.direction(attr(e, 1), [0, 0, 1]);
    const ref = this.direction(attr(e, 2), [1, 0, 0]);
    // X = projection de RefDirection sur le plan normal à Z (ISO 10303-42).
    const d = scal(ref, z);
    const x = unitaire([ref[0] - d * z[0], ref[1] - d * z[1], ref[2] - d * z[2]]);
    if (!x) throw new Refus("placement-non-interpretable", "IfcAxis2Placement3D");
    return { x, y: croix(z, x), z, o };
  }
  /** Placement absolu d'un `IfcLocalPlacement` (chaîne `PlacementRelTo` sans cycle). */
  placement(v: StepValeur, chemin: Set<number> = new Set()): T3 {
    if (v.t === "null") return IDENTITE;
    if (v.t !== "ref") throw new Refus("placement-non-interpretable");
    const deja = this.placements.get(v.n);
    if (deja) return deja;
    const e = this.ent(v);
    if (!e) throw new Refus("placement-non-interpretable");
    if (e.type !== "IFCLOCALPLACEMENT") throw new Refus("placement-non-interpretable", nomIfc(e.type));
    if (chemin.has(v.n)) throw new Refus("placement-non-interpretable", "PlacementRelTo");
    chemin.add(v.n);
    const parent = this.placement(attr(e, 0), chemin);
    const t = composer(parent, this.axes(attr(e, 1)));
    this.placements.set(v.n, t);
    return t;
  }
  /** Point du fichier (m) → repère local après transformation déclarée. */
  monde(p: V3): V3 {
    const t = this.declaree;
    if (!t) return p;
    const c = Math.cos(t.rotation), s = Math.sin(t.rotation);
    return [c * p[0] - s * p[1] + t.dx, s * p[0] + c * p[1] + t.dy, p[2] + t.dz];
  }
  /**
   * Contour 2D d'un profil (repère du profil), sommets distincts, sens quelconque. Un profil à vides n'est lu que si
   * l'appelant reprend aussi ses vides (`percable`), sinon il est refusé : un vide n'est jamais perdu en silence.
   */
  profil(v: StepValeur, percable = false): StudioPoint[] {
    const e = this.ent(v);
    if (!e) throw new Refus("representation-non-interpretable");
    if (e.type === "IFCRECTANGLEPROFILEDEF") {
      const t = this.axes(attr(e, 2));
      const X = nombreDe(attr(e, 3)), Y = nombreDe(attr(e, 4));
      if (X === null || Y === null || !(X > 0) || !(Y > 0)) throw new Refus("dimensions-non-interpretables", "IfcRectangleProfileDef");
      const hx = (X * this.facteur) / 2, hy = (Y * this.facteur) / 2;
      return ([[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]] as const).map(([a, b]) => { const q = appliquer(t, [a, b, 0]); return { x: q[0], y: q[1] }; });
    }
    if (e.type === "IFCARBITRARYCLOSEDPROFILEDEF" || (percable && e.type === "IFCARBITRARYPROFILEDEFWITHVOIDS")) return this.courbe(attr(e, 2), nomIfc(e.type));
    throw new Refus("representation-non-interpretable", nomIfc(e.type));
  }
  /** Courbe fermée d'un profil arbitraire : segments droits seulement, sommets distincts. */
  private courbe(v: StepValeur, profil: string): StudioPoint[] {
    const c = this.ent(v);
    if (!c) throw new Refus("representation-non-interpretable", profil);
    let pts: StudioPoint[];
    if (c.type === "IFCPOLYLINE") {
      pts = (listeDe(attr(c, 0)) ?? []).map((x) => { const q = this.point(x); return { x: q[0], y: q[1] }; });
    } else if (c.type === "IFCINDEXEDPOLYCURVE") {
      const liste = this.ent(attr(c, 0));
      if (!liste || liste.type !== "IFCCARTESIANPOINTLIST2D") throw new Refus("representation-non-interpretable", nomIfc(liste?.type ?? "IFCINDEXEDPOLYCURVE"));
      const coords = (listeDe(attr(liste, 0)) ?? []).map((x) => (listeDe(x) ?? []).map(nombreDe));
      if (coords.some((q) => q.length !== 2 || q.some((x) => x === null))) throw new Refus("representation-non-interpretable", "IfcCartesianPointList2D");
      const tous = coords.map((q) => ({ x: q[0]! * this.facteur, y: q[1]! * this.facteur }));
      const segments = attr(c, 1);
      if (segments.t === "null") pts = tous;
      else {
        // Segments droits seulement (`IfcLineIndex`) ; un arc (`IfcArcIndex`) n'est pas lu.
        pts = [];
        let rang: number | null = null;
        for (const sgt of listeDe(segments) ?? []) {
          if (sgt.t !== "typed" || sgt.type !== "IFCLINEINDEX") throw new Refus("representation-non-interpretable", sgt.t === "typed" ? sgt.type : "IfcIndexedPolyCurve");
          const idx = (listeDe(sgt.v[0] ?? { t: "null" }) ?? sgt.v).map(nombreDe);
          for (const k of idx) {
            const p = k === null ? undefined : tous[k - 1];
            if (!p) throw new Refus("representation-non-interpretable", "IfcLineIndex");
            // Deux segments qui se suivent citent le même point : il n'est pas répété pour autant.
            if (k !== rang) pts.push(p);
            rang = k;
          }
        }
      }
    } else throw new Refus("representation-non-interpretable", nomIfc(c.type));
    const sans: StudioPoint[] = [];
    for (const p of pts) { const d = sans[sans.length - 1]; if (!d || Math.hypot(d.x - p.x, d.y - p.y) > EPS) sans.push(p); else this.repetes++; }
    if (sans.length > 1 && Math.hypot(sans[0]!.x - sans[sans.length - 1]!.x, sans[0]!.y - sans[sans.length - 1]!.y) <= EPS) sans.pop();
    if (sans.length < 3) throw new Refus("dimensions-non-interpretables", "OuterCurve");
    return sans;
  }
  /** Anneaux intérieurs d'un `IfcArbitraryProfileDefWithVoids` (repère du profil) ; aucun pour un autre profil. */
  private vides(v: StepValeur): StudioPoint[][] {
    const e = this.ent(v);
    return e?.type === "IFCARBITRARYPROFILEDEFWITHVOIDS" ? (listeDe(attr(e, 3)) ?? []).map((x) => this.courbe(x, nomIfc(e.type))) : [];
  }
  /** Extrusion unique de la représentation `Body` d'un produit, avec son repère absolu. */
  private extrusion(produit: Ent, placement: T3): { item: Ent; pos: T3 } {
    const forme = this.ent(attr(produit, 6));
    if (!forme) throw new Refus("representation-non-interpretable", "Representation");
    const reps = (listeDe(attr(forme, 2)) ?? []).map((r) => this.ent(r)).filter((r): r is Ent => r?.type === "IFCSHAPEREPRESENTATION");
    const body = reps.find((r) => texteDe(attr(r, 1))?.toUpperCase() === "BODY") ?? reps.find((r) => /SWEPTSOLID/i.test(texteDe(attr(r, 2)) ?? ""));
    if (!body) throw new Refus("representation-non-interpretable", reps.length ? "RepresentationIdentifier" : "Representation");
    const items = (listeDe(attr(body, 3)) ?? []).map((x) => this.ent(x));
    if (items.length !== 1 || !items[0]) throw new Refus("representation-non-interpretable", "Items");
    const item = items[0];
    if (item.type !== "IFCEXTRUDEDAREASOLID") throw new Refus("representation-non-interpretable", nomIfc(item.type));
    return { item, pos: composer(placement, this.axes(attr(item, 1))) };
  }
  /** Extrusion horizontale d'un profil sans vide (poutre) ; toute autre direction est refusée. */
  corpsHorizontal(produit: Ent, placement: T3): CorpsHorizontal {
    const { item, pos } = this.extrusion(produit, placement);
    const dir = tourner(pos, this.direction(attr(item, 2), [0, 0, 1]));
    if (Math.abs(dir[2]) > EPS) throw new Refus("representation-non-interpretable", "ExtrudedDirection");
    const depth = nombreDe(attr(item, 3));
    if (depth === null || !(depth > 0)) throw new Refus("dimensions-non-interpretables", "Depth");
    const o = this.monde([0, 0, 0]), d = this.monde(dir);
    return { profil: this.profil(attr(item, 0)).map((p) => this.monde(appliquer(pos, [p.x, p.y, 0]))),
      direction: [d[0] - o[0], d[1] - o[1], 0], longueur: nano(depth * this.facteur) };
  }
  /** Extrusion d'un volume libre de Studio, dans son propre repère : placement quelconque, profil local, sens et longueur. */
  volume(produit: Ent, placement: T3): VolumeLu {
    const { item, pos } = this.extrusion(produit, placement);
    const depth = nombreDe(attr(item, 3));
    if (depth === null || !(depth > 0)) throw new Refus("dimensions-non-interpretables", "Depth");
    const o = this.monde([0, 0, 0]), axe = (v: V3): V3 => { const q = this.monde(v); return [q[0] - o[0], q[1] - o[1], q[2] - o[2]]; };
    return { origine: this.monde(pos.o), x: axe(pos.x), y: axe(pos.y), z: axe(pos.z), profil: this.profil(attr(item, 0)), sens: this.direction(attr(item, 2), [0, 0, 1]), longueur: nano(depth * this.facteur) };
  }
  /** Extrusion droite d'une section saisie dans Studio (poteau ou poutre), profil lu tel quel. */
  barre(produit: Ent, placement: T3): Barre {
    const { item, pos } = this.extrusion(produit, placement);
    const dir = this.direction(attr(item, 2), [0, 0, 1]);
    if (Math.abs(dir[0]) > EPS || Math.abs(dir[1]) > EPS || !(dir[2] > 0)) throw new Refus("representation-non-interpretable", "ExtrudedDirection");
    const e = this.ent(attr(item, 0));
    if (!e) throw new Refus("representation-non-interpretable", "SweptArea");
    const mesure = (de: Ent, k: number, quoi: string) => { const v = nombreDe(attr(de, k)); if (v === null || !(v > 0)) throw new Refus("dimensions-non-interpretables", quoi); return v * this.facteur; };
    const o = this.monde([0, 0, 0]), axe = (v: V3): V3 => { const q = this.monde(v); return [q[0] - o[0], q[1] - o[1], q[2] - o[2]]; };
    const commun = { o: this.monde(pos.o), x: axe(pos.x), y: axe(pos.y), z: axe(pos.z), longueur: mesure(item, 3, "Depth") };
    if (e.type === "IFCARBITRARYCLOSEDPROFILEDEF") {
      const points = this.courbe(attr(e, 2), nomIfc(e.type)), x = points.map((q) => q.x), y = points.map((q) => q.y);
      return { ...commun, centre: { x: (Math.min(...x) + Math.max(...x)) / 2, y: (Math.min(...y) + Math.max(...y)) / 2 }, profil: { type: "contour", points } };
    }
    if (e.type !== "IFCCIRCLEPROFILEDEF" && e.type !== "IFCISHAPEPROFILEDEF") throw new Refus("representation-non-interpretable", nomIfc(e.type));
    const t = this.axes(attr(e, 2)), centre = { x: t.o[0], y: t.o[1] }, cote = (k: number) => mesure(e, k, nomIfc(e.type));
    if (e.type === "IFCCIRCLEPROFILEDEF") return { ...commun, centre, profil: { type: "round", diametre: 2 * cote(3) } };
    // Le profil suit l'un des deux axes de l'extrusion : `tourne`, sa largeur est selon y.
    const tourne = Math.abs(t.x[0]) < EPS;
    if (!tourne && Math.abs(t.x[1]) >= EPS) throw new Refus("placement-non-interpretable", "IfcAxis2Placement2D");
    // Congés et pentes d'aile : Studio n'en écrit pas ; un profil qui en porte n'est pas le sien.
    if ([7, 8, 9].some((k) => (nombreDe(attr(e, k)) ?? 0) !== 0)) throw new Refus("representation-non-interpretable", nomIfc(e.type));
    return { ...commun, centre, profil: { type: "i", largeur: cote(3), hauteur: cote(4), tourne, web: cote(5), flange: cote(6) } };
  }
  /** Représentation `Body` d'un produit : une extrusion verticale unique → contour en plan, base et hauteur. */
  corps(produit: Ent, placement: T3, percable = false): Corps {
    const { item, pos } = this.extrusion(produit, placement);
    const sens = vertical(pos);
    if (sens === 0) throw new Refus("placement-non-interpretable", "Position");
    const dir = tourner(pos, this.direction(attr(item, 2), [0, 0, 1]));
    if (Math.abs(dir[0]) > EPS || Math.abs(dir[1]) > EPS) throw new Refus("representation-non-interpretable", "ExtrudedDirection");
    const depth = nombreDe(attr(item, 3));
    if (depth === null || !(depth > 0)) throw new Refus("dimensions-non-interpretables", "Depth");
    const h = depth * this.facteur;
    this.repetes = 0;
    const profil = this.profil(attr(item, 0), percable), repetes = this.repetes;
    const enMonde = (anneau: readonly StudioPoint[]) => anneau.map((p) => this.monde(appliquer(pos, [p.x, p.y, 0])));
    const enPlan = (points: readonly V3[]) => points.map((q) => ({ x: nano(q[0]), y: nano(q[1]) }));
    const pts = enMonde(profil);
    const vides = percable ? this.vides(attr(item, 0)).map((a) => enPlan(enMonde(a))) : [];
    const z = pts[0]![2];
    return { anneau: enPlan(pts), ...(vides.length ? { vides } : {}), repetes, base: nano(dir[2] > 0 ? z : z - h), hauteur: nano(h) };
  }
  /** Axe `Axis` (IfcPolyline de deux points) du produit, en plan, s'il existe. */
  axe(produit: Ent, placement: T3): [StudioPoint, StudioPoint] | null {
    const forme = this.ent(attr(produit, 6));
    if (!forme) return null;
    for (const r of listeDe(attr(forme, 2)) ?? []) {
      const rep = this.ent(r);
      if (rep?.type !== "IFCSHAPEREPRESENTATION" || texteDe(attr(rep, 1))?.toUpperCase() !== "AXIS") continue;
      const items = (listeDe(attr(rep, 3)) ?? []).map((x) => this.ent(x));
      const poly = items.length === 1 ? items[0] : null;
      if (poly?.type !== "IFCPOLYLINE") return null;
      const pts = listeDe(attr(poly, 0)) ?? [];
      if (pts.length !== 2) return null;
      try {
        const [a, b] = pts.map((p) => this.monde(appliquer(placement, this.point(p))));
        return [{ x: a![0], y: a![1] }, { x: b![0], y: b![1] }];
      } catch { return null; }
    }
    return null;
  }
}

type UniteLue = { nom: string; facteur: number };

/**
 * Unité de longueur du projet : **toutes** celles de l'`IfcUnitAssignment` sont lues. Une déclaration illisible, ou deux
 * unités de facteurs différents, laissent la longueur non évaluée : aucune n'est choisie à la place de l'auteur. La même
 * unité répétée est acceptée.
 */
function uniteLongueur(f: StepFichier): { unite: UniteLue } | { motif: StudioMotifUniteIfc; contradictoires?: UniteLue[] } {
  const projet = [...f.entites.values()].find((e) => e.type === "IFCPROJECT");
  const ua = projet && attr(projet, 8);
  const assign = ua?.t === "ref" ? f.entites.get(ua.n) : undefined;
  if (!assign || assign.type !== "IFCUNITASSIGNMENT") return { motif: "absente" };
  const PREFIXES: Record<string, number> = { EXA: 1e18, PETA: 1e15, TERA: 1e12, GIGA: 1e9, MEGA: 1e6, KILO: 1e3, HECTO: 1e2, DECA: 1e1, DECI: 1e-1, CENTI: 1e-2, MILLI: 1e-3, MICRO: 1e-6, NANO: 1e-9, PICO: 1e-12, FEMTO: 1e-15, ATTO: 1e-18 };
  const estLongueur = (e: StepEntite) => { const type = attr(e, 1); return type.t === "enum" && type.v === "LENGTHUNIT"; };
  const si = (e: StepEntite | undefined): UniteLue | null => {
    if (!e || e.type !== "IFCSIUNIT" || !estLongueur(e)) return null;
    const prefixe = attr(e, 2), nom = attr(e, 3);
    if (nom.t !== "enum" || nom.v !== "METRE") return null;
    if (prefixe.t === "null") return { nom: "METRE", facteur: 1 };
    if (prefixe.t !== "enum" || !(prefixe.v in PREFIXES)) return null;
    return { nom: `${prefixe.v} METRE`, facteur: PREFIXES[prefixe.v]! };
  };
  const convertie = (e: StepEntite): UniteLue | null => {
    if (e.type !== "IFCCONVERSIONBASEDUNIT") return null;
    const ref = attr(e, 3), mesure = ref.t === "ref" ? f.entites.get(ref.n) : undefined;
    if (!mesure || mesure.type !== "IFCMEASUREWITHUNIT") return null;
    const valeur = nombreDe(attr(mesure, 0)), refBase = attr(mesure, 1);
    const base = refBase.t === "ref" ? si(f.entites.get(refBase.n)) : null;
    if (valeur === null || !(valeur > 0) || !base) return null;
    return { nom: texteDe(attr(e, 2)) ?? "IfcConversionBasedUnit", facteur: valeur * base.facteur };
  };
  const lues: UniteLue[] = [];
  for (const u of listeDe(attr(assign, 0)) ?? []) {
    const e = u.t === "ref" ? f.entites.get(u.n) : undefined;
    if (!e || !estLongueur(e)) continue;
    const lue = si(e) ?? convertie(e);
    if (!lue) return { motif: "illisible" };
    // Écart relatif de l'arrondi d'écriture, pas une valeur métier : le pied et le pied d'arpentage restent distincts.
    if (!lues.some((x) => Math.abs(x.facteur - lue.facteur) <= 1e-9 * x.facteur)) lues.push(lue);
  }
  const [unite] = lues;
  if (!unite) return { motif: "absente" };
  return lues.length > 1 ? { motif: "contradictoire", contradictoires: lues } : { unite };
}

/** Produits : entités à GlobalId, placement (ou `$`) et représentation (ou `$`) — tout sauf le projet et les relations. */
function estProduit(f: StepFichier, e: Ent): boolean {
  if (!e.type.startsWith("IFC") || e.type.startsWith("IFCREL") || e.type === "IFCPROJECT" || e.attrs.length < 7) return false;
  const gid = attr(e, 0), pl = attr(e, 5), rep = attr(e, 6);
  if (gid.t !== "str" || !/^[0-9A-Za-z_$]{22}$/.test(gid.v)) return false;
  const de = (v: StepValeur) => (v.t === "ref" ? f.entites.get(v.n)?.type : v.t === "null" ? "$" : undefined);
  return ["$", "IFCLOCALPLACEMENT", "IFCGRIDPLACEMENT", "IFCLINEARPLACEMENT"].includes(de(pl) ?? "") && ["$", "IFCPRODUCTDEFINITIONSHAPE"].includes(de(rep) ?? "");
}

function rectangleAxe(ring: StudioPoint[]): { a: StudioPoint; b: StudioPoint; epaisseur: number } | null {
  if (ring.length !== 4) return null;
  const [p0, p1, p2, p3] = ring as [StudioPoint, StudioPoint, StudioPoint, StudioPoint];
  const v = (p: StudioPoint, q: StudioPoint) => ({ x: q.x - p.x, y: q.y - p.y });
  const l = (u: StudioPoint) => Math.hypot(u.x, u.y);
  const a = v(p0, p1), b = v(p1, p2), c = v(p2, p3), d = v(p3, p0);
  // Tolérance du nanomètre d'écriture des coordonnées (pas une valeur métier) : longueurs et orthogonalité.
  const La = l(a), Lb = l(b), tol = 1e-8 * Math.max(1, La + Lb);
  if (!(La > 0 && Lb > 0) || Math.abs(La - l(c)) > tol || Math.abs(Lb - l(d)) > tol) return null;
  if (Math.abs(a.x * b.x + a.y * b.y) > tol * Math.max(La, Lb) || Math.abs(b.x * c.x + b.y * c.y) > tol * Math.max(La, Lb)) return null;
  const mid = (p: StudioPoint, q: StudioPoint) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
  return La >= Lb ? { a: mid(p0, p3), b: mid(p1, p2), epaisseur: Lb } : { a: mid(p0, p1), b: mid(p3, p2), epaisseur: La };
}

const cleNom = (s: string) => s.toLocaleUpperCase("en-US");

/**
 * Lit un IFC (STEP physique) et rend les commandes Studio qui l'ajoutent au document, avec le rapport d'import et de
 * pertes. Lève `StudioValidationError` pour un fichier illisible, trop grand, d'un schéma non pris en charge, un calque
 * cible verrouillé, ou un document qui dépasserait `STUDIO_LIMITS` (refus, jamais de troncature).
 */
export function lireIfcStudio(texte: string, options: StudioIfcOptions = {}): StudioIfcResultat {
  const doc = options.document ? validateStudioDocument(options.document) : null;
  const declaree = options.transformation ? validerTransformation(options.transformation) : null;
  const f = lireStep(texte);
  if (f.schemas.length > 1) fail("ifc.schema", `en-tête IFC ambigu, plusieurs schémas déclarés : ${f.schemas.map((x) => x.slice(0, 64)).join(", ")}`);
  const schema = f.schemas[0] ?? "";
  if (!STUDIO_IFC_SCHEMAS_LUS.includes(schema)) fail("ifc.schema", `schéma IFC non pris en charge : ${schema || "absent"} (IFC2X3, IFC4, IFC4X3 lus)`);
  const longueur = uniteLongueur(f);
  const unite = "unite" in longueur ? longueur.unite : null;
  const pertes = new Map<string, StudioIfcPerte>();
  const perte = (type: string, motif?: StudioMotifPerteIfc, n = 1) => {
    const cle = `${type}|${motif ?? ""}`;
    const p = pertes.get(cle) ?? { type, ...(motif ? { motif } : {}), nombre: 0 };
    p.nombre += n;
    pertes.set(cle, p);
  };
  for (const e of f.entites.values()) if (PERTES[e.type]) perte(PERTES[e.type]!);
  const complexes = [...f.entites.values()].filter((e) => e.type === "(COMPLEXE)").length;
  if (complexes) perte("STEP", "instance-complexe", complexes);
  const rapport: StudioIfcRapport = {
    schema, unite: "unite" in longueur ? { origine: "fichier", nom: longueur.unite.nom, facteur: longueur.unite.facteur } : { origine: "inconnue", nom: null, facteur: null, ...longueur },
    transformation: declaree, entites: { murs: 0, ouvertures: 0, portes: 0, fenetres: 0, dalles: 0, poteaux: 0, poutres: 0, prismes: 0, boites: 0, total: 0 }, niveaux: 0,
    nonNatifs: [], nonNatifsTotal: 0, pertes: [], calques: [], bornes: null,
  };
  const trier = (m: Map<string, number>) => [...m].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([type, nombre]) => ({ type, nombre }));
  const pertesTriees = () => [...pertes].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, p]) => p);
  if (!unite) {
    rapport.pertes = pertesTriees();
    return { statut: "unite-inconnue", commandes: [], rapport };
  }
  const L = new Lecture(f, unite.facteur, declaree);
  const ents = [...f.entites.values()];
  const parType = (t: string) => ents.filter((e) => e.type === t);
  const refN = (v: StepValeur) => (v.t === "ref" ? v.n : null);

  // Relations : contenance par niveau, agrégations, vides et remplissages.
  const niveauDe = new Map<number, number>();
  for (const r of parType("IFCRELCONTAINEDINSPATIALSTRUCTURE")) {
    const s = refN(attr(r, 5));
    if (s === null) continue;
    for (const x of listeDe(attr(r, 4)) ?? []) { const n = refN(x); if (n !== null) niveauDe.set(n, s); }
  }
  const parentDe = new Map<number, number>();
  for (const r of parType("IFCRELAGGREGATES")) {
    const p = refN(attr(r, 4));
    if (p === null) continue;
    for (const x of listeDe(attr(r, 5)) ?? []) { const n = refN(x); if (n !== null) parentDe.set(n, p); }
  }
  const hoteDe = new Map<number, number>(); // ouverture → élément hôte
  for (const r of parType("IFCRELVOIDSELEMENT")) { const h = refN(attr(r, 4)), o = refN(attr(r, 5)); if (h !== null && o !== null) hoteDe.set(o, h); }
  const remplissageDe = new Map<number, number>(); // ouverture → remplissage
  const ouvertureDe = new Map<number, number>(); // remplissage → ouverture
  for (const r of parType("IFCRELFILLSELEMENT")) { const o = refN(attr(r, 4)), x = refN(attr(r, 5)); if (o !== null && x !== null) { remplissageDe.set(o, x); ouvertureDe.set(x, o); } }

  const niveaux = parType("IFCBUILDINGSTOREY");
  rapport.niveaux = niveaux.length;
  const estNiveau = new Set(niveaux.map((n) => n.n));
  /** Niveau d'un produit : contenance directe, sinon celle de son parent (agrégation), de son hôte ou de son ouverture. */
  const niveau = (n: number, vus = new Set<number>()): number | null => {
    if (vus.has(n)) return null;
    vus.add(n);
    if (estNiveau.has(n)) return n;
    const s = niveauDe.get(n);
    if (s !== undefined) return estNiveau.has(s) ? s : niveau(s, vus);
    const p = parentDe.get(n) ?? hoteDe.get(n) ?? ouvertureDe.get(n);
    return p === undefined ? null : niveau(p, vus);
  };

  // Identifiants : `ifc-<GlobalId>`, suffixés si déjà pris.
  const pris = new Set<string>([
    ...(doc?.objects ?? []).map((o) => o.id), ...(doc?.dimensions ?? []).map((d) => d.id), ...(doc?.solides ?? []).map((s) => s.id),
    ...(doc?.annotations ?? []).map((a) => a.id), ...(doc?.architecture ?? []).map((a) => a.id), ...(doc?.nonNatifs ?? []).map((n) => n.id),
    ...(doc?.layers ?? []).map((l) => l.id),
  ]);
  const prisNatifs = new Set(pris);
  for (const collection of [doc?.exacts, doc?.surfaces, doc?.subdivisions, doc?.niveaux, doc?.composants, doc?.occurrences,
    doc?.graphismes, doc?.cotesFaces, doc?.blocs, doc?.insertions]) {
    for (const o of collection ?? []) prisNatifs.add(o.id);
  }
  for (const exact of doc?.exacts ?? []) for (const id of studioIdsOperandes(exact)) prisNatifs.add(id);
  const preuves = lirePreuvesIfcStudio(f, prisNatifs, unite.facteur, doc ?? undefined);
  for (const id of preuves.reserves) pris.add(id);
  const ids = new Map<number, string>();
  // Chaque prisme émet aussi un IfcPropertySet et son lien. Leurs clés peuvent
  // être des StudioId déjà présents ou attestés plus loin dans le même fichier.
  // Il en va de même des murs et des baies convertis (non natifs) : mêmes clés que leurs homologues natifs.
  type Destination = "prisme" | "mur" | { baie: string | undefined };
  const clesDe = (id: string, destination: Destination): string[] => {
    if (destination === "prisme") return [id, "pset|solid|" + id, "rel-pset|solid|" + id];
    if (destination === "mur") return [id, "pset|wall|" + id, "rel-pset|wall|" + id];
    const genre = destination.baie;
    return [id, "pset|opening|" + id, "rel-pset|opening|" + id, "rel-voids|" + id,
      ...(genre === "porte" || genre === "fenetre" ? [genre + "|" + id, "rel-fills|" + id] : [])];
  };
  const idPour = (e: Ent, destination?: Destination): string => {
    const deja = ids.get(e.n);
    if (deja) return deja;
    const g = texteDe(attr(e, 0));
    const base = g ? `ifc-${g}` : `ifc-${e.n}`;
    let id = base;
    if (destination !== undefined) {
      const occupee = (cle: string) => pris.has(cle) || prisNatifs.has(cle);
      for (let k = 2; clesDe(id, destination).some(occupee); k++) id = `${base}-${k}`;
      for (const cle of clesDe(id, destination)) pris.add(cle);
    } else {
      for (let k = 2; pris.has(id); k++) id = `${base}-${k}`;
      pris.add(id);
    }
    ids.set(e.n, id);
    return id;
  };

  const produits = ents.filter((e) => estProduit(f, e));
  const murs: { e: Ent; mur: StudioWall }[] = [];
  const murDe = new Map<number, StudioWall>();
  const ouvertures: { mur: StudioWall; o: StudioOpening; niveau: number | null }[] = [];
  const dalles: { dalle: StudioSlab; niveau: number | null }[] = [];
  const structure: { element: StudioColumn | StudioBeam; niveau: number | null }[] = [];
  const volumes: { s: StudioSolid; niveau: number | null }[] = [];
  const prismes: { s: StudioProfilePrism; niveau: number | null }[] = [];
  const nonNatifs: { n: Omit<StudioNonNatif, "layerId">; niveau: number | null }[] = [];
  const consommes = new Set<number>();
  const conservesNonNatifs = new Set<number>();
  const conserver = (e: Ent, refus: Refus, empreinte?: StudioPoint[]) => {
    if (conservesNonNatifs.has(e.n)) return;
    conservesNonNatifs.add(e.n);
    const nom = texteDe(attr(e, 2));
    const gid = texteDe(attr(e, 0));
    const n: Omit<StudioNonNatif, "layerId"> = {
      id: idPour(e), type: "non-native",
      origine: { format: "ifc", entite: nomIfc(e.type).slice(0, 64), ...(gid ? { identifiant: gid } : {}), ...(nom ? { nom: nom.slice(0, 200) } : {}) },
      raison: refus.raison, ...(refus.detail ? { detail: refus.detail.slice(0, 200) } : {}),
      ...(empreinte && empreinte.length >= 3 && empreinte.length <= 1024 ? { empreinte } : {}),
    };
    nonNatifs.push({ n: validerNonNatif(n, "ifc.nonNatif") as Omit<StudioNonNatif, "layerId">, niveau: niveau(e.n) });
    consommes.add(e.n);
  };
  const empreinteDe = (e: Ent): StudioPoint[] | undefined => {
    try { return L.corps(e, L.placement(attr(e, 5))).anneau; } catch { return undefined; }
  };

  // 1. Murs.
  for (const e of produits.filter((x) => x.type === "IFCWALL" || x.type === "IFCWALLSTANDARDCASE")) {
    try {
      const preuve = preuves.lire(e);
      if (preuve.etat === "refus") throw new Refus("representation-non-interpretable", preuve.motif);
      const pl = L.placement(attr(e, 5));
      const c = L.corps(e, pl);
      const r = rectangleAxe(c.anneau);
      if (!r) {
        if (preuve.etat === "native") throw new Refus("representation-non-interpretable", "Le corps du mur ne prouve pas une géométrie native Studio.");
        prismes.push({ s: prisme(idPour(e, "prisme"), c), niveau: niveau(e.n) });
        perte(nomIfc(e.type), "prisme-libre");
        consommes.add(e.n);
        continue;
      }
      let axe: StudioPoint[] = [r.a, r.b], justification: StudioWall["justification"] = "center";
      const fichier = L.axe(e, pl);
      if (fichier) {
        // Axe du fichier parallèle au corps : il longe le milieu ou une face (justification), sinon il est ignoré.
        const d = { x: r.b.x - r.a.x, y: r.b.y - r.a.y }, l = Math.hypot(d.x, d.y);
        const u = { x: (fichier[1].x - fichier[0].x), y: (fichier[1].y - fichier[0].y) }, lu = Math.hypot(u.x, u.y);
        if (lu > 0 && Math.abs(d.x * u.y - d.y * u.x) / (l * lu) < 1e-8) {
          const sens = d.x * u.x + d.y * u.y > 0;
          const [a, b] = sens ? [r.a, r.b] : [r.b, r.a];
          const t = { x: (b.x - a.x) / l, y: (b.y - a.y) / l }, n = { x: -t.y, y: t.x };
          const off = (a.x - fichier[0].x) * n.x + (a.y - fichier[0].y) * n.y;
          const tol = 1e-8 * Math.max(1, l);
          const j = Math.abs(off) <= tol ? "center" : Math.abs(off - r.epaisseur / 2) <= tol ? "left" : Math.abs(off + r.epaisseur / 2) <= tol ? "right" : null;
          if (j) {
            justification = j;
            axe = [{ x: a.x - n.x * off, y: a.y - n.y * off }, { x: b.x - n.x * off, y: b.y - n.y * off }];
          } else perte(nomIfc(e.type), "axe-decale");
        }
      }
      const mur = validerMur({ id: preuve.etat === "native" ? preuve.id : idPour(e, "mur"), type: "wall", axis: axe.map((p) => ({ x: nano(p.x), y: nano(p.y) })), thickness: nano(r.epaisseur), height: c.hauteur, base: c.base, justification }, "ifc.mur");
      if (preuve.etat === "native") {
        if (preuve.etiquettes.get("Justification") !== mur.justification)
          throw new Refus("dimensions-non-interpretables", "La justification native Studio ne concorde pas avec le corps IFC.");
        const longueur = mur.axis.slice(1).reduce((a, p, i) => a + Math.hypot(p.x - mur.axis[i]!.x, p.y - mur.axis[i]!.y), 0);
        verifierLongueursStudio(preuve, { Thickness: mur.thickness, Height: mur.height, Base: mur.base, AxisLength: longueur }, declaree?.dz);
      }
      murs.push({ e, mur });
      murDe.set(e.n, mur);
      consommes.add(e.n);
    } catch (err) {
      if (err instanceof Refus) conserver(e, err);
      else if (err instanceof StudioValidationError) conserver(e, new Refus("dimensions-non-interpretables"), empreinteDe(e));
      else throw err;
    }
  }

  // 2. Ouvertures des murs importés (avec leur remplissage porte / fenêtre).
  const parMur = new Map<string, StudioOpening[]>();
  for (const e of produits.filter((x) => x.type === "IFCOPENINGELEMENT" || x.type === "IFCOPENINGSTANDARDCASE")) {
    const hote = hoteDe.get(e.n);
    const mur = hote === undefined ? undefined : murDe.get(hote);
    const remplissage = remplissageDe.get(e.n);
    const rempl = remplissage === undefined ? undefined : f.entites.get(remplissage);
    const cible = rempl ?? e;
    const preuve = preuves.lire(e);
    if (!mur) {
      const hoteIfc = hote === undefined ? undefined : f.entites.get(hote);
      const motif = preuve.etat === "native" ? preuves.verifierBaie(e, hoteIfc, preuve, rempl) : undefined;
      conserver(e, new Refus("hote-introuvable", motif ?? (hote === undefined ? "IfcRelVoidsElement" : nomIfc(hoteIfc?.type ?? ""))), empreinteDe(e));
      if (rempl && estProduit(f, rempl)) conserver(rempl, new Refus("hote-introuvable"), empreinteDe(e));
      continue;
    }
    const kind: StudioOpeningKind | undefined = rempl?.type === "IFCDOOR" || rempl?.type === "IFCDOORSTANDARDCASE" ? "porte" : rempl?.type === "IFCWINDOW" || rempl?.type === "IFCWINDOWSTANDARDCASE" ? "fenetre" : preuve.etat === "native" && preuve.etiquettes.get("DeclaredKind") === "baie" ? "baie" : undefined;
    try {
      if (preuve.etat === "refus") throw new Refus("representation-non-interpretable", preuve.motif);
      if (preuve.etat === "native") {
        const motif = preuves.verifierBaie(e, hote === undefined ? undefined : f.entites.get(hote), preuve, rempl);
        if (motif) throw new Refus("hote-introuvable", motif);
      }
      const c = L.corps(e, L.placement(attr(e, 5)));
      const a = mur.axis[0]!, b = mur.axis[1]!;
      const l = Math.hypot(b.x - a.x, b.y - a.y), t = { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
      const ts = c.anneau.map((p) => (p.x - a.x) * t.x + (p.y - a.y) * t.y);
      const tol = 1e-9 * Math.max(1, l);
      const debut = Math.min(...ts), fin = Math.max(...ts);
      const sill = c.base - mur.base;
      if (debut < -tol || sill < -tol) throw new Refus("dimensions-non-interpretables", "IfcRelVoidsElement");
      const o = validerOuverture({
        id: preuve.etat === "native" ? preuve.id : idPour(e, { baie: kind }), type: "opening", hostId: mur.id, position: nano(Math.max(0, debut)), width: nano(fin - Math.max(0, debut)),
        height: c.hauteur, sill: nano(Math.max(0, sill)), ...(kind ? { kind } : {}),
      }, "ifc.ouverture");
      if (preuve.etat === "native") {
        verifierLongueursStudio(preuve, { Position: o.position, Width: o.width, Height: o.height, Sill: o.sill });
        verifierEmpriseBaieStudio(c, mur, a, t, ts, debut, fin);
        if (rempl) verifierRemplissageStudio(L, e, rempl, f.entites.get(hote!)!, o);
      }
      const deja = parMur.get(mur.id) ?? [];
      try { controlerArchitecture([mur, ...deja, o], "ifc.ouverture"); }
      catch (err) { if (err instanceof StudioValidationError) throw new Refus("dimensions-non-interpretables", "IfcRelVoidsElement"); throw err; }
      deja.push(o);
      parMur.set(mur.id, deja);
      ouvertures.push({ mur, o, niveau: niveau(e.n) });
      consommes.add(e.n);
      if (rempl) {
        consommes.add(rempl.n);
        if (!kind) conserver(rempl, new Refus("type-sans-equivalent", "IfcRelFillsElement"), empreinteDe(rempl));
        else if (attr(rempl, 6).t !== "null") perte(nomIfc(rempl.type), "remplissage-non-repris");
      }
      if (kind === "porte") rapport.entites.portes++;
      if (kind === "fenetre") rapport.entites.fenetres++;
    } catch (err) {
      if (!(err instanceof Refus) && !(err instanceof StudioValidationError)) throw err;
      const refus = err instanceof Refus ? err : new Refus("dimensions-non-interpretables");
      conserver(e, refus, empreinteDe(e));
      if (rempl && cible !== e && estProduit(f, rempl)) conserver(rempl, refus, empreinteDe(e));
    }
  }

  // Contour en anomalie dans le fichier : signalé, jamais corrigé (FA-106).
  const contoursDalles: NonNullable<StudioIfcRapport["contoursDalles"]> = [];
  const controlerContour = (e: Ent, c: Corps) => {
    const a = anomaliesContourDalle(c.anneau, c.repetes);
    if (a) contoursDalles.push({ nom: texteDe(attr(e, 2)), ...a });
  };

  // 3. Dalles : attestées par Studio → dalles ; tierces → prismes libres.
  for (const e of produits.filter((x) => x.type === "IFCSLAB" || x.type === "IFCSLABSTANDARDCASE")) {
    try {
      const preuve = preuves.lire(e);
      if (preuve.etat === "refus") throw new Refus("representation-non-interpretable", preuve.motif);
      const c = L.corps(e, L.placement(attr(e, 5)), preuve.etat === "native");
      if (preuve.etat === "native") {
        dalles.push({ dalle: dalleStudio(c, preuve, declaree?.dz), niveau: niveau(e.n) });
        controlerContour(e, c);
        consommes.add(e.n);
        continue;
      }
      prismes.push({ s: prisme(idPour(e, "prisme"), c), niveau: niveau(e.n) });
      controlerContour(e, c);
      perte(nomIfc(e.type), "prisme-libre");
      consommes.add(e.n);
    } catch (err) {
      if (err instanceof Refus) conserver(e, err);
      else if (err instanceof StudioValidationError) conserver(e, new Refus("dimensions-non-interpretables"), empreinteDe(e));
      else throw err;
    }
  }
  if (contoursDalles.length) rapport.contoursDalles = contoursDalles;

  // 4. Poteaux et poutres attestés par Studio (FA-099) ; ceux d'un autre logiciel suivent le sort des autres produits.
  for (const e of produits) {
    const poteau = e.type === "IFCCOLUMN" || e.type === "IFCCOLUMNSTANDARDCASE";
    if (!poteau && e.type !== "IFCBEAM" && e.type !== "IFCBEAMSTANDARDCASE") continue;
    const preuve = preuves.lire(e);
    if (preuve.etat === "tiers") continue;
    try {
      if (preuve.etat === "refus") throw new Refus("representation-non-interpretable", preuve.motif);
      const pl = L.placement(attr(e, 5));
      // Une section saisie est nommée par l'export ; sans elle, l'élément est un rectangle.
      const element = preuve.etiquettes.has("SectionType")
        ? (poteau ? poteauSection : poutreSection)(L.barre(e, pl), preuve, declaree)
        : poteau ? poteauStudio(L.corps(e, pl), preuve, declaree) : poutreStudio(L.corpsHorizontal(e, pl), preuve, declaree);
      structure.push({ element, niveau: niveau(e.n) });
      consommes.add(e.n);
    } catch (err) {
      if (err instanceof Refus) conserver(e, err, empreinteDe(e));
      else if (err instanceof StudioValidationError) conserver(e, new Refus("dimensions-non-interpretables"), empreinteDe(e));
      else throw err;
    }
  }

  // 5. Volumes libres attestés par Studio ; tout autre proxy reste conservé non natif.
  for (const e of produits.filter((x) => x.type === "IFCBUILDINGELEMENTPROXY")) {
    const preuve = preuves.lire(e);
    if (preuve.etat === "tiers") continue;
    try {
      if (preuve.etat === "refus") throw new Refus("representation-non-interpretable", preuve.motif);
      volumes.push({ s: volumeStudio(L.volume(e, L.placement(attr(e, 5))), preuve, declaree), niveau: niveau(e.n) });
      if (preuve.etiquettes.has("SourceRelation")) perte(nomIfc(e.type), "lien-source");
      consommes.add(e.n);
    } catch (err) {
      if (err instanceof Refus) conserver(e, err, empreinteDe(e));
      else if (err instanceof StudioValidationError) conserver(e, new Refus("dimensions-non-interpretables"), empreinteDe(e));
      else throw err;
    }
  }

  // 6. Tout autre produit (hors structure spatiale) : conservé non natif.
  const SPATIAL = new Set(["IFCSITE", "IFCBUILDING", "IFCBUILDINGSTOREY"]);
  for (const e of produits) {
    if (consommes.has(e.n) || SPATIAL.has(e.type)) continue;
    // Porte ou fenêtre hors de toute ouverture : pas d'hôte.
    if ((e.type === "IFCDOOR" || e.type === "IFCWINDOW") && !ouvertureDe.has(e.n)) { conserver(e, new Refus("hote-introuvable", "IfcRelFillsElement"), empreinteDe(e)); continue; }
    // Type sans équivalent : la représentation non lisible est précisée (donnée), l'empreinte lisible conservée.
    let empreinte: StudioPoint[] | undefined, detail: string | undefined;
    if (attr(e, 6).t !== "null") {
      try { empreinte = L.corps(e, L.placement(attr(e, 5))).anneau; }
      catch (err) { if (err instanceof Refus) detail = err.detail; else if (!(err instanceof StudioValidationError)) throw err; }
    }
    conserver(e, new Refus("type-sans-equivalent", detail), empreinte);
  }

  // Calques : un par niveau qui reçoit au moins un élément ; nom du niveau (donnée), repris s'il existe déjà.
  const existants = doc?.layers ?? [];
  const objetsParNiveau = new Map<number | null, number>();
  for (const x of [...murs.map((m) => niveau(m.e.n)), ...ouvertures.map((o) => o.niveau), ...dalles.map((d) => d.niveau), ...structure.map((x) => x.niveau), ...volumes.map((v) => v.niveau), ...prismes.map((p) => p.niveau), ...nonNatifs.map((n) => n.niveau)]) {
    objetsParNiveau.set(x, (objetsParNiveau.get(x) ?? 0) + 1);
  }
  const calqueDe = new Map<number | null, string | undefined>();
  const creer: StudioLayer[] = [];
  let nCalque = 0;
  const nomsPris = new Set(existants.map((l) => cleNom(l.name)));
  for (const s of [null, ...niveaux.map((n) => n.n)]) {
    const objets = objetsParNiveau.get(s) ?? 0;
    if (!objets) continue;
    if (s === null) {
      if (existants.find((l) => l.id === STUDIO_DEFAULT_LAYER_ID)?.locked) fail("ifc.calques", "le calque implicite du document est verrouillé");
      rapport.calques.push({ nom: null, cible: "implicite", objets });
      calqueDe.set(null, undefined);
      continue;
    }
    const e = f.entites.get(s)!;
    const nom = (texteDe(attr(e, 2)) ?? texteDe(attr(e, 0)) ?? `#${s}`).trim().slice(0, STUDIO_LIMITS.layerName);
    const meme = existants.find((l) => l.id !== STUDIO_DEFAULT_LAYER_ID && cleNom(l.name) === cleNom(nom));
    if (meme) {
      if (meme.locked) fail("ifc.calques", `calque verrouillé dans le document : ${meme.name}`);
      rapport.calques.push({ nom, cible: "existant", id: meme.id, objets });
      calqueDe.set(s, meme.id);
      continue;
    }
    let nomStudio = nom;
    for (let k = 2; nomsPris.has(cleNom(nomStudio)); k++) nomStudio = `${nom.slice(0, STUDIO_LIMITS.layerName - ` (${k})`.length)} (${k})`;
    nomsPris.add(cleNom(nomStudio));
    let id: string;
    do id = `ifc-calque-${++nCalque}`; while (pris.has(id));
    pris.add(id);
    creer.push({ id, name: nomStudio, visible: true, locked: false });
    rapport.calques.push({ nom, cible: "cree", id, objets });
    calqueDe.set(s, id);
  }
  const avecCalque = <T extends object>(o: T, s: number | null): T => { const id = calqueDe.get(s); return id === undefined ? o : { ...o, layerId: id }; };

  const poteaux = structure.filter((x) => x.element.type === "column").length;
  const boites = volumes.filter((x) => x.s.type === "box").length;
  rapport.entites = { ...rapport.entites, murs: murs.length, ouvertures: ouvertures.length, dalles: dalles.length, poteaux, poutres: structure.length - poteaux, prismes: prismes.length + volumes.length - boites, boites,
    total: murs.length + ouvertures.length + dalles.length + structure.length + volumes.length + prismes.length };
  if (preuves.ecartOuvertures) rapport.ecartOuvertures = preuves.ecartOuvertures;
  const parTypeNN = new Map<string, number>();
  for (const { n } of nonNatifs) parTypeNN.set(n.origine.entite, (parTypeNN.get(n.origine.entite) ?? 0) + 1);
  rapport.nonNatifs = trier(parTypeNN);
  rapport.nonNatifsTotal = nonNatifs.length;
  rapport.pertes = pertesTriees();

  const avant = (doc?.objects.length ?? 0) + (doc?.dimensions?.length ?? 0) + (doc?.annotations?.length ?? 0) + (doc?.solides?.length ?? 0) + (doc?.architecture?.length ?? 0);
  if (avant + rapport.entites.total > STUDIO_LIMITS.objects) fail("ifc.objets", `${STUDIO_LIMITS.objects} objets au plus par document : l’import en ajouterait ${rapport.entites.total} aux ${avant} existants`);
  if ((doc?.nonNatifs?.length ?? 0) + nonNatifs.length > STUDIO_LIMITS.objects) fail("ifc.objets", `${STUDIO_LIMITS.objects} éléments non natifs au plus par document`);
  if (existants.length + creer.length > STUDIO_LIMITS.layers) fail("ifc.calques", `${STUDIO_LIMITS.layers} calques au plus par document`);

  const pts: StudioPoint[] = [];
  const commandes: StudioCommand[] = creer.map((l) => ({ toolId: "studio.calque.creer", params: l }));
  for (const { e, mur } of murs) { commandes.push({ toolId: "studio.architecture.mur", params: avecCalque(mur, niveau(e.n)) }); pts.push(...mur.axis); }
  for (const { o } of ouvertures) commandes.push({ toolId: "studio.architecture.ouverture", params: o });
  for (const { dalle, niveau: n } of dalles) { commandes.push({ toolId: "studio.structure.element", params: avecCalque(dalle, n) }); pts.push(...dalle.contour); }
  for (const { element, niveau: n } of structure) { commandes.push({ toolId: "studio.structure.element", params: avecCalque(element, n) }); pts.push(...empriseStructurelle(element)); }
  for (const { s, niveau: n } of volumes) {
    commandes.push(s.type === "box" ? { toolId: "studio.solide.boite", params: avecCalque(s, n) } : { toolId: "studio.solide.prisme", params: avecCalque(s, n) });
    pts.push(...empriseSolide(s));
  }
  for (const { s, niveau: n } of prismes) {
    commandes.push({ toolId: "studio.solide.prisme", params: avecCalque(s, n) });
    pts.push(...s.profile.map((p) => ({ x: p.x + s.placement.origin.x, y: p.y + s.placement.origin.y })));
  }
  for (const { n, niveau: s } of nonNatifs) commandes.push({ toolId: "studio.nonnatif.conserver", params: avecCalque(n as StudioNonNatif, s) });
  if (pts.length) {
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    rapport.bornes = { min: { x: Math.min(...xs), y: Math.min(...ys) }, max: { x: Math.max(...xs), y: Math.max(...ys) } };
  }
  return { statut: "pret", commandes, rapport };
}

/** Prisme libre d'un corps lu : origine au premier sommet (cote de base), profil relatif, sens trigonométrique. */
function prisme(id: string, c: Corps): StudioProfilePrism {
  const o = c.anneau[0]!;
  let profil = c.anneau.map((p) => ({ x: nano(p.x - o.x), y: nano(p.y - o.y) }));
  if (studioSignedArea(profil) < 0) profil = [profil[0]!, ...profil.slice(1).reverse()];
  if (!studioRingSimple(profil)) throw new Refus("dimensions-non-interpretables", "SweptArea");
  return validerSolide({ id, type: "prism", placement: { origin: { x: o.x, y: o.y, z: c.base }, rotation: 0 }, profile: profil, height: c.hauteur }, "ifc.prisme") as StudioProfilePrism;
}

/** Transformation déclarée : nombres finis, translation de 10⁹ m au plus, rotation ramenée dans [0 ; 2π[. */
export function validerTransformation(t: unknown): StudioTransformationDeclaree {
  if (!t || typeof t !== "object") fail("ifc.transformation", "objet attendu");
  const o = t as Record<string, unknown>;
  const keys = Object.keys(o).sort().join(",");
  if (keys !== "dx,dy,dz,rotation") fail("ifc.transformation", "champs dx, dy, dz et rotation attendus");
  const n = (k: string, max: number) => {
    const v = o[k];
    if (typeof v !== "number" || !Number.isFinite(v) || Math.abs(v) > max) fail(`ifc.transformation.${k}`, `nombre fini de valeur absolue ${max} au plus attendu`);
    return Object.is(v, -0) ? 0 : v;
  };
  const r = n("rotation", 1e3);
  const tour = 2 * Math.PI;
  return { dx: n("dx", 1e9), dy: n("dy", 1e9), dz: n("dz", 1e9), rotation: ((r % tour) + tour) % tour };
}
