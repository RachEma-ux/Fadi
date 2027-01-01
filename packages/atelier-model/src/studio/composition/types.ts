import type { StudioArc } from "../objets/arc.js";
import type { StudioCircle } from "../objets/cercle.js";
import type { StudioDimension } from "../objets/cote.js";
import type { StudioAngularDimension } from "../objets/cote-angulaire.js";
import type { StudioAnnotation, StudioItem, StudioShape } from "../objets/formes.js";
import type { StudioLine } from "../objets/ligne.js";
import type { StudioPolyline } from "../objets/polyligne.js";
import type { StudioRectangle } from "../objets/rectangle.js";
import type { StudioBox, StudioFaceSolide, StudioProfilePrism, StudioSolid } from "../objets-3d/solides.js";
import type { StudioText } from "../objets/texte.js";
import type { StudioOperationBooleenne, StudioResultatExact, StudioSolideExact } from "../objets-3d/exacts.js";
import type { StudioCoteFace } from "../objets-3d/cotes-faces.js";
import type { StudioSensEpaisseur, StudioSurfaceLibre } from "../objets-3d/surfaces-libres.js";
import type { StudioSurfaceSubdivision } from "../objets-3d/subdivisions.js";
import type { STUDIO_CONTRACT } from "../noyau/limites.js";
import type { StudioLayer, StudioPoint } from "../noyau/types.js";
import type { StudioArchitectureItem, StudioLadder, StudioOpening, StudioStructuralElement, StudioWall } from "../architecture/types.js";
import type { StudioLocalSource } from "../architecture/locaux-source.js";
import type { StudioPoteauSource } from "../architecture/poteaux-source.js";
import type { StudioNiveau } from "../batiment/niveaux.js";
import type { StudioComposant, StudioOccurrence } from "../batiment/composants.js";
import type { StudioPropriete } from "../exigences/proprietes.js";
import type { StudioApparence, StudioElementVisualisation, StudioScene } from "../scenes/scenes.js";
import type { StudioNonNatif } from "../non-natifs/non-natifs.js";
import type { StudioGraphisme } from "../graphismes/graphismes.js";
import type { StudioSystemeProjet, StudioVersionSystemeProjet } from "../reperes.js";
import type { StudioSourceExterne } from "../sources/sources.js";
import type { StudioDefinitionBloc, StudioInsertionBloc } from "../blocs/blocs.js";
import type { StudioContrainte } from "../contraintes/contraintes.js";

/**
 * Types composés du document Studio (`studio-document/1`) : le document entier et le contrat de commandes rassemblent
 * le socle (`noyau/`), les objets 2D (`objets/`), les solides (`objets-3d/`), l'architecture, les propriétés déclarées
 * (`exigences/`) et la visualisation (`scenes/`). Couche de composition : aucune de ces couches ne l'importe.
 */

