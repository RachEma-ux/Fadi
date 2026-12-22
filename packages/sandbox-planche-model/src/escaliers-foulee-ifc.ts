/**
 * Valeurs propres d'un IfcStairFlight pour un escalier natif décomposé : contremarches, marches, hauteur de marche, giron.
 *
 * Les nombres sont ceux de la déclaration, contrôlés sur le corps ; les longueurs sont mesurées sur le corps : dessus de
 * marche pour la hauteur, ligne de foulée relue pour le giron (distance d'un nez au suivant, définition IFC). Une longueur
 * n'est écrite que si elle est la même sur toute la volée, jamais une moyenne. Un nombre déclaré que le corps contredit
 * laisse les quatre champs vides. Rien n'est jugé : aucune règle de confort ni d'accessibilité.
 */
import type { FouleeEscalier } from "./escaliers-foulee.js";
import type { FouleeLueIfc } from "./ifc-escalier-importe.js";
import type { Maillage } from "./maillage.js";
import { TOL } from "./vecteur.js";

export type MotifFouleeIfc = "nombre-contradictoire" | "niveau-non-evalue" | "hauteur-irreguliere" | "giron-irregulier" | "giron-non-evalue";
export interface PartieAMesurer {
  readonly palier: boolean;
  readonly maillages: readonly Maillage[];
  /** Nombres déclarés de la volée ; `null` pour un palier. */
  readonly declare: { readonly contremarches: number; readonly marches: number } | null;
}
export interface MesureFouleeIfc {
  readonly foulee: FouleeLueIfc | null;
  readonly motifs: readonly MotifFouleeIfc[];
}

type P2 = readonly [number, number];
type Triangle = readonly [P2, P2, P2];
interface Dessus { readonly partie: number; readonly z: number; readonly triangles: Triangle[] }

