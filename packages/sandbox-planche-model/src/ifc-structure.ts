/**
 * (Cas 4, lot C4, étape 6 : D10-S-001, D10-F14-012, N-D10-1, D10-R-002, D10-R-006, N-D10-2, D10-F14-124) IFC structuré,
 * sans bibliothèque. Pur : ni DOM, ni React.
 *
 * - Lecture : étages (IfcBuildingStorey), trame (IfcGrid, axes en polylignes), géoréférencement (IfcMapConversion et
 *   IfcProjectedCRS, ou les jeux ePset_MapConversion / ePset_ProjectedCRS d'IFC2X3), objets avec leur classe, leur
 *   GlobalId, leur étage et leur géométrie (IfcTriangulatedFaceSet, IfcPolygonalFaceSet, faces à IfcPolyLoop,
 *   IfcExtrudedAreaSolid d'un profil rectangle ou polyligne, arcs et trous compris, IfcMappedItem, IfcBooleanResult
 *   en différence). (LOD-V) Les ouvertures (IfcRelVoidsElement) percent leur hôte ; un vide non percé est annoncé.
 *   Les autres géométries ne sont pas lues : comptées, jamais ignorées en silence.
 * - Export par classes : un IfcBuildingStorey par niveau, IfcWall pour les murs, IfcSpace pour les locaux, la classe et
 *   le GlobalId gardés pour un objet importé, IfcBuildingElementProxy sinon ; schéma IFC2X3, IFC4 ou IFC4X3_ADD2 ;
 *   géoréférencé depuis le point de base et le niveau de référence (aucune projection calculée).
 * - Relecture : le fichier émis est relu et comparé (étages, objets, triangles, GlobalId, géoréférencement).
 * - Contrôle avant émission : constats, jamais de correction.
 */
import { lireEscaliers, preparerEscaliersImportes, scellerEscaliers, typeEscalierIfc, typeVoleeIfc, type FouleeLueIfc, type MotifEscalierModifie, type PerteEscalierIfc, type PieceEscalierLue, type PieceEscalierPosee } from "./ifc-escalier-importe.js";
import { estIfcRoot, METHODE_METRE_FADI } from "./ifc-root.js";
import { CLE_DONNEES_IFC } from "./echanges-l6.js";
import { JEU_CREDITS_RELIEF, origineIfcDe, type OrigineIfc } from "./origine-ifc.js";
import { empreinteFaces, scellerImportIfc } from "./preuve-ouvrage.js";
import { typeToitIfc, lireToitures, poserToitures, preparerToitures, type PerteToitureIfc, type ToituresLues } from "./ifc-toiture-importee.js";
import type { MotifFouleeIfc } from "./escaliers-foulee-ifc.js";
import { decomposerEscalier, verifierDecomposition, type DecompositionEscalier } from "./escaliers-ifc.js";
import type { Maillage } from "./maillage.js";
import { ajouterNiveau, estGlobalIdIfc } from "./niveaux.js";
import { annotationsDe, REGLAGES_DEFAUT } from "./annotations.js";
import { modeleVide, appliquer as appliquerMatrice, identifierOccurrencesIfc, modifierAnnotations, rattacherOccurrencesNiveau, importeEnPartieDe, videsNonPercesDe, type Definition, type Id, type IdentiteIfc, type Modele } from "./geometrie-libre.js";
import { type ArgStep, type EntiteIfcStep, type ObjetEcarteIfc, ErreurStep, enumDe, listeDe, lireStep, nombreDe, refDe, refsDe, texteDe } from "./ifc-step.js";
import { ajouterParentIfc, etagesAtteintsIfc, type EtageAmbiguIfc } from "./etages-objets-ifc.js";
import { classeIfc, sansFormePropre } from "./echanges-ifc-lecture.js";
import { chaineIfc, ecrireCreditsRelief, globalIdNiveau, globalIdsNiveaux, guidIfc } from "./echanges-ifc.js";
import { construireImport, exigerUniteIfc, poserImport, retenirUniteIfc, type MaillageLu, type UniteNonLueIfc } from "./echanges-import.js";
import type { ContenuImporte } from "./geometrie-libre.js";
import { maillagesPlanche, type MaillagePlanche } from "./representation.js";
import { peintreIfc, separerParMatiere, type BilanMatieresIfc } from "./matieres-ifc.js";
import { SYSTEME_VERTICAL_MAX, type QualiteAltitude, type StatutValeur, desaccordVertical, systemeVerticalPlanche } from "./altitude-zero.js";
import { axesQuadrillage, type PointDeBase, estFacteurProjection } from "./point-de-base.js";
import { nonEtanchesDe } from "./echanges.js";
import { ecrireZipCompresse, estZip, lireZip } from "./zip.js";
import { locauxTries, mesurerLocal, solLocalIfc } from "./locaux.js";
import { dimensionsMurConservees, mursDuModele } from "./murs.js";
import { murConformeAuType } from "./types-murs.js";
import { classificationsDe, cleTable } from "./classification.js";
import { verifierExigences } from "./exigences-bim.js";
import { donneesExtensions, estJeuQuantites, jeuxProprietesDe, quantiteStep, releveProprietesIfc, valeurDonneeStep, valeurStep, type ValeurDonnee } from "./proprietes-ifc.js";
import { bilanElectriciteIfc, ecrireElectriciteIfc, type BilanElectriciteIfc } from "./electricite-ifc.js";
import { gardeCorpsDuModele } from "./garde-corps.js";
import { rampeIntacte, rampesDuModele, tronconsEnPlan, type Rampe } from "./rampes.js";
import { SuiviCouleurs, lireStylesIfc, poserMatieresIfc, reunirCouleursIfc, type CouleursIfc, type PeintureIfc } from "./couleurs-ifc.js";
import { quantitesMetreIfc, type QuantitesMetreIfc } from "./quantites-ifc.js";
import type { ClassificationObjet, JeuProprietesIfc } from "./geometrie-libre.js";
import { releverBaiesIfc, baiesAReemettre, scellerBaies, type BaieLueIfc, type PerteBaieIfc } from "./qualification-baies-ifc.js";
import { traceBaie } from "./baies.js";
import { topologieIntacte } from "./escaliers-tremies.js";
import { dalleDeOccurrence, dalleIntacte, dallesDuModele } from "./dalles.js";
import { toituresDuModele } from "./toitures.js";
import { escaliersDuModele } from "./escaliers.js";
import type { GenreBaie } from "./annotations.js";
import { BornesLectureIfc, ELEMENTS_A_FACES, noterRefus, percerHoteIfc, repartirOuvertures, SOMMETS_FACE_IFC, trianglesFaceIfc, VIDE_DEJA_PERCE, type CorpsIfc, type DecoupeNonFaiteIfc, type FormeOuverture, type MotifDecoupeIfc, type MoteurDecoupe, type RefusDecoupes } from "./decoupes-ifc.js";
import { decouperBooleenIfc, planDemiEspace, type DemiEspaceIfc } from "./booleens-ifc.js";
import { sub, v3 } from "./vecteur.js";
import { pointsCourbeIndexee, type SegmentIndexeIfc } from "./courbes-indexees-ifc.js";
import { donneesZones, limitesEspacesIfc, paroisDesLocaux } from "./zones-thermiques.js";
import { qualifierPoteauxIfc, type OptionsQualificationPoteaux, type PoteauIfcAQualifier, type PoteauIfcQualifie } from "./qualification-poteaux-ifc.js";
import { descriptionVariante, modeleCompte, varianteComptee } from "./variantes-vue.js";
import { avecOrigines, creditsLus, creditsNonRepris } from "./origine-objets.js";

export type { OptionsQualificationPoteaux, PoteauIfcQualifie, SectionPoteauPlancheAttestee } from "./qualification-poteaux-ifc.js";

export type SchemaIfc = "IFC2X3" | "IFC4" | "IFC4X3_ADD2";
export const SCHEMAS_IFC: readonly SchemaIfc[] = ["IFC2X3", "IFC4", "IFC4X3_ADD2"];

// ---------------------------------------------------------------------------------------------------------------
// Lecture
// ---------------------------------------------------------------------------------------------------------------

export interface EtageIfcStructure {
  readonly globalId: string;
  readonly nom: string;
  /** Altitude (m) : Elevation, sinon la hauteur du placement de l'étage. */
  readonly altitude: number;
}

/** Étage dont l'altitude ne peut pas être établie : Elevation absente et position illisible. Il n'est pas créé. */
export interface EtageNonEvalueIfc {
  readonly globalId: string;
  readonly nom: string;
  readonly altitude: null;
  readonly motif: "placement-illisible" | "definition-step-dupliquee";
  /** Objets du fichier rangés à cet étage : ils sont importés sans niveau. */
  readonly objets: number;
}

export interface AxeIfc {
  readonly etiquette: string;
  readonly a: readonly [number, number, number];
  readonly b: readonly [number, number, number];
}

export interface GeoreferencementIfc {
  readonly systeme: string;
  readonly e: number;
  readonly n: number;
  /** Altitude de l'origine ; `null` = absente du fichier, jamais 0. */
  readonly h: number | null;
  /** Altitude écrite dans le fichier mais non évaluée : ni MapUnit, ni projet en mètres, son unité est inconnue. */
  readonly hSansUnite?: number;
  /** Direction de l'axe x du projet dans le système projeté (abscisse, ordonnée). */
  readonly xAbscisse: number;
  readonly xOrdonnee: number;
  /** Facteur de la projection : Scale, conversion d'unités du fichier retirée. */
  readonly echelle: number;
  /** Système vertical de `h` (VerticalDatum) ; vide = non déclaré dans le fichier. */
  readonly systemeVertical: string;
  /** Statuts écrits par Fadi (jeu `Fadi_Georeferencement` du site) ; `null` = non précisé. */
  readonly statutAltitude: StatutValeur | null;
  readonly statutNord: StatutValeur | null;
}

/** `coordonnees-absentes` : Est ou Nord manque ; `repere-du-contexte` : le repère auquel ils se rapportent manque, est illisible ou n'est pas l'origine du projet. */
export type MotifGeorefNonEvalue = "coordonnees-absentes" | "repere-du-contexte";

/** Jeu de propriétés du site qui porte la qualité de la position, lisible sans Fadi. */
const JEU_GEOREF = "Fadi_Georeferencement";
const STATUTS_IFC = { declaree: "déclaré", estimee: "estimé" } as const;
const statutEcrit = (x: StatutValeur | null): string => (x ? STATUTS_IFC[x] : "non précisé");
const statutLu = (x: string | null): StatutValeur | null => (x === STATUTS_IFC.declaree ? "declaree" : x === STATUTS_IFC.estimee ? "estimee" : null);

/** Nom de type d'un objet reçu, tel que lu ; `utilisateur` : son PredefinedType est USERDEFINED. */
export interface TypeObjetIfc {
  readonly nom: string;
  readonly utilisateur: boolean;
}

export interface ObjetIfcStructure {
  /** Une partie de sa géométrie n'a pas été lue : le volume de l'objet n'est pas évalué ; absent = lue en entier. */
  readonly enPartie?: true;
  /** (LOD-V) Nombre de vides déclarés et non percés : le volume de l'objet n'est pas évalué ; absent = aucun. */
  readonly decoupesNonFaites?: number;
  /** Volée, palier ou support d'un escalier décomposé, avec le lien à son IfcStair. */
  readonly escalier?: PieceEscalierLue;
  readonly baie?: BaieLueIfc;
  readonly globalId: string;
  readonly classe: string;
  readonly nom: string;
  /** Nom de type écrit dans le fichier (ObjectType) ; absent = aucun. */
  readonly typeObjet?: TypeObjetIfc;
  /** GlobalId de l'étage qui le contient ; `null` = aucun. */
  readonly etage: string | null;
  /** Classe et contenants lus dans le fichier. */
  readonly origine?: OrigineIfc;
  /** Crédits du relief que montre l'objet, écrits par Fadi. */
  readonly credits?: readonly string[];
  /** Coordonnées monde en mètres, 3 par sommet. */
  readonly positions: readonly number[];
  readonly triangles: readonly number[];
  /** (X-402) Couleur lue, par rang dans `couleurs.matieres` ; absente = aucune. */
  readonly peinture?: PeintureIfc;
}

export interface LectureIfcStructure extends ToituresLues {
  readonly schema: string | null;
  /** Mètres par unité de longueur du fichier ; sans valeur tant que `uniteNonLue` est présent. */
  readonly echelle: number;
  /** Le fichier ne donne pas son unité de longueur et aucune n'a été choisie : rien ne se pose. */
  readonly uniteNonLue?: UniteNonLueIfc;
  /** L'unité vient de l'utilisateur, pas du fichier. */
  readonly uniteChoisie?: true;
  readonly etages: readonly EtageIfcStructure[];
  /** Étages à l'altitude non évaluée, avec leur motif ; absent = aucun. */
  readonly etagesNonEvalues?: readonly EtageNonEvalueIfc[];
  /** Objets que le fichier rattache à plusieurs étages : `etage` y est `null`, aucun n'est choisi. */
  readonly etagesAmbigus?: readonly EtageAmbiguIfc[];
  /** Objets écartés parce que leur numéro est défini plusieurs fois dans le fichier. */
  readonly ecartes?: readonly ObjetEcarteIfc[];
  readonly axes: readonly AxeIfc[];
  readonly georef: GeoreferencementIfc | null;
  /** Le fichier annonce un géoréférencement qui ne se lit pas en entier : il n'est ni complété ni posé. */
  readonly georefNonEvalue?: MotifGeorefNonEvalue;
  readonly objets: readonly ObjetIfcStructure[];
  /** Objets dont la géométrie n'a pas pu être lue (codage non pris en charge), par classe. */
  readonly nonLus: Readonly<Record<string, number>>;
  /** Objets importés dont une partie de la géométrie n'a pas pu être lue (codage non pris en charge), par classe. */
  readonly partiels: Readonly<Record<string, number>>;
  /** (LOD-V) Vides percés (trous de profil ou de face, ouvertures) ; absent = aucun. */
  readonly decoupesFaites?: number;
  /** (LOD-V) Vides non percés, objet par objet et motif par motif ; absent = aucun. */
  readonly decoupesNonFaites?: readonly DecoupeNonFaiteIfc[];
  /** Crédits du relief au-delà de ceux qu'un objet garde, à dire ; absent = aucun. */
  readonly creditsNonRepris?: number;
  /** Locaux (IfcSpace) lus : nom, nom long ; ils ne sont pas posés comme objets. */
  readonly espaces: number;
  /** (F16, lot 0) Éléments d'une classe connue sans géométrie (baies écrites sans corps) : ils ne sont pas posés. */
  readonly sansForme: readonly { readonly globalId: string; readonly classe: string }[];
  /** (F17, lot 7) Limites des espaces (IfcRelSpaceBoundary) lues. */
  readonly limitesEspaces?: number;
  /** (F16, lot 1) Types de murs (IfcWallType) lus. */
  readonly typesMurs: number;
  /** (F16, lot 2) Jeux de propriétés et de quantités rattachés à des objets (hors site : géoréférencement IFC2X3). */
  readonly jeuxProprietes: number;
  /** (F16, lot 4) Codes de classification rattachés à des objets (paires objet, IfcClassificationReference). */
  readonly classifications: number;
  /** (LOD-P8) GlobalId portés par plusieurs IfcRoot du fichier, toutes classes confondues ; absent = aucun. */
  readonly globalIdsDoubles?: number;
  /** Escaliers décomposés dont l'agrégation n'est pas attestée par le fichier, avec leur motif ; absent = aucun. */
  readonly pertesEscaliers?: readonly PerteEscalierIfc[];
  /** (X-402) Couleurs du fichier ; absent = il n'en porte pas. */
  readonly couleurs?: CouleursIfc;
}

/** Classes IFC (en capitales STEP) d'éléments et leur casse d'origine. */
const CLASSES: readonly string[] = [
  "IfcWall", "IfcWallStandardCase", "IfcSlab", "IfcSlabStandardCase", "IfcBeam", "IfcBeamStandardCase", "IfcColumn", "IfcColumnStandardCase", "IfcDoor", "IfcDoorStandardCase",
  "IfcWindow", "IfcWindowStandardCase", "IfcRoof", "IfcStair", "IfcStairFlight", "IfcRamp", "IfcRampFlight", "IfcRailing", "IfcCovering", "IfcCurtainWall", "IfcPlate", "IfcPlateStandardCase", "IfcMember",
  "IfcMemberStandardCase", "IfcFooting", "IfcPile", "IfcBuildingElementProxy", "IfcBuildingElementPart", "IfcFurnishingElement", "IfcFurniture", "IfcFlowTerminal", "IfcFlowSegment", "IfcFlowFitting",
  "IfcDistributionElement", "IfcOpeningElement", "IfcChimney", "IfcShadingDevice", "IfcGeographicElement", "IfcCivilElement", "IfcElementAssembly", "IfcTransportElement",
];
const CASSE = new Map(CLASSES.map((c) => [c.toUpperCase(), c]));
/** Classes « StandardCase » ramenées à leur classe (supprimées en IFC4X3). */
const SANS_STANDARD = (c: string) => c.replace(/StandardCase$/, "");

type M = readonly number[]; // matrice 4×4 en lignes

const IDENT: M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a: M, b: M): M {
  const r = new Array<number>(16).fill(0);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) r[i * 4 + j]! += a[i * 4 + k]! * b[k * 4 + j]!;
  return r;
}
const appliquer = (m: M, x: number, y: number, z: number): [number, number, number] => [m[0]! * x + m[1]! * y + m[2]! * z + m[3]!, m[4]! * x + m[5]! * y + m[6]! * z + m[7]!, m[8]! * x + m[9]! * y + m[10]! * z + m[11]!];
const norme = (v: number[]): number[] => {
  const l = Math.hypot(...v);
  return l > 1e-12 ? v.map((x) => x / l) : v;
};
const vect = (a: number[], b: number[]): number[] => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];

/** Lecture d'un fichier IFC (texte STEP) ou d'une archive `.ifczip` (premier fichier `.ifc` de l'archive). */
export function texteIfcDe(donnees: string | Uint8Array): string {
  if (typeof donnees === "string") return donnees;
  if (estZip(donnees)) {
    const entrees = lireZip(donnees);
    const ifc = entrees?.find((e) => /\.ifc$/i.test(e.nom));
    if (!ifc) throw new ErreurStep("archive .ifczip illisible ou sans fichier .ifc");
    return new TextDecoder().decode(ifc.donnees);
  }
  return new TextDecoder().decode(donnees);
}

const FACTEURS: Readonly<Record<string, number>> = { MILLI: 0.001, CENTI: 0.01, DECI: 0.1, KILO: 1000 };

