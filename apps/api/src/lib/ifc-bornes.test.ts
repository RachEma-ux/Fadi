/** Bornes de lecture d'un IFC reçu par le serveur : refus lisible avant calcul, lecture ordinaire inchangée. */
import { describe, expect, it } from "vitest";
import type { LectureIfc } from "@parcours/atelier-model";
import { lireIfc } from "./atelier-ifc.js";
import { BORNES_IFC_SERVEUR, compterFacesIfc, compteurGeometrie, controlerLectureIfc, LectureIfcRefusee } from "./ifc-bornes.js";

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

  /** Bande de `n` triangles ; `murs` produits partagent la même forme. */
  const bande = (n: number) => [`#40=IFCCARTESIANPOINTLIST3D((${suite(n + 2, (i) => `(${i}.,${i % 2}.,${i % 3}.)`).join(",")}));`,
    `#41=IFCTRIANGULATEDFACESET(#40,$,.F.,(${suite(n, (i) => `(${i + 1},${i + 2},${i + 3})`).join(",")}),$);`];
  const murs = (n: number) => suite(n, (i) => `#${1000 + i}=IFCWALL('0W${String(i).padStart(20, "0")}',$,'M${i}',$,$,#9,#22,$,.NOTDEFINED.);`);
  const percements = (n: number) => suite(n, (i) => `#${2000 + 2 * i}=IFCOPENINGELEMENT('0X${String(i).padStart(20, "0")}',$,'O',$,$,#9,$,$,.OPENING.);\n#${2001 + 2 * i}=IFCRELVOIDSELEMENT('0Y${String(i).padStart(20, "0")}',$,$,$,#30,#${2000 + 2 * i});`);

  it.each([
    ["faces répétées dans un objet", "1 001 000", fichier(liste(1001, "#41"), bande(1000))],
    ["forme partagée par plusieurs produits", "1 100 000", fichier(liste(100, "#41"), [...bande(1000), ...murs(10)])],
  ])("%s : le total des triangles compte chaque répétition, et le refus le dit", async (_cas, triangles, octets) => {
    await expect(lireIfc(octets)).rejects.toThrow(`sa géométrie compte ${triangles} triangles, objets répétés compris ; la limite est de 1 000 000. Exportez-le`);
  });

  it("forme partagée sous la borne : chaque produit la reçoit en entier", async () => {
    const l = await lireIfc(fichier(liste(10, "#41"), [...bande(100), ...murs(3)]));
    expect(l.produits.map((p) => p.maillage.indices.length)).toEqual(suite(4, () => 3 * 1000));
  });

  it("géométrie rendue par le moteur : triangles et sommets comptés avant d'être copiés", async () => {
    // Un mur extrudé compte douze triangles, que le fichier n'annonce pas.
    await expect(lireIfc(fichier("#21", murs(9)), { ...BORNES_IFC_SERVEUR, triangles: 119 })).rejects.toThrow(/compte au moins 120 triangles.*limite est de 119\./);
    expect((await lireIfc(fichier("#21", murs(9)), { ...BORNES_IFC_SERVEUR, triangles: 120 })).produits).toHaveLength(10);
    const compter = compteurGeometrie(10);
    compter(30, 0);
    expect(() => compter(1, 0)).toThrow(/au moins 31 sommets ; la limite est de 30/);
  });

  it("faces comptées dans le texte : le même nombre que le moteur, quelle que soit l'écriture", () => {
    const texte = `DATA;
#1=IFCTRIANGULATEDFACESET(#9,((0.,0.,1.),(0.,1.,0.),(1.,0.,0.)),.T.,((1,2,3),(3,4,1)),$);
#2 = IfcTriangulatedFaceSet ( #9 , $ , $ , /* (1,2,3),(4,5,6) */ ( (1,2,3)
,(1,2,4), (1,2,5) ) , (1,2) );
#3=IFCPOLYGONALFACESET(#9,$,(#10,#11,#12,#13),$);#4=IFCCLOSEDSHELL((#20));
#5=IFCWALL('a;#6=IFCCLOSEDSHELL((#1,#2,#3)); l''autre',$);
#7=IFCOPENSHELL(());
/* #8=IFCCLOSEDSHELL((#1,#2)); */ #12=IFCCONNECTEDFACESET((#1,#2));
ENDSEC;`;
    expect([...compterFacesIfc(new TextEncoder().encode(texte))]).toEqual([[1, 2], [2, 3], [3, 4], [4, 1], [7, 0], [12, 2]]);
    expect(compterFacesIfc(new TextEncoder().encode("#1=IFCCLOSEDSHELL((#1,#2"))).toEqual(new Map([[1, 2]]));
    expect(compterFacesIfc(new TextEncoder().encode("#1=IFCWALL('sans fin")).size).toBe(0);
  });

  it("ouvertures d'un même élément : refus au-delà de la borne, lecture en dessous", async () => {
    await expect(lireIfc(fichier("#21", percements(501)))).rejects.toThrow("un même élément porte plus de 500 ouvertures");
    expect((await lireIfc(fichier("#21", percements(20)))).produits).toHaveLength(1);
  });

  it("durée dépassée : refus lisible", async () => {
    await expect(lireIfc(fichier("#21"), { ...BORNES_IFC_SERVEUR, duree: -1 })).rejects.toThrow(LectureIfcRefusee);
  });

  const lecture = (n: number, proprietes: number, valeur = "x".repeat(20)): LectureIfc => {
    const jeu = suite(proprietes, (i) => ({ ensemble: "Pset_X", nom: `P${i}`, valeur, mesure: null }));
    return { schema: "IFC4", application: null, etages: [], conversion: null, ignores: [], produits: suite(n, (i) => ({ globalId: String(i), classe: "IfcWall", nom: "M", type: null, etageGlobalId: null, maillage: { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] }, proprietes: jeu })) };
  };
  it("objets et propriétés sont pesés avant d'être rendus : refus lisible au-delà, lecture intacte en deçà", () => {
    const ordinaire = lecture(3000, 60);
    expect(controlerLectureIfc(ordinaire)).toBe(ordinaire);
    expect(() => controlerLectureIfc(lecture(BORNES_IFC_SERVEUR.produits + 1, 0))).toThrow(/plus de 29 900 objets/);
    expect(controlerLectureIfc(lecture(BORNES_IFC_SERVEUR.produits, 0)).produits).toHaveLength(BORNES_IFC_SERVEUR.produits);
    for (const lourde of [lecture(15_000, 100), lecture(1000, 100, "x".repeat(5000))]) expect(() => controlerLectureIfc(lourde)).toThrow(/dépassent ce qui se pose en une fois/);
    const point = { x: 0, y: 0, z: 0 };
    expect(() => controlerLectureIfc({ ...lecture(1, 0), annotations: [{ globalId: "a", nom: null, etageGlobalId: null, textes: [], polylignes: [Array(5_000_000).fill(point)] }] })).toThrow(/dépassent ce qui se pose en une fois/);
    // Un point posé prend près de 300 octets : 700 000 points s'ajoutent aux propriétés d'un fichier déjà lourd.
    const melange = { ...lecture(6500, 100, "x"), annotations: [{ globalId: "a", nom: null, etageGlobalId: null, textes: [], polylignes: [Array(700_000).fill(point)] }] };
    expect(() => controlerLectureIfc(melange)).toThrow(/dépassent ce qui se pose en une fois/);
    expect(controlerLectureIfc({ ...melange, produits: [] }).annotations).toHaveLength(1);
  });
});
