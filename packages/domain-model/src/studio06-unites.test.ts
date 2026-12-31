import { describe, expect, it } from "vitest";
import { memeUnite, uniteAffichee, uniteEnregistree } from "./studio06-unites.js";

describe("unités de Studio 06", () => {
  it("s'affichent avec leur exposant et s'enregistrent sans lui", () => {
    for (const [donnee, lue] of [["m2", "m²"], ["m3", "m³"], ["XTS/m2", "XTS/m²"], ["CHF/m3", "CHF/m³"], ["km2", "km²"], ["m3/h", "m³/h"]] as const) {
      expect([uniteAffichee(donnee), uniteEnregistree(lue)]).toEqual([lue, donnee]);
      expect([uniteAffichee(lue), uniteEnregistree(donnee)]).toEqual([lue, donnee]);
    }
  });

  it("sont les mêmes sous leurs deux écritures, sans conversion", () => {
    for (const [a, b] of [["m²", "m2"], ["m3", "m³"], ["XTS/m²", "XTS/m2"]] as const) expect([memeUnite(a, b), memeUnite(b, a)]).toEqual([true, true]);
    for (const [a, b] of [["m2", "m3"], ["m²", "ha"], ["m", "m²"], ["XTS/m2", "m2"]] as const) expect(memeUnite(a, b)).toBe(false);
  });

  it("laisse toute autre unité telle quelle", () => {
    for (const unite of ["%", "m", "XTS", "forfait", "m25", "lot-m2a", "item2", "T3", ""]) {
      expect([uniteAffichee(unite), uniteEnregistree(unite)]).toEqual([unite, unite]);
    }
  });
});
