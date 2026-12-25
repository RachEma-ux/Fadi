/** Surface d'un mur reçu par IFC, ouvertures percées par le vrai moteur ; dessin, export et réimport donnent le même chiffre. */
import {
  bilanMurs, copier, deplacer, definirSeuilBaies, exporterIfcStructure, importerIfcStructure, inventorierOccurrencesMetrees, lireIfcStructure, modeleVide, poserBaie, poserMurs, surfaceClassee,
  transformer, type Id, type Modele, type ParametresMur, type Vec3,
} from "@parcours/sandbox-planche-model";
import { beforeAll, describe, expect, it } from "vitest";
import { chargerBooleens } from "./booleens-manifold";

let booleens: Awaited<ReturnType<typeof chargerBooleens>>;
beforeAll(async () => { booleens = await chargerBooleens(); });
const importer = (texte: string): Modele => importerIfcStructure(modeleVide(), lireIfcStructure(texte, { booleens }), { niveaux: true, trame: false, georef: false }, "x.ifc").modele;
const exporter = (m: Modele, schema: "IFC4" | "IFC2X3" = "IFC4") => exporterIfcStructure(m, { schema, georef: false, nom: "x", maintenant: new Date(0), reference: null }).contenu;
/** Murs du modèle, par GlobalId ou par rang. */
const murs = (m: Modele) => {
  // P. 118 entière dépasse le budget d'un seul inventaire : les murs se lisent par lots.
  const ids = Object.values(m.racine.occurrences).filter((o) => o.ifc?.classe.startsWith("IfcWall") || Object.values(m.annotations?.murs ?? {}).some((w) => w.occurrence === o.id)).map((o) => o.id);
  const lots = Array.from({ length: Math.ceil(ids.length / 50) }, (_, i) => ids.slice(50 * i, 50 * i + 50));
  return lots.flatMap((lot) => {
    const inv = inventorierOccurrencesMetrees(m, { portee: "selection", ids: lot });
    if (!inv.ok) throw Error(inv.motif);
    return inv.objets.filter((o) => o.mur).map((o) => ({ guid: m.racine.occurrences[o.chemin[0]!]!.ifc?.globalId ?? o.chemin[0]!, ...surfaceClassee(o) }));
  });
};
const v = (x: number, y: number, z = 0): Vec3 => ({ x, y, z });
const P: ParametresMur = { epaisseur: 0.2, hauteur: 3, reference: "axe" };
function ok<T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
}

const boite = (n: number, x: number, y: number, z: number, l: number, p: number, h: number) => `#${n + 1}=IFCCARTESIANPOINT((${(x + l / 2).toFixed(4)},${(y + p / 2).toFixed(4)},${z.toFixed(4)}));
#${n + 2}=IFCAXIS2PLACEMENT3D(#${n + 1},$,$);
#${n + 3}=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,${l.toFixed(4)},${p.toFixed(4)});
#${n}=IFCEXTRUDEDAREASOLID(#${n + 3},#${n + 2},#10,${h.toFixed(4)});`;
const forme = (n: number, solides: string) => `#${n}=IFCSHAPEREPRESENTATION(#5,'Body','SweptSolid',(${solides}));\n#${n + 1}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${n}));`;
const GUID = (n: number) => `0V00000000000000000${String(n).padStart(3, "0")}`;
const recu = (corps: string) => `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('','',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);\n#2=IFCUNITASSIGNMENT((#1));\n#3=IFCCARTESIANPOINT((0.,0.,0.));\n#4=IFCAXIS2PLACEMENT3D(#3,$,$);
#5=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#4,$);\n#6=IFCPROJECT('0P000000000000000000v1',$,'Recu',$,$,$,$,(#5),#2);\n#9=IFCLOCALPLACEMENT($,#4);\n#10=IFCDIRECTION((0.,0.,1.));
${corps}\nENDSEC;\nEND-ISO-10303-21;\n`;
/** Mur de 4 × 0,2 × 3 m, de corps donnés. */
const mur = (corps: readonly string[], ...reste: string[]) => recu([...corps, forme(150, corps.map((_, i) => `#${100 + 10 * i}`).join(",")), `#110001=IFCWALL('${GUID(110)}',$,'Mur A',$,$,#9,#151,$,.NOTDEFINED.);`, ...reste].join("\n"));
const PLEIN = boite(100, 0, 0, 0, 4, 0.2, 3);
const ouverture = (n: number, x: number, z: number, l: number, h: number) => `${boite(n, x, 0, z, l, 0.2, h)}\n${forme(n + 5, `#${n}`)}\n#${n + 7}=IFCOPENINGELEMENT('${GUID(n)}',$,'Vide',$,$,#9,#${n + 6},$,.OPENING.);\n#${n + 8}=IFCRELVOIDSELEMENT('${GUID(n + 1)}',$,$,$,#110001,#${n + 7});`;
const externe = (x: string) => `#800=IFCPROPERTYSINGLEVALUE('IsExternal',$,IFCBOOLEAN(${x}),$);\n#801=IFCPROPERTYSET('${GUID(801)}',$,'Pset_WallCommon',$,(#800));\n#802=IFCRELDEFINESBYPROPERTIES('${GUID(802)}',$,$,$,(#110001),#801);`;

