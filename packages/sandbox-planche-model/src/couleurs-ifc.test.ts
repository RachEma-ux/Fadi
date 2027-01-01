/** X-402 : couleurs d'un IFC reçu, reprises en matières de la Planche. */
import { describe, expect, it } from "vitest";
import { MATIERES_IFC_MAX, poserMatieresIfc } from "./couleurs-ifc.js";
import { lireIfcComplet } from "./echanges-ifc-lecture.js";
import { importerIfc } from "./echanges-l6.js";
import { estSolide, modeleVide, modifierAnnotations, type Id, type Modele } from "./geometrie-libre.js";
import { SCHEMAS_IFC, exporterIfcStructure, importerIfcStructure, lireIfcStructure } from "./ifc-structure.js";
import { maillagesPlanche } from "./representation.js";

const G = (s: string) => (s + "0".repeat(22)).slice(0, 22);
const SCHEMA = (s: string) => ["FILE_SCHEMA", "(('", s, "'));"].join("");
/** Un mur en deux corps (enduit de 0 à 1 m, vitre de 2 à 3 m), en mètres, puis les lignes données. */
const fichier = (lignes: readonly string[], o: { readonly items?: string; readonly schema?: string; readonly corps?: false } = {}) =>
  ["ISO-10303-21;", "HEADER;", SCHEMA(o.schema ?? "IFC4"), "ENDSEC;", "DATA;",
    `#1=IFCPROJECT('${G("P")}',$,'P',$,$,$,$,(#20),#10);`, "#10=IFCUNITASSIGNMENT((#11));", "#11=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);",
    "#20=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#21,$);", "#21=IFCAXIS2PLACEMENT3D(#22,$,$);", "#22=IFCCARTESIANPOINT((0.,0.,0.));",
    `#100=IFCWALL('${G("W")}',$,'Mur',$,$,#101,#110,$,.NOTDEFINED.);`, "#101=IFCLOCALPLACEMENT($,#21);",
    "#110=IFCPRODUCTDEFINITIONSHAPE($,$,(#120));", `#120=IFCSHAPEREPRESENTATION(#20,'Body','Tessellation',(${o.items ?? "#130,#131"}));`,
    ...(o.corps === false ? [] : [0, 1]).flatMap((k) => [
      `#13${k}=IFCTRIANGULATEDFACESET(#14${k},$,.T.,((1,3,2),(1,4,3),(5,6,7),(5,7,8),(1,2,6),(1,6,5),(2,3,7),(2,7,6),(3,4,8),(3,8,7),(4,1,5),(4,5,8)),$);`,
      `#14${k}=IFCCARTESIANPOINTLIST3D(((${k * 2}.,0.,0.),(${k * 2 + 1}.,0.,0.),(${k * 2 + 1}.,1.,0.),(${k * 2}.,1.,0.),(${k * 2}.,0.,1.),(${k * 2 + 1}.,0.,1.),(${k * 2 + 1}.,1.,1.),(${k * 2}.,1.,1.)));`]),
    ...lignes, "ENDSEC;", "END-ISO-10303-21;", ""].join("\n");
/** Style de surface nommé, à partir de l'identifiant `n`. */
const style = (n: number, nom: string, rgb: string, transparence = "0.", cote = "BOTH") => [
  `#${n}=IFCSURFACESTYLE(${nom},.${cote}.,(#${n + 1}));`, `#${n + 1}=IFCSURFACESTYLERENDERING(#${n + 2},${transparence},$,$,$,$,$,$,.NOTDEFINED.);`, `#${n + 2}=IFCCOLOURRGB($,${rgb});`];
const ENDUIT = style(200, "'Enduit'", "1.,0.2,0."), VERRE = style(210, "'Verre'", "0.6,0.8,1.", "0.75");
const DEUX = [...ENDUIT, ...VERRE, "#230=IFCSTYLEDITEM(#130,(#200),$);", "#231=IFCSTYLEDITEM(#131,(#210),$);"];
const CHOIX = { niveaux: false, trame: false, georef: false, couleurs: true };

