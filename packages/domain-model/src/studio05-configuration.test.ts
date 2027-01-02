import { describe, expect, it } from "vitest";
import { avecContextesGeoData, lireConfigurationStudio05, type ConfigurationStudio05, type ContexteGeoDataStudio05 } from "./studio05-configuration.js";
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
  it("admet un globe sans catégorie et refuse une catégorie inconnue", () => {
    const { categorie: _, ...sansCategorie } = globe;
    expect(lireConfigurationStudio05({ ...dossier, globe: sansCategorie }).globe).toEqual(sansCategorie);
    expect(() => lireConfigurationStudio05({ ...dossier, globe: { ...globe, categorie: "autre" } })).toThrow("Globe invalide.");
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

describe("T12-5b · jeux de contexte GeoData retenus par l'étude (références seulement)", () => {
  const jeu: ContexteGeoDataStudio05 = {
    format: "studio05.contexte-geodata/1", jeuId: "01941f2a-7c00-7abc-8def-0123456789ab", revision: 3, nom: "Voirie et bâti",
    couches: [{ coucheId: "osm-emprise-voirie", versionId: "osm-emprise-voirie-lecture", objets: 1284 }], importeLe: "2026-12-22T06:00:00.000Z",
  };
  it("relit une référence, avec ou sans nom", () => {
    const etude = { ...dossier, contextesGeoData: [jeu, { ...jeu, jeuId: "01941f2a-7c00-7abc-8def-0123456789ac", nom: undefined }] };
    expect(lireConfigurationStudio05(JSON.parse(JSON.stringify(etude)))).toEqual(JSON.parse(JSON.stringify(etude)));
  });
  it.each([
    ["objets copiés", { ...jeu, objets: [{ code: "w1" }] }],
    ["géométrie", { ...jeu, couches: [{ ...jeu.couches[0], geometrie: { type: "Point", coordinates: [6.6, 46.5] } }] }],
    ["centre", { ...jeu, centre: { longitude: 6.6, latitude: 46.5 } }],
    ["emprise", { ...jeu, emprise: [6.6, 46.5, 6.61, 46.51] }],
    ["couche en double", { ...jeu, couches: [jeu.couches[0], jeu.couches[0]] }],
    ["sans couche", { ...jeu, couches: [] }],
    ["révision nulle", { ...jeu, revision: 0 }],
    ["identifiant illisible", { ...jeu, jeuId: "j1" }],
    ["format inconnu", { ...jeu, format: "studio05.contexte-geodata/2" }],
  ])("refuse : %s", (_cas, valeur) => {
    expect(() => lireConfigurationStudio05({ ...dossier, contextesGeoData: [valeur] })).toThrow("Contextes GeoData invalides.");
  });
  it("refuse 11 jeux et un jeu retenu deux fois", () => {
    const onze = Array.from({ length: 11 }, (_, i) => ({ ...jeu, jeuId: `01941f2a-7c00-7abc-8def-0123456789${String(i).padStart(2, "0")}` }));
    expect(() => lireConfigurationStudio05({ ...dossier, contextesGeoData: onze })).toThrow();
    expect(() => lireConfigurationStudio05({ ...dossier, contextesGeoData: [jeu, jeu] })).toThrow();
  });
  it("sans jeu, le champ est absent : même sérialisation, donc même empreinte, qu'une étude d'avant T12-5b", () => {
    expect(JSON.stringify(avecContextesGeoData(dossier, []))).toBe(JSON.stringify(dossier));
    expect(JSON.stringify(avecContextesGeoData({ ...dossier, contextesGeoData: [jeu] }, []))).toBe(JSON.stringify(dossier));
    expect(avecContextesGeoData(dossier, [jeu]).contextesGeoData).toEqual([jeu]);
  });
});

describe("Studio 05 · T12-5b, revue E-27 P2-b : empreinte d'une étude sans jeu GeoData inchangée", () => {
  it("sans jeu, la configuration sérialisée est identique octet pour octet à celle d'avant T12-5b (ni clé, ni null, ni [])", () => {
    const avant = lireConfigurationStudio05(structuredClone(dossier));
    expect("contextesGeoData" in avant).toBe(false);
    const apres = avecContextesGeoData(avant, []);
    expect(JSON.stringify(apres)).toBe(JSON.stringify(avant));
    // Retenir puis retirer le dernier jeu revient exactement au même texte, donc à la même empreinte.
    const jeu = { format: "studio05.contexte-geodata/1", jeuId: "0193f3a0-0000-7000-8000-000000000001", revision: 1,
      couches: [{ coucheId: "osm-emprise-voirie", versionId: "osm-emprise-voirie-lecture", objets: 3 }], importeLe: "2026-12-22T06:00:00.000Z" } as ContexteGeoDataStudio05;
    expect(JSON.stringify(avecContextesGeoData(avecContextesGeoData(avant, [jeu]), []))).toBe(JSON.stringify(avant));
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

describe("Studio 05 · rôle d'une référence et sections du dossier (E44)", () => {
  it("relit un rôle et des sections retirées ; une étude qui n'en a pas ne reçoit aucune clé", () => {
    const avec = { ...dossier, references: [{ ...dossier.references[0]!, role: "terrain" as const }], sectionsRetirees: ["recit" as const] };
    expect(lireConfigurationStudio05(JSON.parse(JSON.stringify(avec)))).toEqual(avec);
    expect(JSON.stringify(lireConfigurationStudio05(dossier))).not.toMatch(/role|sectionsRetirees/);
  });

  it.each([["limites", ["limites"]], ["doublon", ["recit", "recit"]], ["texte", "recit"]])("refuse des sections retirées hors contrat : %s", (_, valeur) => {
    expect(() => lireConfigurationStudio05({ ...dossier, sectionsRetirees: valeur })).toThrow("Sections du dossier invalides.");
  });

  it("refuse un rôle inconnu", () => {
    expect(() => lireConfigurationStudio05({ ...dossier, references: [{ ...dossier.references[0]!, role: "autre" }] })).toThrow();
  });
});