describe("mur reçu d'un autre logiciel", () => {
  it("4 × 3 m moins une porte de 2 m² et une fenêtre de 0,96 m², avec le côté dit par le fichier", () => {
    const m = importer(mur([PLEIN], ouverture(200, 1, 0, 1, 2), ouverture(300, 2.5, 1, 0.8, 1.2), externe(".T.")));
    const [w] = murs(m);
    expect(w!.quantite).toBeCloseTo(12 - 2.96, 6);
    expect(w).toMatchObject({ surImport: true, mur: { deduites: { n: 2 }, nonDeduites: { n: 0 }, sansMesure: 0, exterieur: true } });
    const seuil = (s: number) => murs(definirSeuilBaies(m, s)!)[0]!.quantite!;
    expect(seuil(0.96)).toBeCloseTo(9.04, 5);
    expect(seuil(0.97)).toBeCloseTo(10, 5);
    expect(seuil(2)).toBeCloseTo(10, 5);
    expect(seuil(2.01)).toBeCloseTo(12, 5);
  });

  it.each([[".F.", false], [".U.", null]] as const)("IsExternal %s : %s", (x, attendu) => {
    expect(murs(importer(mur([PLEIN], externe(x))))[0]!.mur!.exterieur).toBe(attendu);
  });

  it("baie en limite : seule la part ouverte dans le mur est déduite", () => {
    const [w] = murs(importer(mur([PLEIN], ouverture(200, 3.5, 0, 1, 2))));
    expect(w!.quantite).toBeCloseTo(12 - 1, 6);
    expect(w!.mur!.deduites.surface).toBeCloseTo(1, 4);
  });

  it("deux corps qui se recouvrent, ressaut, second pan ou étirement : non évalué, avec le motif", () => {
    const cas = (m: Modele) => murs(m).map((x) => [x.quantite, x.motif]);
    expect(cas(importer(mur([PLEIN, boite(110, 2, 0, 0, 4, 0.2, 3)])))).toEqual([[null, "corps-superposes"]]);
    expect(cas(importer(mur([PLEIN, boite(110, 0, 0, 0, 4, 0.2, 3)])))).toEqual([[null, "corps-superposes"]]);
    expect(cas(importer(mur([PLEIN, boite(110, 4, 0, 0, 1, 0.4, 3)])))).toEqual([[null, "mur-non-plan"]]);
    const m = importer(mur([PLEIN])), id = Object.keys(m.racine.occurrences)[0] as Id;
    expect(cas(transformer(m, [id], [2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]).modele)).toEqual([[null, "geometrie-modifiee"]]);
    expect(cas(importerIfcStructure(modeleVide(), lireIfcStructure(mur([PLEIN], ouverture(200, 1, 0, 1, 2))), { niveaux: true, trame: false, georef: false }, "x").modele)).toEqual([[null, "vides-non-lus"]]);
  });
});

/** Extrusion d'un contour fermé, dans la direction et depuis le repère donnés. */
const extrusion = (contour: readonly string[], direction: string, longueur: string, repere = "#4", suite = "") => `${contour.map((p, i) => `#${110 + i}=IFCCARTESIANPOINT((${p}));`).join("\n")}
#101=IFCPOLYLINE((${contour.map((_, i) => `#${110 + i}`).join(",")},#110));\n#102=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#101);\n#103=IFCDIRECTION((${direction}));${suite}
#100=IFCEXTRUDEDAREASOLID(#102,${repere},#103,${longueur});`;
/** Repère dont le plan est vertical : contour vu de côté, le long de l'axe x (« bout ») ou y (« face »). */
const DEBOUT = { bout: "\n#107=IFCDIRECTION((1.,0.,0.));\n#106=IFCDIRECTION((0.,1.,0.));\n#105=IFCAXIS2PLACEMENT3D(#3,#107,#106);", face: "\n#107=IFCDIRECTION((0.,-1.,0.));\n#106=IFCDIRECTION((1.,0.,0.));\n#105=IFCAXIS2PLACEMENT3D(#3,#107,#106);" };
const quantites = (m: Modele) => murs(m).map((w) => w.quantite ?? w.motif);
const arrondies = (m: Modele) => quantites(m).map((x) => (typeof x === "number" ? Math.round(x * 1e4) / 1e4 : x));