/** Matières du modèle et surface peinte de chacune. */
function releve(m: Modele) {
  const mat = m.annotations?.materiaux ?? {};
  const surfaces: Record<string, number> = {};
  for (const x of maillagesPlanche(m, { matieres: true })) x.triangles.forEach((_, k) => {
    if (k % 3) return;
    const p = [0, 1, 2].map((j) => { const i = x.triangles[k + j]! * 3; return x.positions.slice(i, i + 3); });
    const [a, b] = [1, 2].map((j) => p[j]!.map((v, c) => v - p[0]![c]!));
    const n = [a![1]! * b![2]! - a![2]! * b![1]!, a![2]! * b![0]! - a![0]! * b![2]!, a![0]! * b![1]! - a![1]! * b![0]!];
    const id = x.matieres?.[k / 3] ?? null, nom = id === null ? "sans" : mat[id]!.nom;
    surfaces[nom] = Math.round(((surfaces[nom] ?? 0) + Math.hypot(...n) / 2) * 1e6) / 1e6;
  });
  return { surfaces, matieres: Object.values(mat).map(({ id: _id, ...x }) => x) };
}
const importer = (texte: string, m = modeleVide(), choix: typeof CHOIX | Omit<typeof CHOIX, "couleurs"> = CHOIX) => {
  const lecture = lireIfcStructure(texte);
  return { lecture, r: importerIfcStructure(m, lecture, choix, "recu.ifc") };
};

