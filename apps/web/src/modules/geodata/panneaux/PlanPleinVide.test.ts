import { describe, expect, it } from "vitest";
import { longueurBarre } from "./PlanPleinVide";

describe("échelle du plan plein et vide", () => {
  it("garde la plus grande longueur ronde sous un tiers du plan", () => {
    expect([222.6, 90, 150, 6100, 3, 0.9].map(longueurBarre)).toEqual([50, 20, 50, 2000, 1, 0.2]);
  });
});
