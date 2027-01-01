/** (FA-103) Contours d'IfcIndexedPolyCurve suivis par leurs segments, et objet importé en partie au volume non évalué. */
import { describe, expect, it } from "vitest";
import { pointsArcIfc, pointsCourbeIndexee } from "./courbes-indexees-ifc.js";
import { volumeSigne } from "./decoupes-ifc.js";
import { importerIfc } from "./echanges-l6.js";
import { lireIfcComplet } from "./echanges-ifc-lecture.js";
import { modeleVide, type Modele } from "./geometrie-libre.js";
import { controlerAvantEmissionIfc, importerIfcStructure, lireIfcStructure, rubriqueBim } from "./ifc-structure.js";
import { metre } from "./metres.js";
import { deltaPartage } from "./partage-session.js";
import { differencePlanche } from "./index.js";
import { len, sub, v3 } from "./vecteur.js";

const GUID = "0V00000000000000000001";
/** Dalle de 0,2 m ; `profil` porte le numéro 20, `item` est le corps de l'objet. */
const fichier = (profil: string, item = "#21") => `ISO-10303-21;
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
${profil}
#21=IFCEXTRUDEDAREASOLID(#20,#4,#10,0.2);
#22=IFCPRODUCTDEFINITIONSHAPE($,$,(#23));
#23=IFCSHAPEREPRESENTATION(#5,'Body','SweptSolid',(${item}));
#30=IFCSLAB('${GUID}',$,'Dalle',$,$,#9,#22,$,.FLOOR.);
ENDSEC;
END-ISO-10303-21;
`;
/** Rectangle 4 × 2 m dont le bout est un demi-cercle de 1 m de rayon. */
const contour = (segments: string) => `#40=IFCCARTESIANPOINTLIST2D(((0.,0.),(4.,0.),(5.,1.),(4.,2.),(0.,2.)));\n#41=IFCINDEXEDPOLYCURVE(#40,${segments},.F.);\n#20=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#41);`;
const DEMI_ROND = "(IFCLINEINDEX((1,2)),IFCARCINDEX((2,3,4)),IFCLINEINDEX((4,5,1)))";
const RECT = "#20=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,4.,2.);";
const lecteurs = [
  ["import en structure", (t: string) => { const o = lireIfcStructure(t).objets[0]; return o ? volumeSigne(o) : null; }],
  ["import complet", (t: string) => { const o = lireIfcComplet(t).objets[0]; return o?.triangles.length ? volumeSigne({ positions: o.triangles.flatMap((x) => x.flatMap((q) => [q.x, q.y, q.z])), triangles: o.triangles.flatMap((_, i) => [3 * i, 3 * i + 1, 3 * i + 2]) }) : null; }],
] as const;
const importer: readonly (readonly [string, (t: string) => Modele])[] = [
  ["import en structure", (t) => importerIfcStructure(modeleVide(), lireIfcStructure(t), { niveaux: false, trame: false, georef: false }, "recu.ifc").modele],
  ["import complet", (t) => importerIfc(modeleVide(), lireIfcComplet(t), "recu.ifc", "2026-12-25").modele],
];

