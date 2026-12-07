/**
 * Congé et chanfrein en 2D (cas 4, lot C1, suite point 6 : D1-F2-035 ; maquette `cas-4/maquettes/c1-suite-6b-conge-2d.png`).
 * Pur : ni React, ni DOM.
 *
 * Sur les angles d'une face plane (saillants ou rentrants), ou entre deux arêtes concourantes qui partagent un sommet :
 * - congé : arc de rayon r tangent aux deux côtés ; recul t = r / tan(α/2) sur chaque côté (α l'ouverture entre les
 *   côtés), arc de `segments` segments enregistré comme une courbe « arc » ;
 * - chanfrein : segment entre deux points pris à d1 et d2 du sommet sur chaque côté.
 * Les côtés sont raccourcis jusqu'à l'arc (ou au segment) ; la face garde sa matière. Un angle n'est traité que si son
 * sommet n'appartient qu'aux deux côtés (sinon c'est l'arête d'un volume : le congé 3D s'en charge, refus dit) ; un angle
 * où le recul ne tient pas sur un côté, compte tenu des angles déjà retenus, est refusé et dit. Rien n'est inventé : rayon,
 * distances et segments sont ceux saisis. Un seul pas d'historique à l'appelant.
 */
import { type Id, type Modele, ajouterArc, ajouterSegment, contexte, effacerTronconConge } from "./geometrie-libre.js";
import { type Vec3, add, cross, dist, dot, len, normalize, scale, sub } from "./vecteur.js";

export type GenreConge = "conge" | "chanfrein";

export interface ParametresConge2D {
  readonly genre: GenreConge;
  /** Congé : rayon (m). */
  readonly rayon: number;
  /** Chanfrein : distances sur le premier et le second côté (m). */
  readonly d1: number;
  readonly d2: number;
  /** Congé : nombre de segments de l'arc. */
  readonly segments: number;
}

export type EtatAngle2D = "ok" | "ne-tient-pas" | "lie" | "plat";

export interface Angle2D {
  /** Position du sommet (l'identifiant change après chaque opération). */
  readonly sommet: Vec3;
  /** Extrémités opposées des deux côtés, dans l'ordre de la boucle. */
  readonly a: Vec3;
  readonly b: Vec3;
  /** Ouverture vue de l'intérieur de la face (degrés) ; entre deux arêtes : l'angle entre elles. */
  readonly ouverture: number;
  readonly cotes: readonly [number, number];
  /** Recul sur chaque côté (m). */
  readonly recul: readonly [number, number];
  readonly etat: EtatAngle2D;
}

export type ErreurConge2D = "selection" | "reglage" | "aucun";

const EPS = 1e-9;

