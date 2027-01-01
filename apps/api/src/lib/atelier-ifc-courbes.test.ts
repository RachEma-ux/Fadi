/** (FA-103) Courbes d'une annotation IFC lue pour l'Atelier : les arcs sont suivis, une courbe illisible est dite. */
import { describe, expect, it } from "vitest";
import { lireIfc } from "./atelier-ifc.js";

const fichier = (segments: string) => new TextEncoder().encode(`ISO-10303-21;
HEADER;
FILE_DESCRIPTION((''),'2;1');
FILE_NAME('','',(''),(''),'','','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);
#2=IFCUNITASSIGNMENT((#1));
#3=IFCCARTESIANPOINT((0.,0.,0.));
#4=IFCAXIS2PLACEMENT3D(#3,$,$);
#5=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#4,$);
#6=IFCPROJECT('0P000000000000000000v1',$,'Recu',$,$,$,$,(#5),#2);
#9=IFCLOCALPLACEMENT($,#4);
#40=IFCCARTESIANPOINTLIST2D(((0.,0.),(4000.,0.),(5000.,1000.),(4000.,2000.)));
#41=IFCINDEXEDPOLYCURVE(#40,${segments},.F.);
#42=IFCSHAPEREPRESENTATION(#5,'Annotation','Curve2D',(#41));
#43=IFCPRODUCTDEFINITIONSHAPE($,$,(#42));
#44=IFCANNOTATION('0V00000000000000000003',$,'Trace',$,$,#9,#43);
ENDSEC;
END-ISO-10303-21;
`);

describe("(FA-103) courbes d'annotation", () => {
  it("un arc est suivi sur son cercle, en mètres", async () => {
    const l = await lireIfc(fichier("(IFCLINEINDEX((1,2)),IFCARCINDEX((2,3,4)))"));
    const [trait] = l.annotations![0]!.polylignes;
    expect(trait!.length).toBeGreaterThan(10);
    for (const p of trait!.slice(1)) expect(Math.hypot(p.x - 4, p.y - 1)).toBeCloseTo(1, 9);
    expect(l.ignores.some((i) => i.classe === "IfcAnnotation")).toBe(false);
  });

  it("trois points droits déclarés en droites ne deviennent pas un arc", async () => {
    const l = await lireIfc(fichier("(IFCLINEINDEX((1,2)),IFCLINEINDEX((2,3,4)))"));
    expect(l.annotations![0]!.polylignes).toEqual([[{ x: 0, y: 0, z: 0 }, { x: 4, y: 0, z: 0 }, { x: 5, y: 1, z: 0 }, { x: 4, y: 2, z: 0 }]]);
  });

  it("sans segments, les points de la liste sont suivis ; un segment illisible est dit", async () => {
    expect((await lireIfc(fichier("$"))).annotations![0]!.polylignes[0]).toHaveLength(4);
    const l = await lireIfc(fichier("(IFCLINEINDEX((1,9)))"));
    expect(l.annotations![0]!.polylignes).toEqual([]);
    expect(l.ignores).toContainEqual({ classe: "IfcAnnotation", nombre: 0, raison: "une courbe aux segments illisibles n'est pas reprise" });
  });
});
