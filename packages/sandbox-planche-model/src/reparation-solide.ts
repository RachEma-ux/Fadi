/**
 * Réparer un solide ouvert (famille F06 Réparation et nettoyage, lot 3, point 67).
 *
 * - `diagnostiquerSolide` dit pourquoi un groupe ou un composant n'est pas un solide, motif par motif, sans rien modifier :
 *   trous (arêtes de bord), bords à souder, arêtes bordant plus de deux faces, faces intérieures, arêtes isolées, faces
 *   retournées. C'est le diagnostic que la famille F04 affiche (arêtes en défaut surlignées) : une seule fonction.
 * - `reparerSolide` applique les motifs choisis en un pas, dans la définition (un composant change dans toutes ses
 *   occurrences) ; si l'objet resterait ouvert, il refuse avec le diagnostic restant et rien ne change.
 */
import { reglagesControle, supprimerFacesInterieures, facesInterieures } from "./controle-l3.js";
import {
  type Contexte,
  type Face,
  type Id,
  type Modele,
  type Resultat,
  ajouterFaceContour,
  contexte,
  deplacer,
  effacerAretes,
  estSolide,
  inverserFaces,
  orienterFaces,
  positionsFace,
} from "./geometrie-libre.js";
import { type Vec3, TOL, add, cross, dist, dot, len, normalize, sub, v3 } from "./vecteur.js";

/** Motifs réparables, dans l'ordre où la réparation les applique. */
export const MOTIFS_REPARATION = ["souder", "interieures", "isolees", "trous", "orienter"] as const;
export type MotifReparation = (typeof MOTIFS_REPARATION)[number];

export interface TrouSolide {
  /** Arêtes de bord du trou, dans l'ordre du contour. */
  readonly aretes: readonly Id[];
  /** Sommets du contour, dans le sens qui prolonge les faces voisines. */
  readonly sommets: readonly Id[];
  /** Contour plan (il se bouche) ou non (il relève des surfaces libres). */
  readonly plan: boolean;
}

export interface DiagnosticSolide {
  readonly solide: boolean;
  /** Groupes ou composants contenus : l'objet n'est pas réparable tel quel (motif rendu, rien à cocher). */
  readonly sousObjets: number;
  /** Arêtes bordant une seule face. */
  readonly bords: readonly Id[];
  /** Trous : contours fermés d'arêtes de bord ; une chaîne qui ne se referme pas compte comme trou non plan. */
  readonly trous: readonly TrouSolide[];
  /** Paires de sommets de bord distants de plus de 0 et d'au plus la tolérance. */
  readonly bordsProches: readonly (readonly [Id, Id, number])[];
  /** Arêtes bordant plus de deux faces. */
  readonly multiples: readonly Id[];
  /** Faces intérieures (chacune de leurs arêtes borde au moins trois faces). */
  readonly interieures: readonly Id[];
  /** Arêtes qui ne bordent aucune face. */
  readonly isolees: readonly Id[];
  /** Faces orientées à l'inverse de leurs voisines (le plus petit des deux camps de chaque morceau). */
  readonly retournees: readonly Id[];
}

const cle = (a: Id, b: Id): string => (a < b ? `${a}|${b}` : `${b}|${a}`);
const pos = (c: Contexte, s: Id): Vec3 => c.sommets[s]?.position ?? v3(0, 0, 0);

/** Pour chaque arête (clé de ses sommets), les faces qui la bordent et le sens où chacune la parcourt. */
function usagesAretes(c: Contexte): Map<string, { face: Id; de: Id }[]> {
  const u = new Map<string, { face: Id; de: Id }[]>();
  for (const f of Object.values(c.faces)) {
    // Le sens d'une face est sa normale ; ses contours sont rangés dans un ordre quelconque : le sens de parcours retenu
    // est celui qui tourne autour de la normale (règle de la main droite). Les trous tournent en sens inverse.
    const ext = f.exterieur.map((s) => pos(c, s));
    const direct = dot(newell(ext), f.normale) >= 0;
    [f.exterieur, ...f.trous].forEach((b, k) => {
      const tourne = k === 0 ? direct : dot(newell(b.map((s) => pos(c, s))), f.normale) < 0;
      for (let i = 0; i < b.length; i++) {
        const x = b[i] as Id;
        const y = b[(i + 1) % b.length] as Id;
        const de = tourne ? x : y;
        const kk = cle(x, y);
        const l = u.get(kk);
        if (l) l.push({ face: f.id, de });
        else u.set(kk, [{ face: f.id, de }]);
      }
    });
  }
  return u;
}

