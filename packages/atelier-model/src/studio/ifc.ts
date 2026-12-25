import { studioSignedArea } from "./courbes.js";
import { STUDIO_DEFAULT_LAYER_ID, StudioValidationError, validateStudioDocument, type StudioDocument, type StudioExtrusion, type StudioPoint, type StudioShape } from "./document-2d.js";
import { bool, ref, refs, Step, studioIfcGuid, studioStepReal, studioStepString, type IfcConstruit, type IfcContexte, type StudioIfcSummary } from "./exporteurs/ifc-step.js";
import { typeObjet } from "./objets/index.js";
import { studioIfcLocal } from "./objets/local-ifc.js";
import { studioSurfaceLocal } from "./locaux-importes.js";
import { studioCotesExtrusion } from "./noyau/types.js";
import { studioLienSolide } from "./commandes/liens-solides.js";
import { studioIfcOuvrage, studioIfcSolide } from "./objets-3d/ifc.js";
import { studioIfcArchitecture } from "./architecture/ifc.js";
import { studioIfcProprietes } from "./exigences/ifc.js";
import { studioIfcComposants } from "./batiment/ifc.js";
import { studioNiveauxParCote } from "./batiment/niveaux.js";

export { studioIfcGuid, studioStepReal, studioStepString, type StudioIfcSummary } from "./exporteurs/ifc-step.js";

/**
 * Export IFC 4.3 (IFC4X3_ADD2, fichier STEP ISO 10303-21) d'un document Studio (`studio-document/1`). Écriture directe,
 * pure et déterministe : même document et mêmes métadonnées, même texte octet pour octet. Conformité **testée** avec
 * IfcOpenShell, jamais « certifiée ». Autonome : n'emprunte rien à l'Atelier ; reprend seulement les conventions IFC du
 * dépôt (GlobalId déterministe en base 64 IFC, réels au nanomètre, chaînes `\X2\`).
 *
 * Choix d'écriture (rien n'est inventé) :
 * - repère : le repère du fichier est `local-3d` (z vers le haut, mètres), obtenu du `local-2d` du document par la
 *   conversion explicite (x, y) → (x, y, z) ; aucun géoréférencement n'est connu : pas d'`IfcMapConversion` ;
 * - spatial : `IfcProject` (unités SI, mètre) → `IfcSite` (nom de l'étude) → `IfcBuilding` (nom de la variante) →
 *   un `IfcBuildingStorey` de référence à z = 0 ; ni adresse, ni coordonnées géographiques, ni altitude ;
 * - niveaux (lot W3-B) : chaque niveau du document devient un `IfcBuildingStorey` réel (nom saisi, `Elevation` = cote,
 *   placement à cette cote), agrégé au bâtiment avec le niveau de référence ; les éléments rattachés y sont contenus, les
 *   autres restent dans le niveau de référence (leurs placements restent exprimés depuis le niveau de référence, z = 0 :
 *   aucune cote n'est recalculée) ;
 * - éléments structurels typés (lot W3-B) : `IfcColumn`, `IfcBeam`, `IfcSlab` (`architecture/ifc.ts`) ; composants 3D :
 *   `IfcBuildingElementProxyType` à représentation partagée et occurrences `IfcMappedItem` (`batiment/ifc.ts`) ;
 * - seuls les objets dont l'utilisateur a déclaré l'extrusion deviennent des éléments 3D :
 *   ligne avec épaisseur → `IfcWall` (`IfcExtrudedAreaSolid` d'un `IfcRectangleProfileDef` longueur × épaisseur, centré
 *   sur la ligne, placé et orienté le long de la ligne, à la cote `base`, sur la hauteur `height`) ;
 *   ligne sans épaisseur → `IfcBuildingElementProxy` portant une surface verticale (`IfcTriangulatedFaceSet` ouvert) ;
 *   rectangle → `IfcBuildingElementProxy` prisme (ni dalle ni poteau ne sont devinés) ;
 *   cercle → `IfcBuildingElementProxy` prisme d'un `IfcCircleProfileDef` (exact) ;
 *   polyligne fermée → `IfcBuildingElementProxy` prisme d'un `IfcArbitraryClosedProfileDef` sur son contour discrétisé
 *   (arcs en `STUDIO_SEGMENTS_PAR_TOUR` segments par tour, déterministe) ;
 *   arc avec épaisseur → `IfcWall` (profil de couronne discrétisé, centré sur l'arc) ; arc sans épaisseur et polyligne
 *   ouverte → `IfcBuildingElementProxy` surface verticale (`IfcTriangulatedFaceSet` ouvert le long du tracé discrétisé) ;
 *   les types prédéfinis restent `.NOTDEFINED.` ;
 * - objets non extrudés et cotes : non exportés en 3D, comptés dans le jeu de propriétés `Fadi_StudioExport` du projet ;
 * - ouvrages (IP-4a) : volume fermé exact (`IfcTriangulatedFaceSet` fermé) dans la classe **déclarée** à la source, dans
 *   son étage ; classe non déclarée, ou sans équivalent écrit ici → `IfcBuildingElementProxy`, la classe déclarée restant
 *   dans `Fadi_StudioOuvrage` ; les autres formes ne sont pas exportées, et sont comptées ;
 * - locaux (IP-4b) : `IfcSpace` agrégé à son étage, volume si la source donne une hauteur, sinon emprise au sol seulement ;
 *   usage, origine de la hauteur et surface de la source dans `Fadi_StudioLocal` ;
 * - annotations 2D (cotes angulaires, textes) : aucun `IfcAnnotation` n'est écrit (choix explicite : l'IFC de Studio ne
 *   porte que les objets extrudés) ; elles sont comptées (`AnnotationsNotExported`) quand le document en contient ;
 * - calques : `IfcPresentationLayerWithStyle` (nom du calque, identifiant Studio, visibilité `LayerOn`, verrou
 *   `LayerBlocked`) sur les éléments de représentation ; les objets des calques masqués sont exportés, calque éteint ;
 * - propriétés déclarées (E.1-01) : jeu de projet `Fadi_ProprietesDeclarees` sur l'entité de chaque objet porteur, les
 *   propriétés valuées seulement (`exigences/ifc.ts`) ; les non évaluées sont comptées dans `Fadi_StudioExport` ;
 * - identités : GlobalId dérivé de la clé du document et de l'identifiant Studio ; l'identifiant est aussi le `Tag`.
 *
 * L'élément de chaque objet extrudé est écrit par son type (`objets/<type>.ts`, `ifc`) avec le contexte `IfcContexte` ;
 * ce module écrit l'en-tête, la structure spatiale, les jeux de propriétés et les calques.
 */

