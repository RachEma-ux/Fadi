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

describe("Studio 05 · reprise de la représentation", () => {
  const globe = { camera: {lon: 179, lat: -85, zoom: 5}, code: "X", marqueur: "Z", pays: "X", notice: "N",
    categorie: "geo", catalogue: { id:"catalogue", revision:"1" } };
  it("conserve caméra, sélection, référence épinglée, famille, onglet et formulaire", () => {
    const etude = { ...dossier, globe, famille: 15, onglet:"cadrer", formulaire: { ...dossier.cadre, nom:"Brouillon" } };
    expect(lireConfiguration(JSON.parse(JSON.stringify(etude)))).toEqual(etude);
  });
  it.each([{lon: Infinity, lat:0, zoom:1},{lon:181,lat:0,zoom:1},{lon:0,lat:-86,zoom:1},{lon:0,lat:0,zoom:.71}])
    ("refuse la caméra invalide", camera => {
      expect(() => lireConfiguration({ ...dossier, globe:{ ...globe,camera } })).toThrow();
    });
  it("rejette le pays invalide et une référence de catalogue sans révision", () => {
    expect(() => lireConfiguration({...dossier,globe:{...globe,pays:1}})).toThrow();
    expect(() => lireConfiguration({...dossier,globe:{...globe,catalogue:{id:"catalogue",revision:""}}})).toThrow();
  });
});

describe("ASP-L13 · cartes versionnées", () => {
  const carte = {id:"carte-A", titre:"Solstice", famille:"Trajectoires solaires", legende:"Instant fixé.",
    mode:dossier.mode, vue:dossier.vue, scene:{camera:{lon:3,lat:5,zoom:1}, couleurs:dossier.couleurs,
      revisionCadre:2, analyse:{resultat:{id:"resultat-A",revision:"8"},representation:{id:"vue-A",revision:"3"}}}};
  it("conserve l'ordre, le titre édité, les couleurs et les révisions à la réouverture", () => {
    const recit=[{...carte,id:"carte-B",legende:"Autre lecture."},carte];
    expect(lireConfiguration(JSON.parse(JSON.stringify({...dossier,recit}))).recit).toEqual(recit);
  });
  it.each([[carte,carte],[{...carte,titre:" "}],[{...carte,titre:"x".repeat(181)}],
    [{...carte,legende:"x".repeat(1201)}],[{...carte,scene:{...carte.scene,analyse:{...carte.scene.analyse,resultat:{id:"r"}}}}]])
    ("refuse un récit invalide", (...recit) => { expect(()=>lireConfiguration({...dossier,recit})).toThrow(); });
});
