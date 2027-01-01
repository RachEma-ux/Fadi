/**
 * Lot 7 — représentation en lecture seule d'une Planche hors de la Planche (vue 3D de l'Atelier, export IFC) :
 * un maillage triangulé en coordonnées monde par objet de la racine (groupe ou composant) et un maillage pour la
 * géométrie libre de la racine. Les solides (lot 6) sont maillés orientés vers l'extérieur avec leur volume ; les
 * objets non solides et les faces libres sont triangulés face par face, sans volume (« non évalué »).
 */
import { creditsDesObjets, creditsLibres } from "./origine-objets.js";
import { appliquer, composer, contexte, estSolide, matriceMonde, positionsFace, transformerNormale, type Arete, type Contexte, type Face, type Id, type Matrice4, type Modele } from "./geometrie-libre.js";
import { maillageDuSolideControle, motifNonSolide, translaterMaillage, triangulerFaceControlee, volumeDuMaillage, type Maillage } from "./maillage.js";
import { normalize, v3, type Vec3 } from "./vecteur.js";
import { modeleCompte } from "./variantes-vue.js";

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

/** Matières d'un solide déjà maillé, triangle par triangle ; `herite` = matière de l'objet qui le porte. */
export function matieresDuSolide(m: Modele, occurrence: Id, mesh: Maillage, herite: Id | null = null): Pick<MaillagePlanche, "matieres" | "versoOmis"> {
  const c = contexte(m, occurrence);
  const nombres = new Map<number, number>();
  for (const k of mesh.facesParTriangle ?? []) nombres.set(k, (nombres.get(k) ?? 0) + 1);
  const r: ReleveMatieres = { parTriangle: [], versoOmis: 0 };
  // Les triangles d'un solide suivent l'ordre de ses faces.
  Object.values(c.faces).forEach((f, k) => releverFace(r, f, herite, nombres.get(k) ?? 0));
  return matieresRelevees(r);
}

function triangulerContexte(m: Modele, c: Contexte, M: Matrice4 | null, positions: number[], triangles: number[], profondeur = 0, facesParTriangle?: Id[], matieres?: { readonly releve: ReleveMatieres; readonly herite: Id | null }): number {
  if (profondeur > 32) return 0;
  let inexactes = 0;
  // Occurrences imbriquées (un groupe qui contient un composant…) : descendues avec leur transformation composée.
  for (const o of Object.values(c.occurrences)) {
    if (o.masquee) continue;
    const d = m.definitions[o.definition];
    if (d) inexactes += triangulerContexte(m, d.contenu, M ? composer(M, o.transformation) : o.transformation, positions, triangles, profondeur + 1, facesParTriangle, matieres && { releve: matieres.releve, herite: o.materiau ?? matieres.herite });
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
    for (let i = 0; i < tri.length; i += 3) {
      triangles.push(base + (tri[i] as number), base + (tri[i + 1] as number), base + (tri[i + 2] as number));
      facesParTriangle?.push(f.id);
    }
    if (matieres) releverFace(matieres.releve, f, matieres.herite, tri.length / 3);
  }
  return inexactes;
}

/** Maillages des objets de la racine (masqués exclus) puis de la géométrie libre, dans un ordre stable (identifiants). */
export function maillagesPlanche(m: Modele, avec: { readonly matieres?: boolean } = {}): MaillagePlanche[] {
  const releve = (): ReleveMatieres => ({ parTriangle: [], versoOmis: 0 });
  m = modeleCompte(m);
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
      sortie.push({ id: o.id, nom, genre: def.genre, solide: n === 0, volume: n ? null : volumeDuMaillage(mesh), positions: mesh.positions, triangles: mesh.triangles, ...(n ? { facesNonTriangulees: n } : {}), ...(avec.matieres ? matieresDuSolide(m, o.id, mesh, o.materiau ?? null) : {}) });
    } else {
      const positions: number[] = [];
      const triangles: number[] = [];
      const r = avec.matieres ? releve() : undefined;
      const inexactes = triangulerContexte(m, contexte(m, o.id), matriceMonde(m, o.id), positions, triangles, 0, undefined, r && { releve: r, herite: o.materiau ?? null });
      if (triangles.length) sortie.push({ id: o.id, nom, genre: def.genre, solide: false, volume: null, positions, triangles, ...(inexactes ? { facesNonTriangulees: inexactes } : {}), ...(r ? matieresRelevees(r) : {}) });
    }
  }
  const positions: number[] = [];
  const triangles: number[] = [];
  let inexactes = 0;
  const r = avec.matieres ? releve() : undefined;
  for (const f of Object.values(m.racine.faces)) if (!f.masquee) {
    inexactes = triangulerContexte(m, { ...m.racine, occurrences: {} }, null, positions, triangles, 0, undefined, r && { releve: r, herite: null });
    break;
  }
  if (triangles.length) sortie.push({ id: "racine", nom: "Géométrie libre", genre: "racine", solide: false, volume: null, positions, triangles, ...(inexactes ? { facesNonTriangulees: inexactes } : {}), ...(r ? matieresRelevees(r) : {}) });
  return sortie;
}