export const STUDIO_IFC_SCHEMA = "IFC4X3_ADD2" as const;

export interface StudioIfcMeta {
  /** Nom de l'étude (nom du projet et du site IFC). */
  studyName: string;
  /** Nom de la variante (nom du bâtiment IFC). */
  variantName: string;
  /** Révision exportée, écrite dans `Fadi_StudioExport` et le nom de fichier de l'en-tête. */
  revisionId?: string;
  /** Horodatage ISO 8601 de la révision exportée (fourni par l'appelant, pour la reproductibilité). */
  timestamp: string;
  /** Clé des GlobalId ; l'identifiant du document par défaut. */
  key?: string;
}

function metaText(value: unknown, path: string): string {
  if (typeof value !== "string" || !value.trim()) throw new StudioValidationError(path, "texte non vide attendu");
  return value;
}

// ——— Export ———

/** Fichier IFC4X3_ADD2 du document (validé d'abord). */
export function exportStudioIfc(input: StudioDocument, meta: StudioIfcMeta): string {
  return studioIfc(input, meta).content;
}

/** Effectifs de `exportStudioIfc` pour le même document (affichage, tests). */
export function studioIfcProduitsBcf(input: StudioDocument, meta: StudioIfcMeta): ReadonlyMap<string, string> {
  return studioIfc(input, meta, true).produits;
}

export function studioIfcSummary(input: StudioDocument): StudioIfcSummary {
  return studioIfc(input, { studyName: "-", variantName: "-", timestamp: "1970-01-01T00:00:00" }).summary;
}

