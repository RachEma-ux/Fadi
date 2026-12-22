import { describe, expect, it } from "vitest";
import { lireConfigurationStudio05, type ConfigurationStudio05 } from "./studio05-configuration.js";
const dossier: ConfigurationStudio05 = {
  schema: "studio05-brouillon/1",
  cadre: { nom: "Étude de recette", question: "", territoire: "", phase: "Conception", scenario: "B" },
  revision: 3, references: [{ id: "source-1", titre: "Source", empreinte: "v1" }],
  poids: [35, 30, 20, 15], contraintes: true, mode: "Environnemental", vue: "Perspective",
  couleurs: { Bâti: "#112233", Végétation: "#445566", Eau: "#778899", Voirie: "#AABBCC" },
  recit: [{ titre: "Trajectoires solaires", mode: "Environnemental", vue: "Perspective" }],
};
describe("configuration locale Studio 05", () => {
  it("relit la configuration exportée avec ses références versionnées", () => {
    expect(lireConfigurationStudio05(JSON.parse(JSON.stringify(dossier)))).toEqual(dossier);
  });
  it.each([
    ["poids", [0, 0, 0, 101]], ["revision", -1], ["couleurs", { Bâti: "#000000" }],
    ["recit", Array(25).fill(dossier.recit[0])], ["vue", "vue inconnue"],
    ["references", [...dossier.references, ...dossier.references]],
  ])("refuse un champ invalide : %s", (champ, valeur) => {
    expect(() => lireConfigurationStudio05({ ...dossier, [String(champ)]: valeur })).toThrow();
  });
});

describe("Studio 05 · reprise de la représentation", () => {
  const globe = { camera: {lon: 179, lat: -85, zoom: 5}, code: "X", marqueur: "Z", pays: "X", notice: "N",
    categorie: "geo", catalogue: { id:"catalogue", revision:"1" } };
  it("conserve caméra, sélection, référence épinglée, famille, onglet et formulaire", () => {
    const etude = { ...dossier, globe, famille: 15, onglet:"cadrer", formulaire: { ...dossier.cadre, nom:"Brouillon" } };
    expect(lireConfigurationStudio05(JSON.parse(JSON.stringify(etude)))).toEqual(etude);
  });
  it.each([{lon: Infinity, lat:0, zoom:1},{lon:181,lat:0,zoom:1},{lon:0,lat:-86,zoom:1},{lon:0,lat:0,zoom:.71}])
    ("refuse la caméra invalide", camera => {
      expect(() => lireConfigurationStudio05({ ...dossier, globe:{ ...globe,camera } })).toThrow();
    });
  it("rejette le pays invalide et une référence de catalogue sans révision", () => {
    expect(() => lireConfigurationStudio05({...dossier,globe:{...globe,pays:1}})).toThrow();
    expect(() => lireConfigurationStudio05({...dossier,globe:{...globe,catalogue:{id:"catalogue",revision:""}}})).toThrow();
  });
});

describe("Studio 05 · compatibilité de la configuration de brouillon", () => {
  it("préserve les champs hérités et les extensions non interprétées du document", () => {
    const brouillon = {
      ...dossier,
      poids: [0, 0, 0, 0],
      references: [{ ...dossier.references[0], empreinte: "" }],
      extension: { conservee: true },
    };

    expect(lireConfigurationStudio05(JSON.parse(JSON.stringify(brouillon)))).toEqual(brouillon);
  });

  it.each([
    ["schema", "fadi05-prototype", "Format de configuration inconnu."],
    ["famille", 16, "Famille invalide."],
    ["famille", "1", "Famille invalide."],
    ["formulaire", { ...dossier.cadre, phase: "Autre" }, "Formulaire invalide."],
    ["onglet", "inconnu", "Onglet invalide."],
  ])("refuse %s hors contrat", (champ, valeur, message) => {
    expect(() => lireConfigurationStudio05({ ...dossier, [String(champ)]: valeur })).toThrow(message);
  });
});

it.each([
  { projectId: null },
  { cadre: { ...dossier.cadre, projectId: "projet" } },
  { extension: { lignes: [{ projectId: "projet" }] } },
])("réserve projectId dans tout le document (%j)", champs => {
  expect(() => lireConfigurationStudio05({ ...dossier, ...champs })).toThrow(/projectId/);
});

describe("Studio 05 · enveloppe du contexte typé", () => {
  const site = { id: "site-recette", revision: "4" };
  const geometrie = { id: "zone-recette", revision: "2" };
  const zone = {
    role: "zone-etude", geometrie,
    repere: { type: "geographic", crs: "OGC:CRS84" },
    surfaceDeclaree: null, surfaceMesuree: { m2: 200, source: geometrie },
  };
  const contexteSite = { format: "fadi.site-context/1", site, perimetres: [zone], transformations: [] };

  it("relit le contexte canonique dans l’enveloppe /2 et préserve les extensions /1", () => {
    const configuration = { ...dossier, schema: "studio05-brouillon/2", contexteSite };
    expect(lireConfigurationStudio05(configuration)).toEqual(configuration);
    const historique = { ...dossier, contexteSite: { extensionHistorique: true } };
    expect(lireConfigurationStudio05(historique)).toEqual(historique);
  });

  it.each([
    undefined,
    { ...contexteSite, site: undefined },
    { ...contexteSite, perimetres: [zone, zone] },
    { ...contexteSite, projectId: null },
  ])("refuse le contexte incomplet, répété ou hors contrat (%j)", contexte => {
    expect(() => lireConfigurationStudio05({ ...dossier, schema: "studio05-brouillon/2", contexteSite: contexte }))
      .toThrow(/Contexte de site invalide|projectId/);
  });
});

describe("Studio 05 · diagramme GeoData publié choisi dans Vues (GDE-L12b)", () => {
  const diagramme = { format: "geospatial-diagram/1", id: "d-1", revision: 3, zone: { id: "z-1", revision: 1 }, empreinte: "a".repeat(64) };
  it("relit la référence du diagramme avec les autres champs de l’étude", () => {
    const etude = { ...dossier, diagramme };
    expect(lireConfigurationStudio05(JSON.parse(JSON.stringify(etude)))).toEqual(etude);
  });
  it("laisse une étude sans diagramme identique, octet pour octet", () => {
    const texte = JSON.stringify(dossier);
    expect(JSON.stringify(lireConfigurationStudio05(JSON.parse(texte)))).toBe(texte);
    expect(texte).not.toContain("diagramme");
  });
  it.each([
    null, "d-1", { ...diagramme, format: "autre" }, { ...diagramme, revision: 0 }, { ...diagramme, empreinte: "" },
    { ...diagramme, zone: { id: "z-1" } }, { ...diagramme, image: "data:" },
  ])("refuse une référence de diagramme invalide", valeur => {
    expect(() => lireConfigurationStudio05({ ...dossier, diagramme: valeur })).toThrow("Diagramme invalide.");
  });
});
