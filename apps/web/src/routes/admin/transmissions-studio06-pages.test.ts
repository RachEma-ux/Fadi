import { describe, expect, it } from "vitest";
import { ajouterPage, cheminDecisions, lirePageDecisions } from "./transmissions-studio06-pages";

describe("liste des transmissions Studio 06 : suite de la liste (L08c)", () => {
  it("garde le filtre en cours et ajoute le curseur des pages suivantes", () => {
    expect(cheminDecisions("toutes", null)).toBe("/studio06/api/decisions");
    expect(cheminDecisions("non-validee", null)).toBe("/studio06/api/decisions?etat=non-validee");
    expect(cheminDecisions("approuvee", "1201")).toBe("/studio06/api/decisions?etat=approuvee&avant=1201");
    expect(cheminDecisions("toutes", "7")).toBe("/studio06/api/decisions?avant=7");
  });

  it("lit la page et son curseur, et ne retient pas un curseur illisible", () => {
    expect(lirePageDecisions({ suite: "42", decisions: [{ id: "43" }] })).toEqual({ suite: "42", decisions: [{ id: "43" }] });
    expect(lirePageDecisions({ suite: null, decisions: [] })).toEqual({ suite: null, decisions: [] });
    expect(lirePageDecisions({ suite: "x;1", decisions: "x" })).toEqual({ suite: null, decisions: [] });
    expect(lirePageDecisions({ suite: 42 })).toEqual({ suite: null, decisions: [] });
    expect(lirePageDecisions(null)).toEqual({ suite: null, decisions: [] });
  });

  it("ajoute la page suivante à la fin sans doubler une demande", () => {
    expect(ajouterPage([{ id: "3" }, { id: "2" }], [{ id: "2" }, { id: "1" }])).toEqual([{ id: "3" }, { id: "2" }, { id: "1" }]);
    expect(ajouterPage([], [{ id: "1" }])).toEqual([{ id: "1" }]);
  });
});
