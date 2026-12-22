import { describe, expect, it } from "vitest";
import { importerIfcStructure, lireIfcStructure, modeleVide } from "./index.js";

/** Deux étages, une dalle chacun ; le second n'a pas d'Elevation et tire sa hauteur de sa position. */
const source = `ISO-10303-21;
HEADER; FILE_SCHEMA(('IFC4')); ENDSEC;
DATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#2=IFCUNITASSIGNMENT((#1));
#3=IFCPROJECT('5fffffffffffffffffffff',$,'Projet',$,$,$,$,$,#2);
#4=IFCCARTESIANPOINT((0.,0.,0.));
#5=IFCAXIS2PLACEMENT3D(#4,$,$);
#6=IFCLOCALPLACEMENT($,#5);
#7=IFCCARTESIANPOINT((0.,0.,3.2));
#8=IFCAXIS2PLACEMENT3D(#7,$,$);
#9=IFCLOCALPLACEMENT(#6,#8);
#10=IFCBUILDINGSTOREY('0aaaaaaaaaaaaaaaaaaaaa',$,'Rez',$,$,#6,$,$,.ELEMENT.,0.);
#11=IFCBUILDINGSTOREY('1aaaaaaaaaaaaaaaaaaaaa',$,'Etage 1',$,$,#9,$,$,.ELEMENT.,$);
#12=IFCCARTESIANPOINT((0.,0.));
#13=IFCAXIS2PLACEMENT2D(#12,$);
#14=IFCRECTANGLEPROFILEDEF(.AREA.,$,#13,1.,1.);
#15=IFCDIRECTION((0.,0.,1.));
#16=IFCEXTRUDEDAREASOLID(#14,#5,#15,1.);
#17=IFCSHAPEREPRESENTATION($,'Body','SweptSolid',(#16));
#18=IFCPRODUCTDEFINITIONSHAPE($,$,(#17));
#19=IFCSLAB('2aaaaaaaaaaaaaaaaaaaaa',$,'Dalle rez',$,$,#6,#18,$,$);
#20=IFCSLAB('3aaaaaaaaaaaaaaaaaaaaa',$,'Dalle 1',$,$,#6,#18,$,$);
#21=IFCRELCONTAINEDINSPATIALSTRUCTURE('4aaaaaaaaaaaaaaaaaaaaa',$,$,$,(#19),#10);
#22=IFCRELCONTAINEDINSPATIALSTRUCTURE('6aaaaaaaaaaaaaaaaaaaaa',$,$,$,(#20),#11);
ENDSEC;
END-ISO-10303-21;`;
const choix = { niveaux: true, trame: false, georef: false };

describe("Étage sans Elevation", () => {
  it("prend la hauteur de sa position quand toute la chaîne se lit", () => {
    const l = lireIfcStructure(source);
    expect(l.etages.map((e) => [e.nom, e.altitude])).toEqual([["Rez", 0], ["Etage 1", 3.2]]);
    expect(l).not.toHaveProperty("etagesNonEvalues");
    // Une position à 0 explicite reste un vrai 0.
    expect(lireIfcStructure(source.replace("0.,0.,3.2", "0.,0.,0.")).etages.map((e) => e.altitude)).toEqual([0, 0]);
  });

  it.each([
    ["sans position", source.replace("$,'Etage 1',$,$,#9", "$,'Etage 1',$,$,$"), "placement-illisible"],
    ["position introuvable", source.replace("#9=IFCLOCALPLACEMENT(#6,#8);\n", ""), "placement-illisible"],
    ["parent introuvable", source.replace("IFCLOCALPLACEMENT(#6,#8)", "IFCLOCALPLACEMENT(#99,#8)"), "placement-illisible"],
    ["position en boucle", source.replace("IFCLOCALPLACEMENT(#6,#8)", "IFCLOCALPLACEMENT(#9,#8)"), "placement-illisible"],
    ["point à deux coordonnées", source.replace("0.,0.,3.2", "0.,3.2"), "placement-illisible"],
    ["point sans hauteur lisible", source.replace("0.,0.,3.2", "0.,0.,$"), "placement-illisible"],
    ["point défini deux fois", source.replace("#8=", "#7=IFCCARTESIANPOINT((0.,0.,6.));\n#8="), "definition-step-dupliquee"],
    ["position définie deux fois", source.replace("#10=", "#9=IFCLOCALPLACEMENT(#6,#5);\n#10="), "definition-step-dupliquee"],
  ])("%s : non évalué avec son motif, jamais 0", (_cas, texte, motif) => {
    const l = lireIfcStructure(texte);
    expect(l.etages.map((e) => e.nom)).toEqual(["Rez"]);
    expect(l.etagesNonEvalues).toEqual([{ globalId: "1aaaaaaaaaaaaaaaaaaaaa", nom: "Etage 1", altitude: null, motif, objets: 1 }]);
    // Aucun niveau inventé ; l'objet arrive quand même, sans niveau.
    const r = importerIfcStructure(modeleVide(), l, choix, "essai.ifc");
    expect(r).toMatchObject({ niveaux: 1, objets: 2 });
    const parNom = Object.values(r.modele.racine.occurrences).map((o) => [o.ifc?.globalId, Boolean(o.niveau)]);
    expect(Object.fromEntries(parNom)).toEqual({ "2aaaaaaaaaaaaaaaaaaaaa": true, "3aaaaaaaaaaaaaaaaaaaaa": false });
  });

  it("garde une Elevation déclarée, même quand la position est illisible", () => {
    const l = lireIfcStructure(source.replace("#9,$,$,.ELEMENT.,$", "$,$,$,.ELEMENT.,3.1"));
    expect(l.etages.map((e) => e.altitude)).toEqual([0, 3.1]);
    expect(l).not.toHaveProperty("etagesNonEvalues");
  });
});
