import { surfaceNetteDalle } from "../noyau/vides-dalle.js";
import { ref, refs, studioStepReal, studioStepString, type IfcConstruit, type IfcContexte } from "../exporteurs/ifc-step.js";
import { STUDIO_DEFAULT_LAYER_ID } from "../noyau/limites.js";
import { lateraux } from "./geometrie.js";
import type { StudioArchitectureItem, StudioLadder, StudioSection, StudioStructuralElement } from "./types.js";
import { contourSectionStructure } from "./section.js";
import { axePoutre, metreStructurel } from "./structure.js";
import { geometrieEchelle } from "./echelle.js";
import { studioSignedArea } from "../courbes.js";
import type { StudioPoint } from "../noyau/types.js";
import { lireArchitecture } from "./validation.js";

/**
 * Écriture IFC des objets architecturaux (A.4), appelée par `exportStudioIfc` quand le document en contient :
 * - mur → `IfcWall` : corps `IfcExtrudedAreaSolid` de son emprise (`IfcArbitraryClosedProfileDef`, onglets compris) à la
 *   cote `base` sur la hauteur saisie, et axe `Curve2D` ; types prédéfinis `.NOTDEFINED.` ;
 * - ouverture → `IfcOpeningElement` (`.OPENING.`, boîte `IfcRectangleProfileDef` largeur × épaisseur du mur, extrudée
 *   sur sa hauteur à partir de l'allège) relié au mur par `IfcRelVoidsElement` ; **seulement** si l'utilisateur a
 *   déclaré son type, un `IfcDoor` (porte) ou un `IfcWindow` (fenêtre) le remplit (`IfcRelFillsElement`), sans corps
 *   propre ; une baie, ou une ouverture sans type déclaré, reste un `IfcOpeningElement` seul.
 * Jeux de propriétés : `Fadi_StudioWall` et `Fadi_StudioOpening` (valeurs saisies seulement).
 *
 * Placements : l'ouverture et son remplissage sont placés **relativement au mur** (`PlacementRelTo` = placement du mur),
 * comme le veut l'usage IFC des éléments hébergés. Le corps de l'ouverture traverse l'épaisseur du mur augmentée de
 * `STUDIO_IFC_DEBORD_OUVERTURE` de chaque côté : débord **technique** (pas une dimension du projet) qui évite les faces
 * confondues au découpage booléen des lecteurs ; les valeurs saisies (largeur, hauteur, épaisseur du mur) restent celles
 * des jeux de propriétés et du métré.
 *
 * Calques masqués : `ObjectsOnHiddenLayers` compte les **murs** d'un calque masqué (éléments à corps portés par un
 * calque) ; les ouvertures, qui suivent le calque de leur mur sans élément de calque propre, n'y sont pas ajoutées —
 * à la différence du rapport de fidélité, qui compte aussi les ouvertures. Les effectifs ne sont pas alignés à dessein.
 */

/** Débord technique du corps d'une ouverture au-delà de chaque face du mur (m), pour le découpage booléen. */
export const STUDIO_IFC_DEBORD_OUVERTURE = 0.001;

export interface IfcOutilsProprietes {
  pset(id: string, name: string, target: number, props: number[]): void;
  prop(name: string, value: string): number;
  length(v: number): string;
  label(v: string): string;
}

export interface IfcArchitecture {
  /** Murs (éléments à corps) : calques et contenance. */
  construits: IfcConstruit[];
  /** Portes et fenêtres déclarées, contenues dans le niveau (sans corps propre). */
  remplissages: number[];
  /** Niveau de rattachement de chaque remplissage (celui de son mur), lot W3-B. */
  niveauxRemplissages: Map<number, string>;
  /**
   * Entité IFC porteuse de chaque objet architectural, par identifiant Studio : `IfcWall` du mur ; `IfcDoor` /
   * `IfcWindow` de l'ouverture dont le type est déclaré, sinon son `IfcOpeningElement` (propriétés déclarées, E.1-01).
   */
  entites: Map<string, number>;
  murs: number;
  ouvertures: number;
  portes: number;
  fenetres: number;
  /** Échelles d'accès (EX-027) écrites en `IfcStair` `.LADDER.`. */
  echelles: number;
  /** Lot W3-B : poteaux, poutres et dalles écrits en `IfcColumn`, `IfcBeam` et `IfcSlab`. */
  poteaux: number;
  poutres: number;
  dalles: number;
}

