/**
 * PL1-231 : matières peintes de la Planche dans un export IFC. Pur : ni React, ni DOM.
 *
 * Seule une matière posée dans la Planche donne une couleur : une face sans matière part sans style, à la charge du
 * logiciel qui lit. Un objet de plusieurs matières est écrit en autant de corps partiels, chacun avec son style nommé.
 * Seul le recto est écrit ; les faces dont le verso a une autre matière sont comptées. La texture ne part pas.
 */
import { chaineIfc } from "./echanges-ifc.js";
import type { Id, Modele } from "./geometrie-libre.js";

/** Faces peintes : `matieres` = matières écrites, `versoOmis` = faces dont le verso, d'une autre matière, n'est pas écrit. */
export interface BilanMatieresIfc { readonly matieres: number; readonly versoOmis: number }

interface Corps { readonly positions: readonly number[]; readonly triangles: readonly number[] }
export interface CorpsPeint extends Corps { readonly materiau: Id | null }

/** Sépare un maillage par matière, sans changer le nombre de triangles ; un maillage d'une seule matière est rendu tel quel. */
export function separerParMatiere(mesh: Corps & { readonly matieres?: readonly (Id | null)[] }): CorpsPeint[] {
  const { positions, triangles, matieres } = mesh;
  const cles = [...new Set(matieres ?? [])].sort((a, b) => (a === null ? -1 : b === null ? 1 : a < b ? -1 : 1));
  if (cles.length < 2) return [{ positions, triangles, materiau: cles[0] ?? null }];
  return cles.map((materiau) => {
    const p: number[] = [];
    const t: number[] = [];
    const rangs = new Map<number, number>();
    matieres!.forEach((x, k) => {
      if (x !== materiau) return;
      for (const i of triangles.slice(k * 3, k * 3 + 3)) {
        let rang = rangs.get(i);
        if (rang === undefined) {
          rang = rangs.size;
          rangs.set(i, rang);
          p.push(positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!);
        }
        t.push(rang);
      }
    });
    return { positions: p, triangles: t, materiau };
  });
}

/**
 * Peintre d'un fichier : rend l'écriture du style d'un corps. Un style par matière, partagé par tous ses corps ; une
 * matière absente du modèle ou de couleur illisible n'écrit rien.
 */
export function peintreIfc(m: Modele, e: (ligne: string) => number, ifc2x3: boolean): { readonly peindre: (corps: number, materiau: Id | null) => void; readonly matieres: () => number } {
  const styles = new Map<Id, number>();
  const decimal = (x: number) => (Number.isInteger(x) ? `${x}.` : String(Math.round(x * 1e6) / 1e6));
  const styleDe = (id: Id): number | null => {
    const deja = styles.get(id);
    if (deja !== undefined) return deja;
    const mat = m.annotations?.materiaux?.[id];
    const hex = mat && /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(mat.couleur);
    if (!hex) return null;
    const couleur = e(`IFCCOLOURRGB($,${hex.slice(1, 4).map((x) => decimal(parseInt(x, 16) / 255)).join(",")})`);
    const transparence = mat.opacite !== undefined && mat.opacite < 1 ? 1 - mat.opacite : 0;
    const rendu = e(`IFCSURFACESTYLERENDERING(#${couleur},${decimal(transparence)},$,$,$,$,$,$,.NOTDEFINED.)`);
    const surface = e(`IFCSURFACESTYLE(${chaineIfc(mat.nom)},.BOTH.,(#${rendu}))`);
    // IFC2X3 passe par une affectation de style ; IFC4 l'a dépréciée et IFC4X3 l'a retirée.
    const style = ifc2x3 ? e(`IFCPRESENTATIONSTYLEASSIGNMENT((#${surface}))`) : surface;
    styles.set(id, style);
    return style;
  };
  return {
    peindre: (corps, materiau) => {
      const style = materiau === null ? null : styleDe(materiau);
      if (style !== null) e(`IFCSTYLEDITEM(#${corps},(#${style}),$)`);
    },
    matieres: () => styles.size,
  };
}