/** `booleens` : moteur qui perce les ouvertures ; sans lui, chaque ouverture est annoncée non percée. */
export function lireIfcStructure(donnees: string | Uint8Array, o: { readonly booleens?: MoteurDecoupe; readonly bornes?: BornesLectureIfc; readonly metresParUnite?: number } = {}): LectureIfcStructure {
  const bornes = o.bornes ?? new BornesLectureIfc();
  const contenu = texteIfcDe(donnees);
  const f = lireStep(contenu);
  const E = f.entites;
  const get = (id: number | null): EntiteIfcStep | undefined => (id === null ? undefined : E.get(id));
  const parType = (t: string) => [...E.values()].filter((e) => e.type === t);

  // (F16, lot 2) Jeux (IfcPropertySet, IfcElementQuantity) rattachés par IfcRelDefinesByProperties à autre chose que le site.
  const jeuxRattaches = (): number => {
    const jeux = new Set<number>();
    for (const r of parType("IFCRELDEFINESBYPROPERTIES")) {
      const j = get(refDe(r.args[5]));
      if (!j || (j.type !== "IFCPROPERTYSET" && j.type !== "IFCELEMENTQUANTITY")) continue;
      if (texteDe(j.args[2]) === JEU_CREDITS_RELIEF) continue; // écrit et relu à part
      if (refsDe(r.args[4]).some((x) => get(x)?.type !== "IFCSITE")) jeux.add(j.id);
    }
    return jeux.size;
  };
  // Crédits du relief écrits par Fadi sur les objets qui le montrent.
  const creditsDe = new Map<number, string[]>();
  for (const r of parType("IFCRELDEFINESBYPROPERTIES")) {
    const j = get(refDe(r.args[5]));
    if (j?.type !== "IFCPROPERTYSET" || texteDe(j.args[2]) !== JEU_CREDITS_RELIEF) continue;
    const credits = refsDe(j.args[4]).flatMap((x) => texteDe(get(x)?.args[2]) ?? []);
    for (const x of refsDe(r.args[4])) creditsDe.set(x, [...(creditsDe.get(x) ?? []), ...credits]);
  }
  // (F16, lot 4) Paires objet, référence de classification (IfcRelAssociatesClassification).
  const codesRattaches = (): number => {
    let n = 0;
    for (const r of parType("IFCRELASSOCIATESCLASSIFICATION")) {
      if (get(refDe(r.args[5]))?.type !== "IFCCLASSIFICATIONREFERENCE") continue;
      n += refsDe(r.args[4]).filter((x) => get(x) !== undefined).length;
    }
    return n;
  };

  // Unité de longueur du projet : celle de IfcProject.UnitsInContext (les unités propres à un repère cartographique,
  // IfcProjectedCRS.MapUnit, n'y entrent pas) ; à défaut d'affectation, celles du fichier.
  // Sans unité lisible, ou si deux unités se contredisent, rien n'est supposé : l'unité est à choisir (`metresParUnite`). SI (préfixe) ou unité convertie (pied, pouce).
  const facteurUnite = (u: EntiteIfcStep, vues: ReadonlySet<number> = new Set()): number | null => {
    if (vues.has(u.id)) return null;
    if (u.type === "IFCSIUNIT") {
      if (enumDe(u.args[1]) !== "LENGTHUNIT" || enumDe(u.args[3]) !== "METRE") return null;
      const pre = enumDe(u.args[2]);
      return pre ? (FACTEURS[pre] ?? null) : 1;
    }
    if (u.type === "IFCCONVERSIONBASEDUNIT") {
      if (enumDe(u.args[1]) !== "LENGTHUNIT") return null;
      const mesure = get(refDe(u.args[3]));
      const v = nombreDe(mesure?.args[0]);
      const base = get(refDe(mesure?.args[1]));
      const metres = base ? facteurUnite(base, new Set([...vues, u.id])) : null;
      return v !== null && v > 0 && metres !== null ? v * metres : null;
    }
    return null;
  };
  const affectation = get(refDe(parType("IFCPROJECT")[0]?.args[8]));
  const unitesProjet = affectation?.type === "IFCUNITASSIGNMENT" ? refsDe(affectation.args[0]).map((r) => get(r)).filter((u): u is EntiteIfcStep => !!u) : null;
  const carteSeule = new Set(parType("IFCPROJECTEDCRS").map((c) => refDe(c.args[6])));
  // L'unité de base d'une conversion n'est pas une unité du dessin.
  const bases = new Set(parType("IFCMEASUREWITHUNIT").map((x) => refDe(x.args[1])));
  const candidates = unitesProjet ?? [...parType("IFCSIUNIT"), ...parType("IFCCONVERSIONBASEDUNIT")].filter((u) => !carteSeule.has(u.id) && !bases.has(u.id));
  const unite = o.metresParUnite !== undefined ? { metres: o.metresParUnite } : retenirUniteIfc(candidates.filter((u) => enumDe(u.args[1]) === "LENGTHUNIT").map((u) => facteurUnite(u)));
  const uniteNonLue: UniteNonLueIfc | null = "motif" in unite ? unite.motif : null;
  const echelle = "metres" in unite ? unite.metres : 1;

  const point = (id: number | null): number[] => {
    const p = get(id);
    const c = listeDe(p?.args[0]).map((x) => nombreDe(x) ?? 0);
    return [c[0] ?? 0, c[1] ?? 0, c[2] ?? 0];
  };
  const direction = (id: number | null, defaut: number[]): number[] => {
    const d = get(id);
    if (!d) return defaut;
    const c = listeDe(d.args[0]).map((x) => nombreDe(x) ?? 0);
    return norme([c[0] ?? 0, c[1] ?? 0, c[2] ?? 0]);
  };
  /** IfcAxis2Placement3D / 2D → matrice (unités du fichier). */
  const placementAxes = (id: number | null): M => {
    const a = get(id);
    if (!a) return IDENT;
    const o = point(refDe(a.args[0]));
    if (a.type === "IFCAXIS2PLACEMENT2D") {
      const x = direction(refDe(a.args[1]), [1, 0, 0]);
      return [x[0]!, -x[1]!, 0, o[0]!, x[1]!, x[0]!, 0, o[1]!, 0, 0, 1, 0, 0, 0, 0, 1];
    }
    const z = direction(refDe(a.args[1]), [0, 0, 1]);
    let x = direction(refDe(a.args[2]), Math.abs(z[2]!) > 0.9 ? [1, 0, 0] : [0, 0, 1]);
    const y = norme(vect(z, x));
    x = vect(y, z);
    return [x[0]!, y[0]!, z[0]!, o[0]!, x[1]!, y[1]!, z[1]!, o[1]!, x[2]!, y[2]!, z[2]!, o[2]!, 0, 0, 0, 1];
  };
  const memo = new Map<number, M>();
  const placementObjet = (id: number | null, profondeur = 0): M => {
    if (id === null || profondeur > 64) return IDENT;
    const m0 = memo.get(id);
    if (m0) return m0;
    const p = get(id);
    let r = IDENT;
    if (p?.type === "IFCLOCALPLACEMENT") r = mul(placementObjet(refDe(p.args[0]), profondeur + 1), placementAxes(refDe(p.args[1])));
    memo.set(id, r);
    return r;
  };

  // Géométrie d'un élément de représentation → triangles (unités du fichier, repère de l'objet).
  const pts: number[] = [];
  const tris: number[] = [];
  let illisible = false;
  const styles = lireStylesIfc(E);
  let suivi = new SuiviCouleurs(styles);
  let couleursPerdues = 0;
  // (LOD-V) Vides de l'objet en cours : percés, ou refusés avec leur motif.
  let percees = 0;
  let refus: RefusDecoupes = new Map();
  const refuser = (motif: MotifDecoupeIfc, nombre = 1) => noterRefus(refus, motif, nombre);
  /** Face plane et ses trous ; rend `false` si les trous (ou un contour croisé) ne peuvent pas être suivis : face pleine. */
  const ajouterPolygone = (poly: number[][], Mx: M, trous: number[][][] = []): boolean => {
    if (poly.length < 3) return true;
    const base = pts.length / 3;
    const t = trianglesFaceIfc(poly, trous);
    for (const p of t ? [...poly, ...trous.flat()] : poly) pts.push(...appliquer(Mx, p[0]!, p[1]!, p[2]!));
    if (t) for (const i of t) tris.push(base + i);
    else for (let k = 1; k + 1 < poly.length; k++) tris.push(base, base + k, base + k + 1);
    return t !== null;
  };
  const polyligne = (id: number | null, profondeur = 0): number[][] => {
    const c = get(id);
    if (c?.type === "IFCPOLYLINE") return refsDe(c.args[0]).map((r) => point(r));
    if (c?.type === "IFCINDEXEDPOLYCURVE") {
      const liste = get(refDe(c.args[0]));
      const points = listeDe(liste?.args[0]).map((p) => listeDe(p).map((x) => nombreDe(x) ?? 0)).map((p) => v3(p[0] ?? 0, p[1] ?? 0, p[2] ?? 0));
      const segments = Array.isArray(c.args[1]) ? listeDe(c.args[1]).map((s): SegmentIndexeIfc => (s !== null && typeof s === "object" && "type" in s ? { type: s.type, rangs: listeDe(s.valeur).map((x) => nombreDe(x) ?? 0) } : { type: "", rangs: [] })) : null;
      return (pointsCourbeIndexee(points, segments, echelle)?.points ?? []).map((p) => [p.x, p.y, p.z]);
    }
    if (c?.type === "IFCCOMPOSITECURVE") {
      // Une courbe composée peut en contenir d'autres, voire elle-même : au-delà des bornes, contour non lu.
      if (profondeur > 4) return [];
      // Suite de segments droits bout à bout (contours de Revit) ; un segment d'une autre nature rend le contour non lu.
      const r: number[][] = [];
      for (const s of refsDe(c.args[0])) {
        const seg = get(s);
        const lus = polyligne(refDe(seg?.args[2]), profondeur + 1);
        if (lus.length < 2 || r.length > SOMMETS_FACE_IFC) return [];
        const suite = enumDe(seg!.args[1]) === "F" ? [...lus].reverse() : lus;
        const fin = r[r.length - 1];
        r.push(...(fin && suite[0]!.every((x, k) => Math.abs(x - fin[k]!) < 1e-6) ? suite.slice(1) : suite));
      }
      return r;
    }
    return [];
  };
  /** Contour fermé d'un plan (z = 0), sans son point de fermeture répété. */
  const boucle2d = (id: number | null): number[][] => {
    const c = polyligne(id).map((p) => [p[0]!, p[1]!, 0]);
    if (c.length > 1 && Math.hypot(c[0]![0]! - c[c.length - 1]![0]!, c[0]![1]! - c[c.length - 1]![1]!) < 1e-9) c.pop();
    return c;
  };
  /** Face dont les trous sont comptés, percés ou refusés. */
  const poserTrous = (poly: number[][], trous: number[][][], Mx: M) => {
    const lus = trous.filter((x) => x.length >= 3);
    if (lus.length && bornes.epuise) {
      ajouterPolygone(poly, Mx);
      refuser("limite-atteinte", lus.length);
    } else if (bornes.mesurer(() => ajouterPolygone(poly, Mx, lus))) percees += lus.length;
    else refuser("contour-illisible", Math.max(1, lus.length));
    refuser("contour-illisible", trous.length - lus.length);
  };
  /** Une face et ses contours : `false` quand la borne des répétitions est atteinte, l'objet est alors lu en partie. */
  const face = (ids: readonly number[], lire: () => void): boolean => {
    const admise = bornes.faceAdmise(ids, () => {
      const avant = tris.length;
      lire();
      return (tris.length - avant) / 3;
    });
    if (!admise) illisible = true;
    return admise;
  };
  const faces = (refs: number[], Mx: M) => {
    for (const fr of refs) {
      const fa = get(fr);
      const contours = refsDe(fa?.args[0]).map((b) => get(b));
      const ext = contours.find((b) => b?.type === "IFCFACEOUTERBOUND") ?? contours[0];
      const boucle = get(refDe(ext?.args[0]));
      if (boucle?.type !== "IFCPOLYLOOP") {
        illisible = true;
        continue;
      }
      const interieurs = contours.filter((b) => b && b !== ext).map((b) => get(refDe(b!.args[0])));
      const admise = face([fr, ...contours.flatMap((b) => refDe(b?.args[0]) ?? [])], () => {
        const poly = refsDe(boucle.args[0]).map((r) => point(r));
        const trous = interieurs.map((b) => (b?.type === "IFCPOLYLOOP" ? refsDe(b.args[0]).map((r) => point(r)) : []));
        poserTrous(enumDe(ext?.args[1]) === "F" ? poly.reverse() : poly, trous, Mx);
      });
      if (!admise) return;
    }
  };
  /** Éléments d'une représentation. Une forme peut en contenir d'autres, voire elle-même : au-delà des bornes, la suite est dite non lue. */
  const items = (liste: ArgStep | undefined, Mx: M, profondeur = 0): boolean => {
    for (const x of listeDe(liste)) {
      const id = refDe(x), it = get(id);
      if (id === null || !it) continue;
      const deja = bornes.dejaVu(id);
      const partage = it.type === "IFCEXTRUDEDAREASOLID" && !deja && bornes.dejaVu(refDe(it.args[0]) ?? id);
      if (profondeur > 16 || !bornes.elementAdmis(deja, profondeur) || (partage && bornes.repetitionsPleines)) {
        illisible = true;
        return false;
      }
      const avant = tris.length;
      item(it, Mx, profondeur);
      suivi.forme(id, avant / 3, tris.length / 3, it.type === "IFCBOOLEANRESULT" || it.type === "IFCBOOLEANCLIPPINGRESULT");
      const faits = (tris.length - avant) / 3;
      if (partage) bornes.compterProfilPartage(faits);
      else if (deja && it.type !== "IFCMAPPEDITEM" && !ELEMENTS_A_FACES.has(it.type)) bornes.compterRepetition(faits, it.type === "IFCEXTRUDEDAREASOLID");
    }
    return true;
  };
  /** Second opérande d'une découpe, en mètres : demi-espace ou solide ; `null` s'il n'est pas lu en entier. Rien n'en reste dans l'objet. */
  const secondOperande = (a: ArgStep | undefined, Mx: M, profondeur: number): CorpsIfc | DemiEspaceIfc | null => {
    const e = get(refDe(a));
    if (!e) return null;
    const metres = (p: readonly number[]) => v3(p[0]! * echelle, p[1]! * echelle, p[2]! * echelle);
    if (e.type === "IFCHALFSPACESOLID" || e.type === "IFCBOXEDHALFSPACE" || e.type === "IFCPOLYGONALBOUNDEDHALFSPACE") {
      const plan = get(refDe(e.args[0])), position = refDe(plan?.args[0]), accord = enumDe(e.args[1]);
      if (plan?.type !== "IFCPLANE" || !get(position) || (accord !== "T" && accord !== "F")) return null;
      const P = mul(Mx, placementAxes(position));
      const d = planDemiEspace(metres(appliquer(P, 0, 0, 0)), metres(appliquer(P, 1, 0, 0)), metres(appliquer(P, 0, 1, 0)), metres(appliquer(P, 0, 0, 1)), accord === "T");
      if (!d || e.type !== "IFCPOLYGONALBOUNDEDHALFSPACE") return d;
      const cadre = refDe(e.args[2]), contour = boucle2d(refDe(e.args[3]));
      if (!get(cadre) || contour.length < 3) return null;
      const C = mul(Mx, placementAxes(cadre));
      return { ...d, borne: { contour: contour.map((p) => metres(appliquer(C, p[0]!, p[1]!, 0))), axe: sub(metres(appliquer(C, 0, 0, 1)), metres(appliquer(C, 0, 0, 0))) } };
    }
    const avant = { illisible, percees, refus, points: pts.length, triangles: tris.length }, couleurs = suivi;
    suivi = new SuiviCouleurs(null);
    illisible = false;
    refus = new Map();
    items([a!], Mx, profondeur + 1);
    const lu = !illisible && !refus.size && tris.length > avant.triangles ? corpsDepuis(avant.points, avant.triangles) : null;
    ({ illisible, percees, refus } = avant);
    suivi = couleurs;
    pts.length = avant.points;
    tris.length = avant.triangles;
    return lu;
  };
  /** Géométrie lue depuis ces rangs, en mètres. */
  const corpsDepuis = (point0: number, triangle0: number): CorpsIfc => ({ positions: pts.slice(point0).map((v) => v * echelle), triangles: tris.slice(triangle0).map((i) => i - point0 / 3) });
  const item = (it: EntiteIfcStep, Mx: M, profondeur: number): void => {
    switch (it.type) {
      case "IFCTRIANGULATEDFACESET":
      case "IFCTRIANGULATEDIRREGULARNETWORK": {
        const liste = get(refDe(it.args[0]));
        const coords = listeDe(liste?.args[0]).map((p) => listeDe(p).map((x) => nombreDe(x) ?? 0));
        if (liste && !bornes.listeAdmise(refDe(it.args[0])!, coords.length)) {
          illisible = true;
          return;
        }
        const idx = listeDe(it.args[3]).map((t) => listeDe(t).map((x) => (nombreDe(x) ?? 1) - 1));
        const pn = listeDe(it.args[4]).map((x) => (nombreDe(x) ?? 1) - 1);
        const base = pts.length / 3;
        for (const c of coords) pts.push(...appliquer(Mx, c[0] ?? 0, c[1] ?? 0, c[2] ?? 0));
        const v = (i: number) => (pn.length ? (pn[i] ?? i) : i);
        idx.forEach((t, rang) => {
          if (t.length !== 3 || !t.every((i) => v(i) >= 0 && v(i) < coords.length)) return;
          tris.push(base + v(t[0]!), base + v(t[1]!), base + v(t[2]!));
          suivi.face(it.id, rang, tris.length / 3 - 1, tris.length / 3);
        });
        return;
      }
      case "IFCPOLYGONALFACESET": {
        const liste = get(refDe(it.args[0]));
        const coords = listeDe(liste?.args[0]).map((p) => listeDe(p).map((x) => nombreDe(x) ?? 0));
        if (liste && !bornes.listeAdmise(refDe(it.args[0])!, coords.length)) {
          illisible = true;
          return;
        }
        for (const [rang, fr] of refsDe(it.args[2]).entries()) {
          const fa = get(fr), avant = tris.length / 3;
          const idx = listeDe(fa?.args[0]).map((x) => (nombreDe(x) ?? 1) - 1);
          const boucles = fa?.type === "IFCINDEXEDPOLYGONALFACEWITHVOIDS" ? listeDe(fa.args[1]).map((b) => listeDe(b).map((x) => coords[(nombreDe(x) ?? 1) - 1] ?? [0, 0, 0])) : [];
          if (!face([fr], () => poserTrous(idx.map((i) => coords[i] ?? [0, 0, 0]), boucles, Mx))) return;
          suivi.face(it.id, rang, avant, tris.length / 3);
        }
        return;
      }
      case "IFCFACETEDBREP":
      case "IFCFACETEDBREPWITHVOIDS": {
        const coque = get(refDe(it.args[0]));
        faces(refsDe(coque?.args[0]), Mx);
        return;
      }
      case "IFCSHELLBASEDSURFACEMODEL":
      case "IFCFACEBASEDSURFACEMODEL":
        for (const c of refsDe(it.args[0])) faces(refsDe(get(c)?.args[0]), Mx);
        return;
      case "IFCEXTRUDEDAREASOLID": {
        const profil = get(refDe(it.args[0]));
        const Mp = mul(Mx, placementAxes(refDe(it.args[1])));
        const dir = direction(refDe(it.args[2]), [0, 0, 1]);
        const h = nombreDe(it.args[3]) ?? 0;
        let contour: number[][] = [];
        let vides: number[][][] = [];
        if (profil?.type === "IFCRECTANGLEPROFILEDEF") {
          const Mpr = placementAxes(refDe(profil.args[2]));
          const dx = (nombreDe(profil.args[3]) ?? 0) / 2;
          const dy = (nombreDe(profil.args[4]) ?? 0) / 2;
          contour = [[-dx, -dy], [dx, -dy], [dx, dy], [-dx, dy]].map(([x, y]) => appliquer(Mpr, x!, y!, 0));
        } else if (profil?.type === "IFCARBITRARYCLOSEDPROFILEDEF" || profil?.type === "IFCARBITRARYPROFILEDEFWITHVOIDS") {
          contour = boucle2d(refDe(profil.args[2]));
          if (profil.type === "IFCARBITRARYPROFILEDEFWITHVOIDS") vides = refsDe(profil.args[3]).map(boucle2d);
        } else {
          illisible = true;
          return;
        }
        if (contour.length < 3 || h <= 0) {
          // Contour en courbes non suivies, ou hauteur absente : cette partie manque, l'objet le dit.
          illisible = true;
          return;
        }
        const sommet = (p: number[]) => [p[0]! + dir[0]! * h, p[1]! + dir[1]! * h, p[2]! + dir[2]! * h];
        // Contour et trous tournent en sens opposés, faces vers l'extérieur que l'extrusion monte ou descende.
        const sens = dir[2]! < 0 ? -1 : 1;
        const aire2d = (c: number[][]) => c.reduce((s, p, i) => { const q = c[(i + 1) % c.length]!; return s + p[0]! * q[1]! - q[0]! * p[1]!; }, 0);
        const tourner = (c: number[][], voulu: number) => (aire2d(c) * voulu < 0 ? [...c].reverse() : c);
        contour = tourner(contour, sens);
        let lisibles = vides.filter((v) => v.length >= 3).map((v) => tourner(v, -sens));
        refuser("contour-illisible", vides.length - lisibles.length);
        const base = [...contour].reverse(), dessus = contour.map(sommet);
        const trousBase = lisibles.map((v) => [...v].reverse()), trousDessus = lisibles.map((v) => v.map(sommet));
        // Les deux bouts suivent les trous, ou aucun : un corps percé d'un seul côté serait ouvert.
        const horsDelai = lisibles.length > 0 && bornes.epuise;
        const suivis = !horsDelai && bornes.mesurer(() => trianglesFaceIfc(base, trousBase) !== null && trianglesFaceIfc(dessus, trousDessus) !== null);
        if (suivis) percees += lisibles.length;
        else {
          refuser(horsDelai ? "limite-atteinte" : "contour-illisible", Math.max(1, lisibles.length));
          lisibles = [];
        }
        ajouterPolygone(base, Mp, suivis ? trousBase : []);
        ajouterPolygone(dessus, Mp, suivis ? trousDessus : []);
        for (const c of [contour, ...lisibles]) {
          for (let k = 0; k < c.length; k++) {
            const [p, q] = [c[k]!, c[(k + 1) % c.length]!];
            ajouterPolygone([p, q, sommet(q), sommet(p)], Mp);
          }
        }
        return;
      }
      case "IFCMAPPEDITEM": {
        const source = get(refDe(it.args[0]));
        const cible = get(refDe(it.args[1]));
        let T = IDENT;
        if (cible?.type === "IFCCARTESIANTRANSFORMATIONOPERATOR3D" || cible?.type === "IFCCARTESIANTRANSFORMATIONOPERATOR3DNONUNIFORM") {
          const x = direction(refDe(cible.args[0]), [1, 0, 0]);
          const y = direction(refDe(cible.args[1]), [0, 1, 0]);
          const o = point(refDe(cible.args[2]));
          const s = nombreDe(cible.args[3]) ?? 1;
          const z = direction(refDe(cible.args[4]), norme(vect(x, y)));
          // Opérateur non uniforme : Scale2 (y) et Scale3 (z), Scale à défaut.
          const nu = cible.type === "IFCCARTESIANTRANSFORMATIONOPERATOR3DNONUNIFORM";
          const s2 = (nu ? nombreDe(cible.args[5]) : null) ?? s;
          const s3 = (nu ? nombreDe(cible.args[6]) : null) ?? s;
          T = [x[0]! * s, y[0]! * s2, z[0]! * s3, o[0]!, x[1]! * s, y[1]! * s2, z[1]! * s3, o[1]!, x[2]! * s, y[2]! * s2, z[2]! * s3, o[2]!, 0, 0, 0, 1];
        }
        const Mm = mul(mul(Mx, T), placementAxes(refDe(source?.args[0])));
        const repr = get(refDe(source?.args[1]));
        const avant = tris.length;
        items(repr?.args[3], Mm, profondeur + 1);
        if (profondeur === 1) bornes.compterTriangles((tris.length - avant) / 3);
        return;
      }
      case "IFCBOOLEANRESULT":
      case "IFCBOOLEANCLIPPINGRESULT": {
        const operation = enumDe(it.args[0]);
        const [point0, triangle0] = [pts.length, tris.length];
        items([it.args[1]!], Mx, profondeur + 1);
        // Une réunion n'est lue que par son premier opérande : l'objet est importé en partie.
        if (operation === "UNION") illisible = true;
        if (operation === "UNION" || tris.length === triangle0) return;
        const r = decouperBooleenIfc(operation, corpsDepuis(point0, triangle0), secondOperande(it.args[2], Mx, profondeur), o.booleens, bornes);
        if (r.motif) return refuser(r.motif);
        percees++;
        const avant = tris.length / 3;
        pts.length = point0;
        tris.length = triangle0;
        for (const v of r.corps.positions) pts.push(v / echelle);
        for (const t of r.corps.triangles) tris.push(t + point0 / 3);
        suivi.recouper(triangle0 / 3, avant, tris.length / 3);
        return;
      }
      default:
        illisible = true;
    }
  };

  // Étages.
  // Sans Elevation, la hauteur vient de la position : chaque maillon doit se lire, une position illisible ne vaut pas 0.
  const refusPlacement = (depart: number | null): EtageNonEvalueIfc["motif"] | null => {
    const vus = new Set<number>();
    const lire = (id: number | null, type: string): EntiteIfcStep | EtageNonEvalueIfc["motif"] => {
      if (id !== null && f.definitionsRepetees?.has(id)) return "definition-step-dupliquee";
      const e = get(id);
      return e?.type === type ? e : "placement-illisible";
    };
    const triplet = (e: EntiteIfcStep) => {
      const c = listeDe(e.args[0]).map(nombreDe);
      return c.length === 3 && c.every((v) => v !== null && Number.isFinite(v)) ? (c as number[]) : null;
    };
    for (let id = depart; ; ) {
      const p = lire(id, "IFCLOCALPLACEMENT");
      if (typeof p === "string") return p;
      if (vus.has(p.id) || vus.size > 64) return "placement-illisible";
      vus.add(p.id);
      const axes = lire(refDe(p.args[1]), "IFCAXIS2PLACEMENT3D");
      if (typeof axes === "string") return axes;
      const origine = lire(refDe(axes.args[0]), "IFCCARTESIANPOINT");
      if (typeof origine === "string") return origine;
      if (!triplet(origine)) return "placement-illisible";
      const directions: number[][] = [];
      for (const a of [axes.args[1], axes.args[2]]) {
        if (a === null || a === undefined) continue;
        const d = lire(refDe(a), "IFCDIRECTION");
        if (typeof d === "string") return d;
        const v = triplet(d);
        if (!v || !v.some((x) => x !== 0)) return "placement-illisible";
        directions.push(norme(v));
      }
      if (directions.length === 2 && Math.hypot(...vect(directions[0]!, directions[1]!)) < 1e-9) return "placement-illisible";
      if (p.args[0] === null) return null;
      id = refDe(p.args[0]);
    }
  };
  const etages: EtageIfcStructure[] = [];
  const nonEvalues: { readonly step: number; readonly etage: Omit<EtageNonEvalueIfc, "objets"> }[] = [];
  for (const s of parType("IFCBUILDINGSTOREY")) {
    const placement = refDe(s.args[5]);
    const el = nombreDe(s.args[9]);
    const identite = { globalId: texteDe(s.args[0]) ?? "", nom: texteDe(s.args[2]) ?? texteDe(s.args[7]) ?? "Étage" };
    const motif = el === null ? refusPlacement(placement) : null;
    if (motif) nonEvalues.push({ step: s.id, etage: { ...identite, altitude: null, motif } });
    else etages.push({ ...identite, altitude: (el ?? placementObjet(placement)[11]!) * echelle });
  }
  etages.sort((a, b) => a.altitude - b.altitude);

  // Contenance : élément → étage (IfcRelContainedInSpatialStructure, puis décomposition IfcRelAggregates).
  const etagesParNumero = new Map(parType("IFCBUILDINGSTOREY").map((x) => [x.id, x]));
  const parents = new Map<number, Set<number>>();
  for (const [type, structure, membres] of [["IFCRELCONTAINEDINSPATIALSTRUCTURE", 5, 4], ["IFCRELAGGREGATES", 4, 5]] as const) for (const r of parType(type)) {
    const parent = refDe(r.args[structure]);
    if (parent !== null) for (const enfant of refsDe(r.args[membres])) ajouterParentIfc(parents, enfant, parent);
  }
  const liens = { estEtage: (id: number) => etagesParNumero.has(id), parents };
  const etagesAmbigus: EtageAmbiguIfc[] = [];

  const ajouterA = (m: Map<number, number[]>, cle: number, id: number) => {
    const l = m.get(cle);
    if (l) l.push(id);
    else m.set(cle, [id]);
  };
  // (LOD-V) Ouvertures par hôte ; un hôte décomposé transmet les siennes à ses parties.
  const partiesDe = new Map<number, number[]>();
  for (const r of parType("IFCRELAGGREGATES")) {
    const parent = refDe(r.args[4]);
    if (parent !== null) for (const id of refsDe(r.args[5])) ajouterA(partiesDe, parent, id);
  }
  const percements = parType("IFCRELVOIDSELEMENT").map((r) => [refDe(r.args[4]), refDe(r.args[5])] as const).filter((x): x is readonly [number, number] => x[0] !== null && x[1] !== null);
  const ouverturesDe = repartirOuvertures(percements, partiesDe, (id) => !!get(refDe(get(id)?.args[6])));
  /** Corps d'un produit, repère du projet en mètres ; `null` sans représentation. */
  const corpsDe = (e: EntiteIfcStep): { positions: number[]; triangles: number[] } | null => {
    const forme = get(refDe(e.args[6]));
    if (!forme) return null;
    pts.length = 0;
    tris.length = 0;
    illisible = false;
    percees = 0;
    refus = new Map();
    suivi = new SuiviCouleurs(styles);
    const Mo = placementObjet(refDe(e.args[5]));
    for (const rr of refsDe(forme.args[2])) {
      const repr = get(rr);
      const ident = texteDe(repr?.args[1])?.toUpperCase();
      if (ident && ident !== "BODY" && ident !== "FACETATION" && ident !== "MAPPEDREPRESENTATION") continue;
      if (!bornes.elementAdmis(bornes.dejaVu(rr), 0) || !items(repr?.args[3], Mo)) break;
    }
    return { positions: pts.map((v) => v * echelle), triangles: [...tris] };
  };
  const formesVides = new Map<number, FormeOuverture>();
  const formeVide = (id: number): FormeOuverture => {
    let f0 = formesVides.get(id);
    if (f0 === undefined) {
      const e = get(id), corps = e && corpsDe(e);
      f0 = !corps ? (texteDe(e?.args[4]) === VIDE_DEJA_PERCE ? "deja-percee" : "ouverture-sans-forme")
        : illisible || refus.size || !corps.triangles.length ? "ouverture-illisible" : corps;
      formesVides.set(id, f0);
    }
    return f0;
  };
  const decoupes: DecoupeNonFaiteIfc[] = [];
  let decoupesFaites = 0;
  const videsPerces = new Set<number>();

  const ecartes = (f.ambiguites?.produitsExclus ?? []).map(({ type, globalId, nom }): ObjetEcarteIfc => {
    const classe = SANS_STANDARD(CASSE.get(type) ?? classeIfc(type));
    return { globalId, classe, nom: nom ?? classe, motif: "numero-repete" };
  });
  const ecarter = (e: EntiteIfcStep, classe: string, motif: ObjetEcarteIfc["motif"]) => ecartes.push({ globalId: texteDe(e.args[0]) ?? "", classe, nom: texteDe(e.args[2]) || classe, motif });
  // Objets.
  const origineDe = origineIfcDe(E, (a) => { const r = refDe(a); return r === null ? refsDe(a) : [r]; });
  const baiesImportees = releverBaiesIfc(f);
  const objets: ObjetIfcStructure[] = [];
  const entitesLues: number[] = [];
  const nonLus: Record<string, number> = {};
  const partiels: Record<string, number> = {};
  const sansForme: { globalId: string; classe: string }[] = [];
  for (const e of E.values()) {
    const classe = CASSE.get(e.type);
    if (!classe) {
      // Un produit a un placement (6e attribut) ou une forme (7e) : une classe que la Planche ne reprend pas est dite, jamais tue.
      const place = get(refDe(e.args[5]))?.type === "IFCLOCALPLACEMENT", forme = get(refDe(e.args[6]))?.type === "IFCPRODUCTDEFINITIONSHAPE";
      if ((place || forme) && !sansFormePropre(e.type) && !partiesDe.has(e.id)) ecarter(e, classeIfc(e.type), "classe-non-lue");
      continue;
    }
    if (e.type === "IFCOPENINGELEMENT") continue;
    const lu = corpsDe(e), couleurs = suivi;
    if (!lu) {
      // Un objet perdu est nommé ; une baie sans corps (nos exports les écrivent ainsi) ou une pièce d'assemblage reste comptée à part.
      if (e.type !== "IFCDOOR" && e.type !== "IFCWINDOW" && !partiesDe.has(e.id)) ecarter(e, SANS_STANDARD(classe), "sans-forme");
      else sansForme.push({ globalId: texteDe(e.args[0]) ?? "", classe: SANS_STANDARD(classe) });
      continue;
    }
    if (tris.length === 0) {
      nonLus[classe] = (nonLus[classe] ?? 0) + 1;
      continue;
    }
    // Lu en partie : l'objet est importé, la perte est comptée à part.
    const partiel = illisible;
    if (partiel) partiels[classe] = (partiels[classe] ?? 0) + 1;
    const baie = baiesImportees.get(e.id);
    decoupesFaites += percees;
    const motifs = refus;
    const { corps, percees: perces, dejaPercees } = percerHoteIfc(lu, ouverturesDe(e.id), formeVide, o.booleens, motifs, bornes);
    decoupesFaites += perces.length;
    const peinture = couleurs.peinture(e.id, lu.triangles.length / 3, perces.length > 0);
    if (couleurs.perdues) couleursPerdues++;
    for (const id of [...perces, ...dejaPercees]) videsPerces.add(id);
    const nonFaites = [...motifs.values()].reduce((s, n) => s + n, 0);
    for (const [motif, nombre] of motifs) decoupes.push({ globalId: texteDe(e.args[0]) || `#${e.id}`, classe: SANS_STANDARD(classe), nom: texteDe(e.args[2]) ?? classe, motif, nombre });
    entitesLues.push(e.id);
    const atteints = etagesAtteintsIfc(e.id, liens).map((id) => etagesParNumero.get(id)!);
    const etage = atteints.length === 1 ? texteDe(atteints[0]!.args[0]) || null : null;
    if (atteints.length > 1) etagesAmbigus.push({ globalId: texteDe(e.args[0]) ?? "", classe: SANS_STANDARD(classe), nom: texteDe(e.args[2]) ?? classe, etages: atteints.map((x) => texteDe(x.args[2]) ?? texteDe(x.args[7]) ?? `#${x.id}`) });
    objets.push({
      ...(baie ? { baie } : {}),
      ...(nonFaites ? { decoupesNonFaites: nonFaites } : {}),
      ...(partiel ? { enPartie: true as const } : {}),
      globalId: texteDe(e.args[0]) ?? "",
      classe: SANS_STANDARD(classe),
      nom: texteDe(e.args[2]) ?? classe,
      ...typeObjetLu(e, SANS_STANDARD(classe), f.schema?.toUpperCase().startsWith("IFC2X") ?? false),
      etage,
      origine: origineDe(e.id),
      ...(creditsDe.get(e.id)?.length ? { credits: creditsLus(creditsDe.get(e.id)!) } : {}),
      positions: corps.positions,
      triangles: corps.triangles,
      ...(peinture !== null ? { peinture } : {}),
    });
  }

  // Une baie dont l'ouverture est percée dans son hôte le garde en mémoire : son réexport ne doit pas la faire percer deux fois.
  const videDeBaie = new Map(parType("IFCRELFILLSELEMENT").map((r) => [texteDe(get(refDe(r.args[5]))?.args[0]), refDe(r.args[4])]));
  objets.forEach((x, i) => {
    const vide = x.baie ? videDeBaie.get(x.globalId) : null;
    if (vide != null && videsPerces.has(vide)) objets[i] = { ...x, baie: { ...x.baie!, percee: true } };
  });
  // Escaliers décomposés : l'IfcStair n'a pas de corps, ses pièces gardent le lien qui les y rattache.
  const escaliersLus = lireEscaliers(f, new Set(entitesLues));
  for (const [i, id] of entitesLues.entries()) {
    const escalier = escaliersLus.pieces.get(id);
    if (escalier) objets[i] = { ...objets[i]!, escalier };
  }

  // Trame : axes des IfcGrid (polylignes ou segments), placés par la grille.
  const axes: AxeIfc[] = [];
  for (const g of parType("IFCGRID")) {
    const Mg = placementObjet(refDe(g.args[5]));
    for (const k of [7, 8, 9]) {
      for (const ar of refsDe(g.args[k])) {
        const a = get(ar);
        const p = polyligne(refDe(a?.args[1]));
        if (p.length < 2) continue;
        const q0 = appliquer(Mg, p[0]![0]!, p[0]![1]!, p[0]![2]!).map((v) => v * echelle) as [number, number, number];
        const q1 = appliquer(Mg, p[p.length - 1]![0]!, p[p.length - 1]![1]!, p[p.length - 1]![2]!).map((v) => v * echelle) as [number, number, number];
        axes.push({ etiquette: texteDe(a?.args[0]) ?? "", a: q0, b: q1 });
      }
    }
  }

  // Géoréférencement : IfcMapConversion (IFC4, IFC4X3), sinon les jeux de propriétés d'IFC2X3.
  let georef: GeoreferencementIfc | null = null;
  const conv = parType("IFCMAPCONVERSION")[0] ?? parType("IFCMAPCONVERSIONSCALED")[0];
  const jeu = (nom: string): Map<string, ArgStep> | null => {
    const ps = parType("IFCPROPERTYSET").find((p) => (texteDe(p.args[2]) ?? "").toLowerCase() === nom.toLowerCase());
    if (!ps) return null;
    return new Map(refsDe(ps.args[4]).flatMap((r) => {
      const pr = get(r);
      return pr?.type === "IFCPROPERTYSINGLEVALUE" ? [[(texteDe(pr.args[0]) ?? "").toLowerCase(), pr.args[2] ?? null] as [string, ArgStep]] : [];
    }));
  };
  const qualite = jeu(JEU_GEOREF);
  const statuts = { statutAltitude: statutLu(texteDe(qualite?.get("statutaltitude"))), statutNord: statutLu(texteDe(qualite?.get("statutnord"))) };
  const hauteurLue = (h: number | null, carte: number | null) =>
    h !== null && carte === null && echelle !== 1 ? { h: null, hSansUnite: h } : { h: h === null ? null : h * (carte ?? 1) };
  // Est et Nord situent l'origine du contexte du modèle : un repère absent, illisible ou décalé ne vaut pas l'origine du projet.
  const contexteALOrigine = (c: EntiteIfcStep | undefined): boolean => {
    const parent = c?.type === "IFCGEOMETRICREPRESENTATIONSUBCONTEXT" ? get(refDe(c.args[6])) : c;
    const wcs = parent?.type === "IFCGEOMETRICREPRESENTATIONCONTEXT" ? get(refDe(parent.args[4])) : undefined;
    if (wcs?.type !== "IFCAXIS2PLACEMENT3D" && wcs?.type !== "IFCAXIS2PLACEMENT2D") return false;
    const origine = get(refDe(wcs.args[0])), xyz = listeDe(origine?.args[0]).map(nombreDe);
    if (origine?.type !== "IFCCARTESIANPOINT" || xyz.length < 2 || xyz.some((v) => v === null)) return false;
    return wcs.args.slice(1).every((a) => a === null || get(refDe(a))?.type === "IFCDIRECTION") && placementAxes(wcs.id).every((v, i) => Math.abs(v - IDENT[i]!) < 1e-9);
  };
  let georefNonEvalue: MotifGeorefNonEvalue | null = null;
  const [est, nord] = [nombreDe(conv?.args[2]), nombreDe(conv?.args[3])];
  if (conv && (est === null || nord === null)) georefNonEvalue = "coordonnees-absentes";
  else if (conv && !contexteALOrigine(get(refDe(conv.args[0])))) georefNonEvalue = "repere-du-contexte";
  else if (conv && est !== null && nord !== null) {
    const crs = get(refDe(conv.args[1]));
    // MapUnit absent : la norme dit « unité du projet », mais des fichiers en millimètres y écrivent des mètres. E, N et
    // Scale restent lus tels quels, comme jusqu'ici ; l'altitude, elle, n'est pas évaluée si le projet n'est pas en mètres.
    const uniteCarte = get(refDe(crs?.args[6]));
    const carte = uniteCarte ? facteurUnite(uniteCarte) : null;
    const haut = nombreDe(conv.args[4]);
    georef = {
      systeme: texteDe(crs?.args[0]) ?? "",
      e: est * (carte ?? 1),
      n: nord * (carte ?? 1),
      ...hauteurLue(haut, carte),
      xAbscisse: nombreDe(conv.args[5]) ?? 1,
      xOrdonnee: nombreDe(conv.args[6]) ?? 0,
      echelle: (nombreDe(conv.args[7]) ?? 1) * (carte === null ? 1 : carte / echelle),
      systemeVertical: texteDe(crs?.args[3]) ?? "",
      ...statuts,
    };
  } else if (!conv) {
    const mc = jeu("ePset_MapConversion");
    const crs = jeu("ePset_ProjectedCRS");
    // IFC2X3 : le jeu ne nomme pas de contexte, celui du projet s'applique.
    const contexte = refsDe(parType("IFCPROJECT")[0]?.args[7]).map((id) => get(id)).find((c) => c?.type === "IFCGEOMETRICREPRESENTATIONCONTEXT") ?? parType("IFCGEOMETRICREPRESENTATIONCONTEXT")[0];
    if (mc && (nombreDe(mc.get("eastings")) === null || nombreDe(mc.get("northings")) === null)) georefNonEvalue = "coordonnees-absentes";
    else if (mc && !contexteALOrigine(contexte)) georefNonEvalue = "repere-du-contexte";
    else if (mc) {
      georef = {
        systeme: texteDe(crs?.get("name")) ?? "",
        e: nombreDe(mc.get("eastings"))!,
        n: nombreDe(mc.get("northings"))!,
        ...hauteurLue(nombreDe(mc.get("orthogonalheight")), /^met(re|er)s?$/i.test(texteDe(crs?.get("mapunit")) ?? "") ? 1 : null),
        xAbscisse: nombreDe(mc.get("xaxisabscissa")) ?? 1,
        xOrdonnee: nombreDe(mc.get("xaxisordinate")) ?? 0,
        echelle: nombreDe(mc.get("scale")) ?? 1,
        systemeVertical: texteDe(crs?.get("verticaldatum")) ?? "",
        ...statuts,
      };
    }
  }

  const nonRepris = creditsNonRepris(entitesLues.map((id) => creditsDe.get(id) ?? []));
  return { ...lireToitures(contenu, f, objets),  ...(escaliersLus.pertes.length ? { pertesEscaliers: escaliersLus.pertes } : {}), schema: f.schema, echelle, ...(uniteNonLue ? { uniteNonLue } : {}), ...(o.metresParUnite !== undefined ? { uniteChoisie: true as const } : {}), etages, ...(nonEvalues.length ? { etagesNonEvalues: nonEvalues.map(({ etage }) => ({ ...etage, objets: objets.filter((o) => o.etage === etage.globalId).length })) } : {}), ...(etagesAmbigus.length ? { etagesAmbigus } : {}), ...(ecartes.length ? { ecartes } : {}), axes, georef, ...(georefNonEvalue ? { georefNonEvalue } : {}), ...reunirCouleursIfc(objets, styles, couleursPerdues), nonLus, partiels, ...(decoupesFaites ? { decoupesFaites } : {}), ...(decoupes.length ? { decoupesNonFaites: decoupes } : {}), ...(nonRepris ? { creditsNonRepris: nonRepris } : {}), espaces: parType("IFCSPACE").length, ...(parType("IFCRELSPACEBOUNDARY").length ? { limitesEspaces: parType("IFCRELSPACEBOUNDARY").length } : {}), sansForme, typesMurs: parType("IFCWALLTYPE").length, jeuxProprietes: jeuxRattaches(), classifications: codesRattaches(), ...(f.ambiguites?.globalIds.size ? { globalIdsDoubles: f.ambiguites.globalIds.size } : {}) };
}

