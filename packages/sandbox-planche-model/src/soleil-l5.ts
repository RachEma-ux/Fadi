/**
 * Soleil (cas 2, lot 5) : le noyau pur vit dans `@parcours/core-geometry` (soleil.ts), partagé avec Studio 05 sans que
 * le Studio importe le modèle du Sandbox (frontière AX18). Ce module le réexporte pour les usages de la Planche.
 */
export {
  DATES_COURSES, PAS_COURSE_MINUTES, PAS_SILHOUETTE, courseSolaire, dateDuRang, estMasque, hauteurMasque, heureSolaireVraie, jourJulien, positionSoleil, rangDuJour, silhouetteMasques, texteHeure,
} from "@parcours/core-geometry";
export type {
  CourseDuJour, DemandeSoleil, MaillageMasques, PointCourse, PositionSoleil, ResultatCourseSolaire, SilhouetteMasques,
} from "@parcours/core-geometry";
