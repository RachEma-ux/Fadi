/**
 * IFC structuré (cas 4, lot C4, étape 6 : D10-S-001, D10-F14-012, N-D10-1, D10-R-002, D10-R-006, N-D10-2, D10-F14-124).
 */
import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { REGLAGES_DEFAUT } from "./annotations.js";
import { lireModelePlanche } from "./delta.js";
import { type Id, type Modele, ajouterRectangle, grouper, modeleVide, modifierAnnotations, pousserTirer, rattacherOccurrencesNiveau } from "./geometrie-libre.js";
import { lireStep, decoderChaineIfcStep } from "./ifc-step.js";
import type { PointDeBase } from "./point-de-base.js";
import { SCHEMAS_IFC, classesAExporter, controlerAvantEmissionIfc, exporterIfcStructure, ifczip, importerIfcStructure, lireIfcStructure, pointDeBaseDepuisIfc, relireIfcStructure } from "./ifc-structure.js";
import { creerLocal } from "./locaux.js";
import { ajouterNiveau } from "./niveaux.js";
import { poserMurs } from "./murs.js";
import { v3 } from "./vecteur.js";
import { crc32, deplierZip, ecrireZip, ecrireZipCompresse, lireZip } from "./zip.js";

const DATE = new Date("2026-11-27T21:00:00Z");

function boite(m: Modele, x0: number, z0: number): { m: Modele; occ: Id } {
  const sol = ajouterRectangle(m, v3(x0, 0, z0), v3(4, 0, 0), v3(0, 3, 0)).modele;
  const f = Object.keys(sol.racine.faces).find((id) => !m.racine.faces[id]) as Id;
  const avant = new Set([...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)]);
  const p = pousserTirer(sol, f, sol.racine.faces[f]!.normale.z > 0 ? 2 : -2).modele;
  const ids = [...Object.keys(p.racine.faces), ...Object.keys(p.racine.aretes)].filter((id) => !avant.has(id)) as Id[];
  const g = grouper(p, ids);
  return { m: g.modele, occ: g.occurrence };
}

