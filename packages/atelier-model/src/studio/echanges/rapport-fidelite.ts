import { studioDxfLayerNames } from "../export.js";
import { STUDIO_DEFAULT_LAYER_ID } from "../noyau/limites.js";
import { validateStudioDocument } from "../composition/document.js";
import type { StudioDocument } from "../composition/types.js";
import type { StudioLocalSource } from "../architecture/locaux-source.js";
import type { StudioPoteauSource } from "../architecture/poteaux-source.js";
import type { StudioAnnotation, StudioShape } from "../objets/formes.js";
import type { StudioDimension } from "../objets/cote.js";
import type { StudioSolid } from "../objets-3d/solides.js";
import type { StudioSolideExact } from "../objets-3d/exacts.js";
import type { StudioSurfaceLibre } from "../objets-3d/surfaces-libres.js";
import type { StudioSurfaceSubdivision } from "../objets-3d/subdivisions.js";
import { studioSurfaceLocal } from "../locaux-importes.js";
import { STUDIO_CLASSES_OUVRAGE_IFC } from "../objets-3d/ifc.js";
import type { StudioCoteFace } from "../objets-3d/cotes-faces.js";
import type { StudioArchitectureItem } from "../architecture/types.js";
import type { StudioPropriete } from "../exigences/proprietes.js";
import type { StudioElementVisualisation } from "../scenes/scenes.js";
import type { StudioNonNatif } from "../non-natifs/non-natifs.js";
import type { StudioGraphisme } from "../graphismes/graphismes.js";
import type { StudioSourceExterne } from "../sources/sources.js";
import type { StudioNiveau } from "../batiment/niveaux.js";
import type { StudioComposant, StudioOccurrence } from "../batiment/composants.js";
import type { StudioDefinitionBloc, StudioInsertionBloc } from "../blocs/blocs.js";
import type { StudioContrainte } from "../contraintes/contraintes.js";

/**
 * Rapport de fidélité d'un export Studio (E.6-03) : pour un document et un format (SVG, DXF, IFC), ce qui est exporté
 * **exactement**, ce qui est **approché** (arcs discrétisés en IFC, cotes éclatées en DXF, texte échappé, extrusion non
 * portée en 2D…) et ce qui n'est **pas couvert** (annotations hors IFC, solides hors SVG / DXF, objets non extrudés en
 * IFC), compté par type et par raison, avec le traitement des calques masqués et des noms de calque réécrits.
 *
 * Source unique : la table `STUDIO_CAPACITES_EXPORT` décrit, pour chaque type d'élément du document et chaque format, le
 * sort de l'élément ; elle suit les écrivains (`export.ts`, `ifc.ts`, `objets/<type>.ts`). Un test exige une entrée pour
 * chaque type du schéma du document (`STUDIO_DOCUMENT_SCHEMA`) : un type ajouté sans entrée fait échouer la recette. Une
 * liste du document qu'aucune catégorie ne connaît est comptée « non couverte » (`type-sans-capacite`), jamais omise.
 * Pur et déterministe ; aucune donnée n'est inventée : le rapport ne fait que lire le document et la table.
 */

export const STUDIO_RAPPORT_FIDELITE_SCHEMA = "studio-rapport-fidelite/1" as const;
export const STUDIO_FORMATS_ECHANGE = Object.freeze(["svg", "dxf", "ifc"] as const);
export type StudioFormatEchange = (typeof STUDIO_FORMATS_ECHANGE)[number];

export type StudioStatutFidelite = "exact" | "approche" | "non-couvert";
export const STUDIO_STATUTS_FIDELITE: readonly StudioStatutFidelite[] = Object.freeze(["exact", "approche", "non-couvert"] as const);

