/**
 * Adaptateur manifold-3d de la Planche de l'Atelier (ADR-COMPUTE-01, lot B4) : un échec transitoire du chargement n'est pas
 * mémorisé, la demande suivante réessaie (revue de Codex D sur #770). Module manifold-3d simulé (aucun WASM chargé).
 */
import { readFileSync } from "node:fs";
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

  it("n'importe le noyau manifold qu'à la demande (jamais au chemin d'ouverture, #761 × #770)", () => {
    const source = readFileSync(new URL("./booleens-manifold.ts", import.meta.url), "utf8");
    // Seuls les imports de types et l'import dynamique sont admis : un import de valeur placerait le noyau
    // (morceau `manifold-*.js`) dans le chemin d'ouverture de la Planche.
    expect(source).not.toMatch(/^import\s+(?!type\b)[^;]*lib\/calcul\/manifold"/m);
    expect(source).toMatch(/await import\("[./]+lib\/calcul\/manifold"\)/);
  });
});
