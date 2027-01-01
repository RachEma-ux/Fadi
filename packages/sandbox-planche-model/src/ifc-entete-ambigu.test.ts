import { describe, expect, it } from "vitest";
import { lireIfcComplet } from "./echanges-ifc-lecture.js";
import { lireStep, schemasAmbigusStep } from "./ifc-step.js";

const fichier = (entete: string) => `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('FILE_SCHEMA((''IFC9''));'),'2;1');\n${entete}\nENDSEC;\nDATA;\n#1=IFCPROJECT('0000000000000000000001',$,'P',$,$,$,$,$,#2);\n#2=IFCUNITASSIGNMENT((#3));\n#3=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);\nENDSEC;\nEND-ISO-10303-21;\n`;

describe("en-tête IFC ambigu (F7R-010)", () => {
  for (const entete of ["FILE_SCHEMA(('IFC4','IFC2X3'));", "FILE_SCHEMA(('IFC4'));\nFILE_SCHEMA ( /* second */ ( 'ifc2x3' ) );"])
    it(`refusé par les deux lecteurs, schémas nommés : ${entete.replace("\n", " ")}`, () => {
      expect(schemasAmbigusStep(fichier(entete))).toEqual(["IFC4", "IFC2X3"]);
      expect(() => lireStep(fichier(entete))).toThrow(/IFC4, IFC2X3/);
      expect(() => lireIfcComplet(fichier(entete))).toThrow(/IFC4, IFC2X3/);
    });
  it("un schéma répété, cité dans une chaîne ou absent n'est pas ambigu", () => {
    expect(lireStep(fichier("FILE_SCHEMA(('IFC4','IFC4'));")).schema).toBe("IFC4");
    expect(lireStep(fichier("/* FILE_SCHEMA(('IFC2X3')); */ FILE_SCHEMA(('IFC4'));")).schema).toBe("IFC4");
    expect(lireStep(fichier("")).schema).toBeNull();
    expect(() => lireIfcComplet(fichier("FILE_SCHEMA(('IFC4'));"))).not.toThrow(/plusieurs schémas/);
  });
});

describe("section en I d'un poteau de Studio", () => {
  const poteau = (conges: string) => fichier("FILE_SCHEMA(('IFC4X3_ADD2'));").replace("ENDSEC;\nEND-ISO", `#10=IFCCARTESIANPOINT((0.,0.,0.));
#11=IFCAXIS2PLACEMENT3D(#10,$,$);
#12=IFCDIRECTION((0.,0.,1.));
#13=IFCCARTESIANPOINT((0.,0.));
#14=IFCAXIS2PLACEMENT2D(#13,$);
#15=IFCISHAPEPROFILEDEF(.AREA.,$,#14,0.2,0.3,0.02,0.03,${conges});
#16=IFCEXTRUDEDAREASOLID(#15,#11,#12,2.5);
#17=IFCSHAPEREPRESENTATION($,'Body','SweptSolid',(#16));
#18=IFCPRODUCTDEFINITIONSHAPE($,$,(#17));
#19=IFCLOCALPLACEMENT($,#11);
#20=IFCCOLUMN('1col0000000000000000000',$,'P',$,$,#19,#18,$,.NOTDEFINED.);
ENDSEC;
END-ISO`);
  const lue = (conges: string) => {
    const objet = lireIfcComplet(poteau(conges)).objets[0]!;
    return { approche: objet.approche, volume: objet.triangles.reduce((v, [a, b, c]) => v + (a.x * (b.y * c.z - b.z * c.y) - a.y * (b.x * c.z - b.z * c.x) + a.z * (b.x * c.y - b.y * c.x)) / 6, 0) };
  };
  const VOLUME = (2 * 0.2 * 0.03 + 0.24 * 0.02) * 2.5;
  it("lue dans la Planche au volume exact ; avec des congés, annoncée approchée", () => {
    expect(lue("$,$,$")).toEqual({ approche: false, volume: expect.closeTo(VOLUME, 9) });
    expect(lue("0.01,$,$").approche).toBe(true);
  });
});
