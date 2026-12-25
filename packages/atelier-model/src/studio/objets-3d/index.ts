/**
 * Solides libres de Studio (`objets-3d/`) : types, validation, géométrie placée et maillage dérivé. La façade publique
 * (`../solides-libres.ts`) y ajoute la coupe plane dérivée et les quantités, lectures du document entier (couche
 * `composition/`). Les commandes vivent dans `commandes/volume-libre.ts`, le registre dans `registre/volume-libre.ts`.
 */
export {
  aireProfil, cotesSolide, empriseSolide, profilLocal, SCHEMA_BOITE, SCHEMA_PRISME, SCHEMA_SOLIDE, STUDIO_FRAME_SOLIDES, STUDIO_LIMITES_SOLIDES,
  studioSolideVers3d, validerSolide,
  type StudioBox, type StudioPlacement3d, type StudioProfilePrism, type StudioSolid,
  // Lot F1 : direction d'extrusion, relation au profil source, faces.
  directionUnitaire, estDroit, estSolideLie, hauteurPerpendiculaire, STUDIO_RELATIONS_SOURCE, translationSommet, validerDirection,
  // A.3-03 : basculement autour des axes horizontaux.
  estBascule, studioBasculerPoint, studioVecteurSolide,
  type StudioFaceSolide, type StudioLienSolide, type StudioMotifLien, type StudioRelationSource, type StudioSourceSolide,
} from "./solides.js";
export { studioMaillageSolide, type StudioFreeSolid3d } from "./maillage.js";
// Lot F2 : solides exacts (résultats du noyau exact, opérandes conservés).
export {
  OP_NOYAU, SCHEMA_RESULTAT_EXACT, SCHEMA_SOLIDE_EXACT, STUDIO_LIMITES_EXACTS, STUDIO_MOTEUR_EXACT, STUDIO_OPERATIONS_BOOLEENNES,
  estBooleenExact, studioBoiteEnglobante, studioIdsOperandes, studioMaillageExact, studioOperandeNoyau, validerResultatExact, validerSolideExact,
  type StudioBoiteEnglobante, type StudioExact3d, type StudioMaillageExact, type StudioOperandeExact, type StudioOperandeNoyau, type StudioOperationBooleenne,
  type StudioOperationNoyau, type StudioResultatExact, type StudioSolideExact, type StudioSolideExactBooleen, type StudioSolideExactEpaissi, type StudioSolideExactSolidifie,
} from "./exacts.js";
// X.1-05 : surfaces libres NURBS (pôles, degrés, poids), maillage d'affichage dérivé, épaississement par le noyau exact.
export {
  SCHEMA_SURFACE_LIBRE, STUDIO_LIMITES_SURFACES, STUDIO_SENS_EPAISSEUR, studioAireApprocheeSurface, studioMaillageSurface, studioNoeudsUniformes,
  studioOperationNurbs, studioPointSurface, validerSurfaceLibre,
  type StudioOperationNurbs, type StudioSensEpaisseur, type StudioSurface3d, type StudioSurfaceLibre,
} from "./surfaces-libres.js";
// X.1-05 : surfaces de subdivision (Loop), maillage de contrôle et niveau, solidification polyédrique d'un maillage fermé.
export {
  SCHEMA_SURFACE_SUBDIVISION, STUDIO_LIMITES_SUBDIVISION, studioAireSubdivision, studioMaillageSubdivise, studioMaillageSubdivision, studioOperationPolyedre,
  studioSubdivisionFermee, studioVolumeSubdivision, validerSurfaceSubdivision,
  type StudioOperationPolyedre, type StudioSubdivision3d, type StudioSurfaceSubdivision,
} from "./subdivisions.js";
// IP-4a : ouvrages (volume fermé, nommé et classé à la source) et recherche de leurs superpositions.
export { SCHEMA_OUVRAGE, STUDIO_CLASSE_NON_CLASSEE, STUDIO_LIMITES_OUVRAGES, validerOuvrage, type StudioOuvrage } from "./ouvrages.js";
export {
  STUDIO_SUPERPOSITION, studioSuperpositions,
  type StudioCorpsFerme, type StudioRechercheSuperpositions, type StudioSuperposition,
} from "./superpositions.js";
// Lot G2 (INV-013) : cotes de faces 3D, référencées à deux faces parallèles d’un solide libre.
export {
  SCHEMA_COTE_FACE, STUDIO_TOLERANCE_FACES, controlerCoteFace, studioCorrespondanceFace, studioFaceExiste, studioPlanFace, studioValeurCoteFace, validerCoteFace,
  type StudioCoteFace, type StudioCorrespondanceFace, type StudioPlanFace,
} from "./cotes-faces.js";
