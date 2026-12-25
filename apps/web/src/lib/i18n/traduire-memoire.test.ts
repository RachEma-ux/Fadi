/** Défaut de mémoire du traducteur (relecture du lot des nombres) : rouge avec une mémoire des sorties, vert sans. */
import { describe, expect, it } from "vitest";
import dico from "./en.json";
import { Traducteur } from "./traduire";

describe("traducteur sans mémoire des textes produits", () => {
  it("« 12,345 m » français vaut 12.345 m, même après l'affichage de « 12 345 m »", () => {
    const t = new Traducteur({});
    expect(t.traduire("12\u202f345 m")).toBe("12,345 m");
    expect(t.traduire("12,345 m")).toBe("12.345 m");
  });
  it("un mot français égal à une traduction déjà affichée garde sa propre traduction", () => {
    const t = new Traducteur(dico as Record<string, string>);
    expect(t.traduire("Emplacement")).toBe("Location");
    expect(t.traduire("Location")).toBe("Rental");
  });
  it("un nombre à forme anglaise certaine n'est jamais changé", () => {
    const t = new Traducteur({});
    expect(t.traduire("1,000.0 m²")).toBe("1,000.0 m²");
    expect(t.traduire("1,234,567 triangles")).toBe("1,234,567 triangles");
  });
});
