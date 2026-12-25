/**
 * PL1-178 : ce qu'un déplacement ferait aux faces voisines et aux solides, jugé sur le résultat avant de l'accepter.
 * - Une voisine qui ne resterait pas plane se plie : permis ou empêché selon la touche Alt de Déplacer.
 * - Une face percée ne se plie pas (le noyau la garderait fausse) : refusée.
 * - Une coque fermée, dont une partie seulement bouge, doit rester un solide juste : ni ouverte, ni aplatie, ni retournée,
 *   ni recoupée. Une coque déjà fausse avant n'est pas jugée. Rien n'est corrigé. Sans React ni DOM.
 */
import { type Contexte, type Face, type Id, type Modele, contexte, contoursSeCroisent, positionsFace, segmentCoupeTriangle, sommetsDesEntites } from "./geometrie-libre.js";
import { triangulerFace } from "./maillage.js";
import { type Vec3, EPS, TOL, add, cross, dot, len, normalize, scale, sub, v3 } from "./vecteur.js";

export const MOTIF_FACE_PERCEE = "Une face percée ne resterait pas plane et ne peut pas se plier : rien n'est déplacé.";
export const MOTIF_SOLIDE = {
  ouvert: "Le solide s'ouvrirait : rien n'est déplacé.",
  aplati: "Le solide s'aplatirait : rien n'est déplacé.",
  retourne: "Le solide se retournerait : rien n'est déplacé.",
  recoupe: "Le solide se recouperait : rien n'est déplacé.",
} as const;
export const motifPliage = (n: number): string =>
  n === 1 ? "Ce déplacement plierait 1 face voisine. Alt permet le pliage." : `Ce déplacement plierait ${n} faces voisines. Alt permet le pliage.`;

/** Comparaisons de triangles admises pour chercher un recoupement (environ une seconde) ; au-delà, il n'est pas cherché. */
const COMPARAISONS_MAX = 2e7;

/** Angles solides admis pour chercher un volume compté deux fois ou à l'envers (quelques dizaines de millisecondes). */
const ANGLES_MAX = 4e5;
/** Au-delà de ce nombre de triangles, les contacts exacts ne sont pas cherchés : la personne en est avertie. */
export const TRIANGLES_MAX_CONTACTS = Math.floor(Math.sqrt(ANGLES_MAX / 2));
export const AVIS_CONTROLE_PARTIEL = `Déplacé. Contrôle partiel : ce solide compte plus de ${TRIANGLES_MAX_CONTACTS} triangles, vérifiez qu'il ne se recoupe pas.`;

const cle = (a: Id, b: Id): string => (a < b ? `${a}|${b}` : `${b}|${a}`);
const bords = (f: Face): readonly (readonly Id[])[] => [f.exterieur, ...f.trous];
const newell = (ps: readonly Vec3[]): Vec3 => {
  const o = ps[0] as Vec3;
  let n = v3(0, 0, 0);
  for (let i = 1; i + 1 < ps.length; i++) n = add(n, cross(sub(ps[i] as Vec3, o), sub(ps[i + 1] as Vec3, o)));
  return n;
};
/** Même règle que le noyau : tous les points à moins de la tolérance du plan du contour extérieur ; `null` : face nulle. */
function plane(exterieur: readonly Vec3[], trous: readonly (readonly Vec3[])[]): boolean | null {
  const n = newell(exterieur);
  if (len(n) < EPS) return null;
  const u = normalize(n), o = exterieur[0] as Vec3;
  return [exterieur, ...trous].every((b) => b.every((p) => Math.abs(dot(u, sub(p, o))) <= TOL));
}

/** Usages de chaque arête par des faces, et vrai si deux faces voisines la parcourent toujours en sens contraires. */
function usages(faces: readonly Face[]): { parArete: Map<string, Id[]>; orientee: boolean } {
  const parArete = new Map<string, Id[]>(), sens = new Map<string, number>();
  for (const f of faces) for (const b of bords(f)) for (let i = 0; i < b.length; i++) {
    const x = b[i] as Id, y = b[(i + 1) % b.length] as Id, k = cle(x, y);
    const l = parArete.get(k);
    if (l) l.push(f.id);
    else parArete.set(k, [f.id]);
    sens.set(k, (sens.get(k) ?? 0) + (x < y ? 1 : -1));
  }
  return { parArete, orientee: [...sens.values()].every((s) => s === 0) };
}