/** Raisons (codes stables ; libellés affichés par l'interface, traduits par son dictionnaire). */
export const STUDIO_RAISONS_FIDELITE = Object.freeze([
  // Exact
  "trace-exact", "arcs-exacts", "renflements-exacts", "cote-tracee", "texte-exact", "extrusion-exacte", "profil-exact", "ouverture-evidee",
  // Exact, en surface : ligne ou polyligne ouverte droite extrudée sans épaisseur → `IfcTriangulatedFaceSet` ouvert
  // (aucun solide extrudé n'est écrit).
  "surface-exacte",
  // Approché
  "extrusion-non-portee", "arcs-discretises", "cote-eclatee", "texte-police-generique", "texte-ascii-echappe", "texte-remplace", "texte-tronque",
  "ouverture-en-lacune",
  // Non couvert
  "non-extrude", "cote-hors-ifc", "annotation-hors-ifc", "solide-hors-2d", "visualisation-hors-export", "type-sans-capacite",
  // Élément non natif (lot F3) : conservé tel que l’import l’a lu, écrit dans aucun format.
  "non-natif-hors-export",
  "poteau-source-hors-export",
  "local-source-hors-export",
  // Propriétés BIM déclarées (E.1-01) : jeu de projet `Fadi_ProprietesDeclarees` en IFC ; ni SVG ni DXF ; une propriété
  // sans valeur (« non évaluée ») n'est écrite nulle part.
  "propriete-non-exportee", "propriete-en-pset", "propriete-non-evaluee",
  // Solides exacts (lot F2) : leur brep n'est traduit dans aucun format d'échange de Studio (compté, jamais omis).
  "solide-exact-hors-ifc",
  // Surfaces libres NURBS (X.1-05) : nappe 3D, écrite dans aucun format de dessin ni en IFC (OBJ et, épaissie, STEP).
  "surface-libre-hors-export",
  // Surfaces de subdivision (X.1-05) : maillage 3D, dans aucun format de dessin ni en IFC (OBJ / STL maillés).
  "surface-subdivision-hors-export",
  // Ouvrages (IP-4a) : volume exact dans la classe IFC déclarée ; classe sans écriture ici : objet générique, classe gardée
  // en propriété.
  "ouvrage-en-classe", "ouvrage-en-generique",
  // Locaux (IP-4b) : `IfcSpace` ; sans hauteur ou de surface indéfinie, son emprise au sol seulement.
  "local-en-espace", "local-sans-volume",
  // Graphismes (EX-055) : spline découpée en DXF R12 (pas de courbe de Bézier), transparence non portée en DXF R12,
  // graphismes absents de l'IFC (dessin 2D seulement).
  "spline-decoupee", "transparence-non-portee", "graphisme-hors-ifc",
  // Sources importées (EX-014) : leur provenance s'exporte à part (`studio-provenance/1`), jamais dans le dessin.
  "provenance-hors-dessin",
  // Bâtiment (lot W3-B) : niveau → `IfcBuildingStorey` (nom et cote) en IFC, absent du dessin 2D ; définition de
  // composant → `IfcBuildingElementProxyType` à représentation partagée ; occurrence → `IfcMappedItem` de cette
  // représentation (aucune géométrie recopiée).
  "niveau-en-etage", "niveau-hors-2d", "type-partage", "occurrence-partagee",
  // Blocs (X.1-01) : définition en BLOCK et insertion en INSERT (DXF), insertion développée en SVG (la définition n'y
  // est pas réutilisable : chaque insertion porte ses formes, `data-bloc` garde le lien) ; aucun bloc en IFC.
  "bloc-en-block", "insertion-en-insert", "insertion-developpee", "bloc-developpe", "bloc-hors-ifc",
  // Contraintes géométriques (X.1-01) : relations du modèle, écrites dans aucun format (la géométrie résolue l'est).
  "contrainte-hors-export",
] as const);
export type StudioRaisonFidelite = (typeof STUDIO_RAISONS_FIDELITE)[number];

/** Catégorie = liste du document qui porte l'élément. */
/** Liste du document de chaque catégorie connue (clé de `StudioDocument`). */
export type StudioCategorieEchange = "objets" | "cotes" | "annotations" | "solides" | "exacts" | "surfaces" | "subdivisions" | "cotesFaces" | "architecture" | "poteauxSource" | "locauxSource" | "proprietes" | "scenes" | "nonNatifs" | "graphismes" | "sources" | "blocs" | "insertions" | "contraintes" | "niveaux" | "composants" | "occurrences" | "inconnue";
/** Liste du document de chaque catégorie connue (clé de `StudioDocument`). */
export const STUDIO_LISTES_ECHANGE = Object.freeze({ objets: "objects", cotes: "dimensions", annotations: "annotations", solides: "solides", exacts: "exacts", surfaces: "surfaces", subdivisions: "subdivisions", cotesFaces: "cotesFaces", architecture: "architecture", poteauxSource: "poteauxSource", locauxSource: "locauxSource", proprietes: "proprietes", scenes: "scenes", nonNatifs: "nonNatifs", graphismes: "graphismes", sources: "sources", blocs: "blocs", insertions: "insertions", contraintes: "contraintes", niveaux: "niveaux", composants: "composants", occurrences: "occurrences" } as const);

export interface StudioJugementFidelite { statut: StudioStatutFidelite; raison: StudioRaisonFidelite }
type Juge<T> = (item: T) => StudioJugementFidelite;
type ParFormat<T> = { readonly [F in StudioFormatEchange]: Juge<T> };

