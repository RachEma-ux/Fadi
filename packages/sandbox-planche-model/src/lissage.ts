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

/** Sommets, coins (face, sommet) et arêtes y portent un numéro : un fichier importé compte des centaines de milliers de coins. */
function calculer(c: Contexte): ReadonlyMap<Id, readonly Vec3[]> {
  const sortie = new Map<Id, readonly Vec3[]>();
  const numeros = new Map<Id, number>(), positions: Vec3[] = [];
  const numero = (s: Id): number => {
    let n = numeros.get(s);
    if (n === undefined) numeros.set(s, n = positions.length), positions.push(c.sommets[s]!.position);
    return n;
  };
  const nombre = Object.keys(c.sommets).length;
  const cle = (a: number, b: number): number => (a < b ? a * nombre + b : b * nombre + a);
  const douces = new Map<number, number>();
  for (const a of Object.values(c.aretes)) if (a.adoucie && !a.masquee) {
    const k = cle(numero(a.a), numero(a.b));
    if (!douces.has(k)) douces.set(k, douces.size);
  }
  if (!douces.size) return sortie;
  const faces = Object.values(c.faces).filter((f) => !f.masquee).map((f) => ({ f, boucles: [f.exterieur, ...f.trous].map((b) => b.map(numero)), coins: [] as number[] }));
  // Un coin par sommet de chaque face, même s'il y passe deux fois.
  const derniereFace: number[] = [], dernierCoin: number[] = [], parent: number[] = [];
  // Par arête adoucie : ses passages, puis pour les deux premiers la face, le départ et les coins de ses deux bouts.
  const passages = new Uint32Array(douces.size), bords = new Int32Array(8 * douces.size);
  faces.forEach(({ boucles, coins }, f) => {
    for (const b of boucles) for (const s of b) {
      if (derniereFace[s] !== f) derniereFace[s] = f, dernierCoin[s] = parent.length, parent.push(-1);
      coins.push(dernierCoin[s]!);
    }
    for (const b of boucles) b.forEach((u, i) => {
      const w = b[(i + 1) % b.length]!, d = douces.get(cle(u, w));
      if (d === undefined) return;
      const n = passages[d]!++;
      if (n < 2) bords.set([f, u, dernierCoin[Math.min(u, w)]!, dernierCoin[Math.max(u, w)]!], 8 * d + 4 * n);
    });
  });
  // Coins réunis de part et d'autre d'une arête adoucie ; -1 = touché par aucune.
  const racine = (k: number): number => {
    while (parent[k] !== k) k = parent[k] = parent[parent[k]!]!;
    return k;
  };
  for (let d = 0; d < passages.length; d++) {
    const o = 8 * d;
    // Deux faces de sens opposés (l'une retournée) n'ont pas de côté commun : rien à mélanger.
    if (passages[d] !== 2 || bords[o] === bords[o + 4] || bords[o + 1] === bords[o + 5]) continue;
    for (const k of [2, 3]) {
      const x = bords[o + k]!, y = bords[o + 4 + k]!;
      if (parent[x] === -1) parent[x] = x;
      if (parent[y] === -1) parent[y] = y;
      parent[racine(x)] = racine(y);
    }
  }
  const sommes = new Float64Array(3 * parent.length);
  const propres = faces.map(({ f, boucles, coins }) => {
    if (!coins.some((k) => parent[k] !== -1)) return null;
    const propre = normalize(f.normale);
    let rang = 0;
    for (const b of boucles) b.forEach((s, i) => {
      const k = coins[rang++]!;
      if (parent[k] === -1) return;
      const p = positions[s]!, d = sub(positions[b[(i + 1) % b.length]!]!, p), e = sub(positions[b[(i + b.length - 1) % b.length]!]!, p);
      const angle = Math.atan2(len(cross(d, e)), dot(d, e)), r = 3 * racine(k);
      sommes[r]! += propre.x * angle;
      sommes[r + 1]! += propre.y * angle;
      sommes[r + 2]! += propre.z * angle;
    });
    return propre;
  });
  faces.forEach(({ f, coins }, i) => {
    const propre = propres[i];
    if (!propre) return;
    sortie.set(f.id, coins.map((k) => {
      if (parent[k] === -1) return propre;
      const r = 3 * racine(k), n = v3(sommes[r]!, sommes[r + 1]!, sommes[r + 2]!);
      // Une moyenne nulle, ou tournée vers l'autre côté de la face, ne dit rien.
      return dot(n, propre) > 1e-9 ? normalize(n) : propre;
    }));
  });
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
