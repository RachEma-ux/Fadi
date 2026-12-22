/**
 * Écart dalle / emprise (DALLES-P118, constats P.118 bis) : chaque dalle est comparée à l'emprise déclarée du site
 * (`site.emprise`, repère local). Une dalle ne doit pas déborder de l'emprise ; une dalle de plateau (aire au moins
 * égale à `PART_PLATEAU` de l'emprise) doit en suivre la rive. Signalé, jamais corrigé. Sans emprise déclarée, ou sans
 * contour exploitable, l'écart est « non évalué » : aucune valeur n'est inventée. Pur.
 */
import { aire, facesMur, intersectionSegments, pointDansPolygone, projectionSurSegment, type Vec } from "./geometrie.js";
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

export type EcartMurEmprise =
  | { readonly murId: string; readonly niveauId: string | null; readonly etat: "non-evalue"; readonly motif: "emprise-absente" | "mur-courbe" | "geometrie-invalide" }
  | {
      readonly murId: string;
      readonly niveauId: string | null;
      readonly etat: "conforme" | "ecart";
      /** Plus grande distance à l'emprise d'un point du corps du mur situé hors de l'emprise (m, 0 si aucun). */
      readonly debord: number;
    };

/** Distance au bord de l'emprise d'un point d'un bord du corps du mur, maximisée sur [s0, s1] (hors de l'emprise). */
function maxSurIntervalle(p: Vec, q: Vec, s0: number, s1: number, emprise: readonly Vec[]): number {
  const f = (s: number) => distanceAuBord({ x: p.x + s * (q.x - p.x), y: p.y + s * (q.y - p.y) }, emprise);
  // La distance au bord est le minimum des distances aux arêtes, chacune convexe le long du bord : le maximum est à un
  // bout de l'intervalle ou à un point équidistant de deux arêtes (angle rentrant). Échantillonnage, puis affinage par
  // section dorée autour de chaque maximum local (fonction unimodale entre deux échantillons voisins).
  const N = 256;
  const xs = Array.from({ length: N + 1 }, (_, i) => s0 + ((s1 - s0) * i) / N);
  const ys = xs.map(f);
  let best = Math.max(ys[0]!, ys[N]!);
  for (let i = 1; i < N; i++) {
    if (ys[i]! < ys[i - 1]! || ys[i]! < ys[i + 1]!) continue;
    let a = xs[i - 1]!;
    let b = xs[i + 1]!;
    const g = (Math.sqrt(5) - 1) / 2;
    for (let k = 0; k < 80 && b - a > 1e-13; k++) {
      const c = b - g * (b - a);
      const d = a + g * (b - a);
      if (f(c) < f(d)) a = c; else b = d;
    }
    best = Math.max(best, f((a + b) / 2), ys[i]!);
  }
  return best;
}

/**
 * Débord de chaque mur extérieur hors de l'emprise déclarée (réserve DALLES-P118, rendu exact par Façade P.118), dans
 * l'ordre des identifiants. Le corps du mur est
 * le rectangle de ses deux faces (axe, épaisseur, alignement), sans les raccords. Les bords du corps sont coupés aux
 * arêtes de l'emprise, et sur chaque morceau hors de l'emprise la plus grande distance au bord est cherchée aux bouts
 * et aux points équidistants de deux arêtes. Exact pour une emprise convexe (cas de P.118) ; pour une emprise concave,
 * c'est une estimation, qui peut manquer le point le plus éloigné (poche à goulot, par exemple). Un mur dont aucun bord ne sort de
 * l'emprise mais qui en couvre un angle rentrant est vu par les coupes de ses bords. Signalé, jamais corrigé. Sans
 * emprise, pour un mur courbe ou sans géométrie exploitable : « non évalué », avec le motif. Pur.
 */
export function ecartsMursEmprise(etat: ModeleAtelier): EcartMurEmprise[] {
  const emprise = etat.site.emprise?.sommets;
  const murs = (Object.values(etat.objets) as OccurrenceQuelconque[])
    .filter((o): o is Occurrence<"mur"> => o.classe === "mur" && (o as Occurrence<"mur">).params.exterieur)
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  return murs.map((w): EcartMurEmprise => {
    const base = { murId: w.id, niveauId: w.niveauId };
    if (!valide(emprise)) return { ...base, etat: "non-evalue", motif: "emprise-absente" };
    if (w.params.renflement) return { ...base, etat: "non-evalue", motif: "mur-courbe" };
    const e = w.params.epaisseur.value;
    const { a, b } = w.params;
    if (!(e > 0) || ![a.x, a.y, b.x, b.y].every(Number.isFinite) || Math.hypot(b.x - a.x, b.y - a.y) < 1e-9) return { ...base, etat: "non-evalue", motif: "geometrie-invalide" };
    const faces = facesMur(a, b, e, w.params.alignement);
    const corps: Vec[] = [faces.gauche[0], faces.gauche[1], faces.droite[1], faces.droite[0]];
    let debord = 0;
    for (let i = 0; i < 4; i++) {
      const p = corps[i]!;
      const q = corps[(i + 1) % 4]!;
      const coupes = [0, 1];
      for (let j = 0; j < emprise.length; j++) {
        const x = intersectionSegments(p, q, emprise[j]!, emprise[(j + 1) % emprise.length]!, 0);
        if (x) coupes.push(x.t);
      }
      coupes.sort((u, v) => u - v);
      for (let k = 0; k + 1 < coupes.length; k++) {
        const s0 = coupes[k]!;
        const s1 = coupes[k + 1]!;
        if (s1 - s0 < 1e-12) continue;
        const m = (s0 + s1) / 2;
        if (pointDansPolygone({ x: p.x + m * (q.x - p.x), y: p.y + m * (q.y - p.y) }, emprise)) continue;
        debord = Math.max(debord, maxSurIntervalle(p, q, s0, s1, emprise));
      }
    }
    return { ...base, etat: debord > TOLERANCE_RIVE_EMPRISE ? "ecart" : "conforme", debord };
  });
}
