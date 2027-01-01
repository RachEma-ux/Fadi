/** Unités de longueur d'un IFC reçu par l'Atelier : absente, illisible ou multiple, elle se demande ; aucune n'est supposée. */
import { describe, expect, it } from "vitest";
import { lireIfc, UniteIfcADemander } from "./atelier-ifc.js";

const fichier = (unites: string, ...entites: string[]) => new TextEncoder().encode(`ISO-10303-21;
HEADER;
FILE_DESCRIPTION((''),'2;1');
FILE_NAME('','',(''),(''),'','','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);
#2=IFCUNITASSIGNMENT((${unites}));
#3=IFCCARTESIANPOINT((0.,0.,0.));
#4=IFCAXIS2PLACEMENT3D(#3,$,$);
#5=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#4,$);
#6=IFCPROJECT('0P000000000000000000v1',$,'Recu',$,$,$,$,(#5),#2);
#9=IFCLOCALPLACEMENT($,#4);
#10=IFCDIRECTION((0.,0.,1.));
#11=IFCAXIS2PLACEMENT2D(#12,$);
#12=IFCCARTESIANPOINT((0.,0.));
#20=IFCRECTANGLEPROFILEDEF(.AREA.,$,#11,1000.,1000.);
#21=IFCEXTRUDEDAREASOLID(#20,#4,#10,1000.);
#22=IFCPRODUCTDEFINITIONSHAPE($,$,(#23));
#23=IFCSHAPEREPRESENTATION(#5,'Body','SweptSolid',(#21));
#30=IFCWALL('0V00000000000000000001',$,'Mur A',$,$,#9,#22,$,.NOTDEFINED.);
#50=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#51=IFCDIMENSIONALEXPONENTS(1,0,0,0,0,0,0);
#52=IFCMEASUREWITHUNIT(IFCLENGTHMEASURE(0.3048),#50);
#53=IFCCONVERSIONBASEDUNIT(#51,.LENGTHUNIT.,'FOOT',#52);
#54=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);
#55=IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.);
${entites.join("\n")}
ENDSEC;
END-ISO-10303-21;
`);

