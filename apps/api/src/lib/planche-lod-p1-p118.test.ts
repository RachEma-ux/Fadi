import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { exporterIfc, guidIfc as guidIfcAtelier, importerModeleNatif, type JeuNatif } from "@parcours/atelier-model";
import {
  exporterIfcStructure, importerIfcStructure, inventorierOccurrencesMetrees,
  lireIfcStructure, modeleVide, relireIfcStructure,
} from "@parcours/sandbox-planche-model";
import { expect, it } from "vitest";

interface CorpusP118 extends JeuNatif {
  domains: JeuNatif["domains"] & {
    floorDesign: { levels: Record<string, { columns: { id: string; designStatus: string }[] }> };
  };
}

it("relit les 120 IfcColumn P.118 à leur niveau sans attester leurs sections indicatives", () => {
  const source = new URL("../data/examples/p118-native-model.json", import.meta.url);
  const jeu: CorpusP118 = JSON.parse(readFileSync(source, "utf8"));
  const projet = { id: "corpus-P118", nom: "Corpus P.118", code: "P118" };
  const optionsAtelier = { projet, revision: 1, horodatage: "2026-10-04T00:00:00" };
  const niveauxSource = Object.entries(jeu.domains.floorDesign.levels);
  expect(niveauxSource).toHaveLength(6);

  const etagesAttendus = new Map<string, string>();
  for (const [niveau, { columns }] of niveauxSource) {
    expect(columns, niveau).toHaveLength(20);
    for (const colonne of columns) {
      expect(colonne.designStatus, colonne.id).toContain("section non dimensionnée");
      etagesAttendus.set(
        guidIfcAtelier(`${projet.id}|${colonne.id}`),
        guidIfcAtelier(`${projet.id}|niveau|${niveau}`),
      );
    }
  }
  expect(etagesAttendus.size).toBe(120);

  const modeleAtelier = importerModeleNatif(jeu).modele;
  const ifcAtelier = exporterIfc(modeleAtelier, optionsAtelier);
  const lectureAtelier = lireIfcStructure(ifcAtelier.contenu);
  const colonnesLues = lectureAtelier.objets.filter(objet => objet.classe === "IfcColumn");
  const etagesAtelier = new Map(lectureAtelier.etages.map(etage => [etage.globalId, etage]));
  expect(etagesAtelier.size).toBe(6);
  expect(colonnesLues).toHaveLength(120);
  expect(new Map(colonnesLues.map(colonne => [colonne.globalId, colonne.etage]))).toEqual(etagesAttendus);

  const importPlanche = importerIfcStructure(
    modeleVide(),
    { ...lectureAtelier, objets: colonnesLues, axes: [] },
    { niveaux: true, trame: false, georef: false },
    "p118.ifc",
  );
  expect(importPlanche.objets).toBe(120);
  expect(importPlanche.niveaux).toBe(6);
  const modelePlanche = importPlanche.modele;
  const occurrences = Object.values(modelePlanche.racine.occurrences);
  expect(occurrences).toHaveLength(120);

  const schema = "IFC4X3_ADD2";
  const emission = exporterIfcStructure(modelePlanche, {
    schema, georef: false, nom: "P.118 - poteaux", maintenant: new Date("2026-10-04T00:00:00Z"), reference: null,
  });
  expect(relireIfcStructure(emission, schema, emission.contenu).ecarts).toEqual([]);
  const relecture = lireIfcStructure(emission.contenu);
  expect(relecture.objets).toHaveLength(120);
  expect(relecture.etages).toHaveLength(6);
  const parGlobalId = new Map(relecture.objets.map(objet => [objet.globalId, objet]));
  expect([...parGlobalId.keys()].sort()).toEqual([...etagesAttendus.keys()].sort());
  const etagesRelus = new Map(relecture.etages.map(etage => [etage.globalId, etage]));

  for (const occurrence of occurrences) {
    assert(occurrence.ifc && occurrence.niveau, `Identité IFC ou niveau absent pour ${occurrence.id}`);
    const { globalId } = occurrence.ifc;
    const idEtageAtelier = etagesAttendus.get(globalId);
    const objetRelu = parGlobalId.get(globalId);
    assert(idEtageAtelier && objetRelu?.etage, `Contenance absente pour ${globalId}`);
    const etageAtelier = etagesAtelier.get(idEtageAtelier);
    const niveauPlanche = modelePlanche.annotations?.niveaux?.[occurrence.niveau];
    const etageRelu = etagesRelus.get(objetRelu.etage);
    assert(etageAtelier && niveauPlanche && etageRelu, `Étage non résolu pour ${globalId}`);
    expect(objetRelu.classe, globalId).toBe("IfcColumn");
    // Q15 : le niveau importé garde le GlobalId de son étage source à l'export de la Planche.
    expect(objetRelu.etage, globalId).toBe(idEtageAtelier);
    expect(objetRelu.triangles.length, globalId).toBeGreaterThan(0);
    const etageAttendu = { nom: etageAtelier.nom, altitude: etageAtelier.altitude };
    expect(niveauPlanche, globalId).toMatchObject(etageAttendu);
    expect(etageRelu, globalId).toMatchObject(etageAttendu);
  }

  const temoin = occurrences.find(
    occurrence => occurrence.ifc?.globalId === guidIfcAtelier(`${projet.id}|EX118-rdc-COL-01`),
  );
  assert(temoin, "Le poteau témoin du RDC n'est pas importé");
  const metrageGeometrique = inventorierOccurrencesMetrees(modelePlanche, { portee: "selection", ids: [temoin.id] });
  assert(metrageGeometrique.ok, "Le métré géométrique du témoin a échoué");
  expect(metrageGeometrique.objets).toHaveLength(1);
  expect(metrageGeometrique.objets[0]?.volume).toBeGreaterThan(0);

  const rapport = emission.poteauxQualifies;
  assert(rapport, "Relevé de qualification des poteaux absent de l'export Planche");
  expect(rapport).toHaveLength(120);
  const parOccurrence = new Map(rapport.map(poteau => [poteau.occurrenceId, poteau]));
  expect(parOccurrence.size).toBe(120);
  for (const occurrence of occurrences) {
    expect(parOccurrence.get(occurrence.id), occurrence.id).toMatchObject({
      occurrenceId: occurrence.id,
      niveauId: occurrence.niveau,
      globalId: occurrence.ifc?.globalId,
      sourceStructure: null,
      sectionM2: null,
      volumeM3: null,
      motifs: ["section-non-attestee"],
    });
  }
});
