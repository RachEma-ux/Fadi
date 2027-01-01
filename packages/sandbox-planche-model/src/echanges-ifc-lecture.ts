/**
 * Cas 2 du catalogue, lot 6 (27 novembre 2026) : lecture IFC complète, pure et sans dépendance.
 *
 * - n° 2 (D10-F14-020) : les placements `IfcLocalPlacement` sont composés avec leur parent (site → bâtiment → étage →
 *   objet) : chaque objet est posé à sa place, jamais à l'origine.
 * - n° 22 (D10-F14-023) : représentations lues : `IfcTriangulatedFaceSet`, `IfcPolygonalFaceSet`,
 *   `IfcExtrudedAreaSolid` (profils rectangle, cercle — approché —, polyligne, courbe indexée, avec vides),
 *   `IfcFacetedBrep` et `IfcMappedItem` ; toute autre représentation est comptée « non lue », avec sa classe et l'objet.
 * - n° 91 (D10-F14-022) : nom, classe, GlobalId, jeux de propriétés et quantités tels qu'écrits dans le fichier, étage
 *   (`IfcRelContainedInSpatialStructure`, `IfcRelAggregates`) — aucune valeur absente n'est remplacée.
 *
 * Unités : longueur SI (mètre et préfixes) ou unité convertie (`IfcConversionBasedUnit`) ; une autre unité est refusée.
 */
import { appliquer, composer, inverserMatrice, type Matrice4 } from "./geometrie-libre.js";
import { triangulerFace } from "./maillage.js";
import { BornesLectureIfc, ELEMENTS_A_FACES, noterRefus, percerHoteIfc, repartirOuvertures, trianglesFaceIfc, VIDE_DEJA_PERCE, volumeSigne, type CorpsIfc, type DecoupeNonFaiteIfc, type FormeOuverture, type MoteurDecoupe, type RefusDecoupes } from "./decoupes-ifc.js";
import { METHODE_METRE_FADI } from "./ifc-root.js";
import { add, cross, dot, len, normalize, scale, sub, v3, type Vec3 } from "./vecteur.js";
import { SuiviCouleurs, lireStylesIfc, reunirCouleursIfc, type CouleursIfc, type PeintureIfc } from "./couleurs-ifc.js";
import { ErreurImport, erreurUnitesContradictoires, motifUniteIfc, retenirUniteIfc, type UniteNonLueIfc } from "./echanges-import.js";
import { ajouterParentIfc, etagesAtteintsIfc, type EtageAmbiguIfc } from "./etages-objets-ifc.js";
import { schemasAmbigusStep, type ObjetEcarteIfc } from "./ifc-step.js";
import { decouperBooleenIfc, planDemiEspace, type DemiEspaceIfc } from "./booleens-ifc.js";
import { pointsCourbeIndexee } from "./courbes-indexees-ifc.js";
import { JEU_CREDITS_RELIEF, origineIfcDe, type OrigineIfc } from "./origine-ifc.js";
import { creditsLus, creditsNonRepris } from "./origine-objets.js";

// ————————————————————————————————————————————————————————————— Lecture STEP (ISO 10303-21)

export interface RefStep { readonly ref: number }
export interface EnumStep { readonly enum: string }
export interface TypeStep { readonly type: string; readonly valeur: ValeurStep }
export type ValeurStep = null | number | string | RefStep | EnumStep | TypeStep | readonly ValeurStep[];

export interface EntiteStep { readonly id: number; readonly type: string; readonly args: readonly ValeurStep[] }

const estPalier = (v: ValeurStep | undefined): boolean => typeof v === "object" && v !== null && "enum" in v && v.enum === "LANDING";