/**
 * Élément structurel typé (lot W3-B) → `IfcColumn` / `IfcBeam` / `IfcSlab` de type prédéfini `.NOTDEFINED.` (aucun type
 * structurel n'est deviné) ; corps `SweptSolid` :
 * - poteau : `IfcRectangleProfileDef` de la section saisie, centré sur la position, axe x local selon l'orientation,
 *   extrudé selon z sur la hauteur, placé à la cote `base` ;
 * - poutre : placement au début de l'axe, axe d'extrusion (z local) le long de la poutre, axe x local vertical ; profil
 *   `IfcRectangleProfileDef` hauteur × largeur (de la sous-face à la face supérieure, centré en largeur sur l'axe),
 *   extrudé sur la longueur de l'axe ;
 * - section saisie (STW-1097) : `IfcCircleProfileDef`, `IfcIShapeProfileDef` ou `IfcArbitraryClosedProfileDef`, placé et
 *   extrudé comme le rectangle ;
 * - dalle : `IfcArbitraryClosedProfileDef` de son contour, extrudé selon z sur son épaisseur depuis `base`.
 * Jeux de propriétés `Fadi_StudioColumn`, `Fadi_StudioBeam`, `Fadi_StudioSlab` : valeurs saisies et grandeurs dérivées
 * seulement (aucun matériau, aucune résistance, aucune vérification).
 */
function sectionSolid(c: IfcContexte, e: { section?: StudioSection; width: number }, hauteur: number, longueur: number, poutre: boolean): number {
  const { s } = c, section = e.section;
  // Repère du profil d'une poutre : x vers le haut depuis la sous-face, y vers la droite.
  if (!section) return poutre ? c.rectangleSolid(hauteur / 2, 0, hauteur, e.width, longueur) : c.rectangleSolid(0, 0, e.width, hauteur, longueur);
  if (section.type === "contour") return c.arbitrarySolid(contourSectionStructure(section, e.width, hauteur).map((q) => (poutre ? { x: q.y + hauteur / 2, y: q.x } : q)), longueur);
  // En I : la largeur des ailes est selon x du profil, donc tournée d'un quart de tour pour une poutre.
  const sens = poutre && section.type === "i" ? ref(s.add("IFCDIRECTION((0.,1.))")) : "$";
  const place = ref(s.add(`IFCAXIS2PLACEMENT2D(${ref(c.pt2(poutre ? hauteur / 2 : 0, 0))},${sens})`));
  const profil = section.type === "round"
    ? s.add(`IFCCIRCLEPROFILEDEF(.AREA.,$,${place},${studioStepReal(e.width / 2)})`)
    : s.add(`IFCISHAPEPROFILEDEF(.AREA.,$,${place},${[e.width, hauteur, section.web, section.flange].map(studioStepReal).join(",")},$,$,$)`);
  return s.add(`IFCEXTRUDEDAREASOLID(${ref(profil)},$,${ref(c.zAxis)},${studioStepReal(longueur)})`);
}
/** Milieu de l'encombrement d'un contour, dans le repère de sa saisie. */
function origineContour(points: readonly StudioPoint[]): { SectionOriginX: number; SectionOriginY: number } {
  const x = points.map((q) => q.x), y = points.map((q) => q.y);
  return { SectionOriginX: (Math.min(...x) + Math.max(...x)) / 2, SectionOriginY: (Math.min(...y) + Math.max(...y)) / 2 };
}
/** Propriétés d'une section saisie ; aucune pour un rectangle. */
const propsSection = (section: StudioSection | undefined, p: IfcOutilsProprietes): number[] => !section ? [] : [
  p.prop("SectionType", p.label(section.type)),
  // Le profil est écrit centré, en sens trigonométrique : de quoi retrouver les points tels qu'ils ont été saisis.
  ...(section.type === "contour" ? [...Object.entries(origineContour(section.points)).map(([k, v]) => p.prop(k, p.length(v))), p.prop("SectionVertices", `IFCINTEGER(${section.points.length})`),
    ...(studioSignedArea(section.points) < 0 ? [p.prop("SectionOrder", p.label("clockwise"))] : [])] : []),
  ...(section.type === "i" ? [p.prop("WebThickness", p.length(section.web)), p.prop("FlangeThickness", p.length(section.flange))] : []),
];