/** Point de base déduit d'un géoréférencement lu : E, N, système, rotation (nord du quadrillage depuis +y). */
export function pointDeBaseDepuisIfc(g: GeoreferencementIfc): PointDeBase | null {
  if (!g.systeme.trim()) return null;
  // L'axe x du projet a pour direction (xAbscisse, xOrdonnee) dans (E, N) : est = (cos r, -sin r) dans le dessin, donc
  // x vu dans (E, N) = (cos r, sin r) → r = atan2(ordonnée, abscisse).
  const r = (Math.atan2(g.xOrdonnee, g.xAbscisse) * 180) / Math.PI;
  const rotation = ((r % 360) + 360) % 360;
  const vertical = g.systemeVertical.trim().slice(0, SYSTEME_VERTICAL_MAX);
  return { e: g.e, n: g.n, systeme: g.systeme.trim().slice(0, 40), ...(vertical ? { systemeVertical: vertical } : {}), rotation: (Math.round(rotation * 1e9) / 1e9) % 360, ...(g.statutNord ? { rotationStatut: g.statutNord } : {}), ...(g.echelle !== 1 && estFacteurProjection(g.echelle) ? { echelle: g.echelle } : {}) };
}

// ---------------------------------------------------------------------------------------------------------------
// Import dans la Planche
// ---------------------------------------------------------------------------------------------------------------

export interface ChoixImportIfc {
  /** (X-402) Reprendre les couleurs du fichier en matières ; absent = non. */
  readonly couleurs?: boolean;
  readonly niveaux: boolean;
  readonly trame: boolean;
  /** Poser le point de base lu ; jamais quand un point de base existe déjà. */
  readonly georef: boolean;
}

export interface ResultatImportIfcStructure {
  readonly pertesToitures?: readonly PerteToitureIfc[];
  /** Escaliers décomposés non rattachés à l'import, avec leur motif. */
  readonly pertesEscaliers?: readonly PerteEscalierIfc[];
  readonly modele: Modele;
  readonly objets: number;
  readonly niveaux: number;
  readonly axes: number;
  readonly pointDeBase: boolean;
  readonly triangles: number;
  readonly ignores: number;
  /** (X-402) Objets peints avec les couleurs du fichier ; absent = choix non fait ou aucune couleur. */
  readonly peints?: number;
}

/** Objets en maillages (un groupe chacun) ; l'étage, la classe et le GlobalId suivent l'objet. */
export function maillagesDeLecture(l: LectureIfcStructure): MaillageLu[] {
  return l.objets.map((o) => ({ nom: o.nom, positions: o.positions, triangles: o.triangles }));
}

