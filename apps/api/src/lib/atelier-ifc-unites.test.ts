/** Unités de longueur d'un IFC reçu par l'Atelier : deux unités différentes sont refusées, aucune n'est choisie. */
import { describe, expect, it } from "vitest";
import { lireIfc } from "./atelier-ifc.js";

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
  it.each([["mètre et millimètre", "#1,#50"], ["millimètre et mètre", "#50,#1"], ["millimètre et pied", "#1,#55,#53"]])("%s : refus lisible, puis un fichier ordinaire se lit", async (_cas, unites) => {
    await expect(lireIfc(fichier(unites))).rejects.toThrow("il déclare des unités de longueur différentes. Exportez-le avec une seule unité de longueur.");
    expect((await lireIfc(fichier("#1"))).produits).toHaveLength(1);
  });
  it("la même unité répétée et les autres genres d'unité sont admis", async () => {
    expect((await lireIfc(fichier("#1,#54,#55"))).produits).toHaveLength(1);
    expect((await lireIfc(fichier("#53,#55"))).produits).toHaveLength(1);
  });
});
