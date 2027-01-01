/**
 * F15, lot 2 : alléger à l'import (formats des fabricants ; maquettes
 * `analyses/familles/F15-Import-export/lot-2-alleger/`, point 46 validé le 29.11.2026). Pur, sans dépendance.
 *
 * Chaque objet de la scène construite (contenu en mètres, repère du projet) est réduit par le module du cas 4
 * (`apercuReductionContenu` : contraction guidée par les quadriques, arêtes vives et bords gardés, écart mesuré dans les
 * deux sens). Réglage : part des faces gardée, plafonnée par l'écart admis. Si la part visée dépasserait l'écart, la
 * réduction s'arrête avant (recherche par dichotomie de la plus petite part qui tient sous l'écart) ; si rien ne tient,
 * l'objet est posé tel quel. Un composant est réduit une fois pour toutes ses poses. Seul le maillage allégé est posé
 * (point 46) : pour garder l'original, importer sans alléger puis réduire l'objet posé (Maj+I, R).
 */
import { adoucirSous } from "./lissage.js";
import type { SceneConstruite } from "./formats-3d.js";
import { apercuReductionContenu, trianglesIncompressibles, type ResultatApercuReduction } from "./maillage-reduction.js";

export interface OptionsAllegement {
  /** Part des faces (triangles) visée, entre 0 et 1 (exclu 0). */
  readonly part: number;
  /** Écart admis entre l'objet reçu et sa version allégée, en m. */
  readonly ecartMax: number;
  /** Angle dièdre (degrés) au-delà duquel une arête est vive et gardée. */
  readonly angleVif: number;
}

/** Angle des arêtes vives par défaut (même valeur que « Réduire le maillage » du cas 4). */
export const ANGLE_VIF_ALLEGEMENT = 30;
/** Pas de la dichotomie quand la part visée dépasse l'écart. */
const ESSAIS = 6;

export interface BilanAllegement {
  /** Triangles de la scène (poses comprises : ce qui sera dessiné), avant et après. */
  readonly trianglesAvant: number;
  readonly trianglesApres: number;
  /** Plus grand écart mesuré parmi les objets allégés, en m (0 si aucun). */
  readonly ecart: number;
  /** Objets allégés à la part visée, allégés moins (l'écart l'imposait), gardés tels quels. */
  readonly alleges: number;
  readonly limites: number;
  readonly gardes: number;
  /** Arêtes vives de la scène et arêtes vives gardées. */
  readonly aretesVives: number;
  readonly aretesVivesGardees: number;
}

const trianglesDe = (s: SceneConstruite): number => s.objets.reduce((n, o) => n + o.contenu.triangles * o.poses.length, 0);

/** Scène allégée et bilan ; la scène reçue n'est pas modifiée. `progression(fait, total)` compte les objets traités. */
export function allegerScene(s: SceneConstruite, o: OptionsAllegement, progression?: (fait: number, total: number) => void): { readonly scene: SceneConstruite; readonly bilan: BilanAllegement } {
  let ecart = 0;
  let alleges = 0;
  let limites = 0;
  let gardes = 0;
  let vives = 0;
  let vivesGardees = 0;
  // Écart nul : aucune réduction ne peut tenir, l'objet est posé tel quel sans calcul.
  const reglageValide = o.part > 0 && o.part <= 1 && o.ecartMax > 0 && o.angleVif >= 0 && o.angleVif <= 180;
  const objets = s.objets.map((x, i) => {
    progression?.(i, s.objets.length);
    if (!reglageValide || o.part >= 1) {
      gardes++;
      return x;
    }
    const essai = (part: number) => apercuReductionContenu(x.contenu.contenu, x.contenu.nom, { part, ecartMax: o.ecartMax, angleVif: o.angleVif }, x.poses.length);
    let r: ResultatApercuReduction = essai(o.part);
    let limite = false;
    if (!r.ok && r.erreur === "ecart") {
      // La part visée dépasse l'écart : la plus petite part qui tient, entre la part visée et 1.
      let bas = o.part;
      let haut = 1;
      let meilleur: ResultatApercuReduction | null = null;
      for (let k = 0; k < ESSAIS; k++) {
        const milieu = (bas + haut) / 2;
        const t = essai(milieu);
        if (t.ok) {
          meilleur = t;
          haut = milieu;
        } else if (t.erreur === "ecart") bas = milieu;
        else break;
      }
      if (meilleur) {
        r = meilleur;
        limite = true;
      }
    }
    const a = r.ok ? r : r.apercu;
    if (a) {
      vives += a.aretesVives;
      vivesGardees += r.ok ? a.aretesVivesGardees : a.aretesVives;
    }
    if (!r.ok) {
      gardes++;
      return x;
    }
    ecart = Math.max(ecart, r.ecart);
    if (limite) limites++;
    else alleges++;
    return { ...x, contenu: { ...x.contenu, contenu: r.adoucir ? adoucirSous(r.contenu, o.angleVif) : r.contenu, triangles: r.trianglesApres } };
  });
  progression?.(s.objets.length, s.objets.length);
  const scene: SceneConstruite = { ...s, objets };
  return { scene, bilan: { trianglesAvant: trianglesDe(s), trianglesApres: trianglesDe(scene), ecart, alleges, limites, gardes, aretesVives: vives, aretesVivesGardees: vivesGardees } };
}

/**
 * Part des triangles que l'allègement garde quoi qu'on règle : celle des arêtes vives, des bords et des coupures d'image.
 * Borne basse : au-dessus, alléger ne peut pas suffire ; au-dessous, cela peut suffire.
 */
export function partIncompressible(s: SceneConstruite, angleVif: number): number {
  let triangles = 0;
  let auMoins = 0;
  for (const x of s.objets) {
    const r = trianglesIncompressibles(x.contenu.contenu, angleVif);
    triangles += r.triangles;
    auMoins += r.auMoins;
  }
  return triangles > 0 ? auMoins / triangles : 1;
}
