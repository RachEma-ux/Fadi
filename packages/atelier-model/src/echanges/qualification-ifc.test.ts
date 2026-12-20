import { describe, expect, it } from "vitest";
import { modeleVide, type Occurrence } from "../modele.js";
import { m, pt } from "../unites.js";
import { exporterIfc, guidIfc, type OptionsExportIfc } from "./ifc.js";
import { qualifierPoteaux, qualifierToitures, type SectionPoteauAttestee } from "./qualification-ifc.js";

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
  it("concorde à 1e-9 près pour une cote STEP écrite avec plus de décimales, refuse au-delà", () => {
    const etat = base();
    etat.objets.poteau = poteau();
    const { contenu } = exporterIfc(etat, { ...options, sectionsPoteauxAttestees: [preuve] });
    const relire = (largeur: string) => {
      const reecrit = contenu.replace(/(IFCRECTANGLEPROFILEDEF\(\.AREA\.,\$,#\d+,)0\.3,/, `$1${largeur},`);
      expect(reecrit).not.toBe(contenu);
      return qualifierPoteaux(etat, reecrit, options.projet.id, 2, (cle) => guidIfc(`${options.projet.id}|${cle}`), [preuve])[0];
    };
    expect(relire("0.30000000012345")).toMatchObject({ sectionM2: 0.12, volumeM3: 0.3, motifs: [] });
    expect(relire("0.300001")).toMatchObject({ volumeM3: null, motifs: ["corps-ifc-non-concordant"] });
  });
});

const rectanglePlan = (x: number, y: number, u: number, v: number) => [pt(x, y), pt(x + u, y), pt(x + u, y + v), pt(x, y + v)];
const contourPiece = rectanglePlan(0, 0, 5, 4);
const videPiece = rectanglePlan(1, 1, 1, 1);
const espace = (changer: Partial<Occurrence<"espace">["params"]> = {}): Occurrence<"espace"> => ({
  id: "espace", classe: "espace", ...champs, params: { polygones: [{ contour: contourPiece, trous: [videPiece] }],
    code: "P1", nom: "Espace", aireDeclaree: { value: 19, unit: "m2" }, categorie: null, notes: null, etiquette: null, ...changer },
});
const piece = (changer: Partial<Occurrence<"piece">["params"]> = {}): Occurrence<"piece"> => ({
  id: "piece", classe: "piece", ...champs, params: { contour: contourPiece, trous: [videPiece],
    code: "P1", nom: "Pièce", aireDeclaree: null, categorie: null, notes: null, etiquette: null, ...changer },
});
const exporterPieces = (...objets: (Occurrence<"espace"> | Occurrence<"piece">)[]) => {
  const etat = base();
  etat.objets = Object.fromEntries(objets.map((o) => [o.id, o]));
  const source = JSON.stringify(etat);
  const r = exporterIfc(etat, options).rapport.espacesPiecesQualifies;
  expect(JSON.stringify(etat)).toBe(source);
  return r;
};

describe("Q09 · deux populations, un seul métrage qualifié par couple", () => {
  it("rapproche même code et niveau, soustrait le trou une fois et exige la hauteur propre", () => {
    const r = exporterPieces(espace({ hauteur: m(2.5) }), piece({
      contour: [...contourPiece].reverse(), trous: [[...videPiece].reverse()],
    }));
    expect(r).toEqual({ espacesDeclares: 1, piecesDessinees: 1, rapprochements: [{
      espacesIds: ["espace"], piecesIds: ["piece"], niveauId: "n1", code: "P1",
      aireDeclareeM2: 19, aireNetteM2: 19, hauteurM: 2.5, volumeM3: 47.5, motifs: [],
    }] });
    expect(exporterPieces(espace(), piece())?.rapprochements[0]).toMatchObject({
      aireNetteM2: 19, hauteurM: null, volumeM3: null, motifs: ["hauteur-non-attestee"],
    });
  });

  it("ne fusionne ni codes d'étages différents ni doublons du même code", () => {
    const autreNiveau = exporterPieces(espace(), { ...piece(), niveauId: "n2" });
    expect(autreNiveau?.rapprochements).toHaveLength(2);
    expect(autreNiveau?.rapprochements.every((x) => x.aireNetteM2 === null && x.motifs.includes("sans-correspondance"))).toBe(true);
    expect(exporterPieces(espace(), piece(), { ...piece(), id: "bis" })?.rapprochements[0]).toMatchObject({
      aireNetteM2: null, volumeM3: null, motifs: ["correspondance-ambigue"],
    });
  });

  it("refuse divergences d'aire, emprise déplacée à aire égale et anneau extérieur", () => {
    expect(exporterPieces(espace({ aireDeclaree: { value: 25, unit: "m2" } }), piece())?.rapprochements[0])
      .toMatchObject({ aireNetteM2: null, volumeM3: null, motifs: ["aire-divergente"] });
    expect(exporterPieces(espace(), piece({ contour: rectanglePlan(10, 10, 5, 4), trous: [rectanglePlan(11, 11, 1, 1)] }))?.rapprochements[0])
      .toMatchObject({ aireNetteM2: null, volumeM3: null, motifs: ["emprise-divergente"] });
    expect(exporterPieces(espace(), piece({ trous: [rectanglePlan(4.5, 1, 1, 1)] }))?.rapprochements[0])
      .toMatchObject({ aireNetteM2: null, volumeM3: null, motifs: ["contour-non-qualifie"] });
  });
});

const toiture = (changer: Partial<Occurrence<"toiture">["params"]> = {}): Occurrence<"toiture"> => ({
  id: "toiture", classe: "toiture", ...champs, params: { contour: contourPiece, trous: [videPiece], type: "plate",
    epaisseur: m(0.2), pente: null, decalageBase: m(0), nom: "Toit témoin", ...changer },
});

describe("Q10 · relation IFC toit-plaque, aire nette unique", () => {
  const exporterToit = (o: Occurrence<"toiture">) => {
    const etat = base();
    etat.objets[o.id] = o;
    const source = JSON.stringify(etat);
    const exporte = exporterIfc(etat, options);
    expect(JSON.stringify(etat)).toBe(source);
    return { etat, ...exporte };
  };
  const gid = (cle: string) => guidIfc(`${options.projet.id}|${cle}`);

  it("conserve parent, plaque et anneau sous le même hôte sans créer de trémie", () => {
    const { contenu, rapport } = exporterToit(toiture());
    expect(rapport.toituresQualifiees).toHaveLength(1);
    expect(rapport.toituresQualifiees?.[0]).toMatchObject({ etat: "qualifie", motif: null,
      toitGlobalId: gid("toiture"), plaqueGlobalId: gid("pan|toiture"), aireNetteProjeteeM2: 19,
      anneaux: [{ empreinteContour: expect.any(String), fonction: null }],
    });
    expect(contenu.match(/=IFCROOF\(/g)).toHaveLength(1);
    expect(contenu.match(/=IFCSLAB\(/g)).toHaveLength(1);
    expect(contenu).not.toContain("=IFCOPENINGELEMENT(");
    expect(contenu).not.toContain("=IFCRELVOIDSELEMENT(");
  });

  it("refuse contour croisé et trous tangents/extérieurs sans produire de lien qualifié", () => {
    const croise = [pt(0, 0), pt(5, 4), pt(0, 4), pt(5, 0)];
    const cas: [Partial<Occurrence<"toiture">["params"]>, string][] = [
      [{ contour: croise }, "contour-non-qualifie"],
      [{ trous: [rectanglePlan(4, 1, 1, 1)] }, "trou-non-qualifie"],
      [{ trous: [rectanglePlan(8, 8, 1, 1)] }, "trou-non-qualifie"],
    ];
    for (const [partiel, motif] of cas) {
      const { rapport, contenu } = exporterToit(toiture(partiel));
      expect(rapport.toituresQualifiees?.[0]).toMatchObject({
        etat: "non-evalue", motif, toitGlobalId: null, plaqueGlobalId: null, aireNetteProjeteeM2: null, anneaux: [],
      });
      expect(contenu).not.toContain("=IFCOPENINGELEMENT(");
    }
  });

  it("refuse la plaque privée de l'agrégation native, même si sa géométrie persiste", () => {
    const { etat, contenu } = exporterToit(toiture());
    const id = gid("rel-toit|toiture");
    const sansRelation = contenu.split("\n").filter((l) => !l.includes(`IFCRELAGGREGATES('${id}'`)).join("\n");
    expect(sansRelation).not.toBe(contenu);
    expect(qualifierToitures(etat, sansRelation, gid)[0]).toMatchObject({
      etat: "non-evalue", motif: "lien-ifc-non-concordant", plaqueGlobalId: null, aireNetteProjeteeM2: null, anneaux: [],
    });
  });
});