/** Normale de Newell (non normée) d'un contour ordonné. */
function newell(ps: readonly Vec3[]): Vec3 {
  let n = v3(0, 0, 0);
  for (let i = 0; i < ps.length; i++) n = add(n, cross(ps[i] as Vec3, ps[(i + 1) % ps.length] as Vec3));
  return n;
}

/** Faces à retourner pour une orientation cohérente : dans chaque morceau, le plus petit des deux camps. */
function facesRetournees(c: Contexte, usages: Map<string, { face: Id; de: Id }[]>): Id[] {
  const voisins = new Map<Id, { g: Id; meme: boolean }[]>();
  for (const l of usages.values()) {
    if (l.length !== 2) continue;
    const [p, q] = l as [{ face: Id; de: Id }, { face: Id; de: Id }];
    if (p.face === q.face) continue;
    // Deux faces bien orientées parcourent l'arête partagée en sens contraires.
    const meme = p.de !== q.de;
    voisins.set(p.face, [...(voisins.get(p.face) ?? []), { g: q.face, meme }]);
    voisins.set(q.face, [...(voisins.get(q.face) ?? []), { g: p.face, meme }]);
  }
  const camp = new Map<Id, 0 | 1>();
  const sortie: Id[] = [];
  for (const depart of Object.keys(c.faces).sort()) {
    if (camp.has(depart)) continue;
    camp.set(depart, 0);
    const morceau = [depart];
    const file = [depart];
    while (file.length) {
      const f = file.shift() as Id;
      for (const { g, meme } of voisins.get(f) ?? []) {
        if (camp.has(g)) continue;
        camp.set(g, meme ? camp.get(f)! : camp.get(f) === 0 ? 1 : 0);
        morceau.push(g);
        file.push(g);
      }
    }
    const un = morceau.filter((f) => camp.get(f) === 1);
    const zero = morceau.filter((f) => camp.get(f) === 0);
    sortie.push(...(un.length <= zero.length ? un : zero));
  }
  return sortie.sort();
}

/** Contour plan : tous ses points à moins de 1e-6 m du plan moyen (normale de Newell). */
function estPlan(ps: readonly Vec3[]): boolean {
  let n = v3(0, 0, 0);
  for (let i = 0; i < ps.length; i++) n = add(n, cross(ps[i] as Vec3, ps[(i + 1) % ps.length] as Vec3));
  if (len(n) <= 1e-12) return false;
  const u = normalize(n);
  const o = ps[0] as Vec3;
  return ps.every((p) => Math.abs(dot(sub(p, o), u)) <= 1e-6);
}

/**
 * Trous : les arêtes de bord chaînées en contours (sans tenir compte du sens, les faces voisines pouvant être mal
 * orientées), puis chaque contour tourné à l'inverse de la face qui borde sa première arête.
 */
