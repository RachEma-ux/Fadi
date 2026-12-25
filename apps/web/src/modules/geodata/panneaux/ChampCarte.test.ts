import { describe, expect, it } from "vitest";
import type { ChampRecu } from "../client";
import { imageSuivante } from "./ChampCarte";

const champ = (id: string, n: number) => ({ id, couche: { pas: Array.from({ length: n }) } }) as unknown as ChampRecu;

describe("animation d'un champ (E57)", () => {
  const pluie = champ("pluie", 12), vent = champ("vent", 1);
  const suite = { ouvert: pluie, pas: 11, lecture: true, instantHorsPas: null };
  it("avance d'un pas entier et boucle", () => {
    expect(imageSuivante(suite, pluie).pas).toBe(0);
    expect(imageSuivante({ ...suite, pas: 3 }, pluie).pas).toBe(4);
  });
  it("une image en retard ne touche ni une lecture arrêtée, ni le champ choisi entre-temps", () => {
    const arretee = { ...suite, lecture: false }, autre = { ...suite, ouvert: vent, pas: 0, lecture: false };
    expect(imageSuivante(arretee, pluie)).toBe(arretee);
    expect(imageSuivante(autre, pluie)).toBe(autre);
  });
});