function structureIfc(e: StudioStructuralElement, c: IfcContexte, p: IfcOutilsProprietes, res: IfcArchitecture): void {
  const { s } = c;
  let placement: number, item: number, entite: string, pset: string, props: number[];
  const m = metreStructurel(e);
  if (e.type === "column") {
    placement = c.placed(e.position.x, e.position.y, e.base, Math.cos(e.rotation), Math.sin(e.rotation));
    item = sectionSolid(c, e, e.depth, e.height, false);
    entite = "IFCCOLUMN"; pset = "Fadi_StudioColumn";
    props = [p.prop("Width", p.length(e.width)), p.prop("Depth", p.length(e.depth)), p.prop("Height", p.length(e.height)), p.prop("Base", p.length(e.base)), p.prop("RotationZ", `IFCPLANEANGLEMEASURE(${studioStepReal(e.rotation)})`), ...propsSection(e.section, p)];
    res.poteaux++;
  } else if (e.type === "beam") {
    const { u, longueur } = axePoutre(e);
    placement = c.placedAxes(e.start.x, e.start.y, e.base, { x: u.x, y: u.y, z: 0 }, { x: 0, y: 0, z: 1 });
    item = sectionSolid(c, e, e.height, longueur, true);
    entite = "IFCBEAM"; pset = "Fadi_StudioBeam";
    props = [p.prop("Width", p.length(e.width)), p.prop("Height", p.length(e.height)), p.prop("Base", p.length(e.base)), p.prop("Length", p.length(longueur)), ...propsSection(e.section, p)];
    res.poutres++;
  } else {
    placement = c.placed(0, 0, e.base);
    // Vides mitoyens (IP-1b) : écrits réunis quand la surface nette est un contour simple ; le compte « Voids » reste déclaré.
    const nette = e.holes?.length ? surfaceNetteDalle(e.contour, e.holes) : null;
    item = nette?.reunis && !nette.motif ? c.arbitrarySolid(nette.anneaux[0]!, e.thickness, undefined, nette.anneaux.slice(1)) : c.arbitrarySolid(e.contour, e.thickness, undefined, e.holes);
    entite = "IFCSLAB"; pset = "Fadi_StudioSlab";
    // Épaisseur de représentation (LOD-S2) : écrite comme telle, jamais comme épaisseur ; aucun volume n'en est dérivé.
    const epaisseur = e.statutEpaisseur === "representation"
      ? [p.prop("RepresentationThickness", p.length(e.thickness)), p.prop("ThicknessStatus", p.label("representation"))]
      : [p.prop("Thickness", p.length(e.thickness))];
    props = [...epaisseur, p.prop("Base", p.length(e.base)), p.prop("ContourVertices", `IFCINTEGER(${e.contour.length})`), ...(e.holes?.length ? [p.prop("Voids", `IFCINTEGER(${e.holes.length})`)] : []), p.prop("Area", `IFCAREAMEASURE(${studioStepReal(m.surface ?? 0)})`)];
    res.dalles++;
  }
  const rep = s.add(`IFCSHAPEREPRESENTATION(${ref(c.body)},'Body','SweptSolid',${refs([item])})`);
  const element = s.add(`${entite}(${c.gid(e.id)},$,${studioStepString(e.id)},${studioStepString("Élément structurel Studio : géométrie seulement, aucune vérification structurelle")},$,${ref(placement)},${ref(c.shape([rep]))},${studioStepString(e.id)},.NOTDEFINED.)`);
  p.pset(`structure|${e.id}`, pset, element, [p.prop("StudioId", p.label(e.id)), ...props, ...(m.volume !== null ? [p.prop("Volume", `IFCVOLUMEMEASURE(${studioStepReal(m.volume)})`)] : [])]);
  res.construits.push({ element, item, layerId: e.layerId ?? STUDIO_DEFAULT_LAYER_ID, ...(e.niveauId !== undefined ? { niveauId: e.niveauId } : {}) });
  res.entites.set(e.id, element);
}

