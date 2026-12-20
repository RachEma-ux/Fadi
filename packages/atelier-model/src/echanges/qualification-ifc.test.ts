import { describe, expect, it } from "vitest";
import { modeleVide, type Occurrence } from "../modele.js";
import { m, pt } from "../unites.js";
import { exporterIfc, guidIfc, type OptionsExportIfc } from "./ifc.js";
import type { SectionPoteauAttestee } from "./qualification-ifc.js";

const options: OptionsExportIfc = {
  projet: { id: "qualif-temoin", code: "Q", nom: "Témoin synthétique" }, revision: 2, horodatage: "2026-12-20T00:00:00Z",
};
const base = () => {
  const etat = modeleVide();
  etat.niveaux = {
    n1: { id: "n1", nom: "Niveau 1", elevation: 0, hauteur: 3, ordre: 0 },
    n2: { id: "n2", nom: "Niveau 2", elevation: 3, hauteur: 3, ordre: 1 },
  };
  return etat;
};
const champs = { niveauId: "n1", definitionId: null, groupeId: null, calqueId: null, phase: null, proprietes: {} };
const poteau = (variation: Partial<Occurrence<"poteau">["params"]> = {}): Occurrence<"poteau"> => ({
  id: "poteau", classe: "poteau", ...champs,
  params: { point: pt(1, 2), formeId: "rectangle", largeur: m(0.3), profondeur: m(0.4), hauteur: m(2.5),
    angle: { value: 0, unit: "deg" }, nom: null, statutConception: null, ...variation },
});
const preuve: SectionPoteauAttestee = {
  projetId: options.projet.id, revision: 2, poteauId: "poteau", niveauId: "n1", sourceStructure: "Témoin structure S-01, révision 2",
  profil: "rectangle", largeurM: 0.3, profondeurM: 0.4,
};
const exporterPoteau = (o: Occurrence<"poteau">, sectionsPoteauxAttestees?: readonly SectionPoteauAttestee[]) => {
  const etat = base();
  etat.objets[o.id] = o;
  const source = JSON.stringify(etat);
  const resultat = exporterIfc(etat, { ...options, ...(sectionsPoteauxAttestees ? { sectionsPoteauxAttestees } : {}) });
  expect(JSON.stringify(etat)).toBe(source);
  return resultat;
};

describe("Q08 · poteaux réellement attestés", () => {
  it("relit le même IfcColumn et calcule le volume de la section non carrée attestée", () => {
    const positif = exporterPoteau(poteau(), [preuve]);
    const gid = guidIfc(`${options.projet.id}|poteau`);
    expect(positif.contenu).toContain(`IFCCOLUMN('${gid}'`);
    expect(positif.rapport.poteauxQualifies).toEqual([{ objetId: "poteau", niveauId: "n1", globalId: gid,
      sourceStructure: preuve.sourceStructure, sectionM2: 0.12, volumeM3: 0.3, motifs: [] }]);
    expect(positif.contenu).toBe(exporterPoteau(poteau()).contenu);
  });
  it("ne qualifie pas la représentation indicative ni un profil de repli", () => {
    expect(exporterPoteau(poteau({ statutConception: "indicatif" })).rapport.poteauxQualifies?.[0])
      .toMatchObject({ sectionM2: null, volumeM3: null, motifs: ["section-non-attestee"] });
    expect(exporterPoteau(poteau({ formeId: "basic-square" }), [preuve]).rapport.poteauxQualifies?.[0])
      .toMatchObject({ sectionM2: null, volumeM3: null, motifs: ["section-non-concordante"] });
  });
  it("ne substitue ni la hauteur d'étage ni une section d'une autre révision ou d'un autre niveau", () => {
    expect(exporterPoteau(poteau({ hauteur: null }), [preuve]).rapport.poteauxQualifies?.[0])
      .toMatchObject({ sectionM2: 0.12, volumeM3: null, motifs: ["hauteur-non-attestee"] });
    expect(exporterPoteau(poteau(), [{ ...preuve, revision: 1 }]).rapport.poteauxQualifies?.[0])
      .toMatchObject({ sectionM2: null, volumeM3: null, motifs: ["section-non-attestee"] });
    expect(exporterPoteau(poteau(), [{ ...preuve, niveauId: "n2" }]).rapport.poteauxQualifies?.[0])
      .toMatchObject({ sectionM2: null, volumeM3: null, motifs: ["section-non-concordante"] });
  });
});
