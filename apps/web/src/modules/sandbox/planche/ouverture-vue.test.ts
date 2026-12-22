import { describe, expect, it } from "vitest";
import { type PlancheChargee, regleOuverture } from "./ouverture-vue";

const A = { id: "a" };
const B = { id: "b" };
const essaiA = { id: "essai", brouillonDe: "a" };
/** Ouvre les Planches l'une après l'autre et rend la règle appliquée à la dernière. */
const suite = (planches: readonly PlancheChargee[], videAvant = false) => {
  const ouvertes = new Set<string>();
  return planches.map((p, i) => regleOuverture(planches[i - 1] ?? null, p, i === 0 || videAvant, ouvertes)).at(-1);
};

describe("vue à l'ouverture d'une Planche", () => {
  it("première ouverture dans l'onglet : le dessin est cadré, aussi pour une autre Planche", () => {
    expect(suite([A])).toBe("cadrer");
    expect(suite([A, B])).toBe("cadrer");
  });
  it("Essayer en brouillon garde la vue", () => expect(suite([A, essaiA])).toBe("garder"));
  it("Appliquer ou Abandonner garde la vue, même si l'onglet s'est ouvert sur le brouillon", () => {
    expect(suite([A, essaiA, A])).toBe("garder");
    expect(suite([essaiA, A])).toBe("garder");
  });
  it("version plus récente du serveur pour la Planche ouverte : la vue reste", () => expect(suite([A, A])).toBe("garder"));
  it("brouillon gardé comme variante, puis rechargé : la vue reste", () => expect(suite([A, essaiA, { id: "essai" }])).toBe("garder"));
  it("retour à une Planche déjà ouverte après une autre : cadrée seulement si rien n'en est visible", () => expect(suite([A, B, A])).toBe("si-invisible"));
  it("la Planche affichée était vide : son premier dessin est cadré", () => expect(suite([A, A], true)).toBe("cadrer"));
  it("retour depuis une Planche vide à une Planche déjà ouverte : la vue reste si le dessin s'y voit", () => expect(suite([A, B, A], true)).toBe("si-invisible"));
});