export function importerIfcStructure(m: Modele, l: LectureIfcStructure, choix: ChoixImportIfc, fichier: string, niveauImporte?: (globalId: string, id: Id) => void): ResultatImportIfcStructure {
  exigerUniteIfc(l);
  // Un contenu par objet, gardé avec son objet (les objets sans triangle utile ne sont pas posés).
  const paires: { objet: ObjetIfcStructure; contenu: ContenuImporte }[] = [];
  let ignores = 0;
  // Une matière portée par des triangles va sur leurs faces ; celle de tout l'objet va sur l'objet, où elle se change d'un geste.
  const peindre = choix.couleurs === true && l.objets.some((o) => o.peinture !== undefined);
  const { modele: depart, ids: matieres } = peindre ? poserMatieresIfc(m, l.couleurs?.matieres ?? []) : { modele: m, ids: [] };
  for (const objet of l.objets) {
    const c = construireImport([{ nom: objet.nom, positions: objet.positions, triangles: objet.triangles, ...(peindre && typeof objet.peinture === "object" ? { matieres: objet.peinture.map((r) => matieres[r] ?? null) } : {}) }], 1, "Import IFC");
    ignores += c.ignores;
    const contenu = c.contenus[0];
    if (contenu && Object.keys(contenu.contenu.faces).length > 0) paires.push({ objet, contenu });
  }
  const r = poserImport(depart, paires.map((x) => x.contenu), ignores, 1, { format: "ifc", fichier, ...(l.objets.every((o) => o.origine) ? { origines: true as const } : {}) });
  let modele = r.modele;
  if (peindre) {
    const occurrences = { ...modele.racine.occurrences };
    r.occurrences.forEach((id, i) => {
      const p = paires[i]?.objet.peinture, materiau = typeof p === "number" ? matieres[p] : undefined;
      if (materiau) occurrences[id] = { ...occurrences[id]!, materiau };
    });
    modele = { ...modele, racine: { ...modele.racine, occurrences } };
  }
  const identites: Record<Id, IdentiteIfc> = {};
  const parEtage = new Map<string, Id[]>();
  const definitions = { ...modele.definitions };
  r.occurrences.forEach((id, i) => {
    const o = paires[i]?.objet;
    if (!o) return;
    if (/^[0-9A-Za-z_$]{22}$/.test(o.globalId)) identites[id] = { classe: o.classe, globalId: o.globalId, ...(o.baie ? { baie: o.baie } : {}), ...(o.escalier ? { escalier: o.escalier } : {}), ...(o.decoupesNonFaites ? { decoupesNonFaites: o.decoupesNonFaites } : {}) };
    if (o.etage) parEtage.set(o.etage, [...(parEtage.get(o.etage) ?? []), id]);
    // L'origine se pose sur la définition, même sans GlobalId valide : elle suit les copies de l'objet.
    const d = o.origine ? definitions[modele.racine.occurrences[id]?.definition ?? ""] : undefined;
    if (d) definitions[d.id] = { ...d, donnees: { ...d.donnees, [CLE_DONNEES_IFC]: { ...d.donnees?.[CLE_DONNEES_IFC], origine: o.origine } } };
    const cible = o.credits ? definitions[modele.racine.occurrences[id]?.definition ?? ""] : undefined;
    if (cible) definitions[cible.id] = { ...cible, donnees: avecOrigines(cible.donnees, "objet", [{ credits: o.credits! }])! };
  });
  // Le nom de type se range sur le composant, comme une classe choisie ici : ses copies le gardent.
  r.occurrences.forEach((id, i) => {
    const type = paires[i]?.objet.typeObjet, d = definitions[modele.racine.occurrences[id]?.definition ?? ""];
    if (type && d) definitions[d.id] = { ...d, donnees: { ...d.donnees, [CLE_DONNEES_IFC]: { ...d.donnees?.[CLE_DONNEES_IFC], typeObjet: type } } };
  });
  // Vides non percés : dits aussi sur le composant, pour un objet sans GlobalId valide et pour les copies à venir.
  r.occurrences.forEach((id, i) => {
    const vides = paires[i]?.objet.decoupesNonFaites, d = definitions[modele.racine.occurrences[id]?.definition ?? ""];
    if (vides && d) definitions[d.id] = { ...d, donnees: { ...d.donnees, [CLE_DONNEES_IFC]: { ...d.donnees?.[CLE_DONNEES_IFC], decoupesNonFaites: vides } } };
  });
  // Géométrie lue en partie : dit sur le composant, comme les vides non percés.
  r.occurrences.forEach((id, i) => {
    const d = definitions[modele.racine.occurrences[id]?.definition ?? ""];
    if (paires[i]?.objet.enPartie && d) definitions[d.id] = { ...d, donnees: { ...d.donnees, [CLE_DONNEES_IFC]: { ...d.donnees?.[CLE_DONNEES_IFC], enPartie: true } } };
  });
  modele = identifierOccurrencesIfc(scellerImportIfc(m, { ...modele, definitions }), identites).modele;
  let niveaux = 0;
  if (choix.niveaux) {
    const pris = new Set(Object.values(modele.annotations?.niveaux ?? {}).map((n) => n.nom.toLocaleLowerCase("fr")));
    // Q15 : GlobalId d'étage déjà portés par un niveau du document (un second import du même fichier ne rattache pas deux fois le même GlobalId ; le niveau dupliqué reste sans étage d'origine).
    const globalIds = new Set(Object.values(modele.annotations?.niveaux ?? {}).map(globalIdNiveau));
    l.etages.forEach((e, k) => {
      let nom = e.nom.trim().slice(0, 60) || `Niveau ${k + 1}`;
      for (let j = 2; pris.has(nom.toLocaleLowerCase("fr")); j++) nom = `${e.nom.trim().slice(0, 55) || "Niveau"} (${j})`;
      // Le premier étage plus haut, au micromètre écrit : deux étages à la même altitude ont le même.
      const suivant = l.etages.slice(k + 1).find((x) => Math.round((x.altitude - e.altitude) * 1e6) > 0);
      const hauteur = suivant ? Math.round((suivant.altitude - e.altitude) * 1e6) / 1e6 : 3;
      const a = ajouterNiveau(modele, { nom, altitude: Math.round(e.altitude * 1e6) / 1e6, hauteur });
      if (!a.ok) return;
      pris.add(nom.toLocaleLowerCase("fr"));
      modele = a.modele;
      // Q15 : l'étage source reste attaché au niveau par son GlobalId ; la hauteur est déduite de l'étage suivant, ou
      // « non évaluée » pour le dernier (la valeur de 3 m n'est qu'une hauteur de dessin).
      if (estGlobalIdIfc(e.globalId) && !globalIds.has(e.globalId)) {
        globalIds.add(e.globalId);
        const id = a.id;
        modele = modifierAnnotations(modele, (an) => {
          const n = an.niveaux[id]!;
          an.niveaux[id] = { ...n, ifc: { globalId: e.globalId, hauteur: suivant ? "deduite" : "non-evaluee" } };
        }).modele;
      }
      niveaux++;
      niveauImporte?.(e.globalId, a.id);
      const ids = parEtage.get(e.globalId) ?? [];
      if (ids.length > 0) modele = rattacherOccurrencesNiveau(modele, ids, a.id).modele;
    });
  }
  let axes = 0;
  if (choix.trame && l.axes.length > 0) {
    modele = modifierAnnotations(modele, (a, id) => {
      for (const x of l.axes) {
        const d = [x.b[0] - x.a[0], x.b[1] - x.a[1], x.b[2] - x.a[2]];
        const lg = Math.hypot(d[0]!, d[1]!, d[2]!);
        if (lg < 1e-9) continue;
        const g = id("g");
        a.guides[g] = { id: g, genre: "ligne", origine: { x: x.a[0], y: x.a[1], z: x.a[2] }, direction: { x: d[0]! / lg, y: d[1]! / lg, z: d[2]! / lg } };
        if (x.etiquette.trim()) {
          const t = id("t");
          const p = { x: x.a[0], y: x.a[1], z: x.a[2] };
          a.textes[t] = { id: t, genre: "repere", ancre: p, position: p, texte: x.etiquette.trim().slice(0, 40) };
        }
        axes++;
      }
    }).modele;
  }
  let pointDeBase = false;
  if (choix.georef && l.georef && !modele.annotations?.reglages?.pointDeBase) {
    const p = pointDeBaseDepuisIfc(l.georef);
    if (p) {
      modele = modifierAnnotations(modele, (a) => {
        a.reglages = { ...(a.reglages ?? REGLAGES_DEFAUT), pointDeBase: p };
      }).modele;
      pointDeBase = true;
    }
  }
  const pertes = [...(l.pertesToitures ?? [])];
  modele = poserToitures(modele, l, r.occurrences, pertes);
  modele = scellerBaies(modele, r.occurrences);
  const pertesEscaliers = [...(l.pertesEscaliers ?? [])];
  modele = scellerEscaliers(modele, r.occurrences, pertesEscaliers);
  return { ...(pertesEscaliers.length ? { pertesEscaliers } : {}), ...(pertes.length ? { pertesToitures: pertes } : {}), modele, objets: r.objets, niveaux, axes, pointDeBase, triangles: r.triangles, ignores: r.ignores, ...(peindre ? { peints: paires.filter((x) => x.objet.peinture !== undefined).length } : {}) };
}

// ---------------------------------------------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------------------------------------------

export interface OptionsExportIfcStructure {
  readonly schema: SchemaIfc;
  readonly georef: boolean;
  readonly nom: string;
  readonly maintenant: Date;
  /** Niveau de référence (altitude du ±0,00) ; `null` = non déclaré (géoréférencement impossible). */
  readonly reference: number | null;
  /** Système vertical et statut de `reference`. Sans système (ici ou au point de base), rien n'est géoréférencé. */
  readonly qualiteReference?: QualiteAltitude | null;
  /**
   * (IFC-GEO) Point de base tiré du site du projet (`georef-site.ts`), utilisé seulement si la Planche n'en déclare pas ;
   * `site` est le nom du site, écrit dans la description du système projeté ; `echelle`, le facteur de la projection ;
   * `statutNord`, celui du nord de l'emplacement (`null` = non précisé).
   */
  readonly pointDeBaseSite?: { readonly point: PointDeBase; readonly echelle: number; readonly site: string; readonly statutNord: StatutValeur | null };
  /** Preuves déjà qualifiées par l'appelant pour la version exportée. */
  readonly qualificationPoteaux?: OptionsQualificationPoteaux;
}

export interface FouleeIncompleteIfc {
  readonly volee: string;
  readonly nom: string;
  readonly motifs: readonly MotifFouleeIfc[];
}

/** Quantités du métré dans l'export, en nombres d'objets. */
export interface BilanQuantitesIfc { readonly objets: number; readonly nonEvalues: number; readonly recus: number }

export interface ExportIfcStructure {
  readonly pertesToitures?: readonly PerteToitureIfc[];
  /** (LOD-P8) Liens d'ouverture ou dimensions lus à l'import, mais plus attestés : non réécrits, avec leur motif. */
  readonly pertesBaies?: readonly PerteBaieIfc[];
  /** (LOD-P8) Liens baie → ouverture → mur réécrits. */
  readonly liensBaies?: number;
  /** Escaliers importés qui ne sont plus attestés, ou pièces dont les valeurs ne valent plus : non réécrits, avec la pièce et le motif. */
  readonly pertesEscaliers?: readonly PerteEscalierIfc[];
  /** Escaliers importés réécrits avec leur agrégation. */
  readonly escaliersReemis?: number;
  /** Volées des escaliers de la Planche dont une valeur au moins n'est pas écrite, avec leurs motifs. */
  readonly fouleesIncompletes?: readonly FouleeIncompleteIfc[];
  readonly contenu: string;
  readonly nomFichier: string;
  readonly etages: number;
  readonly objets: number;
  readonly locaux: number;
  readonly triangles: number;
  readonly globalIds: readonly string[];
  readonly georef: GeoreferencementIfc | null;
  /** Nombre d'objets par classe écrite. */
  readonly classes: Readonly<Record<string, number>>;
  /** Classes importées ramenées à IfcBuildingElementProxy (inconnues du schéma choisi). */
  readonly ramenees: number;
  /** GlobalId en double (objet importé copié) : un nouveau GlobalId est écrit. */
  readonly renouveles: number;
  /** (F16, lot 0) Baies écrites en IfcDoor ou IfcWindow, sans géométrie propre (comptées à part des objets). */
  readonly baies: number;
  /** (F16, lot 0) Objets écrits en IfcBuildingElementProxy (sans classe, ou classe importée ramenée). */
  readonly generiques: number;
  /** (F16, lot 1) Types de murs écrits (IfcWallType, couches en IfcMaterialLayerSet). */
  readonly typesMurs: number;
  /** (F16, lot 2) Jeux de propriétés écrits (IfcPropertySet, IfcElementQuantity), données d'extension comprises. */
  readonly jeuxProprietes: number;
  /** (FAA-512) Quantités du métré : objets mesurés, objets sans volume évalué (rien écrit), objets gardant leur jeu reçu. */
  readonly quantites: BilanQuantitesIfc;
  /** (FAB-466) Appareils et câbles électriques, sans corps : comptés à part des objets et des classes. */
  readonly electricite?: BilanElectriciteIfc;
  /** (PL1-231) Matières peintes écrites en couleur ; absent si rien n'est peint. */
  readonly matieres?: BilanMatieresIfc;
  /** (F16, lot 4) Codes de classification écrits (paires objet, IfcClassificationReference). */
  readonly classifications: number;
  /** (F17, lot 7) Limites des espaces écrites (IfcRelSpaceBoundary), seulement si la Planche a des zones thermiques. */
  readonly limitesEspaces?: number;
  /** Relevé indépendant des IfcColumn écrits, sans ajout de données au STEP. */
  readonly poteauxQualifies?: readonly PoteauIfcQualifie[];
}

// ---------------------------------------------------------------------------------------------------------------
// (F16 BIM, lot 0) Classe IFC de chaque objet
// ---------------------------------------------------------------------------------------------------------------

/** D'où vient la classe IFC d'un objet : rien n'est deviné, un objet sans classe reste générique. */
export type OrigineClasseIfc = "importee" | "mur" | "dalle" | "toiture" | "escalier" | "garde-corps" | "rampe" | "choisie" | "generique";
/** Classe donnée par défaut, qu'on peut changer dans la rubrique BIM : objet sans classe, garde-corps, rampe, classe choisie. */
export const classeAuChoix = (o: OrigineClasseIfc): boolean => o === "generique" || o === "choisie" || o === "garde-corps" || o === "rampe";

export interface ClasseObjetIfc {
  /** Classe écrite (casse IFC, sans « StandardCase ») ; IfcBuildingElementProxy pour un objet générique. */
  readonly classe: string;
  readonly origine: OrigineClasseIfc;
  /** Classe importée inconnue du schéma d'écriture, ramenée à IfcBuildingElementProxy. */
  readonly ramenee: boolean;
  /** (F16, lot 1) Nom de type (ObjectType) : choisi avec la classe, ou lu dans le fichier d'un objet importé. */
  readonly type?: string;
  /** Type importé dont le PredefinedType n'était pas USERDEFINED : réécrit sans. */
  readonly typeSansUtilisateur?: true;
  /** (IP-4c) Palier déclaré : IfcSlab de PredefinedType LANDING, gardé même avec un nom de type. */
  readonly predefini?: "LANDING";
  /** (FAA-279) Type prédéfini que la fiche de l'ouvrage établit : garde-corps, forme en plan d'une rampe. */
  readonly forme?: string;
}

/**
 * (F16, lot 1) Classes qu'on choisit à la main dans la rubrique BIM d'Info entité : celles que l'export sait écrire, hors
 * celles que posent les outils (mur, dalle, toiture, escalier complet, porte et fenêtre). Liste fermée, aucune table de
 * classification (lot 4). (IP-4c) Une volée, un palier ou une rampe déclarés restent des volumes : aucun IfcStair, aucune
 * agrégation, aucune contremarche ni aucun giron n'en est déduit.
 */
export const CLASSES_IFC_CHOISIES = ["IfcBuildingElementProxy", "IfcColumn", "IfcBeam", "IfcCovering", "IfcRailing", "IfcPlate", "IfcMember", "IfcFooting", "IfcFurnishingElement",
  "IfcStairFlight", "IfcSlab.LANDING", "IfcRamp", "IfcRampFlight"] as const;
/** (IP-4c) Pièces d'escalier et de rampe déclarées à la main ; « IfcSlab.LANDING » est le palier. Montrées en un groupe. */
export const CLASSES_IFC_CIRCULATION: readonly ClasseIfcChoisie[] = ["IfcStairFlight", "IfcSlab.LANDING", "IfcRamp", "IfcRampFlight"];
export type ClasseIfcChoisie = (typeof CLASSES_IFC_CHOISIES)[number];
/** Choix de la liste qui correspond à une classe lue (le palier se distingue d'une dalle par son PredefinedType). */
export const choixClasseIfc = (c: { readonly classe: string; readonly predefini?: "LANDING" }): string => (c.predefini ? `${c.classe}.${c.predefini}` : c.classe);
const estClasseChoisie = (c: string): c is ClasseIfcChoisie => (CLASSES_IFC_CHOISIES as readonly string[]).includes(c);

/** Ce que la rubrique BIM permet sur un objet de la racine : classe fixe (objet d'architecture, objet importé) ou choisie. */
export function classeModifiable(m: Modele, occurrence: Id): boolean {
  if (!m.racine.occurrences[occurrence]) return false;
  return classeAuChoix(classeurIfc(m)(occurrence).origine);
}

/**
 * (F16, lot 1) Classe l'objet : la classe et le type se posent sur sa définition (toutes les occurrences d'un composant
 * changent ensemble). « Générique » sans type retire la classe choisie, sauf pour un garde-corps ou une rampe, qui ont la
 * leur sans rien choisir. Refusé pour un objet dont la classe est fixe.
 */
export function classerObjetIfc(m: Modele, occurrence: Id, classe: string, type: string, longueurMax = 64): { readonly ok: true; readonly modele: Modele } | { readonly ok: false; readonly erreur: "fixe" | "classe" | "type" } {
  if (!classeModifiable(m, occurrence)) return { ok: false, erreur: "fixe" };
  if (!estClasseChoisie(classe)) return { ok: false, erreur: "classe" };
  const t = type.trim(), id = m.racine.occurrences[occurrence]!.definition;
  // Un type plus long que la saisie, recopié d'un fichier par le pinceau, se garde quand on le renvoie tel quel.
  if (t.length > longueurMax && t !== m.definitions[id]!.classeIfc?.type?.trim()) return { ok: false, erreur: "type" };
  return { ok: true, modele: { ...m, definitions: { ...m.definitions, [id]: definitionClassee(m.definitions[id]!, classe, t, definitionsAClasse(m).has(id)) } } };
}

/** Définitions des garde-corps et des rampes : « Générique » y est un choix, et non le retour à une absence de classe. */
const definitionsAClasse = (m: Modele): ReadonlySet<Id> => new Set([...gardeCorpsDuModele(m), ...rampesDuModele(m)].map((x) => m.racine.occurrences[x.occurrence]!.definition));

function definitionClassee(d: Definition, classe: ClasseIfcChoisie, type: string, aClasse: boolean): Definition {
  const { classeIfc: _avant, ...reste } = d;
  // Retour au générique : la classe choisie est retirée de la définition.
  if (classe === "IfcBuildingElementProxy" && !type && !aClasse) return reste;
  return { ...reste, classeIfc: { ...(classe === "IfcSlab.LANDING" ? { classe: "IfcSlab", predefini: "LANDING" as const } : { classe }), ...(type ? { type } : {}), faces: empreinteFaces(d.contenu) } };
}

/**
 * (IP-4c) Classe plusieurs objets ensemble, en un seul état : chacun garde son nom de type. Un objet dont la classe est
 * fixe (mur, objet importé…) n'est pas touché et n'est pas compté dans `classes`.
 */
export function classerObjetsIfc(m: Modele, occurrences: readonly Id[], classe: string): { readonly ok: true; readonly modele: Modele; readonly classes: number } | { readonly ok: false; readonly erreur: "fixe" | "classe" } {
  if (!estClasseChoisie(classe)) return { ok: false, erreur: "classe" };
  const { modifiables } = selectionAClasser(m, occurrences);
  if (!modifiables.length) return { ok: false, erreur: "fixe" };
  const definitions = { ...m.definitions }, aClasse = definitionsAClasse(m);
  for (const id of new Set(modifiables.map((x) => m.racine.occurrences[x]!.definition))) definitions[id] = definitionClassee(definitions[id]!, classe, definitions[id]!.classeIfc?.type ?? "", aClasse.has(id));
  return { ok: true, modele: { ...m, definitions }, classes: modifiables.length };
}

export interface ClasseSelection {
  readonly classe: string;
  readonly predefini?: "LANDING";
  readonly origine: OrigineClasseIfc;
  readonly nombre: number;
}

/** (IP-4c) Objets de la sélection dont la classe se choisit, ceux dont elle est fixe, et le choix commun (`null` : plusieurs). */
export function selectionAClasser(m: Modele, occurrences: readonly Id[]): { readonly modifiables: readonly Id[]; readonly fixes: number; readonly choix: string | null; /** Occurrences hors sélection qui partagent une de ces définitions. */ readonly liees: number; /** Classes de toute la sélection, avec leur nombre d'objets, dans l'ordre de la sélection. */ readonly classes: readonly ClasseSelection[] } {
  const classeDe = classeurIfc(m);
  const objets = [...new Set(occurrences)].filter((id) => m.racine.occurrences[id]);
  const toutes = objets.map((id) => [id, classeDe(id)] as const);
  const parCode = new Map<string, ClasseSelection>();
  for (const [, c] of toutes) {
    const code = choixClasseIfc(c);
    const deja = parCode.get(code);
    // Une même classe choisie ici et lue d'un fichier compte une fois, sous l'origine qui a un nom en clair.
    const { classe, predefini, origine } = deja && deja.origine !== "importee" ? deja : c;
    parCode.set(code, { classe, ...(predefini ? { predefini } : {}), origine, nombre: (deja?.nombre ?? 0) + 1 });
  }
  const lues = toutes.filter(([, c]) => classeAuChoix(c.origine));
  const choix = new Set(lues.map(([, c]) => choixClasseIfc(c)));
  const definitions = new Set(lues.map(([id]) => m.racine.occurrences[id]!.definition));
  const partagees = Object.values(m.racine.occurrences).filter((o) => definitions.has(o.definition)).length;
  return { modifiables: lues.map(([id]) => id), fixes: objets.length - lues.length, choix: choix.size === 1 ? [...choix][0]! : null, liees: partagees - lues.length, classes: [...parCode.values()] };
}

/**
 * Seule lecture de la classe IFC d'un objet de la racine, pour l'export, l'aperçu du panneau et le contrôle : la classe
 * importée d'abord (classe et GlobalId gardés), puis l'objet d'architecture (mur → IfcWall, dalle → IfcSlab, toiture →
 * IfcRoof, escalier → IfcStair) ; la classe choisie ensuite, puis celle d'un garde-corps (IfcRailing) ou d'une rampe (IfcRamp), que
 * l'utilisateur peut donc remplacer ; sinon générique.
 */
/** Occurrences des escaliers natifs V2 dont le groupe existe encore. */
function escaliersV2Ecrits(m: Modele): Id[] {
  return Object.values(m.annotations?.escaliersV2 ?? {}).map((x) => x.occurrence).filter((id) => m.racine.occurrences[id] && !m.racine.occurrences[id]!.ifc);
}

/**
 * Revue de A sur #890 (P2, IFC par typologie) : l'export général écrit un escalier natif V2 à volées déclarées avec la
 * même décomposition que l'export dédié (IfcStair agrégeant volées et paliers). Sans déclaration, ou si la
 * décomposition est refusée, il reste un IfcStair d'un seul tenant, et le motif est gardé.
 */
function decompositionsGenerales(m: Modele): Map<Id, DecompositionEscalier> {
  const r = new Map<Id, DecompositionEscalier>();
  for (const x of Object.values(m.annotations?.escaliersV2 ?? {})) {
    if (!x.liaison || !m.racine.occurrences[x.occurrence] || m.racine.occurrences[x.occurrence]!.ifc) continue;
    try {
      // Contre-revue de A (P2) : l'export général garde aussi les supports déclarés (appuis, limons), en IfcMember
      // agrégés à l'escalier ; aucune pièce déclarée ne disparaît.
      const d = decomposerEscalier(m, x.occurrence, { supports: true });
      if (d.ok) r.set(x.occurrence, d.escalier);
    } catch { /* décomposition indisponible : IfcStair d'un seul tenant */ }
  }
  return r;
}

function escaliersV2SansVolees(m: Modele, ecrits: ReadonlySet<Id>): { escaliersSansVolees: number; escaliersDecomposables: number; voleesDeclarees: number; escaliersDecomposes: number; voleesDecomposees: number } {
  // Volées déclarées par escalier (liaison native) : la notice compte des volées, pas des escaliers (un L en déclare 2).
  const volees = new Map(Object.values(m.annotations?.escaliersV2 ?? {}).filter((x) => x.liaison)
    .map((x) => [x.occurrence, x.liaison!.declaration.volees.length] as const));
  const ecritsV2 = escaliersV2Ecrits(m).filter((id) => ecrits.has(id));
  const decomposes = decompositionsGenerales(m);
  const avec = ecritsV2.filter((id) => decomposes.has(id));
  const sans = ecritsV2.filter((id) => !decomposes.has(id));
  // `escaliersDecomposables` : déclarés mais dont la décomposition est refusée (écrits d'un seul tenant).
  const lies = sans.filter((id) => volees.has(id));
  return { escaliersSansVolees: sans.length, escaliersDecomposables: lies.length,
    voleesDeclarees: lies.reduce((s, id) => s + volees.get(id)!, 0),
    escaliersDecomposes: avec.length,
    voleesDecomposees: avec.reduce((s, id) => s + decomposes.get(id)!.parties.filter((p) => p.classe === "IfcStairFlight").length, 0) };
}

/**
 * Escaliers importés tels que l'export les écrira. Un exemplaire réimporté à côté de l'original, ou dont l'identité est
 * portée par un autre objet de la Planche, est écrit pièce par pièce : c'est dit avant l'export, avec le même motif.
 */
function escaliersImportesAvantExport(m: Modele, ecrits: ReadonlySet<Id>) {
  const { groupes, pertes } = preparerEscaliersImportes(m, ecrits);
  const annoncees: { escalier: string | null; nomEscalier: string | null; piece: string | null; nomPiece: string | null; motif: MotifEscalierModifie | "identite-reservee" }[] = [...pertes];
  if (!groupes.length) return { groupes, pertes: annoncees };
  const decomposes = decompositionsGenerales(m);
  const pieces = new Set(groupes.flatMap((g) => g.pieces));
  // Identités écrites avant ces escaliers : nos escaliers décomposés, puis chaque autre objet.
  const pris = new Set([...decomposes.values()].flatMap((e) => [e.globalId, relationParties(e.globalId), ...e.parties.map((p) => p.globalId)]));
  for (const id of ecrits) if (!decomposes.has(id) && !pieces.has(id)) pris.add(m.racine.occurrences[id]?.ifc?.globalId ?? guidIfc(`objet|${id}`));
  const guidsPieces = new Set([...pieces].map((id) => m.racine.occurrences[id]!.ifc!.globalId));
  const gardes = groupes.filter(({ lien, pieces: ids }) => {
    const libre = lien.escalier !== lien.relation && [lien.escalier, lien.relation].every((g) => !pris.has(g) && !guidsPieces.has(g))
      && !ids.some((id) => pris.has(m.racine.occurrences[id]!.ifc!.globalId));
    if (libre) pris.add(lien.escalier).add(lien.relation);
    else annoncees.push({ escalier: lien.escalier, nomEscalier: lien.nom, piece: null, nomPiece: null, motif: "identite-reservee" });
    return libre;
  });
  return { groupes: gardes, pertes: annoncees };
}
/** Identité de l'agrégation d'un de nos escaliers décomposés. */
const relationParties = (escalier: string): string => guidIfc("parties|" + escalier);

