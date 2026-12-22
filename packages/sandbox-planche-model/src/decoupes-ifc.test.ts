/** (LOD-V) Trous et ouvertures d'un IFC reçu, sans moteur booléen : trous suivis, reste annoncé objet par objet. */
import { describe, expect, it } from "vitest";
import { modeleVide } from "./geometrie-libre.js";
import { trianglesFaceIfc, volumeSigne } from "./decoupes-ifc.js";
import { lireIfcComplet } from "./echanges-ifc-lecture.js";
import { controlerAvantEmissionIfc, importerIfcStructure, lireIfcStructure, rubriqueBim } from "./ifc-structure.js";
import { metre } from "./metres.js";

const GUID = (n: number) => `0V00000000000000000${String(n).padStart(3, "0")}`;
const polyligne = (id: number, points: readonly (readonly [number, number])[]) =>
  `${points.map(([x, y], i) => `#${id + 1 + i}=IFCCARTESIANPOINT((${x.toFixed(4)},${y.toFixed(4)}));`).join("\n")}\n#${id}=IFCPOLYLINE((${[...points.map((_, i) => `#${id + 1 + i}`), `#${id + 1}`].join(",")}));`;
const rect = (x: number, y: number, l: number, p: number): [number, number][] => [[x, y], [x + l, y], [x + l, y + p], [x, y + p]];
const TETE = `ISO-10303-21;
HEADER;
FILE_DESCRIPTION((''),'2;1');
FILE_NAME('','',(''),(''),'','','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#2=IFCUNITASSIGNMENT((#1));
#3=IFCCARTESIANPOINT((0.,0.,0.));
#4=IFCAXIS2PLACEMENT3D(#3,$,$);
#5=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#4,$);
#6=IFCPROJECT('0P000000000000000000v1',$,'Recu',$,$,$,$,(#5),#2);
#9=IFCLOCALPLACEMENT($,#4);
#10=IFCDIRECTION((0.,0.,1.));
#11=IFCDIRECTION((0.,0.,-1.));
`;
const fichier = (corps: string) => `${TETE}${corps}\nENDSEC;\nEND-ISO-10303-21;\n`;
const forme = (id: number, item: number) => `#${id}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${id + 1}));\n#${id + 1}=IFCSHAPEREPRESENTATION(#5,'Body','SweptSolid',(#${item}));`;
/** Dalle 10 × 8 × 0,2 m et ses trous. */
const dalle = (trous: readonly (readonly (readonly [number, number])[])[], sens = 10) => fichier([
  polyligne(100, rect(0, 0, 10, 8)),
  ...trous.map((t, i) => polyligne(200 + 50 * i, t)),
  trous.length ? `#20=IFCARBITRARYPROFILEDEFWITHVOIDS(.AREA.,$,#100,(${trous.map((_, i) => `#${200 + 50 * i}`).join(",")}));` : "#20=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#100);",
  `#21=IFCEXTRUDEDAREASOLID(#20,#4,#${sens},0.2);`,
  forme(22, 21),
  `#30=IFCSLAB('${GUID(1)}',$,'Dalle',$,$,#9,#22,$,.FLOOR.);`,
].join("\n"));
/** Mur 4 × 0,2 × 3 m avec une ouverture, écrite avec ou sans forme. */
const mur = (ouverture: "sans-forme" | "avec-forme") => fichier([
  polyligne(100, rect(0, 0, 4, 0.2)), "#20=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#100);", "#21=IFCEXTRUDEDAREASOLID(#20,#4,#10,3.);", forme(22, 21),
  `#30=IFCWALL('${GUID(1)}',$,'Mur A',$,$,#9,#22,$,.NOTDEFINED.);`,
  polyligne(200, rect(1, 0, 1, 0.2)), "#40=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#200);", "#41=IFCEXTRUDEDAREASOLID(#40,#4,#10,2.);", forme(42, 41),
  `#50=IFCOPENINGELEMENT('${GUID(2)}',$,'Vide',$,$,#9,${ouverture === "avec-forme" ? "#42" : "$"},$,.OPENING.);`,
  `#51=IFCRELVOIDSELEMENT('${GUID(3)}',$,$,$,#30,#50);`,
].join("\n"));
const lu = (texte: string) => lireIfcStructure(texte);
const importer = (texte: string) => importerIfcStructure(modeleVide(), lu(texte), { niveaux: false, trame: false, georef: false }, "recu.ifc").modele;