/** Angles candidats d'une sélection : une face (ses boucles) ou deux arêtes concourantes. */
export function anglesConge2D(m: Modele, selection: readonly Id[], dans?: Id): { readonly angles: readonly Omit<Angle2D, "recul" | "etat">[]; readonly lies: readonly boolean[]; readonly normale: Vec3 } | { readonly erreur: "selection" } {
  const c = contexte(m, dans);
  const pos = (s: Id) => c.sommets[s]!.position;
  const degre = new Map<Id, number>();
  for (const a of Object.values(c.aretes)) for (const s of [a.a, a.b]) degre.set(s, (degre.get(s) ?? 0) + 1);
  const facesDuSommet = new Map<Id, number>();
  // Les boucles des faces sont des listes de sommets.
  const sommetsDeBoucle = (boucle: readonly Id[]): readonly Id[] => boucle;
  for (const f of Object.values(c.faces)) for (const b of [f.exterieur, ...f.trous]) for (const s of sommetsDeBoucle(b)) facesDuSommet.set(s, (facesDuSommet.get(s) ?? 0) + 1);
  const ouverture = (v: Vec3, a: Vec3, b: Vec3, n: Vec3 | null): number => {
    const u1 = normalize(sub(a, v));
    const u2 = normalize(sub(b, v));
    const g = (Math.acos(Math.max(-1, Math.min(1, dot(u1, u2)))) * 180) / Math.PI;
    if (!n) return g;
    // Boucle extérieure en sens direct autour de la normale : un angle rentrant tourne dans l'autre sens.
    return dot(cross(sub(v, a), sub(b, v)), n) < -EPS ? 360 - g : g;
  };
  if (selection.length === 1 && c.faces[selection[0]!]) {
    const f = c.faces[selection[0]!]!;
    const angles: Omit<Angle2D, "recul" | "etat">[] = [];
    const lies: boolean[] = [];
    for (const [k, b] of [f.exterieur, ...f.trous].entries()) {
      const ss = sommetsDeBoucle(b);
      for (let i = 0; i < ss.length; i++) {
        const v = ss[i]!;
        const avant = ss[(i - 1 + ss.length) % ss.length]!;
        const apres = ss[(i + 1) % ss.length]!;
        // Les trous tournent dans l'autre sens : leur ouverture se lit avec la normale opposée.
        const o = ouverture(pos(v), pos(avant), pos(apres), k === 0 ? f.normale : scale(f.normale, -1));
        angles.push({ sommet: pos(v), a: pos(avant), b: pos(apres), ouverture: o, cotes: [dist(pos(v), pos(avant)), dist(pos(v), pos(apres))] });
        lies.push((degre.get(v) ?? 0) !== 2 || (facesDuSommet.get(v) ?? 0) !== 1);
      }
    }
    return { angles, lies, normale: f.normale };
  }
  if (selection.length === 2 && c.aretes[selection[0]!] && c.aretes[selection[1]!]) {
    const x = c.aretes[selection[0]!]!;
    const y = c.aretes[selection[1]!]!;
    const v = x.a === y.a || x.a === y.b ? x.a : x.b === y.a || x.b === y.b ? x.b : null;
    if (!v) return { erreur: "selection" };
    const a = x.a === v ? x.b : x.a;
    const b = y.a === v ? y.b : y.a;
    const n = cross(sub(pos(a), pos(v)), sub(pos(b), pos(v)));
    if (len(n) < 1e-9) return { erreur: "selection" };
    return { angles: [{ sommet: pos(v), a: pos(a), b: pos(b), ouverture: ouverture(pos(v), pos(a), pos(b), null), cotes: [dist(pos(v), pos(a)), dist(pos(v), pos(b))] }], lies: [(degre.get(v) ?? 0) !== 2 || (facesDuSommet.get(v) ?? 0) > 1], normale: normalize(n) };
  }
  return { erreur: "selection" };
}

/** Aperçu : recul et état de chaque angle ; rien n'est modifié. */
export function apercuConge2D(m: Modele, selection: readonly Id[], p: ParametresConge2D, dans?: Id): { readonly ok: true; readonly angles: readonly Angle2D[] } | { readonly ok: false; readonly erreur: ErreurConge2D } {
  const fini = (x: number) => Number.isFinite(x) && x > 0;
  if (p.genre === "conge" ? !(fini(p.rayon) && Number.isInteger(p.segments) && p.segments >= 1 && p.segments <= 999) : !(fini(p.d1) && fini(p.d2))) return { ok: false, erreur: "reglage" };
  const c = anglesConge2D(m, selection, dans);
  if ("erreur" in c) return { ok: false, erreur: "selection" };
  // Recul déjà pris à chaque bout de côté (clé : positions arrondies du côté).
  const cle = (p1: Vec3, p2: Vec3) => [p1, p2].map((q) => `${q.x.toFixed(6)},${q.y.toFixed(6)},${q.z.toFixed(6)}`).sort().join("|");
  const pris = new Map<string, number>();
  const angles: Angle2D[] = c.angles.map((x, i) => {
    const g = (Math.min(x.ouverture, 360 - x.ouverture) * Math.PI) / 180;
    if (c.lies[i]) return { ...x, recul: [0, 0], etat: "lie" };
    if (g > Math.PI - 1e-6 || g < 1e-6) return { ...x, recul: [0, 0], etat: "plat" };
    const t = p.genre === "conge" ? p.rayon / Math.tan(g / 2) : null;
    const recul: [number, number] = t !== null ? [t, t] : [p.d1, p.d2];
    const k1 = cle(x.sommet, x.a);
    const k2 = cle(x.sommet, x.b);
    const tient = recul[0] + (pris.get(k1) ?? 0) <= x.cotes[0] + 1e-9 && recul[1] + (pris.get(k2) ?? 0) <= x.cotes[1] + 1e-9;
    if (!tient) return { ...x, recul, etat: "ne-tient-pas" };
    pris.set(k1, (pris.get(k1) ?? 0) + recul[0]);
    pris.set(k2, (pris.get(k2) ?? 0) + recul[1]);
    return { ...x, recul, etat: "ok" };
  });
  return angles.some((a) => a.etat === "ok") ? { ok: true, angles } : { ok: false, erreur: "aucun" };
}

