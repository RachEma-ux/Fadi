import { describe, expect, it } from "vitest";
import { elementAffiche, texteNonAffichees } from "./non-representes";

const element = (type: string | null, champs: Record<string, string | number | (string | number)[]>) =>
  ({ rubrique: "element" as const, type, champs: Object.entries(champs).map(([cle, valeur]) => ({ cle, valeur })), nonLus: 0 });

describe("Façade P.118 : éléments non représentés mis en phrases d'écran", () => {
  it("libellés d'écran pour les champs connus, nombres dans la langue, unité écrite", () => {
    const claustra = element("claustra", { facades: ["E"], motif: "metal_perfore", niveaux: ["r1", "r2", "r3"], saillie: 0.9, couleur: "#C3C7CA", finition: "metal", devant: "travee_toute_hauteur" });
    const fr = elementAffiche(claustra, "fr");
    expect(fr).toMatchObject({ titre: "Claustra", resume: "est · métal perforé", nonAffichees: 0, textes: [] });
    expect(fr.lignes.map((l) => `${l.libelle} : ${l.valeur}`)).toEqual([
      "Façades : est", "Saillie : 0,90 m", "Finition : métal", "Motif : métal perforé", "Devant : la travée, sur toute la hauteur", "Niveaux : R+1, R+2 et R+3", "Couleur : #C3C7CA",
    ]);
    expect(fr.lignes.find((l) => l.cle === "couleur")!.couleur).toBe("#C3C7CA");
    const en = elementAffiche(claustra, "en");
    expect(en).toMatchObject({ titre: "Screen", resume: "east · perforated metal" });
    expect(en.lignes.map((l) => `${l.libelle}: ${l.valeur}`)).toContain("Projection: 0.90 m");
    const fins = elementAffiche(element("fins", { facades: ["N"], pas: 1.5, de_z: 6.85, a_z: 17.5, finition: "metal", zones: "toute" }), "fr");
    expect(fins.resume).toBe("nord · de 6,85 m à 17,50 m");
    expect(elementAffiche(element("bandeau", { facades: ["N", "E", "S", "O"], z: 6.4, hauteur: 0.45, finition: "metal" }), "fr").resume).toBe("à 6,40 m · métal");
  });

  it("un champ ou une valeur inconnus ne s'affichent pas bruts : ils sont comptés", () => {
    const a = elementAffiche(element("parement", { facades: ["N"], de_z: 0, a_z: 6.4, grain: "x_brut", finition: "beton_brut", couleur: "bleu" }), "fr");
    expect(a.nonAffichees).toBe(3);
    expect(JSON.stringify(a)).not.toMatch(/grain|x_brut|beton_brut|bleu/);
    expect(texteNonAffichees(1, "fr")).toBe("1 donnée de la source non affichée");
    expect(texteNonAffichees(3, "fr")).toBe("3 données de la source non affichées");
    expect(texteNonAffichees(1, "en")).toBe("1 source datum not shown");
    // Type inconnu : libellé générique, le type est compté.
    const inconnu = elementAffiche(element("verriere", { facades: ["S"] }), "fr");
    expect(inconnu).toMatchObject({ titre: "Élément de façade", nonAffichees: 1 });
    expect(JSON.stringify(inconnu)).not.toContain("verriere");
  });

  it("longs textes de la source gardés dans leur langue, dans la section", () => {
    const c = elementAffiche({ rubrique: "couronnement", type: "couronnement", champs: [{ cle: "principe", valeur: "Un seul plan jusqu'à +17,50." }, { cle: "acrotere_couleur", valeur: "#c3c7ca" }], nonLus: 0 }, "en");
    expect(c).toMatchObject({ titre: "Crown", resume: "Text of the source", nonAffichees: 0 });
    expect(c.textes).toEqual([{ cle: "principe", libelle: "Principle written in the source", texte: "Un seul plan jusqu'à +17,50." }]);
    expect(c.lignes).toEqual([{ cle: "acrotere_couleur", libelle: "Parapet colour", valeur: "#C3C7CA", couleur: "#c3c7ca" }]);
  });

  it("données écartées à la lecture : ajoutées au compte, jamais « 0 donnée non affichée »", () => {
    const seulBooleen = elementAffiche({ ...element("essai", {}), nonLus: 1 }, "fr");
    expect(seulBooleen).toMatchObject({ titre: "Élément de façade", nonAffichees: 2, resume: "2 données de la source non affichées" });
    const lu = elementAffiche({ ...element("parement", { facades: ["N"] }), nonLus: 1 }, "fr");
    expect(lu).toMatchObject({ resume: "nord", nonAffichees: 1 });
    expect(elementAffiche({ rubrique: "element", type: null, champs: [], nonLus: 1 }, "fr")).toMatchObject({ titre: "Élément de façade", nonAffichees: 1, resume: "1 donnée de la source non affichée" });
    expect(elementAffiche(element("parement", {}), "fr")).toMatchObject({ nonAffichees: 0, resume: "Aucune donnée dans la source" });
  });

  it("une clé héritée n'est jamais lue comme un libellé (« toString », « constructor »)", () => {
    const a = elementAffiche(element("toString", { finition: "toString", texture: "constructor", facades: ["hasOwnProperty"] }), "fr");
    expect(a.titre).toBe("Élément de façade");
    expect(a.nonAffichees).toBe(4);
    expect(JSON.stringify(a)).not.toMatch(/function|native code|toString|constructor|hasOwnProperty/);
  });
});
