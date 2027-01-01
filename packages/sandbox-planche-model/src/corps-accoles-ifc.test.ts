/** Deux corps d'un même objet IFC qui se touchent gardent chacun leur face, par l'import du menu comme par l'import structuré. */
import { describe, expect, it } from "vitest";
import { lireIfcComplet } from "./echanges-ifc-lecture.js";
import { importerIfc } from "./echanges-l6.js";
import { ajouterRectangle, construireMaillageImporte, modeleVide, type Modele } from "./geometrie-libre.js";
import { importerIfcStructure, lireIfcStructure } from "./ifc-structure.js";
import { maillagesPlanche } from "./representation.js";
import { v3, type Vec3 } from "./vecteur.js";

const G = (s: string) => (s + "0".repeat(22)).slice(0, 22);
/** Un mur fait de cubes : origine et côté de chacun, en mètres. */
const fichier = (cubes: readonly (readonly [number, number, number, number])[]) => ["ISO-10303-21;", "HEADER;", "FILE_SCHEMA(('IFC4'));", "ENDSEC;", "DATA;",
  `#1=IFCPROJECT('${G("P")}',$,'P',$,$,$,$,(#20),#10);`, "#10=IFCUNITASSIGNMENT((#11));", "#11=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);",
  "#20=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#21,$);", "#21=IFCAXIS2PLACEMENT3D(#22,$,$);", "#22=IFCCARTESIANPOINT((0.,0.,0.));", "#23=IFCDIRECTION((0.,0.,1.));",
  `#100=IFCWALL('${G("W")}',$,'Mur',$,$,#101,#110,$,.NOTDEFINED.);`, "#101=IFCLOCALPLACEMENT($,#21);", "#110=IFCPRODUCTDEFINITIONSHAPE($,$,(#120));",
  `#120=IFCSHAPEREPRESENTATION(#20,'Body','SweptSolid',(${cubes.map((_, i) => `#${200 + i * 10}`).join(",")}));`,
  ...cubes.flatMap(([x, y, z, c], i) => { const n = 200 + i * 10, r = (v: number) => v.toFixed(3); return [
    `#${n}=IFCEXTRUDEDAREASOLID(#${n + 1},#${n + 3},#23,${r(c)});`, `#${n + 1}=IFCRECTANGLEPROFILEDEF(.AREA.,$,#${n + 2},${r(c)},${r(c)});`, `#${n + 2}=IFCAXIS2PLACEMENT2D(#${n + 5},$);`,
    `#${n + 3}=IFCAXIS2PLACEMENT3D(#${n + 4},$,$);`, `#${n + 4}=IFCCARTESIANPOINT((${r(x)},${r(y)},${r(z)}));`, `#${n + 5}=IFCCARTESIANPOINT((${r(c / 2)},${r(c / 2)}));`]; }),
  "ENDSEC;", "END-ISO-10303-21;", ""].join("\n");

/** Aire et volume signé des triangles de l'objet, et nombre de ses faces. */
function mesurer(m: Modele) {
  let aire = 0, volume = 0;
  for (const { positions, triangles } of maillagesPlanche(m)) for (let k = 0; k < triangles.length; k += 3) {
    const [a, b, c] = [0, 1, 2].map((j) => positions.slice(triangles[k + j]! * 3, triangles[k + j]! * 3 + 3)) as [number[], number[], number[]];
    const u = b.map((v, i) => v - a[i]!) as [number, number, number], w = c.map((v, i) => v - a[i]!) as [number, number, number];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    aire += Math.hypot(...n) / 2;
    volume += n.reduce((s, v, i) => s + v * a[i]!, 0) / 6;
  }
  const arrondi = (v: number) => Math.round(v * 1e6) / 1e6;
  return { aire: arrondi(aire), volume: arrondi(volume), faces: Object.values(m.definitions).reduce((s, d) => s + Object.keys(d.contenu.faces).length, 0) };
}
const menu = (texte: string, depart = modeleVide()) => importerIfc(depart, lireIfcComplet(texte), "recu.ifc", "25.12.2026").modele;
const structure = (texte: string) => importerIfcStructure(modeleVide(), lireIfcStructure(texte), { niveaux: false, trame: false, georef: false }, "recu.ifc").modele;

describe("corps accolés d'un objet IFC", () => {
  it.each([
    ["face commune entière", [[0, 0, 0, 1], [1, 0, 0, 1]], { aire: 12, volume: 2, faces: 12 }],
    ["face commune en partie", [[0, 0, 0, 1], [1, 0.25, 0.25, 0.5]], { aire: 7.5, volume: 1.125, faces: 12 }],
    ["décalés d'un demi-côté", [[0, 0, 0, 1], [1, 0.5, 0, 1]], { aire: 12, volume: 2, faces: 12 }],
    ["séparés", [[0, 0, 0, 1], [3, 0, 0, 1]], { aire: 12, volume: 2, faces: 12 }],
  ] as const)("%s : aire, volume et faces justes par les deux imports", (_nom, cubes, attendu) => {
    expect(mesurer(menu(fichier(cubes)))).toEqual(attendu);
    expect(mesurer(structure(fichier(cubes)))).toEqual(attendu);
  });

  it("un dessin déjà présent au même endroit ne change pas", () => {
    const depart = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(3, 0, 0), v3(0, 3, 0)).modele;
    const apres = menu(fichier([[0, 0, 0, 1]]), depart);
    expect(apres.racine.faces).toEqual(depart.racine.faces);
    expect(apres.racine.aretes).toEqual(depart.racine.aretes);
  });

  it("une cloison posée sur la diagonale d'une face garde son arête : seules deux faces dos à dos se réunissent", () => {
    const p = (x: number, y: number, z: number): Vec3 => v3(x, y, z);
    const sol: [Vec3, Vec3, Vec3][] = [[p(0, 0, 0), p(1, 0, 0), p(1, 1, 0)], [p(0, 0, 0), p(1, 1, 0), p(0, 1, 0)]];
    const cloison: [Vec3, Vec3, Vec3][] = [[p(0, 0, 0), p(1, 1, 0), p(1, 1, 1)], [p(1, 1, 0), p(0, 0, 0), p(0, 0, 1)]];
    expect(Object.keys(construireMaillageImporte("x", [...sol, ...cloison]).contenu.faces)).toHaveLength(4);
  });
});