/** Points du congé (ou du chanfrein) d'un angle : du point de tangence côté a à celui côté b. */
export function pointsConge2D(x: Angle2D, p: ParametresConge2D): { readonly points: readonly Vec3[]; readonly centre: Vec3 | null } {
  const u1 = normalize(sub(x.a, x.sommet));
  const u2 = normalize(sub(x.b, x.sommet));
  const t1 = add(x.sommet, scale(u1, x.recul[0]));
  const t2 = add(x.sommet, scale(u2, x.recul[1]));
  if (p.genre === "chanfrein") return { points: [t1, t2], centre: null };
  const g = Math.acos(Math.max(-1, Math.min(1, dot(u1, u2))));
  const centre = add(x.sommet, scale(normalize(add(u1, u2)), p.rayon / Math.sin(g / 2)));
  const a = sub(t1, centre);
  const b = sub(t2, centre);
  const beta = Math.PI - g;
  const pts: Vec3[] = [];
  for (let k = 0; k <= p.segments; k++) {
    const s = k / p.segments;
    pts.push(add(centre, scale(add(scale(a, Math.sin((1 - s) * beta)), scale(b, Math.sin(s * beta))), 1 / Math.sin(beta))));
  }
  pts[0] = t1;
  pts[pts.length - 1] = t2;
  return { points: pts, centre };
}

/** Applique le congé (ou le chanfrein) aux angles retenus ; les autres sont rendus avec leur état. */
export function appliquerConge2D(m: Modele, selection: readonly Id[], p: ParametresConge2D, dans?: Id): { readonly ok: true; readonly modele: Modele; readonly angles: readonly Angle2D[]; readonly faits: number } | { readonly ok: false; readonly erreur: ErreurConge2D } {
  const a = apercuConge2D(m, selection, p, dans);
  if (!a.ok) return a;
  const o = dans !== undefined ? { dans } : {};
  let modele = m;
  let faits = 0;
  const areteEntre = (q1: Vec3, q2: Vec3): Id | null => {
    const c = contexte(modele, dans);
    for (const e of Object.values(c.aretes)) {
      const x = c.sommets[e.a]!.position;
      const y = c.sommets[e.b]!.position;
      if ((dist(x, q1) < 1e-7 && dist(y, q2) < 1e-7) || (dist(x, q2) < 1e-7 && dist(y, q1) < 1e-7)) return e.id;
    }
    return null;
  };
  for (const x of a.angles) {
    if (x.etat !== "ok") continue;
    const { points, centre } = pointsConge2D(x, p);
    modele = centre ? ajouterArc(modele, points, { centre, rayon: p.rayon, normale: cross(sub(x.a, x.sommet), sub(x.b, x.sommet)) }, o).modele : ajouterSegment(modele, points[0]!, points[1]!, o).modele;
    // Les côtés, coupés aux points de tangence, perdent leur bout vers le sommet.
    for (const t of [points[0]!, points[points.length - 1]!]) {
      const e = areteEntre(x.sommet, t);
      if (e) modele = effacerTronconConge(modele, e, o).modele;
    }
    faits++;
  }
  return { ok: true, modele, angles: a.angles, faits };
}