function trousDe(c: Contexte, bords: readonly Id[], usages: Map<string, { face: Id; de: Id }[]>): TrouSolide[] {
  const voisins = new Map<Id, { vers: Id; arete: Id }[]>();
  for (const id of bords) {
    const a = c.aretes[id]!;
    voisins.set(a.a, [...(voisins.get(a.a) ?? []), { vers: a.b, arete: id }]);
    voisins.set(a.b, [...(voisins.get(a.b) ?? []), { vers: a.a, arete: id }]);
  }
  const prises = new Set<Id>();
  const trous: TrouSolide[] = [];
  for (const id of [...bords].sort()) {
    if (prises.has(id)) continue;
    const a = c.aretes[id]!;
    // La face voisine parcourt la première arête de `de` vers l'autre bout : le trou la parcourt en sens inverse.
    const u = usages.get(cle(a.a, a.b))?.[0];
    const debut = u ? (u.de === a.a ? a.b : a.a) : a.a;
    const second = debut === a.a ? a.b : a.a;
    prises.add(id);
    const sommets: Id[] = [debut, second];
    const aretes: Id[] = [id];
    let ici = second;
    let ferme = false;
    for (let garde = 0; garde <= bords.length; garde++) {
      const pas = (voisins.get(ici) ?? []).find((x) => !prises.has(x.arete));
      if (!pas) break;
      prises.add(pas.arete);
      aretes.push(pas.arete);
      if (pas.vers === debut) {
        ferme = true;
        break;
      }
      sommets.push(pas.vers);
      ici = pas.vers;
    }
    trous.push({ aretes, sommets, plan: ferme && sommets.length >= 3 && estPlan(sommets.map((s) => pos(c, s))) });
  }
  return trous;
}

export type MotifAreteSolide = "bords" | "multiples" | "isolees";

/** Même incidence qu'en Réparation, sans rechercher les soudures ni construire les trous. */
function classerAretes(c: Contexte, usages = usagesAretes(c)) {
  const groupes: Record<MotifAreteSolide, Id[]> = { bords: [], multiples: [], isolees: [] };
  for (const a of Object.values(c.aretes)) {
    const n = usages.get(cle(a.a, a.b))?.length ?? 0;
    if (n === 1) groupes.bords.push(a.id);
    else if (n > 2) groupes.multiples.push(a.id);
    else if (n === 0) groupes.isolees.push(a.id);
  }
  for (const ids of Object.values(groupes)) ids.sort();
  return groupes;
}

/** Défauts d'incidence d'un groupe simple, dans le repère de sa définition. */
export function segmentsAretesSolide(m: Modele, occurrence: Id) {
  const c = contexte(m, occurrence);
  if (!Object.keys(c.faces).length || Object.keys(c.occurrences).length) return [];
  const groupes = classerAretes(c);
  return (Object.keys(groupes) as MotifAreteSolide[]).flatMap(motif =>
    groupes[motif].map(id => ({ id, motif, segment: [pos(c, c.aretes[id]!.a), pos(c, c.aretes[id]!.b)] as const })));
}

/**
 * Diagnostic d'un groupe ou d'un composant (F06, lot 3) : pourquoi il n'est pas un solide, motif par motif. Rien n'est
 * modifié. `tolerance` (m) borne les bords à souder ; par défaut, celle des sommets presque confondus du Contrôle.
 */
export function diagnostiquerSolide(m: Modele, occurrence: Id, tolerance: number = reglagesControle(m).confondus): DiagnosticSolide {
  const c = contexte(m, occurrence);
  const usages = usagesAretes(c);
  const { bords, multiples, isolees } = classerAretes(c, usages);
  const sommetsBord = [...new Set(bords.flatMap((id) => [c.aretes[id]!.a, c.aretes[id]!.b]))].sort();
  const bordsProches: [Id, Id, number][] = [];
  const pris = new Set<Id>();
  for (let i = 0; i < sommetsBord.length; i++) {
    const s = sommetsBord[i] as Id;
    if (pris.has(s)) continue;
    for (let j = i + 1; j < sommetsBord.length; j++) {
      const t = sommetsBord[j] as Id;
      if (pris.has(t)) continue;
      const d = dist(pos(c, s), pos(c, t));
      if (d > TOL && d <= tolerance + TOL) {
        bordsProches.push([s, t, d]);
        pris.add(t);
      }
    }
  }
  const sousObjets = Object.keys(c.occurrences).length;
  return {
    solide: estSolide(m, occurrence),
    sousObjets,
    bords,
    trous: trousDe(c, bords, usages),
    bordsProches,
    multiples,
    interieures: [...facesInterieures(m, occurrence)].sort(),
    isolees,
    retournees: facesRetournees(c, usages),
  };
}

/** Réparation refusée : l'objet resterait ouvert ; `reste` dit pourquoi. Rien n'a changé. */
export class ReparationRefusee extends RangeError {
  constructor(readonly reste: DiagnosticSolide) {
    super("Réparation refusée : l'objet resterait ouvert.");
    this.name = "ReparationRefusee";
  }
}

