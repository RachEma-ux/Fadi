import { describe, expect, it } from "vitest";
import { lireIfcComplet } from "./echanges-ifc-lecture.js";
import { importerIfc, texteRapport } from "./echanges-l6.js";
import { modeleVide } from "./geometrie-libre.js";
import { lireIfcStructure } from "./ifc-structure.js";

const guid = (n: number) => `0000000000000000000${String(n).padStart(3, "0")}`;
/** Deux étages, un mur ; `lignes` complète ou contredit, dans l'ordre donné. */
const fichier = (...lignes: readonly string[]) => `ISO-10303-21;
HEADER;
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#2=IFCUNITASSIGNMENT((#1));
#3=IFCCARTESIANPOINT((0.,0.,0.));
#4=IFCAXIS2PLACEMENT3D(#3,$,$);
#5=IFCLOCALPLACEMENT($,#4);
#6=IFCPROJECT('${guid(6)}',$,'P',$,$,$,$,$,#2);
#10=IFCBUILDINGSTOREY('${guid(10)}',$,'Rez',$,$,#5,$,$,.ELEMENT.,0.);
#11=IFCBUILDINGSTOREY('${guid(11)}',$,'Etage 1',$,$,#5,$,$,.ELEMENT.,3.);
#20=IFCCARTESIANPOINTLIST3D(((0.,0.,0.),(4.,0.,0.),(4.,3.,0.)));
#21=IFCTRIANGULATEDFACESET(#20,$,$,((1,2,3)),$);
#22=IFCSHAPEREPRESENTATION($,'Body','Tessellation',(#21));
#23=IFCPRODUCTDEFINITIONSHAPE($,$,(#22));
#30=IFCWALL('${guid(30)}',$,'Mur A',$,$,#5,#23,$,$);
${lignes.join("\n")}
ENDSEC;
END-ISO-10303-21;
`;
const contient = (n: number, etage: number, ...ids: number[]) => `#${n}=IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid(n)}',$,$,$,(${ids.map((i) => `#${i}`).join(",")}),#${etage});`;
const agrege = (n: number, parent: number, ...ids: number[]) => `#${n}=IFCRELAGGREGATES('${guid(n)}',$,$,$,#${parent},(${ids.map((i) => `#${i}`).join(",")}));`;
const volee = `#31=IFCSTAIRFLIGHT('${guid(31)}',$,'Volée',$,$,#5,#23,$,$,$,$,$,$);`;
const escalier = `#32=IFCSTAIR('${guid(32)}',$,'Escalier',$,$,#5,$,$,$);`;

/** Nom d'étage de chaque objet, selon chacune des deux lectures. */
function etages(texte: string) {
  const s = lireIfcStructure(texte), noms = new Map(s.etages.map((e) => [e.globalId, e.nom]));
  return [
    Object.fromEntries(s.objets.map((o) => [o.nom, o.etage && noms.get(o.etage)])),
    Object.fromEntries(lireIfcComplet(texte).objets.map((o) => [o.nom, o.etage])),
  ];
}

describe("Étage d'un objet IFC", () => {
  it.each([["direct", 40, 41], ["inversé", 41, 40]])("deux étages : non évalué et signalé, quel que soit l'ordre (%s)", (_, a, b) => {
    const texte = fichier(contient(a, a === 40 ? 10 : 11, 30), contient(b, b === 40 ? 10 : 11, 30));
    for (const e of etages(texte)) expect(e).toEqual({ "Mur A": null });
    const attendu = [{ globalId: guid(30), classe: "IfcWall", nom: "Mur A", etages: ["Rez", "Etage 1"] }];
    expect(lireIfcStructure(texte).etagesAmbigus).toEqual(attendu);
    expect(lireIfcComplet(texte).etagesAmbigus).toEqual(attendu);
    const r = importerIfc(modeleVide(), lireIfcComplet(texte), "a.ifc", "25.12.2026");
    expect(r.arbre.map((x) => x.nom)).toEqual([null]);
    expect(texteRapport(r.rapport)).toContain("- Mur A (IfcWall) : Rez ; Etage 1");
  });
  it("un étage par contenance, un autre par assemblage : non évalué", () => {
    const texte = fichier(volee, escalier, contient(40, 10, 32), contient(41, 11, 31), agrege(42, 32, 31));
    for (const e of etages(texte)) expect(e).toMatchObject({ Volée: null });
  });
  it("le même étage dit deux fois reste cet étage", () => {
    const texte = fichier(volee, escalier, contient(40, 11, 32, 31), contient(41, 11, 31), agrege(42, 32, 31));
    for (const e of etages(texte)) expect(e).toMatchObject({ Volée: "Etage 1" });
    expect(lireIfcStructure(texte).etagesAmbigus).toBeUndefined();
  });
  it("suit un parent lu plus tard, sur plusieurs rangs, et ne boucle pas", () => {
    const piece = `#33=IFCSPACE('${guid(33)}',$,'Pièce',$,$,#5,$,$,.ELEMENT.,.INTERNAL.,$);`;
    const texte = fichier(agrege(40, 32, 31), agrege(41, 33, 32), agrege(42, 11, 33), volee, escalier, piece);
    for (const e of etages(texte)) expect(e).toMatchObject({ Volée: "Etage 1", "Mur A": null });
    for (const e of etages(fichier(volee, escalier, agrege(40, 32, 31), agrege(41, 31, 32)))) expect(e).toMatchObject({ Volée: null });
  });
});

