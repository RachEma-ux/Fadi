/**
 * Lot 7 — représentation en lecture seule d'une Planche hors de la Planche (vue 3D de l'Atelier, export IFC) :
 * un maillage triangulé en coordonnées monde par objet de la racine (groupe ou composant) et un maillage pour la
 * géométrie libre de la racine. Les solides (lot 6) sont maillés orientés vers l'extérieur avec leur volume ; les
 * objets non solides et les faces libres sont triangulés face par face, sans volume (« non évalué »).
 */
import { appliquer, composer, contexte, estSolide, matriceMonde, positionsFace, transformerNormale, type Contexte, type Face, type Id, type Matrice4, type Modele } from "./geometrie-libre.js";
import { maillageDuSolideControle, motifNonSolide, triangulerFaceControlee, volumeDuMaillage } from "./maillage.js";
import { normalize, type Vec3 } from "./vecteur.js";

export interface MaillagePlanche {
  /** Identifiant de l'occurrence, ou `"racine"` pour la géométrie libre. */
  readonly id: Id | "racine";
  readonly nom: string;
  readonly genre: "groupe" | "composant" | "racine";
  readonly solide: boolean;
  /** Volume (m³) des solides seulement ; `null` = non évalué. */
  readonly volume: number | null;
  /** Coordonnées monde, 3 par sommet. */
  readonly positions: readonly number[];
  /** Indices de sommets, 3 par triangle. */
  readonly triangles: readonly number[];
  /** Faces sans triangulation exacte (contour croisé ou dégénéré) : triangles d'affichage seulement, volume non évalué. */
  readonly facesNonTriangulees?: number;
  /** Matière recto de chaque triangle (celle de la face, sinon celle héritée de l'objet) ; sur demande, absente si rien n'est peint. */
  readonly matieres?: readonly (Id | null)[];
  /** Faces dont le verso a une autre matière que le recto ; sur demande, absent s'il n'y en a pas. */
  readonly versoOmis?: number;
}

/** Relevé des matières pendant la triangulation. */
interface ReleveMatieres { readonly parTriangle: (Id | null)[]; versoOmis: number }

const releverFace = (r: ReleveMatieres, f: Face, herite: Id | null, triangles: number): void => {
  const recto = f.materiauRecto ?? herite;
  if (f.materiauVerso !== undefined && f.materiauVerso !== recto) r.versoOmis++;
  for (let i = 0; i < triangles; i++) r.parTriangle.push(recto);
};
const matieresRelevees = (r: ReleveMatieres): Pick<MaillagePlanche, "matieres" | "versoOmis"> => ({
  ...(r.parTriangle.some((x) => x !== null) ? { matieres: r.parTriangle } : {}), ...(r.versoOmis ? { versoOmis: r.versoOmis } : {}),
});

/** Matières d'un solide déjà maillé : ses triangles suivent l'ordre de ses faces. */
function matieresDuSolide(m: Modele, occurrence: Id, facesParTriangle: readonly number[], herite: Id | null): Pick<MaillagePlanche, "matieres" | "versoOmis"> {
  const nombres = new Map<number, number>();
  for (const k of facesParTriangle) nombres.set(k, (nombres.get(k) ?? 0) + 1);
  const r: ReleveMatieres = { parTriangle: [], versoOmis: 0 };
  Object.values(contexte(m, occurrence).faces).forEach((f, k) => releverFace(r, f, herite, nombres.get(k) ?? 0));
  return matieresRelevees(r);
}

function triangulerContexte(m: Modele, c: Contexte, M: Matrice4 | null, positions: number[], triangles: number[], profondeur = 0, matieres?: { readonly releve: ReleveMatieres; readonly herite: Id | null }): number {
  if (profondeur > 32) return 0;
  let inexactes = 0;
  // Occurrences imbriquées (un groupe qui contient un composant…) : descendues avec leur transformation composée.
  for (const o of Object.values(c.occurrences)) {
    if (o.masquee) continue;
    const d = m.definitions[o.definition];
    if (d) inexactes += triangulerContexte(m, d.contenu, M ? composer(M, o.transformation) : o.transformation, positions, triangles, profondeur + 1, matieres && { releve: matieres.releve, herite: o.materiau ?? matieres.herite });
  }
  for (const f of Object.values(c.faces)) {
    if (f.masquee) continue;
    const p = positionsFace(c, f);
    const T = (q: Vec3): Vec3 => (M ? appliquer(M, q) : q);
    const exterieur = p.exterieur.map(T);
    const trous = p.trous.map((b) => b.map(T));
    const n = normalize(M ? transformerNormale(M, f.normale) : f.normale);
    const tous = [...exterieur, ...trous.flat()];
    const base = positions.length / 3;
    for (const q of tous) positions.push(q.x, q.y, q.z);
    const { triangles: tri, exacte } = triangulerFaceControlee(exterieur, trous, n);
    if (!exacte) inexactes++;
    for (let i = 0; i < tri.length; i += 3) triangles.push(base + (tri[i] as number), base + (tri[i + 1] as number), base + (tri[i + 2] as number));
    if (matieres) releverFace(matieres.releve, f, matieres.herite, tri.length / 3);
  }
  return inexactes;
}

/** Maillages des objets de la racine (masqués exclus) puis de la géométrie libre, dans un ordre stable (identifiants). */
export function maillagesPlanche(m: Modele, avec: { readonly matieres?: boolean } = {}): MaillagePlanche[] {
  const releve = (): ReleveMatieres => ({ parTriangle: [], versoOmis: 0 });
  const sortie: MaillagePlanche[] = [];
  const occurrences = Object.values(m.racine.occurrences)
    .filter((o) => !o.masquee)
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const o of occurrences) {
    const def = m.definitions[o.definition];
    if (!def) continue;
    const nom = o.nom ?? def.nom;
    if (!motifNonSolide(m, o.id) && estSolide(m, o.id)) {
      const { maillage: mesh, facesNonTriangulees } = maillageDuSolideControle(m, o.id);
      const n = facesNonTriangulees.length;
      sortie.push({ id: o.id, nom, genre: def.genre, solide: n === 0, volume: n ? null : volumeDuMaillage(mesh), positions: mesh.positions, triangles: mesh.triangles, ...(n ? { facesNonTriangulees: n } : {}), ...(avec.matieres ? matieresDuSolide(m, o.id, mesh.facesParTriangle ?? [], o.materiau ?? null) : {}) });
    } else {
      const positions: number[] = [];
      const triangles: number[] = [];
      const r = avec.matieres ? releve() : undefined;
      const inexactes = triangulerContexte(m, contexte(m, o.id), matriceMonde(m, o.id), positions, triangles, 0, r && { releve: r, herite: o.materiau ?? null });
      if (triangles.length) sortie.push({ id: o.id, nom, genre: def.genre, solide: false, volume: null, positions, triangles, ...(inexactes ? { facesNonTriangulees: inexactes } : {}), ...(r ? matieresRelevees(r) : {}) });
    }
  }
  const positions: number[] = [];
  const triangles: number[] = [];
  let inexactes = 0;
  const r = avec.matieres ? releve() : undefined;
  for (const f of Object.values(m.racine.faces)) if (!f.masquee) {
    inexactes = triangulerContexte(m, { ...m.racine, occurrences: {} }, null, positions, triangles, 0, r && { releve: r, herite: null });
    break;
  }
  if (triangles.length) sortie.push({ id: "racine", nom: "Géométrie libre", genre: "racine", solide: false, volume: null, positions, triangles, ...(inexactes ? { facesNonTriangulees: inexactes } : {}), ...(r ? matieresRelevees(r) : {}) });
  return sortie;
}
