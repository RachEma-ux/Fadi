import { describe, expect, it } from "vitest";
import { traduireTexteInterface } from "../../../lib/i18n";
import { nomVariante } from "./nom-variante";

describe("nom d'une variante à l'écran", () => {
  it("traduit le nom donné d'office à la première variante, jamais un nom saisi", async () => {
    await traduireTexteInterface("", "en");
    expect(nomVariante({ id: "v1", name: "Variante initiale" }, "v1", "en")).toBe("Initial variant");
    expect(nomVariante({ id: "v1", name: "Variante initiale" }, "v1", "fr")).toBe("Variante initiale");
    // Une autre variante ne reçoit jamais ce nom de l'application : une personne l'a saisi.
    expect(nomVariante({ id: "v2", name: "Variante initiale" }, "v1", "en")).toBe("Variante initiale");
    expect(nomVariante({ id: "v1", name: "Murs" }, "v1", "en")).toBe("Murs");
    expect(nomVariante({ id: "v1", name: "Variante initiale" }, undefined, "en")).toBe("Variante initiale");
  });
});
