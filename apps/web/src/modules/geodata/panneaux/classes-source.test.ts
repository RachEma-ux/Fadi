// E17 : les classes de la légende de la source ont leurs propres textes anglais, réservés à la fiche d'occupation du sol ;
// le même mot ailleurs garde sa traduction (« Bâti » reste une couche de bâtiments).
import { describe, expect, it } from "vitest";
import en from "../../../lib/i18n/en.json";
import { Traducteur } from "../../../lib/i18n/traduire";
import { MARQUE_CLASSE } from "./diagramme/Valeur";

describe("classes de la légende de la source", () => {
  const t = new Traducteur(en as Record<string, string>);
  // Phrases de `motifRepli` (apps/api, producteurs/territoire.ts), avec leurs espaces insécables.
  it("dit en anglais que la lecture à 10 m est remplacée par la grille publiée", () => {
    for (const [fr, en] of [["2", "2"], [(1109).toLocaleString("fr-FR"), "1,109"]])
      expect(t.traduire(`Lecture à 10\u00a0m indisponible : valeurs lues sur la grille publiée, cellules d’environ ${fr}\u00a0m.`).replace(/\s/g, " "))
        .toBe(`10 m reading unavailable: values read from the published grid, cells of about ${en} m.`);
    expect(t.traduire("Lecture à 10\u00a0m indisponible : valeurs lues sur la grille publiée.").replace(/\s/g, " "))
      .toBe("10 m reading unavailable: values read from the published grid.");
  });
  it("en anglais, le nom de la classe dans la source ; ailleurs, la traduction commune", () => {
    expect(t.traduire("Bâti" + MARQUE_CLASSE)).toBe("Built-up");
    expect(t.traduire("Sol nu ou végétation clairsemée" + MARQUE_CLASSE)).toBe("Bare / sparse vegetation");
    expect(t.traduire("Bâti")).toBe("Buildings");
    expect(t.traduire("Sol nu ou végétation clairsemée")).toBe("Bare or sparse vegetation");
  });
  it("une classe sans entrée garde son libellé publié", () => {
    expect(t.traduire("Classe fictive A" + MARQUE_CLASSE)).toBe("Classe fictive A" + MARQUE_CLASSE);
  });
});
