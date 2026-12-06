import { maillageFerme } from "./echanges.js";
import type { MaillageImpression } from "./representation.js";
import { cross, dot, len, normalize, scale, sub, v3, type Vec3 } from "./vecteur.js";

export type Triplet = readonly [number, number, number];
export const BUDGET_IMPRESSION = { rayons: 2000, tests: 2_000_000 } as const;
const positif = (v: number) => Number.isFinite(v) && v > 0;
const point = (m: MaillageImpression, i: number): Vec3 => v3(m.positions[3 * i]!, m.positions[3 * i + 1]!, m.positions[3 * i + 2]!);

export function encombrementImpression(maillages: readonly MaillageImpression[], plateauMm: Triplet, echelle: number) {
  const facteur = 1000 / echelle;
  if (!positif(facteur) || !plateauMm.every(positif)) return { ok: false, raison: "parametres" } as const;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  let trouve = false;
  for (const mesh of maillages) for (const i of mesh.triangles) {
    for (const axe of [0, 1, 2] as const) {
      const p = mesh.positions[i * 3 + axe]!;
      if (!Number.isFinite(p)) return { ok: false, raison: "coordonnees" } as const;
      min[axe] = Math.min(min[axe]!, p);
      max[axe] = Math.max(max[axe]!, p);
    }
    trouve = true;
  }
  if (!trouve) return { ok: false, raison: "vide" } as const;
  const dimensionsMm = [0, 1, 2].map((i) => (max[i]! - min[i]!) * facteur);
  const rapports = dimensionsMm.map((x, i) => x / plateauMm[i]!);
  if (!rapports.every((x) => Number.isFinite(x) && x <= Number.MAX_SAFE_INTEGER)) return { ok: false, raison: "coordonnees" } as const;
  const compares = rapports.map((x) => Math.abs(x - Math.round(x)) <= Number.EPSILON * Math.max(1, x) * 16 ? Math.round(x) : x);
  return {
    ok: true,
    dimensionsMm,
    depasse: compares.map((x) => x > 1),
    borneParAxe: compares.map((x) => Math.max(1, Math.ceil(x))),
    ouverts: maillages.filter((m) => !m.solide && !maillageFerme(m.positions, m.triangles)),
  } as const;
}

function impact(o: Vec3, d: Vec3, a: Vec3, b: Vec3, c: Vec3): number | undefined {
  const e1 = sub(b, a), e2 = sub(c, a), p = cross(d, e2), det = dot(e1, p);
  if (Math.abs(det) <= 1e-12 * len(e1) * len(e2)) return undefined;
  const t = sub(o, a), u = dot(t, p) / det;
  const q = cross(t, e1), v = dot(d, q) / det;
  if (u < -1e-9 || v < -1e-9 || u + v > 1 + 1e-9) return undefined;
  const dist = dot(e2, q) / det;
  return dist > 1e-9 ? dist : undefined;
}

export function budgetEpaisseurs(maillages: readonly MaillageImpression[]) {
  let rayons = 0, tests = 0;
  for (const m of maillages) if (m.solide) {
    const n = m.triangles.length / 3;
    rayons += n;
    tests += n * n;
  }
  return { rayons, tests, accepte: rayons <= BUDGET_IMPRESSION.rayons && tests <= BUDGET_IMPRESSION.tests };
}

/** Un rayon par triangle, vers l'intérieur. Ne certifie ni toutes les parois ni la résistance. */
export function epaisseursImpression(maillages: readonly MaillageImpression[], echelle: number, seuilMm: number) {
  const facteur = 1000 / echelle;
  if (!positif(facteur) || !positif(seuilMm)) return { ok: false, raison: "parametres" } as const;
  const budget = budgetEpaisseurs(maillages);
  if (!budget.accepte) return { ok: false, raison: "budget", budget } as const;
  const objets = maillages.map((m) => {
    const faces = new Map<string, { mm: number | null; rayons: number; sansMesure: number }>();
    if (!m.solide) {
      for (const face of m.facesParTriangle) {
        const etat = faces.get(face) ?? { mm: null, rayons: 0, sansMesure: 0 };
        etat.sansMesure++;
        faces.set(face, etat);
      }
      return { chemin: m.chemin, nom: m.nom, faces: [...faces].map(([id, f]) => ({ id, ...f, fine: false })) };
    }
    const tr: Array<{ face: string; a: Vec3; b: Vec3; c: Vec3; n: Vec3 }> = [];
    for (let i = 0; i < m.triangles.length; i += 3) {
      const face = m.facesParTriangle[i / 3]!;
      const a = point(m, m.triangles[i]!), b = point(m, m.triangles[i + 1]!), c = point(m, m.triangles[i + 2]!);
      tr.push({ face, a, b, c, n: normalize(cross(sub(b, a), sub(c, a))) });
      if (!faces.has(face)) faces.set(face, { mm: null, rayons: 0, sansMesure: 0 });
    }
    for (const t of tr) {
      const f = faces.get(t.face)!;
      const o = v3((t.a.x + t.b.x + t.c.x) / 3, (t.a.y + t.b.y + t.c.y) / 3, (t.a.z + t.b.z + t.c.z) / 3);
      const d = scale(t.n, -1);
      let dist = Infinity, oppose = false, ambigu = false;
      if (len(d) > 0.9) for (const q of tr) {
        if (q.face === t.face) continue;
        const r = impact(o, d, q.a, q.b, q.c);
        if (r === undefined) continue;
        const sortant = dot(q.n, d) > 1e-8;
        if (r < dist - 1e-9) { dist = r; oppose = sortant; ambigu = false; }
        else if (Math.abs(r - dist) <= 1e-9 && sortant !== oppose) ambigu = true;
      }
      const mm = dist * facteur;
      if (oppose && !ambigu && positif(mm)) { f.mm = Math.min(f.mm ?? Infinity, mm); f.rayons++; }
      else f.sansMesure++;
    }
    return { chemin: m.chemin, nom: m.nom, faces: [...faces].map(([id, f]) => ({ id, ...f, fine: f.mm !== null && f.mm < seuilMm })) };
  });
  return { ok: true, objets, budget } as const;
}