/** Nom de type gardé à l'import, relu sans confiance : une donnée d'une autre forme n'est pas un type. */
function typeObjetGarde(d: Pick<Modele["definitions"][Id], "donnees"> | undefined): TypeObjetIfc | null {
  const v = d?.donnees?.[CLE_DONNEES_IFC]?.["typeObjet"] as Partial<TypeObjetIfc> | null | undefined;
  return v && typeof v === "object" && typeof v.nom === "string" && v.nom.trim() ? { nom: v.nom, utilisateur: v.utilisateur === true } : null;
}

/**
 * Forme en plan d'une rampe intacte, dans les mots d'IfcRampTypeEnum (les mêmes dans les trois schémas) : un ou deux
 * tronçons droits, un quart tournant, deux quarts tournants du même côté. Toute autre forme reste sans type prédéfini.
 */
function formeRampe(m: Modele, r: Rampe): string | undefined {
  const t = rampeIntacte(m, r) ? tronconsEnPlan(r.points, r) : null;
  if (!t) return undefined;
  // Virage entre deux tronçons : 0 tout droit, 1 à gauche, -1 à droite.
  const virages = t.slice(1).map((x, i) => Math.round(t[i]!.u.x * x.u.y - t[i]!.u.y * x.u.x)).join();
  return ({ "": "STRAIGHT_RUN_RAMP", "0": "TWO_STRAIGHT_RUN_RAMP", "1": "QUARTER_TURN_RAMP", "-1": "QUARTER_TURN_RAMP", "1,1": "TWO_QUARTER_TURN_RAMP", "-1,-1": "TWO_QUARTER_TURN_RAMP" } as Readonly<Record<string, string>>)[virages];
}

export function classeurIfc(m: Modele): (id: Id) => ClasseObjetIfc {
  const archi = new Map<Id, OrigineClasseIfc>();
  for (const w of mursDuModele(m)) archi.set(w.occurrence, "mur");
  for (const d of dallesDuModele(m)) archi.set(d.occurrence, "dalle");
  for (const t of toituresDuModele(m)) archi.set(t.occurrence, "toiture");
  for (const x of escaliersDuModele(m)) archi.set(x.occurrence, "escalier");
  // Escaliers natifs V2 (F07.4, LOD-1) : la classe IfcStair est gardée à l'export général ; à volées déclarées et
  // décomposition vérifiée, ils y sont écrits avec leurs volées et paliers, sinon d'un seul tenant (escaliersSansVolees).
  for (const x of escaliersV2Ecrits(m)) archi.set(x, "escalier");
  // Garde-corps et rampes (FAA-279) : leur outil dit ce qu'ils sont, mais une classe choisie à la main l'emporte.
  const parFiche = new Map<Id, { readonly classe: string; readonly origine: "garde-corps" | "rampe"; readonly forme?: string }>();
  for (const g of gardeCorpsDuModele(m)) parFiche.set(g.occurrence, { classe: "IfcRailing", origine: "garde-corps", forme: "GUARDRAIL" });
  for (const r of rampesDuModele(m)) {
    const forme = formeRampe(m, r);
    parFiche.set(r.occurrence, { classe: "IfcRamp", origine: "rampe", ...(forme ? { forme } : {}) });
  }
  const PAR_ORIGINE: Readonly<Record<string, string>> = { mur: "IfcWall", dalle: "IfcSlab", toiture: "IfcRoof", escalier: "IfcStair" };
  return (id) => {
    const occ = id === "racine" ? undefined : m.racine.occurrences[id];
    if (occ?.ifc) {
      const c = SANS_STANDARD(occ.ifc.classe);
      const lu = typeObjetGarde(m.definitions[occ.definition]);
      const type = lu ? { type: lu.nom, ...(lu.utilisateur ? {} : { typeSansUtilisateur: true as const }) } : {};
      return FINS[c] ? { classe: c, origine: "importee", ramenee: false, ...type } : { classe: "IfcBuildingElementProxy", origine: "importee", ramenee: true, ...type };
    }
    const o = archi.get(id);
    if (o) return { classe: PAR_ORIGINE[o]!, origine: o, ramenee: false };
    // (F16, lot 1) Classe choisie dans la rubrique BIM, posée sur la définition.
    const choisie = occ ? m.definitions[occ.definition]?.classeIfc : undefined;
    const fiche = parFiche.get(id);
    if (choisie && FINS[choisie.classe]) return { classe: choisie.classe, origine: "choisie", ramenee: false, ...(choisie.type ? { type: choisie.type } : fiche?.forme && fiche.classe === choisie.classe ? { forme: fiche.forme } : {}), ...(choisie.predefini ? { predefini: choisie.predefini } : {}) };
    if (fiche) return { ...fiche, ramenee: false };
    return { classe: "IfcBuildingElementProxy", origine: "generique", ramenee: false };
  };
}

/** Baie écrite dans l'IFC : IfcDoor (porte, porte-fenêtre) ou IfcWindow, sans géométrie propre (le trou reste au mur). */
export interface BaieIfc {
  /** Repère de la baie (P1, F1, PF1). */
  readonly repere: Id;
  readonly classe: "IfcDoor" | "IfcWindow";
  readonly genre: Exclude<GenreBaie, "ouverture">;
  /** Occurrence du mur hôte. */
  readonly mur: Id;
  readonly niveau: Id | undefined;
  readonly largeur: number;
  readonly hauteur: number;
  /** Coin bas du trou, côté gauche du mur, au début de la baie (coordonnées monde). */
  readonly origine: { readonly x: number; readonly y: number; readonly z: number };
  /** Direction de l'axe du mur le long de la baie (unitaire, en plan). */
  readonly direction: { readonly x: number; readonly y: number };
  readonly globalId: string;
}

/**
 * Baies des murs exportés, dans l'ordre des murs puis des baies ; une « ouverture » n'est que le trou du mur.
 * La transformation que garde l'occurrence du mur (mise à l'échelle, rotation hors du plan : un déplacement en plan
 * reconstruit le mur) s'applique à la baie comme au maillage du mur. Une baie qui n'en sort plus debout (montant
 * vertical, linteau horizontal) ne peut pas être placée sans corps : elle n'est pas écrite et le contrôle la nomme
 * (`baiesHorsPlanIfc`), au lieu d'un élément détaché de son mur.
 */
export function baiesIfc(m: Modele, murs: ReadonlySet<Id> | null = null): BaieIfc[] {
  return releveBaies(m, murs).baies;
}

/** Repères des baies que l'export n'écrit pas : leur mur a été incliné ou déformé hors du plan. */
export function baiesHorsPlanIfc(m: Modele, murs: ReadonlySet<Id> | null = null): string[] {
  return releveBaies(m, murs).horsPlan;
}

function releveBaies(m: Modele, murs: ReadonlySet<Id> | null): { baies: BaieIfc[]; horsPlan: string[] } {
  const r: BaieIfc[] = [];
  const horsPlan: string[] = [];
  for (const w of [...mursDuModele(m)].sort((a, b) => a.occurrence.localeCompare(b.occurrence))) {
    const occ = m.racine.occurrences[w.occurrence];
    if (!occ || occ.masquee || (murs && !murs.has(w.occurrence))) continue;
    const T = occ.transformation;
    for (const b of w.baies ?? []) {
      if (b.genre === "ouverture") continue;
      const t = traceBaie(m, w, b);
      if (!t) continue;
      // Repère saisi dans le panneau des baies (celui des dessins), sinon le repère attribué (P1, F1, PF1).
      const repere = b.repere ?? b.id;
      const [a0, a1] = [t.trou[0]!, t.trou[1]!];
      const p0 = appliquerMatrice(T, a0);
      const p1 = appliquerMatrice(T, a1);
      const ph = appliquerMatrice(T, { x: a0.x, y: a0.y, z: a0.z + b.hauteur });
      const largeur = Math.hypot(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z);
      const hauteur = Math.hypot(ph.x - p0.x, ph.y - p0.y, ph.z - p0.z);
      if (!(largeur > 0) || !(hauteur > 0)) continue;
      const tol = 1e-6 * Math.max(1, largeur, hauteur);
      const debout = Math.abs(p1.z - p0.z) <= tol && Math.hypot(ph.x - p0.x, ph.y - p0.y) <= tol && ph.z > p0.z;
      if (!debout) {
        horsPlan.push(repere);
        continue;
      }
      // Une transformation identique (cas courant) rend les dimensions saisies telles quelles.
      const arrondi = (v: number, saisi: number) => (Math.abs(v - saisi) <= 1e-9 ? saisi : v);
      r.push({
        repere,
        classe: b.genre === "fenetre" ? "IfcWindow" : "IfcDoor",
        genre: b.genre,
        mur: w.occurrence,
        niveau: occ.niveau,
        largeur: arrondi(largeur, b.largeur),
        hauteur: arrondi(hauteur, b.hauteur),
        origine: { x: p0.x, y: p0.y, z: p0.z },
        direction: { x: (p1.x - p0.x) / largeur, y: (p1.y - p0.y) / largeur },
        globalId: guidIfc(`baie|${w.id}|${b.id}`),
      });
    }
  }
  return { baies: r, horsPlan };
}

/** (F16, lot 1) Ce que montre la rubrique BIM d'Info entité pour un objet de la racine (lecture seule, rien n'est calculé à l'écran). */
export interface RubriqueBim {
  readonly classe: string;
  /** (IP-4c) Palier, déclaré ou lu à l'import. */
  readonly predefini?: "LANDING";
  readonly origine: OrigineClasseIfc;
  /** Classe choisie à la main (liste fermée) ; sinon fixe. */
  readonly modifiable: boolean;
  /** Nom de type choisi (objet classé à la main). */
  readonly type: string | null;
  /** Type de mur écrit en IfcWallType (mur conforme à son type). */
  readonly typeMur: string | null;
  readonly globalId: string;
  /** (LOD-V) Vides déclarés par le fichier reçu et non percés ; 0 = aucun. */
  readonly videsNonPerces: number;
  /** Une partie de sa géométrie n'a pas été lue à l'import ; absent = lue en entier. */
  readonly enPartie?: true;
  /** Occurrences de la définition (la classe choisie vaut pour toutes). */
  readonly occurrences: number;
  /** (F16, lot 2) Jeux de propriétés de la définition, saisis ou lus à l'import, dans leur ordre. */
  readonly proprietes: readonly JeuProprietesIfc[];
  /** (F16, lot 4) Codes de classification de la définition, un par table. */
  readonly classifications: readonly ClassificationObjet[];
  /** Données attachées par les extensions (objet et définition), hors données IFC, en lecture seule. */
  readonly donnees: readonly { readonly extension: string; readonly valeurs: readonly (readonly [string, ValeurDonnee | object])[] }[];
  /** Baies d'un mur : repère, classe, largeur et hauteur écrites. */
  readonly baies: readonly { readonly repere: string; readonly classe: "IfcDoor" | "IfcWindow"; readonly largeur: number; readonly hauteur: number }[];
}

export function rubriqueBim(m: Modele, occurrence: Id): RubriqueBim | null {
  const occ = m.racine.occurrences[occurrence];
  if (!occ) return null;
  const def = m.definitions[occ.definition];
  const c = classeurIfc(m)(occurrence);
  const typeMurId = typesDesMurs(m).get(occurrence);
  const proprietes = def ? jeuxProprietesDe(m, occ.definition) : [];
  const occurrences = Object.values(m.racine.occurrences).filter((o) => o.definition === occ.definition).length;
  // Palier importé : dit seulement tant que l'export l'écrit encore ainsi.
  const palierImporte = occ.ifc?.escalier && preparerEscaliersImportes(m, new Set([occurrence])).intactes.get(occurrence)?.type === "LANDING";
  return {
    classe: c.classe,
    ...(c.predefini || palierImporte ? { predefini: "LANDING" as const } : {}),
    origine: c.origine,
    modifiable: classeAuChoix(c.origine),
    type: c.type ?? null,
    typeMur: typeMurId ? (m.annotations?.typesMurs?.[typeMurId]?.nom ?? null) : null,
    globalId: occ.ifc?.globalId ?? guidIfc(`objet|${occurrence}`),
    videsNonPerces: videsNonPercesDe(occ, m.definitions[occ.definition]),
    ...(importeEnPartieDe(def) ? { enPartie: true as const } : {}),
    occurrences,
    proprietes,
    classifications: classificationsDe(m, occ.definition),
    donnees: donneesExtensions(m, occurrence),
    baies: baiesIfc(m, new Set([occurrence])).map((b) => ({ repere: b.repere, classe: b.classe, largeur: b.largeur, hauteur: b.hauteur })),
  };
}

/**
 * (F16, lot 1) Occurrence de mur → type de mur, pour les murs encore conformes à leur type : mêmes couches, et géométrie
 * aux dimensions posées (un mur mis à l'échelle n'a plus l'épaisseur des couches de son type : sans type, Codex #637).
 */
function typesDesMurs(m: Modele): Map<Id, Id> {
  const r = new Map<Id, Id>();
  for (const w of mursDuModele(m)) if (w.type && m.annotations?.typesMurs?.[w.type] && murConformeAuType(m, w) === true && dimensionsMurConservees(m, w)) r.set(w.occurrence, w.type);
  return r;
}

/**
 * Rang, après `Tag`, de l'attribut qui dit le type prédéfini (PredefinedType, ShapeType) et admet USERDEFINED ; `null` si
 * la classe n'en a pas dans ce schéma. En IFC2X3, l'argument d'IfcBuildingElementProxy est CompositionType et le
 * ShapeType d'IfcRoof n'a pas de valeur USERDEFINED.
 */
function rangTypePredefini(classe: string, ifc2x3: boolean): number | null {
  if (ifc2x3) return ["IfcSlab", "IfcStair", "IfcRamp", "IfcRailing", "IfcCovering", "IfcFooting"].includes(classe) ? 0 : null;
  if (classe === "IfcFurnishingElement") return null;
  return classe === "IfcDoor" || classe === "IfcWindow" ? 2 : classe === "IfcStairFlight" ? 4 : 0;
}

/** Nom de type d'un objet lu (ObjectType), et si son type prédéfini est USERDEFINED. */
function typeObjetLu(e: EntiteIfcStep, classe: string, ifc2x3: boolean): { readonly typeObjet?: TypeObjetIfc } {
  const nom = texteDe(e.args[4]);
  if (!nom?.trim()) return {};
  const rang = rangTypePredefini(classe, ifc2x3);
  return { typeObjet: { nom, utilisateur: rang !== null && enumDe(e.args[8 + rang]) === "USERDEFINED" } };
}

/** Fin des arguments d'un objet ; avec un type d'utilisateur (F16, lot 1), le type prédéfini devient USERDEFINED. */
function finAvecType(classe: string, ifc2x3: boolean, type: boolean): string {
  const fin = ifc2x3 ? FINS[classe]!.ifc2x3 : FINS[classe]!.ifc4;
  const rang = rangTypePredefini(classe, ifc2x3);
  if (!type || rang === null) return fin;
  return fin.split(",").map((x, i) => (i === rang + 1 ? ".USERDEFINED." : x)).join(",");
}

/** Fin des arguments après `Tag`, par classe et par schéma (PredefinedType et attributs propres). */
const FINS: Readonly<Record<string, { readonly ifc2x3: string; readonly ifc4: string }>> = {
  IfcWall: { ifc2x3: "", ifc4: ",.NOTDEFINED." },
  IfcSlab: { ifc2x3: ",$", ifc4: ",.NOTDEFINED." },
  IfcBeam: { ifc2x3: "", ifc4: ",.NOTDEFINED." },
  IfcColumn: { ifc2x3: "", ifc4: ",.NOTDEFINED." },
  IfcDoor: { ifc2x3: ",$,$", ifc4: ",$,$,.NOTDEFINED.,.NOTDEFINED.,$" },
  IfcWindow: { ifc2x3: ",$,$", ifc4: ",$,$,.NOTDEFINED.,.NOTDEFINED.,$" },
  IfcRoof: { ifc2x3: ",.NOTDEFINED.", ifc4: ",.NOTDEFINED." },
  IfcStair: { ifc2x3: ",.NOTDEFINED.", ifc4: ",.NOTDEFINED." },
  IfcStairFlight: { ifc2x3: ",$,$,$,$", ifc4: ",$,$,$,$,.NOTDEFINED." },
  IfcRamp: { ifc2x3: ",.NOTDEFINED.", ifc4: ",.NOTDEFINED." },
  IfcRampFlight: { ifc2x3: "", ifc4: ",.NOTDEFINED." },
  IfcRailing: { ifc2x3: ",$", ifc4: ",.NOTDEFINED." },
  IfcCovering: { ifc2x3: ",$", ifc4: ",.NOTDEFINED." },
  IfcPlate: { ifc2x3: "", ifc4: ",.NOTDEFINED." },
  IfcMember: { ifc2x3: "", ifc4: ",.NOTDEFINED." },
  IfcFooting: { ifc2x3: ",.NOTDEFINED.", ifc4: ",.NOTDEFINED." },
  IfcBuildingElementProxy: { ifc2x3: ",$", ifc4: ",.NOTDEFINED." },
  IfcFurnishingElement: { ifc2x3: "", ifc4: "" },
};
/** Attributs propres d'une pièce d'escalier importée encore intacte : tels que lus, absents s'ils l'étaient. */
function finPieceEscalier(classe: string, ifc2x3: boolean, p: PieceEscalierPosee, utilisateur: boolean): string | null {
  if (classe === "IfcSlab") return p.type === "LANDING" ? ",.LANDING." : null;
  return classe === "IfcStairFlight" ? finVolee(ifc2x3, p.foulee, p.type, utilisateur) : null;
}

/**
 * Attributs propres d'IfcStairFlight, dans l'ordre du schéma : NumberOfRiser (IFC2X3) ou NumberOfRisers, NumberOfTreads,
 * RiserHeight, TreadLength, puis PredefinedType depuis IFC4. Longueurs en mètres, l'unité du projet écrit.
 */
function finVolee(ifc2x3: boolean, f: FouleeLueIfc | null, type: string | null, utilisateur = false): string {
  const compte = (x: number | null | undefined) => (Number.isSafeInteger(x) ? String(x) : "$");
  const longueur = (x: number | null | undefined) => (typeof x === "number" && x >= 0.000001 && x < 1e21 ? reel(x) : "$");
  return `,${compte(f?.contremarches)},${compte(f?.marches)},${longueur(f?.hauteur)},${longueur(f?.giron)}${ifc2x3 ? "" : `,${typeVoleeIfc(type, utilisateur)}`}`;
}

/** (F16, lot 5) Classes que l'écrivain sait écrire (objets et baies) : seules admises dans un fichier d'exigences. */
export const CLASSES_IFC_ECRITES: readonly string[] = Object.keys(FINS);
export const CLASSES_EXPORT: readonly string[] = Object.keys(FINS);

const reel = (x: number, decimales = 6): string => {
  const v = Math.abs(x) < 0.5 * 10 ** -decimales ? 0 : x;
  const t = v.toFixed(decimales).replace(/0+$/, "");
  return t.endsWith(".") ? t : t.includes(".") ? t : `${t}.`;
}

function maillagesIfc(m: Modele) {
  const supports = new Set(locauxTries(m).flatMap(l => l.ifc?.support && solLocalIfc(m,l) && mesurerLocal(m,l).niveau ? [l.ifc.support.occurrence] : []));
  return maillagesPlanche(m, { matieres: true }).filter(x => !supports.has(x.id));
}

export function exporterIfcStructure(m: Modele, o: OptionsExportIfcStructure, espacesEmis?: Map<Id, string>): ExportIfcStructure {
  const variante = varianteComptee(m);
  m = modeleCompte(m);
  return ecrireStructure(m,o,[...decompositionsGenerales(m).values()],espacesEmis,variante);
}

/** Export isolé. Le parent, sans corps, n'est pas recompté dans les objets géométriques. */
export function exporterEscalierIfcDecompose(m: Modele, occurrence: Id,
  options: { schema: "IFC2X3" | "IFC4"; nom: string; maintenant: Date }) {
  const refus = (motif: string) => ({ ok: false, erreur: "non-evaluee", motif } as const);
  if (options.schema !== "IFC2X3" && options.schema !== "IFC4") return refus("schéma non pris en charge");
  try {
    const r = decomposerEscalier(m,occurrence);
    if (!r.ok) return refus(r.motif);
    const a = r.escalier;
    const hotes = Object.values(m.annotations?.dalles ?? {}).filter(d => d.escaliersTremies?.includes(occurrence));
    const vide = modeleVide();
    const ids = new Set([a.depart,a.arrivee]);
    for (const d of hotes) {
      const niveau = m.racine.occurrences[d.occurrence]?.niveau;
      if (!niveau || !m.annotations?.niveaux?.[niveau] || !dalleIntacte(m,d) || !topologieIntacte(m,d))
        return refus("dalle hôte de trémie absente ou modifiée");
      ids.add(niveau);
    }
    const niveaux = Object.fromEntries(Object.entries(m.annotations?.niveaux ?? {}).filter(([id]) => ids.has(id)));
    const occurrences = Object.fromEntries(hotes.map(d => [d.occurrence,m.racine.occurrences[d.occurrence]!]));
    const dalles = Object.fromEntries(hotes.map(d => [d.id,d]));
    const source = { ...vide, definitions: m.definitions, racine: { ...vide.racine, occurrences },
      annotations: { ...annotationsDe(undefined), niveaux, dalles, materiaux: m.annotations?.materiaux ?? {} } };
    const x = ecrireStructure(source,{ ...options, reference: null, georef: false },[a]);
    const lu = lireIfcStructure(x.contenu);
    const attendus = hotes.reduce((n,d) => n + d.tremies.length,0);
    const entites = [...lireStep(x.contenu).entites.values()];
    if (entites.filter(e => e.type === "IFCRELVOIDSELEMENT").length !== attendus ||
        entites.filter(e => e.type === "IFCOPENINGELEMENT").length !== attendus)
      return refus("vides de dalle non vérifiés");
    if (!relireIfcStructure(x,options.schema,x.contenu).identique || !verifierDecomposition(x.contenu,lu,a,hotes.length))
      return refus("décomposition IFC non vérifiée");
    return { ok: true, export: x, globalId: a.globalId, limites: a.limites,
      parties: a.parties.map(({ classe, globalId, occurrences }) => ({ classe, globalId, occurrences })) } as const;
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("GlobalId")) return refus(err.message);
    return refus("géométrie ou relecture IFC indisponible");
  }
}

