import { STUDIO_CLASSE_PALIER } from "./ouvrages.js";
import { ref, refs, studioStepReal, studioStepString, type IfcConstruit, type IfcContexte } from "../exporteurs/ifc-step.js";
import { STUDIO_DEFAULT_LAYER_ID } from "../noyau/limites.js";
import { directionUnitaire, estDroit, studioVecteurSolide, type StudioLienSolide, type StudioSolid } from "./solides.js";
import type { StudioSurfaceSubdivision } from "./subdivisions.js";

/**
 * Écriture IFC d'un solide libre : `IfcBuildingElementProxy` de type prédéfini `.NOTDEFINED.` — jamais un mur, une dalle
 * ni un poteau deviné d'après la forme (A.3-09). Placement : origine du solide, axe x local tourné de la rotation autour
 * de z. Représentation `SweptSolid` : `IfcExtrudedAreaSolid` d'un `IfcRectangleProfileDef` (boîte, coin à l'origine) ou
 * d'un `IfcArbitraryClosedProfileDef` (profil local du prisme), extrudé selon z sur la hauteur saisie — ou selon la
 * direction saisie (lot F1), exprimée dans le repère local du solide comme dans le document. Un prisme lié « à
 * résoudre » garde sa dernière géométrie, et sa description le dit.
 */
export function studioIfcSolide(s: StudioSolid, c: IfcContexte, lien: StudioLienSolide | null = null): IfcConstruit {
  const { origin, rotation } = s.placement;
  // Solide basculé (A.3-03) : axe z et axe x locaux du placement exprimés dans le repère (orientation complète).
  const placement = s.placement.basculement
    ? c.placedAxes(origin.x, origin.y, origin.z, studioVecteurSolide(s.placement, { x: 0, y: 0, z: 1 }), studioVecteurSolide(s.placement, { x: 1, y: 0, z: 0 }))
    : c.placed(origin.x, origin.y, origin.z, Math.cos(rotation), Math.sin(rotation));
  const sens = s.type === "prism" && s.direction && !(estDroit(s) && directionUnitaire(s).z > 0) ? directionUnitaire(s) : undefined;
  const item = s.type === "box" ? c.rectangleSolid(s.width / 2, s.depth / 2, s.width, s.depth, s.height) : c.arbitrarySolid(s.profile, s.height, sens);
  const rep = c.s.add(`IFCSHAPEREPRESENTATION(${ref(c.body)},'Body','SweptSolid',${refs([item])})`);
  const base = s.type === "box" ? "Volume libre (boîte)" : "Volume libre (prisme sur profil)";
  const description = lien?.etat === "a-resoudre" ? `${base} — lien à résoudre (${lien.motif})` : base;
  const element = c.s.add(`IFCBUILDINGELEMENTPROXY(${c.gid(s.id)},$,${studioStepString(s.id)},${studioStepString(description)},$,${ref(placement)},${ref(c.shape([rep]))},${studioStepString(s.id)},.NOTDEFINED.)`);
  c.summary.prisms++;
  return { element, item, layerId: s.layerId ?? STUDIO_DEFAULT_LAYER_ID };
}

/** Entités écrites telles quelles pour un ouvrage : mêmes attributs, un type prédéfini pour finir (`finOuvrage`). */
export const STUDIO_CLASSES_OUVRAGE_IFC: ReadonlySet<string> = new Set([
  "IfcBuildingElementProxy", "IfcWall", "IfcSlab", "IfcColumn", "IfcBeam", "IfcMember", "IfcPlate", "IfcRailing", "IfcCovering", "IfcFooting", "IfcRoof", "IfcStair", "IfcRamp", "IfcCurtainWall",
  "IfcStairFlight", "IfcRampFlight", STUDIO_CLASSE_PALIER,
]);
/** Derniers attributs : une volée n'a ni contremarches ni giron, la source n'en déclare pas. */
const finOuvrage = (classe: string): string => (classe === STUDIO_CLASSE_PALIER ? ".LANDING." : classe === "IfcStairFlight" ? "$,$,$,$,.NOTDEFINED." : ".NOTDEFINED.");

/** Ouvrage (IP-4a) : volume exact de la source, dans sa classe déclarée ; aucune classe n'est déduite de la forme ni du nom. */
export function studioIfcOuvrage(s: StudioSurfaceSubdivision, c: IfcContexte): IfcConstruit {
  const { nom, classe, type } = s.ouvrage!, entite = classe !== null && STUDIO_CLASSES_OUVRAGE_IFC.has(classe) ? classe : "IfcBuildingElementProxy";
  const points = c.s.add(`IFCCARTESIANPOINTLIST3D((${s.sommets.map((p) => `(${[p.x, p.y, p.z].map(studioStepReal).join(",")})`).join(",")}),$)`);
  const item = c.s.add(`IFCTRIANGULATEDFACESET(${ref(points)},$,.T.,(${s.faces.map((f) => `(${f.map((i) => i + 1).join(",")})`).join(",")}),$)`);
  const rep = c.s.add(`IFCSHAPEREPRESENTATION(${ref(c.body)},'Body','Tessellation',${refs([item])})`);
  const description = classe === null ? "Ouvrage, classe non déclarée à la source" : "Ouvrage, classe déclarée à la source";
  const element = c.s.add(`${entite.split(".")[0]!.toUpperCase()}(${c.gid(s.id)},$,${studioStepString(nom)},${studioStepString(description)},${type === null ? "$" : studioStepString(type)},${ref(c.placed(0, 0, 0))},${ref(c.shape([rep]))},${studioStepString(s.id)},${finOuvrage(entite)})`);
  return { element, item, layerId: s.layerId ?? STUDIO_DEFAULT_LAYER_ID, ...(s.niveauId !== undefined ? { niveauId: s.niveauId } : {}) };
}