const exact = (raison: StudioRaisonFidelite): StudioJugementFidelite => ({ statut: "exact", raison });
const approche = (raison: StudioRaisonFidelite): StudioJugementFidelite => ({ statut: "approche", raison });
const nonCouvert = (raison: StudioRaisonFidelite): StudioJugementFidelite => ({ statut: "non-couvert", raison });

/** SVG / DXF : le tracé 2D est exact ; une extrusion déclarée n'y est pas portée (2D seulement). */
const trace2d = (raison: StudioRaisonFidelite) => (o: StudioShape): StudioJugementFidelite => (o.extrusion ? approche("extrusion-non-portee") : exact(raison));
/** IFC : seul un objet extrudé devient un élément 3D. */
const ifc3d = (siExtrude: (o: StudioShape) => StudioJugementFidelite) => (o: StudioShape): StudioJugementFidelite => (o.extrusion ? siExtrude(o) : nonCouvert("non-extrude"));
const aRenflement = (o: { bulges?: readonly number[] }): boolean => (o.bulges ?? []).some((b) => b !== 0);

/**
 * Texte DXF (R12, ASCII strict, `dxfText`) : hors ASCII échappé en `\U+XXXX`, hors plan multilingue de base remplacé par
 * « ? », 250 caractères au plus après échappement.
 */
function texteDxf(content: string): StudioJugementFidelite {
  let longueur = 0, horsAscii = false, remplace = false;
  for (const ch of content) {
    const code = ch.codePointAt(0)!;
    if (code < 0x80) longueur += 1;
    else if (code <= 0xffff) { longueur += 7; horsAscii = true; }
    else { longueur += 1; remplace = true; }
  }
  if (longueur > 250) return approche("texte-tronque");
  if (remplace) return approche("texte-remplace");
  return horsAscii ? approche("texte-ascii-echappe") : exact("texte-exact");
}

/**
 * Table des capacités d'export, par catégorie, type et format. Elle décrit les écrivains actuels :
 * - SVG : lignes, rectangles, cercles exacts ; arcs et renflements en arcs elliptiques exacts (`<path>`) ; cotes tracées
 *   (ligne, attaches, valeur) ; texte en police générique (`sans-serif`, corps = hauteur) ; solides libres absents ;
 * - DXF R12 : LINE, POLYLINE fermée, CIRCLE, ARC exacts, renflements en code 42 ; cotes éclatées en LINE + TEXT (non
 *   associatives, hauteur du texte = réglage d'export) ; TEXT à la hauteur saisie, ASCII échappé ; solides absents ;
 * - IFC : objets extrudés seulement (non extrudés : non couverts) ; ligne avec épaisseur, rectangle et polyligne fermée
 *   en extrusion exacte ; ligne sans épaisseur et polyligne ouverte droite en surface verticale exacte
 *   (`IfcTriangulatedFaceSet`, aucun solide extrudé) ; cercle en profil exact ; arcs et renflements
 *   discrétisés (`STUDIO_SEGMENTS_PAR_TOUR`) ; cotes et annotations non écrites ; solides libres en profils exacts ;
 * - architecture (A.4) : mur en SVG / DXF tracé en plan (contour, lacunes aux ouvertures) sans sa hauteur ni sa base
 *   (approché, comme une extrusion déclarée), extrusion exacte en IFC
 *   (`IfcWall`) ; ouverture en SVG / DXF : simple lacune du mur quelle que soit son allège (approchée), en IFC :
 *   `IfcOpeningElement` + `IfcRelVoidsElement` exacts (`IfcDoor` / `IfcWindow` seulement si le type est déclaré) ;
 * - propriétés déclarées (E.1-01) : `IfcPropertySingleValue` d'un jeu de projet `Fadi_ProprietesDeclarees` en IFC,
 *   exactes (valeur, unité et source déclarées, `exigences/ifc.ts`) quand elles ont une valeur ; sans valeur : non
 *   couvertes (`propriete-non-evaluee`) ; SVG et DXF ne les portent pas ;
 * - visualisation (lot E.5) : scènes et apparences d'affichage ne sont écrites dans aucun format (réglages de vue, pas
 *   des données du modèle) : non couvertes ;
 * - éléments non natifs (lot F3) : conservés tels que l’import les a lus, écrits dans aucun format : non couverts.
 */
