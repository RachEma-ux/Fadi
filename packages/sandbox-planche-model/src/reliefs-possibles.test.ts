import { describe, expect, it } from "vitest";
import { ajouterRectangle, creerGroupeDepuisFaces, modeleVide } from "./geometrie-libre.js";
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
  it("laisse un mur, une dalle maillée à plat et un pan unique", () => {
    expect(reliefsPossibles(modeleVide())).toBe(0);
    expect(reliefsPossibles(creerGroupeDepuisFaces(modeleVide(), grille(() => 2), { nom: "Dalle" }).modele)).toBe(0);
    expect(reliefsPossibles(ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 1), v3(0, 4, 0)).modele)).toBe(0);
  });
});
