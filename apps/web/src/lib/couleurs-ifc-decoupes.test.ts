import { importerIfcStructure, lireIfcComplet, lireIfcStructure, modeleVide } from "@parcours/sandbox-planche-model";
import { describe, expect, it } from "vitest";
import { chargerBooleens } from "../modules/sandbox/planche/booleens-manifold";

/** X-402 : les couleurs d'un IFC reçu quand le calcul des découpes refait les triangles (vrai moteur). */
const G = (s: string) => (s + "0".repeat(22)).slice(0, 22);
const boite = (n: number, x: number, y: number, z: number, l: number, p: number, h: number) => [
  `#${n}=IFCEXTRUDEDAREASOLID(#${n + 1},#${n + 3},#23,${h.toFixed(3)});`, `#${n + 1}=IFCRECTANGLEPROFILEDEF(.AREA.,$,#${n + 2},${l.toFixed(3)},${p.toFixed(3)});`,
  `#${n + 2}=IFCAXIS2PLACEMENT2D(#24,$);`, `#${n + 3}=IFCAXIS2PLACEMENT3D(#${n + 4},$,$);`, `#${n + 4}=IFCCARTESIANPOINT((${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}));`];
/** Un mur de 4 × 0,2 × 3 m ; `items` = ses corps, `lignes` = le reste. */
const fichier = (items: string, lignes: readonly string[], ouverture: boolean) => ["ISO-10303-21;", "HEADER;", "FILE_SCHEMA(('IFC4'));", "ENDSEC;", "DATA;",
  `#1=IFCPROJECT('${G("P")}',$,'P',$,$,$,$,(#20),#10);`, "#10=IFCUNITASSIGNMENT((#11));", "#11=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);",
  "#20=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#21,$);", "#21=IFCAXIS2PLACEMENT3D(#22,$,$);", "#22=IFCCARTESIANPOINT((0.,0.,0.));", "#23=IFCDIRECTION((0.,0.,1.));", "#24=IFCCARTESIANPOINT((0.,0.));",
  `#100=IFCWALL('${G("W")}',$,'Mur',$,$,#101,#110,$,.NOTDEFINED.);`, "#101=IFCLOCALPLACEMENT($,#21);", "#110=IFCPRODUCTDEFINITIONSHAPE($,$,(#120));", `#120=IFCSHAPEREPRESENTATION(#20,'Body','CSG',(${items}));`,
  ...boite(130, 0, 0, 0, 4, 0.2, 3), ...boite(140, 0, 0, 1, 1, 0.6, 1), ...boite(150, 0, 5, 0, 1, 0.2, 1), "#160=IFCBOOLEANRESULT(.DIFFERENCE.,#130,#140);",
  "#200=IFCSURFACESTYLE('Enduit',.BOTH.,(#201));", "#201=IFCSURFACESTYLESHADING(#202,$);", "#202=IFCCOLOURRGB($,1.,0.2,0.);",
  "#210=IFCSURFACESTYLE('Bois',.BOTH.,(#211));", "#211=IFCSURFACESTYLESHADING(#212,$);", "#212=IFCCOLOURRGB($,0.4,0.2,0.);",
  ...lignes,
  ...(ouverture ? [`#300=IFCOPENINGELEMENT('${G("O")}',$,'Vide',$,$,#101,#301,$,.OPENING.);`, "#301=IFCPRODUCTDEFINITIONSHAPE($,$,(#302));", "#302=IFCSHAPEREPRESENTATION(#20,'Body','SweptSolid',(#140));", `#303=IFCRELVOIDSELEMENT('${G("V")}',$,$,$,#100,#300);`] : []),
  "ENDSEC;", "END-ISO-10303-21;", ""].join("\n");
const peint = (item: number, style: number) => `#${item + 1000}=IFCSTYLEDITEM(#${item},(#${style}),$);`;

describe("X-402 : couleurs et découpes", () => {
  const lire = async (texte: string) => {
    const booleens = await chargerBooleens();
    return [lireIfcStructure(texte, { booleens }), lireIfcComplet(texte, { booleens })] as const;
  };

  it("un mur d'une couleur, percé par une ouverture, garde sa couleur", async () => {
    for (const l of await lire(fichier("#130", [peint(130, 200)], true))) {
      expect(l.objets[0]!.peinture).toBe(0);
      expect(l.objets[0]!.decoupesNonFaites).toBeUndefined();
      expect(l.couleurs).toMatchObject({ matieres: [{ nom: "Enduit", couleur: "#ff3300" }], objets: 1, perdues: 0 });
    }
  });

  it("une découpe rend la couleur de la forme découpée, jamais celle de l'outil ; le style de la découpe l'emporte", async () => {
    for (const l of await lire(fichier("#160", [peint(130, 200), peint(140, 210)], false))) expect(l.couleurs?.matieres.map((x) => x.nom)).toEqual(["Enduit"]);
    for (const l of await lire(fichier("#160", [peint(130, 200), peint(160, 210)], false))) expect(l.couleurs?.matieres.map((x) => x.nom)).toEqual(["Bois"]);
  });

  it("deux couleurs dans un objet percé : aucune n'est devinée, l'objet est compté", async () => {
    const texte = fichier("#130,#150", [peint(130, 200), peint(150, 210)], true);
    const [structure, complet] = await lire(texte);
    for (const l of [structure, complet]) {
      expect(l.objets[0]!.peinture).toBeUndefined();
      expect(l.couleurs).toEqual({ matieres: [], objets: 0, perdues: 1, enTrop: 0, textures: false });
    }
    expect(importerIfcStructure(modeleVide(), structure, { niveaux: false, trame: false, georef: false, couleurs: true }, "x.ifc").modele.annotations?.materiaux ?? {}).toEqual({});
  });
});
