import { estRepresentation, instructionsStep, partiesEntite, type PartieEntite } from "./step-unite.js";

/**
 * Formes que les représentations d'un STEP déclarent, lues dans son texte. Le noyau passe sous silence un solide dont une
 * entité manque ou lui est inconnue : ce relevé permet de dire combien de formes déclarées n'ont pas été lues.
 */
export interface FormesStep {
  /** Solides déclarés, et formes d'un type que Fadi ne connaît pas (un solide peut-être). */
  readonly solides: number;
  /** Surfaces, coques et courbes posées telles quelles, sans solide. */
  readonly ouvertes: number;
  /** Parmi elles, celles qui voisinent avec un solide dans la même représentation. */
  readonly ouvertesVoisines: number;
  /** Représentations qui n'ont que des formes ouvertes. */
  readonly representationsOuvertes: number;
  /** Une pièce est posée plusieurs fois : le nombre de solides lus ne se compare plus au nombre déclaré. */
  readonly repetees: boolean;
  /** Solides dont la description cite une entité absente ou d'un type inconnu : le noyau ne les lit pas. */
  readonly abimes: number;
}

/** Éléments d'une représentation qui ne sont pas une forme de la pièce : repères, points, pièces posées, habillage. */
const SANS_FORME: ReadonlySet<string> = new Set(["AXIS2_PLACEMENT_3D", "AXIS2_PLACEMENT_2D", "AXIS1_PLACEMENT", "CARTESIAN_POINT", "DIRECTION", "PLANE", "MAPPED_ITEM", "REPRESENTATION_MAP", "STYLED_ITEM", "CAMERA_MODEL_D3", "TEXT_LITERAL"]);
const SOLIDES: ReadonlySet<string> = new Set([
  "MANIFOLD_SOLID_BREP", "BREP_WITH_VOIDS", "FACETED_BREP", "CSG_SOLID", "EXTRUDED_AREA_SOLID", "EXTRUDED_FACE_SOLID", "REVOLVED_AREA_SOLID", "REVOLVED_FACE_SOLID",
  "SWEPT_DISK_SOLID", "SURFACE_CURVE_SWEPT_AREA_SOLID", "HALF_SPACE_SOLID", "BOXED_HALF_SPACE", "BOOLEAN_RESULT", "SOLID_REPLICA", "BLOCK", "SPHERE", "TORUS", "RIGHT_ANGULAR_WEDGE", "RIGHT_CIRCULAR_CONE", "RIGHT_CIRCULAR_CYLINDER",
]);
const OUVERTES: ReadonlySet<string> = new Set([
  "SHELL_BASED_SURFACE_MODEL", "FACE_BASED_SURFACE_MODEL", "SHELL_BASED_WIREFRAME_MODEL", "EDGE_BASED_WIREFRAME_MODEL", "GEOMETRIC_SET", "GEOMETRIC_CURVE_SET", "OPEN_SHELL", "CLOSED_SHELL", "ORIENTED_CLOSED_SHELL", "ORIENTED_OPEN_SHELL",
  "ADVANCED_FACE", "FACE_SURFACE", "CURVE_BOUNDED_SURFACE", "RECTANGULAR_TRIMMED_SURFACE", "POLYLINE", "TRIMMED_CURVE", "COMPOSITE_CURVE", "LINE", "CIRCLE", "ELLIPSE", "B_SPLINE_CURVE_WITH_KNOTS", "B_SPLINE_SURFACE_WITH_KNOTS",
]);
/** Ce que la description d'un solide à faces peut citer. */
const DESCRIPTION: ReadonlySet<string> = new Set([
  ...SANS_FORME, ...SOLIDES, ...OUVERTES,
  "FACE_BOUND", "FACE_OUTER_BOUND", "EDGE_LOOP", "POLY_LOOP", "VERTEX_LOOP", "ORIENTED_EDGE", "EDGE_CURVE", "SUBEDGE", "VERTEX_POINT", "ORIENTED_FACE", "SUBFACE", "VECTOR", "PARABOLA", "HYPERBOLA",
  "B_SPLINE_CURVE", "BEZIER_CURVE", "UNIFORM_CURVE", "QUASI_UNIFORM_CURVE", "SURFACE_CURVE", "SEAM_CURVE", "INTERSECTION_CURVE", "BOUNDED_CURVE", "COMPOSITE_CURVE_SEGMENT", "OFFSET_CURVE_3D", "CURVE_REPLICA", "PCURVE",
  "DEGENERATE_PCURVE", "EVALUATED_DEGENERATE_PCURVE", "BOUNDED_PCURVE", "BOUNDED_SURFACE_CURVE", "DEFINITIONAL_REPRESENTATION", "POINT_ON_CURVE", "POINT_ON_SURFACE", "DEGENERATE_TOROIDAL_SURFACE",
  "CYLINDRICAL_SURFACE", "CONICAL_SURFACE", "SPHERICAL_SURFACE", "TOROIDAL_SURFACE", "SURFACE_OF_LINEAR_EXTRUSION", "SURFACE_OF_REVOLUTION", "B_SPLINE_SURFACE", "BEZIER_SURFACE", "UNIFORM_SURFACE", "QUASI_UNIFORM_SURFACE",
  "OFFSET_SURFACE", "SURFACE_REPLICA", "BOUNDED_SURFACE", "RECTANGULAR_COMPOSITE_SURFACE", "SURFACE_PATCH", "CARTESIAN_TRANSFORMATION_OPERATOR_3D",
]);
/** Entités à éléments triangulés : elles doublent d'ordinaire un solide exact, que leur dernier argument désigne. */
const TRIANGULEES = /^(?:COMPLEX_)?TESSELLATED_/;

