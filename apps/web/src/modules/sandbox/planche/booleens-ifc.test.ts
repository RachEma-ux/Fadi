/** (FA-103) Découpes d'autres logiciels calculées par le vrai moteur booléen : demi-espaces, demi-espaces bornés, solides. */
import { beforeAll, describe, expect, it } from "vitest";
import { importerIfcStructure, lireIfcComplet, lireIfcStructure, metre, modeleVide, volumeSigne, type MotifDecoupeIfc } from "@parcours/sandbox-planche-model";
import { booleensPourIfc, chargerBooleens } from "./booleens-manifold";

let booleens: Awaited<ReturnType<typeof chargerBooleens>>;
beforeAll(async () => { booleens = await chargerBooleens(); });

const GUID = "0V00000000000000000001";
/** Mur 4 × 0,2 × 3 m (2,4 m³), en mètres ou en millimètres, posé à `ou` ; `item` est son corps. */
const fichier = (item: string, corps: string, { mm = false, ou = "0.,0.,0." } = {}) => {
  const k = mm ? 1000 : 1, n = (x: number) => (x * k).toFixed(4);
  return `ISO-10303-21;
HEADER;
FILE_DESCRIPTION((''),'2;1');
FILE_NAME('','',(''),(''),'','','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,${mm ? ".MILLI." : "$"},.METRE.);
#2=IFCUNITASSIGNMENT((#1));
#3=IFCCARTESIANPOINT((0.,0.,0.));
#4=IFCAXIS2PLACEMENT3D(#3,$,$);
#5=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#4,$);
#6=IFCPROJECT('0P000000000000000000v1',$,'Recu',$,$,$,$,(#5),#2);
#7=IFCCARTESIANPOINT((${ou}));
#8=IFCAXIS2PLACEMENT3D(#7,$,$);
#9=IFCLOCALPLACEMENT($,#8);
#10=IFCDIRECTION((0.,0.,1.));
#11=IFCCARTESIANPOINT((${n(2)},${n(0.1)},0.));
#12=IFCAXIS2PLACEMENT3D(#11,$,$);
#20=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,${n(4)},${n(0.2)});
#21=IFCEXTRUDEDAREASOLID(#20,#12,#10,${n(3)});
#22=IFCPRODUCTDEFINITIONSHAPE($,$,(#23));
#23=IFCSHAPEREPRESENTATION(#5,'Body','Clipping',(${item}));
#30=IFCWALL('${GUID}',$,'Mur A',$,$,#9,#22,$,.NOTDEFINED.);
${corps}
ENDSEC;
END-ISO-10303-21;
`;
};
const plan = (id: number, point: string, normale: string) => `#${id}=IFCPLANE(#${id + 1});\n#${id + 1}=IFCAXIS2PLACEMENT3D(#${id + 2},#${id + 3},$);\n#${id + 2}=IFCCARTESIANPOINT((${point}));\n#${id + 3}=IFCDIRECTION((${normale}));`;
/** Demi-espace #60 : `accord` vrai, la matière est du côté opposé à la normale du plan. */
const demi = (point: string, normale: string, accord: "T" | "F") => `#60=IFCHALFSPACESOLID(#61,.${accord}.);\n${plan(61, point, normale)}`;
const couper = (operation = "DIFFERENCE", b = "#60") => `#50=IFCBOOLEANCLIPPINGRESULT(.${operation}.,#21,${b});`;
/** Rectangle (x de 1 à 2, y de -1 à 1) borné ; #60 au-dessus ou au-dessous du plan de cote `z`. */
const borne = (z: string, accord: "T" | "F") => `#60=IFCPOLYGONALBOUNDEDHALFSPACE(#61,.${accord}.,#4,#70);\n${plan(61, `0.,0.,${z}`, "0.,0.,1.")}\n#70=IFCPOLYLINE((#71,#72,#73,#74,#71));\n#71=IFCCARTESIANPOINT((1.,-1.));\n#72=IFCCARTESIANPOINT((2.,-1.));\n#73=IFCCARTESIANPOINT((2.,1.));\n#74=IFCCARTESIANPOINT((1.,1.));`;
const boite = (x: string, z: string) => `#80=IFCEXTRUDEDAREASOLID(#81,#82,#10,2.);\n#81=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,1.,1.);\n#82=IFCAXIS2PLACEMENT3D(#83,$,$);\n#83=IFCCARTESIANPOINT((${x},0.1,${z}));`;

const lecteurs = [
  ["import en structure", (t: string) => { const l = lireIfcStructure(t, { booleens }), o = l.objets[0]!; return { corps: o, motifs: (l.decoupesNonFaites ?? []).map((d) => d.motif), partiel: !!o.enPartie }; }],
  ["import complet", (t: string) => { const l = lireIfcComplet(t, { booleens }), o = l.objets[0]!; return { corps: { positions: o.triangles.flatMap((x) => x.flatMap((q) => [q.x, q.y, q.z])), triangles: o.triangles.flatMap((_, i) => [3 * i, 3 * i + 1, 3 * i + 2]) }, motifs: (l.decoupesNonFaites ?? []).map((d) => d.motif), partiel: o.nonLues.length > 0 }; }],
] as const;
const croiser = <T extends readonly unknown[]>(cas: readonly T[]) => lecteurs.flatMap(([nom, lire]) => cas.map((c) => [nom, ...c, lire] as const));

