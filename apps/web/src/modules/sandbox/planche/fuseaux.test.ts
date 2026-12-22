import { describe, expect, it } from "vitest";
import { fuseauxDuNavigateur } from "./fuseaux";

describe("Cas 2, lot 5 — fuseaux lus dans la base du navigateur", () => {
  it("liste des fuseaux : celle du navigateur", () => {
    const l = fuseauxDuNavigateur();
    expect(Array.isArray(l)).toBe(true);
    if (l.length) expect(l).toContain("Europe/Zurich");
  });
});