export interface BilanReparation {
  readonly soudures: number;
  readonly interieures: number;
  readonly isolees: number;
  readonly trous: number;
  readonly retournees: number;
}

/** Normale de Newell d'un contour ordonné. */
function normaleContour(ps: readonly Vec3[]): Vec3 {
  let n = v3(0, 0, 0);
  for (let i = 0; i < ps.length; i++) n = add(n, cross(ps[i] as Vec3, ps[(i + 1) % ps.length] as Vec3));
  return normalize(n);
}

/** Coques : faces reliées par leurs arêtes partagées, chacune orientée à part (deux sphères d'un même groupe). */
function coquesDe(c: Contexte): Id[][] {
  const parArete = new Map<string, Id[]>();
  for (const f of Object.values(c.faces) as Face[])
    for (const b of [f.exterieur, ...f.trous])
      b.forEach((u, i) => {
        const w = b[(i + 1) % b.length] as Id;
        const k = u < w ? `${u}|${w}` : `${w}|${u}`;
        parArete.set(k, [...(parArete.get(k) ?? []), f.id]);
      });
  const voisins = new Map<Id, Set<Id>>();
  for (const l of parArete.values()) for (const a of l) for (const b of l) if (a !== b) (voisins.get(a) ?? voisins.set(a, new Set()).get(a)!).add(b);
  const vues = new Set<Id>();
  const coques: Id[][] = [];
  for (const depart of Object.keys(c.faces).sort()) {
    if (vues.has(depart)) continue;
    vues.add(depart);
    const coque = [depart];
    for (let i = 0; i < coque.length; i++)
      for (const g of voisins.get(coque[i] as Id) ?? []) if (!vues.has(g)) {
        vues.add(g);
        coque.push(g);
      }
    coques.push(coque.sort());
  }
  return coques;
}

/** Volume signé (normale × aire × distance) : positif quand les faces regardent vers l'extérieur. */
function volumeSigne(c: Contexte, ids?: readonly Id[]): number {
  let v = 0;
  const liste = ids ? ids.map((id) => c.faces[id]).filter((f): f is Face => !!f) : (Object.values(c.faces) as Face[]);
  for (const f of liste) {
    const p = positionsFace(c, f);
    const boucles = [p.exterieur, ...p.trous];
    let a = 0;
    boucles.forEach((b, k) => {
      let s = v3(0, 0, 0);
      for (let i = 0; i < b.length; i++) s = add(s, cross(b[i] as Vec3, b[(i + 1) % b.length] as Vec3));
      a += ((k === 0 ? 1 : -1) * Math.abs(dot(s, f.normale))) / 2;
    });
    v += (dot(f.normale, p.exterieur[0] as Vec3) * a) / 3;
  }
  return v;
}

/**
 * Répare un groupe ou un composant (F06, lot 3) en un pas, motif par motif : souder les bords proches (sur le premier
 * sommet), retirer les faces intérieures, retirer les arêtes isolées, boucher les trous plans, orienter toutes les faces
 * vers l'extérieur. Le travail se fait dans la définition : un composant change dans toutes ses occurrences, matières,
 * balise et niveau gardés. Si l'objet n'est pas un solide à la fin, `ReparationRefusee` avec le diagnostic restant.
 */
