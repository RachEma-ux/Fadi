/** GWS-557 : le texte du bloc Colorgram se replie dans la colonne de légende, jamais tronqué ni hors du cadre. */
import { describe, expect, it } from "vitest";
import { replier } from "./export-png";

const mesure = { measureText: (s: string) => ({ width: s.length * 6 }) } as unknown as CanvasRenderingContext2D;

describe("GWS-557 · repli du bloc Colorgram", () => {
  it("un nom de palette de 80 caractères passe à la ligne sans sortir de la colonne, rien n'est perdu", () => {
    const nom = "Palette des quartiers ocre et des fronts de mer, variante de fin de journée v2".padEnd(80, "x");
    expect(nom).toHaveLength(80);
    const lignes = replier(mesure, `Palette privée « ${nom} »`, 276);
    expect(lignes.length).toBeGreaterThan(1);
    for (const l of lignes) expect(l.length * 6).toBeLessThanOrEqual(276);
    expect(lignes.join(" ").replace(/\s+/g, "")).toBe(`Palette privée « ${nom} »`.replace(/\s+/g, ""));
  });
  it("un mot plus long que la colonne est coupé à la lettre", () => {
    const lignes = replier(mesure, "x".repeat(100), 276);
    for (const l of lignes) expect(l.length * 6).toBeLessThanOrEqual(276);
    expect(lignes.join("")).toBe("x".repeat(100));
  });
});
