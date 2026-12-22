import { describe, expect, it, vi } from "vitest";
import { ajouterRectangle, controlerAvantEmissionIfc, modeleVide, v3 } from "@parcours/sandbox-planche-model";
import { creerControleIfcGarde, type OptionsControleIfc } from "./controle-ifc-garde";
import { empechementDuSite } from "./georef-ifc";

const m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(6, 0, 0), v3(0, 4, 0)).modele;
const options = (): OptionsControleIfc => ({ schema: "IFC4", georef: true, reference: 42.84, qualiteReference: { systemeVertical: "EGM2008", statut: "estimee" } });
const point = { e: 295000, n: 335000, systeme: "EPSG:26191", rotation: 0 };

describe("contrôle avant export IFC, gardé", () => {
  it("un nouveau rendu au même contenu ne contrôle pas à nouveau ; un autre dessin, si", () => {
    const controler = vi.fn(controlerAvantEmissionIfc);
    const constats = creerControleIfcGarde(controler);
    expect(constats(m, options())).toBe(constats(m, options()));
    expect(controler).toHaveBeenCalledTimes(1);
    constats({ ...m }, options());
    expect(controler).toHaveBeenCalledTimes(2);
  });

  it.each<[string, Partial<OptionsControleIfc>]>([
    ["schéma", { schema: "IFC2X3" }],
    ["géoréférencement demandé", { georef: false }],
    ["±0,00", { reference: null }],
    ["système vertical du ±0,00", { qualiteReference: { systemeVertical: "", statut: "estimee" } }],
    ["statut du ±0,00", { qualiteReference: { systemeVertical: "EGM2008", statut: null } }],
    ["nord du site non évalué", empechementDuSite({ etat: "nord-non-evalue" })],
    ["projection du site en cours", empechementDuSite({ etat: "calcul" })],
    ["projection du site impossible", empechementDuSite({ etat: "projection-impossible" })],
    ["point tiré du site", { pointDeBaseSite: { point, echelle: 1, site: "Site A", statutNord: null } }],
  ])("%s changé : contrôle refait, constats du nouveau réglage", (_nom, change) => {
    const controler = vi.fn(controlerAvantEmissionIfc);
    const constats = creerControleIfcGarde(controler);
    constats(m, options());
    const apres = { ...options(), ...change };
    expect(constats(m, apres)).toEqual(controlerAvantEmissionIfc(m, apres));
    expect(controler).toHaveBeenCalledTimes(2);
  });

  it("site rattaché : position, échelle, nom ou statut du nord déplacés, contrôle refait", () => {
    const controler = vi.fn(controlerAvantEmissionIfc);
    const constats = creerControleIfcGarde(controler);
    const site = { point, echelle: 1, site: "Site A", statutNord: null } as const;
    const variantes = [site, { ...site, point: { ...point, e: 295001 } }, { ...site, echelle: 0.9996 }, { ...site, site: "Site B" }, { ...site, statutNord: "estimee" as const }];
    variantes.forEach((pointDeBaseSite) => constats(m, { ...options(), pointDeBaseSite }));
    expect(controler).toHaveBeenCalledTimes(variantes.length);
  });
});