/**
 * Échelle d'accès (EX-027, lot G2) → `IfcStair` de type prédéfini `.LADDER.` (IFC4X3) : un corps `SweptSolid` qui réunit
 * un `IfcExtrudedAreaSolid` par montant (section carrée saisie, sur la hauteur) et par échelon (même section, placé à la
 * cote de son axe), placé à la cote du pied ; jeu de propriétés `Fadi_StudioLadder` (valeurs saisies et pas dérivé).
 * Le calque est porté par la représentation (`IfcLayeredItem`). Aucune valeur normative n'est écrite.
 */
function ladderIfc(e: StudioLadder, c: IfcContexte, p: IfcOutilsProprietes, res: IfcArchitecture): void {
  const { s } = c;
  const g = geometrieEchelle(e), demi = e.section / 2;
  const profil = (ring: readonly StudioPoint[]) => {
    const r = studioSignedArea(ring) < 0 ? [...ring].reverse() : ring;
    return s.add(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${ref(s.add(`IFCPOLYLINE(${refs([...r, r[0]!].map((q) => c.pt2(q.x, q.y)))})`))})`);
  };
  const solide = (ring: readonly StudioPoint[], dz: number, profondeur: number) => {
    const position = s.add(`IFCAXIS2PLACEMENT3D(${ref(s.add(`IFCCARTESIANPOINT((0.,0.,${studioStepReal(dz)}))`))},$,$)`);
    return s.add(`IFCEXTRUDEDAREASOLID(${ref(profil(ring))},${ref(position)},${ref(c.zAxis)},${studioStepReal(profondeur)})`);
  };
  const items = [...g.montants.map((m) => solide(m, 0, e.height)), ...g.cotesEchelons.map((z) => solide(g.echelons, z - e.base - demi, e.section))];
  const rep = s.add(`IFCSHAPEREPRESENTATION(${ref(c.body)},'Body','SweptSolid',${refs(items)})`);
  const stair = s.add(`IFCSTAIR(${c.gid(e.id)},$,${studioStepString(e.id)},$,$,${ref(c.placed(0, 0, e.base))},${ref(c.shape([rep]))},${studioStepString(e.id)},.LADDER.)`);
  p.pset(`ladder|${e.id}`, "Fadi_StudioLadder", stair, [
    p.prop("StudioId", p.label(e.id)), p.prop("Width", p.length(e.width)), p.prop("Height", p.length(e.height)), p.prop("Base", p.length(e.base)),
    p.prop("RungCount", `IFCINTEGER(${e.rungs})`), p.prop("RungSpacing", p.length(g.pas)), p.prop("MemberSection", p.length(e.section)),
  ]);
  res.construits.push({ element: stair, item: rep, layerId: e.layerId ?? STUDIO_DEFAULT_LAYER_ID, ...(e.niveauId !== undefined ? { niveauId: e.niveauId } : {}) });
  res.entites.set(e.id, stair);
  res.echelles++;
}

export function studioIfcArchitecture(items: readonly StudioArchitectureItem[], c: IfcContexte, p: IfcOutilsProprietes): IfcArchitecture {
  const { s } = c;
  const lue = lireArchitecture(items);
  const res: IfcArchitecture = { construits: [], remplissages: [], niveauxRemplissages: new Map(), entites: new Map(), murs: 0, ouvertures: 0, portes: 0, fenetres: 0, echelles: 0, poteaux: 0, poutres: 0, dalles: 0 };
  for (const { mur, geometrie, ouvertures } of lue.murs.values()) {
    const placement = c.placed(0, 0, mur.base);
    const item = c.arbitrarySolid(geometrie.anneau, mur.height);
    const axe = s.add(`IFCPOLYLINE(${refs(mur.axis.map((q) => c.pt2(q.x, q.y)))})`);
    const reps = [
      s.add(`IFCSHAPEREPRESENTATION(${ref(c.body)},'Body','SweptSolid',${refs([item])})`),
      s.add(`IFCSHAPEREPRESENTATION(${ref(c.axis)},'Axis','Curve2D',${refs([axe])})`),
    ];
    const wall = s.add(`IFCWALL(${c.gid(mur.id)},$,${studioStepString(mur.id)},$,$,${ref(placement)},${ref(c.shape(reps))},${studioStepString(mur.id)},.NOTDEFINED.)`);
    p.pset(`wall|${mur.id}`, "Fadi_StudioWall", wall, [
      p.prop("StudioId", p.label(mur.id)), p.prop("Thickness", p.length(mur.thickness)), p.prop("Height", p.length(mur.height)),
      p.prop("Base", p.length(mur.base)), p.prop("Justification", p.label(mur.justification)), p.prop("AxisLength", p.length(geometrie.longueur)),
    ]);
    res.construits.push({ element: wall, item, layerId: mur.layerId ?? STUDIO_DEFAULT_LAYER_ID, ...(mur.niveauId !== undefined ? { niveauId: mur.niveauId } : {}) });
    res.entites.set(mur.id, wall);
    res.murs++;
    const { droite, gauche } = lateraux(mur);
    /** Placement relatif au mur (placé en (0, 0, base), axes du repère local-3d). */
    const relatif = (x: number, y: number, z: number, ux: number, uy: number) => {
      const origine = s.add(`IFCCARTESIANPOINT((${studioStepReal(x)},${studioStepReal(y)},${studioStepReal(z)}))`);
      const axe = s.add(`IFCDIRECTION((${studioStepReal(ux)},${studioStepReal(uy)},0.))`);
      return s.add(`IFCLOCALPLACEMENT(${ref(placement)},${ref(s.add(`IFCAXIS2PLACEMENT3D(${ref(origine)},${ref(c.zAxis)},${ref(axe)})`))})`);
    };
    for (const o of ouvertures) {
      const { segment: g, s0, ouverture: x } = o;
      const ox = g.a.x + g.d.x * s0, oy = g.a.y + g.d.y * s0, oz = x.sill;
      const corps = c.rectangleSolid(x.width / 2, (droite + gauche) / 2, x.width, mur.thickness + 2 * STUDIO_IFC_DEBORD_OUVERTURE, x.height);
      const rep = s.add(`IFCSHAPEREPRESENTATION(${ref(c.body)},'Body','SweptSolid',${refs([corps])})`);
      const opening = s.add(`IFCOPENINGELEMENT(${c.gid(x.id)},$,${studioStepString(x.id)},$,$,${ref(relatif(ox, oy, oz, g.d.x, g.d.y))},${ref(c.shape([rep]))},${studioStepString(x.id)},.OPENING.)`);
      s.add(`IFCRELVOIDSELEMENT(${c.gid(`rel-voids|${x.id}`)},$,$,$,${ref(wall)},${ref(opening)})`);
      p.pset(`opening|${x.id}`, "Fadi_StudioOpening", opening, [
        p.prop("StudioId", p.label(x.id)), p.prop("HostId", p.label(mur.id)), p.prop("Position", p.length(x.position)),
        p.prop("Width", p.length(x.width)), p.prop("Height", p.length(x.height)), p.prop("Sill", p.length(x.sill)),
        ...(x.kind ? [p.prop("DeclaredKind", p.label(x.kind))] : []),
      ]);
      res.entites.set(x.id, opening);
      res.ouvertures++;
      if (x.kind === "porte" || x.kind === "fenetre") {
        const entite = x.kind === "porte" ? "IFCDOOR" : "IFCWINDOW";
        const remplissage = s.add(`${entite}(${c.gid(`${x.kind}|${x.id}`)},$,${studioStepString(x.id)},$,$,${ref(relatif(ox, oy, oz, g.d.x, g.d.y))},$,${studioStepString(x.id)},${studioStepReal(x.height)},${studioStepReal(x.width)},.NOTDEFINED.,$,$)`);
        s.add(`IFCRELFILLSELEMENT(${c.gid(`rel-fills|${x.id}`)},$,$,$,${ref(opening)},${ref(remplissage)})`);
        res.remplissages.push(remplissage);
        if (mur.niveauId !== undefined) res.niveauxRemplissages.set(remplissage, mur.niveauId);
        res.entites.set(x.id, remplissage);
        if (x.kind === "porte") res.portes++;
        else res.fenetres++;
      }
    }
  }
  for (const it of items) if (it.type === "ladder") ladderIfc(it, c, p, res);
  for (const it of items) if (it.type === "column" || it.type === "beam" || it.type === "slab") structureIfc(it, c, p, res);
  return res;
}