describe("unités de longueur d'un IFC de l'Atelier", () => {
  const demande = async (unites: string, ...autres: string[]) => lireIfc(fichier(unites, ...autres)).then(() => null, (e: unknown) => (e instanceof UniteIfcADemander ? { motif: e.motif, taille: e.taille } : e));

  it.each([["mètre et millimètre", "#1,#50", "contradictoire"], ["millimètre et mètre", "#50,#1", "contradictoire"], ["millimètre et pied", "#1,#55,#53", "contradictoire"], ["aucune", "#55", "absente"], ["référence absente du fichier", "#1000,#55", "absente"], ["préfixe illisible", "#58", "illisible"], ["une lisible, une illisible", "#1,#58", "illisible"]])("%s : demandée avec la taille de l'ensemble, puis appliquée une fois choisie", async (_cas, unites, motif) => {
    const pico = "#58=IFCSIUNIT(*,.LENGTHUNIT.,.PICO.,.METRE.);";
    expect(await demande(unites, pico)).toEqual({ motif, taille: [expect.closeTo(1000, 6), expect.closeTo(1000, 6), expect.closeTo(1000, 6)] });
    for (const metres of [0.001, 0.3048]) {
      const l = await lireIfc(fichier(unites, pico), undefined, metres);
      expect(Math.max(...l.produits[0]!.maillage.positions)).toBeCloseTo(1000 * metres, 6);
      expect(l.uniteChoisie).toEqual({ metres, motif });
    }
  });
  it("une unité lue dans le fichier n'est jamais remplacée par un choix", async () => {
    const l = await lireIfc(fichier("#1"), undefined, 1);
    expect(Math.max(...l.produits[0]!.maillage.positions)).toBeCloseTo(1, 9);
    expect(l.uniteChoisie).toBeUndefined();
  });
  it.each([
    ["millimètre et angle", "#1,#55", 0.001, []],
    ["millimètre dit deux fois", "#1,#54,#55", 0.001, []],
    ["pied", "#53,#55", 0.3048, []],
    ["verge définie en pieds", "#57,#55", 0.9144, ["#56=IFCMEASUREWITHUNIT(IFCLENGTHMEASURE(3.),#53);", "#57=IFCCONVERSIONBASEDUNIT(#51,.LENGTHUNIT.,'YARD',#56);"]],
    ["pied avec décalage", "#57,#55", 0.3048, ["#57=IFCCONVERSIONBASEDUNITWITHOFFSET(#51,.LENGTHUNIT.,'FOOT',#52,0.);"]],
  ] as const)("%s : le mur et l'étage ont la même échelle", async (_nom, unites, metres, autres) => {
    const l = await lireIfc(fichier(unites, ...autres, "#60=IFCBUILDINGSTOREY('0E00000000000000000001',$,'Etage 1',$,$,#9,$,$,.ELEMENT.,3000.);"));
    expect(Math.max(...l.produits[0]!.maillage.positions)).toBeCloseTo(1000 * metres, 6);
    expect(l.etages[0]!.elevation).toBeCloseTo(3000 * metres, 6);
  });
  it("deux projets qui partagent la même unité : le mur garde sa taille", async () => {
    const l = await lireIfc(fichier("#1", "#7=IFCPROJECT('0P000000000000000000v2',$,'Autre',$,$,$,$,(#5),#2);"));
    expect(Math.max(...l.produits[0]!.maillage.positions)).toBeCloseTo(1, 6);
  });

  /** Étage à 3 m, annotation de 2 m et longueur de 0,2 m, écrits dans l'unité du fichier. */
  const complet = (metres: number, elevation = `${3 / metres}`, ...autres: string[]) => [
    `#60=IFCBUILDINGSTOREY('0E00000000000000000001',$,'Etage 1',$,$,#61,$,$,.ELEMENT.,${elevation});`,
    "#61=IFCLOCALPLACEMENT($,#62);", "#62=IFCAXIS2PLACEMENT3D(#63,$,$);", `#63=IFCCARTESIANPOINT((0.,0.,${3 / metres}));`,
    "#64=IFCRELCONTAINEDINSPATIALSTRUCTURE('0R00000000000000000001',$,$,$,(#30,#68),#60);",
    `#65=IFCCARTESIANPOINT((${2 / metres},0.));`, "#66=IFCPOLYLINE((#12,#65));", "#67=IFCPRODUCTDEFINITIONSHAPE($,$,(#69));",
    "#68=IFCANNOTATION('0A00000000000000000001',$,'Trait',$,$,#9,#67);", "#69=IFCSHAPEREPRESENTATION(#5,'Annotation','Curve2D',(#66));",
    `#70=IFCPROPERTYSINGLEVALUE('Epaisseur',$,IFCPOSITIVELENGTHMEASURE(${0.2 / metres}),$);`, "#71=IFCPROPERTYSINGLEVALUE('Jeu',$,IFCLENGTHMEASURE(0.5),#50);",
    "#72=IFCPROPERTYSINGLEVALUE('Inconnue',$,IFCLENGTHMEASURE(7.),#58);", "#73=IFCPROPERTYSINGLEVALUE('Nombre',$,IFCCOUNTMEASURE(4.),$);",
    "#58=IFCSIUNIT(*,.LENGTHUNIT.,.PICO.,.METRE.);",
    "#74=IFCPROPERTYSET('0S00000000000000000001',$,'Essai',$,(#70,#71,#72,#73));", "#75=IFCRELDEFINESBYPROPERTIES('0D00000000000000000001',$,$,$,(#30),#74);", ...autres,
  ];
  const carte = "#90=IFCPROJECTEDCRS('EPSG:26191',$,$,$,$,$,#50);";

  it.each([["millimètre", "#1", 0.001], ["mètre", "#50", 1], ["pied", "#53", 0.3048]])("%s : étage, annotation et propriétés en mètres, quelle que soit l'unité d'un autre genre de donnée", async (_nom, unite, metres) => {
    const l = await lireIfc(fichier(`${unite},#55`, ...complet(metres)));
    expect(l.etages.map((e) => e.elevation)).toEqual([expect.closeTo(3, 9)]);
    expect(l.annotations![0]!.polylignes[0]![1]!.x).toBeCloseTo(2, 9);
    expect(l.produits[0]!.proprietes!.map((p) => [p.nom, p.valeur, p.mesure])).toEqual([["Epaisseur", 0.2, "IfcPositiveLengthMeasure"], ["Jeu", 0.5, "IfcLengthMeasure"], ["Inconnue", 7, null], ["Nombre", 4, "IfcCountMeasure"]]);
  });
  it("étage sans Elevation : altitude de son placement, et non évaluée si le placement ne se lit pas", async () => {
    expect((await lireIfc(fichier("#1", ...complet(0.001, "$")))).etages.map((e) => e.elevation)).toEqual([expect.closeTo(3, 9)]);
    const l = await lireIfc(fichier("#1", ...complet(0.001, "$").map((x) => (x.startsWith("#61=") ? "#61=IFCLOCALPLACEMENT($,$);" : x))));
    expect(l.etages).toEqual([]);
    expect(l.ignores).toContainEqual({ classe: "IfcBuildingStorey", nombre: 1, raison: "altitude non évaluée (ni Elevation, ni placement lisible) : étage non créé" });
    expect(l.produits).toHaveLength(1);
  });
  it.each([["0.001", 1], ["1.", 1], ["0.0009996", 0.9996]])("projet en millimètres, carte en mètres, échelle écrite %s", async (ecrite, echelle) => {
    const l = await lireIfc(fichier("#1", ...complet(0.001, "3000.", carte, `#91=IFCMAPCONVERSION(#5,#90,100.,200.,3.,1.,0.,${ecrite});`)));
    expect(l.conversion).toMatchObject({ est: 100, nord: 200, hauteur: 3, echelle: expect.closeTo(echelle, 9) });
    expect(l.etages.map((e) => e.elevation)).toEqual([expect.closeTo(3, 9)]);
  });
  it("carte en millimètres : est et nord en mètres", async () => {
    const l = await lireIfc(fichier("#50", ...complet(1, "3.", "#90=IFCPROJECTEDCRS('EPSG:26191',$,$,$,$,$,#1);", "#91=IFCMAPCONVERSION(#5,#90,100000.,200000.,3000.,1.,0.,1000.);")));
    expect(l.conversion).toMatchObject({ est: 100, nord: 200, hauteur: 3, echelle: 1 });
  });
  it("unité choisie : étage, annotation et propriétés la suivent", async () => {
    const l = await lireIfc(fichier("#55", ...complet(0.001)), undefined, 0.001);
    expect(l.etages.map((e) => e.elevation)).toEqual([expect.closeTo(3, 9)]);
    expect(l.annotations![0]!.polylignes[0]![1]!.x).toBeCloseTo(2, 9);
    expect(l.produits[0]!.proprietes![0]).toMatchObject({ nom: "Epaisseur", valeur: 0.2 });
  });
});

describe("en-tête qui déclare plusieurs schémas", () => {
  const avec = (entete: string) => new TextEncoder().encode(new TextDecoder().decode(fichier("#1")).replace("FILE_SCHEMA(('IFC4'));", entete));
  it("refus qui les nomme ; un schéma répété se lit", async () => {
    await expect(lireIfc(avec("FILE_SCHEMA(('IFC4','IFC2X3'));"))).rejects.toThrow("son en-tête déclare plusieurs schémas (IFC4, IFC2X3). Aucun n'est choisi à votre place.");
    expect((await lireIfc(avec("FILE_SCHEMA(('IFC4','IFC4'));"))).schema).toBe("IFC4");
  });
});
