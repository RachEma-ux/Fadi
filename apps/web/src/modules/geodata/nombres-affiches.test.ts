import { afterEach, describe, expect, it, vi } from "vitest";
import { abregerValeur, formatNombre, lireValeur, passerEnManuel, REGLAGE_ORIGINE } from "@parcours/geodata-model";
import { colorationIndicateur, entreesRaster } from "./composition-ops";
import { langueNombres, nombreSaisiDans } from "./nombres-affiches";

afterEach(() => vi.unstubAllGlobals());

describe("nombres de GeoData dans la langue de l'écran (X-404)", () => {
  it("la langue est celle de la page, le français d'office", () => {
    expect(langueNombres()).toBe("fr");
    vi.stubGlobal("document", { documentElement: { lang: "en" } });
    expect(langueNombres()).toBe("en");
    vi.stubGlobal("document", { documentElement: { lang: "fr" } });
    expect(langueNombres()).toBe("fr");
  });
  it("virgule décimale en français, point décimal et virgule des milliers en anglais", () => {
    expect(formatNombre(1234567.891, 2)).toBe("1\u202f234\u202f567,89");
    expect(formatNombre(1234567.891, 2, "en")).toBe("1,234,567.89");
    expect(formatNombre(-0.001, 2, "en")).toBe("0.00");
    expect(formatNombre(999, 0, "en")).toBe("999");
  });
  it("étiquette de carte : zéros de fin retirés, jamais ceux d'un groupe de milliers", () => {
    expect([12.5, 12, 1000, 9000, 12500, 1.2e9].map((x) => abregerValeur(x, null, "en"))).toEqual(["12.5", "12", "1,000", "9,000", "12.5\u202fk", "1.2\u202fbn"]);
    expect([1000, 1e9].map((x) => abregerValeur(x, null))).toEqual(["1\u202f000", "1\u202fMd"]);
    expect(abregerValeur(20, "%", "en")).toBe("20\u202f%");
  });
  it("légende des classes et légende d'une grille dans la même langue", () => {
    const valeurs = new Map([1, 5, 20, 1500].map((v, i) => [String(i), lireValeur(v, null)]));
    const reglage = passerEnManuel(REGLAGE_ORIGINE, "i", [4.5, 1200]);
    const lire = (langue?: "en") => colorationIndicateur(valeurs, "%", "i", reglage, langue)!.entrees.map((e) => e.libelle);
    expect(lire()).toEqual(["< 4,50 %", "4,50 % – < 1\u202f200,00 %", "≥ 1\u202f200,00 %"]);
    expect(lire("en")).toEqual(["< 4.50 %", "4.50 % – < 1,200.00 %", "≥ 1,200.00 %"]);
    const grille = { min: 0, max: 10, unite: "m", palette: ["#000000", "#ffffff"] } as unknown as Parameters<typeof entreesRaster>[0];
    expect(entreesRaster(grille, "en")[1]!.libelle).toBe("2.50 m");
  });
  it("un seuil affiché puis repris tel quel garde sa valeur, dans les deux langues", () => {
    for (const langue of ["fr", "en"] as const) for (const x of [0.125, 7, 15.2, 1200, 1234567.5, -1500])
      expect(nombreSaisiDans(formatNombre(x, 3, langue), langue)).toBe(x);
    expect(nombreSaisiDans("1,300", "en")).toBe(1300);
    expect(nombreSaisiDans("1,300", "fr")).toBe(1.3);
    expect(nombreSaisiDans("15,2", "en")).toBe(15.2);
    expect(nombreSaisiDans("0,125", "en")).toBe(0.125);
    expect(nombreSaisiDans("1,2,3", "en")).toBeNull();
    expect(nombreSaisiDans("", "en")).toBeNull();
  });
});
