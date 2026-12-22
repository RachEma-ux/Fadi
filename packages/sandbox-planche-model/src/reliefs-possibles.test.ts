import { describe, expect, it } from "vitest";
import { ajouterRectangle, creerGroupeDepuisFaces, eclater, modeleVide, type Modele } from "./geometrie-libre.js";
import { reliefsPossibles } from "./reliefs-possibles.js";
import { v3, type Vec3 } from "./vecteur.js";

/** Grille de 4 × 4 mailles, deux triangles par maille ; `h` : hauteur au point. */
const grille = (h: (x: number, y: number) => number): Vec3[][][] => {
  const p = (x: number, y: number) => v3(x, y, h(x, y)), r: Vec3[][][] = [];
  for (let x = 0; x < 4; x += 1) for (let y = 0; y < 4; y += 1) r.push([[p(x, y), p(x + 1, y), p(x + 1, y + 1)]], [[p(x, y), p(x + 1, y + 1), p(x, y + 1)]]);
  return r;
};

describe("formes qui ressemblent à un relief", () => {
  it("signale un sol maillé, même sans aucune trace de son origine", () => {
    expect(reliefsPossibles(creerGroupeDepuisFaces(modeleVide(), grille((x, y) => 0.3 * x + 0.1 * x * y), { nom: "Forme" }).modele)).toBe(1);
  });
  /** Sol éclaté à la racine, à côté ou au-dessous des formes `autres`. */
  const eclateAvec = (autres: Vec3[][][]): Modele => {
    const sol = creerGroupeDepuisFaces(modeleVide(), grille((x, y) => 0.3 * x + 0.1 * x * y), { nom: "Sol" }).modele;
    const tout = creerGroupeDepuisFaces(sol, autres, { nom: "Autres" }).modele;
    return Object.keys(tout.racine.occurrences).reduce((m, o) => eclater(m, o).modele, tout);
  };
  const boite = (x: number): Vec3[][][] => {
    const s = [0, 1].flatMap((z) => [v3(x, 10, z), v3(x + 1, 10, z), v3(x + 1, 11, z), v3(x, 11, z)]);
    return [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]].map((f) => [f.map((i) => s[i]!)]);
  };
  it("signale un sol éclaté parmi des volumes dessinés sans groupe", () => {
    expect(reliefsPossibles(eclateAvec(Array.from({ length: 10 }, (_, i) => boite(3 * i)).flat()))).toBe(1);
  });
  it("signale un sol éclaté sous deux pans de toit", () => {
    const a = v3(0, 0, 9), b = v3(4, 0, 9), c = v3(2, 2, 11), d = v3(4, 4, 9);
    expect(reliefsPossibles(eclateAvec([[[a, b, c]], [[b, d, c]]]))).toBe(1);
  });
  it("signale chaque sol d'un même dessin, et un sol avec ses bords verticaux", () => {
    const loin = grille((x, y) => 0.2 * x + 0.1 * x * y).map((f) => f.map((l) => l.map((p) => v3(p.x + 20, p.y, p.z))));
    expect(reliefsPossibles(eclateAvec(loin))).toBe(2);
    const bord = [0, 1, 2, 3].map((x) => [[v3(x, 0, -1), v3(x + 1, 0, -1), v3(x + 1, 0, 0.3 * (x + 1)), v3(x, 0, 0.3 * x)]]);
    expect(reliefsPossibles(eclateAvec(bord))).toBe(1);
  });
  it("laisse un volume maillé, dont deux faces se superposent", () => {
    const haut = v3(0, 0, 1), bas = v3(0, 0, -1), n = 8, tour = Array.from({ length: n }, (_, i) => v3(Math.cos((i * 2 * Math.PI) / n), Math.sin((i * 2 * Math.PI) / n), 0));
    const faces = tour.flatMap((p, i) => [[[p, tour[(i + 1) % n]!, haut]], [[tour[(i + 1) % n]!, p, bas]]]);
    expect(reliefsPossibles(creerGroupeDepuisFaces(modeleVide(), faces, { nom: "Forme" }).modele)).toBe(0);
  });
  it("laisse un mur, une dalle maillée à plat et un pan unique", () => {
    expect(reliefsPossibles(modeleVide())).toBe(0);
    expect(reliefsPossibles(creerGroupeDepuisFaces(modeleVide(), grille(() => 2), { nom: "Dalle" }).modele)).toBe(0);
    expect(reliefsPossibles(ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 1), v3(0, 4, 0)).modele)).toBe(0);
  });
});