describe("verticalité prouvée sur la forme reçue", () => {
  it("mur penché ou à fruit : « mur incliné », jamais la surface de ses bouts", () => {
    expect(arrondies(importer(mur([extrusion(["0.,0.", "4.,0.", "4.,0.2", "0.,0.2"], "0.,0.3,1.", "3.")])))).toEqual(["mur-incline"]);
    expect(arrondies(importer(mur([extrusion(["-0.3,0.", "0.3,0.", "0.1,3.", "-0.1,3."], "0.,0.,1.", "4.", "#105", DEBOUT.bout)])))).toEqual(["mur-incline"]);
    // Une seule face penchée.
    expect(arrondies(importer(mur([extrusion(["0.,0.", "0.6,0.", "0.2,3.", "0.,3."], "0.,0.,1.", "4.", "#105", DEBOUT.bout)])))).toEqual(["mur-incline"]);
  });

  it("pignon, hauteur variable et dessus en pente : évalués, au milieu de l'épaisseur", () => {
    // 4 m de long, 2 m aux bords, 3 m au faîte : 10 m².
    expect(arrondies(importer(mur([extrusion(["0.,0.", "4.,0.", "4.,2.", "2.,3.", "0.,2."], "0.,0.,1.", "0.2", "#105", DEBOUT.face)])))).toEqual([10]);
    expect(arrondies(importer(mur([extrusion(["0.,0.", "4.,0.", "4.,3.", "0.,1."], "0.,0.,1.", "0.2", "#105", DEBOUT.face)])))).toEqual([8]);
    // Acrotère de 0,4 m de haut et 0,4 m d'épaisseur, dessus en pente vers l'intérieur : 0,38 m au milieu.
    expect(arrondies(importer(mur([extrusion(["0.,0.", "0.4,0.", "0.4,0.36", "0.,0.4"], "0.,0.,1.", "4.", "#105", DEBOUT.bout)])))).toEqual([1.52]);
  });

  it("mur courbe reçu : non évalué ; couché ou penché dans la Planche : « mur incliné » ; tourné ou en miroir : inchangé", () => {
    const arc = (r: number, sens: 1 | -1) => Array.from({ length: 13 }, (_, i) => (Math.PI / 2) * (sens > 0 ? i : 12 - i) / 12).map((a) => `${(r * Math.cos(a)).toFixed(6)},${(r * Math.sin(a)).toFixed(6)}`);
    expect(arrondies(importer(mur([extrusion([...arc(3.1, 1), ...arc(2.9, -1)], "0.,0.,1.", "3.")])))).toEqual(["mur-non-plan"]);
    const m = importer(mur([PLEIN])), id = Object.keys(m.racine.occurrences)[0] as Id, [c, s] = [Math.cos(0.1), Math.sin(0.1)];
    const pose = (t: readonly number[]) => arrondies(transformer(m, [id], t as Parameters<typeof transformer>[2]).modele);
    expect(pose([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1])).toEqual(["mur-incline"]);
    expect(pose([1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1])).toEqual(["mur-incline"]);
    expect(pose([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])).toEqual([12]);
    expect(pose([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])).toEqual([12]);
    expect(pose([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1])).toEqual(["geometrie-modifiee"]);
  });

  it("surface déclarée dans le fichier : reprise seulement si le corps lu la permet", () => {
    const d = exporter(ok(poserMurs(modeleVide(), [[v(0, 0), v(4, 0)]], P)).modele);
    expect(arrondies(importer(d.replace(/('SurfaceNette',\$,IFCAREAMEASURE\()[^)]*/, "$1999.")))).toEqual([12]);
    const pans = exporter(ok(poserMurs(modeleVide(), [[v(0, 0), v(4, 0), v(4, 3)]], P)).modele);
    expect(arrondies(importer(pans))).toEqual([21]);
    expect(arrondies(importer(pans.replace(/('SurfaceNette',\$,IFCAREAMEASURE\()[^)]*/, "$1999.")))).toEqual(["mur-non-plan"]);
  });
});

