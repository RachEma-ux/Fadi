import { describe, expect, it } from "vitest";
import { type Id, type Modele, ajouterSegments, contexte, effacerEntites, estSolide, grouper, mettreAEchelle, modeleVide, positionsFace, pousserTirer, tourner } from "./geometrie-libre.js";
import { type Vec3, dot, sub, v3 } from "./vecteur.js";

const contour = (m: Modele, ps: readonly Vec3[]) => ajouterSegments(m, ps.map((p, i) => [p, ps[(i + 1) % ps.length]!] as const)).modele;
const pts = (...l: readonly (readonly [number, number])[]): Vec3[] => l.map(([x, y]) => v3(x, y, 0));
const PLANS = {
  boite: pts([0, 0], [4, 0], [4, 3], [0, 3]),
  L: pts([0, 0], [5, 0], [5, 2], [2, 2], [2, 4], [0, 4]),
  T: pts([0, 0], [6, 0], [6, 1.5], [4, 1.5], [4, 5], [2, 5], [2, 1.5], [0, 1.5]),
  U: pts([0, 0], [6, 0], [6, 5], [4, 5], [4, 2], [2, 2], [2, 5], [0, 5]),
};
/** Prisme en groupe, percé ou non d'un passage vertical. */
function prisme(ps: readonly Vec3[], h: number, perce: boolean): { m: Modele; dans: Id } {
  let m = contour(modeleVide(), ps);
  if (perce) {
    m = contour(m, pts([0.5, 0.5], [1.2, 0.5], [1.2, 1.2], [0.5, 1.2]));
    m = effacerEntites(m, [Object.values(m.racine.faces).find((f) => f.trous.length === 0)!.id]).modele;
  }
  m = pousserTirer(m, Object.keys(m.racine.faces)[0]!, h).modele;
  const g = grouper(m, [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)]);
  return { m: g.modele, dans: g.occurrence };
}
/** Écart le plus grand d'un sommet au plan de sa face. */
const ecart = (m: Modele, dans: Id): number => {
  const c = contexte(m, dans);
  return Math.max(...Object.values(c.faces).flatMap((f) => { const p = positionsFace(c, f); return [p.exterieur, ...p.trous].flat().map((x) => Math.abs(dot(f.normale, sub(x, p.exterieur[0]!)))); }));
};
function tirage(graine: number): () => number {
  let g = graine;
  return () => (g = (g * 48271) % 2147483647) / 2147483647;
}
/** Tourne ou étire au hasard une arête ou une face : écart le plus grand laissé, solides ouverts, faces tordues. */
function essais(perce: boolean, n: number) {
  const hasard = tirage(77), bilan = { tordues: 0, ouverts: 0, pire: 0 };
  const noms = Object.keys(PLANS) as (keyof typeof PLANS)[];
  for (let k = 0; k < n; k++) {
    const { m, dans } = prisme(PLANS[noms[k % noms.length]!], 1 + hasard() * 2, perce), c = contexte(m, dans);
    const ids = Object.keys(k % 3 ? c.aretes : c.faces), id = ids[Math.floor(hasard() * ids.length)]!, a = c.aretes[id];
    const ps = a ? [a.a, a.b].map((s) => c.sommets[s]!.position) : positionsFace(c, c.faces[id]!).exterieur;
    const o = v3(...(["x", "y", "z"] as const).map((x) => ps.reduce((s, p) => s + p[x], 0) / ps.length) as [number, number, number]);
    // Petits angles compris : c'est là que deux plis se ressemblent sans être dans le même plan.
    const angle = (hasard() - 0.5) * (k % 2 ? 0.2 : 2e-4), axe = [v3(0, 0, 1), v3(1, 0, 0), v3(0, 1, 0)][Math.floor(hasard() * 3)]!;
    const apres = (k % 4 === 3 ? mettreAEchelle(m, [id], o, v3(1 + angle, 1 - angle / 2, 1 + angle), { dans }) : tourner(m, [id], o, axe, angle, { dans })).modele;
    const e = ecart(apres, dans);
    if (e > 2e-6) bilan.tordues++;
    if (!estSolide(apres, dans)) bilan.ouverts++;
    bilan.pire = Math.max(bilan.pire, e);
  }
  return bilan;
}

describe("faces voisines d'une arête ou d'une face tournée en partie", () => {
  it("sans trou : toutes les faces restent planes, l'objet reste fermé", () => {
    expect(essais(false, 800)).toMatchObject({ tordues: 0, ouverts: 0 });
  }, 60_000);
  it("face percée : elle se plie autour de son trou, presque toujours", () => {
    const b = essais(true, 400);
    expect(b.ouverts).toBe(0);
    // Un pli qui se retournerait n'est pas posé : la face reste telle quelle (5 cas sur 400 ; 137 avant les plis).
    expect(b.tordues).toBeLessThan(10);
  }, 60_000);
});