export type CibleImpression =
  | { readonly genre: "objet"; readonly chemin: readonly Id[] }
  | { readonly genre: "face" | "arete" | "annotation"; readonly chemin: readonly Id[]; readonly id: Id };

/** Entités hors maillage, comptées pour prévenir avant un export. */
export interface OmisExport {
  /** Arêtes sans face dans le périmètre du format ; pour l'impression, seules les faces maillées les couvrent. */
  readonly aretesLibres: number;
  readonly annotations: number;
}

export function aretesLibresDe(c: Contexte, retenir: (arete: Arete) => boolean = () => true, facesBordantes: readonly Face[] = Object.values(c.faces)): number {
  const candidates = Object.values(c.aretes).filter(retenir);
  if (!candidates.length) return 0;
  const bordees = new Set<string>();
  const cle = (a: Id, b: Id) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  for (const f of facesBordantes) for (const b of [f.exterieur, ...f.trous]) for (let i = 0; i < b.length; i++) bordees.add(cle(b[i]!, b[(i + 1) % b.length]!));
  return candidates.filter((a) => !bordees.has(cle(a.a, a.b))).length;
}

export interface MaillageImpression extends MaillagePlanche {
  /** Chemin physique, distingue deux instances d'une même définition. Vide à la racine. */
  readonly chemin: readonly Id[];
  readonly facesParTriangle: readonly Id[];
  /** Enveloppe fermée par la topologie native, sans volume. */
  readonly volumeNul?: true;
}

/** Volume d'une enveloppe fermée, indépendant de l'éloignement de l'origine du projet. */
export function volumePourImpression(mesh: Pick<MaillageImpression, "positions" | "triangles">): number {
  if (!mesh.triangles.length) return 0;
  const i = 3 * mesh.triangles[0]!;
  const versOrigine = v3(-mesh.positions[i]!, -mesh.positions[i + 1]!, -mesh.positions[i + 2]!);
  return Math.abs(volumeDuMaillage(translaterMaillage(mesh, versOrigine)));
}

const cleChemin = (chemin: readonly Id[]): string => JSON.stringify(chemin);
const ordreId = (a: { id: Id }, b: { id: Id }): number => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

export interface DonneesImpression {
  readonly maillages: MaillageImpression[];
  readonly omis: OmisExport;
  /** Crédits du relief que montrent ces maillages ; absent : aucun. */
  readonly credits?: readonly string[];
}

