import { describe, expect, it } from "vitest";
import { COMPOSITION_INITIALE } from "@parcours/geodata-model";
import { composerCarteMembre, couchesCitees, etendueKm } from "./carte-membre.js";
import type { CouchePublique } from "./depot.js";

const couche = (coucheId: string, versionId: string) => ({ coucheId, versionId, visible: true, opacite: 1, style: { mode: "simple", couleur: "#112233" }, filtre: { propriete: "nom", operateur: "egal", valeur: "Lieu secret" } });
const maroc: CouchePublique = { id: "communes", version: "v1", titre: "Communes", ouest: -17, sud: 21, est: -1, nord: 36 };
const voirie: CouchePublique = { id: "voirie", version: "v2", titre: "Voirie autour du site", ouest: -7.33, sud: 33.7, est: -7.31, nord: 33.72 };
const composition = { ...COMPOSITION_INITIALE, camera: { lon: -7.319682, lat: 33.708221, zoom: 17, cap: 12 }, couches: [couche("communes", "v1"), couche("contour-prive", "v9"), couche("voirie", "v2")] };

describe("carte montrée aux membres", () => {
  it("ne garde que les couches publiques, sans cadrage, zone, filtre ni couche privée", () => {
    const c = composerCarteMembre(composition, [maroc, voirie])!;
    expect(c.fragment).toBe("c=communes%7Ev1%2Cvoirie%7Ev2");
    expect(c.publiques).toEqual(["Communes", "Voirie autour du site"]);
    expect(c.privees).toBe(1);
    expect(JSON.stringify(c)).not.toMatch(/33[.,]7|7[.,]3|contour-prive|v9|Lieu secret/);
  });

  it("signale la couche publique dont l'emprise se limite aux abords d'un lieu, avec son étendue", () => {
    const c = composerCarteMembre(composition, [maroc, voirie])!;
    expect(c.situees.map((s) => s.titre)).toEqual(["Voirie autour du site"]);
    expect(c.situees[0]!.km).toBeCloseTo(2.2, 1);
    expect(etendueKm(maroc)).toBeGreaterThan(1000);
  });

  it("une emprise inconnue est signalée elle aussi : elle n'est pas tenue pour étendue", () => {
    const c = composerCarteMembre(composition, [{ ...maroc, ouest: null }])!;
    expect(c.situees).toEqual([{ titre: "Communes", km: null }]);
  });

  it("une autre version que celle de la carte n'est pas montrée ; sans couche publique, rien à ouvrir", () => {
    expect(composerCarteMembre(composition, [{ ...maroc, version: "v2" }])).toMatchObject({ fragment: null, publiques: [], privees: 3 });
    expect(composerCarteMembre({ format: "autre" }, [maroc])).toBeNull();
    expect(couchesCitees({ format: "autre" })).toEqual([]);
  });
});
