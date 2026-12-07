/**
 * Adaptateur manifold-3d de la Planche de l'Atelier (ADR-COMPUTE-01, lot B4) : un échec transitoire du chargement n'est pas
 * mémorisé, la demande suivante réessaie (revue de Codex D sur #770). Module manifold-3d simulé (aucun WASM chargé).
 */
import { describe, expect, it, vi } from "vitest";
import { chargerBooleens } from "./booleens-manifold";

let essais = 0;
vi.mock("manifold-3d", () => ({
  default: async () => {
    essais += 1;
    if (essais === 1) throw new Error("réseau coupé");
    return { setup: () => undefined };
  },
}));

describe("chargement des booléens (de l'Atelier)", () => {
  it("réessaie après un premier échec, puis garde l'adaptateur", async () => {
    await expect(chargerBooleens()).rejects.toThrow("réseau coupé");
    const a = await chargerBooleens();
    expect(typeof a.union).toBe("function");
    expect(await chargerBooleens()).toBe(a);
    expect(essais).toBe(2);
  });
});
