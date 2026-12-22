// Un nom masqué ou retiré à l'impression est un texte d'interface traduit ; un nom saisi ne l'est jamais.
import { describe, expect, it } from "vitest";
import { Traducteur } from "./traduire";
import dico from "./en.json";
import { NOM_NON_IMPRIME, NOM_NON_MONTRE, translateNomSaisi } from "./nom-saisi";

describe("translateNomSaisi", () => {
  it("nom saisi en translate=no ; nom masqué ou non imprimé traduit par le dictionnaire", () => {
    expect(translateNomSaisi("Villa du lac")).toBe("no");
    expect(translateNomSaisi(NOM_NON_MONTRE)).toBeUndefined();
    expect(translateNomSaisi(NOM_NON_IMPRIME)).toBeUndefined();
    expect(new Traducteur(dico).traduire(NOM_NON_MONTRE)).toBe("Name not shown");
    expect(new Traducteur(dico).traduire(NOM_NON_IMPRIME)).toBe("Name not printed");
  });
});