describe("faces arrondies : réunies dans un plan à la précision déclarée du fichier, jamais plus large", () => {
  const precision = (texte: string, p: string) => texte.replace("'Model',3,1.E-05,", `'Model',3,${p},`);

  it("façade de 28 m tournée, en triangles, sommets au micromètre : 91,84 m², comme sans arrondi", () => {
    const [c, s] = [Math.cos(0.96), Math.sin(0.96)], xs = [0, 0.137, 1.071, 5.042, 5.049, 13.9, 14.02, 22.713, 28.7], n = xs.length;
    const points = [0, 0.3].flatMap((y) => [0, 3.2].flatMap((z) => xs.map((x) => `(${[x * c - y * s, x * s + y * c, z].map((q) => q.toFixed(6)).join(",")})`)));
    // Rangées : bas et haut de la première face, puis de la seconde.
    const bande = (p: number, q: number) => xs.slice(1).flatMap((_, i) => [[p + i, p + i + 1, q + i + 1], [p + i, q + i + 1, q + i]]);
    const bout = (i: number) => [[i, n + i, 3 * n + i], [i, 3 * n + i, 2 * n + i]];
    const envers = (t: number[][]) => t.map(([x, y, z]) => [x, z, y]);
    const tris = [...bande(0, n), ...envers(bande(2 * n, 3 * n)), ...bande(n, 3 * n), ...envers(bande(0, 2 * n)), ...bout(0), ...envers(bout(n - 1))];
    const corps = `#101=IFCCARTESIANPOINTLIST3D((${points.join(",")}));\n#100=IFCTRIANGULATEDFACESET(#101,$,.T.,(${tris.map((t) => `(${t.map((x) => x! + 1).join(",")})`).join(",")}),$);`;
    expect(murs(importer(mur([corps])))[0]).toMatchObject({ quantite: expect.closeTo(28.7 * 3.2, 3) });
  });

  it("un pan dévié de 0,3 mm est la même face à 1 mm près, pas à 10 µm ; un mur biais de 1 mm reste distinct", () => {
    const pan = (y: string) => mur([extrusion(["0.,0.", "2.,0.", "4.,0.", "4.,0.2", `2.,${y}`, "0.,0.2"], "0.,0.,1.", "3.")]);
    expect(murs(importer(precision(pan("0.2003"), "1.E-03")))[0]!.quantite).toBeCloseTo(12, 1);
    expect(arrondies(importer(pan("0.2003")))).toEqual(["mur-non-plan"]);
    expect(arrondies(importer(precision(pan("0.201"), "1.E-04")))).toEqual(["mur-non-plan"]);
  });
});

