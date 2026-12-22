/**
 * Écart dalle / emprise (DALLES-P118, constats P.118 bis) : chaque dalle est comparée à l'emprise déclarée du site
 * (`site.emprise`, repère local). Une dalle ne doit pas déborder de l'emprise ; une dalle de plateau (aire au moins
 * égale à `PART_PLATEAU` de l'emprise) doit en suivre la rive. Signalé, jamais corrigé. Sans emprise déclarée, ou sans
 * contour exploitable, l'écart est « non évalué » : aucune valeur n'est inventée. Pur.
 */
import { aire, pointDansPolygone, projectionSurSegment, type Vec } from "./geometrie.js";
import type { ModeleAtelier, Occurrence, OccurrenceQuelconque } from "./modele.js";

/** Écart de rive toléré entre une dalle et l'emprise (m). */
export const TOLERANCE_RIVE_EMPRISE = 0.005;
/** Part de l'aire de l'emprise au-delà de laquelle une dalle est une dalle de plateau, qui suit la rive. */
export const PART_PLATEAU = 0.9;

export type EcartDalleEmprise =
  | { readonly dalleId: string; readonly niveauId: string | null; readonly etat: "non-evalue"; readonly motif: "emprise-absente" | "contour-invalide" }
  | {
      readonly dalleId: string;
      readonly niveauId: string | null;
      readonly etat: "conforme" | "ecart";
      /** Aire du contour extérieur de la dalle et de l'emprise (m²). */
      readonly aireDalle: number;
      readonly aireEmprise: number;
      /** Dalle de plateau : elle doit suivre la rive de l'emprise. */
      readonly plateau: boolean;
      /** Plus grand débord d'un sommet de la dalle hors de l'emprise (m, 0 si aucun). */
      readonly debord: number;
      /** Plateau seulement : plus grand écart entre les rives de la dalle et de l'emprise (m), sinon null. */
      readonly ecartRive: number | null;
    };

const distanceAuBord = (p: Vec, poly: readonly Vec[]): number => {
  let d = Infinity;
  for (let i = 0; i < poly.length; i++) d = Math.min(d, projectionSurSegment(p, poly[i]!, poly[(i + 1) % poly.length]!).distance);
  return d;
};
const valide = (poly: readonly Vec[] | undefined): poly is readonly Vec[] =>
  Array.isArray(poly) && poly.length >= 3 && poly.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)) && aire(poly) > 1e-9;

/** Écart de chaque dalle du modèle à l'emprise déclarée, dans l'ordre des identifiants. */
export function ecartsDallesEmprise(etat: ModeleAtelier): EcartDalleEmprise[] {
  const emprise = etat.site.emprise?.sommets;
  const dalles = (Object.values(etat.objets) as OccurrenceQuelconque[]).filter((o): o is Occurrence<"dalle"> => o.classe === "dalle").sort((a, b) => (a.id < b.id ? -1 : 1));
  return dalles.map((d): EcartDalleEmprise => {
    if (!valide(emprise)) return { dalleId: d.id, niveauId: d.niveauId, etat: "non-evalue", motif: "emprise-absente" };
    const contour = d.params.contour;
    if (!valide(contour)) return { dalleId: d.id, niveauId: d.niveauId, etat: "non-evalue", motif: "contour-invalide" };
    const aireDalle = aire(contour);
    const aireEmprise = aire(emprise);
    const plateau = aireDalle >= PART_PLATEAU * aireEmprise;
    const debord = Math.max(0, ...contour.filter((p) => !pointDansPolygone(p, emprise)).map((p) => distanceAuBord(p, emprise)));
    // Écart de rive : sommets de chaque contour rapportés au bord de l'autre (distance de Hausdorff aux sommets).
    const ecartRive = plateau ? Math.max(...contour.map((p) => distanceAuBord(p, emprise)), ...emprise.map((p) => distanceAuBord(p, contour))) : null;
    const ecart = debord > TOLERANCE_RIVE_EMPRISE || (ecartRive !== null && ecartRive > TOLERANCE_RIVE_EMPRISE);
    return { dalleId: d.id, niveauId: d.niveauId, etat: ecart ? "ecart" : "conforme", aireDalle, aireEmprise, plateau, debord, ecartRive };
  });
}
