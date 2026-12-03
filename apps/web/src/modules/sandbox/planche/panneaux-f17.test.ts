import { describe, expect, it } from "vitest";
import { nomDateF17, nomSceneEtude } from "./panneaux-f17";

describe("Les dates de l’étude solaire", () => {
  it("distingue le 29 février du 1er mars, y compris dans les noms de scène", () => {
    expect(nomDateF17(2, 29)).not.toBe(nomDateF17(3, 1));
    expect(nomDateF17(2, 29)).toContain("29");
    expect(nomSceneEtude(2, 29, 13)).not.toBe(nomSceneEtude(3, 1, 13));
  });
});
