import { describe, expect, it } from "vitest";
import { texteAttribution } from "./maptiler";

// Audit du 24.12.2026 : l'attribution du serveur de tuiles est une donnée tierce, jamais injectée en HTML actif.
describe("texteAttribution", () => {
  it("garde le texte et retire les balises", () => {
    expect(texteAttribution('<a href="https://www.maptiler.com/copyright/">© MapTiler</a> <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>'))
      .toBe("© MapTiler © OpenStreetMap");
  });
  it("neutralise une balise active", () => {
    expect(texteAttribution('<img src=x onerror="alert(1)">© X')).toBe("© X");
  });
  it("repli sur « © MapTiler » si absente ou vide", () => {
    expect(texteAttribution(undefined)).toBe("© MapTiler");
    expect(texteAttribution("<b></b>")).toBe("© MapTiler");
  });
});
