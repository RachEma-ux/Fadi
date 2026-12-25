import { describe, expect, it } from "vitest";
import { ajouterRectangle, modeleVide, type Modele } from "./geometrie-libre.js";
import { v3 } from "./vecteur.js";
import { designerObjets } from "./designation-objet.js";

describe("désignation d'un objet sans son identifiant", () => {
  it("numérote faces et arêtes dans l'ordre de création", () => {
    let m: Modele = modeleVide();
    for (let i = 0; i < 4; i++) m = ajouterRectangle(m, v3(i * 5, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
    const nommer = designerObjets(m);
    const faces = Object.keys(m.racine.faces).sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
    expect(faces.map(nommer)).toEqual([1, 2, 3, 4].map((rang) => ({ type: "face", nom: null, rang })));
    expect(new Set(Object.keys(m.racine.aretes).map((id) => nommer(id)?.rang)).size).toBe(16);
    expect(nommer("f9999")).toBeNull();
    expect(nommer("constructor")).toBeNull();
  });
  it("rend le nom d'un objet, sinon celui de sa définition, sinon son rang", () => {
    const base = modeleVide();
    const contenu = base.racine;
    const occ = (id: string, definition: string, nom?: string) => ({ id, definition, transformation: [], ...(nom === undefined ? {} : { nom }) });
    const m = {
      ...base,
      definitions: { d1: { id: "d1", nom: "Mur nord", genre: "groupe", contenu }, d2: { id: "d2", nom: "", genre: "composant", contenu } },
      racine: { ...base.racine, occurrences: { o10: occ("o10", "d1", " "), o2: occ("o2", "d1", "Pignon"), o11: occ("o11", "d2") } },
    } as unknown as Modele;
    const nommer = designerObjets({ ...m, annotations: { balises: { b3: { id: "b3", nom: "Façade" } } } } as unknown as Modele);
    expect(nommer("b3")).toEqual({ type: "balise", nom: "Façade", rang: 1 });
    expect(nommer("o2")).toEqual({ type: "groupe", nom: "Pignon", rang: 1 });
    expect(nommer("o10")).toEqual({ type: "groupe", nom: "Mur nord", rang: 2 });
    expect(nommer("o11")).toEqual({ type: "composant", nom: null, rang: 1 });
  });
});
