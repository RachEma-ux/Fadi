import { readFileSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";
import { exporterIfc, importerModeleNatif, type JeuNatif } from "@parcours/atelier-model";
import {
  SCHEMAS_IFC, exporterIfcStructure, importerIfcStructure, lireIfcStructure, lireStep, modeleVide, texteDe,
} from "@parcours/sandbox-planche-model";

const horodatage = "2026-12-20T00:00:00Z";
const choix = { niveaux: true, trame: false, georef: false };
function importer(contenu: string) {
  return importerIfcStructure(modeleVide(), lireIfcStructure(contenu), choix, "p118.ifc").modele;
}
function etages(contenu: string) {
  return [...lireStep(contenu).entites.values()].filter(e => e.type === "IFCBUILDINGSTOREY")
    .map(e => [texteDe(e.args[0]), e.args[9]] as const).sort(([a], [b]) => String(a).localeCompare(String(b)));
}
let source: string;
let planche: ReturnType<typeof importer>;
beforeAll(() => {
  const jeu = JSON.parse(readFileSync(new URL("../data/examples/p118-native-model.json", import.meta.url), "utf8")) as
    JeuNatif & { nativeId: string; registry: { name: string }; exampleId: string };
  const projet = { id: jeu.nativeId, nom: jeu.registry.name, code: jeu.exampleId };
  source = exporterIfc(importerModeleNatif(jeu).modele, { projet, revision: 1, horodatage }).contenu;
  planche = importer(source);
}, 180_000);

it.each(SCHEMAS_IFC)("P.118 %s · six identités et cotes conservées aux deux émissions, aucun datum ajouté", schema => {
  const options = { schema, georef: false, reference: null, nom: "P118", maintenant: new Date(horodatage) };
  const attendus = etages(source);
  expect(attendus).toHaveLength(6);
  expect(new Set(attendus.map(([g]) => g)).size).toBe(6);
  const premier = exporterIfcStructure(planche, options);
  const second = exporterIfcStructure(importer(premier.contenu), options);
  for (const emission of [premier, second]) {
    expect.soft(etages(emission.contenu)).toEqual(attendus);
    expect(emission.georef).toBeNull();
  }
}, 180_000);
