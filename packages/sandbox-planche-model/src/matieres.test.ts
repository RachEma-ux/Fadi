import { describe, expect, it } from "vitest";
import { ajouterRectangle, copier, grouper, modeleVide, modifierAnnotations, peindreFaces, peindreFacesCote, peindreOccurrences, pousserTirer, type Modele } from "./geometrie-libre.js";
import { bilanRemplacement, elementsDeMatiere, emploiMatieres, listerMatieres, modifierMatiere, remplacerMatiere, supprimerMatiere } from "./matieres.js";
import { v3 } from "./vecteur.js";

/** Une boîte (6 faces) à la racine et trois matières : Brique (m1), Enduit (m2), Zinc (m3, inemployée). */
function base(): { m: Modele; faces: string[] } {
  let m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(2, 0, 0), v3(0, 2, 0)).modele;
  const sol = Object.keys(m.racine.faces)[0]!;
  m = pousserTirer(m, sol, 1).modele;
  m = modifierAnnotations(m, (a) => {
    a.materiaux["m1"] = { id: "m1", nom: "Brique rouge", couleur: "#b5654a" };
    a.materiaux["m2"] = { id: "m2", nom: "Enduit blanc", couleur: "#ece5d3" };
    a.materiaux["m3"] = { id: "m3", nom: "Zinc", couleur: "#8c959b" };
  }).modele;
  const faces = Object.keys(m.racine.faces);
  m = peindreFaces(m, faces.slice(0, 3), "m1").modele;
  m = peindreFacesCote(m, [faces[3]!], "verso", "m1").modele;
  m = peindreFaces(m, [faces[4]!], "m2").modele;
  return { m, faces };
}

describe("F12 lot 1 — matières du modèle", () => {
  it("compte l'emploi : faces (recto ou verso, une fois) et objets ; le défaut sous la clé vide", () => {
    const { m } = base();
    const e = emploiMatieres(m);
    expect(e["m1"]).toEqual({ faces: 4, objets: 0 });
    expect(e["m2"]).toEqual({ faces: 1, objets: 0 });
    expect(e["m3"]).toEqual({ faces: 0, objets: 0 });
    expect(e[""]!.faces).toBe(1);
  });

  it("cherche sans accents ni casse et trie par nom ou par emploi", () => {
    const { m } = base();
    expect(listerMatieres(m, "", "nom").map((x) => x.id)).toEqual(["m1", "m2", "m3"]);
    expect(listerMatieres(m, "ENDUÎT", "nom").map((x) => x.id)).toEqual(["m2"]);
    expect(listerMatieres(m, "", "emploi").map((x) => x.id)).toEqual(["m1", "m2", "m3"]);
  });

  it("modifie nom, couleur, hachure et opacité, et refuse les valeurs fausses", () => {
    const { m } = base();
    const r = modifierMatiere(m, "m1", { nom: " Brique ", couleur: "#AA0000", motif: null, opacite: 0.5 });
    expect(r.ok && r.modele.annotations!.materiaux["m1"]).toEqual({ id: "m1", nom: "Brique", couleur: "#aa0000", opacite: 0.5 });
    expect(modifierMatiere(m, "m1", { nom: "enduit blanc", couleur: "#000000", motif: null, opacite: 1 })).toEqual({ ok: false, erreur: "nom-pris" });
    expect(modifierMatiere(m, "m1", { nom: "", couleur: "#000000", motif: null, opacite: 1 })).toEqual({ ok: false, erreur: "nom" });
    expect(modifierMatiere(m, "m1", { nom: "B", couleur: "rouge", motif: null, opacite: 1 })).toEqual({ ok: false, erreur: "couleur" });
    expect(modifierMatiere(m, "m1", { nom: "B", couleur: "#000000", motif: "absent", opacite: 1 })).toEqual({ ok: false, erreur: "motif" });
    expect(modifierMatiere(m, "m1", { nom: "B", couleur: "#000000", motif: null, opacite: 0 })).toEqual({ ok: false, erreur: "opacite" });
    expect(modifierMatiere(m, "zz", { nom: "B", couleur: "#000000", motif: null, opacite: 1 })).toEqual({ ok: false, erreur: "absente" });
  });

  it("remplace partout : rectos, versos et objets, la matière remplacée reste listée", () => {
    const { m } = base();
    expect(bilanRemplacement(m, "m1")).toEqual({ rectos: 3, versos: 1, objets: 0, definitionsPartagees: 0, occurrencesPartagees: 0 });
    const r = remplacerMatiere(m, "m1", "m2");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const e = emploiMatieres(r.modele);
    expect(e["m1"]).toEqual({ faces: 0, objets: 0 });
    expect(e["m2"]!.faces).toBe(5);
    expect(r.modele.annotations!.materiaux["m1"]).toBeDefined();
    expect(remplacerMatiere(m, "m1", "m1")).toEqual({ ok: false, erreur: "meme" });
    // Vers la matière par défaut : les champs disparaissent.
    const d = remplacerMatiere(m, "m2", null);
    expect(d.ok && Object.values(d.modele.racine.faces).some((f) => f.materiauRecto === "m2")).toBe(false);
  });

  it("remplace dans la sélection seulement", () => {
    const { m, faces } = base();
    const r = remplacerMatiere(m, "m1", "m2", { genre: "selection", dans: undefined, ids: [faces[0]!] });
    expect(r.ok && r.bilan).toEqual({ rectos: 1, versos: 0, objets: 0, definitionsPartagees: 0, occurrencesPartagees: 0 });
    expect(r.ok && emploiMatieres(r.modele)["m1"]!.faces).toBe(3);
  });

  it("un composant posé plusieurs fois change dans sa définition, et le bilan le dit", () => {
    const { m } = base();
    const g = grouper(m, Object.keys(m.racine.faces).concat(Object.keys(m.racine.aretes)));
    const occ = Object.keys(g.modele.racine.occurrences)[0]!;
    const c = copier(g.modele, [occ], v3(5, 0, 0)).modele;
    expect(Object.keys(c.racine.occurrences)).toHaveLength(2);
    const b = bilanRemplacement(c, "m1");
    expect(b.rectos).toBe(3);
    expect(b.definitionsPartagees).toBe(1);
    expect(b.occurrencesPartagees).toBe(2);
    const p = peindreOccurrences(c, [occ], "m3").modele;
    expect(emploiMatieres(p)["m3"]).toEqual({ faces: 0, objets: 1 });
    expect(bilanRemplacement(p, "m3").objets).toBe(1);
  });

  it("supprime avec report des faces et des objets, en un pas", () => {
    const { m } = base();
    const r = supprimerMatiere(m, "m1", "m2");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.modele.annotations!.materiaux["m1"]).toBeUndefined();
    expect(emploiMatieres(r.modele)["m2"]!.faces).toBe(5);
    const d = supprimerMatiere(m, "m1", null);
    expect(d.ok && emploiMatieres(d.modele)[""]!.faces).toBe(5);
    expect(supprimerMatiere(m, "m1", "m1")).toEqual({ ok: false, erreur: "report" });
    expect(supprimerMatiere(m, "m1", "zz")).toEqual({ ok: false, erreur: "report" });
  });

  it("donne les faces et objets d'une matière dans le contexte", () => {
    const { m, faces } = base();
    expect([...elementsDeMatiere(m, "m1")].sort()).toEqual([faces[0], faces[1], faces[2], faces[3]].sort());
    expect(elementsDeMatiere(m, "m3")).toEqual([]);
  });
});
