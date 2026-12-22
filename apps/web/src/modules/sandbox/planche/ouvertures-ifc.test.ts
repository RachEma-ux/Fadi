/** (LOD-V) Ouvertures d'un IFC reçu percées par le vrai moteur booléen : murs, dalles à nous, identités, réexport, session. */
import { beforeAll, describe, expect, it } from "vitest";
import {
  appliquerDeltaPlanche, deltaPartage, differencePlanche, exporterIfcStructure, importerIfc, importerIfcStructure, lireIfcComplet, lireIfcStructure, metre, modeleVide, texteRapport, volumeSigne, type Modele,
} from "@parcours/sandbox-planche-model";
import { booleensPourIfc, chargerBooleens } from "./booleens-manifold";

let booleens: Awaited<ReturnType<typeof chargerBooleens>>;
beforeAll(async () => { booleens = await chargerBooleens(); });

const GUID = (n: number) => `0V00000000000000000${String(n).padStart(3, "0")}`;
/** Boîte extrudée placée au point donné ; `item` porte le solide, la forme est en `item + 5`. */
const boite = (item: number, x: number, y: number, z: number, l: number, p: number, h: number) => [
  `#${item + 1}=IFCCARTESIANPOINT((${(x + l / 2).toFixed(4)},${(y + p / 2).toFixed(4)},${z.toFixed(4)}));`,
  `#${item + 2}=IFCAXIS2PLACEMENT3D(#${item + 1},$,$);`,
  `#${item + 3}=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,${l.toFixed(4)},${p.toFixed(4)});`,
  `#${item}=IFCEXTRUDEDAREASOLID(#${item + 3},#${item + 2},#10,${h.toFixed(4)});`,
  `#${item + 4}=IFCSHAPEREPRESENTATION(#5,'Body','SweptSolid',(#${item}));`,
  `#${item + 5}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${item + 4}));`,
].join("\n");
const fichier = (corps: string) => `ISO-10303-21;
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
${corps}
ENDSEC;
END-ISO-10303-21;
`;
const ouverture = (id: number, hote: number, x: number, z: number, l: number, h: number) => [
  boite(id, x, 0, z, l, 0.2, h),
  `#${id + 10}=IFCOPENINGELEMENT('${GUID(id)}',$,'Vide',$,$,#9,#${id + 5},$,.OPENING.);`,
  `#${id + 11}=IFCRELVOIDSELEMENT('${GUID(id + 1)}',$,$,$,#${hote},#${id + 10});`,
].join("\n");
const porte = `${boite(400, 1, 0.05, 0, 1, 0.1, 2)}\n#410=IFCDOOR('${GUID(410)}',$,'Porte',$,$,#9,#405,$,2.,1.,.DOOR.,.SINGLE_SWING_LEFT.,$);\n#411=IFCRELFILLSELEMENT('${GUID(411)}',$,$,$,#210,#410);\n#420=IFCBUILDINGSTOREY('${GUID(420)}',$,'Rez',$,$,#9,$,$,.ELEMENT.,0.);\n#421=IFCRELCONTAINEDINSPATIALSTRUCTURE('${GUID(421)}',$,$,$,(#110,#410),#420);`;
/** Mur 4 × 0,2 × 3 m (2,4 m³) et ses ouvertures. */
const mur = (...reste: string[]) => fichier([boite(100, 0, 0, 0, 4, 0.2, 3), `#110=IFCWALL('${GUID(110)}',$,'Mur A',$,$,#9,#105,$,.NOTDEFINED.);`, ...reste].join("\n"));
const PORTE = ouverture(200, 110, 1, 0, 1, 2);
const lire = (texte: string) => lireIfcStructure(texte, { booleens });
const murDe = (texte: string) => lire(texte).objets.find((o) => o.classe === "IfcWall")!;
const importer = (texte: string): Modele => importerIfcStructure(modeleVide(), lire(texte), { niveaux: true, trame: false, georef: false }, "recu.ifc").modele;
const ligneMur = (m: Modele) => metre(m, { portee: "tout" }).lignes.find((l) => l.nom === "Mur A")!;

