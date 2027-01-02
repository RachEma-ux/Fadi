import type { Triplet } from "./impression-3d.js";
import type { Maillage } from "./maillage.js";
import { morceauxMaillage } from "./maquette-voies.js";
import type { AdaptateurBooleens } from "./outils/machine.js";

/**
 * GWS-280 (E88) : une pièce trop grande pour le plateau saisi se divise en blocs égaux, chacun assez petit pour lui. Pur,
 * sans DOM ; le moteur booléen est fourni par l'appelant.
 *
 * Le numéro d'un bloc vient de sa place (niveau du bas au haut, rang du sud au nord, colonne d'ouest en est), pas de
 * l'ordre du calcul : la même pièce redonne les mêmes numéros. Une place sans matière garde le sien, qui manque alors.
 * Rien n'est tourné ni réduit : l'échelle reste celle saisie.
 */
export const BLOCS_MAX = 200;
export interface BlocPlateau {
  /** 1 pour le bloc du bas, au sud-ouest. */
  readonly numero: number;
  readonly colonne: number;
  readonly rang: number;
  readonly niveau: number;
  /** Bloc ramené au coin bas du plateau, en mètres du modèle. */
  readonly maillage: Maillage;
  /** Place du coin bas du bloc dans la pièce entière, pour l'assemblage et ses altitudes. */
  readonly origineM: Triplet;
  readonly tailleMm: Triplet;
  /** Morceaux sans contact entre eux dans ce bloc : plus d'un, ils s'impriment séparés. */
  readonly morceaux: number;
}
export type DivisionPlateau =
  | { readonly ok: true; readonly blocs: readonly BlocPlateau[]; readonly parAxe: Triplet; readonly tailleMm: Triplet }
  | { readonly ok: false; readonly motif: "saisie" | "vide" }
  | { readonly ok: false; readonly motif: "nombre"; readonly nombre: number; readonly max: number };

const AXES = [0, 1, 2] as const;
function bornes(m: Maillage): { min: Triplet; max: Triplet } | null {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const i of m.triangles) for (const a of AXES) { const v = m.positions[3 * i + a]!; if (!Number.isFinite(v)) return null; min[a] = Math.min(min[a]!, v); max[a] = Math.max(max[a]!, v); }
  return m.triangles.length ? { min: min as unknown as Triplet, max: max as unknown as Triplet } : null;
}
const deplacer = (m: Maillage, d: Triplet): Maillage => ({ positions: m.positions.map((v, i) => v - d[i % 3]!), triangles: m.triangles });
function boite(min: Triplet, max: Triplet): Maillage {
  const positions = [min[2], max[2]].flatMap((z) => [min[0], min[1], z, max[0], min[1], z, max[0], max[1], z, min[0], max[1], z]);
  return { positions, triangles: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] };
}

export function diviserSurPlateau(piece: Maillage, plateauMm: Triplet, echelle: number, moteur: AdaptateurBooleens, max = BLOCS_MAX): DivisionPlateau {
  if (![echelle, ...plateauMm].every((v) => Number.isFinite(v) && v > 0)) return { ok: false, motif: "saisie" };
  const b = bornes(piece);
  if (!b) return { ok: false, motif: "vide" };
  const f = 1000 / echelle, taille = AXES.map((a) => b.max[a] - b.min[a]);
  // La tolérance ne laisse passer que l'arrondi des coordonnées (un cent-millième du plateau), jamais une vraie longueur.
  const parAxe = AXES.map((a) => Math.max(1, Math.ceil(taille[a]! * f / plateauMm[a] - 1e-5))) as unknown as Triplet;
  const nombre = parAxe[0] * parAxe[1] * parAxe[2];
  if (nombre > max) return { ok: false, motif: "nombre", nombre, max };
  const marge = Math.max(...taille, 1), pas = AXES.map((a) => taille[a]! / parAxe[a]);
  const blocs: BlocPlateau[] = [];
  for (let k = 0; k < parAxe[2]; k++) for (let j = 0; j < parAxe[1]; j++) for (let i = 0; i < parAxe[0]; i++) {
    const place = [i, j, k];
    // Au bord de la pièce, la boîte de coupe déborde : aucune face de la pièce ne touche celle de la boîte.
    const borne = (a: 0 | 1 | 2, cote: 0 | 1) => { const n = place[a]! + cote; return n === 0 ? b.min[a] - marge : n === parAxe[a] ? b.max[a] + marge : b.min[a] + n * pas[a]!; };
    const coupe = nombre === 1 ? piece : moteur.intersection(piece, boite(AXES.map((a) => borne(a, 0)) as unknown as Triplet, AXES.map((a) => borne(a, 1)) as unknown as Triplet));
    const c = bornes(coupe);
    if (!c) continue;
    blocs.push({
      numero: k * parAxe[1] * parAxe[0] + j * parAxe[0] + i + 1, colonne: i + 1, rang: j + 1, niveau: k + 1,
      maillage: deplacer(coupe, c.min), origineM: AXES.map((a) => c.min[a] - b.min[a]) as unknown as Triplet,
      tailleMm: AXES.map((a) => (c.max[a] - c.min[a]) * f) as unknown as Triplet, morceaux: morceauxMaillage(coupe).length,
    });
  }
  return { ok: true, blocs, parAxe, tailleMm: AXES.map((a) => taille[a]! * f) as unknown as Triplet };
}
