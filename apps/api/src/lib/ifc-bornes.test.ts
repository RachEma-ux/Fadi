/** Bornes de lecture d'un IFC reçu par le serveur : refus lisible avant calcul, lecture ordinaire inchangée. */
import { describe, expect, it } from "vitest";
import { lireIfc } from "./atelier-ifc.js";
import { BORNES_IFC_SERVEUR, LectureIfcRefusee } from "./ifc-bornes.js";

/** Un mur d'un mètre cube ; `item` : sa représentation. */
const fichier = (item: string, corps: readonly string[] = []) => new TextEncoder().encode(`ISO-10303-21;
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
#11=IFCAXIS2PLACEMENT2D(#12,$);
#12=IFCCARTESIANPOINT((0.,0.));
#20=IFCRECTANGLEPROFILEDEF(.AREA.,$,#11,1.,1.);
#21=IFCEXTRUDEDAREASOLID(#20,#4,#10,1.);
#22=IFCPRODUCTDEFINITIONSHAPE($,$,(#23));
#23=IFCSHAPEREPRESENTATION(#5,'Body','SweptSolid',(${item}));
#30=IFCWALL('0V00000000000000000001',$,'Mur A',$,$,#9,#22,$,.NOTDEFINED.);
#60=IFCCARTESIANTRANSFORMATIONOPERATOR3D($,$,#3,1.,$);
${corps.join("\n")}
ENDSEC;
END-ISO-10303-21;
`);
const suite = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));
const liste = (n: number, x: string) => suite(n, () => x).join(",");
/** Objet répété sur plusieurs rangs, chacun reprenant `k` fois le suivant ; le dernier rang est `fin`. */
const repetes = (rangs: number, k: number, fin = "#21") => suite(rangs, (r) =>
  `#${100 + 10 * r}=IFCMAPPEDITEM(#${101 + 10 * r},#60);\n#${101 + 10 * r}=IFCREPRESENTATIONMAP(#4,#${102 + 10 * r});\n#${102 + 10 * r}=IFCSHAPEREPRESENTATION(#5,'Body','MappedRepresentation',(${liste(k, r === rangs - 1 ? fin : `#${110 + 10 * r}`)}));`);
const materiau = (rangs: number, k: number) => [
  ...suite(rangs, (r) => `#${100 + r}=IFCMATERIALLIST((${liste(k, r === rangs - 1 ? "#190" : `#${101 + r}`)}));`),
  "#190=IFCMATERIAL('Béton',$,$);", "#191=IFCRELASSOCIATESMATERIAL('0V00000000000000000002',$,$,$,(#30),#100);",
];
const annotation = (rangs: number, k: number) => [
  ...suite(rangs, (r) => `#${100 + r}=IFCGEOMETRICCURVESET((${liste(k, r === rangs - 1 ? "#190" : `#${101 + r}`)}));`),
  "#190=IFCPOLYLINE((#3,#3));", "#191=IFCSHAPEREPRESENTATION(#5,'Annotation','GeometricCurveSet',(#100));", "#192=IFCPRODUCTDEFINITIONSHAPE($,$,(#191));",
  "#193=IFCANNOTATION('0V00000000000000000003',$,'Cote',$,$,#9,#192);",
];

describe("bornes de lecture IFC du serveur", () => {
  it.each([
    ["objets répétés", fichier("#100", repetes(8, 12))],
    ["objet répété en boucle", fichier("#100", repetes(1, 1, "#100"))],
    ["découpes", fichier("#100", suite(28, (r) => `#${100 + r}=IFCBOOLEANRESULT(.UNION.,${r === 27 ? "#21,#21" : `#${101 + r},#${101 + r}`});`))],
    ["listes de matériaux", fichier("#21", materiau(5, 40))],
    ["ensembles de courbes", fichier("#21", annotation(7, 12))],
  ])("%s au-delà des bornes : refus lisible, puis un fichier ordinaire se lit", async (_cas, octets) => {
    const debut = performance.now();
    await expect(lireIfc(octets)).rejects.toThrow(/imbriqués au-delà des bornes de lecture/);
    expect(performance.now() - debut).toBeLessThan(3000);
    expect((await lireIfc(fichier("#21"))).produits.map((p) => p.nom)).toEqual(["Mur A"]);
  });

  it("sous les bornes, les objets répétés, matériaux et annotations se lisent en entier", async () => {
    const l = await lireIfc(fichier("#100", repetes(2, 3)));
    expect(l.produits[0]!.maillage.indices).toHaveLength(9 * 12 * 3);
    expect((await lireIfc(fichier("#21", materiau(6, 2)))).produits[0]!.materiaux).toHaveLength(64);
    expect((await lireIfc(fichier("#21", annotation(2, 3)))).annotations![0]!.polylignes).toHaveLength(9);
  });

  it("durée dépassée : refus lisible", async () => {
    await expect(lireIfc(fichier("#21"), { ...BORNES_IFC_SERVEUR, duree: -1 })).rejects.toThrow(LectureIfcRefusee);
  });
});
