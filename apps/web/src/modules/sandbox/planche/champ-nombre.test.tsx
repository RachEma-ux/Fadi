import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { lireNombreSaisi } from "@parcours/sandbox-planche-model";
import { nombreChamp, valeurMontree } from "./champ-nombre";

const SANDBOX = join(dirname(fileURLToPath(import.meta.url)), "..");

describe("nombres des champs de saisie", () => {
  it("écrit la virgule décimale en point en anglais, et ne touche rien d'autre", () => {
    expect(["0,20", "-1,5", "2,50 m", "enduit 0,02 ; brique 0,20", "12", ""].map((v) => nombreChamp(v, "en"))).toEqual(["0.20", "-1.5", "2.50 m", "enduit 0.02 ; brique 0.20", "12", ""]);
    expect(nombreChamp("1,2,3", "en"), "une liste n'est pas un nombre").toBe("1,2,3");
    expect(nombreChamp("0,20", "fr")).toBe("0,20");
  });

  it("garde ce que la personne tape, vide compris", () => {
    expect(valeurMontree("0,5", "0,5", true, "en"), "virgule tapée en anglais").toBe("0,5");
    expect(valeurMontree("0,5", null, true, "en"), "champ quitté").toBe("0.5");
    for (const langue of ["fr", "en"] as const) expect(valeurMontree("", "", true, langue)).toBe("");
    expect(valeurMontree("Devis 1,5", null, false, "en"), "texte libre").toBe("Devis 1,5");
  });

  it("parent qui tient un nombre : la décimale se tape, le champ vidé ne devient pas 0", () => {
    expect(valeurMontree(0, "0,", true, "fr")).toBe("0,");
    expect(valeurMontree(0.5, null, true, "fr")).toBe("0,5");
    expect(valeurMontree(0.5, null, true, "en")).toBe("0.5");
    expect(valeurMontree("", "", true, "fr")).toBe("");
  });

  it("la virgule et le point se lisent tous deux", () => {
    expect(lireNombreSaisi("0,20")).toBe(0.2);
    expect(lireNombreSaisi("0.20")).toBe(0.2);
    expect(lireNombreSaisi("")).toBeNull();
  });

  it("tout champ décimal de la Planche passe par ChampNombre", () => {
    const fautes = readdirSync(SANDBOX, { recursive: true, encoding: "utf8" })
      .filter((f) => f.endsWith(".tsx") && !f.includes(".test.") && !f.endsWith("champ-nombre.tsx"))
      .filter((f) => [...readFileSync(join(SANDBOX, f), "utf8").matchAll(/<input\b/g)].some((m) => {
        const suite = readFileSync(join(SANDBOX, f), "utf8").slice(m.index);
        return /^<input\b(?:(?!\/>)[\s\S])*?inputMode=(?:"decimal"|\{[^}]*"decimal")/.test(suite);
      }));
    expect(fautes).toEqual([]);
  });
});
