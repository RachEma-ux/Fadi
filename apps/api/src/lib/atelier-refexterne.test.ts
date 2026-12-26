/** Références externes : quelles publications sont lues, selon le contrat et la version du modèle qu'elles portent. */
import { describe, expect, it, vi } from "vitest";
import { CONTRATS_ACCEPTES } from "@parcours/atelier-model";

vi.mock("../db/client.js", () => ({ db: {} }));
const { lisible } = await import("./atelier-refexterne.js");

describe("publication lisible (D-029)", () => {
  it.each(CONTRATS_ACCEPTES)("écrite sous %s, encore accepté : lue", (contratCommandes) => {
    expect(lisible({ catalogues: { contratCommandes, modeleAtelier: "1" } })).toBe(true);
  });

  it("sans contrat inscrit (publication ancienne) : lue", () => {
    expect(lisible({ catalogues: {} })).toBe(true);
  });

  it("contrat ou modèle plus récent : non lue", () => {
    expect(lisible({ catalogues: { contratCommandes: `atelier-commands/${CONTRATS_ACCEPTES.length + 1}` } })).toBe(false);
    expect(lisible({ catalogues: { contratCommandes: CONTRATS_ACCEPTES[0], modeleAtelier: "2" } })).toBe(false);
  });
});
