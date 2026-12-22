import { describe, expect, it } from "vitest";
import { BORNES_FILTRE_CLASSE, lireFiltreClasse, objetRetenuParFiltre } from "./filtre-classe.js";

describe("T12 · filtre par classe", () => {
  it("retient la valeur lue comme texte, comme `->>` en base", () => {
    const f = { propriete: "highway", valeurs: ["primary", "4"] };
    expect(objetRetenuParFiltre({ highway: "primary" }, f)).toBe(true);
    expect(objetRetenuParFiltre({ highway: "service" }, f)).toBe(false);
    expect(objetRetenuParFiltre({ highway: 4 }, f)).toBe(true);
    expect(objetRetenuParFiltre({}, f)).toBe(false);
    expect(objetRetenuParFiltre({ highway: null }, { propriete: "highway", valeurs: ["null"] })).toBe(false);
    expect(objetRetenuParFiltre(Object.create({ highway: "primary" }) as Record<string, unknown>, f)).toBe(false);
    expect(objetRetenuParFiltre({ highway: "x" }, null)).toBe(true);
  });
  it("lit la requête dans les bornes du modèle, ensemble ou pas du tout", () => {
    expect(lireFiltreClasse(undefined, undefined)).toBeNull();
    expect(lireFiltreClasse("highway", ["primary", " secondary"])).toEqual({ propriete: "highway", valeurs: ["primary", "secondary"] });
    // Une valeur réelle peut contenir une virgule : elle n'est pas découpée.
    expect(lireFiltreClasse("name", "Rue de Lausanne, nord")).toEqual({ propriete: "name", valeurs: ["Rue de Lausanne, nord"] });
    expect(lireFiltreClasse("highway", ["primary", ""])).toBeUndefined();
    expect(lireFiltreClasse(["a", "b"], "primary")).toBeUndefined();
    expect(lireFiltreClasse("highway", undefined)).toBeUndefined();
    expect(lireFiltreClasse(undefined, "primary")).toBeUndefined();
    const n = BORNES_FILTRE_CLASSE.valeursMax;
    expect(lireFiltreClasse("highway", Array.from({ length: n }, (_, i) => `v${i}`))).not.toBeUndefined();
    expect(lireFiltreClasse("highway", Array.from({ length: n + 1 }, (_, i) => `v${i}`))).toBeUndefined();
    expect(lireFiltreClasse("h".repeat(BORNES_FILTRE_CLASSE.longueurMax + 1), "a")).toBeUndefined();
  });
});