describe("X-402 : lecture des couleurs", () => {
  it("chaque corps garde son style, nom, couleur et transparence ; la surface peinte est celle du corps", () => {
    const { lecture, r } = importer(fichier(DEUX));
    expect(lecture.couleurs).toEqual({ matieres: [{ nom: "Enduit", couleur: "#ff3300" }, { nom: "Verre", couleur: "#99ccff", opacite: 0.25 }], objets: 1, perdues: 0, enTrop: 0, textures: false });
    expect(r.peints).toBe(1);
    expect(releve(r.modele)).toEqual({ surfaces: { Enduit: 6, Verre: 6 }, matieres: [{ nom: "Enduit", couleur: "#ff3300" }, { nom: "Verre", couleur: "#99ccff", opacite: 0.25 }] });
  });

  it("un objet d'une seule couleur la porte lui-même, et reste un solide", () => {
    const { r } = importer(fichier([...ENDUIT, "#230=IFCSTYLEDITEM(#130,(#200),$);"], { items: "#130" }));
    const o = Object.values(r.modele.racine.occurrences)[0]!;
    expect(r.modele.annotations!.materiaux[o.materiau!]!.nom).toBe("Enduit");
    expect(Object.values(r.modele.definitions[o.definition]!.contenu.faces).some((f) => f.materiauRecto)).toBe(false);
    expect(estSolide(r.modele, o.id)).toBe(true);
  });

  it("IFC2X3 : le style passe par une IfcPresentationStyleAssignment", () => {
    const { r } = importer(fichier([...ENDUIT, "#229=IFCPRESENTATIONSTYLEASSIGNMENT((#200));", "#230=IFCSTYLEDITEM(#130,(#229),$);"], { schema: "IFC2X3" }));
    expect(releve(r.modele).surfaces).toEqual({ Enduit: 6, sans: 6 });
  });

  it("IfcIndexedColourMap : une couleur par triangle, nommée par sa valeur ; elle l'emporte sur le style du corps", () => {
    const carte = ["#240=IFCINDEXEDCOLOURMAP(#130,1.,#241,(1,1,2,2,1,1,1,1,1,1,1,1));", "#241=IFCCOLOURRGBLIST(((0.,0.,1.),(1.,1.,0.)));"];
    const { r } = importer(fichier([...ENDUIT, ...carte, "#230=IFCSTYLEDITEM(#130,(#200),$);"], { items: "#130" }));
    expect(releve(r.modele).surfaces).toEqual({ "#0000FF": 5, "#FFFF00": 1 });
  });

  it("deux triangles d'un même plan et de couleurs différentes ne fusionnent pas en une face", () => {
    const carte = ["#240=IFCINDEXEDCOLOURMAP(#130,$,#241,(1,2,1,1,1,1,1,1,1,1,1,1));", "#241=IFCCOLOURRGBLIST(((0.,0.,1.),(1.,1.,0.)));"];
    const { r } = importer(fichier(carte, { items: "#130" }));
    expect(releve(r.modele).surfaces).toEqual({ "#0000FF": 5.5, "#FFFF00": 0.5 });
    expect(estSolide(r.modele, Object.keys(r.modele.racine.occurrences)[0] as Id)).toBe(true);
  });

  const MATERIAU = ["#250=IFCMATERIAL('Brique',$,$);", "#251=IFCMATERIALDEFINITIONREPRESENTATION($,$,(#252),#250);", "#252=IFCSTYLEDREPRESENTATION(#20,'Style','Material',(#253));", "#253=IFCSTYLEDITEM($,(#200),$);", ...style(200, "$", "1.,0.2,0.")];
  const associer = (objet: string, materiau: string) => `#260=IFCRELASSOCIATESMATERIAL('${G("A")}',$,$,$,(${objet}),${materiau});`;
  it("à défaut de style sur la forme, celui du matériau unique, au nom du matériau ; la forme l'emporte", () => {
    expect(releve(importer(fichier([...MATERIAU, associer("#100", "#250")])).r.modele).surfaces).toEqual({ Brique: 12 });
    expect(releve(importer(fichier([...MATERIAU, associer("#100", "#250"), ...VERRE, "#231=IFCSTYLEDITEM(#131,(#210),$);"])).r.modele).surfaces).toEqual({ Brique: 6, Verre: 6 });
  });
  it("le matériau du type vaut pour l'objet ; un matériau à deux couches ne choisit rien", () => {
    const type = [`#270=IFCWALLTYPE('${G("T")}',$,'T',$,$,$,$,$,$,.NOTDEFINED.);`, `#271=IFCRELDEFINESBYTYPE('${G("D")}',$,$,$,(#100),#270);`];
    expect(releve(importer(fichier([...MATERIAU, ...type, associer("#270", "#250")])).r.modele).surfaces).toEqual({ Brique: 12 });
    const couches = (n: number) => [`#280=IFCMATERIALLAYERSET((${Array(n).fill("#281").join(",")}),$,$);`, "#281=IFCMATERIALLAYER(#250,0.1,$,$,$,$,$);"];
    expect(importer(fichier([...MATERIAU, ...couches(1), associer("#100", "#280")])).lecture.couleurs?.objets).toBe(1);
    expect(importer(fichier([...MATERIAU, ...couches(2), associer("#100", "#280")])).lecture.couleurs).toBeUndefined();
  });

  it("rien n'est inventé : couleur hors de 0 à 1, style du verso seul ou fichier sans style", () => {
    expect(importer(fichier([...style(200, "'X'", "1.2,0.,0."), "#230=IFCSTYLEDITEM(#130,(#200),$);"])).lecture.couleurs).toBeUndefined();
    expect(importer(fichier([...style(200, "'X'", "1.,0.,0.", "0.", "NEGATIVE"), "#230=IFCSTYLEDITEM(#130,(#200),$);"])).lecture.couleurs).toBeUndefined();
    const { lecture, r } = importer(fichier([]));
    expect(lecture.couleurs).toBeUndefined();
    expect(r.peints).toBeUndefined();
    expect(r.modele.annotations!.materiaux).toEqual({});
  });
  it("une texture est annoncée, pas reprise", () => {
    expect(importer(fichier(["#290=IFCSURFACESTYLEWITHTEXTURES((#291));"])).lecture.couleurs).toEqual({ matieres: [], objets: 0, perdues: 0, enTrop: 0, textures: true });
  });
  it("au-delà de la limite, les couleurs suivantes sont comptées et leurs triangles restent sans matière", () => {
    // Trois cents pastilles d'un triangle, chacune de sa couleur.
    const n = 300;
    const carte = [
      `#130=IFCTRIANGULATEDFACESET(#140,$,.T.,(${Array.from({ length: n }, (_, k) => `(${k * 3 + 1},${k * 3 + 2},${k * 3 + 3})`).join(",")}),$);`,
      `#140=IFCCARTESIANPOINTLIST3D((${Array.from({ length: n }, (_, k) => `(${k * 2}.,0.,0.),(${k * 2 + 1}.,0.,0.),(${k * 2}.,1.,0.)`).join(",")}));`,
      `#240=IFCINDEXEDCOLOURMAP(#130,$,#241,(${Array.from({ length: n }, (_, k) => k + 1).join(",")}));`,
      `#241=IFCCOLOURRGBLIST((${Array.from({ length: n }, (_, k) => `(${(k % 256) / 255},${Math.floor(k / 256) / 255},0.)`).join(",")}));`];
    const { lecture, r } = importer(fichier(carte, { items: "#130", corps: false }));
    expect(lecture.couleurs).toMatchObject({ objets: 1, enTrop: n - MATIERES_IFC_MAX });
    expect(Object.keys(r.modele.annotations!.materiaux)).toHaveLength(MATIERES_IFC_MAX);
    expect(releve(r.modele).surfaces["sans"]).toBeCloseTo((n - MATIERES_IFC_MAX) / 2, 6);
  });
});

