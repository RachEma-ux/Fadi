import { describe, expect, it } from "vitest";
import { CLE_ETAT_RETOUR_DIAGRAMME, ecrireAdresseVue, lireAdresseVue, retourParHistorique, type EtatAdresse } from "./adresse-vue.js";

const etat: EtatAdresse = {
  camera: { lon: -7.468281234, lat: 33.646431234, zoom: 14.3049, cap: 0 },
  carteId: null,
  couches: [{ coucheId: "hcp-communes", versionId: "gdv_01", visible: true, regrouper: false }, { coucheId: "osm-hotels", versionId: "gdv_02", visible: false, regrouper: true }],
  indicateur: { theme: "Démographie", famille: "Population légale", modalite: null, milieu: "urbain", sexe: "ensemble" },
};

describe("état de la carte dans l'adresse (D-GD-40)", () => {
  it("aller-retour : caméra arrondie, couches dans l'ordre avec masquage et regroupement, indicateur", () => {
    const lu = lireAdresseVue(`#${ecrireAdresseVue(etat)}`);
    expect(lu).toEqual({ ...etat, camera: { lon: -7.46828, lat: 33.64643, zoom: 14.3, cap: 0 } });
  });
  it("forme lisible : v=lon,lat,zoom,cap et c=couche~version~options", () => {
    const f = ecrireAdresseVue({ camera: { lon: 1, lat: 2, zoom: 3, cap: 4 }, carteId: "gdcarte_x", couches: [{ coucheId: "a", versionId: "b", visible: false, regrouper: true }], indicateur: null });
    expect(decodeURIComponent(f)).toBe("v=1,2,3,4&carte=gdcarte_x&c=a~b~m~g");
  });
  it("fragment vide ou étranger → null ; parties mal formées ignorées", () => {
    expect(lireAdresseVue("")).toBeNull();
    expect(lireAdresseVue("#section-2")).toBeNull();
    expect(lireAdresseVue("#v=999,0,3,0")).toBeNull();
    expect(lireAdresseVue("#v=1,2,30,0&carte=a/b")).toBeNull();
    expect(lireAdresseVue("#c=a~b,a~c,x,../y~z,c~d")!.couches.map((k) => k.coucheId)).toEqual(["a", "c"]);
    expect(lireAdresseVue("#v=1,2,3,-90&i={pas du json")).toEqual({ camera: { lon: 1, lat: 2, zoom: 3, cap: 270 }, carteId: null, couches: [], indicateur: null });
    expect(lireAdresseVue(`#i=${encodeURIComponent(JSON.stringify({ ...etat.indicateur, milieu: "autre" }))}`)).toBeNull();
  });
  it("aucune adresse ni clé ne peut entrer par le fragment (identifiants seulement)", () => {
    const lu = lireAdresseVue(`#carte=${encodeURIComponent("https://x")}&c=${encodeURIComponent("a~https://k?key=1")}`);
    expect(lu).toBeNull();
  });
  it("zone d'étude qui filtre (D-GD-41) : aller-retour, identifiant contrôlé", () => {
    const f = ecrireAdresseVue({ camera: null, carteId: null, couches: [], indicateur: null, zoneId: "gdzone_1" });
    expect(f).toBe("z=gdzone_1");
    expect(lireAdresseVue(`#${f}`)).toEqual({ camera: null, carteId: null, couches: [], indicateur: null, zoneId: "gdzone_1" });
    expect(lireAdresseVue("#z=a/b")).toBeNull();
    expect("zoneId" in lireAdresseVue("#v=1,2,3,0")!).toBe(false);
  });
});

describe("GDE-L12d · adresse directe d'un diagramme publié", () => {
  const base = { camera: null, carteId: null, couches: [], indicateur: null, zoneId: "gdzone_1" };

  it("lit le diagramme, sa révision, la révision de sa zone et la page de retour", () => {
    expect(lireAdresseVue("#z=gdzone_1&d=gdd_7~3~2&retour=etude")).toEqual({
      ...base, diagramme: { id: "gdd_7", revision: 3, zoneRevision: 2, retour: "etude" } });
    expect(lireAdresseVue("#z=gdzone_1&d=gdd_7%7E3%7E2&retour=portfolio")!.diagramme)
      .toEqual({ id: "gdd_7", revision: 3, zoneRevision: 2, retour: "portfolio" });
    expect(lireAdresseVue("#z=gdzone_1&d=gdd_7~3~2")!.diagramme!.retour).toBeNull();
    expect(lireAdresseVue("#z=gdzone_1&d=gdd_7~3~2&retour=ailleurs")!.diagramme!.retour).toBeNull();
  });

  it("refuse un diagramme sans zone, avec une position, ou mal formé", () => {
    expect(lireAdresseVue("#d=gdd_7~3~2&retour=etude")).toBeNull();
    expect("diagramme" in lireAdresseVue("#v=1,2,3,0&z=gdzone_1&d=gdd_7~3~2")!).toBe(false);
    for (const d of ["gdd_7~3", "gdd_7~0~2", "gdd_7~3~-1", "gdd_7~3~2~9", "gdd/7~3~2", "~3~2", "gdd_7~1.5~2", "gdd_7~3e2~2"]) {
      expect("diagramme" in lireAdresseVue(`#z=gdzone_1&d=${encodeURIComponent(d)}`)!, d).toBe(false);
    }
  });

  it("r1 : réécrit tel quel tant qu'il est ouvert (page rechargée), sans position ; sans lui, l'adresse de la vue", () => {
    const lu = lireAdresseVue("#z=gdzone_1&d=gdd_7~3~2&retour=etude")!;
    expect(ecrireAdresseVue({ ...lu, camera: { lon: 1, lat: 2, zoom: 3, cap: 0 } })).toBe("z=gdzone_1&d=gdd_7%7E3%7E2&retour=etude");
    expect(lireAdresseVue("#" + ecrireAdresseVue(lu))).toEqual(lu);
    const { diagramme: _d, ...sans } = lu;
    expect(ecrireAdresseVue(sans)).toBe("z=gdzone_1");
  });
});

describe("GDE-L12d r1 · retour par l'historique", () => {
  it("seulement avec l'état posé par Fadi à la navigation, pour le même retour", () => {
    expect(retourParHistorique({ usr: { [CLE_ETAT_RETOUR_DIAGRAMME]: "etude" } }, "etude")).toBe(true);
    expect(retourParHistorique({ usr: { [CLE_ETAT_RETOUR_DIAGRAMME]: "etude" } }, "portfolio")).toBe(false);
    for (const s of [null, undefined, 2, "x", {}, { usr: null }, { usr: "etude" }, { [CLE_ETAT_RETOUR_DIAGRAMME]: "etude" }]) expect(retourParHistorique(s, "etude")).toBe(false);
    expect(retourParHistorique({ usr: { [CLE_ETAT_RETOUR_DIAGRAMME]: "etude" } }, null)).toBe(false);
  });
});