export function reparerSolide(
  m: Modele,
  occurrence: Id,
  motifs: Iterable<MotifReparation> = MOTIFS_REPARATION,
  tolerance: number = reglagesControle(m).confondus,
): Resultat & { bilan: BilanReparation } {
  const choisis = new Set(motifs);
  const opt = { dans: occurrence };
  const d0 = diagnostiquerSolide(m, occurrence, tolerance);
  if (d0.sousObjets > 0) throw new ReparationRefusee(d0);
  let r: Resultat = { modele: m } as Resultat;
  let soudures = 0;
  if (choisis.has("souder")) {
    for (const [a, b] of d0.bordsProches) {
      const c = contexte(r.modele, occurrence);
      if (!c.sommets[a] || !c.sommets[b]) continue;
      r = deplacer(r.modele, [b], sub(pos(c, a), pos(c, b)), opt);
      soudures++;
    }
  }
  let interieures = 0;
  if (choisis.has("interieures")) {
    const x = supprimerFacesInterieures(r.modele, occurrence);
    interieures = x.faces;
    r = x;
  }
  let isolees = 0;
  if (choisis.has("isolees")) {
    const d = diagnostiquerSolide(r.modele, occurrence, tolerance);
    if (d.isolees.length) r = effacerAretes(r.modele, d.isolees, opt);
    isolees = d.isolees.length;
  }
  let trous = 0;
  if (choisis.has("trous")) {
    const d = diagnostiquerSolide(r.modele, occurrence, tolerance);
    for (const t of d.trous.filter((x) => x.plan)) {
      const c = contexte(r.modele, occurrence);
      const ps = t.sommets.map((s) => pos(c, s));
      r = ajouterFaceContour(r.modele, ps, normaleContour(ps), opt);
      trous++;
    }
  }
  let retournees = 0;
  if (choisis.has("orienter")) {
    const d = diagnostiquerSolide(r.modele, occurrence, tolerance);
    const aRetourner = new Set(d.retournees);
    // Chaque coque est orientée à part, depuis une de ses faces bien orientées (sinon la première).
    const coques = coquesDe(contexte(r.modele, occurrence));
    for (const coque of coques) {
      if (!coque.some((f) => aRetourner.has(f))) continue;
      r = orienterFaces(r.modele, coque.find((f) => !aRetourner.has(f)) ?? (coque[0] as Id), opt);
    }
    retournees = d.retournees.length;
    // Une fois fermé et cohérent, l'extérieur est défini : retourner toute coque dont les faces regardent vers l'intérieur.
    if (estSolide(r.modele, occurrence)) {
      for (const coque of coques) {
        const c = contexte(r.modele, occurrence);
        if (volumeSigne(c, coque) >= 0) continue;
        r = inverserFaces(r.modele, coque, opt);
        const dedans = coque.filter((f) => aRetourner.has(f)).length;
        retournees += coque.length - 2 * dedans;
      }
    }
  }
  const fin = diagnostiquerSolide(r.modele, occurrence, tolerance);
  if (!fin.solide) throw new ReparationRefusee(fin);
  return { ...r, bilan: { soudures, interieures, isolees, trous, retournees } };
}

/** Le diagnostic a-t-il quelque chose à réparer (au moins un motif non vide) ? */
export function aReparer(d: DiagnosticSolide): boolean {
  return d.bordsProches.length + d.interieures.length + d.isolees.length + d.trous.length + d.retournees.length > 0 || !d.solide;
}

/** Segments à surligner par motif (monde = repère de la définition ; l'appelant applique la matrice de l'occurrence). */
export function segmentsDiagnostic(m: Modele, occurrence: Id, d: DiagnosticSolide): Record<"bords" | "proches" | "multiples" | "isolees" | "retournees", [Vec3, Vec3][]> {
  const c = contexte(m, occurrence);
  const seg = (id: Id): [Vec3, Vec3] | null => {
    const a = c.aretes[id];
    return a ? [pos(c, a.a), pos(c, a.b)] : null;
  };
  const de = (ids: readonly Id[]) => ids.map(seg).filter((x): x is [Vec3, Vec3] => x !== null);
  const aretesFaces = (faces: readonly Id[]) =>
    faces.flatMap((f) => {
      const x = c.faces[f];
      if (!x) return [];
      return [x.exterieur, ...x.trous].flatMap((b) => b.map((s, i) => [pos(c, s), pos(c, b[(i + 1) % b.length] as Id)] as [Vec3, Vec3]));
    });
  return {
    bords: de(d.bords),
    proches: d.bordsProches.map(([a, b]) => [pos(c, a), pos(c, b)] as [Vec3, Vec3]),
    multiples: de(d.multiples),
    isolees: de(d.isolees),
    retournees: aretesFaces(d.retournees),
  };
}
