/**
 * Lissage des surfaces courbes : une arête adoucie entre deux faces ne se trace pas, et la lumière y passe sans facette. Les
 * normales se déduisent des faces autour de chaque sommet ; rien n'est ajouté au modèle. Pur : ni React, ni DOM.
 */
import type { Contexte, Face, Id } from "./geometrie-libre.js";
import { add, cross, dot, len, normalize, scale, sub, v3, type Vec3 } from "./vecteur.js";

const cleArete = (a: Id, b: Id): string => (a < b ? `${a}|${b}` : `${b}|${a}`);
const dejaCalculees = new WeakMap<Contexte, ReadonlyMap<Id, readonly Vec3[]>>();

/**
 * Normales des faces qui touchent une arête adoucie : une par sommet, contour puis trous, dans le repère du contexte. Une
 * face absente garde sa seule normale. Au même sommet, seules les faces reliées par des arêtes adoucies se mélangent, chacune
 * à proportion de son angle : une arête nette reste nette.
 */
export function normalesLisses(c: Contexte): ReadonlyMap<Id, readonly Vec3[]> {
  const deja = dejaCalculees.get(c);
  if (deja) return deja;
  const normales = calculer(c);
  dejaCalculees.set(c, normales);
  return normales;
}

function calculer(c: Contexte): ReadonlyMap<Id, readonly Vec3[]> {
  const douces = new Map<string, { readonly f: Id; readonly u: Id }[]>();
  for (const a of Object.values(c.aretes)) if (a.adoucie && !a.masquee) douces.set(cleArete(a.a, a.b), []);
  const sortie = new Map<Id, readonly Vec3[]>();
  if (!douces.size) return sortie;
  const boucles = (f: Face) => [f.exterieur, ...f.trous];
  const faces = Object.values(c.faces).filter((f) => !f.masquee);
  for (const f of faces) for (const b of boucles(f)) b.forEach((u, i) => douces.get(cleArete(u, b[(i + 1) % b.length]!))?.push({ f: f.id, u }));
  // Coins (face, sommet) réunis de part et d'autre d'une arête adoucie.
  const parent = new Map<string, string>();
  const racine = (k: string): string => {
    let r = k;
    for (let p = parent.get(r); p !== undefined && p !== r; p = parent.get(r)) r = p;
    for (let x = k; x !== r; ) {
      const p = parent.get(x)!;
      parent.set(x, r);
      x = p;
    }
    return r;
  };
  for (const [k, l] of douces) {
    // Deux faces de sens opposés (l'une retournée) n'ont pas de côté commun : rien à mélanger.
    if (l.length !== 2 || l[0]!.f === l[1]!.f || l[0]!.u === l[1]!.u) continue;
    for (const s of k.split("|")) {
      const [x, y] = l.map(({ f }) => `${f}|${s}`) as [string, string];
      if (!parent.has(x)) parent.set(x, x);
      if (!parent.has(y)) parent.set(y, y);
      parent.set(racine(x), racine(y));
    }
  }
  const sommes = new Map<string, Vec3>();
  const pos = (s: Id): Vec3 => c.sommets[s]!.position;
  const touchees = new Set<Id>();
  for (const f of faces) for (const b of boucles(f)) b.forEach((s, i) => {
    const k = `${f.id}|${s}`;
    if (!parent.has(k)) return;
    touchees.add(f.id);
    const d = sub(pos(b[(i + 1) % b.length]!), pos(s)), e = sub(pos(b[(i + b.length - 1) % b.length]!), pos(s));
    const angle = Math.atan2(len(cross(d, e)), dot(d, e)), r = racine(k);
    sommes.set(r, add(sommes.get(r) ?? v3(0, 0, 0), scale(normalize(f.normale), angle)));
  });
  for (const f of faces) {
    if (!touchees.has(f.id)) continue;
    const propre = normalize(f.normale);
    sortie.set(f.id, boucles(f).flat().map((s) => {
      const n = parent.has(`${f.id}|${s}`) ? sommes.get(racine(`${f.id}|${s}`)) : undefined;
      // Une moyenne nulle, ou tournée vers l'autre côté de la face, ne dit rien.
      return n && dot(n, propre) > 1e-9 ? normalize(n) : propre;
    }));
  }
  return sortie;
}

/** Contenu dont les arêtes entre deux faces d'angle au plus `angle` (degrés) sont adoucies ; les autres ne changent pas. */
export function adoucirSous(c: Contexte, angle: number): Contexte {
  const parArete = new Map<string, Face[]>();
  for (const f of Object.values(c.faces)) for (const b of [f.exterieur, ...f.trous]) b.forEach((u, i) => {
    const k = cleArete(u, b[(i + 1) % b.length]!), l = parArete.get(k);
    if (l) l.push(f);
    else parArete.set(k, [f]);
  });
  const cos = Math.cos((angle * Math.PI) / 180) - 1e-9;
  return { ...c, aretes: Object.fromEntries(Object.entries(c.aretes).map(([id, a]) => {
    const fs = parArete.get(cleArete(a.a, a.b));
    return [id, fs?.length === 2 && dot(normalize(fs[0]!.normale), normalize(fs[1]!.normale)) >= cos ? { ...a, adoucie: true } : a];
  })) };
}

/** Normales d'un maillage nu, trois par triangle : au même sommet, les triangles à moins de `angle` degrés se mélangent. */
export function normalesParAngle(P: readonly Vec3[], triangles: readonly (readonly [number, number, number])[], angle: number): (readonly [Vec3, Vec3, Vec3])[] {
  const cos = Math.cos((angle * Math.PI) / 180) - 1e-9;
  const n = triangles.map(([a, b, c]) => {
    const x = cross(sub(P[b]!, P[a]!), sub(P[c]!, P[a]!)), l = len(x);
    return l > 0 ? scale(x, 1 / l) : v3(0, 0, 0);
  });
  const autour = new Map<number, { readonly t: number; readonly angle: number }[]>();
  triangles.forEach((t, i) => t.forEach((s, k) => {
    const d = sub(P[t[(k + 1) % 3]!]!, P[s]!), e = sub(P[t[(k + 2) % 3]!]!, P[s]!);
    (autour.get(s) ?? autour.set(s, []).get(s)!).push({ t: i, angle: Math.atan2(len(cross(d, e)), dot(d, e)) });
  }));
  return triangles.map((t, i) => t.map((s) => {
    const somme = autour.get(s)!.reduce((x, v) => (dot(n[v.t]!, n[i]!) >= cos ? add(x, scale(n[v.t]!, v.angle)) : x), v3(0, 0, 0));
    return len(somme) > 1e-9 ? normalize(somme) : n[i]!;
  }) as unknown as readonly [Vec3, Vec3, Vec3]);
}