/** Coques fermées (chaque arête bordée par deux faces) dont une face est étirée. */
function coquesFermees(c: Contexte, etirees: ReadonlySet<Id>): Face[][] {
  const { parArete } = usages(Object.values(c.faces)), vues = new Set<Id>(), r: Face[][] = [];
  for (const depart of etirees) {
    if (vues.has(depart)) continue;
    const coque: Face[] = [], pile = [depart];
    let fermee = true;
    vues.add(depart);
    while (pile.length) {
      const f = c.faces[pile.pop()!]!;
      coque.push(f);
      for (const b of bords(f)) for (let i = 0; i < b.length; i++) {
        const voisines = parArete.get(cle(b[i] as Id, b[(i + 1) % b.length] as Id))!;
        if (voisines.length !== 2) fermee = false;
        for (const g of voisines) if (!vues.has(g)) { vues.add(g); pile.push(g); }
      }
    }
    if (fermee) r.push(coque);
  }
  return r;
}

/** Volume signé d'une coque : positif si ses normales sortent. */
function volumeSigne(c: Contexte, faces: readonly Face[]): number {
  let v = 0, o: Vec3 | null = null;
  for (const f of faces) {
    const p = positionsFace(c, f);
    o ??= p.exterieur[0] as Vec3;
    let n = newell(p.exterieur);
    for (const t of p.trous) { const m = newell(t); n = dot(m, n) > 0 ? sub(n, m) : add(n, m); }
    v += dot(n, sub(p.exterieur[0] as Vec3, o)) / 6;
  }
  return v;
}

interface Triangle { readonly p: readonly [Vec3, Vec3, Vec3]; readonly ids: readonly Id[]; readonly face: Id; readonly min: Vec3; readonly max: Vec3 }
function triangles(c: Contexte, faces: readonly Face[]): Triangle[] {
  return faces.flatMap((f) => {
    const p = positionsFace(c, f), tous = [p.exterieur, ...p.trous].flat(), ids = bords(f).flat(), t = triangulerFace(p.exterieur, p.trous, f.normale), r: Triangle[] = [];
    for (let k = 0; k + 2 < t.length; k += 3) {
      const [a, x, y] = [t[k]!, t[k + 1]!, t[k + 2]!], endroit = dot(cross(sub(tous[x]!, tous[a]!), sub(tous[y]!, tous[a]!)), f.normale) >= 0;
      const [b, d] = endroit ? [x, y] : [y, x], q = [tous[a]!, tous[b]!, tous[d]!] as const;
      const borne = (g: (...x: number[]) => number) => v3(g(q[0].x, q[1].x, q[2].x), g(q[0].y, q[1].y, q[2].y), g(q[0].z, q[1].z, q[2].z));
      r.push({ p: q, ids: [ids[a]!, ids[b]!, ids[d]!], face: f.id, min: borne(Math.min), max: borne(Math.max) });
    }
    return r;
  });
}
/** Une face de `touchees` traverse-t-elle une autre face de la coque ? `null` : trop de triangles pour le chercher. */
function traverse(c: Contexte, coque: readonly Face[], touchees: ReadonlySet<Id>): boolean | null {
  const tous = triangles(c, coque), bouges = tous.filter((t) => touchees.has(t.face));
  if (tous.length * bouges.length > COMPARAISONS_MAX) return null;
  const separes = (A: Triangle, B: Triangle) => A.max.x < B.min.x || B.max.x < A.min.x || A.max.y < B.min.y || B.max.y < A.min.y || A.max.z < B.min.z || B.max.z < A.min.z;
  for (const A of bouges) for (const B of tous) {
    if (A.face === B.face || separes(A, B) || A.ids.filter((s) => B.ids.includes(s)).length > 1) continue;
    const [a0, a1, a2] = A.p, [b0, b1, b2] = B.p;
    if (([[a0, a1], [a1, a2], [a2, a0]] as const).some(([p, q]) => segmentCoupeTriangle(p, q, b0, b1, b2))) return true;
    if (([[b0, b1], [b1, b2], [b2, b0]] as const).some(([p, q]) => segmentCoupeTriangle(p, q, a0, a1, a2))) return true;
  }
  return false;
}
/**
 * Contacts exacts : des arêtes qui se posent les unes sur les autres ne se traversent pas, et la coque peut pourtant se
 * recouvrir. Tout point de l'espace doit être dehors (0) ou dedans une fois (1) ; il est compté de part et d'autre des
 * triangles, partagés en 16. `sens` : signe du volume. `null` : trop de triangles pour le chercher.
 */
