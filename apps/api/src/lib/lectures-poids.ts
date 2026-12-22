/** Mémoire que prend une lecture à part une fois rendue à l'API, pose comprise : ce qui se refuse, ce qui attend son tour. */
import type { LectureIfc } from "@parcours/atelier-model";

/** Octets d'un élément lu, rendu à l'API puis posé dans l'étude : ordres de grandeur mesurés, arrondis au-dessus. */
const OCTETS = { objet: 6_000, triangle: 360, propriete: 320, point: 300, caractere: 3 } as const;

/** Mémoire (Mo) que prendra une lecture dans l'API, pose comprise. */
export function poidsLectureIfc(l: LectureIfc): number {
  let o = 0;
  const texte = (...t: (string | number | boolean | null | undefined)[]) => { for (const x of t) if (typeof x === "string") o += x.length * OCTETS.caractere; };
  for (const e of l.etages) {
    o += OCTETS.objet;
    texte(e.nom);
  }
  for (const p of l.produits) {
    o += OCTETS.objet + Math.max(p.maillage.indices.length / 3, p.maillage.positions.length / 9) * OCTETS.triangle;
    texte(p.nom, p.type, p.typeNom);
    for (const m of p.materiaux ?? []) {
      o += OCTETS.propriete;
      texte(m.nom);
    }
    for (const q of p.proprietes ?? []) {
      o += OCTETS.propriete;
      texte(q.ensemble, q.nom, q.valeur, q.mesure);
    }
  }
  for (const a of l.annotations ?? []) {
    o += OCTETS.objet;
    texte(a.nom);
    for (const t of a.textes) {
      o += OCTETS.objet;
      texte(t.texte);
    }
    for (const q of a.polylignes) o += OCTETS.objet + q.length * OCTETS.point;
  }
  return o / 1e6;
}

/** Le même poids pour les solides d'un fichier STEP : son texte suit chaque pose, sa géométrie est déjà calculée. */
export const poidsLectureStep = (solides: readonly { readonly maillage: { readonly indices: { readonly length: number } } }[], octets: number): number =>
  (octets * OCTETS.caractere + (solides.reduce((n, s) => n + s.maillage.indices.length, 0) / 3) * OCTETS.triangle) / 1e6;