function studioIfc(input: StudioDocument, meta: StudioIfcMeta, indexBcf = false): { content: string; summary: StudioIfcSummary; produits: ReadonlyMap<string, string> } {
  const doc = validateStudioDocument(input);
  const studyName = metaText(meta?.studyName, "ifc.studyName");
  const variantName = metaText(meta?.variantName, "ifc.variantName");
  const timestamp = metaText(meta?.timestamp, "ifc.timestamp");
  const key = meta.key === undefined ? doc.id : metaText(meta.key, "ifc.key");
  const revisionId = meta.revisionId === undefined ? undefined : metaText(meta.revisionId, "ifc.revisionId");
  const s = new Step();
  const gid = (id: string) => studioStepString(studioIfcGuid(`${key}|${id}`));
  const pt3 = (x: number, y: number, z: number) => s.add(`IFCCARTESIANPOINT((${studioStepReal(x)},${studioStepReal(y)},${studioStepReal(z)}))`);
  const pt2 = (x: number, y: number) => s.add(`IFCCARTESIANPOINT((${studioStepReal(x)},${studioStepReal(y)}))`);
  const dir3 = (x: number, y: number, z: number) => s.add(`IFCDIRECTION((${studioStepReal(x)},${studioStepReal(y)},${studioStepReal(z)}))`);

  // Unités, contexte et repère du fichier (local-3d).
  const units = s.add(`IFCUNITASSIGNMENT(${refs([
    s.add("IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)"), s.add("IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)"),
    s.add("IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)"), s.add("IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)"),
  ])})`);
  const origin = pt3(0, 0, 0);
  const zAxis = dir3(0, 0, 1);
  const world = s.add(`IFCAXIS2PLACEMENT3D(${ref(origin)},${ref(zAxis)},${ref(dir3(1, 0, 0))})`);
  const context = s.add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${ref(world)},$)`);
  const body = s.add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${ref(context)},$,.MODEL_VIEW.,$)`);
  const axis = s.add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Axis','Model',*,*,*,*,${ref(context)},$,.GRAPH_VIEW.,$)`);
  const project = s.add(`IFCPROJECT(${gid("project")},$,${studioStepString(studyName)},${studioStepString("Fadi Studio — repère local-3d (x, y, z) dérivé du local-2d, mètres ; sans géoréférencement")},$,${studioStepString(variantName)},$,${refs([context])},${ref(units)})`);

  // Structure spatiale : contenants nommés d'après l'étude et la variante, aucune donnée ajoutée.
  const sitePlacement = s.add(`IFCLOCALPLACEMENT($,${ref(world)})`);
  const site = s.add(`IFCSITE(${gid("site")},$,${studioStepString(studyName)},$,$,${ref(sitePlacement)},$,$,.ELEMENT.,$,$,$,$,$)`);
  const buildingPlacement = s.add(`IFCLOCALPLACEMENT(${ref(sitePlacement)},${ref(world)})`);
  const building = s.add(`IFCBUILDING(${gid("building")},$,${studioStepString(variantName)},$,$,${ref(buildingPlacement)},$,$,.ELEMENT.,$,$,$)`);
  const storeyPlacement = s.add(`IFCLOCALPLACEMENT(${ref(buildingPlacement)},${ref(world)})`);
  const storey = s.add(`IFCBUILDINGSTOREY(${gid("storey")},$,${studioStepString("Niveau de référence")},${studioStepString("z = 0 du repère local-3d")},$,${ref(storeyPlacement)},$,$,.ELEMENT.,0.)`);
  s.add(`IFCRELAGGREGATES(${gid("rel-project-site")},$,$,$,${ref(project)},${refs([site])})`);
  s.add(`IFCRELAGGREGATES(${gid("rel-site-building")},$,$,$,${ref(site)},${refs([building])})`);
  // Niveaux du document (lot W3-B) : un `IfcBuildingStorey` par niveau, par cote croissante, à sa cote.
  const etages = new Map<string, number>();
  for (const n of studioNiveauxParCote(doc.niveaux)) {
    const placementNiveau = s.add(`IFCLOCALPLACEMENT(${ref(buildingPlacement)},${ref(s.add(`IFCAXIS2PLACEMENT3D(${ref(pt3(0, 0, n.cote))},$,$)`))})`);
    etages.set(n.id, s.add(`IFCBUILDINGSTOREY(${gid(`niveau|${n.id}`)},$,${studioStepString(n.nom)},${studioStepString(`Niveau Studio ${n.id}`)},$,${ref(placementNiveau)},$,$,.ELEMENT.,${studioStepReal(n.cote)})`));
  }
  s.add(`IFCRELAGGREGATES(${gid("rel-building-storey")},$,$,$,${ref(building)},${refs([storey, ...etages.values()])})`);

  const prop = (name: string, value: string) => s.add(`IFCPROPERTYSINGLEVALUE(${studioStepString(name)},$,${value},$)`);
  const length = (v: number) => `IFCLENGTHMEASURE(${studioStepReal(v)})`;
  const label = (v: string) => `IFCLABEL(${studioStepString(v)})`;
  const integer = (v: number) => `IFCINTEGER(${v})`;
  const pset = (id: string, name: string, target: number, props: number[]) => {
    const set = s.add(`IFCPROPERTYSET(${gid(`pset|${id}`)},$,${studioStepString(name)},$,${refs(props)})`);
    s.add(`IFCRELDEFINESBYPROPERTIES(${gid(`rel-pset|${id}`)},$,$,$,${refs([target])},${ref(set)})`);
  };
  const shape = (reps: number[]) => s.add(`IFCPRODUCTDEFINITIONSHAPE($,$,${refs(reps)})`);
  const placed = (x: number, y: number, z: number, ux = 1, uy = 0) =>
    s.add(`IFCLOCALPLACEMENT(${ref(storeyPlacement)},${ref(s.add(`IFCAXIS2PLACEMENT3D(${ref(pt3(x, y, z))},${ref(zAxis)},${ref(dir3(ux, uy, 0))})`))})`);
  const placedAxes = (x: number, y: number, z: number, axe: { x: number; y: number; z: number }, refx: { x: number; y: number; z: number }) =>
    s.add(`IFCLOCALPLACEMENT(${ref(storeyPlacement)},${ref(s.add(`IFCAXIS2PLACEMENT3D(${ref(pt3(x, y, z))},${ref(dir3(axe.x, axe.y, axe.z))},${ref(dir3(refx.x, refx.y, refx.z))})`))})`);
  const rectangleSolid = (cx: number, cy: number, xDim: number, yDim: number, depth: number) => {
    const profile = s.add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${ref(s.add(`IFCAXIS2PLACEMENT2D(${ref(pt2(cx, cy))},$)`))},${studioStepReal(xDim)},${studioStepReal(yDim)})`);
    return s.add(`IFCEXTRUDEDAREASOLID(${ref(profile)},$,${ref(zAxis)},${studioStepReal(depth)})`);
  };

  const layers = doc.layers ?? [];
  const layerOf = (o: StudioShape) => o.layerId ?? STUDIO_DEFAULT_LAYER_ID;
  const hiddenLayers = new Set(layers.filter((l) => !l.visible).map((l) => l.id));
  const built: IfcConstruit[] = [];
  /** Entité IFC de chaque objet porteur possible d'une propriété déclarée (objet extrudé, mur, ouverture). */
  const entites = new Map<string, number>();
  const summary: StudioIfcSummary = { walls: 0, surfaces: 0, prisms: 0, nonExtruded: 0, dimensions: doc.dimensions?.length ?? 0, onHiddenLayers: 0 };
  // Annotations (cotes angulaires, textes) : non exportées, comptées (jamais omises en silence).
  if (doc.annotations?.length) summary.annotations = doc.annotations.length;

  /** Profil fermé discrétisé (coordonnées absolues du plan, sens trigonométrique), extrudé depuis la cote de base. */
  const arbitrarySolid = (ring: StudioPoint[], depth: number, direction?: { x: number; y: number; z: number }, vides?: readonly (readonly StudioPoint[])[]) => {
    const r = studioSignedArea(ring) < 0 ? [...ring].reverse() : ring;
    const curve = s.add(`IFCPOLYLINE(${refs([...r, r[0]!].map((p) => pt2(p.x, p.y)))})`);
    // Vides (dalle, LOD-S2) : profil percé, anneaux intérieurs en sens horaire.
    const interieurs = (vides ?? []).map((v) => {
      const h = studioSignedArea(v) > 0 ? [...v].reverse() : [...v];
      return s.add(`IFCPOLYLINE(${refs([...h, h[0]!].map((p) => pt2(p.x, p.y)))})`);
    });
    const profile = interieurs.length
      ? s.add(`IFCARBITRARYPROFILEDEFWITHVOIDS(.AREA.,$,${ref(curve)},${refs(interieurs)})`)
      : s.add(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${ref(curve)})`);
    const sens = direction ? dir3(direction.x, direction.y, direction.z) : zAxis;
    return s.add(`IFCEXTRUDEDAREASOLID(${ref(profile)},$,${ref(sens)},${studioStepReal(depth)})`);
  };
  const proxy = (o: StudioShape, description: string, item: number, representation: "SweptSolid" | "Tessellation", placement: number) => {
    const rep = s.add(`IFCSHAPEREPRESENTATION(${ref(body)},'Body','${representation}',${refs([item])})`);
    return s.add(`IFCBUILDINGELEMENTPROXY(${gid(o.id)},$,${studioStepString(o.id)},${studioStepString(description)},$,${ref(placement)},${ref(shape([rep]))},${studioStepString(o.id)},.NOTDEFINED.)`);
  };
  /** Surface verticale ouverte le long d'un tracé discrétisé (coordonnées absolues, z de 0 à h au-dessus de la base). */
  const stripItem = (path: StudioPoint[], h: number) => {
    const n = path.length;
    const coords = [...path.map((p) => [p.x, p.y, 0]), ...path.map((p) => [p.x, p.y, h])].map((p) => `(${p.map(studioStepReal).join(",")})`).join(",");
    const list = s.add(`IFCCARTESIANPOINTLIST3D((${coords}),$)`);
    const faces: string[] = [];
    for (let i = 1; i < n; i++) faces.push(`(${i},${i + 1},${n + i + 1})`, `(${i},${n + i + 1},${n + i})`);
    return s.add(`IFCTRIANGULATEDFACESET(${ref(list)},$,.F.,(${faces.join(",")}),$)`);
  };
  const contexte: IfcContexte = { s, zAxis, body, axis, summary, gid, pt2, shape, placed, placedAxes, rectangleSolid, arbitrarySolid, proxy, stripItem, layerOf };

  // Sous-contexte des emprises au sol, écrit seulement si un local en a besoin.
  let sousContexteEmprise: number | null = null;
  const empreinte = () => (sousContexteEmprise ??= s.add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('FootPrint','Model',*,*,*,*,${ref(context)},$,.PLAN_VIEW.,$)`));
  const locaux = { nombre: 0, sansVolume: 0 };
  for (const o of doc.objects) {
    if (o.type === "polyline" && o.local && !o.extrusion) {
      const l = o.local, b = studioIfcLocal(o, studioSurfaceLocal(o), empreinte, contexte);
      pset(`local|${o.id}`, "Fadi_StudioLocal", b.element, [
        prop("StudioId", label(o.id)), ...(l.usage !== null ? [prop("Usage", label(l.usage))] : []),
        ...(l.origineHauteur !== null ? [prop("HeightOrigin", label(l.origineHauteur === "declaree" ? "déclarée dans la Planche" : "mesurée dans la Planche"))] : []),
        ...(l.surfaceSource !== null ? [prop("SourceArea", `IFCAREAMEASURE(${studioStepReal(l.surfaceSource)})`)] : []),
      ]);
      locaux.nombre++;
      if (!b.volume) locaux.sansVolume++;
      if (hiddenLayers.has(b.layerId)) summary.onHiddenLayers++;
      built.push(b);
      entites.set(o.id, b.element);
      continue;
    }
    if (!o.extrusion) { summary.nonExtruded++; continue; }
    const e: StudioExtrusion = o.extrusion;
    // Direction −z (lot F1) : le volume est écrit de la cote inférieure vers le haut, même géométrie ; la base déclarée
    // et la direction restent dans le jeu de propriétés.
    const { direction: _sens, ...geometrie } = { ...e, base: studioCotesExtrusion(e).zMin };
    const b = typeObjet(o).ifc(o, geometrie, contexte);
    pset(`object|${o.id}`, "Fadi_StudioExtrusion", b.element, [
      prop("StudioId", label(o.id)), prop("Base", length(e.base)), prop("Height", length(e.height)),
      ...(e.thickness !== undefined ? [prop("Thickness", length(e.thickness))] : []),
      ...(e.direction !== undefined ? [prop("Direction", label(e.direction))] : []),
    ]);
    if (hiddenLayers.has(b.layerId)) summary.onHiddenLayers++;
    built.push(b);
    entites.set(o.id, b.element);
  }
  if (locaux.nombre) summary.locaux = locaux;
  // Solides libres : un `IfcBuildingElementProxy` `.NOTDEFINED.` chacun (A.3-09), comptés parmi les prismes.
  const solides = doc.solides ?? [];
  const entitesSolides: [string, number][] = [];
  for (const sol of solides) {
    const lien = studioLienSolide(doc, sol);
    const b = studioIfcSolide(sol, contexte, lien);
    const { origin, rotation } = sol.placement;
    pset(`solid|${sol.id}`, "Fadi_StudioFreeSolid", b.element, [
      prop("StudioId", label(sol.id)), prop("Shape", label(sol.type)),
      prop("OriginX", length(origin.x)), prop("OriginY", length(origin.y)), prop("OriginZ", length(origin.z)),
      prop("RotationZ", `IFCPLANEANGLEMEASURE(${studioStepReal(rotation)})`),
      ...(sol.type === "box" ? [prop("Width", length(sol.width)), prop("Depth", length(sol.depth))] : [prop("ProfileVertices", integer(sol.profile.length))]),
      prop("Height", length(sol.height)),
      ...(sol.type === "prism" && sol.direction ? [prop("DirectionX", `IFCREAL(${studioStepReal(sol.direction.x)})`), prop("DirectionY", `IFCREAL(${studioStepReal(sol.direction.y)})`), prop("DirectionZ", `IFCREAL(${studioStepReal(sol.direction.z)})`)] : []),
      ...(lien ? [prop("SourceRelation", label(lien.relation)), prop("SourceObject", label(lien.objectId)), prop("SourceState", label(lien.etat))] : []),
    ]);
    if (hiddenLayers.has(b.layerId)) summary.onHiddenLayers++;
    built.push(b);
    entitesSolides.push([sol.id, b.element]);
  }
  // Ouvrages (IP-4a) : volume exact, dans la classe déclarée à la source ; sans classe, un `IfcBuildingElementProxy`.
  const ouvrages = (doc.subdivisions ?? []).filter((x) => x.ouvrage);
  for (const o of ouvrages) {
    const b = studioIfcOuvrage(o, contexte), { nom, classe, type } = o.ouvrage!;
    pset(`ouvrage|${o.id}`, "Fadi_StudioOuvrage", b.element, [
      prop("StudioId", label(o.id)), prop("SourceName", label(nom)),
      ...(classe !== null ? [prop("SourceClass", label(classe))] : []), ...(type !== null ? [prop("SourceType", label(type))] : []),
    ]);
    if (hiddenLayers.has(b.layerId)) summary.onHiddenLayers++;
    built.push(b);
    entites.set(o.id, b.element);
  }
  if (ouvrages.length) summary.ouvrages = ouvrages.length;
  // Objets architecturaux (A.4) : `IfcWall`, `IfcOpeningElement` + `IfcRelVoidsElement`, `IfcDoor` / `IfcWindow` déclarés.
  const remplissages: number[] = [];
  const niveauxRemplissages = new Map<number, string>();
  if (doc.architecture?.length) {
    const a = studioIfcArchitecture(doc.architecture, contexte, { pset, prop, length, label });
    for (const b of a.construits) { if (hiddenLayers.has(b.layerId)) summary.onHiddenLayers++; built.push(b); }
    remplissages.push(...a.remplissages);
    for (const [id, e] of a.entites) entites.set(id, e);
    summary.architecture = {
      walls: a.murs, openings: a.ouvertures, doors: a.portes, windows: a.fenetres, ...(a.echelles ? { ladders: a.echelles } : {}),
      ...(a.poteaux ? { columns: a.poteaux } : {}), ...(a.poutres ? { beams: a.poutres } : {}), ...(a.dalles ? { slabs: a.dalles } : {}),
    };
    for (const [r, n] of a.niveauxRemplissages) niveauxRemplissages.set(r, n);
  }
  // Composants 3D (lot W3-B) : type partagé, occurrences en `IfcMappedItem`.
  if (doc.composants?.length) {
    const k = studioIfcComposants(doc.composants, doc.occurrences ?? [], contexte, { pset, prop, length, label });
    for (const b of k.construits) { if (hiddenLayers.has(b.layerId)) summary.onHiddenLayers++; built.push(b); }
    for (const [id, e] of k.entites) entites.set(id, e);
    summary.components = { types: k.types, occurrences: k.occurrences };
  }
  if (etages.size) summary.storeys = etages.size;
  // Contenance : les éléments rattachés à un niveau dans son étage, les autres dans le niveau de référence.
  const contenus = new Map<number, number[]>();
  const contenir = (element: number, niveauId: string | undefined) => {
    const etage = (niveauId !== undefined ? etages.get(niveauId) : undefined) ?? storey;
    (contenus.get(etage) ?? contenus.set(etage, []).get(etage)!).push(element);
  };
  // Locaux : agrégés à leur étage (structure spatiale), les éléments y sont contenus.
  const espaces = new Map<number, number[]>();
  for (const b of built) {
    if (!b.espace) { contenir(b.element, b.niveauId); continue; }
    const etage = (b.niveauId !== undefined ? etages.get(b.niveauId) : undefined) ?? storey;
    espaces.set(etage, [...(espaces.get(etage) ?? []), b.element]);
  }
  for (const [id, etage] of [["", storey] as const, ...etages]) {
    const liste = espaces.get(etage);
    if (liste) s.add(`IFCRELAGGREGATES(${gid(`rel-niveau-locaux|${id}`)},$,$,$,${ref(etage)},${refs(liste)})`);
  }
  for (const r of remplissages) contenir(r, niveauxRemplissages.get(r));
  const reference = contenus.get(storey);
  if (reference?.length) s.add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${gid("rel-storey-elements")},$,$,$,${refs(reference)},${ref(storey)})`);
  for (const [id, etage] of etages) {
    const liste = contenus.get(etage);
    if (liste?.length) s.add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${gid(`rel-niveau-elements|${id}`)},$,$,$,${refs(liste)},${ref(etage)})`);
  }

  // Calques : ordre du document, le calque implicite d'abord s'il n'est pas matérialisé ; un calque vide n'est pas écrit.
  const ordered = [
    ...(layers.some((l) => l.id === STUDIO_DEFAULT_LAYER_ID) ? [] : [{ id: STUDIO_DEFAULT_LAYER_ID, name: "0", visible: true, locked: false }]),
    ...layers,
  ];
  for (const l of ordered) {
    const items = built.filter((b) => b.layerId === l.id).map((b) => b.item);
    if (!items.length) continue;
    s.add(`IFCPRESENTATIONLAYERWITHSTYLE(${studioStepString(l.name)},$,${refs(items)},${studioStepString(l.id)},${bool(l.visible)},.F.,${bool(l.locked)},())`);
  }

  // Propriétés déclarées (E.1-01) : rien n'est écrit quand le document n'en porte pas (exports antérieurs inchangés).
  if (doc.proprietes?.length) {
    const p = studioIfcProprietes(s, gid, doc.proprietes, entites);
    summary.proprietes = { exported: p.exportees, notEvaluated: p.nonEvaluees };
  }

  pset("export", "Fadi_StudioExport", project, [
    prop("DocumentId", label(doc.id)),
    ...(revisionId !== undefined ? [prop("RevisionId", label(revisionId))] : []),
    prop("Schema", label("studio-document/1")),
    prop("Frame", label("local-2d (x, y) → local-3d (x, y, z), m")),
    prop("ExportedWalls", integer(summary.walls)),
    prop("ExportedSurfaces", integer(summary.surfaces)),
    prop("ExportedPrisms", integer(summary.prisms)),
    prop("NonExtrudedObjects", integer(summary.nonExtruded)),
    prop("DimensionsNotExported", integer(summary.dimensions)),
    prop("ObjectsOnHiddenLayers", integer(summary.onHiddenLayers)),
    ...(solides.length ? [prop("FreeSolids", integer(solides.length))] : []),
    // Solides exacts (lot F2) : leur brep n'est pas traduit en IFC par Studio ; ils sont comptés, jamais omis en silence.
    ...(doc.exacts?.length ? [prop("ExactSolidsNotExported", integer(doc.exacts.length))] : []),
    // Surfaces libres NURBS (X.1-05) : non traduites en IFC par Studio ; comptées, jamais omises en silence.
    ...(doc.surfaces?.length ? [prop("FreeSurfacesNotExported", integer(doc.surfaces.length))] : []),
    ...(locaux.nombre ? [prop("Spaces", integer(locaux.nombre)), prop("SpacesWithoutVolume", integer(locaux.sansVolume))] : []),
    ...(ouvrages.length ? [prop("SourceElements", integer(ouvrages.length))] : []),
    ...((doc.subdivisions?.length ?? 0) > ouvrages.length ? [prop("SubdivisionSurfacesNotExported", integer(doc.subdivisions!.length - ouvrages.length))] : []),
    ...(summary.annotations !== undefined ? [prop("AnnotationsNotExported", integer(summary.annotations))] : []),
    ...(summary.architecture ? [
      prop("ArchitecturalWalls", integer(summary.architecture.walls)), prop("Openings", integer(summary.architecture.openings)),
      prop("DeclaredDoors", integer(summary.architecture.doors)), prop("DeclaredWindows", integer(summary.architecture.windows)),
      ...(summary.architecture.ladders !== undefined ? [prop("ArchitecturalLadders", integer(summary.architecture.ladders))] : []),
      ...(summary.architecture.columns !== undefined ? [prop("StructuralColumns", integer(summary.architecture.columns))] : []),
      ...(summary.architecture.beams !== undefined ? [prop("StructuralBeams", integer(summary.architecture.beams))] : []),
      ...(summary.architecture.slabs !== undefined ? [prop("StructuralSlabs", integer(summary.architecture.slabs))] : []),
    ] : []),
    ...(summary.storeys !== undefined ? [prop("DeclaredLevels", integer(summary.storeys))] : []),
    ...(summary.components ? [prop("ComponentTypes", integer(summary.components.types)), prop("ComponentOccurrences", integer(summary.components.occurrences))] : []),
    ...(summary.proprietes ? [
      prop("DeclaredPropertiesExported", integer(summary.proprietes.exported)),
      prop("DeclaredPropertiesNotEvaluated", integer(summary.proprietes.notEvaluated)),
    ] : []),
  ]);

  const header = [
    "ISO-10303-21;",
    "HEADER;",
    "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');",
    `FILE_NAME(${studioStepString(`studio_${doc.id}${revisionId ? `_${revisionId}` : ""}.ifc`)},${studioStepString(timestamp)},(''),(''),${studioStepString("Fadi — Studio (atelier-model, écriture directe)")},'Fadi','');`,
    `FILE_SCHEMA(('${STUDIO_IFC_SCHEMA}'));`,
    "ENDSEC;",
    "DATA;",
  ];
  const guidOccurrences = new Map<string, number>();
  if (indexBcf) for (const ligne of s.lines) {
    const guid = /^#\d+=IFC[A-Z]+\('([0-3][0-9A-Za-z_$]{21})',/.exec(ligne)?.[1];
    if (guid) guidOccurrences.set(guid, (guidOccurrences.get(guid) ?? 0) + 1);
  }
  const produits = new Map<string, string>();
  if (indexBcf) for (const [id, n] of [...entites, ...entitesSolides]) {
    const guid = /^#\d+=IFC[A-Z]+\('([0-3][0-9A-Za-z_$]{21})',/.exec(s.lines[n - 1] ?? "")?.[1];
    if (guid && guidOccurrences.get(guid) === 1) produits.set(id, guid);
  }
  return { content: [...header, ...s.lines, "ENDSEC;", "END-ISO-10303-21;", ""].join("\n"), summary, produits };
}