const nombreDe = (ref: string): number => Number(ref.slice(1));
const referencesDe = (texte: string): number[] => (texte.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/'(?:[^']|'')*'/g, "''").match(/#\d+/g) ?? []).map(nombreDe);

export function formesDuStep(texte: string): FormesStep {
  const entites = new Map<number, { readonly type: string; readonly instruction: string }>();
  const representations: PartieEntite[] = [];
  const posees = new Set<number>();
  let donnees = false, repetees = false;

  for (const instruction of instructionsStep(texte)) {
    const tete = instruction.replace(/^(?:\s+|\/\*[\s\S]*?\*\/)+/, "");
    if (/^DATA(?:\s*\(|\s*$)/i.test(tete)) { donnees = true; continue; }
    if (/^ENDSEC\s*$/i.test(tete)) { donnees = false; continue; }
    const m = donnees ? /^#(\d+)(?:\s|\/\*[\s\S]*?\*\/)*=(?:\s|\/\*[\s\S]*?\*\/)*([a-z_0-9]*)/i.exec(tete) : null;
    if (!m) continue;
    const type = m[2]!.toUpperCase(), corps = tete.slice(tete.indexOf("=") + 1);
    // Une instance complexe (« ( A() B() … ) ») n'a pas de type en tête : le noyau en connaît les compositions usuelles.
    entites.set(Number(m[1]), { type, instruction: corps });
    if (type === "MAPPED_ITEM") repetees = true;
    if (type === "NEXT_ASSEMBLY_USAGE_OCCURRENCE") {
      const piece = referencesDe(corps)[1];
      if (piece !== undefined && posees.has(piece)) repetees = true;
      if (piece !== undefined) posees.add(piece);
    }
    if (type ? estRepresentation(type) : /SHAPE_REPRESENTATION/i.test(corps)) {
      const parties = partiesEntite(corps);
      const vue = parties.find((p) => estRepresentation(p.type));
      if (vue) representations.push(parties.find((p) => p.type === "REPRESENTATION") ?? vue);
    }
  }

  const vues = new Set<number>();
  const solides: number[] = [];
  let ouvertes = 0, ouvertesVoisines = 0, representationsOuvertes = 0;
  for (const r of representations) {
    // (nom, (éléments), contexte) : la dernière référence est le contexte.
    const elements = r.arguments.filter((a) => /^#\d+$/.test(a)).slice(0, -1).map(nombreDe);
    let fermes = 0, libres = 0;
    for (const e of elements) {
      const type = entites.get(e)?.type;
      if (type !== undefined && SANS_FORME.has(type)) continue;
      if (type !== undefined && TRIANGULEES.test(type)) {
        // Triangulation seule : une forme sans solide exact. Rattachée à un solide : son affichage, déjà lu avec lui.
        if (!/^TESSELLATED_(?:SOLID|SHELL)$/.test(type) || !/\$\s*\)\s*$/.test(entites.get(e)!.instruction)) continue;
        libres++;
        if (!vues.has(e)) ouvertes++;
      } else if (type !== undefined && (type === "" || OUVERTES.has(type))) {
        libres++;
        if (!vues.has(e)) ouvertes++;
      } else {
        fermes++;
        if (!vues.has(e)) solides.push(e);
      }
      vues.add(e);
    }
    if (fermes) ouvertesVoisines += libres;
    else if (libres) representationsOuvertes++;
  }

  /** Un solide dont une entité citée manque, ou dont le type est inconnu, n'est pas lu par le noyau. */
  const abime = (racine: number): boolean => {
    const pile = [racine], suivies = new Set(pile);
    while (pile.length) {
      const e = entites.get(pile.pop()!);
      if (!e || (e.type !== "" && !DESCRIPTION.has(e.type))) return true;
      // Le repère d'une courbe tracée sur une surface sort de la description du solide.
      if (e.type === "DEFINITIONAL_REPRESENTATION") continue;
      for (const ref of referencesDe(e.instruction)) if (!suivies.has(ref)) { suivies.add(ref); pile.push(ref); }
    }
    return false;
  };
  return { solides: solides.length, ouvertes, ouvertesVoisines, representationsOuvertes, repetees, abimes: repetees ? solides.filter(abime).length : 0 };
}

/** Solides déclarés que le noyau n'a pas lus. Pièces répétées : le compte se fait sur les solides abîmés. */
export const solidesPerdus = (f: FormesStep, lus: number): number => (f.repetees ? f.abimes : Math.max(0, f.solides - lus));
