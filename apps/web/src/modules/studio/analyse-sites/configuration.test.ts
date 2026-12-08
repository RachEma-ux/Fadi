import { describe, expect, it } from "vitest";
import { lireConfiguration, type Configuration } from "./configuration";
const dossier: Configuration = {
  schema: "studio05-brouillon/1",
  cadre: { nom: "Étude de recette", question: "", territoire: "", phase: "Conception", scenario: "B" },
  revision: 3, references: [{ id: "source-1", titre: "Source", empreinte: "v1" }],
  poids: [35, 30, 20, 15], contraintes: true, mode: "Environnemental", vue: "Perspective",
  couleurs: { Bâti: "#112233", Végétation: "#445566", Eau: "#778899", Voirie: "#AABBCC" },
  recit: [{ titre: "Trajectoires solaires", mode: "Environnemental", vue: "Perspective" }],
};
describe("configuration locale Studio 05", () => {
  it("relit la configuration exportée avec ses références versionnées", () => {
    expect(lireConfiguration(JSON.parse(JSON.stringify(dossier)))).toEqual(dossier);
  });
  it.each([
    ["poids", [0, 0, 0, 101]], ["revision", -1], ["couleurs", { Bâti: "#000000" }],
    ["recit", Array(25).fill(dossier.recit[0])], ["vue", "vue inconnue"],
    ["references", [...dossier.references, ...dossier.references]],
  ])("refuse un champ invalide : %s", (champ, valeur) => {
    expect(() => lireConfiguration({ ...dossier, [String(champ)]: valeur })).toThrow();
  });
});
