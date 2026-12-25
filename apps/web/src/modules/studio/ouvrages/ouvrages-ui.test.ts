import { describe, expect, it } from "vitest";
import { CLASSE_NON_DECLAREE, CLASSE_SANS_LIBELLE, codeClasse, libelleClasse } from "./ouvrages-ui";

describe("classe d'un ouvrage à l'écran", () => {
  it("un nom français, jamais un code ; le code d'une classe sans libellé reste dans les détails", () => {
    expect([libelleClasse("IfcDoor"), codeClasse("IfcDoor")]).toEqual(["Porte", null]);
    expect([libelleClasse(null), codeClasse(null)]).toEqual([CLASSE_NON_DECLAREE, null]);
    expect([libelleClasse("IfcFlowTerminal"), codeClasse("IfcFlowTerminal")]).toEqual([CLASSE_SANS_LIBELLE, "IfcFlowTerminal"]);
  });
});