describe("trumeau : la face mesurée suit le tracé du mur", () => {
  /** Mur de l × p × 3 m, avec la courbe « Axis » donnée. */
  const trace = (l: number, p: number, axe?: string) => mur([boite(100, 2, 1, 0, l, p, 3)], ...(axe ? [axe, "#701=IFCSHAPEREPRESENTATION(#5,'Axis','Curve2D',(#700));"] : [])).replace("#151=IFCPRODUCTDEFINITIONSHAPE($,$,(#150))", axe ? "#151=IFCPRODUCTDEFINITIONSHAPE($,$,(#150,#701))" : "$&");
  const ligne = (...pts: string[]) => `${pts.map((p, i) => `#${710 + i}=IFCCARTESIANPOINT((${p}));`).join("\n")}\n#700=IFCPOLYLINE((${pts.map((_, i) => `#${710 + i}`).join(",")}));`;
  const droite = "#710=IFCCARTESIANPOINT((2.,1.25));\n#711=IFCDIRECTION((1.,0.));\n#712=IFCVECTOR(#711,1.);\n#713=IFCLINE(#710,#712);\n#700=IFCTRIMMEDCURVE(#713,(IFCPARAMETERVALUE(0.)),(IFCPARAMETERVALUE(0.3)),.T.,.PARAMETER.);";
  const lire = (texte: string) => { const [w] = murs(importer(texte)); return [w!.quantite === null ? w!.motif : Math.round(w!.quantite * 1e4) / 1e4, w!.mur?.sansTrace ?? false]; };

  it("0,3 m de long, 0,5 m d'épaisseur : 0,9 m² d'après le tracé ; le même corps tracé dans l'autre sens : 1,5 m²", () => {
    expect(lire(trace(0.3, 0.5, ligne("2.,1.25", "2.3,1.25")))).toEqual([0.9, false]);
    expect(lire(trace(0.3, 0.5, droite))).toEqual([0.9, false]);
    expect(lire(trace(0.3, 0.5, ligne("2.15,1.", "2.15,1.5")))).toEqual([1.5, false]);
    // Posé en travers d'un mur de 5 m, long comme lui : l'un des deux est faux, aucun chiffre n'est donné.
    expect(lire(trace(5, 0.2, ligne("4.5,0.", "4.5,5.")))).toEqual(["trace-contredite", false]);
    expect(lire(trace(5, 0.2, "#710=IFCCARTESIANPOINT((4.5,0.));\n#711=IFCDIRECTION((0.,1.));\n#712=IFCVECTOR(#711,2.);\n#713=IFCLINE(#710,#712);\n#700=IFCTRIMMEDCURVE(#713,(IFCPARAMETERVALUE(0.)),(IFCPARAMETERVALUE(2.5)),.T.,.PARAMETER.);"))).toEqual(["trace-contredite", false]);
    expect(lire(trace(5, 0.2, ligne("2.,1.1", "7.3,1.1")))).toEqual([15, false]);
    // Un tracé qui tourne ne suit pas ce corps droit.
    expect(lire(trace(0.3, 0.5, ligne("2.,1.25", "2.3,1.25", "2.3,2.")))).toEqual(["mur-non-plan", false]);
  });

  it("sans tracé : longueur déduite de la forme à partir de 3 fois l'épaisseur, et c'est dit ; en dessous, non évalué", () => {
    expect(lire(trace(0.3, 0.5))).toEqual(["trace-absente", false]);
    expect(lire(trace(0.59, 0.2))).toEqual(["trace-absente", false]);
    expect(lire(trace(0.6, 0.2))).toEqual([1.8, true]);
    const m = importer(trace(4, 0.2));
    expect(bilanMurs(murs(m))).toMatchObject({ evalues: 1, sansTrace: 1 });
    // Une déduction reste une déduction après export et réimport : aucun tracé n'est écrit à la place du fichier d'origine.
    expect(exporter(m)).not.toContain("'Axis'");
    expect(bilanMurs(murs(importer(exporter(m))))).toMatchObject({ evalues: 1, sansTrace: 1 });
  });

  it.each(["IFC4", "IFC2X3"] as const)("dessiné, déplacé et tourné, exporté en %s puis reçu deux fois : 0,9 m², tracé écrit à sa place", (schema) => {
    const r = ok(poserMurs(modeleVide(), [[v(2, 1), v(2.3, 1)]], { ...P, epaisseur: 0.5 })), id = r.modele.annotations!.murs![r.ids[0]!]!.occurrence;
    const m = transformer(r.modele, [id], [0, 1, 0, 10, -1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]).modele;
    const ifc = exporter(m, schema);
    // (2 ; 1) tourné d'un quart de tour puis poussé de 10 m : (11 ; -2).
    expect(ifc).toMatch(/IFCCARTESIANPOINT\(\(11\.,-2\.\)\);\n#\d+=IFCCARTESIANPOINT\(\(11\.,-2\.3\)\)/);
    expect(lire(ifc)).toEqual([0.9, false]);
    expect(lire(exporter(importer(ifc), schema))).toEqual([0.9, false]);
  });
});

describe("ouvertures qui se chevauchent", () => {
  const seuils = (m: Modele, s: number | null) => murs(definirSeuilBaies(m, s)!)[0]!;
  it("leur réunion est une seule baie, comparée au seuil et déduite une fois, dans les deux ordres", () => {
    const [a, b] = [ouverture(200, 1, 0, 1, 2), ouverture(300, 1.5, 0, 1, 2)];
    for (const ordre of [[a, b], [b, a]]) {
      const m = importer(mur([PLEIN], ...ordre));
      expect(seuils(m, null).quantite).toBeCloseTo(9, 5);
      expect(seuils(m, 1.5).quantite).toBeCloseTo(9, 5);
      expect(seuils(m, 2.5).quantite).toBeCloseTo(9, 5);
      expect(seuils(m, 3.1).quantite).toBeCloseTo(12, 5);
      expect(seuils(m, null).mur).toMatchObject({ deduites: { n: 1 }, sansMesure: 0 });
    }
  });
  it("la même ouverture écrite deux fois compte une fois ; deux ouvertures qui se touchent restent deux baies", () => {
    const double = importer(mur([PLEIN], ouverture(200, 1, 0, 1, 2), ouverture(300, 1, 0, 1, 2)));
    expect(seuils(double, 2.1)).toMatchObject({ mur: { deduites: { n: 0 }, nonDeduites: { n: 1 }, sansMesure: 0 } });
    const voisines = importer(mur([PLEIN], ouverture(200, 1, 0, 1, 2), ouverture(300, 2, 0, 1, 2)));
    expect(seuils(voisines, null).mur).toMatchObject({ deduites: { n: 2 }, sansMesure: 0 });
  });
});

describe("murs qui se recouvrent", () => {
  /** Un mur de 4 × 0,2 × 3 m et un second, de boîte donnée. */
  const deux = (b: string, a = PLEIN) => recu([a, forme(150, "#100"), `#110001=IFCWALL('${GUID(110)}',$,'A',$,$,#9,#151,$,.NOTDEFINED.);`, b, forme(170, "#160"), `#110002=IFCWALL('${GUID(111)}',$,'B',$,$,#9,#171,$,.NOTDEFINED.);`].join("\n"));
  const TROP = ["murs-superposes", "murs-superposes"];
  it("en croix, l'un sur l'autre, reçus deux fois ou copiés en travers : non évalués, avec leur motif", () => {
    expect(quantites(importer(deux(boite(160, 1.9, -2, 0, 0.2, 4, 3))))).toEqual(TROP);
    expect(quantites(importer(deux(boite(160, 0, 0, 0, 4, 0.2, 3))))).toEqual(TROP);
    const t = mur([PLEIN], ouverture(200, 1, 0, 1, 2));
    expect(quantites(importerIfcStructure(importer(t), lireIfcStructure(t, { booleens }), { niveaux: true, trame: false, georef: false }, "x.ifc").modele)).toEqual(TROP);
    const r = ok(poserMurs(modeleVide(), [[v(0, 0), v(5, 0)], [v(8, -2), v(8, 2)]], P));
    const copie = copier(r.modele, [r.modele.annotations!.murs![r.ids[1]!]!.occurrence], v(-6, 0, 0)).modele;
    expect(murs(copie).map((w) => w.motif ?? null)).toEqual(["murs-superposes", null]);
  });

  it("posés bout à bout, côte à côte ou l'un au-dessus de l'autre : ils se touchent sans se recouvrir", () => {
    for (const b of [boite(160, 4, 0, 0, 4, 0.2, 3), boite(160, 0, 0.2, 0, 4, 0.2, 3), boite(160, 0, 0, 3, 4, 0.2, 3)]) {
      const lus = murs(importer(deux(b)));
      expect(lus.map((w) => w.quantite)).toEqual([12, 12]);
      expect(lus.every((w) => w.mur!.recouvert === undefined)).toBe(true);
    }
  });

  it("jusqu'à 3 % : surfaces gardées, et la surface comptée deux fois est dite une fois ; juste au-delà : non évalués", () => {
    // Bout commun de 11 cm sur 3 m de haut : 0,33 m² pour 12 m², soit 2,75 %.
    const lus = murs(importer(deux(boite(160, 3.89, 0, 0, 4, 0.2, 3))));
    expect(lus.map((w) => w.quantite)).toEqual([12, 12]);
    expect(bilanMurs(lus)!.recouverts).toEqual({ n: 2, surface: 0.33 });
    // Un seul des deux murs : le recouvrement entier, pas sa moitié.
    expect(bilanMurs([lus[0]!])!.recouverts).toEqual({ n: 1, surface: 0.33, hors: true });
    expect(quantites(importer(deux(boite(160, 3.87, 0, 0, 4, 0.2, 3))))).toEqual(TROP);
    // Un court mur en travers d'un très long : le court n'est plus évalué, il ne reste rien de compté deux fois.
    const long = murs(importer(deux(boite(160, 10, -0.5, 0, 0.2, 1.2, 3), boite(100, 0, 0, 0, 40, 0.2, 3))));
    expect(long.map((w) => w.quantite ?? w.motif)).toEqual([120, "murs-superposes"]);
    expect(long[0]!.mur!.recouvert).toBeUndefined();
  });

  it("un coin d'équerre commun, bien au-delà de 3 % : compté une seule fois et partagé, comme deux murs coupés", () => {
    // Murs de 4 et 3 m, 20 × 20 cm communs sur 3 m : 0,6 m², soit 5 % et 6,7 %.
    const coin = boite(160, 3.8, 0, 0, 0.2, 3, 3);
    const lus = murs(importer(deux(coin)));
    expect(lus.map((w) => Math.round(w.quantite! * 1e6) / 1e6)).toEqual([11.7, 8.7]);
    expect(bilanMurs(lus)).toMatchObject({ coins: { n: 2, surface: 0.6 }, recouverts: { n: 0, surface: 0 } });
    // Les mêmes murs dessinés par leurs axes et raccordés par la Planche : mêmes surfaces.
    expect(arrondies(ok(poserMurs(modeleVide(), [[v(0, 0.1), v(3.9, 0.1)], [v(3.9, 0.1), v(3.9, 3)]], P)).modele)).toEqual([8.7, 11.7]);
    // Épaisseurs différentes : 20 × 10 cm communs, chacun perd la moitié de l'épaisseur de l'autre.
    expect(arrondies(importer(deux(boite(160, 3.9, 0, 0, 0.1, 3, 3))))).toEqual([11.85, 8.7]);
    // En T, le montant s'arrête au mur qu'il rejoint, qui garde toute sa surface.
    expect(arrondies(importer(deux(boite(160, 1.9, 0, 0, 0.2, 3, 3))))).toEqual([12, 8.4]);
    // Le même coin dans un modèle tourné de 30° et relu au micromètre.
    const [c, s] = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)];
    const tourne = (x: number, y: number) => v(x * c - y * s, x * s + y * c);
    const pres = ok(poserMurs(modeleVide(), [[tourne(0, 0), tourne(4, 0)], [tourne(20, -0.1), tourne(20, 2.9)]], P));
    const colle = deplacer(pres.modele, [pres.modele.annotations!.murs![pres.ids[1]!]!.occurrence], tourne(-16.1, 0)).modele;
    for (const m of [colle, importer(exporter(colle))]) {
      expect(murs(m).map((w) => Math.round(w.quantite! * 1e4) / 1e4)).toEqual([11.7, 8.7]);
      expect(bilanMurs(murs(m))!.coins).toMatchObject({ n: 2, surface: expect.closeTo(0.6, 4) });
    }
    // Un long mur, dont le coin pèse moins d'un pour mille : chaque aller-retour ne retire le coin qu'une fois.
    const long = importer(deux(boite(160, 199.8, 0, 0, 0.2, 3, 3), boite(100, 0, 0, 0, 200, 0.2, 3)));
    for (const m of [long, importer(exporter(long)), importer(exporter(importer(exporter(long))))]) expect(arrondies(m)).toEqual([599.7, 8.7]);
  });

  it("ce qui n'est pas un coin reste non évalué : doublon, mur traversé, mur court couvert en entier", () => {
    for (const b of [
      boite(160, 0, 0, 0, 4, 0.2, 3), // le même mur reçu deux fois
      boite(160, 2, -1, 0, 0.2, 3, 3), // il passe au travers et ressort, ni l'un ni l'autre ne s'y arrête
    ]) expect(quantites(importer(deux(b)))).toEqual(TROP);
    // Un potelet de 20 × 20 cm posé tout entier dans le coin : rien ne reste de lui hors de l'autre mur.
    const long = quantites(importer(deux(boite(160, 3.8, 0, 0, 0.2, 0.2, 3))));
    expect(long[0]).toBe(12);
    expect(typeof long[1]).toBe("string");
  });

  /** Murs de boîtes données, dans cet ordre. */
  const plusieurs = (...b: readonly (readonly [number, number, number, number, number, number])[]) => recu(b.map((c, i) => [boite(100 + 1000 * i, ...c), forme(150 + 1000 * i, `#${100 + 1000 * i}`), `#${110001 + i}=IFCWALL('${GUID(110 + i)}',$,'M${i}',$,$,#9,#${151 + 1000 * i},$,.NOTDEFINED.);`].join("\n")).join("\n"));
  it.each([
    ["croix de quatre murs de 8 m", 96.6, 0, [[0, 8, 0, 8.2, 0.2, 3], [8, 8, 0, 8.2, 0.2, 3], [8, 0, 0, 0.2, 8.2, 3], [8, 8, 0, 0.2, 8.2, 3]]],
    ["croix de quatre murs de 1 m", 12.6, 0, [[0, 1, 0, 1.2, 0.2, 3], [1, 1, 0, 1.2, 0.2, 3], [1, 0, 0, 0.2, 1.2, 3], [1, 1, 0, 0.2, 1.2, 3]]],
    ["té de trois murs", 72.6, 0, [[0, 8, 0, 8.2, 0.2, 3], [8, 8, 0, 8.2, 0.2, 3], [8, 0, 0, 0.2, 8.2, 3]]],
    ["mur qui passe et deux montants jusqu'à sa face opposée", 96.6, 0, [[0, 8, 0, 16.4, 0.2, 3], [8, 0, 0, 0.2, 8.2, 3], [8, 8, 0, 0.2, 8, 3]]],
    // Au-dessus des deux murs bas, les deux hauts restent l'un dans l'autre sur 20 cm : 0,4 m², compté deux fois et dit.
    ["deux murs hauts, deux murs bas", 64.6, 0.4, [[0, 8, 0, 8.2, 0.2, 3], [8, 8, 0, 8.2, 0.2, 3], [8, 0, 0, 0.2, 8.2, 1], [8, 8, 0, 0.2, 8.2, 1]]],
  ] as [string, number, number, [number, number, number, number, number, number][]][])("nœud, %s : la matière du nœud compte une fois, quel que soit l'ordre", (_nom, total, double, boites) => {
    for (const b of [boites, [...boites].reverse(), [...boites.slice(1), boites[0]!]]) {
      const lus = murs(importer(plusieurs(...b)));
      expect(lus.reduce((s, w) => s + w.quantite!, 0)).toBeCloseTo(total + double, 5);
      expect(bilanMurs(lus)).toMatchObject({ recouverts: { surface: double }, coins: { n: b.length } });
    }
  });

  it("une baie percée là où l'autre mur passe : aucune matière commune", () => {
    const m = importer(deux(boite(160, 1.4, -2, 0, 0.2, 4, 2)).replace("ENDSEC;\nEND-ISO", `${ouverture(200, 1, 0, 1, 2)}\nENDSEC;\nEND-ISO`));
    expect(arrondies(m)).toEqual([10, 8]);
  });

  it.each([
    ["même axe, 2 m communs", true, false, [[v(0, 0), v(5, 0)], [v(3, 0), v(8, 0)]]],
    ["nœud de trois murs de 0,8 à 1 m", true, false, [[v(0, 0), v(1, 0)], [v(0, 0), v(-0.5, 0.75)], [v(0, 0), v(-0.5, -0.75)]]],
    ["nœud de trois murs de 3,6 à 4 m", false, false, [[v(0, 0), v(4, 0)], [v(0, 0), v(-2, 3)], [v(0, 0), v(-2, -3)]]],
    ["bout dans l'épaisseur sans toucher l'axe", false, true, [[v(0, 0), v(5, 0)], [v(2, 0.02), v(2, 3)]]],
  ] as [string, boolean, boolean, Vec3[][]][])("dessinés, %s : même réponse, chiffrée, avant et après export et réimport", (_nom, trop, coin, traces) => {
    const m = ok(poserMurs(modeleVide(), traces, P)).modele, avant = arrondies(m);
    const lu = importer(exporter(m)), double = (x: Modele) => bilanMurs(murs(x))!.recouverts.surface;
    expect(avant.includes("murs-superposes")).toBe(trop);
    expect(double(m) > 0.05).toBe(!trop && !coin);
    expect(bilanMurs(murs(m))?.coins.n ?? 0).toBe(coin ? 2 : 0);
    expect(arrondies(lu).map(String).sort()).toEqual(avant.map(String).sort());
    expect(double(lu)).toBeCloseTo(double(m), 4);
  });
});

