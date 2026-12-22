import { describe, expect, it } from "vitest";
import { gardeLaVue } from "./ouverture-vue";

const A = { id: "a" };
const B = { id: "b" };
const essaiA = { id: "essai", brouillonDe: "a" };

describe("vue à l'ouverture d'une Planche", () => {
  it("premier chargement et passage à une autre Planche : le dessin est cadré", () => {
    expect(gardeLaVue(null, A, true)).toBe(false);
    expect(gardeLaVue(null, A, false)).toBe(false);
    expect(gardeLaVue(A, B, false)).toBe(false);
    expect(gardeLaVue(B, A, false)).toBe(false);
    expect(gardeLaVue(essaiA, B, false)).toBe(false);
  });
  it("Essayer en brouillon garde la vue", () => expect(gardeLaVue(A, essaiA, false)).toBe(true));
  it("Appliquer ou Abandonner garde la vue", () => expect(gardeLaVue(essaiA, A, false)).toBe(true));
  it("version plus récente du serveur pour la Planche ouverte : la vue reste", () => expect(gardeLaVue(A, A, false)).toBe(true));
  it("brouillon gardé comme variante, puis rechargé : la vue reste", () => expect(gardeLaVue(essaiA, { id: "essai" }, false)).toBe(true));
  it("la Planche affichée était vide : son premier dessin est cadré", () => expect(gardeLaVue(A, A, true)).toBe(false));
});