function ecrireStructure(m: Modele, o: OptionsExportIfcStructure, escaliers: readonly DecompositionEscalier[] = [], espacesEmis?: Map<Id, string>, variante?: ReturnType<typeof varianteComptee>): ExportIfcStructure {
  const ifc2x3 = o.schema === "IFC2X3";
  const l: string[] = [];
  let n = 0;
  const racines = new Set<string>();
  // Garde immédiate des GlobalId : seuls les IfcRoot en portent (même registre que le lecteur).
  // Un pan de toiture lu est différé : sa réallocation (collision avec le site, une relation…) passe avant la garde,
  // qui le contrôle ensuite avec son identité définitive.
  const reserver = (gid: string) => {
    if (racines.has(gid)) throw new Error("GlobalId IFC dupliqué : " + gid);
    racines.add(gid);
  };
  const e = (t: string, differe = false): number => {
    // Toutes les racines émises ont en tête GlobalId et OwnerHistory.
    const racine = /^(IFC[A-Z0-9]+)\('([0-9A-Za-z_$]{22})',(?:#\d+|\$),/.exec(t);
    if (racine && !differe && estIfcRoot(racine[1]!)) reserver(racine[2]!);
    n++;
    l.push(`#${n}=${t};`);
    return n;
  };
  const horodatage = o.maintenant.toISOString().replace(/\.\d+Z$/, "");
  const base = o.nom.replace(/[^\w.-]+/g, "_") || "planche";
  const nomFichier = `${base}.ifc`;
  const entete = [
    "ISO-10303-21;",
    "HEADER;",
    `FILE_DESCRIPTION(('ViewDefinition [${ifc2x3 ? "CoordinationView_V2.0" : "ReferenceView_V1.2"}]'),'2;1');`,
    `FILE_NAME(${chaineIfc(nomFichier)},'${horodatage}',(''),(''),'Fadi Sandbox','Fadi','');`,
    `FILE_SCHEMA(('${o.schema}'));`,
    "ENDSEC;",
    "DATA;",
  ];
  // Historique (obligatoire en IFC2X3 seulement) : application Fadi, personne non renseignée (écart déclaré).
  let hist = "$";
  if (ifc2x3) {
    const personne = e(`IFCPERSON($,${chaineIfc("Non renseigné")},$,$,$,$,$,$)`);
    const org = e("IFCORGANIZATION($,'Fadi',$,$,$)");
    const po = e(`IFCPERSONANDORGANIZATION(#${personne},#${org},$)`);
    const app = e(`IFCAPPLICATION(#${org},'1','Fadi Planche','Fadi')`);
    hist = `#${e(`IFCOWNERHISTORY(#${po},#${app},$,.NOCHANGE.,$,$,$,${Math.floor(o.maintenant.getTime() / 1000)})`)}`;
  }
  const racineO = e("IFCCARTESIANPOINT((0.,0.,0.))");
  const axes = e(`IFCAXIS2PLACEMENT3D(#${racineO},$,$)`);
  const contexte = e(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${axes},$)`);
  const corps = e(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#${contexte},$,.MODEL_VIEW.,$)`);
  const longueur = e("IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)");
  const surface = e("IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)");
  const volume = e("IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)");
  const angle = e("IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)");
  const unites = e(`IFCUNITASSIGNMENT((#${longueur},#${surface},#${volume},#${angle}))`);
  const projet = e(`IFCPROJECT('${guidIfc("projet")}',${hist},${chaineIfc(o.nom)},${variante === undefined ? "$" : chaineIfc(descriptionVariante(variante))},$,$,$,(#${contexte}),#${unites})`);

  // Géoréférencement.
  // IFC-GEO : le point de base déclaré dans la Planche d'abord ; à défaut, celui tiré du site du projet.
  const pbPlanche = m.annotations?.reglages?.pointDeBase;
  const pb = pbPlanche ?? o.pointDeBaseSite?.point;
  const depuisSite = !pbPlanche && pb !== undefined ? o.pointDeBaseSite!.site : null;
  let georef: GeoreferencementIfc | null = null;
  const { systemeVertical, statutAltitude, statutNord } = qualiteGeoref(m, o);
  const hauteur = o.reference;
  if (o.georef && pb && hauteur !== null && systemeVertical) {
    const { est } = axesQuadrillage(pb);
    // Axe x du dessin dans (E, N) : (est.x, nord.x) = (cos r, sin r).
    georef = { systeme: pb.systeme, e: pb.e, n: pb.n, h: hauteur, xAbscisse: est.x, xOrdonnee: -est.y, echelle: pbPlanche ? pbPlanche.echelle ?? 1 : o.pointDeBaseSite!.echelle, systemeVertical, statutAltitude, statutNord };
  }
  if (georef && !ifc2x3) {
    const description = depuisSite === null ? "$" : chaineIfc(`Tiré du site du projet « ${depuisSite} » : origine du dessin à l'emplacement, projetée par Fadi`);
    const crs = e(`IFCPROJECTEDCRS(${chaineIfc(georef.systeme)},${description},$,${chaineIfc(georef.systemeVertical)},$,$,#${longueur})`);
    e(`IFCMAPCONVERSION(#${contexte},#${crs},${reel(georef.e)},${reel(georef.n)},${reel(hauteur!)},${reel(georef.xAbscisse, 12)},${reel(georef.xOrdonnee, 12)},${reel(georef.echelle, 12)})`);
  }

  const placementSite = e(`IFCLOCALPLACEMENT($,#${axes})`);
  const site = e(`IFCSITE('${guidIfc("site")}',${hist},'Site',$,$,#${placementSite},$,$,.ELEMENT.,$,$,$,$,$)`);
  const placementBat = e(`IFCLOCALPLACEMENT(#${placementSite},#${axes})`);
  const batiment = e(`IFCBUILDING('${guidIfc("batiment")}',${hist},${chaineIfc("Bâtiment")},$,$,#${placementBat},$,$,.ELEMENT.,$,$,$)`);
  e(`IFCRELAGGREGATES('${guidIfc("agrege-projet")}',${hist},$,$,#${projet},(#${site}))`);
  e(`IFCRELAGGREGATES('${guidIfc("agrege-site")}',${hist},$,$,#${site},(#${batiment}))`);
  if (georef && ifc2x3) {
    // IFC2X3 : géoréférencement par les jeux de propriétés du guide buildingSMART (ePset), posés sur le site.
    const val = (nom: string, type: string, v: string) => e(`IFCPROPERTYSINGLEVALUE(${chaineIfc(nom)},$,${type}(${v}),$)`);
    const mc = [val("Eastings", "IFCLENGTHMEASURE", reel(georef.e)), val("Northings", "IFCLENGTHMEASURE", reel(georef.n)), val("OrthogonalHeight", "IFCLENGTHMEASURE", reel(hauteur!)), val("XAxisAbscissa", "IFCREAL", reel(georef.xAbscisse, 12)), val("XAxisOrdinate", "IFCREAL", reel(georef.xOrdonnee, 12)), val("Scale", "IFCREAL", reel(georef.echelle, 12))];
    const jmc = e(`IFCPROPERTYSET('${guidIfc("pset-mapconversion")}',${hist},'ePset_MapConversion',$,(${mc.map((x) => `#${x}`).join(",")}))`);
    const crs = [val("Name", "IFCLABEL", chaineIfc(georef.systeme)), val("VerticalDatum", "IFCIDENTIFIER", chaineIfc(georef.systemeVertical)), val("MapUnit", "IFCIDENTIFIER", chaineIfc("METRE")), ...(depuisSite === null ? [] : [val("Description", "IFCTEXT", chaineIfc(`Tiré du site du projet « ${depuisSite} » : origine du dessin à l'emplacement, projetée par Fadi`))])];
    const jcrs = e(`IFCPROPERTYSET('${guidIfc("pset-projectedcrs")}',${hist},'ePset_ProjectedCRS',$,(${crs.map((x) => `#${x}`).join(",")}))`);
    e(`IFCRELDEFINESBYPROPERTIES('${guidIfc("def-mapconversion")}',${hist},$,$,(#${site}),#${jmc})`);
    e(`IFCRELDEFINESBYPROPERTIES('${guidIfc("def-projectedcrs")}',${hist},$,$,(#${site}),#${jcrs})`);
  }

  if (georef) {
    const lignes = [["SystemeVertical", georef.systemeVertical], ["StatutAltitude", statutEcrit(georef.statutAltitude)], ["StatutNord", statutEcrit(georef.statutNord)]] as const;
    const valeurs = lignes.map(([nom, v]) => `#${e(`IFCPROPERTYSINGLEVALUE('${nom}',$,IFCLABEL(${chaineIfc(v)}),$)`)}`);
    const jq = e(`IFCPROPERTYSET('${guidIfc("pset-georef-qualite")}',${hist},'${JEU_GEOREF}',$,(${valeurs.join(",")}))`);
    e(`IFCRELDEFINESBYPROPERTIES('${guidIfc("def-georef-qualite")}',${hist},$,$,(#${site}),#${jq})`);
  }

  // Étages : un par niveau, par altitude.
  const niveaux = Object.values(m.annotations?.niveaux ?? {}).sort((a, b) => a.altitude - b.altitude || a.id.localeCompare(b.id));
  const etage = new Map<Id, number>();
  const placementEtage = new Map<Id, number>();
  // Q15 : un niveau importé réutilise le GlobalId de son étage source ; les autres gardent un GlobalId dérivé.
  const globalIdEtage = globalIdsNiveaux(niveaux);
  for (const nv of niveaux) {
    const pt = e(`IFCCARTESIANPOINT((0.,0.,${reel(nv.altitude)}))`);
    const ax = e(`IFCAXIS2PLACEMENT3D(#${pt},$,$)`);
    const pl = e(`IFCLOCALPLACEMENT(#${placementBat},#${ax})`);
    placementEtage.set(nv.id, pl);
    etage.set(nv.id, e(`IFCBUILDINGSTOREY('${globalIdEtage.get(nv.id)}',${hist},${chaineIfc(nv.nom)},$,$,#${pl},$,$,.ELEMENT.,${reel(nv.altitude)})`));
  }
  if (etage.size > 0) e(`IFCRELAGGREGATES('${guidIfc("agrege-batiment")}',${hist},$,$,#${batiment},(${[...etage.values()].map((x) => `#${x}`).join(",")}))`);

  // Objets : classe lue par `classeurIfc` (F16, lot 0).
  const classeDe = classeurIfc(m);
  const contenus = new Map<number, number[]>(); // structure → produits
  const classes: Record<string, number> = {};
  const globalIds: string[] = [];
  const vus = new Set<string>();
  let triangles = 0;
  let ramenees = 0;
  let renouveles = 0;
  // Un escalier décomposé est écrit par ses parties : son maillage d'un seul tenant n'est pas repris.
  const decomposes = new Map(escaliers.map((x) => [x.occurrence, x] as const));
  const maillages = maillagesIfc(m).filter((x) => x.triangles.length > 0 && !decomposes.has(x.id));
  // (F16, lot 1) Murs d'un type (cas 4, #584) : rattachés à leur IfcWallType ; un mur qui n'a plus les couches de son type
  // n'est pas déclaré de ce type (rien n'est attribué à tort).
  const typeDeMur = typesDesMurs(m);
  const mursParType = new Map<Id, number[]>();
  const toitures = preparerToitures(m, maillages);
  const escaliersImportes = preparerEscaliersImportes(m, new Set(maillages.map((x) => x.id)));
  const fouleesIncompletes: FouleeIncompleteIfc[] = [];
  const pertesEscaliers: PerteEscalierIfc[] = [...escaliersImportes.pertes];
  const pansEmis = new Map<number, { id: Id; index: number; ligne: (guid: string) => string }>();
  const { baies: importees, pertes: pertesBaies } = baiesAReemettre(m, classeDe);
  const produits = new Map<Id, number>();
  const identitesProduits = new Map<Id, string>();
  /** Objets de la racine et faces nues (`racine`) : ceux qui peuvent montrer un relief. */
  const credites = new Map<Id, number>();
  /** Classe écrite de chaque occurrence qui a son propre corps. */
  const classesProduits = new Map<Id, string>();
  const poteaux: PoteauIfcAQualifier[] = [];
  function corpsDe(mesh: Maillage): number {
    const nbPts = mesh.positions.length / 3;
    triangles += mesh.triangles.length / 3;
    if (ifc2x3) {
      // Faces à IfcPolyLoop (IfcTriangulatedFaceSet n'existe pas en IFC2X3).
      const p = Array.from({ length: nbPts }, (_, i) => e(`IFCCARTESIANPOINT((${reel(mesh.positions[i * 3]!)},${reel(mesh.positions[i * 3 + 1]!)},${reel(mesh.positions[i * 3 + 2]!)}))`));
      const fs: number[] = [];
      for (let k = 0; k < mesh.triangles.length; k += 3) {
        const b = e(`IFCPOLYLOOP((#${p[mesh.triangles[k]!]},#${p[mesh.triangles[k + 1]!]},#${p[mesh.triangles[k + 2]!]}))`);
        const ob = e(`IFCFACEOUTERBOUND(#${b},.T.)`);
        fs.push(e(`IFCFACE((#${ob}))`));
      }
      const coque = e(`IFCOPENSHELL((${fs.map((x) => `#${x}`).join(",")}))`);
      return e(`IFCSHELLBASEDSURFACEMODEL((#${coque}))`);
    } else {
      // IFC4X3 ajoute TagList, facultatif, à la liste des points.
      const pts = e(`IFCCARTESIANPOINTLIST3D((${Array.from({ length: nbPts }, (_, i) => `(${reel(mesh.positions[i * 3]!)},${reel(mesh.positions[i * 3 + 1]!)},${reel(mesh.positions[i * 3 + 2]!)})`).join(",")})${o.schema === "IFC4X3_ADD2" ? ",$" : ""})`);
      const idx = Array.from({ length: mesh.triangles.length / 3 }, (_, k) => `(${mesh.triangles[k * 3]! + 1},${mesh.triangles[k * 3 + 1]! + 1},${mesh.triangles[k * 3 + 2]! + 1})`).join(",");
      return e(`IFCTRIANGULATEDFACESET(#${pts},$,$,(${idx}),$)`);
    }
  }
  // PL1-231 : un corps par matière peinte, avec son style.
  const peintre = peintreIfc(m, e, ifc2x3);
  let versoOmis = 0;
  function formeDe(pieces: readonly (Maillage & Pick<MaillagePlanche, "matieres" | "versoOmis">)[]): number {
    const items = pieces.flatMap((t) => {
      versoOmis += t.versoOmis ?? 0;
      return separerParMatiere(t).map((x) => {
        const forme = corpsDe(x);
        peintre.peindre(forme, x.materiau);
        return `#${forme}`;
      });
    }).join(",");
    const repr = e(`IFCSHAPEREPRESENTATION(#${corps},'Body','${ifc2x3 ? "SurfaceModel" : "Tessellation"}',(${items}))`);
    return e(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${repr}))`);
  }
  for (const escalier of escaliers) {
    const pl = e(`IFCLOCALPLACEMENT($,#${axes})`);
    const parent = e(`IFCSTAIR('${escalier.globalId}',${hist},${chaineIfc(escalier.nom)},$,$,#${pl},$,$,.NOTDEFINED.)`);
    classes.IfcStair = (classes.IfcStair ?? 0) + 1;
    // Un exemplaire réimporté dans la même Planche porte les mêmes identités : il sera renouvelé, l'original garde les siennes.
    vus.add(escalier.globalId);
    const enfants = escalier.parties.map(p => {
      const forme = formeDe(p.maillages);
      const enfant = e(`IFCLOCALPLACEMENT(#${pl},#${axes})`);
      // Tag puis attributs propres : palier (IfcSlab .LANDING.), volée, support (IfcMember, type en IFC4 seulement).
      const fin = p.classe === "IfcSlab" ? ",.LANDING." : p.classe === "IfcMember" ? (ifc2x3 ? "" : ",.NOTDEFINED.")
        : finVolee(ifc2x3, p.mesure?.foulee ?? null, null);
      if (p.mesure?.motifs.length) fouleesIncompletes.push({ volee: p.globalId, nom: p.nom, motifs: p.mesure.motifs });
      globalIds.push(p.globalId);
      vus.add(p.globalId);
      classes[p.classe] = (classes[p.classe] ?? 0) + 1;
      return e(`${p.classe.toUpperCase()}('${p.globalId}',${hist},${chaineIfc(p.nom)},$,$,#${enfant},#${forme},$${fin})`);
    });
    e(`IFCRELAGGREGATES('${relationParties(escalier.globalId)}',${hist},$,$,#${parent},(${enfants.map(id => "#" + id).join(",")}))`);
    const s = etage.get(escalier.depart) ?? batiment;
    contenus.set(s, [...(contenus.get(s) ?? []), parent]);
    // Propriétés de l'objet : seulement dans l'export général (l'export dédié écrit l'escalier isolé, sans sa définition).
    if (m.racine.occurrences[escalier.occurrence]) produits.set(escalier.occurrence, parent);
  }
  for (const mesh of maillages) {
    const occ = mesh.id === "racine" ? undefined : m.racine.occurrences[mesh.id];
    const cl = classeDe(mesh.id);
    const classe = cl.classe;
    if (cl.ramenee) ramenees++;
    let gid = occ?.ifc?.globalId ?? guidIfc(`objet|${mesh.id}`);
    if (vus.has(gid)) {
      gid = guidIfc(`objet|${mesh.id}|copie`);
      renouveles++;
    }
    vus.add(gid);
    globalIds.push(gid);
    const forme = formeDe([mesh]);
    // Géométrie en coordonnées monde : placement absolu (identité), contenance par l'étage.
    const pl = e(`IFCLOCALPLACEMENT($,#${axes})`);
    // (F16, lot 1) Type choisi ou reçu : ObjectType, et PredefinedType USERDEFINED s'il est d'utilisateur.
    const utilisateur = cl.type !== undefined && !cl.typeSansUtilisateur;
    let fin = cl.predefini ?? cl.forme ? `,.${cl.predefini ?? cl.forme}.` : finAvecType(classe, ifc2x3, utilisateur);
    const importee = importees.get(mesh.id);
    if (importee?.cotes) {
      const cote = (x: number | null) => typeof x === "number" && Number.isFinite(x) && x >= 0.000001 && x < 1e21 ? reel(x) : "$";
      fin = ["", cote(importee.baie.hauteur), cote(importee.baie.largeur), ...fin.split(",").slice(3)].join(",");
    }
    const marche = escaliersImportes.intactes.get(mesh.id);
    if (marche) fin = finPieceEscalier(classe, ifc2x3, marche, utilisateur) ?? fin;
    const ligne = (guid: string) => {
      const roof = classe === "IfcSlab" && toitures.typesRoof.has(mesh.id) && guid === occ?.ifc?.globalId;
      return `${classe.toUpperCase()}('${guid}',${hist},${chaineIfc(mesh.nom)},$,${cl.type ? chaineIfc(cl.type) : "$"},#${pl},#${forme},$${roof ? ",.ROOF." : fin})`;
    };
    const produit = e(ligne(gid), toitures.pansLus.has(mesh.id));
    if (toitures.pansLus.has(mesh.id)) pansEmis.set(produit, { id: mesh.id, index: globalIds.length - 1, ligne });
    classes[classe] = (classes[classe] ?? 0) + 1;
    credites.set(mesh.id, produit);
    if (occ) { classesProduits.set(mesh.id, classe); produits.set(mesh.id, produit); identitesProduits.set(mesh.id, gid); }
    const dalle = classe === "IfcSlab" ? dalleDeOccurrence(m,mesh.id) : null;
    if (dalle && dalle.tremies.length && dalleIntacte(m,dalle) && topologieIntacte(m,dalle)) {
      // Le maillage de la dalle est déjà percé. L’extrusion décrit le vide,
      // sans ajouter de triangles à la quantité de matière relue.
      dalle.tremies.forEach((contour,i) => {
        const cle = dalle.id + "|" + i;
        const points = contour.map(p => e(`IFCCARTESIANPOINT((${reel(p.x)},${reel(p.y)}))`));
        const ligne = e(`IFCPOLYLINE((${[...points,points[0]].map(id => "#" + id).join(",")}))`);
        const profil = e(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#${ligne})`);
        const bas = e(`IFCCARTESIANPOINT((0.,0.,${reel(contour[0]!.z-dalle.epaisseur)}))`);
        const origine = e(`IFCAXIS2PLACEMENT3D(#${bas},$,$)`);
        const haut = e("IFCDIRECTION((0.,0.,1.))");
        const extrusion = e(`IFCEXTRUDEDAREASOLID(#${profil},#${origine},#${haut},${reel(dalle.epaisseur)})`);
        const repr = e(`IFCSHAPEREPRESENTATION(#${corps},'Body','SweptSolid',(#${extrusion}))`);
        const formeVide = e(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${repr}))`);
        const placement = e(`IFCLOCALPLACEMENT(#${pl},#${axes})`);
        const vide = e(`IFCOPENINGELEMENT('${guidIfc("tremie|"+cle)}',${hist},${chaineIfc("Trémie")},$,$,#${placement},#${formeVide},$${ifc2x3 ? "" : ",.OPENING."})`);
        e(`IFCRELVOIDSELEMENT('${guidIfc("vide|"+cle)}',${hist},$,$,#${produit},#${vide})`);
      });
    }
    const typeMur = typeDeMur.get(mesh.id);
    if (typeMur) mursParType.set(typeMur, [...(mursParType.get(typeMur) ?? []), produit]);
    const st = occ?.niveau !== undefined ? etage.get(occ.niveau) : undefined;
    const s = st ?? batiment;
    contenus.set(s, [...(contenus.get(s) ?? []), produit]);
    if (occ && classe === "IfcColumn") {
      poteaux.push({ occurrenceId: occ.id, globalId: gid, maillage: mesh });
    }
  }
  // Baies (F16, lot 0) : IfcDoor (porte, porte-fenêtre) ou IfcWindow, repère, hauteur et largeur, sans géométrie propre
  // (le trou reste dans le mur), placées au coin bas du trou dans l'axe du mur, rangées dans l'étage du mur.
  const baies = baiesIfc(m, new Set(maillages.map((x) => x.id)));
  const zAxe = baies.length > 0 ? e("IFCDIRECTION((0.,0.,1.))") : 0;
  const gidsBaies: string[] = [];
  for (const b of baies) {
    const pt = e(`IFCCARTESIANPOINT((${reel(b.origine.x)},${reel(b.origine.y)},${reel(b.origine.z)}))`);
    const dir = e(`IFCDIRECTION((${reel(b.direction.x, 12)},${reel(b.direction.y, 12)},0.))`);
    const pl = e(`IFCLOCALPLACEMENT($,#${e(`IFCAXIS2PLACEMENT3D(#${pt},#${zAxe},#${dir})`)})`);
    // Après la largeur : IFC4 et IFC4X3 ajoutent PredefinedType, OperationType (porte) ou PartitioningType (fenêtre),
    // et leur forme libre ; IFC2X3 s'arrête à la largeur.
    const fin = ifc2x3 ? "" : ",.NOTDEFINED.,.NOTDEFINED.,$";
    const produit = e(`${b.classe.toUpperCase()}('${b.globalId}',${hist},${chaineIfc(b.repere)},$,$,#${pl},$,${chaineIfc(b.repere)},${reel(b.hauteur)},${reel(b.largeur)}${fin})`);
    classes[b.classe] = (classes[b.classe] ?? 0) + 1;
    gidsBaies.push(b.globalId);
    const st = b.niveau !== undefined ? etage.get(b.niveau) : undefined;
    const s = st ?? batiment;
    contenus.set(s, [...(contenus.get(s) ?? []), produit]);
  }
  // Types de murs (F16, lot 1) : IfcWallType, couches en IfcMaterialLayerSet (une couche sans nom n'a pas de matière).
  for (const [id, murs] of [...mursParType].sort(([a], [b]) => a.localeCompare(b))) {
    const t = m.annotations!.typesMurs![id]!;
    const couches = t.couches.map((c) => {
      const matiere = c.nom ? `#${e(ifc2x3 ? `IFCMATERIAL(${chaineIfc(c.nom)})` : `IFCMATERIAL(${chaineIfc(c.nom)},$,$)`)}` : "$";
      return e(ifc2x3 ? `IFCMATERIALLAYER(${matiere},${reel(c.epaisseur)},$)` : `IFCMATERIALLAYER(${matiere},${reel(c.epaisseur)},$,${c.nom ? chaineIfc(c.nom) : "$"},$,$,$)`);
    });
    const liste = couches.map((c) => `#${c}`).join(",");
    const jeu = e(ifc2x3 ? `IFCMATERIALLAYERSET((${liste}),${chaineIfc(t.nom)})` : `IFCMATERIALLAYERSET((${liste}),${chaineIfc(t.nom)},$)`);
    const typeIfc = e(`IFCWALLTYPE('${guidIfc(`type-mur|${id}`)}',${hist},${chaineIfc(t.nom)},$,$,$,$,$,$,.STANDARD.)`);
    e(`IFCRELASSOCIATESMATERIAL('${guidIfc(`matiere-type|${id}`)}',${hist},$,$,(#${typeIfc}),#${jeu})`);
    e(`IFCRELDEFINESBYTYPE('${guidIfc(`definit-type|${id}`)}',${hist},$,$,(${murs.map((x) => `#${x}`).join(",")}),#${typeIfc})`);
  }
  // Propriétés (F16, lot 2) : un jeu par définition, partagé par ses occurrences ; valeur vide écrite sans valeur.
  // Données d'extension : jeu « Fadi_<extension> » par objet.
  let jeuxProprietes = 0;
  const parDefinition = new Map<Id, number[]>();
  for (const [id, p] of produits) {
    const def = m.racine.occurrences[id]!.definition;
    parDefinition.set(def, [...(parDefinition.get(def) ?? []), p]);
  }
  for (const [def, ps] of [...parDefinition].sort(([a], [b]) => a.localeCompare(b))) {
    for (const j of jeuxProprietesDe(m, def)) {
      let jeu: number;
      if (estJeuQuantites(j)) {
        const qs = j.proprietes.map((p) => quantiteStep(p, ifc2x3)).filter((q): q is string => q !== null).map((q) => e(q));
        if (qs.length === 0) continue;
        jeu = e(`IFCELEMENTQUANTITY('${guidIfc(`jeu|${def}|${j.nom}`)}',${hist},${chaineIfc(j.nom)},$,$,(${qs.map((x) => `#${x}`).join(",")}))`);
      } else {
        const vs = j.proprietes.map((p) => e(`IFCPROPERTYSINGLEVALUE(${chaineIfc(p.nom)},$,${valeurStep(p)},$)`));
        jeu = e(`IFCPROPERTYSET('${guidIfc(`jeu|${def}|${j.nom}`)}',${hist},${chaineIfc(j.nom)},$,(${vs.map((x) => `#${x}`).join(",")}))`);
      }
      e(`IFCRELDEFINESBYPROPERTIES('${guidIfc(`definit-jeu|${def}|${j.nom}`)}',${hist},$,$,(${ps.map((x) => `#${x}`).join(",")}),#${jeu})`);
      jeuxProprietes++;
    }
  }
  for (const [id, p] of produits) {
    for (const x of donneesExtensions(m, id)) {
      if (x.valeurs.length === 0) continue;
      const vs = x.valeurs.map(([k, v]) => e(`IFCPROPERTYSINGLEVALUE(${chaineIfc(k)},$,${valeurDonneeStep(v)},$)`));
      const jeu = e(`IFCPROPERTYSET('${guidIfc(`extension|${id}|${x.extension}`)}',${hist},${chaineIfc(`Fadi_${x.extension}`)},$,(${vs.map((v) => `#${v}`).join(",")}))`);
      e(`IFCRELDEFINESBYPROPERTIES('${guidIfc(`definit-extension|${id}|${x.extension}`)}',${hist},$,$,(#${p}),#${jeu})`);
      jeuxProprietes++;
    }
  }
  ecrireCreditsRelief(m, e, hist, site, credites);
  // Quantités du métré (FAA-512) : un jeu par objet, jamais partagé, puisque deux occurrences peuvent différer d'échelle.
  const metre = quantitesMetreIfc(m, classesProduits, ifc2x3);
  for (const [id, j] of metre.jeux) {
    const qs = j.quantites.map((q) => e(`${q.type}('${q.nom}',$,$,${reel(q.valeur, 9)}${ifc2x3 ? "" : ",$"})`));
    const jeu = e(`IFCELEMENTQUANTITY('${guidIfc(`metre|${id}`)}',${hist},'${j.nom}',$,${chaineIfc(METHODE_METRE_FADI)},(${qs.map((x) => `#${x}`).join(",")}))`);
    e(`IFCRELDEFINESBYPROPERTIES('${guidIfc(`definit-metre|${id}`)}',${hist},$,$,(#${produits.get(id)}),#${jeu})`);
    jeuxProprietes++;
  }
  // Classification (F16, lot 4) : une IfcClassification par table (nom + édition), une IfcClassificationReference par
  // code et par définition, rattachée à ses occurrences ; tout vient de la Planche (aucun appel au serveur).
  let classifications = 0;
  const tables = new Map<string, number>();
  for (const [def, ps] of [...parDefinition].sort(([a], [b]) => a.localeCompare(b))) {
    for (const c of classificationsDe(m, def)) {
      const cle = cleTable(c);
      let t = tables.get(cle);
      if (t === undefined) {
        t = e(ifc2x3 ? `IFCCLASSIFICATION(${chaineIfc(c.source)},${chaineIfc(c.edition)},$,${chaineIfc(c.table)})` : `IFCCLASSIFICATION(${chaineIfc(c.source)},${chaineIfc(c.edition)},$,${chaineIfc(c.table)},$,$,$)`);
        tables.set(cle, t);
      }
      const ref = e(ifc2x3 ? `IFCCLASSIFICATIONREFERENCE($,${chaineIfc(c.code)},${chaineIfc(c.libelle)},#${t})` : `IFCCLASSIFICATIONREFERENCE($,${chaineIfc(c.code)},${chaineIfc(c.libelle)},#${t},$,$)`);
      e(`IFCRELASSOCIATESCLASSIFICATION('${guidIfc(`classe-code|${def}|${cle}`)}',${hist},$,$,(${ps.map((x) => `#${x}`).join(",")}),#${ref})`);
      classifications += ps.length;
    }
  }
  // Appareils et câbles électriques (FAB-466) : comptés à part des objets, puisqu'ils n'ont pas de corps.
  const electricite = ecrireElectriciteIfc(m, {
    schema: o.schema, e, hist, contexte, reel, pris: (gid) => racines.has(gid) || vus.has(gid),
    ranger: (niveau, produit) => {
      const s = (niveau === null ? undefined : etage.get(niveau)) ?? batiment;
      contenus.set(s, [...(contenus.get(s) ?? []), produit]);
    },
  });
  jeuxProprietes += electricite.jeux;
  function ecrireContenances() {
    for (const [s, ps] of contenus) e(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${guidIfc(`contient|${s}`)}',${hist},$,$,(${ps.map((p) => `#${p}`).join(",")}),#${s})`);
  }
  const contenancesDifferees = pansEmis.size > 0 || escaliersImportes.groupes.length > 0;
  if (!contenancesDifferees) ecrireContenances();

  // Le repère local hérite du Z de l’étage. Les vides nécessitent de vraies bornes de face.
  function representationSol(pos: NonNullable<ReturnType<typeof solLocalIfc>>["pos"]) {
    const points = pos.exterieur.map(p => e(`IFCCARTESIANPOINT((${reel(p.x,9)},${reel(p.y,9)}))`));
    const refs = (ids: number[]) => ids.map(id => "#" + id).join(",");
    const poly = e(`IFCPOLYLINE((${refs([...points,points[0]!])}))`);
    const representations = [e(`IFCSHAPEREPRESENTATION(#${contexte},'FootPrint','Curve2D',(#${poly}))`)];
    if (pos.trous.length) {
      const bornes = [pos.exterieur,...pos.trous].map((boucle,i) => {
        const pts = boucle.map(p => e(`IFCCARTESIANPOINT((${reel(p.x,9)},${reel(p.y,9)},0.))`));
        const anneau = e(`IFCPOLYLOOP((${refs(pts)}))`);
        return e(`${i ? "IFCFACEBOUND" : "IFCFACEOUTERBOUND"}(#${anneau},.T.)`);
      });
      const face = e(`IFCFACE((${refs(bornes)}))`);
      const ensemble = e(`IFCCONNECTEDFACESET((#${face}))`);
      const surface = e(`IFCFACEBASEDSURFACEMODEL((#${ensemble}))`);
      representations.push(e(`IFCSHAPEREPRESENTATION(#${contexte},'Body','SurfaceModel',(#${surface}))`));
    }
    return "#" + e(`IFCPRODUCTDEFINITIONSHAPE($,$,(${refs(representations)}))`);
  }

  const locaux = locauxTries(m);
  const parStructure = new Map<number, number[]>();
  const espaces = new Map<Id, { readonly entite: number; readonly z0: number }>();
  const reservesLocaux = new Set([...gidsBaies, ...electricite.globalIds, ...l.flatMap(ligne => /^#\d+=IFC\w+\('([\w$]{22})'/.exec(ligne)?.[1] ?? [])]);
  for (const s of [batiment, ...etage.values()]) reservesLocaux.add(guidIfc(`locaux|${s}`));
  for (const lc of locaux) {
    const mesure = mesurerLocal(m, lc);
    const nv = mesure.niveau ? niveaux.find((x) => x.id === mesure.niveau!.id) : undefined;
    if (lc.ifc && !nv) continue;
    const pl = e(`IFCLOCALPLACEMENT(#${nv ? placementEtage.get(nv.id) : placementBat},#${axes})`);
    let gid = lc.ifc?.globalId ?? guidIfc(`local|${lc.id}`);
    if (reservesLocaux.has(gid)) {
      renouveles++;
      for (let k = 0; reservesLocaux.has(gid); k++) gid = guidIfc(`local|${lc.id}|${k}`);
    }
    reservesLocaux.add(gid);
    const valeur = (v: string | null) => v === null ? "$" : chaineIfc(v);
    const nom = lc.ifc && lc.nom === (lc.ifc.longName ?? "").trim() ? lc.ifc.longName : lc.nom;
    const name = lc.ifc ? lc.ifc.name : lc.numero;
    const sol = solLocalIfc(m,lc);
    const forme = sol ? representationSol(sol.pos) : "$";
    const sp = e(`IFCSPACE('${gid}',${hist},${valeur(name)},$,${lc.usage ? chaineIfc(lc.usage) : "$"},#${pl},${forme},${valeur(nom)},.ELEMENT.,${ifc2x3 ? ".INTERNAL." : ".NOTDEFINED."},$)`);
    // Compté comme les autres jeux : la relecture d'avant téléchargement les retrouve tous.
    const lier = (jeu: number, cle: string) => {
      e(`IFCRELDEFINESBYPROPERTIES('${guidIfc(cle+"|relation|"+lc.id)}',${hist},$,$,(#${sp}),#${jeu})`);
      jeuxProprietes++;
    };
    // Le numéro courant s'écrit là où l'import le lit ; `Name` garde le texte du fichier reçu.
    if (lc.ifc && lc.numero.trim()) {
      const p = e(`IFCPROPERTYSINGLEVALUE('Reference',$,IFCIDENTIFIER(${chaineIfc(lc.numero)}),$)`);
      lier(e(`IFCPROPERTYSET('${guidIfc("numero|"+lc.id)}',${hist},'Pset_SpaceCommon',$,(#${p}))`),"numero");
    }
    if (lc.ifc && sol) {
      if (lc.ifc.aireNette !== null) {
        const q = e(`IFCQUANTITYAREA('NetFloorArea',$,$,${reel(lc.ifc.aireNette,9)}${ifc2x3 ? "" : ",$"})`);
        lier(e(`IFCELEMENTQUANTITY('${guidIfc("net|"+lc.id)}',${hist},'${ifc2x3 ? "BaseQuantities" : "Qto_SpaceBaseQuantities"}',$,$,(#${q}))`),"net");
      }
      if (lc.ifc.aireDeclaree !== null) {
        const p = e(`IFCPROPERTYSINGLEVALUE('AireDeclaree',$,IFCAREAMEASURE(${reel(lc.ifc.aireDeclaree,9)}),$)`);
        lier(e(`IFCPROPERTYSET('${guidIfc("declare|"+lc.id)}',${hist},'Fadi_Piece',$,(#${p}))`),"declare");
      }
    }
    const s = nv ? etage.get(nv.id)! : batiment;
    parStructure.set(s, [...(parStructure.get(s) ?? []), sp]);
    espaces.set(lc.id, { entite: sp, z0: nv ? nv.altitude : 0 });
    espacesEmis?.set(lc.id, gid);
    globalIds.push(gid);
  }
  globalIds.push(...electricite.globalIds, ...gidsBaies);
  for (const [s, sps] of parStructure) e(`IFCRELAGGREGATES('${guidIfc(`locaux|${s}`)}',${hist},$,$,#${s},(${sps.map((x) => `#${x}`).join(",")}))`);

  // (F17, lot 7) Limites des espaces : une IfcRelSpaceBoundary par paroi retenue (genre en nom, « confirmée » ou
  // « proposée » en description), surface de contact en coordonnées de l'espace (placement de son étage), mur bordant
  // (limite physique) ou élément virtuel (IFC4, où l'élément est obligatoire). Écrites seulement si la Planche a des zones
  // thermiques : un export sans zone reste identique.
  let limitesEspaces = 0;
  const zt = m.annotations?.zonesThermiques;
  if (zt && Object.keys(zt.zones).length > 0) {
    const parois = paroisDesLocaux(m, donneesZones(m));
    const limites = limitesEspacesIfc(parois);
    for (const [k, p] of parois.entries()) {
      const sp = espaces.get(p.local);
      if (!sp || !p.contour) continue;
      const lim = limites[k]!;
      const pts = p.contour.map((q) => e(`IFCCARTESIANPOINT((${reel(q.x)},${reel(q.y)},${reel(q.z - sp.z0)}))`));
      const boucle = e(`IFCPOLYLOOP((${pts.map((x) => `#${x}`).join(",")}))`);
      const borne = e(`IFCFACEOUTERBOUND(#${boucle},.T.)`);
      const face = e(`IFCFACE((#${borne}))`);
      const ensemble = e(`IFCCONNECTEDFACESET((#${face}))`);
      const surf = e(`IFCFACEBASEDSURFACEMODEL((#${ensemble}))`);
      const geo = e(`IFCCONNECTIONSURFACEGEOMETRY(#${surf},$)`);
      const murOcc = lim.mur ? m.annotations?.murs?.[lim.mur]?.occurrence : undefined;
      const produitMur = murOcc ? produits.get(murOcc) : undefined;
      let element = produitMur !== undefined ? `#${produitMur}` : "$";
      const physique = produitMur !== undefined ? lim.physique : "VIRTUAL";
      if (element === "$" && !ifc2x3) element = `#${e(`IFCVIRTUALELEMENT('${guidIfc(`virtuel|${p.cle}`)}',${hist},${chaineIfc("Limite virtuelle")},$,$,$,$,$${o.schema === "IFC4X3_ADD2" ? ",.BOUNDARY." : ""})`)}`;
      e(`IFCRELSPACEBOUNDARY('${guidIfc(`limite|${p.cle}`)}',${hist},${chaineIfc(p.genre)},${chaineIfc(p.confirmation ? "confirmée" : "proposée")},#${sp.entite},${element},#${geo},.${physique}.,.${lim.position}.)`);
      limitesEspaces++;
    }
  }

  // Le parent n'est pas un maillage. Vérifier ses identifiants contre tous les produits,
  // locaux, propriétés et relations écrits avant de remplacer la contenance des pans.
  if (pansEmis.size) {
    const reserves = new Set([...contenus.keys()].map(s => guidIfc(`contient|${s}`)));
    for (const [i, ligne] of l.entries()) {
      if (pansEmis.has(i + 1)) continue;
      const id = /^#\d+=(\w+)\('([0-9A-Za-z_$]{22})'/.exec(ligne);
      // Seuls les IfcRoot portent un GlobalId : le premier champ d'une matière, d'un CRS ou d'une source n'en est pas un.
      if (id && estIfcRoot(id[1]!)) reserves.add(id[2]!);
    }
    const renouvellement = new Set<Id>();
    for (const [ref, pan] of pansEmis) {
      const gid = globalIds[pan.index]!;
      const original = m.racine.occurrences[pan.id]!.ifc!.globalId;
      if (reserves.has(gid)) {
        let essai = 0;
        let nouveau: string;
        do nouveau = guidIfc(`objet|${pan.id}|pan|${essai++}`); while (reserves.has(nouveau) || vus.has(nouveau));
        globalIds[pan.index] = nouveau;
        l[ref - 1] = `#${ref}=${pan.ligne(nouveau)};`;
        if (gid === original) renouveles++;
      }
      if (globalIds[pan.index] !== original) {
        renouvellement.add(pan.id);
        toitures.pertes.push({ pan: original, toit: null, motif: "identite-pan-renouvelee" });
      }
      reserves.add(globalIds[pan.index]!);
      reserver(globalIds[pan.index]!);
    }
    const agreges = new Set<number>();
    for (const { lien, niveau, pans } of toitures.groupes) {
      const st = etage.get(niveau);
      const enfants = pans.map(id => produits.get(id));
      if (st === undefined || reserves.has(lien.toit) || reserves.has(lien.relation)
        || pans.some(id => renouvellement.has(id)) || enfants.some(id => !id)) {
        toitures.pertes.push({ pan: null, toit: lien.toit, motif: "agregation-non-concordante" });
        continue;
      }
      const pl = e(`IFCLOCALPLACEMENT(#${placementEtage.get(niveau)},#${axes})`);
      const type = typeToitIfc(lien.type, ifc2x3);
      const nom = lien.nom === null ? "$" : chaineIfc(lien.nom);
      const parent = e(`IFCROOF('${lien.toit}',${hist},${nom},$,$,#${pl},$,$,${type})`);
      e(`IFCRELAGGREGATES('${lien.relation}',${hist},$,$,#${parent},(#${enfants.join(",#")}))`);
      for (const enfant of enfants) agreges.add(enfant!);
      contenus.get(st)!.push(parent);
    }
    for (const [st, ids] of contenus) contenus.set(st, ids.filter(id => !agreges.has(id)));
  }
  // Escaliers importés intacts : l'IfcStair revient, sans corps, avec son agrégation. Ses identités ne doivent être
  // prises par rien d'autre dans le fichier, contenances à venir comprises.
  let escaliersReemis = 0;
  if (escaliersImportes.groupes.length > 0) {
    const pris = new Set([...racines, ...[...contenus.keys()].map((s) => guidIfc(`contient|${s}`))]);
    const agreges = new Set<number>();
    for (const { lien, niveau, pieces } of escaliersImportes.groupes) {
      const enfants = pieces.map((id) => produits.get(id)!);
      const renouvelee = pieces.some((id) => identitesProduits.get(id) !== m.racine.occurrences[id]!.ifc!.globalId);
      if (lien.escalier === lien.relation || pris.has(lien.escalier) || pris.has(lien.relation) || renouvelee) {
        pertesEscaliers.push({ escalier: lien.escalier, nomEscalier: lien.nom, piece: null, nomPiece: null, motif: "identite-reservee" });
        continue;
      }
      pris.add(lien.escalier).add(lien.relation);
      const pl = e(`IFCLOCALPLACEMENT($,#${axes})`);
      const parent = e(`IFCSTAIR('${lien.escalier}',${hist},${lien.nom === null ? "$" : chaineIfc(lien.nom)},$,$,#${pl},$,$,${typeEscalierIfc(lien.type)})`);
      e(`IFCRELAGGREGATES('${lien.relation}',${hist},$,$,#${parent},(${enfants.map((id) => `#${id}`).join(",")}))`);
      for (const enfant of enfants) agreges.add(enfant);
      contenus.get((niveau === null ? undefined : etage.get(niveau)) ?? batiment)!.push(parent);
      classes.IfcStair = (classes.IfcStair ?? 0) + 1;
      escaliersReemis++;
    }
    for (const [st, ids] of contenus) contenus.set(st, ids.filter((id) => !agreges.has(id)));
  }
  if (contenancesDifferees) ecrireContenances();
  // LOD-P8 : liens seuls, sans corps ni placement inventé pour le vide. Écrits en dernier : tous les autres GlobalId du
  // fichier (étages, relations, locaux, propriétés) sont alors connus, et un lien importé ne peut en reprendre aucun.
  let liensBaies = 0;
  const reserves = new Set([...racines, ...globalIds]);
  for (const [id, { baie, hote }] of importees) {
    const lien = baie.lien;
    if (!hote || !lien) continue;
    const mur = produits.get(hote), produit = produits.get(id);
    if (!mur || !produit) {
      pertesBaies.push({ baie: baie.globalId, motif: "produit-non-ecrit" });
      continue;
    }
    if ([lien.ouverture, lien.percement, lien.remplissage].some((x) => reserves.has(x))) {
      pertesBaies.push({ baie: baie.globalId, motif: "identite-reservee" });
      continue;
    }
    // (LOD-V) Le vide est déjà dans le corps écrit : dit au lecteur, qui sinon le tiendrait pour non percé.
    const deja = baie.percee ? chaineIfc(VIDE_DEJA_PERCE) : "$";
    const vide = e(`IFCOPENINGELEMENT('${lien.ouverture}',${hist},$,$,${deja},$,$,$${ifc2x3 ? "" : ",$"})`);
    e(`IFCRELVOIDSELEMENT('${lien.percement}',${hist},$,$,#${mur},#${vide})`);
    e(`IFCRELFILLSELEMENT('${lien.remplissage}',${hist},$,$,#${vide},#${produit})`);
    liensBaies++;
  }
  const contenu = [...entete, ...l, "ENDSEC;", "END-ISO-10303-21;", ""].join("\n");
  const poteauxQualifies = poteaux.length
    ? qualifierPoteauxIfc(m, contenu, poteaux, o.qualificationPoteaux, lireIfcStructure)
    : undefined;
  return {
    ...(toitures.pertes.length ? { pertesToitures: toitures.pertes } : {}),
    ...(pertesBaies.length ? { pertesBaies } : {}), ...(liensBaies ? { liensBaies } : {}),
    ...(pertesEscaliers.length ? { pertesEscaliers } : {}), ...(escaliersReemis ? { escaliersReemis } : {}),
    ...(fouleesIncompletes.length ? { fouleesIncompletes } : {}),
    contenu, nomFichier, etages: etage.size, objets: escaliers.reduce((n, x) => n + x.parties.length, 0) + maillages.length, locaux: espaces.size,
    triangles, globalIds, georef, classes, ramenees, renouveles, baies: baies.length,
    generiques: classes["IfcBuildingElementProxy"] ?? 0, typesMurs: mursParType.size, jeuxProprietes, classifications,
    quantites: bilanQuantites(metre),
    ...(peintre.matieres() + versoOmis ? { matieres: { matieres: peintre.matieres(), versoOmis } } : {}),
    ...(electricite.bilan.appareils + electricite.bilan.cables + electricite.bilan.ecartes ? { electricite: electricite.bilan } : {}),
    ...(limitesEspaces ? { limitesEspaces } : {}), ...(poteauxQualifies ? { poteauxQualifies } : {}),
  };
}

/** `.ifczip` : l'IFC dans une archive compressée (« deflate-raw » des navigateurs, décision « 3 A » du 28.11.2026). */
export function ifczip(x: ExportIfcStructure, maintenant: Date): Promise<Uint8Array> {
  return ecrireZipCompresse([{ nom: x.nomFichier, donnees: new TextEncoder().encode(x.contenu) }], maintenant);
}

// ---------------------------------------------------------------------------------------------------------------
// Relecture et contrôle
// ---------------------------------------------------------------------------------------------------------------

export interface RelectureIfc {
  readonly identique: boolean;
  /** Écarts constatés, en clés de message et valeurs (vide si identique). */
  readonly ecarts: readonly { readonly cle: "etages" | "objets" | "baies" | "types" | "proprietes" | "classifications" | "limites" | "electricite" | "triangles" | "globalIds" | "georef" | "schema"; readonly attendu: string; readonly lu: string }[];
  readonly etages: number;
  readonly objets: number;
  /** (F16, lot 0) Baies relues (IfcDoor, IfcWindow sans géométrie). */
  readonly baies: number;
  readonly triangles: number;
  /** (F16, lot 2) Jeux de propriétés relus. */
  readonly jeuxProprietes: number;
  /** (F16, lot 4) Codes de classification relus (paires objet, référence). */
  readonly classifications: number;
}

/** Relit le fichier émis (texte ou .ifczip) et le compare à ce qui devait être écrit. */
export function relireIfcStructure(x: ExportIfcStructure, schema: SchemaIfc, donnees: string | Uint8Array): RelectureIfc {
  const ecarts: { cle: RelectureIfc["ecarts"][number]["cle"]; attendu: string; lu: string }[] = [];
  let l: LectureIfcStructure;
  try {
    l = lireIfcStructure(donnees);
  } catch (err) {
    return { identique: false, ecarts: [{ cle: "schema", attendu: schema, lu: err instanceof Error ? err.message : "illisible" }], etages: 0, objets: 0, baies: 0, triangles: 0, jeuxProprietes: 0, classifications: 0 };
  }
  const tri = l.objets.reduce((s, o) => s + o.triangles.length / 3, 0);
  if (l.schema !== schema) ecarts.push({ cle: "schema", attendu: schema, lu: l.schema ?? "" });
  if (l.etages.length !== x.etages) ecarts.push({ cle: "etages", attendu: String(x.etages), lu: String(l.etages.length) });
  if (l.objets.length !== x.objets) ecarts.push({ cle: "objets", attendu: String(x.objets), lu: String(l.objets.length) });
  if (tri !== x.triangles) ecarts.push({ cle: "triangles", attendu: String(x.triangles), lu: String(tri) });
  const lus = new Set(l.objets.map((o) => o.globalId));
  // Un GlobalId porté par deux entités du fichier (objet, étage, relation…) n'identifie plus rien : compté comme perdu.
  const manquants = x.globalIds.slice(0, x.objets).filter((g) => !lus.has(g)).length + (l.globalIdsDoubles ?? 0);
  if (manquants > 0) ecarts.push({ cle: "globalIds", attendu: String(x.objets), lu: String(x.objets - manquants) });
  // Baies (F16, lot 0) : écrites sans géométrie, relues à part, GlobalId compris (rangées après les locaux).
  const baiesLues = l.sansForme.filter((b) => b.classe === "IfcDoor" || b.classe === "IfcWindow");
  const xb = x.baies ?? 0;
  const gidsBaies = new Set(baiesLues.map((b) => b.globalId));
  const baiesRetrouvees = x.globalIds.slice(x.globalIds.length - xb).filter((g) => gidsBaies.has(g)).length;
  if (baiesLues.length !== xb || baiesRetrouvees !== xb) ecarts.push({ cle: "baies", attendu: String(xb), lu: String(Math.min(baiesLues.length, baiesRetrouvees)) });
  // Liens d'ouverture des baies importées (LOD-P8).
  const liensLus = l.objets.filter((o) => o.baie?.lien).length;
  if ((x.liensBaies ?? 0) !== liensLus) ecarts.push({ cle: "baies", attendu: String(x.liensBaies ?? 0), lu: String(liensLus) });
  // Types de murs (F16, lot 1).
  if ((x.typesMurs ?? 0) !== l.typesMurs) ecarts.push({ cle: "types", attendu: String(x.typesMurs ?? 0), lu: String(l.typesMurs) });
  // Jeux de propriétés (F16, lot 2).
  if ((x.jeuxProprietes ?? 0) !== l.jeuxProprietes) ecarts.push({ cle: "proprietes", attendu: String(x.jeuxProprietes ?? 0), lu: String(l.jeuxProprietes) });
  // Codes de classification (F16, lot 4).
  if ((x.classifications ?? 0) !== l.classifications) ecarts.push({ cle: "classifications", attendu: String(x.classifications ?? 0), lu: String(l.classifications) });
  // Limites des espaces (F17, lot 7).
  if ((x.limitesEspaces ?? 0) !== (l.limitesEspaces ?? 0)) ecarts.push({ cle: "limites", attendu: String(x.limitesEspaces ?? 0), lu: String(l.limitesEspaces ?? 0) });
  // Appareils et câbles (FAB-466) : sans corps, l'import ne les reprend pas ; leurs identités sont cherchées dans le fichier.
  const attendus = (x.electricite?.appareils ?? 0) + (x.electricite?.cables ?? 0);
  if (attendus > 0) {
    const presents = new Set(Array.from(texteIfcDe(donnees).matchAll(/^#\d+=IFC\w+\('([\w$]{22})'/gm), (r) => r[1]!));
    const fin = x.globalIds.length - xb;
    const lusElectricite = x.globalIds.slice(fin - attendus, fin).filter((id) => presents.has(id)).length;
    if (lusElectricite !== attendus) ecarts.push({ cle: "electricite", attendu: String(attendus), lu: String(lusElectricite) });
  }
  const g = x.georef;
  const ok = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a));
  if (g ? !(l.georef && l.georef.systeme === g.systeme && ok(l.georef.e, g.e) && ok(l.georef.n, g.n) && l.georef.h !== null && ok(l.georef.h, g.h!) && ok(l.georef.xAbscisse, g.xAbscisse) && ok(l.georef.xOrdonnee, g.xOrdonnee) && Math.abs(l.georef.echelle - g.echelle) < 1e-9
    && l.georef.systemeVertical === g.systemeVertical && l.georef.statutAltitude === g.statutAltitude && l.georef.statutNord === g.statutNord) : l.georef !== null) {
    ecarts.push({ cle: "georef", attendu: g ? `${g.systeme} ${g.e} ${g.n} ${g.h} ${g.systemeVertical} × ${g.echelle}` : "-", lu: l.georef ? `${l.georef.systeme} ${l.georef.e} ${l.georef.n} ${l.georef.h} ${l.georef.systemeVertical} × ${l.georef.echelle}` : "-" });
  }
  return { identique: ecarts.length === 0, ecarts, etages: l.etages.length, objets: l.objets.length, baies: baiesLues.length, triangles: tri, jeuxProprietes: l.jeuxProprietes, classifications: l.classifications };
}

export type CleControleIfc = "vides-non-perces" | "importes-en-partie" | "georef-declare" | "georef-site" | "georef-absent" | EmpechementSiteIfc | "reference-absente" | "vertical-absent" | "vertical-desaccord" | "valeurs-estimees" | "statuts-non-precises" | "baies-modifiees" | "escaliers-modifies" | "objets-niveau" | "objets-sans-niveau" | "non-etanches" | "niveaux-vides" | "vide" | "classes-ramenees" | "georef-2x3" | "generiques" | "baies-hors-plan" | "non-evaluees" | "quantites-omises" | "exigences";
export interface ConstatIfc {
  readonly cle: CleControleIfc;
  readonly niveau: "ok" | "attention" | "bloquant";
  readonly nombre?: number;
  readonly noms?: string;
  /** (F16, lot 5) Objets distincts en écart aux exigences BIM. */
  readonly objets?: number;
  /** Valeurs de position visées (altitude du ±0,00, nord), à nommer par l'interface. */
  readonly champs?: readonly ("altitude" | "nord")[];
  /** Détail des baies modifiées : une perte et son motif, comptées. */
  readonly motifs?: readonly { readonly motif: PerteBaieIfc["motif"]; readonly nombre: number }[];
  /** Détail des escaliers modifiés : la pièce concernée et son motif. */
  readonly pieces?: readonly { readonly motif: MotifEscalierModifie | "identite-reservee"; readonly nom: string }[];
  /** Pièces d'escalier concernées sans escalier connu : « nombre » ne compte que des escaliers. */
  readonly isolees?: number;
}

/** Système vertical et statuts effectifs : ceux de l'altitude d'abord, sinon le système vertical du point de base déclaré. */
function qualiteGeoref(m: Modele, o: Pick<OptionsExportIfcStructure, "qualiteReference" | "pointDeBaseSite">): { readonly systemeVertical: string; readonly statutAltitude: StatutValeur | null; readonly statutNord: StatutValeur | null } {
  const pb = m.annotations?.reglages?.pointDeBase;
  return {
    systemeVertical: systemeVerticalPlanche(o.qualiteReference, pb),
    statutAltitude: o.qualiteReference?.statut ?? null,
    statutNord: pb ? pb.rotationStatut ?? null : o.pointDeBaseSite?.statutNord ?? null,
  };
}

/** Pourquoi rien ne peut être tiré du site (l'appelant le sait : nord, projection). */
export type EmpechementSiteIfc = "georef-calcul" | "nord-non-evalue" | "projection-impossible" | "position-non-transmise";

/** Contrôle avant émission : constats sur le modèle et les options ; seul un modèle vide bloque l'export. */
export function controlerAvantEmissionIfc(m: Modele, o: { readonly schema: SchemaIfc; readonly georef: boolean; readonly reference: number | null; readonly empechementSite?: EmpechementSiteIfc } & Pick<OptionsExportIfcStructure, "qualiteReference" | "pointDeBaseSite">): ConstatIfc[] {
  m = modeleCompte(m);
  const r: ConstatIfc[] = [];
  const maillages = maillagesIfc(m).filter((x) => x.triangles.length > 0);
  if (maillages.length === 0) return [{ cle: "vide", niveau: "bloquant" }];
  const pbPlanche = m.annotations?.reglages?.pointDeBase;
  const pb = pbPlanche ?? o.pointDeBaseSite?.point;
  if (o.georef) {
    const q = qualiteGeoref(m, o);
    const desaccord = desaccordVertical(o.qualiteReference, pbPlanche);
    const possible = !!pb && o.reference !== null && q.systemeVertical !== "";
    if (!pb) r.push({ cle: o.empechementSite ?? "georef-absent", niveau: "attention" });
    else if (o.reference === null) r.push({ cle: "reference-absente", niveau: "attention" });
    else if (desaccord) r.push({ cle: "vertical-desaccord", niveau: "attention", noms: `${desaccord.zero} / ${desaccord.point}` });
    else if (!q.systemeVertical) r.push({ cle: "vertical-absent", niveau: "attention" });
    else r.push(pbPlanche ? { cle: "georef-declare", niveau: "ok" } : { cle: "georef-site", niveau: "ok", noms: o.pointDeBaseSite!.site });
    for (const [cle, statut] of [["valeurs-estimees", "estimee"], ["statuts-non-precises", null]] as const) {
      const champs = [...(q.statutAltitude === statut ? ["altitude" as const] : []), ...(q.statutNord === statut ? ["nord" as const] : [])];
      if (possible && champs.length > 0) r.push({ cle, niveau: "attention", champs });
    }
    if (possible && o.schema === "IFC2X3") r.push({ cle: "georef-2x3", niveau: "attention" });
  }
  const niveaux = Object.values(m.annotations?.niveaux ?? {});
  const occs = maillages.filter((x) => x.id !== "racine").map((x) => m.racine.occurrences[x.id]);
  const sans = occs.filter((x) => x && x.niveau === undefined).length + (maillages.some((x) => x.id === "racine") ? 1 : 0);
  if (niveaux.length > 0) r.push(sans === 0 ? { cle: "objets-niveau", niveau: "ok" } : { cle: "objets-sans-niveau", niveau: "attention", nombre: sans });
  const ne = nonEtanchesDe(maillages);
  if (ne > 0) r.push({ cle: "non-etanches", niveau: "attention", nombre: ne });
  const vides = niveaux.filter((nv) => !occs.some((x) => x?.niveau === nv.id)).sort((a, b) => a.altitude - b.altitude);
  if (vides.length > 0) r.push({ cle: "niveaux-vides", niveau: "attention", nombre: vides.length, noms: vides.map((x) => x.nom).join(", ") });
  const ramenees = occs.filter((x) => x?.ifc && !FINS[SANS_STANDARD(x.ifc.classe)]).length;
  if (ramenees > 0) r.push({ cle: "classes-ramenees", niveau: "attention", nombre: ramenees });
  // (F16, lot 0) Objets sans classe, écrits en IfcBuildingElementProxy : comptés et nommés, jamais classés d'office.
  const classeDe = classeurIfc(m);
  const generiques = maillages.filter((x) => classeDe(x.id).origine === "generique");
  // (LOD-V) Objets reçus dont un vide n'a pas été percé : leur corps est plein à tort, il part tel quel mais on le dit.
  const pleins = maillages.filter((x) => { const o = m.racine.occurrences[x.id]; return !!o && videsNonPercesDe(o, m.definitions[o.definition]) > 0; });
  if (pleins.length > 0) r.push({ cle: "vides-non-perces", niveau: "attention", nombre: pleins.length, noms: nomsCourts(pleins.map((x) => x.nom)) });
  const partiels = maillages.filter((x) => importeEnPartieDe(m.definitions[m.racine.occurrences[x.id]?.definition ?? ""]));
  if (partiels.length > 0) r.push({ cle: "importes-en-partie", niveau: "attention", nombre: partiels.length, noms: nomsCourts(partiels.map((x) => x.nom)) });
  if (generiques.length > 0) r.push({ cle: "generiques", niveau: "attention", nombre: generiques.length, noms: nomsCourts(generiques.map((x) => x.nom)) });
  // Baies d'un mur incliné ou déformé hors du plan : non écrites, nommées par leur repère.
  const horsPlan = baiesHorsPlanIfc(m, new Set(maillages.map((x) => x.id)));
  if (horsPlan.length > 0) r.push({ cle: "baies-hors-plan", niveau: "attention", nombre: horsPlan.length, noms: nomsCourts(horsPlan) });
  // LOD-P8-R : baies importées dont le lien au mur ou les cotes ne valent plus ; elles sont écrites sans eux.
  const pertes = baiesAReemettre(m, classeDe).pertes;
  if (pertes.length > 0) {
    const nombres = new Map<PerteBaieIfc["motif"], number>();
    for (const p of pertes) nombres.set(p.motif, (nombres.get(p.motif) ?? 0) + 1);
    r.push({ cle: "baies-modifiees", niveau: "attention", nombre: new Set(pertes.map((p) => p.baie)).size, motifs: [...nombres].map(([motif, nombre]) => ({ motif, nombre })) });
  }
  // Escaliers importés dont une pièce a changé : écrits sans IfcStair ni agrégation, chaque pièce nommée avec son motif.
  const escaliers = escaliersImportesAvantExport(m, new Set(maillages.map((x) => x.id))).pertes;
  if (escaliers.length > 0) {
    r.push({ cle: "escaliers-modifies", niveau: "attention", nombre: new Set(escaliers.flatMap((p) => p.escalier ?? [])).size,
      isolees: escaliers.filter((p) => p.escalier === null).length,
      pieces: escaliers.map((p) => ({ motif: p.motif, nom: p.nomPiece || p.nomEscalier || p.piece || p.escalier || "" })) });
  }
  // (F16, lot 2) Propriétés non évaluées : écrites sans valeur ; quantités non évaluées : omises. Nommées « objet : nom ».
  const rp2 = releveProprietesIfc(m, maillages.filter((x) => x.id !== "racine").map((x) => ({ id: x.id, nom: x.nom })));
  const ne2 = rp2.nonEvaluees;
  if (ne2.length > 0) r.push({ cle: "non-evaluees", niveau: "attention", nombre: ne2.length, noms: nomsCourts(ne2) });
  if (rp2.quantitesOmises.length > 0) r.push({ cle: "quantites-omises", niveau: "attention", nombre: rp2.quantitesOmises.length, noms: nomsCourts(rp2.quantitesOmises) });
  // (F16, lot 5) Exigences BIM de l'ensemble copié dans la Planche : signalées, jamais bloquantes ni corrigées.
  const v = verifierExigences(m);
  if (v.ensemble) r.push(v.ecarts.length === 0 ? { cle: "exigences", niveau: "ok", nombre: 0, objets: 0, noms: `${v.ensemble.nom} ${v.ensemble.edition}` } : { cle: "exigences", niveau: "attention", nombre: v.ecarts.length, objets: v.objets, noms: `${v.ensemble.nom} ${v.ensemble.edition}` });
  return r;
}

/** Trois noms au plus, puis « … » : assez pour retrouver les objets, sans allonger le constat. */
const nomsCourts = (noms: readonly string[]): string => (noms.length > 3 ? `${noms.slice(0, 3).join(", ")}, …` : noms.join(", "));

/** Compte des classes qu'écrirait l'export (aperçu du panneau) : objets, baies (F16, lot 0) et objets génériques. */
export interface ClassesAExporter {
  readonly classes: Readonly<Record<string, number>>;
  readonly importes: number;
  readonly etages: number;
  readonly locaux: number;
  /** Objets et baies écrits (hors étages et locaux). */
  readonly total: number;
  /** Objets écrits en IfcBuildingElementProxy. */
  readonly generiques: number;
  /** (F16, lot 1) Types de murs écrits (IfcWallType). */
  readonly typesMurs: number;
  /** (F16, lot 1) Objets classés à la main, par classe. */
  readonly choisies: Readonly<Record<string, number>>;
  /** (F16, lot 2) Jeux de propriétés écrits : jeux, objets porteurs, propriétés, non évaluées. */
  readonly proprietes: { readonly jeux: number; readonly objets: number; readonly proprietes: number; readonly nonEvaluees: number };
  /** (FAA-512) Quantités du métré qui seront écrites. */
  readonly quantites: BilanQuantitesIfc;
  /** (FAB-466) Appareils et câbles électriques écrits, et ceux qui ne le seront pas, faute de place. */
  readonly electricite: BilanElectriciteIfc;
  /** (F16, lot 4) Tables de classification écrites et objets codés. */
  readonly classifications: { readonly tables: number; readonly objets: number };
  /** Escaliers natifs V2 écrits en IfcStair d'un seul tenant, sans volées ni paliers (aucune décomposition vérifiée). */
  readonly escaliersSansVolees: number;
  /** Parmi eux, ceux dont les volées sont déclarées mais dont la décomposition est refusée (motif gardé à l'export dédié). */
  readonly escaliersDecomposables: number;
  /** Nombre de volées déclarées par ces escaliers (somme des volées de leurs liaisons natives). */
  readonly voleesDeclarees: number;
  /** Escaliers natifs V2 écrits avec leurs volées et paliers, comme l'export dédié (revue de A sur #890). */
  readonly escaliersDecomposes: number;
  /** Volées écrites par ces escaliers. */
  readonly voleesDecomposees: number;
}
/** Le panneau relit ce relevé à chaque dessin de la Planche : un modèle, immuable, n'est relevé qu'une fois. */
const releves = new WeakMap<Modele, ClassesAExporter>();
export function classesAExporter(m: Modele): ClassesAExporter {
  const deja = releves.get(m);
  if (deja) return deja;
  const releve = releverClasses(m);
  releves.set(m, releve);
  return releve;
}
function releverClasses(m: Modele): ClassesAExporter {
  m = modeleCompte(m);
  const classeDe = classeurIfc(m);
  const classes: Record<string, number> = {};
  const choisies: Record<string, number> = {};
  let importes = 0;
  const ecrits = new Set<Id>();
  const porteurs: { id: Id; nom: string }[] = [];
  const classesEcrites = new Map<Id, string>();
  for (const mesh of maillagesIfc(m)) {
    if (mesh.triangles.length === 0) continue;
    ecrits.add(mesh.id);
    if (mesh.id !== "racine") porteurs.push({ id: mesh.id, nom: mesh.nom });
    const c = classeDe(mesh.id);
    if (c.origine === "importee") importes++;
    classesEcrites.set(mesh.id, c.classe);
    if (c.origine === "choisie") choisies[c.classe] = (choisies[c.classe] ?? 0) + 1;
    classes[c.classe] = (classes[c.classe] ?? 0) + 1;
  }
  for (const b of baiesIfc(m, ecrits)) classes[b.classe] = (classes[b.classe] ?? 0) + 1;
  // Contre-revue de A (P3) : un escalier décomposé écrit aussi ses volées (IfcStairFlight) et paliers (IfcSlab) ; le
  // tableau compte les mêmes produits que le fichier.
  for (const [id, d] of decompositionsGenerales(m)) {
    if (!ecrits.has(id)) continue;
    for (const p of d.parties) classes[p.classe] = (classes[p.classe] ?? 0) + 1;
  }
  // Un escalier importé intact est réécrit avec son IfcStair, sans corps, en plus de ses pièces.
  const reemis = escaliersImportesAvantExport(m, ecrits).groupes.length;
  if (reemis > 0) classes.IfcStair = (classes.IfcStair ?? 0) + reemis;
  const total = Object.values(classes).reduce((a, b) => a + b, 0);
  const rp = releveProprietesIfc(m, porteurs);
  const metre = quantitesMetreIfc(m, classesEcrites, false);
  const types = new Set([...typesDesMurs(m)].filter(([occ]) => ecrits.has(occ)).map(([, t]) => t));
  return { classes, importes, etages: Object.keys(m.annotations?.niveaux ?? {}).length, locaux: locauxTries(m).length, total, generiques: classes["IfcBuildingElementProxy"] ?? 0, typesMurs: types.size, choisies, proprietes: { jeux: rp.jeux, objets: rp.objets, proprietes: rp.proprietes, nonEvaluees: rp.nonEvaluees.length }, quantites: bilanQuantites(metre), electricite: bilanElectriciteIfc(m), classifications: releveClassifications(m, porteurs.map((p) => p.id)),
    ...escaliersV2SansVolees(m, ecrits) };
}

const bilanQuantites = (q: QuantitesMetreIfc): BilanQuantitesIfc => ({ objets: q.jeux.size, nonEvalues: q.nonEvalues.length, recus: q.recus });

/** (F16, lot 4) Tables écrites et objets portant au moins un code, parmi les objets écrits. */
function releveClassifications(m: Modele, objets: readonly Id[]): { readonly tables: number; readonly objets: number } {
  const tables = new Set<string>();
  let codes = 0;
  for (const id of objets) {
    const def = m.racine.occurrences[id]?.definition;
    const cs = def ? classificationsDe(m, def) : [];
    if (cs.length) codes++;
    for (const c of cs) tables.add(cleTable(c));
  }
  return { tables: tables.size, objets: codes };
}