/** Le maillage et les omissions sont calculés sur les mêmes chemins physiques visibles. */
export function donneesPourImpression(m: Modele, cibles: "tout" | readonly CibleImpression[]): DonneesImpression {
  const branches = new Set<string>();
  const objets = new Set<string>();
  const entites = new Map<string, { face: Set<Id>; arete: Set<Id>; annotation: Set<Id> }>();
  if (cibles !== "tout") for (const c of cibles) {
    for (let i = 1; i <= c.chemin.length; i++) branches.add(cleChemin(c.chemin.slice(0, i)));
    const cle = cleChemin(c.chemin);
    if (c.genre === "objet") {
      if (c.chemin.length) objets.add(cle);
    } else {
      const ids = entites.get(cle) ?? { face: new Set<Id>(), arete: new Set<Id>(), annotation: new Set<Id>() };
      ids[c.genre].add(c.id);
      entites.set(cle, ids);
    }
  }
  const annotationsParChemin = new Map<string, Id[]>();
  const an = m.annotations;
  for (const annotation of [...Object.values(an?.guides ?? {}), ...Object.values(an?.cotes ?? {}), ...Object.values(an?.textes ?? {})]) {
    const cle = cleChemin("chemin" in annotation ? annotation.chemin ?? [] : []);
    const ids = annotationsParChemin.get(cle) ?? [];
    ids.push(annotation.id);
    annotationsParChemin.set(cle, ids);
  }
  const resultat: MaillageImpression[] = [];
  let aretesLibres = 0;
  let annotations = 0;
  function lire(c: Contexte, chemin: Id[], M: Matrice4 | null, genre: MaillagePlanche["genre"], nom: string, branche: boolean): void {
    if (chemin.length > 32) return;
    const cle = cleChemin(chemin);
    const tout = branche || objets.has(cle);
    const prises = entites.get(cle);
    if (tout || prises?.annotation.size) {
      for (const id of annotationsParChemin.get(cle) ?? []) if (tout || prises?.annotation.has(id)) annotations++;
    }
    const explicites = prises?.face;
    const retenues = tout || explicites?.size ? Object.values(c.faces).filter((f) => !f.masquee && (tout || explicites?.has(f.id))) : [];
    let maillage: MaillageImpression | undefined;
    if (retenues.length) {
      const id = chemin.at(-1) ?? "racine";
      const solide = chemin.length > 0 && retenues.length === Object.keys(c.faces).length && !motifNonSolide(m, id) && estSolide(m, id);
      if (solide) {
        const { maillage: mesh, facesNonTriangulees } = maillageDuSolideControle(m, id, M);
        const n = facesNonTriangulees.length;
        // maillageDuSolideControle numérote selon Object.values(c.faces), pas selon les IDs ni leur tri.
        const nomsFaces = Object.values(c.faces).map((f) => f.id);
        const facesParTriangle = (mesh.facesParTriangle ?? []).map((index) => nomsFaces[index]!);
        const calcule = volumePourImpression(mesh);
        const volume = !n && Number.isFinite(calcule) ? calcule : null;
        maillage = {
          id, chemin, nom, genre, solide: volume !== null && volume > 0, volume,
          ...(volume === 0 ? { volumeNul: true as const } : {}),
          positions: mesh.positions, triangles: mesh.triangles, facesParTriangle,
          ...(n ? { facesNonTriangulees: n } : {}),
        };
      } else {
        const positions: number[] = [], triangles: number[] = [], facesParTriangle: Id[] = [];
        const inexactes = triangulerContexte(m, { ...c, occurrences: {}, faces: Object.fromEntries(retenues.map((f) => [f.id, f])) }, M, positions, triangles, 0, facesParTriangle);
        if (triangles.length) maillage = { id, chemin, nom, genre, solide: false, volume: null, positions, triangles, facesParTriangle, ...(inexactes ? { facesNonTriangulees: inexactes } : {}) };
      }
    }
    if (maillage) resultat.push(maillage);
    if (tout || prises?.arete.size) {
      // Une face dont la triangulation ne produit rien ne couvre aucune de ses arêtes dans le STL.
      const facesMaillees = new Set(maillage?.facesParTriangle);
      const bordantes = retenues.filter((f) => facesMaillees.has(f.id));
      aretesLibres += aretesLibresDe(c, (a) => !a.masquee && (tout || prises?.arete.has(a.id) === true), bordantes);
    }
    for (const o of Object.values(c.occurrences).sort(ordreId)) {
      if (o.masquee) continue;
      const p = [...chemin, o.id];
      if (!tout && cibles !== "tout" && !branches.has(cleChemin(p))) continue;
      const d = m.definitions[o.definition];
      if (d) lire(d.contenu, p, M ? composer(M, o.transformation) : o.transformation, d.genre, o.nom ?? d.nom, tout);
    }
  }
  lire(m.racine, [], null, "racine", "Géométrie libre", cibles === "tout");
  const objetsRacine = [...new Set(resultat.flatMap((x) => x.chemin[0] ?? []))];
  const credits = [...new Set([...(resultat.some((x) => !x.chemin.length) ? creditsLibres(m) : []), ...creditsDesObjets(m)(objetsRacine)])];
  return { maillages: resultat, omis: { aretesLibres, annotations }, ...(credits.length ? { credits } : {}) };
}

/** Un seul maillage par chemin visible et physique. Une sélection vide n'exporte rien. */
export function maillagesPourImpression(m: Modele, cibles: "tout" | readonly CibleImpression[]): MaillageImpression[] {
  return donneesPourImpression(m, cibles).maillages;
}
