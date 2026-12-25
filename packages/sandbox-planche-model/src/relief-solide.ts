import { volumePourImpression, type MaillageImpression } from "./representation.js";
import type { Triplet } from "./impression-3d.js";

/**
 * G21-a (22.12.2026) : le relief d'un site, grille relue de GeoData en mètres du dessin, fermé en solide imprimable par
 * quatre flancs et un socle plan. L'épaisseur du socle est saisie (mm imprimés), jamais fournie. Une lacune refuse :
 * rien n'est comblé ni interpolé. Le solide est ramené à l'origine (coin bas du socle en 0, 0, 0) : le STL ne porte
 * aucune coordonnée du site.
 */
export type PointRelief = { readonly x: number; readonly y: number; readonly z: number } | null;
export type GrilleRelief = readonly (readonly PointRelief[])[];

export type SolideRelief =
  | { readonly ok: true; readonly maillage: MaillageImpression; readonly hauteurReliefM: number; readonly empriseM: readonly [number, number] }
  | { readonly ok: false; readonly motif: "grille" | "socle" }
  | { readonly ok: false; readonly motif: "lacunes"; readonly manquants: number; readonly total: number };

const fini = (v: number) => Number.isFinite(v);

/** Points sans altitude d'une grille rectangulaire, et nombre total de points. */
export function lacunesRelief(grille: GrilleRelief): { readonly manquants: number; readonly total: number } {
  let manquants = 0, total = 0;
  for (const rang of grille) for (const p of rang) { total++; if (p === null) manquants++; }
  return { manquants, total };
}

/** `socleM` : épaisseur du socle en mètres du modèle (mm imprimés × N / 1000, converti par l'appelant). */
export function solideDuRelief(grille: GrilleRelief, socleM: number): SolideRelief {
  const lignes = grille.length, colonnes = grille[0]?.length ?? 0;
  if (lignes < 2 || colonnes < 2 || grille.some((r) => r.length !== colonnes)) return { ok: false, motif: "grille" };
  const { manquants, total } = lacunesRelief(grille);
  if (manquants > 0) return { ok: false, motif: "lacunes", manquants, total };
  if (!fini(socleM) || socleM <= 0) return { ok: false, motif: "socle" };
  const bruts = grille.flat() as { x: number; y: number; z: number }[];
  if (!bruts.every((p) => fini(p.x) && fini(p.y) && fini(p.z))) return { ok: false, motif: "grille" };
  // Repère de la pièce : le premier rang de la grille est posé sur l'axe X (nord tourné compris), pour que l'emprise,
  // la taille imprimée et la paroi se mesurent sur les vrais côtés de la grille, et non sur une boîte tournée.
  const o = bruts[0]!, f = bruts[colonnes - 1]!;
  const angle = Math.atan2(f.y - o.y, f.x - o.x), cos = Math.cos(-angle), sin = Math.sin(-angle);
  const pts = bruts.map((p) => ({ x: (p.x - o.x) * cos - (p.y - o.y) * sin, y: (p.x - o.x) * sin + (p.y - o.y) * cos, z: p.z }));
  const xmin = Math.min(...pts.map((p) => p.x)), ymin = Math.min(...pts.map((p) => p.y));
  const zmin = Math.min(...pts.map((p) => p.z)), zmax = Math.max(...pts.map((p) => p.z));
  const xmax = Math.max(...pts.map((p) => p.x)), ymax = Math.max(...pts.map((p) => p.y));
  const n = lignes * colonnes;
  const positions: number[] = new Array(6 * n);
  // Sommets du dessus (0..n-1) puis du socle (n..2n-1), à la même place en plan.
  pts.forEach((p, k) => {
    positions[3 * k] = p.x - xmin; positions[3 * k + 1] = p.y - ymin; positions[3 * k + 2] = p.z - zmin + socleM;
    positions[3 * (n + k)] = p.x - xmin; positions[3 * (n + k) + 1] = p.y - ymin; positions[3 * (n + k) + 2] = 0;
  });
  const id = (i: number, j: number) => i * colonnes + j;
  // Sens de la grille : le dessus doit regarder vers +Z.
  const a = pts[id(0, 0)]!, b = pts[id(0, 1)]!, c = pts[id(1, 0)]!;
  const orientation = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  if (!(orientation !== 0)) return { ok: false, motif: "grille" };
  const direct = orientation > 0;
  const triangles: number[] = [], faces: string[] = [];
  const tri = (p: number, q: number, r: number, face: string) => { triangles.push(p, q, r); faces.push(face); };
  for (let i = 0; i < lignes - 1; i++) for (let j = 0; j < colonnes - 1; j++) {
    const p00 = id(i, j), p01 = id(i, j + 1), p10 = id(i + 1, j), p11 = id(i + 1, j + 1);
    const haut: [number, number, number][] = direct ? [[p00, p01, p11], [p00, p11, p10]] : [[p00, p11, p01], [p00, p10, p11]];
    for (const [p, q, r] of haut) {
      tri(p, q, r, "relief");
      tri(n + p, n + r, n + q, "socle");
    }
  }
  // Contour du dessus, parcouru dans le sens de ses triangles : chaque arête a → b reçoit un flanc (b, a, a'), (b, a', b').
  const bord: number[] = [];
  for (let j = 0; j < colonnes - 1; j++) bord.push(id(0, j));
  for (let i = 0; i < lignes - 1; i++) bord.push(id(i, colonnes - 1));
  for (let j = colonnes - 1; j > 0; j--) bord.push(id(lignes - 1, j));
  for (let i = lignes - 1; i > 0; i--) bord.push(id(i, 0));
  const sens = direct ? bord : [...bord].reverse();
  for (let k = 0; k < sens.length; k++) {
    const p = sens[k]!, q = sens[(k + 1) % sens.length]!;
    tri(q, p, n + p, "flanc");
    tri(q, n + p, n + q, "flanc");
  }
  const base = { positions, triangles };
  const volume = volumePourImpression(base);
  const maillage: MaillageImpression = {
    id: "racine", nom: "Relief", genre: "racine", solide: false, volume, positions, triangles, chemin: [], facesParTriangle: faces,
  };
  return { ok: true, maillage, hauteurReliefM: zmax - zmin, empriseM: [xmax - xmin, ymax - ymin] };
}

/** Taille imprimée (mm) : le relief à l'échelle 1:N, le socle à son épaisseur saisie. */
export function tailleImprimeeRelief(empriseM: readonly [number, number], hauteurReliefM: number, echelle: number, socleMm: number): Triplet {
  const f = 1000 / echelle;
  return [empriseM[0] * f, empriseM[1] * f, hauteurReliefM * f + socleMm];
}

/**
 * Plus petit dénominateur 1:N entier qui fait tenir le relief et son socle sur le plateau. Une proposition seulement :
 * l'échelle n'est jamais changée d'office. `null` si le socle seul dépasse la hauteur du plateau.
 */
export function echelleProposeeRelief(empriseM: readonly [number, number], hauteurReliefM: number, plateauMm: Triplet, socleMm: number): number | null {
  const resteZ = plateauMm[2] - socleMm;
  if (!(resteZ > 0) || !plateauMm.every((v) => fini(v) && v > 0)) return null;
  const besoins = [empriseM[0] * 1000 / plateauMm[0], empriseM[1] * 1000 / plateauMm[1], hauteurReliefM * 1000 / resteZ];
  const n = Math.ceil(Math.max(1, ...besoins) - 1e-9);
  return Number.isSafeInteger(n) ? n : null;
}