export const STUDIO_CAPACITES_EXPORT: {
  readonly objets: { readonly [K in StudioShape["type"]]: ParFormat<Extract<StudioShape, { type: K }>> };
  readonly cotes: { readonly dimension: ParFormat<StudioDimension> };
  readonly annotations: { readonly [K in StudioAnnotation["type"]]: ParFormat<Extract<StudioAnnotation, { type: K }>> };
  readonly solides: { readonly [K in StudioSolid["type"]]: ParFormat<Extract<StudioSolid, { type: K }>> };
  /** Solides exacts (lot F2) : résultat du noyau exact (brep), absent des trois formats. */
  readonly exacts: { readonly exact: ParFormat<StudioSolideExact> };
  /** Surfaces libres NURBS (X.1-05) : absentes des trois formats (OBJ les écrit, STEP les écrit une fois épaissies). */
  readonly surfaces: { readonly "surface-libre": ParFormat<StudioSurfaceLibre> };
  /** Surfaces de subdivision (X.1-05) : absentes des trois formats (OBJ et STL maillés). */
  readonly subdivisions: { readonly "surface-subdivision": ParFormat<StudioSurfaceSubdivision> };
  /** Cotes de faces 3D (lot G2, INV-013) : annotations du modèle 3D, écrites dans aucun format de dessin ni en IFC. */
  readonly cotesFaces: { readonly "face-dimension": ParFormat<StudioCoteFace> };
  readonly architecture: { readonly [K in StudioArchitectureItem["type"]]: ParFormat<Extract<StudioArchitectureItem, { type: K }>> };
  readonly poteauxSource: { readonly "poteau-source": ParFormat<StudioPoteauSource> };
  readonly locauxSource: { readonly "local-source": ParFormat<StudioLocalSource> };
  /** Propriétés déclarées (E.1-01) : sans discriminant de type, un seul type « propriete ». */
  readonly proprietes: { readonly propriete: ParFormat<StudioPropriete> };
  readonly scenes: { readonly [K in StudioElementVisualisation["type"]]: ParFormat<Extract<StudioElementVisualisation, { type: K }>> };
  readonly nonNatifs: { readonly "non-native": ParFormat<StudioNonNatif> };
  /** Graphismes (EX-055) : splines, hachures, symboles et leur transparence ; dessin 2D seulement. */
  readonly graphismes: { readonly [K in StudioGraphisme["type"]]: ParFormat<Extract<StudioGraphisme, { type: K }>> };
  /** Sources importées (EX-014) : provenance exportée à part, dans aucun format de dessin. */
  readonly sources: { readonly source: ParFormat<StudioSourceExterne> };
  /** Niveaux (lot W3-B) : sans discriminant de type, un seul type « niveau ». */
  readonly niveaux: { readonly niveau: ParFormat<StudioNiveau> };
  /** Définitions de composants 3D (lot W3-B) : un seul type « composant ». */
  readonly composants: { readonly composant: ParFormat<StudioComposant> };
  readonly occurrences: { readonly occurrence: ParFormat<StudioOccurrence> };
  /** Définitions de blocs (X.1-01). */
  readonly blocs: { readonly bloc: ParFormat<StudioDefinitionBloc> };
  /** Insertions de blocs (X.1-01). */
  readonly insertions: { readonly insertion: ParFormat<StudioInsertionBloc> };
  /** Contraintes géométriques (X.1-01) : sans discriminant d'élément, un seul type « contrainte ». */
  readonly contraintes: { readonly contrainte: ParFormat<StudioContrainte> };
} = Object.freeze({
  objets: {
    line: { svg: trace2d("trace-exact"), dxf: trace2d("trace-exact"), ifc: ifc3d((o) => exact(o.extrusion && "thickness" in o.extrusion && o.extrusion.thickness !== undefined ? "extrusion-exacte" : "surface-exacte")) },
    rectangle: { svg: trace2d("trace-exact"), dxf: trace2d("trace-exact"), ifc: ifc3d(() => exact("extrusion-exacte")) },
    circle: { svg: trace2d("trace-exact"), dxf: trace2d("trace-exact"), ifc: ifc3d(() => exact("profil-exact")) },
    arc: { svg: trace2d("arcs-exacts"), dxf: trace2d("arcs-exacts"), ifc: ifc3d(() => approche("arcs-discretises")) },
    polyline: {
      svg: (o) => trace2d(aRenflement(o) ? "arcs-exacts" : "trace-exact")(o),
      dxf: (o) => trace2d(aRenflement(o) ? "renflements-exacts" : "trace-exact")(o),
      ifc: (o) => (o.local && !o.extrusion ? (o.local.hauteur !== null && studioSurfaceLocal(o) !== null ? exact("local-en-espace") : approche("local-sans-volume")) : ifc3d(() => (aRenflement(o) ? approche("arcs-discretises") : exact(o.closed ? "extrusion-exacte" : "surface-exacte")))(o)),
    },
  },
  cotes: {
    dimension: { svg: () => exact("cote-tracee"), dxf: () => approche("cote-eclatee"), ifc: () => nonCouvert("cote-hors-ifc") },
  },
  annotations: {
    "angular-dimension": { svg: () => exact("cote-tracee"), dxf: () => approche("cote-eclatee"), ifc: () => nonCouvert("annotation-hors-ifc") },
    text: { svg: () => approche("texte-police-generique"), dxf: (t) => texteDxf(t.content), ifc: () => nonCouvert("annotation-hors-ifc") },
  },
  solides: {
    box: { svg: () => nonCouvert("solide-hors-2d"), dxf: () => nonCouvert("solide-hors-2d"), ifc: () => exact("profil-exact") },
    prism: { svg: () => nonCouvert("solide-hors-2d"), dxf: () => nonCouvert("solide-hors-2d"), ifc: () => exact("profil-exact") },
  },
  exacts: {
    exact: { svg: () => nonCouvert("solide-hors-2d"), dxf: () => nonCouvert("solide-hors-2d"), ifc: () => nonCouvert("solide-exact-hors-ifc") },
  },
  surfaces: {
    "surface-libre": { svg: () => nonCouvert("surface-libre-hors-export"), dxf: () => nonCouvert("surface-libre-hors-export"), ifc: () => nonCouvert("surface-libre-hors-export") },
  },
  subdivisions: {
    "surface-subdivision": { svg: () => nonCouvert("surface-subdivision-hors-export"), dxf: () => nonCouvert("surface-subdivision-hors-export"), ifc: (s) => (!s.ouvrage ? nonCouvert("surface-subdivision-hors-export") : s.ouvrage.classe === null || STUDIO_CLASSES_OUVRAGE_IFC.has(s.ouvrage.classe) ? exact("ouvrage-en-classe") : approche("ouvrage-en-generique")) },
  },
  cotesFaces: {
    "face-dimension": { svg: () => nonCouvert("solide-hors-2d"), dxf: () => nonCouvert("solide-hors-2d"), ifc: () => nonCouvert("cote-hors-ifc") },
  },
  architecture: {
    wall: { svg: () => approche("extrusion-non-portee"), dxf: () => approche("extrusion-non-portee"), ifc: () => exact("extrusion-exacte") },
    opening: { svg: () => approche("ouverture-en-lacune"), dxf: () => approche("ouverture-en-lacune"), ifc: () => exact("ouverture-evidee") },
    // EX-027 (lot G2) : échelle d'accès — plan (montants et échelons) sans hauteur en SVG / DXF ; IFC : IfcStair LADDER, montants et échelons extrudés exacts.
    ladder: { svg: () => approche("extrusion-non-portee"), dxf: () => approche("extrusion-non-portee"), ifc: () => exact("extrusion-exacte") },
    // Lot W3-B : poteau, poutre, dalle — emprise en plan sans hauteur en SVG / DXF ; IFC : IfcColumn / IfcBeam / IfcSlab extrudés exacts.
    column: { svg: () => approche("extrusion-non-portee"), dxf: () => approche("extrusion-non-portee"), ifc: () => exact("extrusion-exacte") },
    beam: { svg: () => approche("extrusion-non-portee"), dxf: () => approche("extrusion-non-portee"), ifc: () => exact("extrusion-exacte") },
    slab: { svg: () => approche("extrusion-non-portee"), dxf: () => approche("extrusion-non-portee"), ifc: () => exact("extrusion-exacte") },
  },
  poteauxSource: {
    "poteau-source": { svg: () => nonCouvert("poteau-source-hors-export"), dxf: () => nonCouvert("poteau-source-hors-export"), ifc: () => nonCouvert("poteau-source-hors-export") },
  },
  // Espaces déclarés, sans contour : aucun format ne peut les tracer, et aucun IfcSpace sans géométrie n'est écrit.
  locauxSource: {
    "local-source": { svg: () => nonCouvert("local-source-hors-export"), dxf: () => nonCouvert("local-source-hors-export"), ifc: () => nonCouvert("local-source-hors-export") },
  },
  // Propriétés déclarées : ni le SVG ni le DXF ne les portent ; l'IFC écrit celles qui ont une valeur.
  proprietes: {
    propriete: {
      svg: () => nonCouvert("propriete-non-exportee"), dxf: () => nonCouvert("propriete-non-exportee"),
      ifc: (p) => (p.valeur === undefined ? nonCouvert("propriete-non-evaluee") : exact("propriete-en-pset")),
    },
  },
  scenes: {
    scene: { svg: () => nonCouvert("visualisation-hors-export"), dxf: () => nonCouvert("visualisation-hors-export"), ifc: () => nonCouvert("visualisation-hors-export") },
    appearance: { svg: () => nonCouvert("visualisation-hors-export"), dxf: () => nonCouvert("visualisation-hors-export"), ifc: () => nonCouvert("visualisation-hors-export") },
  },
  nonNatifs: {
    "non-native": { svg: () => nonCouvert("non-natif-hors-export"), dxf: () => nonCouvert("non-natif-hors-export"), ifc: () => nonCouvert("non-natif-hors-export") },
  },
  // Graphismes (EX-055) : SVG exact (courbes de Bézier `C`, traits de hachure, symboles, `opacity`) ; DXF R12 sans
  // courbe de Bézier ni transparence ; aucun en IFC.
  graphismes: {
    spline: { svg: () => exact("trace-exact"), dxf: () => approche("spline-decoupee"), ifc: () => nonCouvert("graphisme-hors-ifc") },
    hachure: { svg: () => exact("trace-exact"), dxf: (g) => (g.opacite === undefined ? exact("trace-exact") : approche("transparence-non-portee")), ifc: () => nonCouvert("graphisme-hors-ifc") },
    symbole: { svg: () => exact("trace-exact"), dxf: (g) => (g.opacite === undefined ? exact("trace-exact") : approche("transparence-non-portee")), ifc: () => nonCouvert("graphisme-hors-ifc") },
  },
  sources: {
    source: { svg: () => nonCouvert("provenance-hors-dessin"), dxf: () => nonCouvert("provenance-hors-dessin"), ifc: () => nonCouvert("provenance-hors-dessin") },
  },
  // Lot W3-B : niveaux en IfcBuildingStorey ; composants et occurrences, 3D seulement, en représentation partagée IFC.
  niveaux: {
    niveau: { svg: () => nonCouvert("niveau-hors-2d"), dxf: () => nonCouvert("niveau-hors-2d"), ifc: () => exact("niveau-en-etage") },
  },
  composants: {
    composant: { svg: () => nonCouvert("solide-hors-2d"), dxf: () => nonCouvert("solide-hors-2d"), ifc: () => exact("type-partage") },
  },
  occurrences: {
    occurrence: { svg: () => nonCouvert("solide-hors-2d"), dxf: () => nonCouvert("solide-hors-2d"), ifc: () => exact("occurrence-partagee") },
  },
  blocs: {
    bloc: { svg: () => approche("bloc-developpe"), dxf: () => exact("bloc-en-block"), ifc: () => nonCouvert("bloc-hors-ifc") },
  },
  insertions: {
    insertion: { svg: () => exact("insertion-developpee"), dxf: () => exact("insertion-en-insert"), ifc: () => nonCouvert("bloc-hors-ifc") },
  },
  contraintes: {
    contrainte: { svg: () => nonCouvert("contrainte-hors-export"), dxf: () => nonCouvert("contrainte-hors-export"), ifc: () => nonCouvert("contrainte-hors-export") },
  },
});