describe("X-402 : import complet du menu (objets rangés par étage)", () => {
  const complet = (texte: string) => importerIfc(modeleVide(), lireIfcComplet(texte), "recu.ifc", "25.12.2026");
  it("les mêmes matières et les mêmes surfaces que l'import structuré ; le rapport les compte", () => {
    const carte = ["#240=IFCINDEXEDCOLOURMAP(#130,$,#241,(1,2,1,1,1,1,1,1,1,1,1,1));", "#241=IFCCOLOURRGBLIST(((0.,0.,1.),(1.,1.,0.)));"];
    for (const [texte, n] of [[fichier(DEUX), 2], [fichier(carte, { items: "#130" }), 2], [fichier([...ENDUIT, "#230=IFCSTYLEDITEM(#130,(#200),$);"], { items: "#130" }), 1]] as const) {
      const r = complet(texte);
      expect(releve(r.modele)).toEqual(releve(importer(texte).r.modele));
      expect(r.rapport.lignes.find((l) => l.cle === "matieres")).toEqual({ cle: "matieres", ecrits: n, omis: null, approches: null, refuses: null });
    }
  });
  it("sans couleur, ni matière ni ligne au rapport", () => {
    const r = complet(fichier([]));
    expect(r.rapport.lignes.some((l) => l.cle === "matieres")).toBe(false);
    expect(r.modele.annotations?.materiaux ?? {}).toEqual({});
  });
});

describe("X-402 : matières posées", () => {
  it("choix non fait : l'import reste celui d'avant, sans matière", () => {
    const { couleurs: _c, ...sans } = CHOIX;
    const { r } = importer(fichier(DEUX), modeleVide(), sans);
    expect(r.modele.annotations!.materiaux).toEqual({});
    expect(releve(r.modele).surfaces).toEqual({ sans: 12 });
  });
  it("une matière identique est reprise ; un nom pris par une autre couleur reçoit un numéro, celle en place ne change pas", () => {
    const depart = modifierAnnotations(modeleVide(), (a) => {
      a.materiaux["m-e" as Id] = { id: "m-e" as Id, nom: "Enduit", couleur: "#FF3300" };
      a.materiaux["m-v" as Id] = { id: "m-v" as Id, nom: "Verre", couleur: "#000000" };
    }).modele;
    const { r } = importer(fichier(DEUX), depart);
    expect(releve(r.modele).matieres).toEqual([{ nom: "Enduit", couleur: "#FF3300" }, { nom: "Verre", couleur: "#000000" }, { nom: "Verre (2)", couleur: "#99ccff", opacite: 0.25 }]);
    const deux = importer(fichier(DEUX), r.modele).r.modele;
    expect(Object.keys(deux.annotations!.materiaux)).toHaveLength(3);
  });
  it("un nom de 80 signes déjà pris garde sa place au numéro", () => {
    const nom = "N".repeat(80), un = poserMatieresIfc(modeleVide(), [{ nom, couleur: "#111111" }]);
    const deux = poserMatieresIfc(un.modele, [{ nom, couleur: "#222222" }]);
    expect(deux.modele.annotations!.materiaux[deux.ids[0]!]!.nom).toBe(`${"N".repeat(76)} (2)`);
  });
  it.each(SCHEMAS_IFC)("aller-retour %s : écrit par la Planche, relu avec les mêmes matières et les mêmes surfaces", (schema) => {
    const avant = importer(fichier(DEUX)).r.modele;
    const x = exporterIfcStructure(avant, { schema, georef: false, nom: "Essai", maintenant: new Date("2026-12-25T18:00:00Z"), reference: null });
    expect(releve(importer(x.contenu).r.modele)).toEqual(releve(avant));
  });
  it("trois allers-retours de suite : mêmes noms, couleurs et transparences, aucune matière en double ni numérotée", () => {
    const depart = importer(fichier(DEUX)).r.modele, attendu = releve(depart);
    const ecrire = (m: Modele) => exporterIfcStructure(m, { schema: "IFC4", georef: false, nom: "Essai", maintenant: new Date("2026-12-25T18:00:00Z"), reference: null }).contenu;
    let neuf = depart, cumule = depart;
    for (let tour = 0; tour < 3; tour++) {
      const contenu = ecrire(neuf);
      neuf = importer(contenu).r.modele;
      expect(releve(neuf)).toEqual(attendu);
      // Relu dans la Planche qui l'a écrit : les matières en place servent, aucune ne s'ajoute.
      cumule = importer(contenu, cumule).r.modele;
      expect(releve(cumule).matieres).toEqual(attendu.matieres);
    }
  });
});