describe("dessin, export et réimport", () => {
  const cas: [string, Vec3[][], ParametresMur][] = [
    ["angle de deux murs", [[v(0, 0), v(4, 0)], [v(4, 0), v(4, 3)]], P],
    ["mur en T", [[v(0, 0), v(6, 0)], [v(3, 0), v(3, 4)]], P],
    ["mur en trois pans", [[v(0, 0), v(4, 0), v(4, 3), v(1, 5)]], P],
    ["mur fermé", [[v(0, 0), v(5, 0), v(5, 4), v(0, 4), v(0, 0)]], P],
    ["mur en couches", [[v(0, 0), v(4, 0), v(4, 3)]], { ...P, couches: [{ nom: "Porteur", epaisseur: 0.15 }, { nom: "Isolant", epaisseur: 0.05 }] }],
    ["croix", [[v(0, 0), v(6, 0)], [v(3, -2), v(3, 2)]], P],
  ];
  it.each(cas.flatMap((c) => (["IFC4", "IFC2X3"] as const).map((s) => [...c, s] as const)))("%s : écart nul, avec et sans seuil", (_nom, traces, p, _s) => {
    const r = ok(poserMurs(modeleVide(), traces, p));
    let m = r.modele;
    m = ok(poserBaie(m, r.ids[0]!, { genre: "porte", distance: 0.3, largeur: 1, hauteur: 2, allege: 0, vantaux: 1, main: "gauche", cote: "gauche" })).modele;
    m = ok(poserBaie(m, r.ids[0]!, { genre: "fenetre", distance: 1.6, largeur: 0.8, hauteur: 1.2, allege: 1, vantaux: 1, main: "gauche", cote: "gauche" })).modele;
    const deux = importer(exporter(m, _s)), trois = importer(exporter(deux, _s));
    for (const seuil of [null, 1, 3]) {
      const tri = (x: Modele) => murs(definirSeuilBaies(x, seuil)!).map((w) => w.quantite!).sort((a, b) => a - b);
      const attendu = tri(m);
      expect(attendu).not.toContain(null);
      for (const lu of [tri(deux), tri(trois)]) {
        expect(lu).toHaveLength(attendu.length);
        lu.forEach((q, i) => expect(q).toBeCloseTo(attendu[i]!, 5));
      }
    }
  });
});