/** Faces horizontales tournées vers le haut, regroupées par cote. */
function dessusDe({ positions, triangles }: Maillage, partie: number): Dessus[] {
  const r: Dessus[] = [];
  const point = (i: number) => [positions[3 * i]!, positions[3 * i + 1]!, positions[3 * i + 2]!] as const;
  for (let k = 0; k < triangles.length; k += 3) {
    const [a, b, c] = [point(triangles[k]!), point(triangles[k + 1]!), point(triangles[k + 2]!)];
    if (Math.max(a[2], b[2], c[2]) - Math.min(a[2], b[2], c[2]) > TOL) continue;
    if (!((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0)) continue;
    const t: Triangle = [[a[0], a[1]], [b[0], b[1]], [c[0], c[1]]];
    const meme = r.find((x) => Math.abs(x.z - a[2]) <= TOL);
    if (meme) meme.triangles.push(t);
    else r.push({ partie, z: a[2], triangles: [t] });
  }
  return r;
}

/** Marge numérique des bords : une foulée posée sur l'arête commune de deux triangles reste dans les deux. */
const BORD = 1e-10;
/** Intervalles d'abscisse où la ligne passe sur la surface, dans l'ordre, sans compter deux fois les recouvrements. */
function passages(ligne: readonly P2[], triangles: readonly Triangle[]): [number, number][] {
  const parts: [number, number][] = [];
  let debut = 0;
  for (let i = 0; i + 1 < ligne.length; i++) {
    const [ax, ay] = ligne[i]!, [bx, by] = ligne[i + 1]!, l = Math.hypot(bx - ax, by - ay);
    if (l > 0) for (const t of triangles) {
      let t0 = 0, t1 = 1;
      for (let k = 0; k < 3; k++) {
        const [cx, cy] = t[k]!, [dx, dy] = t[(k + 1) % 3]!, cote = Math.hypot(dx - cx, dy - cy);
        const distance = (x: number, y: number) => ((dx - cx) * (y - cy) - (dy - cy) * (x - cx)) / cote + BORD;
        const da = distance(ax, ay), db = distance(bx, by);
        if (da < 0 && db < 0) { t1 = -1; break; }
        if (da < 0) t0 = Math.max(t0, da / (da - db));
        else if (db < 0) t1 = Math.min(t1, da / (da - db));
      }
      if (t1 > t0) parts.push([debut + t0 * l, debut + t1 * l]);
    }
    debut += l;
  }
  const r: [number, number][] = [];
  for (const [a, b] of parts.sort((x, y) => x[0] - y[0])) {
    const dernier = r.at(-1);
    if (dernier && a <= dernier[1] + TOL) dernier[1] = Math.max(dernier[1], b);
    else r.push([a, b]);
  }
  return r.filter(([a, b]) => b - a > TOL);
}

/**
 * La même valeur sur toute la volée, sinon `null`. L'écart admis est `TOL`, la tolérance de fusion des sommets du modèle
 * (un micromètre) : en dessous, deux cotes sont déjà le même point, et c'est aussi la précision du fichier IFC écrit.
 */
export function valeurCommune(valeurs: readonly number[]): number | null {
  if (!valeurs.length || !valeurs.every((v) => Number.isFinite(v) && v > TOL)) return null;
  return Math.max(...valeurs) - Math.min(...valeurs) <= TOL ? valeurs[0]! : null;
}

/**
 * Une mesure par partie, dans le même ordre. `depart` et `arrivee` : cotes des niveaux finis. La contremarche qui monte
 * au palier (ou au sol d'arrivée) appartient à la volée qui y arrive ; le dessus du palier n'est pas une de ses marches.
 * Limite : la marche qui arrive au sol n'a pas de nez suivant, son giron va jusqu'au bout de son dessus. Avec un nez en
 * débord sur cette marche, il serait trop long et le giron laissé vide ; aucune de nos formes n'en a.
 */
export function mesurerFouleesIfc(parties: readonly PartieAMesurer[], depart: number | null, arrivee: number | null,
  foulee: Pick<FouleeEscalier, "ligneM"> | null): MesureFouleeIfc[] {
  const surfaces = parties.flatMap((p, i) => p.maillages.flatMap((t) => {
    const dessus = dessusDe(t, i);
    // Un palier n'a qu'un dessus, le plus haut ; une volée droite porte tous les siens dans un seul corps.
    return p.palier ? dessus.sort((a, b) => b.z - a.z).slice(0, 1) : dessus;
  })).sort((a, b) => a.z - b.z);
  // Entrée de la foulée sur chaque surface, en montant : une hélice repasse au-dessus des mêmes marches en plan.
  const ligne = foulee?.ligneM.map((p): P2 => [p.x, p.y]) ?? null;
  const entrees: ([number, number] | null)[] = [];
  let atteint = -TOL;
  for (const s of surfaces) {
    const passage = ligne ? passages(ligne, s.triangles).find(([a]) => a >= atteint) ?? null : null;
    entrees.push(passage);
    if (passage) atteint = passage[0] + TOL;
  }
  return parties.map((p, i) => {
    if (!p.declare) return { foulee: null, motifs: [] };
    if (depart === null || arrivee === null) return { foulee: null, motifs: ["niveau-non-evalue"] };
    const rangs = surfaces.flatMap((s, k) => (s.partie === i ? [k] : []));
    const suivante = surfaces[(rangs.at(-1) ?? -1) + 1];
    const suite = rangs.every((k, j) => k === rangs[0]! + j);
    const arriveIci = !suivante || parties[suivante.partie]!.palier;
    const cotes = rangs.length ? [surfaces[rangs[0]! - 1]?.z ?? depart, ...rangs.map((k) => surfaces[k]!.z), ...(arriveIci ? [suivante?.z ?? arrivee] : [])] : [];
    if (!suite || rangs.length !== p.declare.marches || cotes.length - 1 !== p.declare.contremarches) return { foulee: null, motifs: ["nombre-contradictoire"] };
    const motifs: MotifFouleeIfc[] = [];
    const hauteur = valeurCommune(cotes.slice(1).map((z, k) => z - cotes[k]!));
    if (hauteur === null) motifs.push("hauteur-irreguliere");
    const girons = rangs.map((k) => {
      const ici = entrees[k], apres = entrees[k + 1];
      return !ici || apres === null ? null : (apres?.[0] ?? ici[1]) - ici[0];
    });
    const lus = girons.filter((g): g is number => g !== null);
    const giron = lus.length === girons.length ? valeurCommune(lus) : null;
    if (giron === null) motifs.push(lus.length === girons.length ? "giron-irregulier" : "giron-non-evalue");
    return { foulee: { contremarches: p.declare.contremarches, marches: p.declare.marches, hauteur, giron }, motifs };
  });
}
