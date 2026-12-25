/**
 * X-401 : matières peintes des Planches posées, dans l'export IFC de l'Atelier. Pur : ni React, ni DOM.
 *
 * Seule une matière posée dans la Planche donne une couleur : une face sans matière part sans style, à la charge du
 * logiciel qui lit. Un objet de plusieurs matières est écrit en autant de corps partiels, chacun avec son style nommé.
 */
import type { MaillagePlanche, Modele } from "@parcours/planche-model";

export interface CorpsPeint { readonly positions: readonly number[]; readonly triangles: readonly number[]; readonly materiau: string | null }

/** Sépare un maillage par matière, sans changer le nombre de triangles ; un maillage d'une seule matière est rendu tel quel. */
export function separerParMatiere(mesh: Pick<MaillagePlanche, "positions" | "triangles" | "matieres">): CorpsPeint[] {
  const { positions, triangles, matieres } = mesh;
  const cles = [...new Set(matieres ?? [])].sort((a, b) => (a === null ? -1 : b === null ? 1 : a < b ? -1 : 1));
  if (cles.length < 2) return [{ positions, triangles, materiau: cles[0] ?? null }];
  return cles.map((materiau) => {
    const p: number[] = [], t: number[] = [];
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
 * Styles d'un fichier : un seul par nom, couleur et transparence, partagé par toutes les Planches. Une matière absente du
 * modèle, sans nom ou de couleur illisible n'écrit rien (`null`).
 */
export function stylesDesMatieres(ajouter: (ligne: string) => number, step: { readonly chaine: (t: string) => string; readonly reel: (v: number) => string }): (m: Modele, materiau: string) => number | null {
  const styles = new Map<string, number>();
  return (m, materiau) => {
    // Les annotations d'une Planche reçue ne sont contrôlées que dans leur forme générale : chaque champ l'est ici.
    const mat = m.annotations?.materiaux?.[materiau] as { nom?: unknown; couleur?: unknown; opacite?: unknown } | undefined;
    const hex = typeof mat?.couleur === "string" ? /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(mat.couleur) : null;
    if (!mat || !hex || typeof mat.nom !== "string" || !mat.nom.trim()) return null;
    const transparence = typeof mat.opacite === "number" && mat.opacite >= 0 && mat.opacite < 1 ? 1 - mat.opacite : 0;
    const cle = JSON.stringify([mat.nom, hex[0].toLowerCase(), transparence]);
    const deja = styles.get(cle);
    if (deja !== undefined) return deja;
    const reel = (x: number) => step.reel(Math.round(x * 1e6) / 1e6);
    const couleur = ajouter(`IFCCOLOURRGB($,${hex.slice(1, 4).map((x) => reel(parseInt(x, 16) / 255)).join(",")})`);
    const rendu = ajouter(`IFCSURFACESTYLERENDERING(#${couleur},${reel(transparence)},$,$,$,$,$,$,.NOTDEFINED.)`);
    const style = ajouter(`IFCSURFACESTYLE(${step.chaine(mat.nom)},.BOTH.,(#${rendu}))`);
    styles.set(cle, style);
    return style;
  };
}
