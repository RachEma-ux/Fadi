import { describe, expect, it } from "vitest";
import { newStudioDocument, type StudioDocument } from "@parcours/atelier-model";
import { nomObjet, nomsObjets } from "./noms-objets";

describe("nom d'un objet de l'étude, à la place de son identifiant", () => {
  const carre = [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 2 }];
  const mur = (id: string) => ({ id, type: "wall" });
  const doc = {
    ...newStudioDocument("d"),
    architecture: [mur("w1"), { id: "p1", type: "opening", kind: "porte" }, mur("w2"), { id: "o1", type: "opening" }, { id: "s1", type: "slab" }],
    objects: [
      { id: "l12-pl-7af4cdf3", type: "polyline", closed: true, points: carre }, { id: "l13-pl-7af4cdf3", type: "polyline", closed: true, points: carre },
      { id: "x", type: "polyline", closed: true, points: carre },
    ],
    annotations: [{ id: "l12-nom-pl-7af4cdf3", type: "text", content: "01 Séjour" }],
    subdivisions: [{ id: "v1", ouvrage: { nom: "Escalier A", classe: null, type: null } }, { id: "v2" }],
    composants: [{ id: "c", nom: "Chaise" }], occurrences: [{ id: "oc", composantId: "c" }],
  } as unknown as StudioDocument;
  const noms = nomsObjets(doc), lire = (id: string) => nomObjet(noms, id);

  it("le nom du projet quand il existe, jamais traduit", () => {
    expect(["l12-pl-7af4cdf3", "v1", "oc"].map(lire)).toEqual(["01 Séjour", "Escalier A", "Chaise"].map((texte) => ({ texte, donnee: true })));
  });
  it("sinon la nature et le rang ; un local sans nom reste un local", () => {
    expect(["w1", "w2", "p1", "o1", "s1", "l13-pl-7af4cdf3", "x", "v2"].map((id) => lire(id).texte)).toEqual(["Mur 1", "Mur 2", "Porte 1", "Ouverture 1", "Dalle 1", "Local 2", "Polyligne 1", "Volume 2"]);
    expect(lire("w1").donnee).toBe(false);
  });
  it("un nom qui revient reçoit son rang, sans jamais prendre un nom déjà porté", () => {
    const n = nomsObjets({ ...newStudioDocument("d"), architecture: [mur("w1")], composants: [{ id: "c", nom: "Chaise" }, { id: "t", nom: "Chaise (2)" }, { id: "m", nom: "Mur 1" }],
      occurrences: [["a", "c"], ["b", "t"], ["e", "c"], ["f", "c"], ["g", "m"]].map(([id, composantId]) => ({ id, composantId })) } as unknown as StudioDocument);
    const textes = ["w1", "a", "b", "e", "f", "g"].map((id) => nomObjet(n, id).texte);
    expect(textes).toEqual(["Mur 1", "Chaise (1)", "Chaise (2)", "Chaise (3)", "Chaise (4)", "Mur 1 (1)"]);
    expect(new Set(textes).size).toBe(textes.length);
  });
  it("un objet disparu garde son identifiant", () => expect(lire("parti")).toEqual({ texte: "parti", donnee: true }));
});