/** Deux niveaux, deux boîtes (une par niveau), un mur au rez, un local, un point de base tourné de 30°. */
function modele(): Modele {
  let m = modeleVide();
  const a = boite(m, 0, 0);
  const b = boite(a.m, 6, 3);
  m = b.m;
  const rez = ajouterNiveau(m, { nom: "Rez", altitude: 0, hauteur: 3 });
  if (!rez.ok) throw new Error();
  const et = ajouterNiveau(rez.modele, { nom: "Étage 1", altitude: 3, hauteur: 3 });
  if (!et.ok) throw new Error();
  m = rattacherOccurrencesNiveau(et.modele, [a.occ], rez.id).modele;
  m = rattacherOccurrencesNiveau(m, [b.occ], et.id).modele;
  const mur = poserMurs(m, [[v3(0, 6, 0), v3(5, 6, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" });
  if (!mur.ok) throw new Error("mur");
  m = mur.modele;
  const occMur = Object.values(m.annotations!.murs!)[0]!.occurrence;
  m = rattacherOccurrencesNiveau(m, [occMur], rez.id).modele;
  const sol = ajouterRectangle(m, v3(-10, 0, 0), v3(3, 0, 0), v3(0, 3, 0)).modele;
  const face = Object.keys(sol.racine.faces).find((id) => !m.racine.faces[id]) as Id;
  const l = creerLocal(sol, face, { numero: "001", nom: "Séjour", usage: "Habitation" });
  if (!l.ok) throw new Error("local");
  m = modifierAnnotations(l.modele, (an) => {
    an.reglages = { ...REGLAGES_DEFAUT, pointDeBase: { e: 2600120, n: 1199870, systeme: "EPSG:2056", systemeVertical: "LN02", rotation: 30 } };
  }).modele;
  return m;
}

describe("Lecture STEP", () => {
  it("chaînes, références, énumérations, valeurs typées, listes imbriquées", () => {
    const f = lireStep("ISO-10303-21;\nHEADER;FILE_SCHEMA(('IFC4'));ENDSEC;\nDATA;\n#1=IFCX('l''a\\X2\\00E9\\X0\\',#2,.T.,$,*,IFCLABEL('x'),((1.,2.),(3.E1,-4)));\n/* note */#2=IFCY();\nENDSEC;");
    expect(f.schema).toBe("IFC4");
    expect(f.entites.get(1)!.args).toEqual([{ texte: "l'aé" }, { ref: 2 }, { enum: "T" }, null, "*", { type: "IFCLABEL", valeur: { texte: "x" } }, [[1, 2], [30, -4]]]);
    expect(f.entites.get(2)!.args).toEqual([]);
    expect(decoderChaineIfcStep("\\X\\E9t\\X2\\00C9\\X0\\")).toBe("étÉ");
    expect(() => lireStep("pas un ifc")).toThrow();
  });
});

describe("Archive ZIP", () => {
  it("écrit une archive stockée relue à l'identique, CRC contrôlé", () => {
    const d = new TextEncoder().encode("ISO-10303-21;");
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    const z = ecrireZip([{ nom: "a.ifc", donnees: d }], DATE);
    expect(lireZip(z)).toEqual([{ nom: "a.ifc", donnees: d }]);
    const abime = z.slice();
    abime[36] = abime[36]! ^ 0xff;
    expect(lireZip(abime)).toBeNull();
  });

  it("compresse par les flux des navigateurs (« deflate-raw », méthode 8) et se relit une fois dépliée", async () => {
    const d = new TextEncoder().encode("ISO-10303-21;\n".repeat(400));
    const z = await ecrireZipCompresse([{ nom: "a.ifc", donnees: d }, { nom: "b.txt", donnees: new Uint8Array([1]) }], DATE);
    expect(z.length).toBeLessThan(d.length / 10);
    expect(new DataView(z.buffer).getUint16(8, true)).toBe(8);
    // Lecture synchrone : une entrée compressée exige le dépliage.
    expect(lireZip(z)).toBeNull();
    expect(lireZip((await deplierZip(z))!)).toEqual([{ nom: "a.ifc", donnees: d }, { nom: "b.txt", donnees: new Uint8Array([1]) }]);
    // CRC abîmé : refus.
    const abime = z.slice();
    abime[40] = abime[40]! ^ 0xff;
    expect(await deplierZip(abime)).toBeNull();
  });
});

describe("Export IFC structuré", () => {
  it.each(SCHEMAS_IFC)("%s : étages, classes, géoréférencement ; relu à l'identique, en .ifc et en .ifczip", async (schema) => {
    const m = modele();
    const x = exporterIfcStructure(m, { schema, georef: true, nom: "Essai", maintenant: DATE, reference: 432.15 });
    writeFileSync(`/tmp/fadi-ifc-${schema}.ifc`, x.contenu);
    expect(x.contenu).toContain(`FILE_SCHEMA(('${schema}'))`);
    expect(x.etages).toBe(2);
    expect(x.locaux).toBe(1);
    expect(x.classes).toEqual({ IfcWall: 1, IfcBuildingElementProxy: 3 });
    expect(x.georef).toMatchObject({ systeme: "EPSG:2056", e: 2600120, n: 1199870, h: 432.15 });
    expect(x.contenu.includes("IFCMAPCONVERSION")).toBe(schema !== "IFC2X3");
    expect(x.contenu.includes("ePset_MapConversion")).toBe(schema === "IFC2X3");
    expect(x.contenu.includes("IFCOWNERHISTORY")).toBe(schema === "IFC2X3");
    const r = relireIfcStructure(x, schema, x.contenu);
    expect(r.ecarts).toEqual([]);
    expect(r.identique).toBe(true);
    const zip = await ifczip(x, DATE);
    expect(zip.length).toBeLessThan(x.contenu.length / 2);
    expect(relireIfcStructure(x, schema, (await deplierZip(zip))!).identique).toBe(true);
    // Reproductible : même modèle, même date, mêmes octets.
    expect(exporterIfcStructure(m, { schema, georef: true, nom: "Essai", maintenant: DATE, reference: 432.15 }).contenu).toBe(x.contenu);
    // Le géoréférencement relu redonne le point de base (rotation comprise).
    const p = pointDeBaseDepuisIfc(lireIfcStructure(x.contenu).georef!)!;
    expect(p.rotation).toBeCloseTo(30, 9);
    expect([p.e, p.n, p.systeme]).toEqual([2600120, 1199870, "EPSG:2056"]);
  });

  it.each(SCHEMAS_IFC)("%s : facteur d'échelle de la projection relu, gardé au point de base et réécrit", (schema) => {
    const avec = (m: Modele, p: PointDeBase) => modifierAnnotations(m, (a) => { a.reglages = { ...a.reglages!, pointDeBase: p }; }).modele;
    const base = modele(), pb = base.annotations!.reglages!.pointDeBase!;
    const options = { schema, georef: true, nom: "Essai", maintenant: DATE, reference: 432.15 };
    const x = exporterIfcStructure(avec(base, { ...pb, echelle: 0.999625 }), options);
    expect(relireIfcStructure(x, schema, x.contenu).ecarts).toEqual([]);
    const relu = pointDeBaseDepuisIfc(lireIfcStructure(x.contenu).georef!)!;
    expect(relu.echelle).toBeCloseTo(0.999625, 12);
    // Second tour : le facteur ne se perd pas.
    expect(exporterIfcStructure(avec(base, relu), options).georef!.echelle).toBeCloseTo(0.999625, 12);
    // Facteur 1 : rien n'est ajouté au point de base.
    expect(pointDeBaseDepuisIfc(lireIfcStructure(exporterIfcStructure(base, options).contenu).georef!)).not.toHaveProperty("echelle");
  });

  it("IfcMapConversion : une altitude absente n'est jamais 0 ; projet en millimètres, avec et sans MapUnit", () => {
    const ifc = (unite: string, mapUnit: string, h: string, echelle: string) => `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');
FILE_NAME('a.ifc','2026-12-22T00:00:00',(''),(''),'','','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,${unite},.METRE.);
#2=IFCUNITASSIGNMENT((#1));
#3=IFCCARTESIANPOINT((0.,0.,0.));
#4=IFCAXIS2PLACEMENT3D(#3,$,$);
#5=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#4,$);
#6=IFCPROJECT('0000000000000000000001',$,'P',$,$,$,$,(#5),#2);
#7=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#8=IFCPROJECTEDCRS('EPSG:26191',$,$,$,$,$,${mapUnit});
#9=IFCMAPCONVERSION(#5,#8,300000.,370000.,${h},1.,0.,${echelle});
ENDSEC;
END-ISO-10303-21;
`;
    const lire = (...a: Parameters<typeof ifc>) => lireIfcStructure(ifc(...a)).georef!;
    expect(lire("$", "#7", "$", "$")).toMatchObject({ e: 300000, n: 370000, h: null, echelle: 1 });
    expect(lire("$", "#7", "0.", "$").h).toBe(0);
    // Millimètres vers une carte en mètres : Scale = 0,001 × facteur ; seul le facteur est gardé.
    const mm = lire(".MILLI.", "#7", "57.3", "0.000999625");
    expect(mm).toMatchObject({ e: 300000, h: 57.3 });
    expect(mm.echelle).toBeCloseTo(0.999625, 9);
    // Sans MapUnit dans un projet en millimètres, l'unité de l'altitude est inconnue : non évaluée. En mètres, elle est sûre.
    expect(lire(".MILLI.", "$", "57300.", "0.999625")).toMatchObject({ e: 300000, h: null, hSansUnite: 57300, echelle: 0.999625 });
    for (const l of [lire("$", "#7", "$", "$"), lire("$", "$", "57.3", "$"), lire(".MILLI.", "#7", "57.3", "$")]) expect(l).not.toHaveProperty("hSansUnite");
    expect(lire("$", "$", "57.3", "0.999625")).toMatchObject({ h: 57.3, echelle: 0.999625 });
    // Une conversion d'unités n'est pas prise pour un facteur de projection.
    expect(pointDeBaseDepuisIfc(lire(".MILLI.", "$", "0.", "0.001"))).not.toHaveProperty("echelle");
  });

  it.each(["IFC4", "IFC2X3"] as const)("%s : sans Est, sans Nord ou sans repère lisible, le géoréférencement n'est pas évalué ; rien ne vaut 0", (schema) => {
    const m = modifierAnnotations(boite(modeleVide(), 0, 0).m, (an) => { an.reglages = { ...REGLAGES_DEFAUT, pointDeBase: { systeme: "EPSG:2056", e: 2600120, n: 1199870, systemeVertical: "LN02", rotation: 0 } }; }).modele;
    const { contenu } = exporterIfcStructure(m, { schema, georef: true, nom: "Essai", reference: 432.15, maintenant: new Date(0) });
    const lu = (de: RegExp | string, par: string) => {
      const t = contenu.replace(de, () => par);
      if (t === contenu) throw new Error(`Variante sans effet : ${String(de)}`);
      const l = lireIfcStructure(t);
      return [l.georef === null, l.georefNonEvalue];
    };
    expect(lireIfcStructure(contenu)).toMatchObject({ georef: { e: 2600120, n: 1199870 } });
    expect(lireIfcStructure(contenu)).not.toHaveProperty("georefNonEvalue");
    const [e, n] = [/2600120\.0*/.exec(contenu)![0], /1199870\.0*/.exec(contenu)![0]];
    const mesure = (v: string) => (schema === "IFC4" ? v : `IFCLENGTHMEASURE(${v})`);
    expect([lu(mesure(e), "$"), lu(mesure(n), "$")]).toEqual([[true, "coordonnees-absentes"], [true, "coordonnees-absentes"]]);
    const contexte = /(IFCGEOMETRICREPRESENTATIONCONTEXT\(\$,'Model',3,1\.E-05,)#\d+/;
    const debut = contexte.exec(contenu)![1]!;
    const decale = contenu.replace(contexte, () => `${debut}#90001`).replace("ENDSEC;\nEND-ISO", "#90001=IFCAXIS2PLACEMENT3D(#90002,$,$);\n#90002=IFCCARTESIANPOINT((10.,0.,0.));\nENDSEC;\nEND-ISO");
    expect([lu(contexte, `${debut}$`), lu(contexte, `${debut}#99999`)]).toEqual([[true, "repere-du-contexte"], [true, "repere-du-contexte"]]);
    expect(lireIfcStructure(decale)).toMatchObject({ georef: null, georefNonEvalue: "repere-du-contexte" });
  });

  it.each(["IFC4", "IFC2X3"] as const)("export %s : l'unité de la carte est toujours écrite, en mètres", (schema) => {
    const m = modele(), x = exporterIfcStructure(m, { schema, georef: true, nom: "Essai", maintenant: DATE, reference: 432.15 });
    expect(x.georef).not.toBeNull();
    if (schema === "IFC4") {
      const crs = x.contenu.split("\n").find((l) => l.includes("=IFCPROJECTEDCRS("))!, unite = /,(#\d+)\);\s*$/.exec(crs)?.[1];
      expect(x.contenu.split("\n").find((l) => l.startsWith(`${unite}=`))).toContain("IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)");
    } else expect(x.contenu).toContain("IFCPROPERTYSINGLEVALUE('MapUnit',$,IFCIDENTIFIER('METRE'),$)");
    // Le même fichier dans un projet en millimètres : MapUnit écrit, l'altitude reste sûre ; retiré, elle n'est plus évaluée.
    const mm = x.contenu.replace(/IFCUNITASSIGNMENT\(\((#\d+)/, "IFCUNITASSIGNMENT((#999999").replace("ENDSEC;\nEND-ISO", "#999999=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);\nENDSEC;\nEND-ISO");
    expect(lireIfcStructure(mm).georef!.h).toBeCloseTo(432.15, 9);
    const sans = schema === "IFC4" ? mm.replace(/(=IFCPROJECTEDCRS\(.*,)#\d+\);/, "$1$);") : mm.replace("'METRE'", "''");
    expect(lireIfcStructure(sans).georef).toMatchObject({ h: null, hSansUnite: 432.15 });
  });

  it("sans niveau de référence : pas de géoréférencement, constat ; relecture qui détecte un écart", () => {
    const m = modele();
    const x = exporterIfcStructure(m, { schema: "IFC4", georef: true, nom: "Essai", maintenant: DATE, reference: null });
    expect(x.georef).toBeNull();
    expect(x.contenu).not.toContain("IFCMAPCONVERSION");
    expect(controlerAvantEmissionIfc(m, { schema: "IFC4", georef: true, reference: null }).map((c) => c.cle)).toContain("reference-absente");
    const tronque = x.contenu.replace(/#\d+=IFCBUILDINGSTOREY\([^;]*;\n/, "");
    expect(relireIfcStructure(x, "IFC4", tronque).ecarts.map((e) => e.cle)).toContain("etages");
  });

  it("contrôle avant émission : constats sans correction ; modèle vide bloqué", () => {
    const m = modele();
    const c = controlerAvantEmissionIfc(m, { schema: "IFC4", georef: true, reference: 432.15 });
    expect(c.find((x) => x.cle === "georef-declare")?.niveau).toBe("ok");
    expect(c.find((x) => x.cle === "objets-sans-niveau")).toMatchObject({ niveau: "attention", nombre: 1 });
    expect(controlerAvantEmissionIfc(m, { schema: "IFC2X3", georef: true, reference: 432.15 }).map((x) => x.cle)).toContain("georef-2x3");
    expect(controlerAvantEmissionIfc(modeleVide(), { schema: "IFC4", georef: false, reference: null })).toEqual([{ cle: "vide", niveau: "bloquant" }]);
    expect(classesAExporter(m)).toEqual({ classes: { IfcWall: 1, IfcBuildingElementProxy: 3 }, importes: 0, etages: 2, locaux: 1, total: 4, generiques: 3, typesMurs: 0, choisies: {}, proprietes: { jeux: 0, objets: 0, proprietes: 0, nonEvaluees: 0 }, quantites: { objets: 3, nonEvalues: 0, recus: 0 }, electricite: { appareils: 0, cables: 0, ecartes: 0 }, classifications: { tables: 0, objets: 0 }, escaliersSansVolees: 0, escaliersDecomposables: 0, voleesDeclarees: 0, escaliersDecomposes: 0, voleesDecomposees: 0 });
  });
});

describe("Import IFC structuré", () => {
  it("étages en niveaux, objets rattachés, identité IFC gardée et réexportée à l'identique", () => {
    const x = exporterIfcStructure(modele(), { schema: "IFC4", georef: true, nom: "Essai", maintenant: DATE, reference: 432.15 });
    const l = lireIfcStructure(x.contenu);
    expect(l.etages.map((e) => [e.nom, e.altitude])).toEqual([["Rez", 0], ["Étage 1", 3]]);
    const r = importerIfcStructure(modeleVide(), l, { niveaux: true, trame: true, georef: true }, "essai.ifc");
    expect([r.objets, r.niveaux, r.pointDeBase]).toEqual([4, 2, true]);
    const m = r.modele;
    expect(lireModelePlanche(JSON.parse(JSON.stringify(m)))).not.toBeNull();
    const occs = Object.values(m.racine.occurrences);
    expect(occs.filter((o) => o.ifc).map((o) => o.ifc!.classe).sort()).toEqual(["IfcBuildingElementProxy", "IfcBuildingElementProxy", "IfcBuildingElementProxy", "IfcWall"]);
    expect(occs.filter((o) => o.niveau).length).toBe(3);
    expect(m.annotations!.reglages!.pointDeBase!.rotation).toBeCloseTo(30, 9);
    // Réexport : mêmes classes et mêmes GlobalId que le fichier reçu.
    const y = exporterIfcStructure(m, { schema: "IFC4X3_ADD2", georef: false, nom: "Retour", maintenant: DATE, reference: null });
    expect(new Set(y.globalIds.slice(0, y.objets))).toEqual(new Set(l.objets.map((o) => o.globalId)));
    expect(y.classes).toEqual({ IfcWall: 1, IfcBuildingElementProxy: 3 });
    // Le point de base existant n'est jamais remplacé.
    expect(importerIfcStructure(m, l, { niveaux: false, trame: false, georef: true }, "essai.ifc").pointDeBase).toBe(false);
  });

  it("trame d'axes, extrusions, unité en millimètres et objets non lus comptés", () => {
    const ifc = `ISO-10303-21;
HEADER;FILE_SCHEMA(('IFC4'));ENDSEC;
DATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);
#2=IFCCARTESIANPOINT((0.,0.,0.));
#3=IFCAXIS2PLACEMENT3D(#2,$,$);
#4=IFCLOCALPLACEMENT($,#3);
#5=IFCBUILDINGSTOREY('0aaaaaaaaaaaaaaaaaaaaa',$,'Niveau 0',$,$,#4,$,$,.ELEMENT.,0.);
#10=IFCCARTESIANPOINT((0.,0.));
#11=IFCAXIS2PLACEMENT2D(#10,$);
#12=IFCRECTANGLEPROFILEDEF(.AREA.,$,#11,2000.,1000.);
#13=IFCDIRECTION((0.,0.,1.));
#14=IFCEXTRUDEDAREASOLID(#12,#3,#13,3000.);
#15=IFCSHAPEREPRESENTATION($,'Body','SweptSolid',(#14));
#16=IFCPRODUCTDEFINITIONSHAPE($,$,(#15));
#17=IFCWALLSTANDARDCASE('1bbbbbbbbbbbbbbbbbbbbb',$,'Mur A',$,$,#4,#16,$,$);
#18=IFCRELCONTAINEDINSPATIALSTRUCTURE('2ccccccccccccccccccccc',$,$,$,(#17,#22),#5);
#19=IFCSPHERE(#3,500.);
#20=IFCSHAPEREPRESENTATION($,'Body','CSG',(#19));
#21=IFCPRODUCTDEFINITIONSHAPE($,$,(#20));
#22=IFCCOLUMN('3ddddddddddddddddddddd',$,'Poteau',$,$,#4,#21,$,$);
#30=IFCCARTESIANPOINT((0.,-1000.));
#31=IFCCARTESIANPOINT((0.,9000.));
#32=IFCPOLYLINE((#30,#31));
#33=IFCGRIDAXIS('A',#32,.T.);
#34=IFCCARTESIANPOINT((-1000.,0.));
#35=IFCCARTESIANPOINT((9000.,0.));
#36=IFCPOLYLINE((#34,#35));
#37=IFCGRIDAXIS('1',#36,.T.);
#38=IFCGRID('4eeeeeeeeeeeeeeeeeeeee',$,'Trame',$,$,#4,$,(#33),(#37),$,$);
ENDSEC;
END-ISO-10303-21;`;
    const l = lireIfcStructure(ifc);
    expect(l.echelle).toBe(0.001);
    expect(l.objets.map((o) => [o.classe, o.nom, o.etage, o.triangles.length / 3])).toEqual([["IfcWall", "Mur A", "0aaaaaaaaaaaaaaaaaaaaa", 12]]);
    const xs = l.objets[0]!.positions.filter((_v, i) => i % 3 === 0);
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([-1, 1]);
    expect(Math.max(...l.objets[0]!.positions.filter((_v, i) => i % 3 === 2))).toBe(3);
    expect(l.nonLus).toEqual({ IfcColumn: 1 });
    expect(l.axes).toEqual([{ etiquette: "A", a: [0, -1, 0], b: [0, 9, 0] }, { etiquette: "1", a: [-1, 0, 0], b: [9, 0, 0] }]);
    const r = importerIfcStructure(modeleVide(), l, { niveaux: true, trame: true, georef: true }, "trame.ifc");
    expect([r.objets, r.niveaux, r.axes, r.pointDeBase]).toEqual([1, 1, 2, false]);
    expect(Object.values(r.modele.annotations!.guides).length).toBe(2);
    expect(Object.values(r.modele.annotations!.textes).map((t) => ("texte" in t ? t.texte : ""))).toEqual(["A", "1"]);
  });
  it("unité du projet (pas celle du repère cartographique), échelles non uniformes, objet lu en partie", () => {
    const ifc = `ISO-10303-21;
HEADER;FILE_SCHEMA(('IFC4'));ENDSEC;
DATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);
#90=IFCUNITASSIGNMENT((#1));
#91=IFCPROJECT('5fffffffffffffffffffff',$,'Projet',$,$,$,$,$,#90);
#92=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#93=IFCPROJECTEDCRS('EPSG:2056',$,$,$,$,$,#92);
#2=IFCCARTESIANPOINT((0.,0.,0.));
#3=IFCAXIS2PLACEMENT3D(#2,$,$);
#4=IFCLOCALPLACEMENT($,#3);
#10=IFCCARTESIANPOINT((0.,0.));
#11=IFCAXIS2PLACEMENT2D(#10,$);
#12=IFCRECTANGLEPROFILEDEF(.AREA.,$,#11,1000.,1000.);
#13=IFCDIRECTION((0.,0.,1.));
#14=IFCEXTRUDEDAREASOLID(#12,#3,#13,1000.);
#15=IFCSHAPEREPRESENTATION($,'Body','SweptSolid',(#14));
#40=IFCREPRESENTATIONMAP(#3,#15);
#41=IFCCARTESIANTRANSFORMATIONOPERATOR3DNONUNIFORM($,$,#2,1.,$,2.,3.);
#42=IFCMAPPEDITEM(#40,#41);
#43=IFCSHAPEREPRESENTATION($,'Body','MappedRepresentation',(#42));
#44=IFCPRODUCTDEFINITIONSHAPE($,$,(#43));
#45=IFCSLAB('6ggggggggggggggggggggg',$,'Dalle',$,$,#4,#44,$,$);
#19=IFCSPHERE(#3,500.);
#20=IFCSHAPEREPRESENTATION($,'Body','CSG',(#14,#19));
#21=IFCPRODUCTDEFINITIONSHAPE($,$,(#20));
#22=IFCWALL('7hhhhhhhhhhhhhhhhhhhhh',$,'Mur',$,$,#4,#21,$,$);
ENDSEC;
END-ISO-10303-21;`;
    const l = lireIfcStructure(ifc);
    // Millimètres du projet, malgré le mètre du repère cartographique écrit plus loin.
    expect(l.echelle).toBe(0.001);
    const dalle = l.objets.find((o) => o.nom === "Dalle")!;
    const axe = (k: number) => dalle.positions.filter((_v, i) => i % 3 === k);
    const etendue = (k: number) => Math.max(...axe(k)) - Math.min(...axe(k));
    expect([etendue(0), etendue(1), etendue(2)].map((v) => Math.round(v * 1000) / 1000)).toEqual([1, 2, 3]);
    // Le mur est importé (extrusion lue) ; la sphère perdue est déclarée à part.
    expect(l.objets.some((o) => o.nom === "Mur")).toBe(true);
    expect(l.nonLus).toEqual({});
    expect(l.partiels).toEqual({ IfcWall: 1 });
  });
});