/** Une ligne du rapport : les éléments d'un même type, d'un même sort et d'une même raison. */
export interface StudioLigneFidelite {
  categorie: StudioCategorieEchange;
  type: string;
  statut: StudioStatutFidelite;
  raison: StudioRaisonFidelite;
  nombre: number;
  /** Identifiants Studio des éléments, dans l'ordre du document. */
  ids: string[];
}

/** Traitement des calques masqués par le format. */
export type StudioTraitementCalquesMasques = "contenu-masque" | "calque-eteint";

/**
 * Unités et repères d'un export (EX-080) : repère source du document (`local-2d`, et `local-3d` dérivé par extrusion
 * pour l'IFC), repère cible du fichier et conversion appliquée, déclarés pour chaque format — jamais implicites.
 */
export interface StudioReperesExport {
  source: { repere: "local-2d"; unite: "m"; derive3d?: "local-3d" };
  cible: { repere: string; unite: "m"; declaration: string };
  conversion: string;
  georeferencement: "aucun";
}
export const STUDIO_REPERES_EXPORT: Readonly<Record<StudioFormatEchange, StudioReperesExport>> = Object.freeze({
  svg: { source: { repere: "local-2d", unite: "m" }, cible: { repere: "svg-utilisateur", unite: "m", declaration: "viewBox en mètres (1 unité utilisateur = 1 m)" }, conversion: "(x, y) → (x, −y) : axe y retourné, aucune mise à l'échelle", georeferencement: "aucun" },
  dxf: { source: { repere: "local-2d", unite: "m" }, cible: { repere: "dxf-wcs", unite: "m", declaration: "$INSUNITS = 6 (mètre)" }, conversion: "(x, y) → (x, y, 0) : identité, aucune translation ni rotation", georeferencement: "aucun" },
  ifc: { source: { repere: "local-2d", unite: "m", derive3d: "local-3d" }, cible: { repere: "ifc-projet", unite: "m", declaration: "IfcUnitAssignment SI (mètre), IfcLocalPlacement relatif au niveau z = 0" }, conversion: "(x, y) → (x, y, z) : z de l'extrusion déclarée, aucune translation ni rotation", georeferencement: "aucun" },
});