function recouverte(c: Contexte, coque: readonly Face[], sens: number): boolean | null {
  const tous = triangles(c, coque);
  const parts = tous.length ** 2 * 32 <= ANGLES_MAX ? 4 : tous.length ** 2 * 2 <= ANGLES_MAX ? 1 : 0;
  if (parts === 0) return null;
  // Une face pincée sur un de ses sommets se partage mal en triangles : les compter ne prouverait rien.
  const aires = new Map<Id, number>();
  for (const { p, face } of tous) aires.set(face, (aires.get(face) ?? 0) + len(newell(p)));
  if (coque.some((f) => { const p = positionsFace(c, f), a = len(newell(p.exterieur)) - p.trous.reduce((n, t) => n + len(newell(t)), 0); return Math.abs((aires.get(f.id) ?? 0) - a) > 1e-6 * Math.max(a, EPS); })) return false;
  const tours = (o: Vec3): number => {
    let s = 0;
    for (const { p } of tous) {
      const [a, b, d] = [sub(p[0], o), sub(p[1], o), sub(p[2], o)], [la, lb, ld] = [len(a), len(b), len(d)];
      s += Math.atan2(dot(a, cross(b, d)), la * lb * ld + dot(a, b) * ld + dot(a, d) * lb + dot(b, d) * la);
    }
    return Math.round((sens * s) / (2 * Math.PI));
  };
  const faux = (o: Vec3): boolean => { const n = tours(o); return n !== 0 && n !== 1; };
  for (const { p: [a, b, d] } of tous) {
    const u = sub(b, a), w = sub(d, a), n = cross(u, w), aire = len(n);
    // Un éclat plus mince que la tolérance n'a ni dedans ni dehors.
    if (aire < EPS || aire <= TOL * Math.max(len(u), len(w), len(sub(d, b)))) continue;
    const ecart = scale(n, 1e-5 / Math.sqrt(aire));
    for (let i = 0; i < parts; i++) for (let j = 0; i + j < parts; j++) for (const x of i + j + 1 < parts ? [1 / 3, 2 / 3] : [1 / 3]) {
      const q = add(a, add(scale(u, (i + x) / parts), scale(w, (j + x) / parts)));
      if (faux(add(q, ecart)) || faux(sub(q, ecart))) return true;
    }
  }
  return false;
}
const croisee = (c: Contexte, f: Face): boolean => { const p = positionsFace(c, f); return contoursSeCroisent([p.exterieur, ...p.trous], f.normale); };

const occupant = (c: Contexte, p: Vec3): Id | undefined => Object.values(c.sommets).find((s) => len(sub(s.position, p)) <= TOL)?.id;

/** Motif du refus d'un déplacement déjà calculé (`apres`), ou `null` s'il est accepté. `vecteur` : repère du contexte. */
export const motifRefusDeplacement = (m: Modele, apres: Modele, entites: readonly Id[], vecteur: Vec3, pliage: boolean, dans?: Id): string | null =>
  jugerDeplacement(m, apres, entites, vecteur, pliage, dans).motif;

/** Le même jugement, qui dit aussi si un solide trop dense n'a pas pu être contrôlé en entier (`partiel`). */
export function jugerDeplacement(m: Modele, apres: Modele, entites: readonly Id[], vecteur: Vec3, pliage: boolean, dans?: Id): { readonly motif: string | null; readonly partiel: boolean } {
  const suivi = { partiel: false }, motif = juger(m, apres, entites, vecteur, pliage, dans, suivi);
  return { motif, partiel: motif === null && suivi.partiel };
}

