/** Textes communs des résumés d'une ligne (sections pliées des panneaux de la Planche). */
import { t } from "../messages";

/** « Aucune scène », « 1 scène », « 3 scènes ». */
export const resumeNombreScenes = (n: number): string => t(n === 0 ? "planche.section.scenes.aucune" : n === 1 ? "planche.section.scenes.un" : "planche.section.scenes", { n: String(n) });
