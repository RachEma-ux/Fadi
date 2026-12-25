import { expect, it } from "vitest";
import * as P from "./index.js";
import { ajouterSegments, grouper, inverserFace, modeleVide, pousserTirer, rotation, transformer, type Modele } from "./geometrie-libre.js";
import { v3 } from "./vecteur.js";

const prisme = (m: Modele, z: number, haut: number, pts: readonly (readonly [number, number])[]) => {
  const x = ajouterSegments(m, pts.map((p, i) => { const q = pts[(i + 1) % pts.length]!; return [v3(p[0], p[1], z), v3(q[0], q[1], z)] as const; })).modele;
  return pousserTirer(x, Object.keys(x.racine.faces).find((f) => !m.racine.faces[f])!, haut).modele;
};
const L = [[0, 0], [5, 0], [5, 1], [1, 1], [1, 4], [0, 4]] as const;
const carre = (x: number, y: number, c = 1) => [[x, y], [x + c, y], [x + c, y + c], [x, y + c]] as const;
const ligne = (m: Modele, angle = 0) => {
  const g = grouper(m, Object.keys(m.racine.faces), { nom: "Ensemble" });
  return P.metre(transformer(g.modele, [g.occurrence], rotation(v3(0, 0, 0), v3(1, 2, 3), angle)).modele, { portee: "tout" }).lignes[0]!;
};

it("un L et un poteau à l'écart dans son creux : 24 + 3 m³, tourné ou non, faces inversées ou non", () => {
  const m = prisme(prisme(modeleVide(), 0, 3, L), 0, 3, carre(2, 2));
  for (const angle of [0, 0.7]) expect(ligne(m, angle)).toMatchObject({ motifVolume: null, volume: expect.closeTo(27, 6) });
  const inverse = Object.keys(m.racine.faces).slice(0, 3).reduce((x, f) => inverserFace(x, f).modele, m);
  expect(ligne(inverse)).toMatchObject({ motifVolume: null, volume: expect.closeTo(27, 6) });
});

it("un poteau dans la matière du L, ou qui la traverse : non évalué, jamais une somme", () => {
  // Dans la matière, sans toucher aucune face.
  expect(ligne(prisme(prisme(modeleVide(), 0, 3, L), 1, 1, carre(0.25, 0.25, 0.5)))).toMatchObject({ volume: null, motifVolume: "relation-coques-non-qualifiee" });
  const [a, b] = [prisme(modeleVide(), 0, 3, L), prisme(modeleVide(), 1, 1, carre(0.5, 2))];
  // Deux corps qui se traversent, posés sans que le dessin les coupe entre eux.
  const n = (x: string) => `q${x}`, c = b.racine;
  const deux: Modele = { ...a, prochainId: 10_000, racine: {
    ...a.racine,
    sommets: { ...a.racine.sommets, ...Object.fromEntries(Object.values(c.sommets).map((s) => [n(s.id), { ...s, id: n(s.id) }])) },
    aretes: { ...a.racine.aretes, ...Object.fromEntries(Object.values(c.aretes).map((e) => [n(e.id), { ...e, id: n(e.id), a: n(e.a), b: n(e.b) }])) },
    faces: { ...a.racine.faces, ...Object.fromEntries(Object.values(c.faces).map((f) => [n(f.id), { ...f, id: n(f.id), exterieur: f.exterieur.map(n), trous: f.trous.map((t) => t.map(n)) }])) },
  } };
  expect(P.metre(deux, { portee: "tout" }).lignes[0]).toMatchObject({ volume: null, motifVolume: "relation-coques-non-qualifiee" });
});