export interface StudioRapportFidelite {
  schema: typeof STUDIO_RAPPORT_FIDELITE_SCHEMA;
  format: StudioFormatEchange;
  documentId: string;
  /** Unités et repères source / cible de l'export (EX-080). */
  reperes: StudioReperesExport;
  totaux: { elements: number; exact: number; approche: number; nonCouvert: number };
  lignes: StudioLigneFidelite[];
  calques: {
    /** Calques du document (le calque implicite non matérialisé n'est pas compté). */
    total: number;
    masques: number;
    verrouilles: number;
    /** Éléments (toutes catégories) posés sur un calque masqué. */
    elementsSurCalquesMasques: number;
    /**
     * SVG : contenu conservé sous `display="none"`, hors du cadrage ; DXF : calque éteint (couleur négative) ; IFC :
     * `IfcPresentationLayerWithStyle` éteint (`LayerOn = .F.`), éléments exportés.
     */
    traitementMasques: StudioTraitementCalquesMasques;
    /** Noms de calque réécrits par le format (DXF R12 : ASCII, 31 caractères, suffixes de collision). */
    renommes: { id: string; nom: string; nomExporte: string }[];
  };
}

const TRAITEMENT_MASQUES: Readonly<Record<StudioFormatEchange, StudioTraitementCalquesMasques>> = Object.freeze({ svg: "contenu-masque", dxf: "calque-eteint", ifc: "calque-eteint" });
const CLES_CONNUES = new Set<string>(["id", "schemaVersion", "units", "frame", "layers", ...Object.values(STUDIO_LISTES_ECHANGE)]);

