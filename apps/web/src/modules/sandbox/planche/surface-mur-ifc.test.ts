/** Surface d'un mur reçu par IFC, ouvertures percées par le vrai moteur ; dessin, export et réimport donnent le même chiffre. */
import {
  definirSeuilBaies, exporterIfcStructure, importerIfcStructure, inventorierOccurrencesMetrees, lireIfcStructure, modeleVide, poserBaie, poserMurs, surfaceClassee,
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
