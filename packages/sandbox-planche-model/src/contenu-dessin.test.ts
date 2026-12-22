import { describe, expect, it } from "vitest";
import { contenuDessin, dessinVierge } from "./contenu-dessin.js";
import { modeleVide, type Modele } from "./geometrie-libre.js";

const avec = (x: object): Modele => ({ ...modeleVide(), ...x }) as Modele;

describe("Contenu d'un dessin", () => {
  it("Planche neuve : vide et vierge ; effacée après un dessin : vide mais plus vierge", () => {
    expect(contenuDessin(modeleVide())).toEqual({ vide: true, objets: 0, faces: 0, aretes: 0 });
    expect(dessinVierge(modeleVide())).toBe(true);
    const efface = avec({ prochainId: 12, annotations: { guides: {}, cotes: {}, textes: {}, plansDeCoupe: {}, materiaux: {}, balises: {} } });
    expect(contenuDessin(efface).vide).toBe(true);
    expect(dessinVierge(efface)).toBe(false);
  });

  it("jamais « vide » s'il reste un réglage, un composant ou une annotation", () => {
    expect(contenuDessin(avec({ annotations: { reglages: { unite: "m" } } })).vide).toBe(false);
    expect(contenuDessin(avec({ definitions: { d1: { id: "d1", nom: "Table", genre: "composant", contenu: modeleVide().racine } } })).vide).toBe(false);
    const cote = contenuDessin(avec({ annotations: { cotes: { c1: { id: "c1" } } } }));
    expect([cote.vide, cote.objets]).toEqual([false, 1]);
  });
});