describe("(FA-103) découpes calculées", () => {
  const FAITES: readonly (readonly [string, string, number])[] = [
    ["au-dessus d'un plan horizontal", fichier("#50", `${couper()}\n${demi("0.,0.,2.", "0.,0.,1.", "F")}`), 1.6],
    ["au-dessous du même plan", fichier("#50", `${couper()}\n${demi("0.,0.,2.", "0.,0.,1.", "T")}`), 0.8],
    ["selon un rampant", fichier("#50", `${couper()}\n${demi("0.,0.,3.", "1.,0.,2.", "F")}`), 1.6],
    ["d'un mur loin de l'origine", fichier("#50", `${couper()}\n${demi("0.,0.,2.", "0.,0.,1.", "F")}`, { ou: "120000.,340000.,50." }), 1.6],
    ["d'un fichier en millimètres", fichier("#50", `${couper()}\n${demi("0.,0.,2000.", "0.,0.,1.", "F")}`, { mm: true }), 1.6],
    ["bornée par un contour, vers le haut", fichier("#50", `${couper()}\n${borne("2.", "F")}`), 2.2],
    ["bornée par un contour, vers le bas", fichier("#50", `${couper()}\n${borne("2.", "T")}`), 2],
    ["par un solide", fichier("#50", `${couper("DIFFERENCE", "#80")}\n${boite("2.", "0.")}`), 2],
    ["par deux découpes à la suite", fichier("#51", `#51=IFCBOOLEANCLIPPINGRESULT(.DIFFERENCE.,#50,#80);\n${couper()}\n${demi("0.,0.,2.", "0.,0.,1.", "F")}\n${boite("2.", "0.")}`), 1.2],
    ["en gardant la partie commune à un demi-espace", fichier("#50", `${couper("INTERSECTION")}\n${demi("0.,0.,2.", "0.,0.,1.", "T")}`), 1.6],
    ["qui ne touche pas le mur : rien à retirer", fichier("#50", `${couper()}\n${demi("0.,0.,9.", "0.,0.,1.", "F")}`), 2.4],
  ];
  it.each(croiser(FAITES))("%s : %s", (_nom, _cas, texte, volume, lire) => {
    const r = lire(texte);
    expect(r.motifs).toEqual([]);
    expect(r.partiel).toBe(false);
    expect(volumeSigne(r.corps)).toBeCloseTo(volume, 6);
  });

  const REFUSEES: readonly (readonly [string, string, MotifDecoupeIfc])[] = [
    ["surface qui n'est pas un plan", fichier("#50", `${couper()}\n#60=IFCHALFSPACESOLID(#61,.F.);\n#61=IFCCYLINDRICALSURFACE(#4,1.);`), "operation-non-calculee"],
    ["côté de la matière absent", fichier("#50", `${couper()}\n${demi("0.,0.,2.", "0.,0.,1.", "F").replace(",.F.)", ",$)")}`), "operation-non-calculee"],
    ["solide non lu", fichier("#50", `${couper("DIFFERENCE", "#80")}\n#80=IFCSPHERE(#4,1.);`), "operation-non-calculee"],
    ["partie commune à un solide", fichier("#50", `${couper("INTERSECTION", "#80")}\n${boite("2.", "0.")}`), "operation-non-calculee"],
    ["mur entièrement retiré", fichier("#50", `${couper()}\n${demi("0.,0.,-1.", "0.,0.,1.", "F")}`), "operation-non-calculee"],
    ["plan parallèle aux côtés du contour", fichier("#50", `${couper()}\n${borne("2.", "F").replace("IFCDIRECTION((0.,0.,1.))", "IFCDIRECTION((1.,0.,0.))")}`), "operation-non-calculee"],
  ];
  it.each(croiser(REFUSEES))("%s : %s, mur entier et annoncé", (_nom, _cas, texte, motif, lire) => {
    const r = lire(texte);
    expect(r.motifs).toEqual([motif]);
    expect(volumeSigne(r.corps)).toBeCloseTo(2.4, 6);
  });

  it.each(lecteurs)("%s : une réunion n'est lue que par son premier corps, l'objet est importé en partie", (_nom, lire) => {
    const r = lire(fichier("#50", `${couper("UNION", "#80")}\n${boite("9.", "0.")}`));
    expect(r.partiel).toBe(true);
  });

  it("le moteur se charge pour un fichier qui n'a que des découpes, pas pour un fichier sans vide", async () => {
    expect(await booleensPourIfc(FAITES[0]![1])).toBe(booleens);
    expect(await booleensPourIfc(FAITES[0]![1].replace("IFCBOOLEANCLIPPINGRESULT", "IFCBOOLEANRESULT"))).toBe(booleens);
    expect(await booleensPourIfc(fichier("#21", ""))).toBeUndefined();
  });

  it.each(FAITES)("%s : le corps posé reste fermé, le métré donne le volume net", (_cas, texte, volume) => {
    const l = lireIfcStructure(texte, { booleens });
    expect(l.decoupesFaites).toBe(texte.includes("#51=") ? 2 : 1);
    const m = importerIfcStructure(modeleVide(), l, { niveaux: false, trame: false, georef: false }, "recu.ifc").modele;
    expect(metre(m, { portee: "tout" }).lignes[0]!.volume).toBeCloseTo(volume, 5);
  });
});