describe("(LOD-V) ouvertures percées", () => {
  it("une porte au pied du mur et une fenêtre : volume net, rien d'annoncé, aucune pellicule", () => {
    const l = lire(mur(PORTE, ouverture(300, 110, 2.5, 1, 0.8, 1.2)));
    expect(volumeSigne(l.objets[0]!)).toBeCloseTo(2.4 - 0.4 - 0.192, 9);
    expect(l.decoupesFaites).toBe(2);
    expect(l.decoupesNonFaites).toBeUndefined();
  });

  it("l'ouverture change la forme du mur, jamais son identité ni son nom", () => {
    const [plein, perce] = [murDe(mur()), murDe(mur(PORTE))];
    expect({ ...perce, positions: 0, triangles: 0, mur: 0 }).toEqual({ ...plein, positions: 0, triangles: 0, mur: 0 });
    // Le volume ôté par l'ouverture suit le mur, pour sa surface : 1 × 2 × 0,2 m.
    expect(perce.mur!.retires).toEqual([expect.closeTo(0.4, 6)]);
    expect(ligneMur(importer(mur(PORTE))).volume).toBeCloseTo(2, 6);
  });

  it("une ouverture hors du mur est annoncée ; l'autre reste percée", () => {
    const l = lire(mur(PORTE, ouverture(300, 110, 40, 1, 0.8, 1.2)));
    expect(volumeSigne(l.objets[0]!)).toBeCloseTo(2, 9);
    expect(l.decoupesNonFaites).toEqual([{ globalId: GUID(110), classe: "IfcWall", nom: "Mur A", motif: "sans-contact", nombre: 1 }]);
  });

  it("un vide déjà creusé dans le corps n'est pas annoncé (nos dalles à trémies écrivent les deux)", () => {
    const l = lire(mur(PORTE, ouverture(300, 110, 1.2, 0.5, 0.5, 1)));
    expect(volumeSigne(l.objets[0]!)).toBeCloseTo(2, 9);
    expect(l.decoupesNonFaites).toBeUndefined();
  });

  it("un mur décomposé transmet l'ouverture à celle de ses parties qu'elle touche", () => {
    const l = lire(fichier([
      `#110=IFCWALL('${GUID(110)}',$,'Mur A',$,$,#9,$,$,.ELEMENTEDWALL.);`,
      boite(100, 0, 0, 0, 2, 0.2, 3), `#120=IFCBUILDINGELEMENTPART('${GUID(120)}',$,'Partie 1',$,$,#9,#105,$,.NOTDEFINED.);`,
      boite(130, 2, 0, 0, 2, 0.2, 3), `#140=IFCBUILDINGELEMENTPART('${GUID(140)}',$,'Partie 2',$,$,#9,#135,$,.NOTDEFINED.);`,
      `#150=IFCRELAGGREGATES('${GUID(150)}',$,$,$,#110,(#120,#140));`, ouverture(200, 110, 0.5, 0, 1, 2),
    ].join("\n")));
    expect(l.objets.map((o) => [o.nom, Number(volumeSigne(o).toFixed(9)), o.decoupesNonFaites])).toEqual([["Partie 1", 0.8, undefined], ["Partie 2", 1.2, undefined]]);
  });

  it("réexporté puis relu, le mur percé garde son volume et sa baie, sans nouvelle annonce", () => {
    const m = importer(mur(PORTE, porte));
    const x = exporterIfcStructure(m, { nom: "recu", schema: "IFC4", georef: false, reference: null, maintenant: new Date("2026-12-22T00:00:00Z") });
    const relu = lire(x.contenu);
    expect(Math.abs(volumeSigne(relu.objets.find((o) => o.globalId === GUID(110))!))).toBeCloseTo(2, 6);
    expect(relu.objets.find((o) => o.globalId === GUID(410))!.baie).toMatchObject({ percee: true });
    expect(relu.decoupesNonFaites).toBeUndefined();
  });

  it("le marquage « non percé » arrive jusqu'à un participant de session", () => {
    const m = importer(mur(ouverture(300, 110, 40, 1, 0.8, 1.2)));
    const recu = appliquerDeltaPlanche(modeleVide(), deltaPartage(differencePlanche(modeleVide(), m)!, null));
    expect(ligneMur(m).volume).toBeNull();
    expect(ligneMur(recu).volume).toBeNull();
  });
});

describe("(LOD-V) même règle par Fichier, Importer (lecture complète)", () => {
  const importerComplet = (texte: string, avecMoteur = true) => importerIfc(modeleVide(), lireIfcComplet(texte, avecMoteur ? { booleens } : {}), "recu.ifc", "22.12.2026");
  const volume = (m: Modele) => metre(m, { portee: "tout" }).lignes.map((l) => l.volume);

  it("la porte est percée, l'ouverture ne compte plus parmi les objets omis", () => {
    const r = importerComplet(mur(PORTE));
    expect(volume(r.modele)[0]).toBeCloseTo(2, 6);
    expect(r.rapport.vides).toBeUndefined();
    expect(r.rapport.lignes[0]).toMatchObject({ ecrits: 1, omis: 0, approches: 0 });
  });

  it("une ouverture non percée est nommée au rapport, à l'écran comme dans le fichier joint, et le volume n'est pas évalué", () => {
    const r = importerComplet(mur(PORTE), false);
    expect(r.rapport.vides).toEqual([{ globalId: GUID(110), classe: "IfcWall", nom: "Mur A", motif: "moteur-absent", nombre: 1 }]);
    expect(texteRapport(r.rapport)).toContain("- Mur A (IfcWall) : 1 vide(s), calcul des découpes non chargé");
    expect(volume(r.modele)[0]).toBeNull();
  });

  it("le moteur n'est chargé que pour un fichier qui déclare des ouvertures", async () => {
    expect(await booleensPourIfc(mur())).toBeUndefined();
    expect(await booleensPourIfc(mur(PORTE))).toBe(booleens);
  });
});