describe("(LOD-V) trous d'un profil ou d'une face", () => {
  it("la trémie d'une dalle extrudée est percée des deux côtés : volume net", () => {
    const l = lu(dalle([rect(2, 2, 3, 2)]));
    expect(volumeSigne(l.objets[0]!)).toBeCloseTo((80 - 6) * 0.2, 9);
    expect(l.decoupesFaites).toBe(1);
    expect(l.decoupesNonFaites).toBeUndefined();
    expect(l.objets[0]!.decoupesNonFaites).toBeUndefined();
  });

  it("une extrusion descendante garde ses faces vers l'extérieur", () => {
    expect(volumeSigne(lu(dalle([rect(2, 2, 3, 2)], 11)).objets[0]!)).toBeCloseTo((80 - 6) * 0.2, 9);
  });

  it("quatre trous rapprochés, dont un en croix, sont tous percés", () => {
    // Cas de P.118 : deux trous alignés avec les redans d'un troisième ; les ponts de triangulation se croisaient.
    const croix: [number, number][] = [[4, 1], [6, 1], [6, 2], [7, 2], [7, 4], [6, 4], [6, 5], [4, 5], [4, 4], [3, 4], [3, 2], [4, 2]];
    const l = lu(dalle([rect(1, 1, 1.5, 1), croix, rect(1, 3, 1.5, 1), rect(8, 1, 1, 6)]));
    expect(volumeSigne(l.objets[0]!)).toBeCloseTo((80 - 1.5 - 12 - 1.5 - 6) * 0.2, 9);
    expect(l.decoupesFaites).toBe(4);
  });

  it("deux trous superposés ne sont pas devinés : corps plein, annoncé, volume non évalué", () => {
    const l = lu(dalle([rect(2, 2, 3, 2), rect(4, 3, 3, 2)]));
    expect(volumeSigne(l.objets[0]!)).toBeCloseTo(16, 9);
    expect(l.decoupesNonFaites).toEqual([{ globalId: GUID(1), classe: "IfcSlab", nom: "Dalle", motif: "contour-illisible", nombre: 2 }]);
    const m = importer(dalle([rect(2, 2, 3, 2), rect(4, 3, 3, 2)]));
    expect(metre(m, { portee: "tout" }).lignes.map((x) => x.volume)).toEqual([null]);
  });

  it("une face qui porte un trou est percée, un trou hors de la face est refusé", () => {
    const carre = (x: number, c: number) => [[x, x, 0], [x + c, x, 0], [x + c, x + c, 0], [x, x + c, 0]];
    expect(trianglesFaceIfc(carre(0, 10), [carre(2, 1), carre(5, 2)])).not.toBeNull();
    expect(trianglesFaceIfc(carre(0, 10), [carre(20, 1)])).toBeNull();
  });
});

describe("(LOD-V) ouvertures sans moteur ou sans forme", () => {
  it.each([["avec-forme", "moteur-absent"], ["sans-forme", "ouverture-sans-forme"]] as const)("ouverture %s : %s, objet marqué et volume non évalué", (ouverture, motif) => {
    const l = lu(mur(ouverture));
    expect(l.decoupesNonFaites).toEqual([{ globalId: GUID(1), classe: "IfcWall", nom: "Mur A", motif, nombre: 1 }]);
    const m = importer(mur(ouverture));
    const [occ] = Object.values(m.racine.occurrences);
    expect(occ!.ifc).toEqual({ classe: "IfcWall", globalId: GUID(1), decoupesNonFaites: 1 });
    expect(metre(m, { portee: "tout" }).lignes[0]!.volume).toBeNull();
    expect(rubriqueBim(m, occ!.id)!.videsNonPerces).toBe(1);
    expect(controlerAvantEmissionIfc(m, { schema: "IFC4", georef: false, reference: null }).find((c) => c.cle === "vides-non-perces")).toMatchObject({ niveau: "attention", nombre: 1, noms: "Mur A" });
  });

  it("une découpe booléenne d'un autre logiciel est annoncée sur l'objet", () => {
    const t = mur("sans-forme").replace("(#21));", "(#60));").replace("#51=IFCRELVOIDSELEMENT", "#60=IFCBOOLEANCLIPPINGRESULT(.DIFFERENCE.,#21,#41);\n#52=IFCRELVOIDSELEMENT").replace(",#30,#50);", ",$,#50);");
    expect(lu(t).decoupesNonFaites).toEqual([{ globalId: GUID(1), classe: "IfcWall", nom: "Mur A", motif: "operation-non-calculee", nombre: 1 }]);
  });

  it("un profil en courbes non suivies n'est plus perdu sans le dire", () => {
    const l = lu(dalle([]).replace("(.AREA.,$,#100)", "(.AREA.,$,#70)").replace("#21=", "#70=IFCCIRCLE(#4,1.);\n#21="));
    expect(l.objets).toHaveLength(0);
    expect(l.nonLus).toEqual({ IfcSlab: 1 });
  });

  it("un contour en segments droits bout à bout (IfcCompositeCurve) est lu", () => {
    const l = lu(dalle([]).replace("(.AREA.,$,#100)", "(.AREA.,$,#70)").replace("#21=", "#70=IFCCOMPOSITECURVE((#71,#72),.F.);\n#71=IFCCOMPOSITECURVESEGMENT(.CONTINUOUS.,.T.,#73);\n#72=IFCCOMPOSITECURVESEGMENT(.CONTINUOUS.,.F.,#74);\n#73=IFCPOLYLINE((#101,#102,#103));\n#74=IFCPOLYLINE((#101,#104,#103));\n#21="));
    expect(volumeSigne(l.objets[0]!)).toBeCloseTo(16, 9);
  });
});

describe("(LOD-V) lecture complète : profils", () => {
  it.each([["montante", 10], ["descendante", 11]] as const)("extrusion %s d'une dalle à trémie : volume net positif", (_nom, sens) => {
    const [o] = lireIfcComplet(dalle([rect(2, 2, 3, 2)], sens)).objets;
    const v = volumeSigne({ positions: o!.triangles.flatMap((t) => t.flatMap((q) => [q.x, q.y, q.z])), triangles: o!.triangles.flatMap((_, i) => [3 * i, 3 * i + 1, 3 * i + 2]) });
    expect(v).toBeCloseTo((80 - 6) * 0.2, 9);
  });

  it("un trou dont la courbe n'est pas lue est annoncé", () => {
    const t = dalle([rect(2, 2, 3, 2)]).replace(",(#200));", ",(#70));\n#70=IFCELLIPSE(#4,1.,0.5);");
    expect(lireIfcComplet(t).decoupesNonFaites).toEqual([{ globalId: GUID(1), classe: "IfcSlab", nom: "Dalle", motif: "contour-illisible", nombre: 1 }]);
    expect(lu(t).decoupesNonFaites).toEqual([{ globalId: GUID(1), classe: "IfcSlab", nom: "Dalle", motif: "contour-illisible", nombre: 1 }]);
  });
});
