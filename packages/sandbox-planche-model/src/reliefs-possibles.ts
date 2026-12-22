/**
 * Formes d'un dessin qui ressemblent à un relief : beaucoup de petites faces inclinées reliées par leurs bords, une seule
 * hauteur par point du sol. Chaque ensemble de faces reliées est jugé seul : ce qui est dessiné à côté n'y change rien. Un terrain éclaté avant que Fadi garde l'origine des objets, ou lu d'un fichier IFC qui ne le dit pas, n'est plus
 * qu'une géométrie ordinaire ; seule sa forme le signale encore.
 *
 * C'est un signalement pour une relecture humaine, jamais une preuve : une toile tendue ou une toiture maillée y
 * ressemble aussi, un terrain plat ou de moins de huit mailles inclinées y échappe.
 */
import type { Contexte, Modele } from "./geometrie-libre.js";

/** Faces inclinées en dessous desquelles une forme n'est pas signalée. */
export const MAILLES_MIN = 8;

/** Nombre d'ensembles de mailles reliées qui ressemblent à un relief dans un contexte. */
export function reliefsDuContexte(c: Contexte): number {
  // Une maille a trois ou quatre côtés et n'est pas verticale ; une maille plate relie ses voisines sans compter.
  const mailles = Object.values(c.faces).filter((f) => f.exterieur.length <= 4 && !f.trous.length && Math.abs(f.normale.z) >= 0.1);
  const parBord = new Map<string, number[]>();
  const bords = (i: number) => mailles[i]!.exterieur.map((a, k, l) => { const b = l[(k + 1) % l.length]!; return a < b ? `${a}|${b}` : `${b}|${a}`; });
  mailles.forEach((_, i) => { for (const b of bords(i)) { const l = parBord.get(b); if (l) l.push(i); else parBord.set(b, [i]); } });
  const vues = new Uint8Array(mailles.length);
  let reliefs = 0;
  for (let depart = 0; depart < mailles.length; depart += 1) {
    if (vues[depart]) continue;
    vues[depart] = 1;
    const file = [depart], hauteurs = new Map<string, number>();
    let inclinees = 0, superpose = false;
    for (const i of file) {
      const f = mailles[i]!;
      if (Math.abs(f.normale.z) <= 1 - 1e-9) inclinees += 1;
      for (const id of f.exterieur) {
        const p = c.sommets[id]!.position, cle = `${p.x.toFixed(3)}|${p.y.toFixed(3)}`, h = hauteurs.get(cle);
        if (h !== undefined && Math.abs(h - p.z) > 1e-3) superpose = true;
        hauteurs.set(cle, p.z);
      }
      for (const b of bords(i)) for (const j of parBord.get(b)!) if (!vues[j]) { vues[j] = 1; file.push(j); }
    }
    if (inclinees >= MAILLES_MIN && !superpose) reliefs += 1;
  }
  return reliefs;
}

/** Nombre de formes de relief d'un dessin : racine, groupes et composants. */
export const reliefsPossibles = (m: Modele): number => [m.racine, ...Object.values(m.definitions).map((d) => d.contenu)].reduce((n, c) => n + reliefsDuContexte(c), 0);
