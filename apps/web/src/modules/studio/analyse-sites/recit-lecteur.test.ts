import { describe, expect, it } from "vitest";
import { indexApresGlissement, indexApresTouche, PAS_LECTURE_MS, pasAutomatique, SEUIL_GLISSEMENT_PX } from "./recit-lecteur";

describe("ASP-L13b · règles du lecteur de récit", () => {
  it("suit la table C2 commune et borne l'index", () => {
    expect(indexApresTouche("ArrowRight", 0, 3)).toBe(1);
    expect(indexApresTouche("ArrowDown", 1, 3)).toBe(2);
    expect(indexApresTouche("PageDown", 0, 3)).toBe(1);
    expect(indexApresTouche(" ", 0, 3)).toBe(1);
    expect(indexApresTouche("ArrowLeft", 2, 3)).toBe(1);
    expect(indexApresTouche("PageUp", 1, 3)).toBe(0);
    expect(indexApresTouche("End", 0, 3)).toBe(2);
    expect(indexApresTouche("Home", 2, 3)).toBe(0);
    expect(indexApresTouche("ArrowRight", 2, 3)).toBeNull();
    expect(indexApresTouche("ArrowLeft", 0, 3)).toBeNull();
    expect(indexApresTouche("Home", 0, 3)).toBeNull();
    expect(indexApresTouche("a", 1, 3)).toBeNull();
    expect(indexApresTouche("ArrowRight", 0, 0)).toBeNull();
  });
  it("ne prend qu'un glissement horizontal franc", () => {
    expect(indexApresGlissement(-SEUIL_GLISSEMENT_PX, 0, 0, 3)).toBe(1);
    expect(indexApresGlissement(120, 10, 1, 3)).toBe(0);
    expect(indexApresGlissement(-8, 0, 0, 3)).toBeNull();
    expect(indexApresGlissement(-60, 80, 0, 3)).toBeNull();
    expect(indexApresGlissement(-120, 0, 2, 3)).toBeNull();
    expect(indexApresGlissement(120, 0, 0, 3)).toBeNull();
  });
  it("avance de 5 s en 5 s et s'arrête à la dernière carte", () => {
    expect(PAS_LECTURE_MS).toBe(5000);
    expect(pasAutomatique(0, 3)).toEqual({ index: 1, continuer: true });
    expect(pasAutomatique(1, 3)).toEqual({ index: 2, continuer: true });
    expect(pasAutomatique(2, 3)).toEqual({ index: 2, continuer: false });
  });
});
