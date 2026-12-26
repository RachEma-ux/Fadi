import { expect, it } from "vitest";
import { niveauEquivalent } from "@parcours/geodata-model";
import type { Executeur } from "./acces.js";
import { bilanEnvironnement } from "./environnement.js";
import { compresser } from "./raster.js";

let couches = 0;
const classe = { valeur: 1, libelle: "Témoin" };
function connexion(classes: typeof classe[], presente = true) {
  const ligne = {
    couche: `temoin-${++couches}`, classes, largeur: 2, hauteur: 1, ouest: 0, sud: 0, est: 2, nord: 1, nodata: -1,
    valeurs: compresser(Float32Array.of(1, -1)), version: "temoin",
  };
  return { query: async () => ({ rows: presente ? [ligne] : [] }) } as unknown as Executeur;
}

it("distingue la classe de la cellule, la fraction végétale et les risques", async () => {
  const bilan = await bilanEnvironnement(connexion([classe]), "temoin", 0, 1);
  expect(bilan.mention).toBe("non réglementaire");
  expect(bilan.occupationSol).toMatchObject({
    etat: "classe dominante", valeur: { code: 1, libelle: "Témoin" }, source: { pasDegres: [1, 1] },
  });
  for (const r of [bilan.couvertureVegetale, bilan.bruit, bilan.risques]) {
    expect(r).toMatchObject({ etat: "blocage qualifié", valeur: null });
    expect(r.motif).toBeTruthy();
  }
});

it("bloque une cellule masquée, hors emprise, ambiguë ou sans version admissible", async () => {
  for (const [ex, lon] of [[connexion([classe]), 1], [connexion([classe]), 2], [connexion([]), 0],
    [connexion([classe, classe]), 0], [connexion([classe], false), 0]] as const) {
    const r = await bilanEnvironnement(ex, "temoin", lon, 1);
    expect(r.occupationSol).toMatchObject({ etat: "blocage qualifié", valeur: null });
    expect(r.mention).toBe("non réglementaire");
  }
  await expect(bilanEnvironnement(connexion([]), "temoin", NaN, 0)).rejects.toThrow(RangeError);
});

it("pondère les énergies par durée et refuse toute lacune", () => {
  const extrait = [{ secondes: 3, dBA: 50 }, { secondes: 1, dBA: 60 }];
  expect(niveauEquivalent(extrait, 4)).toBeCloseTo(55.1188, 4);
  expect(niveauEquivalent(extrait, 5)).toBeNull();
  expect(niveauEquivalent([{ secondes: 1, dBA: 0 }], 1)).toBe(0);
  for (const dBA of [NaN, null, Infinity]) expect(niveauEquivalent([{ secondes: 1, dBA }], 1)).toBeNull();
});