/** Décodage des chaînes STEP : apostrophe doublée, `\X2\…\X0\` (UTF-16), `\X\hh` (ISO 8859-1), `\S\c`. */
export function decoderChaineStep(s: string): string {
  return s
    .replace(/''/g, "'")
    .replace(/\\X2\\([0-9A-Fa-f]+)\\X0\\/g, (_, h: string) => {
      let r = "";
      for (let i = 0; i + 4 <= h.length; i += 4) r += String.fromCharCode(parseInt(h.slice(i, i + 4), 16));
      return r;
    })
    .replace(/\\X\\([0-9A-Fa-f]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\S\\(.)/g, (_, c: string) => String.fromCharCode(c.charCodeAt(0) + 128))
    .replace(/\\\\/g, "\\");
}

/** Arguments d'une entité : `(…)` lu récursivement. */
function lireArgs(s: string, i0: number): { valeurs: ValeurStep[]; fin: number } {
  const valeurs: ValeurStep[] = [];
  let i = i0;
  const espaces = () => {
    while (i < s.length && /\s/.test(s[i] as string)) i++;
  };
  espaces();
  if (s[i] === ")") return { valeurs, fin: i + 1 };
  for (;;) {
    espaces();
    const c = s[i];
    let v: ValeurStep;
    if (c === "$" || c === "*") {
      v = null;
      i++;
    } else if (c === "#") {
      const m = /^#(\d+)/.exec(s.slice(i, i + 24));
      v = { ref: Number(m?.[1]) };
      i += m?.[0].length ?? 1;
    } else if (c === "'") {
      let j = i + 1;
      let brut = "";
      for (;;) {
        if (j >= s.length) throw new ErreurImport("illisible", "Chaîne IFC non fermée.");
        if (s[j] === "'") {
          if (s[j + 1] === "'") {
            brut += "''";
            j += 2;
            continue;
          }
          break;
        }
        brut += s[j];
        j++;
      }
      v = decoderChaineStep(brut);
      i = j + 1;
    } else if (c === ".") {
      const m = /^\.([A-Z0-9_]+)\./.exec(s.slice(i, i + 64));
      v = { enum: m?.[1] ?? "" };
      i += m?.[0].length ?? 1;
    } else if (c === "(") {
      const r = lireArgs(s, i + 1);
      v = r.valeurs;
      i = r.fin;
    } else if (c !== undefined && /[A-Za-z]/.test(c)) {
      const m = /^([A-Za-z0-9_]+)\s*\(/.exec(s.slice(i, i + 80));
      if (!m) throw new ErreurImport("illisible", "Valeur IFC illisible.");
      const r = lireArgs(s, i + m[0].length);
      v = { type: (m[1] as string).toUpperCase(), valeur: r.valeurs.length === 1 ? (r.valeurs[0] as ValeurStep) : r.valeurs };
      i = r.fin;
    } else {
      const m = /^[-+0-9.eE]+/.exec(s.slice(i, i + 40));
      if (!m) throw new ErreurImport("illisible", "Valeur IFC illisible.");
      v = Number(m[0]);
      i += m[0].length;
    }
    valeurs.push(v);
    espaces();
    if (s[i] === ",") {
      i++;
      continue;
    }
    if (s[i] === ")") return { valeurs, fin: i + 1 };
    throw new ErreurImport("illisible", "Liste IFC mal fermée.");
  }
}

/**
 * Entités de la section DATA ; les instructions sont coupées aux `;` hors chaînes et commentaires. Fin absente ou ligne
 * abîmée : refus, jamais une lecture en partie. Un numéro défini plusieurs fois ne dit
 * pas laquelle de ses définitions est la bonne : aucune n'est gardée, toutes sont rendues dans `repetees`.
 */
function lireEntitesStep(texte: string): { readonly entites: Map<number, EntiteStep>; readonly repetees: readonly EntiteStep[] } {
  const debut = texte.indexOf("DATA;");
  if (debut < 0) throw new ErreurImport("illisible", "Section DATA absente : ce n'est pas un fichier IFC (STEP).");
  const entites = new Map<number, EntiteStep>();
  const repetees: EntiteStep[] = [];
  const numerosRepetes = new Set<number>();
  const abimee = () => new ErreurImport("illisible", "Ligne IFC illisible : le fichier est abîmé, rien n'est importé.");
  let i = debut + 5;
  let instr = "";
  let dansChaine = false;
  for (; i < texte.length; i++) {
    const c = texte[i] as string;
    if (c === "/" && texte[i + 1] === "*" && !dansChaine) {
      const fin = texte.indexOf("*/", i + 2);
      if (fin < 0) break;
      i = fin + 1;
      instr += " ";
      continue;
    }
    if (c === "'") dansChaine = !dansChaine;
    if (c === ";" && !dansChaine) {
      const m = /^\s*#(\d+)\s*=\s*([A-Za-z0-9_]+)\s*\(/.exec(instr);
      if (m) {
        const r = lireArgs(instr, m[0].length);
        if (instr.slice(r.fin).trim()) throw abimee();
        const id = Number(m[1]);
        const entite: EntiteStep = { id, type: (m[2] as string).toUpperCase(), args: r.valeurs };
        const precedente = entites.get(id);
        if (precedente || numerosRepetes.has(id)) {
          if (precedente) repetees.push(precedente);
          repetees.push(entite);
          numerosRepetes.add(id);
          entites.delete(id);
        } else entites.set(id, entite);
      } else if (/^\s*ENDSEC\s*$/i.test(instr)) return { entites, repetees };
      else if (instr.trim() && !/^\s*#\d+\s*=\s*\(/.test(instr)) throw abimee();
      instr = "";
      continue;
    }
    instr += c;
  }
  throw new ErreurImport("illisible", "Fichier IFC incomplet : sa fin manque. Rien n'est importé ; exportez-le ou téléchargez-le de nouveau.");
}

// ————————————————————————————————————————————————————————————— Modèle lu

export type GenreRepresentation = "triangulation" | "faces-polygonales" | "extrusion" | "brep";

export interface ObjetIfc {
  readonly globalId: string | null;
  /** Classe IFC telle qu'écrite (IfcWall…). */
  readonly classe: string;
  /** Palier : IfcSlab de PredefinedType LANDING. Aucun autre type prédéfini n'est retenu. */
  readonly predefini?: "LANDING";
  readonly nom: string | null;
  readonly etage: string | null;
  /** Classe et contenants lus dans le fichier. */
  readonly origine: OrigineIfc;
  /** Crédits du relief que montre l'objet, écrits par Fadi. */
  readonly credits?: readonly string[];
  /** Triangles posés (placements composés), en mètres. */
  readonly triangles: readonly (readonly [Vec3, Vec3, Vec3])[];
  /** (X-402) Couleur lue, par rang dans `couleurs.matieres` ; absente = aucune. */
  readonly peinture?: PeintureIfc;
  /** Jeux de propriétés et de quantités, valeurs telles qu'écrites. */
  readonly proprietes: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** (F16, lot 2) Type IFC de chaque valeur (IFCLABEL, IFCLENGTHMEASURE, IFCQUANTITYLENGTH…), pour la réécrire telle quelle. */
  readonly typesProprietes: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** Une courbe (cercle) a été approchée par des segments. */
  readonly approche: boolean;
  /** Classes des représentations non lues de cet objet. */
  readonly nonLues: readonly string[];
  /** (LOD-V) Vides déclarés et non percés : le volume de l'objet n'est pas évalué ; absent = aucun. */
  readonly decoupesNonFaites?: number;
}

export interface EtageIfc {
  readonly nom: string;
  /** Altitude déclarée (m) ; `null` = non déclarée. */
  readonly altitude: number | null;
}

export interface LectureIfc {
  readonly objets: readonly ObjetIfc[];
  readonly etages: readonly EtageIfc[];
  /** Représentations lues, par genre. */
  readonly lues: Readonly<Record<GenreRepresentation, number>>;
  /** Ouvertures (`IfcOpeningElement`) : vides, jamais posées comme objets. */
  readonly ouvertures: number;
  /** (LOD-V) Ouvertures percées dans leur hôte. */
  readonly ouverturesPercees: number;
  /** (LOD-V) Vides non percés, objet par objet et motif par motif. */
  readonly decoupesNonFaites: readonly DecoupeNonFaiteIfc[];
  /** Crédits du relief au-delà de ceux qu'un objet garde, à dire ; absent = aucun. */
  readonly creditsNonRepris?: number;
  /** Mètres par unité de longueur du fichier ; sans valeur tant que `uniteNonLue` est présent. */
  readonly echelle: number;
  /** Le fichier ne donne pas son unité de longueur et aucune n'a été choisie : rien ne se pose. */
  readonly uniteNonLue?: UniteNonLueIfc;
  /** L'unité vient de l'utilisateur, pas du fichier. */
  readonly uniteChoisie?: UniteNonLueIfc;
  /** Objets que le fichier rattache à plusieurs étages : leur `etage` est `null`. */
  readonly etagesAmbigus?: readonly EtageAmbiguIfc[];
  /** Objets du fichier qui ne sont pas importés : numéro défini plusieurs fois, ou aucune forme. */
  readonly ecartes?: readonly ObjetEcarteIfc[];
  /** (X-402) Couleurs du fichier ; absent = il n'en porte pas. */
  readonly couleurs?: CouleursIfc;
}

/** Classes courantes, pour écrire la classe comme la norme (IFCWALLSTANDARDCASE → IfcWallStandardCase). */
const CLASSES = [
  "IfcWall", "IfcWallStandardCase", "IfcWallElementedCase", "IfcSlab", "IfcSlabStandardCase", "IfcRoof", "IfcBeam", "IfcColumn", "IfcDoor", "IfcWindow",
  "IfcStair", "IfcStairFlight", "IfcRailing", "IfcRamp", "IfcRampFlight", "IfcCovering", "IfcCurtainWall", "IfcPlate", "IfcMember", "IfcFooting",
  "IfcPile", "IfcBuildingElementProxy", "IfcFurnishingElement", "IfcFurniture", "IfcSpace", "IfcSite", "IfcBuilding", "IfcBuildingStorey",
  "IfcOpeningElement", "IfcFlowTerminal", "IfcFlowSegment", "IfcFlowFitting", "IfcDistributionElement", "IfcChimney", "IfcShadingDevice",
  "IfcTransportElement", "IfcGeographicElement", "IfcCivilElement", "IfcElementAssembly", "IfcBuildingElementPart", "IfcVirtualElement",
  "IfcTriangulatedFaceSet", "IfcPolygonalFaceSet", "IfcExtrudedAreaSolid", "IfcFacetedBrep", "IfcMappedItem", "IfcAdvancedBrep",
  "IfcBooleanClippingResult", "IfcBooleanResult", "IfcSweptDiskSolid", "IfcRevolvedAreaSolid", "IfcFacetedBrepWithVoids", "IfcBoundingBox",
  "IfcPolyline", "IfcIndexedPolyCurve", "IfcCompositeCurve", "IfcTrimmedCurve", "IfcCircle", "IfcGeometricCurveSet", "IfcShellBasedSurfaceModel",
  "IfcFaceBasedSurfaceModel", "IfcSurfaceCurveSweptAreaSolid", "IfcFixedReferenceSweptAreaSolid", "IfcCsgSolid", "IfcBlock",
  "IfcDuctSegment", "IfcDuctFitting", "IfcPipeSegment", "IfcPipeFitting", "IfcCableCarrierSegment", "IfcCableCarrierFitting", "IfcCableSegment",
  "IfcLightFixture", "IfcSanitaryTerminal", "IfcAirTerminal", "IfcFlowController", "IfcDistributionFlowElement", "IfcReinforcingBar", "IfcReinforcingMesh",
  "IfcMechanicalFastener", "IfcDiscreteAccessory",
];
const CLASSE_PAR_MAJ = new Map(CLASSES.map((c) => [c.toUpperCase(), c]));
/**
 * Structure spatiale, ouvertures, repères, raccords de réseau et modèle de calcul (`IfcStructural…`) : sans forme, ils ne
 * manquent pas au dessin. Un ouvrage (mur, conduit, équipement) n'y est jamais.
 */
const SANS_FORME_PROPRE: ReadonlySet<string> = new Set(["IFCSITE", "IFCBUILDING", "IFCBUILDINGSTOREY", "IFCSPACE", "IFCSPATIALZONE", "IFCOPENINGELEMENT", "IFCOPENINGSTANDARDCASE", "IFCGRID", "IFCANNOTATION", "IFCVIRTUALELEMENT",
  "IFCEXTERNALSPATIALELEMENT", "IFCFACILITY", "IFCFACILITYPART", "IFCFACILITYPARTCOMMON", "IFCBRIDGE", "IFCBRIDGEPART", "IFCROAD", "IFCROADPART", "IFCRAILWAY", "IFCRAILWAYPART", "IFCMARINEFACILITY", "IFCMARINEPART",
  "IFCREFERENT", "IFCDISTRIBUTIONPORT"]);
export const sansFormePropre = (type: string) => SANS_FORME_PROPRE.has(type) || type.startsWith("IFCSTRUCTURAL");
export const classeIfc = (type: string): string => CLASSE_PAR_MAJ.get(type) ?? (type.startsWith("IFC") ? `Ifc${type.slice(3, 4)}${type.slice(4).toLowerCase()}` : type);

const FACTEURS_SI: Readonly<Record<string, number>> = { "": 1, MILLI: 0.001, CENTI: 0.01, DECI: 0.1, KILO: 1000 };

/** Segments d'un cercle de profil (approché, déclaré). */
const SEGMENTS_CERCLE = 24;

const IDENTITE: Matrice4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

class Lecteur {
  echelle = 1;
  constructor(readonly e: Map<number, EntiteStep>) {}

  get(v: ValeurStep | undefined): EntiteStep | undefined {
    return v && typeof v === "object" && "ref" in v ? this.e.get(v.ref) : undefined;
  }

  nombres(v: ValeurStep | undefined): number[] {
    return Array.isArray(v) ? v.map((x) => (typeof x === "number" ? x : Number.NaN)) : [];
  }

  /** Point cartésien (2D ou 3D) en mètres. */
  point(v: ValeurStep | undefined): Vec3 | null {
    const p = this.get(v);
    if (!p || p.type !== "IFCCARTESIANPOINT") return null;
    const c = this.nombres(p.args[0]);
    if (c.length < 2 || c.some((x) => !Number.isFinite(x))) return null;
    return v3((c[0] as number) * this.echelle, (c[1] as number) * this.echelle, (c[2] ?? 0) * this.echelle);
  }

  direction(v: ValeurStep | undefined, defaut: Vec3): Vec3 {
    const d = this.get(v);
    if (!d || d.type !== "IFCDIRECTION") return defaut;
    const c = this.nombres(d.args[0]);
    const r = v3(c[0] ?? 0, c[1] ?? 0, c[2] ?? 0);
    return len(r) > 1e-12 ? normalize(r) : defaut;
  }

  /** Matrice d'un `IfcAxis2Placement3D` ou `IfcAxis2Placement2D`. */
  placement(v: ValeurStep | undefined): Matrice4 {
    const p = this.get(v);
    if (!p) return IDENTITE;
    const o = this.point(p.args[0]) ?? v3(0, 0, 0);
    let z = v3(0, 0, 1);
    let x = v3(1, 0, 0);
    if (p.type === "IFCAXIS2PLACEMENT3D") {
      z = this.direction(p.args[1], z);
      x = this.direction(p.args[2], x);
    } else if (p.type === "IFCAXIS2PLACEMENT2D") x = this.direction(p.args[1], x);
    else return IDENTITE;
    x = sub(x, scale(z, dot(x, z)));
    x = len(x) > 1e-9 ? normalize(x) : Math.abs(z.x) < 0.9 ? normalize(cross(v3(0, 1, 0), z)) : normalize(cross(z, v3(0, 0, 1)));
    const y = cross(z, x);
    return [x.x, y.x, z.x, o.x, x.y, y.y, z.y, o.y, x.z, y.z, z.z, o.z, 0, 0, 0, 1];
  }

  /** `IfcLocalPlacement` composé avec ses parents (n° 2). */
  placementLocal(v: ValeurStep | undefined, profondeur = 0): Matrice4 {
    const p = this.get(v);
    if (!p || p.type !== "IFCLOCALPLACEMENT" || profondeur > 64) return IDENTITE;
    const local = this.placement(p.args[1]);
    return p.args[0] ? composer(this.placementLocal(p.args[0], profondeur + 1), local) : local;
  }

  /** Liste de points 3D d'une `IfcCartesianPointList3D` (ou 2D, z = 0), en mètres. */
  listePoints(v: ValeurStep | undefined): Vec3[] | null {
    const l = this.get(v);
    if (!l || (l.type !== "IFCCARTESIANPOINTLIST3D" && l.type !== "IFCCARTESIANPOINTLIST2D")) return null;
    const lignes = Array.isArray(l.args[0]) ? (l.args[0] as readonly ValeurStep[]) : [];
    return lignes.map((q) => {
      const c = this.nombres(q);
      return v3((c[0] ?? 0) * this.echelle, (c[1] ?? 0) * this.echelle, (c[2] ?? 0) * this.echelle);
    });
  }

  /** Contour fermé d'un profil (dans son plan, z = 0) ; `approche` si une courbe a été remplacée par des segments. */
  courbe(v: ValeurStep | undefined): { points: Vec3[]; approche: boolean } | null {
    const c = this.get(v);
    if (!c) return null;
    if (c.type === "IFCPOLYLINE") {
      const pts = (Array.isArray(c.args[0]) ? (c.args[0] as ValeurStep[]) : []).map((r) => this.point(r)).filter((p): p is Vec3 => p !== null);
      return { points: ferme(pts), approche: false };
    }
    if (c.type === "IFCINDEXEDPOLYCURVE") {
      const pts = this.listePoints(c.args[0]);
      if (!pts) return null;
      const segments = Array.isArray(c.args[1]) ? (c.args[1] as ValeurStep[]).map((s) => (s && typeof s === "object" && "type" in s ? { type: s.type, rangs: this.nombres(s.valeur) } : { type: "", rangs: [] })) : null;
      const lue = pointsCourbeIndexee(pts, segments);
      return lue && { points: ferme(lue.points), approche: lue.arcs > 0 };
    }
    return null;
  }

  /** Profil : contour extérieur, vides et placement 2D. */
  profil(v: ValeurStep | undefined): { exterieur: Vec3[]; trous: Vec3[][]; trousPerdus: number; approche: boolean } | null {
    const p = this.get(v);
    if (!p) return null;
    if (p.type === "IFCRECTANGLEPROFILEDEF") {
      const M = this.placement(p.args[2]);
      const dx = ((p.args[3] as number) * this.echelle) / 2;
      const dy = ((p.args[4] as number) * this.echelle) / 2;
      if (!(dx > 0 && dy > 0)) return null;
      return { exterieur: [v3(-dx, -dy, 0), v3(dx, -dy, 0), v3(dx, dy, 0), v3(-dx, dy, 0)].map((q) => appliquer(M, q)), trous: [], trousPerdus: 0, approche: false };
    }
    if (p.type === "IFCCIRCLEPROFILEDEF") {
      const M = this.placement(p.args[2]);
      const r = (p.args[3] as number) * this.echelle;
      if (!(r > 0)) return null;
      const pts: Vec3[] = [];
      for (let i = 0; i < SEGMENTS_CERCLE; i++) pts.push(appliquer(M, v3(r * Math.cos((2 * Math.PI * i) / SEGMENTS_CERCLE), r * Math.sin((2 * Math.PI * i) / SEGMENTS_CERCLE), 0)));
      return { exterieur: pts, trous: [], trousPerdus: 0, approche: true };
    }
    // Section en I : congés et pente d'aile ne sont pas dessinés ; un profil qui en porte est annoncé approché.
    if (p.type === "IFCISHAPEPROFILEDEF") {
      const M = this.placement(p.args[2]);
      const [l, h, ame, aile] = [3, 4, 5, 6].map((k) => (p.args[k] as number) * this.echelle) as [number, number, number, number];
      if (!(ame > 0 && aile > 0 && ame < l && 2 * aile < h)) return null;
      const x = l / 2, y = h / 2, a = ame / 2, i = y - aile;
      const pts = [[-x, -y], [x, -y], [x, -i], [a, -i], [a, i], [x, i], [x, y], [-x, y], [-x, i], [-a, i], [-a, -i], [-x, -i]] as const;
      return { exterieur: pts.map(([u, v]) => appliquer(M, v3(u, v, 0))), trous: [], trousPerdus: 0, approche: [7, 8, 9].some((k) => typeof p.args[k] === "number" && p.args[k] !== 0) };
    }
    if (p.type === "IFCARBITRARYCLOSEDPROFILEDEF" || p.type === "IFCARBITRARYPROFILEDEFWITHVOIDS") {
      const ext = this.courbe(p.args[2]);
      if (!ext || ext.points.length < 3) return null;
      const trous: Vec3[][] = [];
      let trousPerdus = 0;
      let approche = ext.approche;
      if (p.type === "IFCARBITRARYPROFILEDEFWITHVOIDS") {
        for (const r of Array.isArray(p.args[3]) ? (p.args[3] as ValeurStep[]) : []) {
          const t = this.courbe(r);
          if (t && t.points.length >= 3) {
            trous.push(t.points);
            approche ||= t.approche;
          } else trousPerdus++;
        }
      }
      return { exterieur: ext.points, trous, trousPerdus, approche };
    }
    return null;
  }
}

const egalPt = (a: Vec3, b: Vec3): boolean => len(sub(a, b)) < 1e-9;
/** Retire le point de fermeture répété d'un contour. */
function ferme(pts: Vec3[]): Vec3[] {
  return pts.length > 1 && egalPt(pts[0] as Vec3, pts[pts.length - 1] as Vec3) ? pts.slice(0, -1) : pts;
}

type Triangle = readonly [Vec3, Vec3, Vec3];

/** Triangles d'un polygone plan (vides compris), transformés par M. */
function trianglesPolygone(exterieur: readonly Vec3[], bruts: readonly (readonly Vec3[])[], M: Matrice4, { triangles: sortie, refus, bornes }: Lu): void {
  if (exterieur.length < 3) return;
  // (LOD-V) Trous que l'on ne sait pas suivre : face pleine, annoncée.
  const horsDelai = bruts.length > 0 && bornes.epuise;
  const trous = !horsDelai && bornes.mesurer(() => trousSuivis(exterieur, bruts)) ? bruts : [];
  if (trous !== bruts) noterRefus(refus, horsDelai ? "limite-atteinte" : "contour-illisible", bruts.length);
  const ext = exterieur.map((q) => appliquer(M, q));
  const tr = trous.map((b) => b.map((q) => appliquer(M, q)));
  const tous = [...ext, ...tr.flat()];
  const idx = triangulerFace(ext, tr);
  for (let i = 0; i + 2 < idx.length; i += 3) sortie.push([tous[idx[i] as number] as Vec3, tous[idx[i + 1] as number] as Vec3, tous[idx[i + 2] as number] as Vec3]);
}

const corpsDeTriangles = (t: readonly Triangle[]): CorpsIfc => ({ positions: t.flatMap((x) => x.flatMap((q) => [q.x, q.y, q.z])), triangles: t.flatMap((_, i) => [3 * i, 3 * i + 1, 3 * i + 2]) });
const trianglesDuCorps = (c: CorpsIfc): Triangle[] => {
  const q = (i: number) => v3(c.positions[3 * i]!, c.positions[3 * i + 1]!, c.positions[3 * i + 2]!);
  return Array.from({ length: c.triangles.length / 3 }, (_, i): Triangle => [q(c.triangles[3 * i]!), q(c.triangles[3 * i + 1]!), q(c.triangles[3 * i + 2]!)]);
};
const tourner = (c: Vec3[], sens: 1 | -1): Vec3[] =>
  c.reduce((s, p, i) => { const q = c[(i + 1) % c.length]!; return s + p.x * q.y - q.x * p.y; }, 0) * sens < 0 ? [...c].reverse() : c;
const triplets = (c: readonly Vec3[]) => c.map((q) => [q.x, q.y, q.z]);
const ajouterA = (m: Map<number, number[]>, cle: number, id: number): void => {
  const l = m.get(cle);
  if (l) l.push(id);
  else m.set(cle, [id]);
};
const trousSuivis = (exterieur: readonly Vec3[], trous: readonly (readonly Vec3[])[]): boolean =>
  !trous.length || (exterieur.length >= 3 && trous.every((t) => t.length >= 3) && trianglesFaceIfc(triplets(exterieur), trous.map(triplets)) !== null);

interface Lu {
  readonly booleens?: MoteurDecoupe;
  readonly bornes: BornesLectureIfc;
  /** (LOD-V) Vides de l'objet non suivis. */
  refus: RefusDecoupes;
  triangles: Triangle[];
  /** (X-402) Couleur de chaque triangle. */
  readonly suivi: SuiviCouleurs;
  approche: boolean;
  nonLues: string[];
  lues: Record<GenreRepresentation, number>;
}

/** Éléments d'une représentation, sous la matrice M (placement de l'objet composé avec un éventuel `IfcMappedItem`) ; `false` : borne atteinte. */
function lireItems(L: Lecteur, liste: ValeurStep | undefined, M: Matrice4, lu: Lu, profondeur = 0): boolean {
  const { bornes } = lu;
  for (const r of Array.isArray(liste) ? (liste as ValeurStep[]) : []) {
    const item = L.get(r);
    if (!item) continue;
    // Une forme peut être citée plusieurs fois et en contenir d'autres : au-delà des bornes, la suite est dite non lue.
    const deja = bornes.dejaVu(item.id);
    const partage = item.type === "IFCEXTRUDEDAREASOLID" && !deja && bornes.dejaVu(L.get(item.args[0])?.id ?? item.id);
    if (!bornes.elementAdmis(deja, profondeur) || (partage && bornes.repetitionsPleines)) {
      lu.nonLues.push(classeIfc("IFCMAPPEDITEM"));
      return false;
    }
    const avant = lu.triangles.length;
    lireItem(L, item, M, lu, profondeur);
    lu.suivi.forme(item.id, avant, lu.triangles.length, item.type === "IFCBOOLEANRESULT" || item.type === "IFCBOOLEANCLIPPINGRESULT");
    const faits = lu.triangles.length - avant;
    if (partage) bornes.compterProfilPartage(faits);
    else if (deja && item.type !== "IFCMAPPEDITEM" && !ELEMENTS_A_FACES.has(item.type)) bornes.compterRepetition(faits, item.type === "IFCEXTRUDEDAREASOLID");
  }
  return true;
}

function lireItem(L: Lecteur, item: EntiteStep, M: Matrice4, lu: Lu, profondeur: number): void {
  const a = item.args;
  switch (item.type) {
    case "IFCTRIANGULATEDFACESET": {
      const pts = L.listePoints(a[0]);
      const pn = L.nombres(a[4]);
      const indices = Array.isArray(a[3]) ? (a[3] as ValeurStep[]) : [];
      if (!pts || !lu.bornes.listeAdmise(L.get(a[0])!.id, pts.length)) return void lu.nonLues.push(classeIfc(item.type));
      const pt = (k: number) => pts[(pn.length ? (pn[k - 1] as number) : k) - 1];
      for (const [rang, t] of indices.entries()) {
        const [i, j, k] = L.nombres(t);
        const p = pt(i as number), q = pt(j as number), r = pt(k as number);
        if (!p || !q || !r) throw new ErreurImport("illisible", "Indices de triangles IFC hors de la liste de points.");
        lu.triangles.push([appliquer(M, p), appliquer(M, q), appliquer(M, r)]);
        lu.suivi.face(item.id, rang, lu.triangles.length - 1, lu.triangles.length);
      }
      lu.lues.triangulation++;
      return;
    }
    case "IFCPOLYGONALFACESET": {
      const pts = L.listePoints(a[0]);
      const pn = L.nombres(a[3]);
      if (!pts || !lu.bornes.listeAdmise(L.get(a[0])!.id, pts.length)) return void lu.nonLues.push(classeIfc(item.type));
      const pt = (k: number) => pts[(pn.length ? (pn[k - 1] as number) : k) - 1];
      for (const [rang, r] of (Array.isArray(a[2]) ? (a[2] as ValeurStep[]) : []).entries()) {
        const f = L.get(r), debut = lu.triangles.length;
        if (!f) continue;
        const contour = (v: ValeurStep | undefined) => L.nombres(v).map((k) => pt(k)).filter((p): p is Vec3 => !!p);
        const trous = f.type === "IFCINDEXEDPOLYGONALFACEWITHVOIDS" ? (Array.isArray(f.args[1]) ? (f.args[1] as ValeurStep[]) : []).map(contour) : [];
        const admise = lu.bornes.faceAdmise([f.id], () => {
          const avant = lu.triangles.length;
          trianglesPolygone(contour(f.args[0]), trous, M, lu);
          return lu.triangles.length - avant;
        });
        if (!admise) {
          lu.nonLues.push(classeIfc(item.type));
          break;
        }
        lu.suivi.face(item.id, rang, debut, lu.triangles.length);
      }
      lu.lues["faces-polygonales"]++;
      return;
    }
    case "IFCEXTRUDEDAREASOLID": {
      const lue = L.profil(a[0]);
      // (LOD-V) Contour et trous tournent en sens opposés, quel que soit leur tracé dans le fichier.
      const prof = lue && { ...lue, exterieur: tourner(lue.exterieur, 1), trous: lue.trous.map((t) => tourner(t, -1)) };
      if (!prof) return void lu.nonLues.push(`${classeIfc(item.type)} (${classeIfc(L.get(a[0])?.type ?? "?")})`);
      const P = composer(M, L.placement(a[1]));
      const d = L.direction(a[2], v3(0, 0, 1));
      const h = (a[3] as number) * L.echelle;
      if (!(h > 0)) return void lu.nonLues.push(classeIfc(item.type));
      const D = scale(d, h);
      const debut = lu.triangles.length;
      // Bas (sens inverse), haut, côtés : un solide fermé.
      const bas = [...prof.exterieur].reverse(), haut = prof.exterieur.map((q) => add(q, D));
      const trousBas = prof.trous.map((t) => [...t].reverse()), trousHaut = prof.trous.map((t) => t.map((q) => add(q, D)));
      const horsDelai = prof.trous.length > 0 && lu.bornes.epuise;
      const suivis = !horsDelai && lu.bornes.mesurer(() => trousSuivis(bas, trousBas) && trousSuivis(haut, trousHaut));
      if (!suivis) noterRefus(lu.refus, horsDelai ? "limite-atteinte" : "contour-illisible", prof.trous.length);
      trianglesPolygone(bas, suivis ? trousBas : [], P, lu);
      trianglesPolygone(haut, suivis ? trousHaut : [], P, lu);
      for (const b of [prof.exterieur, ...(suivis ? prof.trous : [])]) {
        for (let i = 0; i < b.length; i++) {
          const p = b[i] as Vec3, q = b[(i + 1) % b.length] as Vec3;
          trianglesPolygone([p, q, add(q, D), add(p, D)], [], P, lu);
        }
      }
      // Extrusion descendante : faces remises vers l'extérieur.
      if (volumeSigne(corpsDeTriangles(lu.triangles.slice(debut))) < 0) for (const t of lu.triangles.splice(debut)) lu.triangles.push([t[0], t[2], t[1]]);
      noterRefus(lu.refus, "contour-illisible", prof.trousPerdus);
      if (prof.approche) lu.approche = true;
      lu.lues.extrusion++;
      return;
    }
    case "IFCFACETEDBREP": {
      const coque = L.get(a[0]);
      const faces = coque && Array.isArray(coque.args[0]) ? (coque.args[0] as ValeurStep[]) : [];
      for (const r of faces) {
        const f = L.get(r);
        if (!f) continue;
        const contours = Array.isArray(f.args[0]) ? (f.args[0] as ValeurStep[]) : [];
        const admise = lu.bornes.faceAdmise([f.id, ...contours.flatMap((c) => L.get(L.get(c)?.args[0])?.id ?? [])], () => {
          const avant = lu.triangles.length;
          let exterieur: Vec3[] = [];
          const trous: Vec3[][] = [];
          for (const rb of contours) {
            const b = L.get(rb);
            const boucle = L.get(b?.args[0]);
            if (!b || !boucle || boucle.type !== "IFCPOLYLOOP") {
              if (b && b.type !== "IFCFACEOUTERBOUND") noterRefus(lu.refus, "contour-illisible");
              else lu.nonLues.push(classeIfc(boucle?.type ?? "IFCFACEOUTERBOUND"));
              continue;
            }
            let pts = (Array.isArray(boucle.args[0]) ? (boucle.args[0] as ValeurStep[]) : []).map((q) => L.point(q)).filter((p): p is Vec3 => p !== null);
            if ((b.args[1] as EnumStep | null)?.enum === "F") pts = pts.reverse();
            if (b.type === "IFCFACEOUTERBOUND" || exterieur.length === 0) {
              if (exterieur.length) trous.push(exterieur);
              exterieur = pts;
            } else trous.push(pts);
          }
          trianglesPolygone(exterieur, trous, M, lu);
          return lu.triangles.length - avant;
        });
        if (!admise) {
          lu.nonLues.push(classeIfc(item.type));
          break;
        }
      }
      lu.lues.brep++;
      return;
    }
    case "IFCBOOLEANRESULT":
    case "IFCBOOLEANCLIPPINGRESULT": {
      const operation = (a[0] as EnumStep | null)?.enum ?? null, debut = lu.triangles.length;
      lireItems(L, [a[1] ?? null], M, lu, profondeur + 1);
      // Une réunion n'est lue que par son premier opérande : l'objet est importé en partie.
      if (operation === "UNION") return void lu.nonLues.push(classeIfc(item.type));
      if (lu.triangles.length === debut) return;
      const r = decouperBooleenIfc(operation, corpsDeTriangles(lu.triangles.slice(debut)), secondOperande(L, a[2], M, lu, profondeur), lu.booleens, lu.bornes);
      if (r.motif) return noterRefus(lu.refus, r.motif);
      const avant = lu.triangles.length;
      lu.triangles.splice(debut);
      for (const t of trianglesDuCorps(r.corps)) lu.triangles.push(t);
      lu.suivi.recouper(debut, avant, lu.triangles.length);
      return;
    }
    case "IFCMAPPEDITEM": {
      const source = L.get(a[0]);
      const cible = L.get(a[1]);
      const rep = L.get(source?.args[1]);
      if (!source || !rep || profondeur > 8) return void lu.nonLues.push(classeIfc(item.type));
      // Géométrie de la carte sortie de son origine (MappingOrigin), puis posée par la cible (MappingTarget).
      const origine = inverserMatrice(L.placement(source.args[0]));
      if (!origine) return void lu.nonLues.push(classeIfc(item.type));
      const T = composer(composer(M, transformation(L, cible)), origine);
      const avant = lu.triangles.length;
      lireItems(L, rep.args[3], T, lu, profondeur + 1);
      if (profondeur === 1) lu.bornes.compterTriangles(lu.triangles.length - avant);
      return;
    }
    default:
      lu.nonLues.push(classeIfc(item.type));
  }
}

/** Second opérande d'une découpe : demi-espace ou solide ; `null` s'il n'est pas lu en entier. */
function secondOperande(L: Lecteur, v: ValeurStep | undefined, M: Matrice4, lu: Lu, profondeur: number): CorpsIfc | DemiEspaceIfc | null {
  const e = L.get(v);
  if (!e) return null;
  if (e.type === "IFCHALFSPACESOLID" || e.type === "IFCBOXEDHALFSPACE" || e.type === "IFCPOLYGONALBOUNDEDHALFSPACE") {
    const plan = L.get(e.args[0]), accord = (e.args[1] as EnumStep | null)?.enum;
    if (plan?.type !== "IFCPLANE" || !L.get(plan.args[0]) || (accord !== "T" && accord !== "F")) return null;
    const P = composer(M, L.placement(plan.args[0])), axe = (x: number, y: number, z: number) => appliquer(P, v3(x, y, z));
    const d = planDemiEspace(axe(0, 0, 0), axe(1, 0, 0), axe(0, 1, 0), axe(0, 0, 1), accord === "T");
    if (!d || e.type !== "IFCPOLYGONALBOUNDEDHALFSPACE") return d;
    const contour = L.courbe(e.args[3])?.points ?? [];
    if (!L.get(e.args[2]) || contour.length < 3) return null;
    const C = composer(M, L.placement(e.args[2]));
    return { ...d, borne: { contour: contour.map((p) => appliquer(C, v3(p.x, p.y, 0))), axe: sub(appliquer(C, v3(0, 0, 1)), appliquer(C, v3(0, 0, 0))) } };
  }
  // Un outil n'est pas une représentation posée : il ne compte pas parmi les lues.
  const outil: Lu = { ...lu, suivi: new SuiviCouleurs(null), triangles: [], nonLues: [], refus: new Map(), lues: { ...lu.lues } };
  lireItems(L, [v!], M, outil, profondeur + 1);
  if (outil.approche) lu.approche = true;
  return outil.nonLues.length || outil.refus.size || !outil.triangles.length ? null : corpsDeTriangles(outil.triangles);
}

/**
 * `IfcCartesianTransformationOperator3D` et `…3DnonUniform` : axes dérivés comme `IfcBaseAxis` (Z = Axis3 ou (0, 0, 1),
 * X = Axis1 projeté hors de Z, Y = Axis2 projeté hors de Z et X, son sens gardé : un axe réfléchi le reste), origine,
 * échelles Scale, Scale2, Scale3 (chacune Scale par défaut).
 */
function transformation(L: Lecteur, t: EntiteStep | undefined): Matrice4 {
  if (!t || !t.type.startsWith("IFCCARTESIANTRANSFORMATIONOPERATOR")) return IDENTITE;
  const o = L.point(t.args[2]) ?? v3(0, 0, 0);
  const k1 = typeof t.args[3] === "number" ? t.args[3] : 1;
  const nonUniforme = t.type.endsWith("NONUNIFORM");
  const k2 = nonUniforme && typeof t.args[5] === "number" ? t.args[5] : k1;
  const k3 = nonUniforme && typeof t.args[6] === "number" ? t.args[6] : k1;
  const z = t.type.includes("3D") ? L.direction(t.args[4], v3(0, 0, 1)) : v3(0, 0, 1);
  const projeter = (v: Vec3, n: Vec3) => sub(v, scale(n, dot(v, n)));
  let x = normalize(projeter(L.direction(t.args[0], v3(1, 0, 0)), z));
  if (!(len(x) > 1e-9)) x = normalize(projeter(v3(0, 1, 0), z));
  const yBrut = t.args[1] !== null && t.args[1] !== undefined ? projeter(projeter(L.direction(t.args[1], v3(0, 1, 0)), z), x) : null;
  const y = yBrut && len(yBrut) > 1e-9 ? normalize(yBrut) : normalize(cross(z, x));
  return [x.x * k1, y.x * k2, z.x * k3, o.x, x.y * k1, y.y * k2, z.y * k3, o.y, x.z * k1, y.z * k2, z.z * k3, o.z, 0, 0, 0, 1];
}

/** Mètres par unité de longueur déclarée, `null` si le fichier n'en déclare aucune ; refus d'une unité qui n'est pas une longueur connue, ou de deux unités différentes. */
function echelleIfc(e: Map<number, EntiteStep>): number | null {
  const L = new Lecteur(e);
  const facteurSi = (u: EntiteStep): number => {
    const prefixe = (u.args[2] as EnumStep | null)?.enum ?? "";
    const f = FACTEURS_SI[prefixe];
    if (f === undefined || (u.args[3] as EnumStep | null)?.enum !== "METRE") throw new ErreurImport("unite", `Unité de longueur IFC non prise en charge : ${prefixe} ${(u.args[3] as EnumStep | null)?.enum ?? ""}`.trim());
    return f;
  };
  // Les unités du projet (IfcUnitAssignment) priment ; à défaut, toute unité de longueur déclarée.
  const candidates: EntiteStep[] = [];
  const duProjet = L.get([...e.values()].find((x) => x.type === "IFCPROJECT")?.args[8]);
  for (const x of duProjet?.type === "IFCUNITASSIGNMENT" ? [duProjet] : e.values()) {
    if (x.type !== "IFCUNITASSIGNMENT") continue;
    for (const r of Array.isArray(x.args[0]) ? (x.args[0] as ValeurStep[]) : []) {
      const u = L.get(r);
      if (u) candidates.push(u);
    }
  }
  if (candidates.length === 0) {
    // Ni l'unité du repère cartographique, ni l'unité de base d'une conversion ne sont celles du dessin.
    const ailleurs = new Set([...e.values()].flatMap((x) => (x.type === "IFCPROJECTEDCRS" ? [L.get(x.args[6])] : x.type === "IFCMEASUREWITHUNIT" ? [L.get(x.args[1])] : [])));
    candidates.push(...[...e.values()].filter((x) => !ailleurs.has(x)));
  }
  const lues: number[] = [];
  for (const u of candidates) {
    if ((u.args[1] as EnumStep | null)?.enum !== "LENGTHUNIT") continue;
    if (u.type === "IFCSIUNIT") lues.push(facteurSi(u));
    if (u.type === "IFCCONVERSIONBASEDUNIT") {
      const mesure = L.get(u.args[3]);
      const valeur = mesure?.args[0];
      const n = typeof valeur === "number" ? valeur : valeur && typeof valeur === "object" && "type" in valeur && typeof valeur.valeur === "number" ? valeur.valeur : Number.NaN;
      const base = L.get(mesure?.args[1]);
      if (!Number.isFinite(n) || n <= 0 || !base || base.type !== "IFCSIUNIT") throw new ErreurImport("unite", `Unité de longueur IFC convertie illisible : ${String(u.args[2] ?? "")}`);
      lues.push(n * facteurSi(base));
    } else if (u.type !== "IFCSIUNIT") throw new ErreurImport("unite", `Unité de longueur IFC non prise en charge : ${u.type}`);
  }
  const unite = retenirUniteIfc(lues);
  if ("metres" in unite) return unite.metres;
  if (unite.motif === "contradictoire") throw erreurUnitesContradictoires();
  return null;
}

/** (F16, lot 2) Genre d'unité et puissance du mètre de chaque mesure lue. */
const MESURES_UNITE: Readonly<Record<string, { readonly genre: string; readonly puissance: number }>> = {
  IFCLENGTHMEASURE: { genre: "LENGTHUNIT", puissance: 1 }, IFCPOSITIVELENGTHMEASURE: { genre: "LENGTHUNIT", puissance: 1 },
  IFCNONNEGATIVELENGTHMEASURE: { genre: "LENGTHUNIT", puissance: 1 }, IFCQUANTITYLENGTH: { genre: "LENGTHUNIT", puissance: 1 },
  IFCAREAMEASURE: { genre: "AREAUNIT", puissance: 2 }, IFCQUANTITYAREA: { genre: "AREAUNIT", puissance: 2 },
  IFCVOLUMEMEASURE: { genre: "VOLUMEUNIT", puissance: 3 }, IFCQUANTITYVOLUME: { genre: "VOLUMEUNIT", puissance: 3 },
};
const NOMS_SI_METRE: Readonly<Record<string, number>> = { METRE: 1, SQUARE_METRE: 2, CUBIC_METRE: 3 };

/**
 * (F16, lot 2) Facteur vers le mètre (m, m², m³) d'une unité déclarée de puissance `puissance` ;
 * `null` si l'unité n'est pas une longueur, une aire ou un volume lisible de cette puissance.
 */
function facteurUnite(L: Lecteur, u: EntiteStep | undefined, puissance: number, n = 0): number | null {
  if (!u || n > 4) return null;
  if (u.type === "IFCSIUNIT") {
    const f = FACTEURS_SI[(u.args[2] as EnumStep | null)?.enum ?? ""];
    const p = NOMS_SI_METRE[(u.args[3] as EnumStep | null)?.enum ?? ""];
    return f === undefined || p !== puissance ? null : f ** puissance;
  }
  if (u.type === "IFCCONVERSIONBASEDUNIT") {
    const mesure = L.get(u.args[3]);
    const valeur = mesure?.args[0];
    const k = typeof valeur === "number" ? valeur : valeur && typeof valeur === "object" && "type" in valeur && typeof valeur.valeur === "number" ? valeur.valeur : Number.NaN;
    const base = facteurUnite(L, L.get(mesure?.args[1]), puissance, n + 1);
    return Number.isFinite(k) && base !== null ? k * base : null;
  }
  return null;
}

/** (F16, lot 2) Unités d'aire et de volume du projet (IfcUnitAssignment) ; absentes : unités SI (m², m³). */
function unitesProjet(L: Lecteur): Record<string, number | null> {
  const r: Record<string, number | null> = { LENGTHUNIT: L.echelle, AREAUNIT: 1, VOLUMEUNIT: 1 };
  for (const x of L.e.values()) {
    if (x.type !== "IFCUNITASSIGNMENT") continue;
    for (const ref of Array.isArray(x.args[0]) ? (x.args[0] as ValeurStep[]) : []) {
      const u = L.get(ref);
      const genre = (u?.args[1] as EnumStep | null)?.enum ?? "";
      if (genre === "AREAUNIT" || genre === "VOLUMEUNIT") r[genre] = facteurUnite(L, u, genre === "AREAUNIT" ? 2 : 3);
    }
  }
  return r;
}

/** Valeur d'une propriété telle qu'écrite (texte, nombre, booléen, énuméré). */
function texteValeur(v: ValeurStep | undefined): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "string") return v;
  if (typeof v === "number") return String(v);
  if (Array.isArray(v)) return v.map((x) => texteValeur(x) ?? "").join(", ");
  if (typeof v === "object" && "enum" in v) return v.enum === "T" ? "vrai" : v.enum === "F" ? "faux" : v.enum === "U" ? "inconnu" : v.enum;
  if (typeof v === "object" && "type" in v) return texteValeur(v.valeur);
  return null;
}

/** Lecture complète d'un fichier IFC (texte) ; `booleens` : moteur qui perce les ouvertures (LOD-V), annoncées sans lui. */
export function lireIfcComplet(texte: string, o: { readonly booleens?: MoteurDecoupe; readonly bornes?: BornesLectureIfc; readonly metresParUnite?: number } = {}): LectureIfc {
  const bornes = o.bornes ?? new BornesLectureIfc();
  const ambigus = schemasAmbigusStep(texte);
  if (ambigus) throw new ErreurImport("illisible", `En-tête IFC ambigu : le fichier déclare plusieurs schémas (${ambigus.map((s) => s.slice(0, 64)).join(", ")}). Rien n'est importé ; aucun n'est choisi à votre place.`);
  const { entites: e, repetees } = lireEntitesStep(texte);
  const L = new Lecteur(e);
  // L'unité choisie sert quand le fichier ne dit pas la sienne, la dit de façon illisible ou se contredit.
  let motifUnite: UniteNonLueIfc = "absente";
  const uniteDuFichier = (): number | null => {
    try {
      return echelleIfc(e);
    } catch (err) {
      const motif = motifUniteIfc(err);
      if (o.metresParUnite === undefined || !motif) throw err;
      motifUnite = motif;
      return null;
    }
  };
  const duFichier = uniteDuFichier();
  const lue = o.metresParUnite ?? duFichier;
  L.echelle = lue ?? 1;
  // Étages : contenance spatiale et agrégation (une volée hérite de l'étage de son escalier).
  const parents = new Map<number, Set<number>>();
  const refsArg = (v: ValeurStep | undefined): number[] => (Array.isArray(v) ? (v as ValeurStep[]) : [v ?? null]).flatMap((r) => (r && typeof r === "object" && "ref" in r ? [r.ref] : []));
  for (const x of e.values()) {
    const [structure, membres] = x.type === "IFCRELCONTAINEDINSPATIALSTRUCTURE" ? [5, 4] : x.type === "IFCRELAGGREGATES" ? [4, 5] : [];
    if (structure === undefined) continue;
    for (const parent of refsArg(x.args[structure])) for (const enfant of refsArg(x.args[membres!])) ajouterParentIfc(parents, enfant, parent);
  }
  const liens = { estEtage: (id: number) => e.get(id)?.type === "IFCBUILDINGSTOREY", parents };
  const etagesAmbigus: EtageAmbiguIfc[] = [];
  const origineDe = origineIfcDe(e, refsArg);
  // Propriétés et quantités.
  const proprietes = new Map<number, Record<string, Record<string, string>>>();
  const typesProprietes = new Map<number, Record<string, Record<string, string>>>();
  // (F16, lot 2) Longueurs, aires et volumes ramenés au mètre, chacun par son unité : celle de la propriété ou de la
  // quantité si elle en déclare une, sinon celle du projet. Une unité illisible : valeur non reprise (non évaluée).
  const unites = unitesProjet(L);
  const enMetres = (type: string, v: number, unite: ValeurStep | undefined): number | null => {
    const m = MESURES_UNITE[type];
    if (!m) return v;
    const f = unite !== null && unite !== undefined ? facteurUnite(L, L.get(unite), m.puissance) : unites[m.genre];
    return f === null || f === undefined ? null : v * f;
  };
  for (const x of e.values()) {
    if (x.type !== "IFCRELDEFINESBYPROPERTIES") continue;
    const jeu = L.get(x.args[5]);
    if (!jeu) continue;
    const valeurs: Record<string, string> = {};
    const types: Record<string, string> = {};
    if (jeu.type === "IFCPROPERTYSET") {
      for (const r of Array.isArray(jeu.args[4]) ? (jeu.args[4] as ValeurStep[]) : []) {
        const p = L.get(r);
        if (p?.type === "IFCPROPERTYSINGLEVALUE" && typeof p.args[0] === "string") {
          const brut = p.args[2];
          const tv = brut && typeof brut === "object" && "type" in brut && "valeur" in brut ? brut : null;
          const type = tv ? tv.type : null;
          const mesure = tv && typeof tv.valeur === "number" ? enMetres(tv.type, tv.valeur, p.args[3]) : null;
          const t = tv && typeof tv.valeur === "number" ? (mesure === null ? null : String(mesure)) : texteValeur(brut);
          if (t !== null) {
            valeurs[p.args[0]] = t;
            if (type) types[p.args[0]] = type;
          }
        }
      }
    } else if (jeu.type === "IFCELEMENTQUANTITY") {
      // Mesurées par notre export : l'objet se mesure de nouveau au suivant, une valeur reprise ici pourrait se périmer.
      if (jeu.args[4] === METHODE_METRE_FADI) continue;
      for (const r of Array.isArray(jeu.args[5]) ? (jeu.args[5] as ValeurStep[]) : []) {
        const q = L.get(r);
        if (q && q.type.startsWith("IFCQUANTITY") && typeof q.args[3] === "number" && typeof q.args[0] === "string") {
          const mesure = enMetres(q.type, q.args[3], q.args[2]);
          if (mesure === null) continue;
          valeurs[q.args[0]] = String(mesure);
          types[q.args[0]] = q.type;
        }
      }
    } else continue;
    const nomJeu = typeof jeu.args[2] === "string" ? jeu.args[2] : classeIfc(jeu.type);
    if (nomJeu === "__proto__") continue; // aucune donnée ne se range sous ce nom
    for (const r of Array.isArray(x.args[4]) ? (x.args[4] as ValeurStep[]) : []) {
      if (!r || typeof r !== "object" || !("ref" in r)) continue;
      const p = proprietes.get(r.ref) ?? {};
      p[nomJeu] = { ...(p[nomJeu] ?? {}), ...valeurs };
      proprietes.set(r.ref, p);
      const ty = typesProprietes.get(r.ref) ?? {};
      ty[nomJeu] = { ...(ty[nomJeu] ?? {}), ...types };
      typesProprietes.set(r.ref, ty);
    }
  }
  const lues: Record<GenreRepresentation, number> = { triangulation: 0, "faces-polygonales": 0, extrusion: 0, brep: 0 };
  const objets: ObjetIfc[] = [];
  const etages = new Map<string, EtageIfc>();
  for (const x of e.values()) {
    if (x.type !== "IFCBUILDINGSTOREY") continue;
    const nom = typeof x.args[2] === "string" ? x.args[2] : `Étage #${x.id}`;
    etages.set(nom, { nom, altitude: typeof x.args[9] === "number" ? x.args[9] * L.echelle : null });
  }
  let ouvertures = 0;
  const styles = lireStylesIfc(e);
  let couleursPerdues = 0;
  const ref = (v: ValeurStep | undefined): number | null => (v && typeof v === "object" && "ref" in v ? v.ref : null);
  const corpsDe = (x: EntiteStep, forme: EntiteStep): Lu => {
    const M = L.placementLocal(x.args[5]);
    const lu: Lu = { ...(o.booleens ? { booleens: o.booleens } : {}), bornes, triangles: [], suivi: new SuiviCouleurs(styles), approche: false, nonLues: [], lues, refus: new Map() };
    const reps = (Array.isArray(forme.args[2]) ? (forme.args[2] as ValeurStep[]) : []).map((r) => L.get(r)).filter((r): r is EntiteStep => !!r);
    // Corps seulement (« Body ») quand il est déclaré : l'axe ou l'emprise ne sont pas des solides.
    const corps = reps.filter((r) => r.args[1] === "Body");
    for (const r of corps.length ? corps : reps.filter((r) => r.args[1] !== "Axis" && r.args[1] !== "FootPrint" && r.args[1] !== "Box")) {
      if (!bornes.elementAdmis(bornes.dejaVu(r.id), 0) || !lireItems(L, r.args[3], M, lu)) break;
    }
    return lu;
  };
  // (LOD-V) Ouvertures : percées dans leur hôte, ou annoncées sur lui.
  const partiesDe = new Map<number, number[]>();
  for (const x of e.values()) if (x.type === "IFCRELAGGREGATES") for (const p of refsArg(x.args[4])) for (const enfant of refsArg(x.args[5])) ajouterA(partiesDe, p, enfant);
  const percements = [...e.values()].filter((x) => x.type === "IFCRELVOIDSELEMENT").map((x) => [ref(x.args[4]), ref(x.args[5])] as const).filter((x): x is readonly [number, number] => x[0] !== null && x[1] !== null);
  const ouverturesDe = repartirOuvertures(percements, partiesDe, (id) => !!L.get(e.get(id)?.args[6]));
  const formes = new Map<number, FormeOuverture>();
  const formeDe = (id: number): FormeOuverture => {
    let r = formes.get(id);
    if (r === undefined) {
      const x = e.get(id), forme = x && L.get(x.args[6]);
      // Une forme d'ouverture n'est pas une représentation posée : elle ne compte pas parmi les lues.
      const avant = { ...lues };
      const lu = x && forme ? corpsDe(x, forme) : null;
      Object.assign(lues, avant);
      r = !lu ? (x?.args[4] === VIDE_DEJA_PERCE ? "deja-percee" : "ouverture-sans-forme") : lu.nonLues.length || lu.refus.size || !lu.triangles.length ? "ouverture-illisible" : corpsDeTriangles(lu.triangles);
      formes.set(id, r);
    }
    return r;
  };
  const ecarteDe = (x: EntiteStep, motif: ObjetEcarteIfc["motif"]): ObjetEcarteIfc => ({ globalId: typeof x.args[0] === "string" ? x.args[0] : "", classe: classeIfc(x.type), nom: typeof x.args[2] === "string" ? x.args[2] : classeIfc(x.type), motif });
  const ecartes: ObjetEcarteIfc[] = [];
  // Un produit a un placement ; une ligne recopiée à l'identique n'est qu'un seul objet.
  const vus = new Set<ValeurStep>();
  for (const x of repetees) {
    const identite = x.args[0];
    if (typeof identite !== "string" || x.type.startsWith("IFCREL") || ref(x.args[5]) === null || vus.has(identite)) continue;
    vus.add(identite);
    ecartes.push(ecarteDe(x, "numero-repete"));
  }
  const percees = new Set<number>();
  const decoupesNonFaites: DecoupeNonFaiteIfc[] = [];
  const creditsParObjet: (readonly unknown[])[] = [];
  for (const x of [...e.values()].sort((a, b) => a.id - b.id)) {
    // Un produit : GlobalId, placement local, définition de forme.
    const placement = L.get(x.args[5]);
    const forme = L.get(x.args[6]);
    if (!placement || placement.type !== "IFCLOCALPLACEMENT") continue;
    if (!forme || forme.type !== "IFCPRODUCTDEFINITIONSHAPE") {
      // Un site, un étage ou un assemblage dont les parties sont lues n'ont pas de forme propre ; un autre objet manque.
      if (!sansFormePropre(x.type) && !partiesDe.has(x.id)) ecartes.push(ecarteDe(x, "sans-forme"));
      continue;
    }
    if (x.type === "IFCOPENINGELEMENT") {
      ouvertures++;
      continue;
    }
    const lu = corpsDe(x, forme);
    const lusAvant = lu.triangles.length;
    let recoupe = false;
    const vides = ouverturesDe(x.id);
    if (lu.triangles.length && vides.propres.length + vides.recues.length) {
      const r = percerHoteIfc(corpsDeTriangles(lu.triangles), vides, formeDe, o.booleens, lu.refus, bornes);
      if (r.percees.length) {
        lu.triangles = trianglesDuCorps(r.corps);
        recoupe = true;
      }
      for (const id of [...r.percees, ...r.dejaPercees]) percees.add(id);
    }
    const peinture = lu.suivi.peinture(x.id, lusAvant, recoupe);
    if (lu.suivi.perdues) couleursPerdues++;
    const nonFaites = lu.triangles.length ? [...lu.refus.values()].reduce((a, b) => a + b, 0) : 0;
    const nom = typeof x.args[2] === "string" ? x.args[2] : null, globalId = typeof x.args[0] === "string" ? x.args[0] : null;
    if (nonFaites) for (const [motif, nombre] of lu.refus) decoupesNonFaites.push({ globalId: globalId ?? `#${x.id}`, classe: classeIfc(x.type), nom: nom ?? globalId ?? classeIfc(x.type), motif, nombre });
    const atteints = etagesAtteintsIfc(x.id, liens).map((id) => (typeof e.get(id)!.args[2] === "string" ? (e.get(id)!.args[2] as string) : `Étage #${id}`));
    const etage = atteints.length === 1 ? atteints[0]! : null;
    if (atteints.length > 1) etagesAmbigus.push({ globalId: globalId ?? "", classe: classeIfc(x.type), nom: nom ?? classeIfc(x.type), etages: atteints });
    const { [JEU_CREDITS_RELIEF]: credits, ...jeux } = proprietes.get(x.id) ?? {}, { [JEU_CREDITS_RELIEF]: _types, ...typesJeux } = typesProprietes.get(x.id) ?? {};
    const creditsRelief = creditsLus(Object.values(credits ?? {}));
    if (credits) creditsParObjet.push(Object.values(credits));
    objets.push({
      globalId,
      classe: classeIfc(x.type),
      ...(x.type === "IFCSLAB" && estPalier(x.args[8]) ? { predefini: "LANDING" as const } : {}),
      nom,
      etage,
      origine: origineDe(x.id),
      triangles: lu.triangles,
      ...(peinture !== null ? { peinture } : {}),
      ...(creditsRelief.length ? { credits: creditsRelief } : {}),
      proprietes: jeux,
      typesProprietes: typesJeux,
      approche: lu.approche,
      nonLues: lu.nonLues,
      ...(nonFaites ? { decoupesNonFaites: nonFaites } : {}),
    });
  }
  const nonRepris = creditsNonRepris(creditsParObjet);
  return { ...reunirCouleursIfc(objets, styles, couleursPerdues), etages: [...etages.values()], ...(etagesAmbigus.length ? { etagesAmbigus } : {}), ...(ecartes.length ? { ecartes } : {}), lues, ouvertures, ouverturesPercees: percees.size, decoupesNonFaites, ...(nonRepris ? { creditsNonRepris: nonRepris } : {}), echelle: L.echelle, ...(lue === null ? { uniteNonLue: "absente" as const } : {}), ...(o.metresParUnite !== undefined ? { uniteChoisie: motifUnite } : {}) };
}
