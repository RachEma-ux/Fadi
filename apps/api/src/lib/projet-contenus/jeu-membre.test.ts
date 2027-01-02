import { describe, expect, it } from "vitest";
import type { CoucheDeJeu, CouchePublique } from "./depot.js";
import { composerJeuMembre } from "./jeu-membre.js";

const publique = (id: string, x: Partial<CouchePublique> = {}): CouchePublique => ({ id, version: "v1", titre: `Titre ${id}`, ouest: -13, sud: 27, est: -1, nord: 36, ...x });
const couche = (id: string, x: Partial<CoucheDeJeu> = {}): CoucheDeJeu => ({ couche: id, version: "v1", plafond: 500, filtre: null, ...x });

describe("jeu de contexte lu par un membre", () => {
  it("ne garde que les couches publiques à leur version, compte les autres", () => {
    const j = composerJeuMembre([couche("a"), couche("privee-x"), couche("b", { version: "v2" })], [publique("a"), publique("b")]);
    expect(j).toMatchObject({ couches: [{ titre: "Titre a", plafond: 500, filtre: null }], privees: 2, situees: [] });
    expect(decodeURIComponent(j.fragment!)).toBe("c=a~v1");
    expect(JSON.stringify(j)).not.toContain("privee-x");
  });
  it("ne rend une valeur de filtre que pour la balise d'une couche OpenStreetMap", () => {
    const osm = { version: "osm-emprise-voirie-lecture" };
    const j = composerJeuMembre([
      couche("a", { filtre: { propriete: "nom", valeurs: ["Rue des Témoins", "Autre"] } }),
      couche("osm-emprise-voirie", { ...osm, filtre: { propriete: "highway", valeurs: ["primary", "residential"] } }),
      couche("osm-emprise-voirie", { ...osm, filtre: { propriete: "name", valeurs: ["Rue des Témoins"] } }),
      couche("osm-emprise-voirie", { ...osm, filtre: { propriete: "highway", valeurs: ["Rue des Témoins"] } }),
      couche("osm-emprise-voirie", { ...osm, filtre: { propriete: "highway", valeurs: ["primary", "rue_du_puits"] } }),
      couche("osm-emprise-bati", { version: "osm-emprise-bati-lecture", filtre: { propriete: "building", valeurs: ["yes", "house"] } }),
      couche("osm-emprise-bati", { version: "osm-emprise-bati-lecture", filtre: { propriete: "building", valeurs: ["ferme_des_temoins"] } }),
    ], [publique("a")]);
    expect(j.couches.map((c) => c.filtre)).toEqual([
      { propriete: "nom", valeurs: [], nombre: 2 }, { propriete: "highway", valeurs: ["primary", "residential"], nombre: 2 },
      { propriete: "name", valeurs: [], nombre: 1 }, { propriete: "highway", valeurs: [], nombre: 1 },
      { propriete: "highway", valeurs: [], nombre: 2 }, { propriete: "building", valeurs: [], nombre: 2 }, { propriete: "building", valeurs: [], nombre: 1 },
    ]);
    expect(JSON.stringify(j)).not.toMatch(/Témoins|puits|temoins/);
  });
  it("signale une couche publique limitée aux abords d'un lieu ; sans couche du catalogue, aucune adresse", () => {
    expect(composerJeuMembre([couche("a")], [publique("a", { ouest: -7.1, est: -7, sud: 33, nord: 33.05 })]).situees).toHaveLength(1);
    expect(composerJeuMembre([couche("osm-emprise-bati", { version: "osm-emprise-bati-lecture" })], []).fragment).toBeNull();
  });
});