/** Rapport de fidélité de l'export `format` du document (validé d'abord, comme l'export lui-même). */
export function studioRapportFidelite(input: StudioDocument, format: StudioFormatEchange): StudioRapportFidelite {
  if (!(STUDIO_FORMATS_ECHANGE as readonly string[]).includes(format)) throw new RangeError(`format d'échange inconnu : ${String(format)}`);
  const doc = validateStudioDocument(input);
  const groupes = new Map<string, StudioLigneFidelite>();
  const poser = (categorie: StudioCategorieEchange, type: string, j: StudioJugementFidelite, id: string) => {
    const cle = `${categorie}|${type}|${j.statut}|${j.raison}`;
    const g = groupes.get(cle);
    if (g) { g.nombre++; g.ids.push(id); } else groupes.set(cle, { categorie, type, ...j, nombre: 1, ids: [id] });
  };
  const masques = new Set((doc.layers ?? []).filter((l) => !l.visible).map((l) => l.id));
  let surMasques = 0;
  const compterCalque = (o: { layerId?: string }) => { if (masques.has(o.layerId ?? STUDIO_DEFAULT_LAYER_ID)) surMasques++; };
  const juger = <T>(table: Record<string, ParFormat<T>>, o: T & { type: string }): StudioJugementFidelite | null => {
    const entree = Object.hasOwn(table, o.type) ? table[o.type] : undefined;
    return entree ? entree[format](o) : null;
  };
  const parcourir = <T extends { id: string; type: string; layerId?: string }>(categorie: Exclude<StudioCategorieEchange, "inconnue">, items: readonly T[] | undefined) => {
    for (const o of items ?? []) {
      compterCalque(o);
      const j = juger(STUDIO_CAPACITES_EXPORT[categorie] as unknown as Record<string, ParFormat<T>>, o);
      poser(categorie, o.type, j ?? nonCouvert("type-sans-capacite"), o.id);
    }
  };
  parcourir("objets", doc.objects);
  parcourir("cotes", doc.dimensions);
  parcourir("annotations", doc.annotations);
  parcourir("solides", doc.solides);
  parcourir("exacts", doc.exacts);
  parcourir("surfaces", doc.surfaces);
  parcourir("subdivisions", doc.subdivisions);
  // Cotes de faces 3D (lot G2) : comptées sur leur calque, écrites dans aucun format.
  parcourir("cotesFaces", doc.cotesFaces);
  // Une ouverture n'a pas de calque propre : elle suit celui de son mur hôte.
  const avecCalque = (layerId: string | undefined): { layerId?: string } => (layerId === undefined ? {} : { layerId });
  const calqueMur = new Map((doc.architecture ?? []).filter((e) => e.type === "wall").map((m) => [m.id, (m as { layerId?: string }).layerId]));
  parcourir("architecture", (doc.architecture ?? []).map((e) => (e.type === "opening" ? { ...e, ...avecCalque(calqueMur.get(e.hostId)) } : e)));
  // Implantations P.118 : données de source, sans calque.
  for (const p of doc.poteauxSource ?? []) {
    poser("poteauxSource", "poteau-source", STUDIO_CAPACITES_EXPORT.poteauxSource["poteau-source"][format](p), p.id);
  }
  for (const l of doc.locauxSource ?? []) {
    poser("locauxSource", "local-source", STUDIO_CAPACITES_EXPORT.locauxSource["local-source"][format](l), l.id);
  }
  // Propriétés déclarées : identifiées par « cible#nom » ; elles n'ont pas de calque propre (non comptées sur les calques).
  for (const p of doc.proprietes ?? []) poser("proprietes", "propriete", STUDIO_CAPACITES_EXPORT.proprietes.propriete[format](p), `${p.cibleId}#${p.nom}`);
  // Scènes et apparences : sans calque propre (une apparence de calque ne pose rien sur ce calque).
  for (const s of doc.scenes ?? []) poser("scenes", s.type, STUDIO_CAPACITES_EXPORT.scenes[s.type][format](s as never), s.id);
  // Éléments non natifs (lot F3) : jamais exportés ; comptés sur leur calque.
  parcourir("nonNatifs", doc.nonNatifs);
  // Graphismes (EX-055) : comptés sur leur calque.
  parcourir("graphismes", doc.graphismes);
  // Sources importées (EX-014) : sans calque.
  for (const s of doc.sources ?? []) poser("sources", "source", STUDIO_CAPACITES_EXPORT.sources.source[format](s), s.id);
  // Bâtiment (lot W3-B) : niveaux et définitions sans calque ; occurrences comptées sur leur calque.
  for (const n of doc.niveaux ?? []) poser("niveaux", "niveau", STUDIO_CAPACITES_EXPORT.niveaux.niveau[format](n), n.id);
  for (const c of doc.composants ?? []) poser("composants", "composant", STUDIO_CAPACITES_EXPORT.composants.composant[format](c), c.id);
  parcourir("occurrences", doc.occurrences);
  // Blocs (X.1-01) : définitions sans calque, insertions sur le leur ; contraintes sans calque.
  for (const b of doc.blocs ?? []) poser("blocs", "bloc", STUDIO_CAPACITES_EXPORT.blocs.bloc[format](b), b.id);
  parcourir("insertions", doc.insertions);
  for (const c of doc.contraintes ?? []) poser("contraintes", "contrainte", STUDIO_CAPACITES_EXPORT.contraintes.contrainte[format](c), c.id);
  // Liste du document qu'aucune catégorie ne connaît : comptée non couverte, jamais omise.
  for (const [cle, valeur] of Object.entries(doc as unknown as Record<string, unknown>)) {
    if (CLES_CONNUES.has(cle) || !Array.isArray(valeur)) continue;
    valeur.forEach((v, i) => {
      const o = (v ?? {}) as { id?: unknown; type?: unknown; layerId?: string };
      compterCalque(o);
      poser("inconnue", `${cle}:${typeof o.type === "string" ? o.type : "?"}`, nonCouvert("type-sans-capacite"), typeof o.id === "string" ? o.id : `${cle}[${i}]`);
    });
  }
  const lignes = [...groupes.values()];
  const totaux = { elements: 0, exact: 0, approche: 0, nonCouvert: 0 };
  for (const l of lignes) {
    totaux.elements += l.nombre;
    if (l.statut === "exact") totaux.exact += l.nombre;
    else if (l.statut === "approche") totaux.approche += l.nombre;
    else totaux.nonCouvert += l.nombre;
  }
  const layers = doc.layers ?? [];
  const nomsDxf = format === "dxf" ? studioDxfLayerNames(doc) : {};
  const renommes = format === "dxf"
    ? layers.filter((l) => nomsDxf[l.id] !== undefined && nomsDxf[l.id] !== l.name).map((l) => ({ id: l.id, nom: l.name, nomExporte: nomsDxf[l.id]! }))
    : [];
  return {
    schema: STUDIO_RAPPORT_FIDELITE_SCHEMA, format, documentId: doc.id, reperes: STUDIO_REPERES_EXPORT[format], totaux, lignes,
    calques: {
      total: layers.length, masques: masques.size, verrouilles: layers.filter((l) => l.locked).length,
      elementsSurCalquesMasques: surMasques, traitementMasques: TRAITEMENT_MASQUES[format], renommes,
    },
  };
}
