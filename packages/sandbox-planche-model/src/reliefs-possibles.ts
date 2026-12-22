/**
 * Formes d'un dessin qui ressemblent à un relief : beaucoup de petits triangles inclinés, une seule hauteur par point du
 * sol. Un terrain éclaté avant que Fadi garde l'origine des objets, ou lu d'un fichier IFC qui ne le dit pas, n'est plus
 * qu'une géométrie ordinaire ; seule sa forme le signale encore.
 *
 * C'est un signalement pour une relecture humaine, jamais une preuve : une toile tendue ou une toiture maillée y
 * ressemble aussi, un terrain plat ou de quelques mailles y échappe.
 */
import type { Contexte, Modele } from "./geometrie-libre.js";

/** Triangles inclinés en dessous desquels une forme n'est pas signalée. */
const TRIANGLES_MIN = 8;
/** Part minimale des faces du contexte que ces triangles doivent former. */
const PART_MIN = 0.6;

export function reliefPossible(c: Contexte): boolean {
  const faces = Object.values(c.faces), hauteurs = new Map<string, number>();
  let inclines = 0, superpose = false;
  for (const f of faces) {
    // Ni horizontale ni verticale : la pente d'un sol, même faible.
    const z = Math.abs(f.normale.z);
    if (f.exterieur.length !== 3 || f.trous.length || z < 0.1 || z > 1 - 1e-9) continue;
    inclines += 1;
    for (const id of f.exterieur) {
      const p = c.sommets[id]!.position, cle = `${p.x.toFixed(3)}|${p.y.toFixed(3)}`, h = hauteurs.get(cle);
      if (h !== undefined && Math.abs(h - p.z) > 1e-3) superpose = true;
      hauteurs.set(cle, p.z);
    }
  }
  return inclines >= TRIANGLES_MIN && inclines >= PART_MIN * faces.length && !superpose;
}

/** Nombre de contextes d'un dessin (racine, groupes, composants) dont la forme ressemble à un relief. */
export const reliefsPossibles = (m: Modele): number => [m.racine, ...Object.values(m.definitions).map((d) => d.contenu)].filter(reliefPossible).length;
