import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NomEtVersion } from "./NomsContexte";

const texte = (nom: string | undefined, actuelle: boolean) =>
  renderToStaticMarkup(<NomEtVersion nom={nom} absent="Nom de la zone non disponible" version="7" actuelle={actuelle} />).replace(/<[^>]+>/g, "");

describe("nom d'une zone ou d'un site à côté de la version retenue", () => {
  it("dit « nom actuel » à côté d'une version passée", () => {
    expect(texte("Rive nord", true)).toBe("Rive nord, version 7");
    expect(texte("Rive nord", false)).toBe("version 7, nom actuel : Rive nord");
  });
  it("dit le nom absent, et rien tant qu'il n'est pas lu", () => {
    expect(texte("", false)).toBe("Nom de la zone non disponible, version 7");
    expect(texte(undefined, false)).toBe("version 7");
  });
});
