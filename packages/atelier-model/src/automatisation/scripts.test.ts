import { describe, expect, it } from "vitest";
import { nombreSaisi } from "./scripts.js";
describe("nombre saisi dans un champ (D-049)", () => {
  it("nombres et calculs, virgule décimale ; illisible → null", () => {
    expect(nombreSaisi("2,5")).toBe(2.5);
    expect(nombreSaisi(" 2,5 + 0,3 ")).toBe(2.8);
    expect(nombreSaisi("(4 - 0,2) / 2")).toBe(1.9);
    expect(nombreSaisi("3*0.9")).toBe(2.7);
    expect(nombreSaisi("abc")).toBeNull();
    expect(nombreSaisi("2 +")).toBeNull();
    expect(nombreSaisi("")).toBeNull();
  });
});

describe("paramètre tapé illisible (relecture G1-001)", () => {
  it("défaut, minimum ou maximum NaN : refusé avec son chemin, jamais écrit null", async () => {
    const { validerScript, ErreurScript } = await import("./scripts.js");
    const base = { id: "essai", nom: "Essai", commandes: [{ type: "texte.creer", params: {} }] };
    for (const c of ["defaut", "min", "max"]) {
      try {
        validerScript({ ...base, parametres: [{ nom: "n", type: "nombre", [c]: Number.NaN }] });
        expect.unreachable();
      } catch (e) {
        expect(e).toBeInstanceOf(ErreurScript);
        expect((e as InstanceType<typeof ErreurScript>).chemin).toBe(`parametres[0].${c}`);
      }
    }
    expect(validerScript({ ...base, parametres: [{ nom: "n", type: "nombre", defaut: 2.5, min: 0, max: 10 }] }).parametres[0]!.defaut).toBe(2.5);
  });
});
