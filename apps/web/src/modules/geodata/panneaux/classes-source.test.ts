// E17 : les classes de la légende de la source ont leurs propres textes anglais, réservés à la fiche d'occupation du sol ;
// le même mot ailleurs garde sa traduction (« Bâti » reste une couche de bâtiments).
import { describe, expect, it } from "vitest";
import en from "../../../lib/i18n/en.json";
import { Traducteur } from "../../../lib/i18n/traduire";
import { MARQUE_CLASSE } from "./CatalogueThematique";

describe("classes de la légende de la source", () => {
  const t = new Traducteur(en as Record<string, string>);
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