function juger(m: Modele, apres: Modele, entites: readonly Id[], vecteur: Vec3, pliage: boolean, dans: Id | undefined, suivi: { partiel: boolean }): string | null {
  const c = contexte(m, dans), bouges = sommetsDesEntites(c, entites);
  if (bouges.size === 0) return null;
  const etirees = Object.values(c.faces).filter((f) => { const s = bords(f).flat(), n = s.filter((x) => bouges.has(x)).length; return n > 0 && n < s.length; });
  if (etirees.length === 0) return null;
  const vers = (s: Id): Vec3 => { const p = c.sommets[s]!.position; return bouges.has(s) ? add(p, vecteur) : p; };
  const pliees = etirees.filter((f) => plane(f.exterieur.map(vers), f.trous.map((t) => t.map(vers))) === false);
  if (pliees.some((f) => f.trous.length > 0)) return MOTIF_FACE_PERCEE;
  if (!pliage && pliees.length > 0) return motifPliage(pliees.length);

  const coques = coquesFermees(c, new Set(etirees.map((f) => f.id)));
  if (coques.length === 0) return null;
  const d = contexte(apres, dans), partout = usages(Object.values(d.faces)).parArete;
  // Un pli garde la face d'origine et en crée d'autres : elles rejoignent la coque dont elles touchent un sommet.
  const nouvelles = pliees.length > 0 ? Object.values(d.faces).filter((f) => !c.faces[f.id]) : [];
  const touchees = new Set([...etirees.map((f) => f.id), ...nouvelles.map((f) => f.id)]);
  for (const coque of coques) {
    const avant = usages(coque), v0 = volumeSigne(c, coque);
    // Aimanté sur un autre, un sommet disparaît : les plis portent alors celui qui occupe sa place.
    const siens = new Set(coque.filter((f) => pliees.includes(f)).flatMap((f) => f.exterieur).map((s) => (d.sommets[s] ? s : occupant(d, vers(s)) ?? s)));
    const suite = [...coque.flatMap((f) => d.faces[f.id] ?? []), ...nouvelles.filter((f) => f.exterieur.every((s) => siens.has(s)))];
    const u = usages(suite);
    if (suite.length === 0) return MOTIF_SOLIDE.aplati;
    // Une arête partagée avec un autre objet collé là compte ses faces à lui ; pincée par la coque elle-même, elle est fausse.
    if ([...u.parArete].some(([k, l]) => l.length > 2 || (partout.get(k)?.length ?? 0) < 2)) {
      return Math.abs(volumeSigne(d, suite)) <= 1e-9 * Math.max(Math.abs(v0), EPS) ? MOTIF_SOLIDE.aplati : MOTIF_SOLIDE.ouvert;
    }
    // Des faces déjà mal orientées, ou une coque déjà recoupée : rien de sûr à comparer.
    if (!avant.orientee || Math.abs(v0) < EPS) continue;
    const v1 = volumeSigne(d, suite);
    if (Math.abs(v1) <= 1e-9 * Math.abs(v0)) return MOTIF_SOLIDE.aplati;
    if (Math.sign(v1) !== Math.sign(v0)) return MOTIF_SOLIDE.retourne;
    const traversee = traverse(d, suite, touchees), faux = traversee === true || suite.some((f) => touchees.has(f.id) && croisee(d, f));
    if (faux && !coque.some((f) => touchees.has(f.id) && croisee(c, f)) && traverse(c, coque, touchees) === false) return MOTIF_SOLIDE.recoupe;
    if (faux) continue;
    // Une face manque à la coque lue : compter les tours autour d'elle ne dirait rien.
    if ([...u.parArete.values()].some((l) => l.length < 2)) continue;
    const contact = recouverte(d, suite, Math.sign(v1));
    if (contact === true && recouverte(c, coque, Math.sign(v0)) === false) return MOTIF_SOLIDE.recoupe;
    if (contact === null || traversee === null) suivi.partiel = true;
  }
  return null;
}