export interface StudioDocument {
  id: string;
  schemaVersion: "studio-document/1";
  units: "m";
  frame: "local-2d";
  objects: StudioShape[];
  /** Absent ou vide : seul le calque implicite existe. */
  layers?: StudioLayer[];
  /** Cotes, séparées de `objects` pour qu'un lecteur V1 (lignes et rectangles) ne les interprète jamais à tort. */
  dimensions?: StudioDimension[];
  /** Solides libres (`objets-3d/`, repère `local-3d`), séparés de `objects` : un lecteur 2D ne les lit jamais à tort. */
  solides?: StudioSolid[];
  /**
   * Solides exacts (extension additive, facultative, lot F2) : résultats d'opérations booléennes calculés par le noyau
   * exact, opérandes conservés (`objets-3d/exacts.ts`) ; absent ou vide : aucun (forme canonique).
   */
  exacts?: StudioSolideExact[];
  /**
   * Surfaces libres (extension additive, facultative, X.1-05) : surfaces NURBS définies par leurs pôles, degrés et
   * poids (`objets-3d/surfaces-libres.ts`), repère `local-3d` ; absent ou vide : aucune (forme canonique).
   */
  surfaces?: StudioSurfaceLibre[];
  /**
   * Surfaces de subdivision (extension additive, facultative, X.1-05) : maillage de contrôle triangulaire et niveau de
   * Loop (`objets-3d/subdivisions.ts`), repère `local-3d` ; absent ou vide : aucune (forme canonique).
   */
  subdivisions?: StudioSurfaceSubdivision[];
  /**
   * Cotes de faces 3D (extension additive, facultative, lot G2, INV-013) : distance entre deux faces parallèles d'un
   * solide libre, référencées par leurs faces (`objets-3d/cotes-faces.ts`) ; absent ou vide : aucune (forme canonique).
   */
  cotesFaces?: StudioCoteFace[];
  /**
   * Annotations (extension additive, facultative) : cotes angulaires et textes, séparés de `objects` et `dimensions` pour
   * qu'un lecteur antérieur ne les interprète jamais à tort ; absent ou vide : aucune annotation (forme canonique).
   */
  annotations?: StudioAnnotation[];
  /**
   * Objets architecturaux (extension additive, facultative, A.4) : murs et ouvertures créés explicitement par
   * l’utilisateur (`architecture/`) ; absent ou vide : aucun (forme canonique).
   */
  architecture?: StudioArchitectureItem[];
  /** Implantations P.118 avec leur provenance indicative, hors géométrie W3-B. Absente ou vide : aucune. */
  poteauxSource?: StudioPoteauSource[];
  /** Espaces déclarés par le programme de P.118 (données de source, sans contour ni aire mesurée). */
  locauxSource?: StudioLocalSource[];
  /**
   * Propriétés BIM déclarées (extension additive, facultative, E.1-01) sur les murs, ouvertures et objets extrudés
   * (`exigences/proprietes.ts`) ; absent ou vide : aucune (forme canonique). Une valeur absente est « non évaluée ».
   */
  proprietes?: StudioPropriete[];
  /**
   * Visualisation (extension additive, facultative, lot E.5) : scènes enregistrées (repère `local-3d`) et apparences
   * d’affichage (`scenes/`) ; réglages de vue seulement, jamais lus par la géométrie, les quantités ni les exports.
   */
  scenes?: StudioElementVisualisation[];
  /**
   * Éléments non natifs (extension additive, facultative, lot F3) : entités lues à l’import sans équivalent natif,
   * conservées avec leur origine et leur raison (`non-natifs/`) ; non éditables, exclues des métrés et des exports.
   */
  nonNatifs?: StudioNonNatif[];
  /**
   * Graphismes (extension additive, facultative, EX-055) : splines, hachures et symboles, avec leur transparence
   * (`graphismes/`), séparés de `objects` pour qu'un lecteur antérieur ne les interprète jamais à tort ; dessin 2D
   * seulement (ni extrusion, ni métré, ni IFC). Absent ou vide : aucun (forme canonique).
   */
  graphismes?: StudioGraphisme[];
  /**
   * Système de projet (extension additive, facultative, EX-023) : toutes ses versions déclarées (`reperes.ts`), la
   * dernière en vigueur ; absent : non déclaré, aucune conversion vers le projet n'est supposée.
   */
  systemeProjet?: StudioSystemeProjet;
  /**
   * Sources externes (extension additive, facultative, EX-014) : provenance de chaque fichier importé directement dans
   * le dessin (`sources/`) ; absent ou vide : aucune (forme canonique).
   */
  sources?: StudioSourceExterne[];
  /**
   * Niveaux comme objets (extension additive, facultative, lot W3-B, X.1-04) : nom et cote saisis (`batiment/niveaux.ts`) ;
   * murs, échelles, éléments structurels et occurrences y sont rattachés par `niveauId`. Absent ou vide : aucun.
   */
  niveaux?: StudioNiveau[];
  /**
   * Définitions de composants 3D (extension additive, facultative, lot W3-B) : solides libres dans le repère local du
   * composant (`batiment/composants.ts`), partagés par leurs occurrences. Absent ou vide : aucune.
   */
  composants?: StudioComposant[];
  /** Occurrences de composants 3D (extension additive, facultative, lot W3-B) : définition désignée et placement. */
  occurrences?: StudioOccurrence[];
  /**
   * Blocs définis par l'utilisateur (extension additive, facultative, X.1-01) : définitions réutilisables — nom, point
   * de base, formes dans le repère du bloc (`blocs/`). Absent ou vide : aucun (forme canonique).
   */
  blocs?: StudioDefinitionBloc[];
  /**
   * Insertions de blocs (extension additive, facultative, X.1-01) : position, rotation, échelle, symétrie ; leur
   * géométrie est dérivée de la définition, jamais stockée (une redéfinition se répercute sur toutes).
   */
  insertions?: StudioInsertionBloc[];
  /**
   * Contraintes géométriques 2D (extension additive, facultative, X.1-01) : résolues explicitement, « à résoudre »
   * quand une commande les rompt (`contraintes/`). Absent ou vide : aucune.
   */
  contraintes?: StudioContrainte[];
}
export type StudioCommand =
  | { toolId: "studio.dessin.ligne"; params: StudioLine }
  | { toolId: "studio.dessin.rectangle"; params: StudioRectangle }
  | { toolId: "studio.dessin.cercle"; params: StudioCircle }
  | { toolId: "studio.dessin.arc"; params: StudioArc }
  | { toolId: "studio.dessin.polyligne"; params: StudioPolyline }
  | { toolId: "studio.dessin.decaler"; params: { id: string; newId: string; distance: number } }
  | { toolId: "studio.dessin.deplacer"; params: { id: string; dx: number; dy: number } }
  | { toolId: "studio.dessin.modifier"; params: StudioItem }
  | { toolId: "studio.dessin.cote"; params: StudioDimension }
  | { toolId: "studio.dessin.cote-angulaire"; params: StudioAngularDimension }
  | { toolId: "studio.dessin.texte"; params: StudioText }
  | { toolId: "studio.dessin.supprimer"; params: { ids: string[] } }
  | { toolId: "studio.dessin.copier"; params: { ids: string[]; dx: number; dy: number; copies: number; prefix: string } }
  | { toolId: "studio.dessin.rotation"; params: { ids: string[]; center: StudioPoint; angle: number } }
  | { toolId: "studio.dessin.symetrie"; params: { ids: string[]; axisStart: StudioPoint; axisEnd: StudioPoint; keepSource: boolean; prefix?: string } }
  | { toolId: "studio.dessin.echelle"; params: { ids: string[]; center: StudioPoint; factor: number; includeVolumes: boolean } }
  | { toolId: "studio.calque.creer"; params: StudioLayer }
  | { toolId: "studio.calque.modifier"; params: StudioLayer }
  | { toolId: "studio.objet.calque"; params: { ids: string[]; layerId: string } }
  | { toolId: "studio.objet.extruder"; params: { ids: string[]; base: number; height: number; thickness?: number; direction?: "+z" | "-z" } }
  | { toolId: "studio.objet.aplatir"; params: { ids: string[] } }
  | { toolId: "studio.solide.boite"; params: StudioBox }
  | { toolId: "studio.solide.prisme"; params: StudioProfilePrism }
  | { toolId: "studio.solide.deplacer"; params: { id: string; dx: number; dy: number; dz: number } }
  | { toolId: "studio.solide.supprimer"; params: { ids: string[] } }
  | { toolId: "studio.solide.face-decaler"; params: { id: string; face: StudioFaceSolide; distance: number } }
  | { toolId: "studio.solide.face-diviser"; params: { id: string; face: `lateral-${number}`; distance: number } }
  | { toolId: "studio.solide.pivoter"; params: { id: string; angle: number; axe?: "z" | "x" | "y" } }
  | { toolId: "studio.solide.resoudre"; params: { id: string; action: "mettre-a-jour" | "detacher" } }
  | { toolId: "studio.solide.booleen"; params: { id: string; operation: StudioOperationBooleenne; operandes: [string, string]; resultat: StudioResultatExact } }
  | { toolId: "studio.solide.cote-face"; params: StudioCoteFace }
  | { toolId: "studio.surface.nurbs"; params: StudioSurfaceLibre }
  | { toolId: "studio.surface.modifier"; params: StudioSurfaceLibre | StudioSurfaceSubdivision }
  | { toolId: "studio.subdivision.creer"; params: StudioSurfaceSubdivision }
  | { toolId: "studio.subdivision.solidifier"; params: { id: string; subdivision: string; resultat: StudioResultatExact } }
  | { toolId: "studio.surface.epaissir"; params: { id: string; surface: string; epaisseur: number; sens: StudioSensEpaisseur; resultat: StudioResultatExact } }
  | { toolId: "studio.architecture.mur"; params: StudioWall }
  | { toolId: "studio.architecture.ouverture"; params: StudioOpening }
  | { toolId: "studio.architecture.echelle-acces"; params: StudioLadder }
  | { toolId: "studio.architecture.modifier"; params: StudioArchitectureItem }
  | { toolId: "studio.architecture.supprimer"; params: { ids: string[]; cascade: boolean } }
  | { toolId: "studio.propriete.definir"; params: StudioPropriete }
  | { toolId: "studio.propriete.retirer"; params: { cibleId: string; nom: string } }
  | { toolId: "studio.scene.creer"; params: StudioScene }
  | { toolId: "studio.scene.modifier"; params: StudioScene }
  | { toolId: "studio.scene.supprimer"; params: { ids: string[] } }
  | { toolId: "studio.apparence.definir"; params: StudioApparence }
  | { toolId: "studio.apparence.retirer"; params: { ids: string[] } }
  | { toolId: "studio.nonnatif.conserver"; params: StudioNonNatif }
  | { toolId: "studio.nonnatif.retirer"; params: { ids: string[] } }
  | { toolId: "studio.graphisme.creer"; params: StudioGraphisme }
  | { toolId: "studio.graphisme.retirer"; params: { ids: string[] } }
  | { toolId: "studio.repere.projet"; params: StudioVersionSystemeProjet }
  | { toolId: "studio.source.declarer"; params: StudioSourceExterne }
  | { toolId: "studio.niveau.definir"; params: StudioNiveau }
  | { toolId: "studio.composant.definir"; params: StudioComposant }
  | { toolId: "studio.composant.placer"; params: StudioOccurrence }
  | { toolId: "studio.structure.element"; params: StudioStructuralElement }
  | { toolId: "studio.bloc.definir"; params: { id: string; nom: string; base: StudioPoint; elements?: StudioShape[]; objets?: string[]; insertion?: string; redefinir?: boolean } }
  | { toolId: "studio.bloc.inserer"; params: StudioInsertionBloc & { modifier?: boolean } }
  | { toolId: "studio.bloc.eclater"; params: { ids: string[] } }
  | { toolId: "studio.contrainte.poser"; params: { contraintes?: StudioContrainte[]; resoudre?: string[] } };
export type StudioCommandToolId = StudioCommand["toolId"];
export interface StudioEnvelope {
  contractVersion: typeof STUDIO_CONTRACT;
  requestId: string;
  baseRevisionId: string;
  commands: StudioCommand[];
}
