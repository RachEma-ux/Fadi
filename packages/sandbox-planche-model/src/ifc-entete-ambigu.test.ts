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