describe("Objets IFC écartés", () => {
  const poteau = (id: number) => `#${id}=IFCCOLUMN('${guid(50)}',$,'Poteau',$,$,#5,#23,$,$);`;
  it.each([["avant", (p: string, m: string) => [p, m]], ["après", (p: string, m: string) => [m, p]]] as const)("numéro défini deux fois (%s) : aucun des deux objets n'est choisi, les deux sont annoncés", (_, ordre) => {
    const texte = fichier(...ordre(poteau(50), `#50=IFCBEAM('${guid(51)}',$,'Poutre',$,$,#5,#23,$,$);`));
    for (const l of [lireIfcStructure(texte), lireIfcComplet(texte)]) {
      expect(l.objets.map((o) => o.nom)).toEqual(["Mur A"]);
      expect([...l.ecartes!].sort((a, b) => a.nom.localeCompare(b.nom))).toEqual([
        { globalId: guid(50), classe: "IfcColumn", nom: "Poteau", motif: "numero-repete" },
        { globalId: guid(51), classe: "IfcBeam", nom: "Poutre", motif: "numero-repete" },
      ]);
    }
    const { rapport } = importerIfc(modeleVide(), lireIfcComplet(texte), "a.ifc", "25.12.2026");
    expect(rapport.lignes[0]).toMatchObject({ ecrits: 1, omis: 2 });
    expect(texteRapport(rapport)).toContain("- Poteau (IfcColumn) : numéro défini plusieurs fois dans le fichier");
  });
  it("une ligne recopiée à l'identique n'est qu'un seul objet écarté", () => {
    const texte = fichier(poteau(50), poteau(50));
    for (const l of [lireIfcStructure(texte), lireIfcComplet(texte)]) expect(l.ecartes).toHaveLength(1);
  });
  it("import général : un objet sans forme est annoncé, pas un étage ni un assemblage dont les parties sont lues", () => {
    const vide = `#52=IFCDOOR('${guid(52)}',$,'Porte',$,$,#5,$,$,$,$,$,$,$);`;
    expect(lireIfcComplet(fichier(vide, volee, escalier, agrege(42, 32, 31))).ecartes).toEqual([{ globalId: guid(52), classe: "IfcDoor", nom: "Porte", motif: "sans-forme" }]);
  });
  it("import général : un raccord de réseau, un repère, un pont ou un appui de calcul n'ont pas de forme propre ; un conduit, si", () => {
    const sans = ["IFCDISTRIBUTIONPORT", "IFCREFERENT", "IFCFACILITY", "IFCBRIDGE", "IFCSTRUCTURALPOINTCONNECTION"].map((c, i) => `#${70 + i}=${c}('${guid(70 + i)}',$,'x',$,$,#5,$,$,$);`);
    expect(lireIfcComplet(fichier(...sans)).ecartes).toBeUndefined();
    expect(lireIfcComplet(fichier(...sans, `#80=IFCDUCTSEGMENT('${guid(80)}',$,'Gaine',$,$,#5,$,$,$);`)).ecartes).toEqual([expect.objectContaining({ nom: "Gaine", motif: "sans-forme" })]);
  });
  it("import structuré : un objet dont le corps ne donne aucun triangle est compté non lu", () => {
    const texte = fichier("#60=IFCSHAPEREPRESENTATION($,'Axis','Curve3D',(#21));", "#61=IFCPRODUCTDEFINITIONSHAPE($,$,(#60));", `#62=IFCBEAM('${guid(62)}',$,'Axe seul',$,$,#5,#61,$,$);`);
    expect(lireIfcStructure(texte).nonLus).toEqual({ IfcBeam: 1 });
  });
  it("import structuré : une porte ou une fenêtre sans corps, même « StandardCase », est comptée à part et non perdue", () => {
    const sans = ["IFCDOOR", "IFCDOORSTANDARDCASE", "IFCWINDOW", "IFCWINDOWSTANDARDCASE"].map((t, i) => `#${80 + i}=${t}('${guid(80 + i)}',$,'Baie',$,$,#5,$,$,$,$,$,$,$);`);
    const l = lireIfcStructure(fichier(...sans));
    expect(l.ecartes ?? []).toEqual([]);
    expect(l.sansForme.map((x) => x.classe)).toEqual(["IfcDoor", "IfcDoor", "IfcWindow", "IfcWindow"]);
  });
  it("un fichier sain n'annonce rien", () => {
    for (const l of [lireIfcStructure(fichier(contient(40, 10, 30))), lireIfcComplet(fichier(contient(40, 10, 30)))]) {
      expect(l.ecartes).toBeUndefined();
      expect(l.etagesAmbigus).toBeUndefined();
    }
  });
});