describe("(FA-103) arcs d'un contour", () => {
  it("les points d'un arc sont tous sur le cercle, à 1 mm de flèche, et gardent les trois points déclarés", () => {
    const [a, m, b] = [v3(4, 0, 0), v3(5, 1, 0), v3(4, 2, 0)];
    const p = [a, ...pointsArcIfc(a, m, b)];
    expect(p).toContain(m);
    expect(p[p.length - 1]).toBe(b);
    for (const q of p) expect(len(sub(q, v3(4, 1, 0)))).toBeCloseTo(1, 12);
    for (let i = 1; i < p.length; i++) expect(1 - Math.sqrt(1 - (len(sub(p[i]!, p[i - 1]!)) / 2) ** 2)).toBeLessThanOrEqual(0.001 + 1e-9);
    // Le grand arc passe par son point du milieu, de l'autre côté du cercle.
    expect(pointsArcIfc(a, v3(3, 1, 0), b).every((q) => q.x <= 4 + 1e-12)).toBe(true);
    expect(pointsArcIfc(v3(0, 0, 0), v3(1, 0, 0), v3(3, 0, 0))).toEqual([v3(1, 0, 0), v3(3, 0, 0)]);
  });

  it.each(lecteurs)("%s : le bout rond d'une dalle garde son aire, et non celle de ses cordes", (_nom, volume) => {
    const v = volume(fichier(contour(DEMI_ROND)))!;
    expect(Math.abs(v - (8 + Math.PI / 2) * 0.2)).toBeLessThan(0.001);
    expect(v).toBeGreaterThan(1.9);
  });

  it.each(lecteurs)("%s : sans segments, ou en droites seulement, rien ne change", (_nom, volume) => {
    expect(volume(fichier(contour("$")))).toBeCloseTo(9 * 0.2, 9);
    expect(volume(fichier(contour("(IFCLINEINDEX((1,2,3,4,5,1)))")))).toBeCloseTo(9 * 0.2, 9);
  });

  it.each(lecteurs)("%s : l'ordre des segments fait foi, pas celui des points", (_nom, volume) => {
    expect(volume(fichier(contour("(IFCLINEINDEX((1,2)),IFCLINEINDEX((2,4,5,1)))")))).toBeCloseTo(8 * 0.2, 9);
  });

  const MAUVAIS = [["un point hors de la liste", "(IFCLINEINDEX((1,2,9)))"], ["un arc de deux points", "(IFCLINEINDEX((1,2)),IFCARCINDEX((2,4)),IFCLINEINDEX((4,5,1)))"], ["des segments qui ne se suivent pas", "(IFCLINEINDEX((1,2)),IFCLINEINDEX((4,5,1)))"], ["un segment sans type", "((1,2,4,5,1))"]] as const;
  it.each(lecteurs.flatMap(([nom, volume]) => MAUVAIS.map(([cas, s]) => [nom, cas, s, volume] as const)))("%s : %s, le contour n'est pas deviné", (_nom, _cas, segments, volume) => {
    expect(volume(fichier(contour(segments)))).toBeNull();
    expect(lireIfcStructure(fichier(contour(segments))).nonLus).toEqual({ IfcSlab: 1 });
  });

  it("trop d'arcs : la courbe est dite non lue, sans remplir la mémoire", () => {
    const liste = [v3(0, 0, 0), v3(1, 1, 0), v3(2, 0, 0)];
    const aller = { type: "IFCARCINDEX", rangs: [1, 2, 3] }, retour = { type: "IFCARCINDEX", rangs: [3, 2, 1] };
    expect(pointsCourbeIndexee(liste, Array.from({ length: 100_000 }, (_, i) => (i % 2 ? retour : aller)))).toBeNull();
  });
});

describe("(FA-103) objet importé en partie", () => {
  const PARTIEL = fichier(`${RECT}\n#50=IFCSPHERE(#4,1.);`, "#21,#50");
  const ENTIER = fichier(RECT);
  it.each(importer)("%s : volume non évalué, dit sur l'objet et avant l'export ; un objet entier garde le sien", (_nom, poser) => {
    const m = poser(PARTIEL);
    const volumes = (x: Modele) => metre(x, { portee: "tout" }).lignes.map((l) => l.volume);
    expect(volumes(m).every((v) => v === null)).toBe(true);
    expect(volumes(poser(ENTIER)).every((v) => v !== null && Math.abs(v - 1.6) < 1e-6)).toBe(true);
    expect(Object.values(m.definitions).filter((d) => d.donnees?.["ifc"]?.["enPartie"] === true)).toHaveLength(1);
    expect(Object.values(poser(ENTIER).definitions).some((d) => d.donnees?.["ifc"]?.["enPartie"] !== undefined)).toBe(false);
  });

  it("la fiche de l'objet et le contrôle d'export le disent, une copie aussi", () => {
    const m = importer[0]![1](PARTIEL), [o] = Object.values(m.racine.occurrences);
    expect(rubriqueBim(m, o!.id)!.enPartie).toBe(true);
    const { ifc: _identite, ...copie } = o!;
    const deux: Modele = { ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, copie: { ...copie, id: "copie" } } } };
    expect(rubriqueBim(deux, "copie")!.enPartie).toBe(true);
    expect(controlerAvantEmissionIfc(deux, { schema: "IFC4", georef: false, reference: null }).find((c) => c.cle === "importes-en-partie")).toMatchObject({ niveau: "attention", nombre: 2 });
    expect(controlerAvantEmissionIfc(importer[0]![1](ENTIER), { schema: "IFC4", georef: false, reference: null }).some((c) => c.cle === "importes-en-partie")).toBe(false);
  });

  it("l'invité d'une session partagée le lit aussi", () => {
    const delta = deltaPartage(differencePlanche(modeleVide(), importer[0]![1](PARTIEL))!, null);
    expect(JSON.stringify(delta)).toContain('"enPartie":true');
  });
});
