import type { IfcConstruit, IfcContexte } from "../exporteurs/ifc-step.js";
import { ref, refs, studioStepReal, studioStepString } from "../exporteurs/ifc-step.js";
import { studioPolylinePath } from "../courbes.js";
import { STUDIO_DEFAULT_LAYER_ID } from "../noyau/limites.js";
import type { StudioPolyline } from "./polyligne.js";

/**
 * Écriture IFC d'un local (IP-4b) : `IfcSpace`, `Name` = numéro, `LongName` = nom, type prédéfini `.NOTDEFINED.` (ni
 * intérieur ni extérieur n'est supposé). Avec une hauteur : volume extrudé du contour percé de ses vides. Sans hauteur, ou
 * si la surface n'est pas définie : son emprise au sol seulement (`FootPrint`), aucune hauteur n'est inventée.
 */
export function studioIfcLocal(o: StudioPolyline, surface: number | null, empreinte: () => number, c: IfcContexte): IfcConstruit & { volume: boolean } {
  const l = o.local!, contour = studioPolylinePath(o), volume = surface !== null && l.hauteur !== null;
  const courbe = (r: readonly { x: number; y: number }[]) => c.s.add(`IFCPOLYLINE(${refs([...r, r[0]!].map((p) => c.pt2(p.x, p.y)))})`);
  const item = volume ? c.arbitrarySolid(contour, l.hauteur!, undefined, l.vides) : c.s.add(`IFCGEOMETRICCURVESET(${refs([contour, ...l.vides].map(courbe))})`);
  const rep = volume ? c.s.add(`IFCSHAPEREPRESENTATION(${ref(c.body)},'Body','SweptSolid',${refs([item])})`) : c.s.add(`IFCSHAPEREPRESENTATION(${ref(empreinte())},'FootPrint','GeometricCurveSet',${refs([item])})`);
  const element = c.s.add(`IFCSPACE(${c.gid(o.id)},$,${studioStepString(l.numero)},$,$,${ref(c.placed(0, 0, l.base))},${ref(c.shape([rep]))},${studioStepString(l.nom)},.ELEMENT.,.NOTDEFINED.,$)`);
  // Quantités dérivées : surface nette, et hauteur donnée par la source.
  const quantites = [
    ...(surface !== null ? [c.s.add(`IFCQUANTITYAREA('NetFloorArea',$,$,${studioStepReal(surface)},$)`)] : []),
    ...(l.hauteur !== null ? [c.s.add(`IFCQUANTITYLENGTH('Height',$,$,${studioStepReal(l.hauteur)},$)`)] : []),
  ];
  if (quantites.length) {
    const jeu = c.s.add(`IFCELEMENTQUANTITY(${c.gid(`quantites|${o.id}`)},$,'Qto_SpaceBaseQuantities',$,$,${refs(quantites)})`);
    c.s.add(`IFCRELDEFINESBYPROPERTIES(${c.gid(`rel-quantites|${o.id}`)},$,$,$,${refs([element])},${ref(jeu)})`);
  }
  return { element, item, layerId: o.layerId ?? STUDIO_DEFAULT_LAYER_ID, espace: true, volume, ...(o.niveauId !== undefined ? { niveauId: o.niveauId } : {}) };
}
