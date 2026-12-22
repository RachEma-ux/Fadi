import { readFileSync } from "node:fs";
import { exporterIfc, importerModeleNatif, type JeuNatif } from "@parcours/atelier-model";
import { importerIfcStructure, inventorierOccurrencesMetrees, lireIfcStructure, modeleVide } from "@parcours/sandbox-planche-model";
import { expect, it } from "vitest";

type Baie = { width: number; height: number };
type Niveau = { areas: { slabNet: number }; doors: Baie[]; windows: Baie[] };

it("P.118 exportée puis importée : dalles, portes et fenêtres retrouvent la surface du dessin d'origine", () => {
  const jeu = JSON.parse(readFileSync(new URL("../data/examples/p118-native-model.json", import.meta.url), "utf8")) as
    JeuNatif & { domains: { floorDesign: { levels: Record<string, Niveau> } } };
  const niveaux = Object.values(jeu.domains.floorDesign.levels);
  const ifc = exporterIfc(importerModeleNatif(jeu).modele, { projet: { id: "surfaces", nom: "P118", code: "P118" }, revision: 1, horodatage: "2026-12-22T00:00:00.000Z" });
  const m = importerIfcStructure(modeleVide(), lireIfcStructure(ifc.contenu), { niveaux: true, trame: false, georef: false }, "P118.ifc").modele;
  const surfaces = new Map<string, (number | null)[]>();
  for (const o of Object.values(m.racine.occurrences)) {
    const r = inventorierOccurrencesMetrees(m, { portee: "selection", ids: [o.id] });
    if (!r.ok) throw Error(r.motif);
    const classe = o.ifc!.classe;
    surfaces.set(classe, [...(surfaces.get(classe) ?? []), r.objets.find((x) => x.chemin.length === 1)!.surfaceDefinie.surface]);
  }
  const total = (classe: string) => surfaces.get(classe)!.reduce<number>((s, x) => s + x!, 0);
  const baies = (famille: "doors" | "windows") => niveaux.flatMap((n) => n[famille]).reduce((s, b) => s + b.width * b.height, 0);
  // Chaque dalle, trémies déduites, à la surface nette écrite dans le jeu ; la toiture et son acrotère sont aussi évalués.
  const dalles = surfaces.get("IfcSlab")!;
  expect(dalles).not.toContain(null);
  for (const n of niveaux) expect(dalles.some((x) => Math.abs(x! - n.areas.slabNet) < 1e-6), String(n.areas.slabNet)).toBe(true);
  for (const [classe, famille] of [["IfcDoor", "doors"], ["IfcWindow", "windows"]] as const) {
    expect(surfaces.get(classe)).not.toContain(null);
    expect(total(classe)).toBeCloseTo(baies(famille), 6);
  }
  // Aucune surface inventée pour les classes sans définition.
  for (const classe of ["IfcColumn", "IfcStair", "IfcBuildingElementProxy"]) expect(new Set(surfaces.get(classe)), classe).toEqual(new Set([null]));
  // Lus ici sans moteur booléen : un mur dont une ouverture n'est pas percée reste sans surface, les murs pleins en ont une
  // (les 220 murs percés : `planche-murs-p118.test.ts`, côté web).
  const murs = surfaces.get("IfcWall")!, perces = murs.filter((x) => x === null).length;
  expect([murs.length, perces]).toEqual([220, 93]);
}, 300_000);
