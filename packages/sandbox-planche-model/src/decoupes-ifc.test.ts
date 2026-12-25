/** (LOD-V) Trous et ouvertures d'un IFC reçu, sans moteur booléen : trous suivis, reste annoncé objet par objet. */
import { describe, expect, it } from "vitest";
import { modeleVide } from "./geometrie-libre.js";
import { BornesLectureIfc, repartirOuvertures, SOMMETS_FACE_IFC, trianglesFaceIfc, volumeSigne } from "./decoupes-ifc.js";
import { lireIfcComplet } from "./echanges-ifc-lecture.js";
import { controlerAvantEmissionIfc, importerIfcStructure, lireIfcStructure, rubriqueBim } from "./ifc-structure.js";
import { metre } from "./metres.js";

const GUID = (n: number) => `0V00000000000000000${String(n).padStart(3, "0")}`;
const polyligne = (id: number, points: readonly (readonly [number, number])[]) =>
  `${points.map(([x, y], i) => `#${id + 1 + i}=IFCCARTESIANPOINT((${x.toFixed(4)},${y.toFixed(4)}));`).join("\n")}\n#${id}=IFCPOLYLINE((${[...points.map((_, i) => `#${id + 1 + i}`), `#${id + 1}`].join(",")}));`;
const rect = (x: number, y: number, l: number, p: number): [number, number][] => [[x, y], [x + l, y], [x + l, y + p], [x, y + p]];
const TETE = `ISO-10303-21;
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
#11=IFCDIRECTION((0.,0.,-1.));
`;
const fichier = (corps: string) => `${TETE}${corps}\nENDSEC;\nEND-ISO-10303-21;\n`;
const forme = (id: number, item: number) => `#${id}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${id + 1}));\n#${id + 1}=IFCSHAPEREPRESENTATION(#5,'Body','SweptSolid',(#${item}));`;
/** Dalle 10 × 8 × 0,2 m et ses trous. */
const dalle = (trous: readonly (readonly (readonly [number, number])[])[], sens = 10) => fichier([
  polyligne(100, rect(0, 0, 10, 8)),
  ...trous.map((t, i) => polyligne(200 + 50 * i, t)),
  trous.length ? `#20=IFCARBITRARYPROFILEDEFWITHVOIDS(.AREA.,$,#100,(${trous.map((_, i) => `#${200 + 50 * i}`).join(",")}));` : "#20=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#100);",
  `#21=IFCEXTRUDEDAREASOLID(#20,#4,#${sens},0.2);`,
  forme(22, 21),
  `#30=IFCSLAB('${GUID(1)}',$,'Dalle',$,$,#9,#22,$,.FLOOR.);`,
].join("\n"));
/** Mur 4 × 0,2 × 3 m avec une ouverture, écrite avec ou sans forme. */
const mur = (ouverture: "sans-forme" | "avec-forme") => fichier([
  polyligne(100, rect(0, 0, 4, 0.2)), "#20=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#100);", "#21=IFCEXTRUDEDAREASOLID(#20,#4,#10,3.);", forme(22, 21),
  `#30=IFCWALL('${GUID(1)}',$,'Mur A',$,$,#9,#22,$,.NOTDEFINED.);`,
  polyligne(200, rect(1, 0, 1, 0.2)), "#40=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#200);", "#41=IFCEXTRUDEDAREASOLID(#40,#4,#10,2.);", forme(42, 41),
  `#50=IFCOPENINGELEMENT('${GUID(2)}',$,'Vide',$,$,#9,${ouverture === "avec-forme" ? "#42" : "$"},$,.OPENING.);`,
  `#51=IFCRELVOIDSELEMENT('${GUID(3)}',$,$,$,#30,#50);`,
].join("\n"));
const lu = (texte: string) => lireIfcStructure(texte);
const importer = (texte: string) => importerIfcStructure(modeleVide(), lu(texte), { niveaux: false, trame: false, georef: false }, "recu.ifc").modele;

describe("(LOD-V) trous d'un profil ou d'une face", () => {
  it("la trémie d'une dalle extrudée est percée des deux côtés : volume net", () => {
    const l = lu(dalle([rect(2, 2, 3, 2)]));
    expect(volumeSigne(l.objets[0]!)).toBeCloseTo((80 - 6) * 0.2, 9);
    expect(l.decoupesFaites).toBe(1);
    expect(l.decoupesNonFaites).toBeUndefined();
    expect(l.objets[0]!.decoupesNonFaites).toBeUndefined();
  });

  it("une extrusion descendante garde ses faces vers l'extérieur", () => {
    expect(volumeSigne(lu(dalle([rect(2, 2, 3, 2)], 11)).objets[0]!)).toBeCloseTo((80 - 6) * 0.2, 9);
  });

  it("quatre trous rapprochés, dont un en croix, sont tous percés", () => {
    // Cas de P.118 : deux trous alignés avec les redans d'un troisième ; les ponts de triangulation se croisaient.
    const croix: [number, number][] = [[4, 1], [6, 1], [6, 2], [7, 2], [7, 4], [6, 4], [6, 5], [4, 5], [4, 4], [3, 4], [3, 2], [4, 2]];
    const l = lu(dalle([rect(1, 1, 1.5, 1), croix, rect(1, 3, 1.5, 1), rect(8, 1, 1, 6)]));
    expect(volumeSigne(l.objets[0]!)).toBeCloseTo((80 - 1.5 - 12 - 1.5 - 6) * 0.2, 9);
    expect(l.decoupesFaites).toBe(4);
  });

  it("deux trous superposés ne sont pas devinés : corps plein, annoncé, volume non évalué", () => {
    const l = lu(dalle([rect(2, 2, 3, 2), rect(4, 3, 3, 2)]));
    expect(volumeSigne(l.objets[0]!)).toBeCloseTo(16, 9);
    expect(l.decoupesNonFaites).toEqual([{ globalId: GUID(1), classe: "IfcSlab", nom: "Dalle", motif: "contour-illisible", nombre: 2 }]);
    const m = importer(dalle([rect(2, 2, 3, 2), rect(4, 3, 3, 2)]));
    expect(metre(m, { portee: "tout" }).lignes.map((x) => x.volume)).toEqual([null]);
  });

  it("une face qui porte un trou est percée, un trou hors de la face est refusé", () => {
    const carre = (x: number, c: number) => [[x, x, 0], [x + c, x, 0], [x + c, x + c, 0], [x, x + c, 0]];
    expect(trianglesFaceIfc(carre(0, 10), [carre(2, 1), carre(5, 2)])).not.toBeNull();
    expect(trianglesFaceIfc(carre(0, 10), [carre(20, 1)])).toBeNull();
  });
});

describe("(LOD-V) ouvertures sans moteur ou sans forme", () => {
  it.each([["avec-forme", "moteur-absent"], ["sans-forme", "ouverture-sans-forme"]] as const)("ouverture %s : %s, objet marqué et volume non évalué", (ouverture, motif) => {
    const l = lu(mur(ouverture));
    expect(l.decoupesNonFaites).toEqual([{ globalId: GUID(1), classe: "IfcWall", nom: "Mur A", motif, nombre: 1 }]);
    const m = importer(mur(ouverture));
    const [occ] = Object.values(m.racine.occurrences);
    expect(occ!.ifc).toEqual({ classe: "IfcWall", globalId: GUID(1), decoupesNonFaites: 1 });
    expect(metre(m, { portee: "tout" }).lignes[0]!.volume).toBeNull();
    expect(rubriqueBim(m, occ!.id)!.videsNonPerces).toBe(1);
    expect(controlerAvantEmissionIfc(m, { schema: "IFC4", georef: false, reference: null }).find((c) => c.cle === "vides-non-perces")).toMatchObject({ niveau: "attention", nombre: 1, noms: "Mur A" });
  });

  it("une découpe booléenne d'un autre logiciel est annoncée sur l'objet", () => {
    const t = mur("sans-forme").replace("(#21));", "(#60));").replace("#51=IFCRELVOIDSELEMENT", "#60=IFCBOOLEANCLIPPINGRESULT(.DIFFERENCE.,#21,#41);\n#52=IFCRELVOIDSELEMENT").replace(",#30,#50);", ",$,#50);");
    expect(lu(t).decoupesNonFaites).toEqual([{ globalId: GUID(1), classe: "IfcWall", nom: "Mur A", motif: "operation-non-calculee", nombre: 1 }]);
  });

  it("un profil en courbes non suivies n'est plus perdu sans le dire", () => {
    const l = lu(dalle([]).replace("(.AREA.,$,#100)", "(.AREA.,$,#70)").replace("#21=", "#70=IFCCIRCLE(#4,1.);\n#21="));
    expect(l.objets).toHaveLength(0);
    expect(l.nonLus).toEqual({ IfcSlab: 1 });
  });

  it("un contour en segments droits bout à bout (IfcCompositeCurve) est lu", () => {
    const l = lu(dalle([]).replace("(.AREA.,$,#100)", "(.AREA.,$,#70)").replace("#21=", "#70=IFCCOMPOSITECURVE((#71,#72),.F.);\n#71=IFCCOMPOSITECURVESEGMENT(.CONTINUOUS.,.T.,#73);\n#72=IFCCOMPOSITECURVESEGMENT(.CONTINUOUS.,.F.,#74);\n#73=IFCPOLYLINE((#101,#102,#103));\n#74=IFCPOLYLINE((#101,#104,#103));\n#21="));
    expect(volumeSigne(l.objets[0]!)).toBeCloseTo(16, 9);
  });
});

describe("(LOD-V) lecture complète : profils", () => {
  it.each([["montante", 10], ["descendante", 11]] as const)("extrusion %s d'une dalle à trémie : volume net positif", (_nom, sens) => {
    const [o] = lireIfcComplet(dalle([rect(2, 2, 3, 2)], sens)).objets;
    const v = volumeSigne({ positions: o!.triangles.flatMap((t) => t.flatMap((q) => [q.x, q.y, q.z])), triangles: o!.triangles.flatMap((_, i) => [3 * i, 3 * i + 1, 3 * i + 2]) });
    expect(v).toBeCloseTo((80 - 6) * 0.2, 9);
  });

  it("un trou dont la courbe n'est pas lue est annoncé", () => {
    const t = dalle([rect(2, 2, 3, 2)]).replace(",(#200));", ",(#70));\n#70=IFCELLIPSE(#4,1.,0.5);");
    expect(lireIfcComplet(t).decoupesNonFaites).toEqual([{ globalId: GUID(1), classe: "IfcSlab", nom: "Dalle", motif: "contour-illisible", nombre: 1 }]);
    expect(lu(t).decoupesNonFaites).toEqual([{ globalId: GUID(1), classe: "IfcSlab", nom: "Dalle", motif: "contour-illisible", nombre: 1 }]);
  });
});

describe("(LOD-V) bornes de lecture", { timeout: 60_000 }, () => {
  /** Garde contre un blocage seulement, large pour une machine chargée : les bornes se vérifient par les comptes. */
  const vite = <T>(f: () => T): T => {
    const debut = performance.now(), r = f();
    expect(performance.now() - debut).toBeLessThan(20_000);
    return r;
  };
  /** Mur en parties : chaque partie d'un rang appartient à toutes celles du rang précédent. */
  const partiesCroisees = (rangs: number, k: number) => {
    const num = (r: number, i: number) => (r === 0 ? "#30" : `#${1000 + 10 * r + i}`);
    const lignes: string[] = [];
    for (let r = 1; r <= rangs; r++) {
      for (let i = 0; i < k; i++) lignes.push(`${num(r, i)}=IFCBUILDINGELEMENTPART('${GUID(100 + 10 * r + i)}',$,'P',$,$,#9,${r === rangs ? "#22" : "$"},$,$);`);
      for (let i = 0; i < (r === 1 ? 1 : k); i++) lignes.push(`#${3000 + 10 * r + i}=IFCRELAGGREGATES('${GUID(500 + 10 * r + i)}',$,$,$,${num(r - 1, i)},(${Array.from({ length: k }, (_, j) => num(r, j)).join(",")}));`);
    }
    // Le mur n'a pas de corps : ses parties reçoivent son ouverture.
    return mur("avec-forme").replace("$,$,#9,#22,$,.NOTDEFINED.", "$,$,#9,$,$,.NOTDEFINED.").replace(/\nENDSEC;\nEND-ISO/, `\n${lignes.join("\n")}\nENDSEC;\nEND-ISO`);
  };
  it("parties qui appartiennent à plusieurs parents : chaque parent n'est vu qu'une fois, le vide reste annoncé", () => {
    const texte = partiesCroisees(16, 4);
    expect(texte.length).toBeLessThan(16_000);
    const l = vite(() => lu(texte));
    expect(l.objets.filter((o) => o.decoupesNonFaites)).not.toHaveLength(0);
    expect(vite(() => lireIfcComplet(texte)).decoupesNonFaites).not.toHaveLength(0);
  });

  /** Objet répété dont chaque rang reprend k fois le suivant. */
  const repetes = (rangs: number, k: number, boucle = false) => fichier([
    polyligne(100, rect(0, 0, 1, 1)), "#20=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#100);", "#21=IFCEXTRUDEDAREASOLID(#20,#4,#10,1.);",
    "#60=IFCCARTESIANTRANSFORMATIONOPERATOR3D($,$,#3,1.,$);",
    ...Array.from({ length: rangs }, (_, r) => {
      const suivant = r === rangs - 1 ? (boucle ? "#400" : "#21") : `#${400 + 10 * (r + 1)}`;
      return `#${400 + 10 * r}=IFCMAPPEDITEM(#${401 + 10 * r},#60);\n#${401 + 10 * r}=IFCREPRESENTATIONMAP(#4,#${402 + 10 * r});\n#${402 + 10 * r}=IFCSHAPEREPRESENTATION(#5,'Body','MappedRepresentation',(${Array(k).fill(suivant).join(",")}));`;
    }),
    forme(22, 400), `#30=IFCSLAB('${GUID(1)}',$,'Dalle',$,$,#9,#22,$,.FLOOR.);`,
  ].join("\n"));
  it("objets répétés imbriqués : lus tels quels au premier rang, arrêtés et dits au-delà des bornes", () => {
    expect(volumeSigne(lu(repetes(2, 3)).objets[0]!)).toBeCloseTo(9, 9);
    for (const texte of [repetes(8, 12), repetes(2, 8, true)]) {
      const l = vite(() => lu(texte));
      expect([l.partiels["IfcSlab"], l.nonLus["IfcSlab"]]).toContain(1);
      expect(vite(() => lireIfcComplet(texte)).objets[0]!.nonLues).not.toHaveLength(0);
    }
  });

  it("répétitions qui se croisent (R × R, puis sous un même produit) : la liste s'arrête à la borne et l'objet le dit", () => {
    for (const texte of [repetes(3, 1200), repetes(2, 1200)]) {
      expect(texte.length).toBeLessThan(160_000);
      const l = vite(() => lu(texte));
      expect([l.partiels["IfcSlab"], l.nonLus["IfcSlab"]]).toContain(1);
      const complet = vite(() => lireIfcComplet(texte)).objets[0]!;
      expect(complet.nonLues.length).toBeGreaterThan(0);
      expect(complet.nonLues.length).toBeLessThan(5_000);
    }
  });
  it("forme citée aux rangs 0 et 1, face et liste de points partagées : comptées, coupées à la borne ; en dessous, rien ne manque", () => {
    const n = 1000, bande = `#40=IFCCARTESIANPOINTLIST3D((${Array.from({ length: n + 2 }, (_, i) => `(${i}.,${i % 2}.,${i % 3}.)`).join(",")}));\n#21=IFCTRIANGULATEDFACESET(#40,$,.F.,(${Array.from({ length: n }, (_, i) => `(${i + 1},${i + 2},${i + 3})`).join(",")}),$);`;
    const cite = (k: number, murs: number) => fichier([bande, forme(22, 21).replace("(#21)", `(${Array(k).fill("#21").join(",")})`),
      ...Array.from({ length: murs }, (_, i) => `#${1000 + i}=IFCSLAB('${GUID(i + 1)}',$,'D',$,$,#9,#22,$,.FLOOR.);`)].join("\n"));
    const entier = lu(cite(20, 5));
    expect([entier.objets.map((o) => o.triangles.length / 3), entier.partiels]).toEqual([Array(5).fill(20 * n), {}]);
    const complet = lireIfcComplet(cite(20, 5));
    expect(complet.objets.map((o) => [o.triangles.length, o.nonLues.length])).toEqual(Array(5).fill([20 * n, 0]));
    const trop = cite(1000, 4), l = vite(() => lu(trop)), c = vite(() => lireIfcComplet(trop));
    for (const total of [l.objets.reduce((t, o) => t + o.triangles.length / 3, 0), c.objets.reduce((t, o) => t + o.triangles.length, 0)]) {
      expect(total).toBeGreaterThan(1_000_000);
      expect(total).toBeLessThan(2_100_000);
    }
    expect((l.partiels["IfcSlab"] ?? 0) + (l.nonLus["IfcSlab"] ?? 0)).toBeGreaterThan(0);
    // Beaucoup de produits sur la même forme : une fois la borne atteinte, chacun est refusé sans relire la liste.
    vite(() => lu(cite(1000, 900)));
  });
  it("faces répétées dans une même coque : coupées à la borne", () => {
    const k = 4000, texte = fichier([...Array.from({ length: k }, (_, i) => `#${10000 + i}=IFCCARTESIANPOINT((${(10 * Math.cos((2 * Math.PI * i) / k)).toFixed(4)},${(10 * Math.sin((2 * Math.PI * i) / k)).toFixed(4)},0.));`),
      `#50=IFCPOLYLOOP((${Array.from({ length: k }, (_, i) => `#${10000 + i}`).join(",")}));`, "#51=IFCFACEOUTERBOUND(#50,.T.);", "#52=IFCFACE((#51));", `#53=IFCCLOSEDSHELL((${Array(k).fill("#52").join(",")}));`,
      "#54=IFCFACETEDBREP(#53);", forme(22, 54), `#30=IFCSLAB('${GUID(1)}',$,'Dalle',$,$,#9,#22,$,.FLOOR.);`].join("\n"));
    const l = vite(() => lu(texte));
    expect(l.partiels["IfcSlab"]).toBe(1);
    expect(l.objets[0]!.triangles.length / 3).toBeLessThan(2_100_000);
  });

  it("une courbe composée qui se contient elle-même n'est pas lue, sans blocage", () => {
    const texte = dalle([]).replace("#20=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#100);",
      `#20=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#80);\n#80=IFCCOMPOSITECURVE((${Array(20).fill("#81").join(",")}),.F.);\n#81=IFCCOMPOSITECURVESEGMENT(.CONTINUOUS.,.T.,#80);`);
    const l = vite(() => lu(texte));
    expect(l.objets.reduce((n, o) => n + o.triangles.length, 0)).toBe(0);
  });

  it("temps des découpes écoulé : corps plein, avis « limite atteinte », volume non évalué ; le même fichier sans limite est percé", () => {
    const horloge = () => { let t = 0; return () => (t += 6000); };
    const texte = dalle([rect(2, 2, 3, 2)]).replace("ENDSEC;\nEND-ISO", `#31=IFCSLAB('${GUID(2)}',$,'Dalle 2',$,$,#9,#22,$,.FLOOR.);\nENDSEC;\nEND-ISO`);
    const l = lireIfcStructure(texte, { bornes: new BornesLectureIfc(5_000, horloge()) });
    const refus = l.decoupesNonFaites ?? [];
    expect(refus.length).toBeGreaterThan(0);
    expect(new Set(refus.map((x) => x.motif))).toEqual(new Set(["limite-atteinte"]));
    expect(lireIfcComplet(texte, { bornes: new BornesLectureIfc(0, horloge()) }).decoupesNonFaites[0]!.motif).toBe("limite-atteinte");
    expect(lu(texte).decoupesNonFaites).toBeUndefined();
  });

  it("une face au-delà du plafond de sommets n'est pas découpée", () => {
    expect(SOMMETS_FACE_IFC).toBe(10_000);
    const n = 10_000, cercle = Array.from({ length: n }, (_, i) => [10 * Math.cos((2 * Math.PI * i) / n), 10 * Math.sin((2 * Math.PI * i) / n), 0]);
    expect(vite(() => trianglesFaceIfc(cercle, [[[0, 0, 0], [0, 1, 0], [1, 1, 0]]]))).toBeNull();
  });
});

describe("(LOD-V) ouvertures d'un ensemble réparties sur ses parties", () => {
  /** Répartition écrite sans se soucier du temps : chaque partie remonte tous ses ensembles. */
  const naive = (percements: readonly (readonly [number, number])[], parties: ReadonlyMap<number, readonly number[]>, aUnCorps: (id: number) => boolean) => (id: number) => {
    const propres = percements.filter(([h]) => h === id).map(([, v]) => v), vus = new Set([id]);
    for (const x of vus) for (const [p, enfants] of parties) if (enfants.includes(x)) vus.add(p);
    vus.delete(id);
    const recues = percements.filter(([h, v]) => vus.has(h) && !aUnCorps(h) && !propres.includes(v)).map(([, v]) => v);
    return { propres: [...new Set(propres)].sort(), recues: [...new Set(recues)].sort() };
  };
  it("même répartition qu'une remontée complète, sur des liens quelconques, boucles comprises", () => {
    let graine = 7;
    const hasard = (n: number) => (graine = (graine * 1103515245 + 12345) % 2147483648) % n;
    for (let essai = 0; essai < 200; essai++) {
      const parties = new Map<number, number[]>();
      for (let k = 0; k < 14; k++) { const p = hasard(9), e = hasard(9); parties.set(p, [...(parties.get(p) ?? []), e]); }
      const percements = Array.from({ length: 6 }, () => [hasard(9), 100 + hasard(5)] as const), corps = (id: number) => id % 3 === 0;
      const vite = repartirOuvertures(percements, parties, corps), lente = naive(percements, parties, corps);
      for (let id = 0; id < 9; id++) { const r = vite(id); expect({ propres: [...r.propres].sort(), recues: [...r.recues].sort() }).toEqual(lente(id)); }
    }
  });
  it("longue suite d'ensembles et un seul vide : le temps suit la taille du fichier", () => {
    const n = 60_000, parties = new Map(Array.from({ length: n }, (_, i) => [i, [i + 1]] as const));
    const debut = performance.now(), r = repartirOuvertures([[0, -1]], parties, () => false);
    for (let i = 1; i <= n; i++) expect(r(i).recues.length === 1 || i).toBe(true);
    expect(performance.now() - debut).toBeLessThan(20_000);
  });
  it("trop de remontées : les parties restantes le disent, aucune ouverture ne disparaît en silence", () => {
    const n = 100, parties = new Map(Array.from({ length: n }, (_, i) => [i, [i + 1]] as const));
    const r = repartirOuvertures(Array.from({ length: n }, (_, i) => [i, 1000 + i] as const), parties, () => false, 300);
    for (let i = 1; i <= n; i++) expect(r(i).recues.length === i || r(i).incomplet, String(i)).toBe(true);
    expect(r(n).incomplet).toBe(true);
  });
});

describe("(LOD-V) un vide non percé se dit aussi sans identifiant et sur les copies", () => {
  it("objet sans GlobalId valide : volume non évalué, rubrique et contrôle d'export le nomment", () => {
    const m = importer(mur("sans-forme").replace(`#30=IFCWALL('${GUID(1)}'`, "#30=IFCWALL('trop court'"));
    const id = Object.keys(m.racine.occurrences)[0]!;
    expect(m.racine.occurrences[id]!.ifc).toBeUndefined();
    expect(metre(m, { portee: "tout" }).lignes[0]!.volume).toBeNull();
    expect(rubriqueBim(m, id)!.videsNonPerces).toBe(1);
    expect(controlerAvantEmissionIfc(m, { schema: "IFC4", georef: false, reference: null }).some((x) => x.cle === "vides-non-perces")).toBe(true);
  });
  it("copie d'un mur non percé, sans son identité IFC : même avis", () => {
    const m = importer(mur("sans-forme")), id = Object.keys(m.racine.occurrences).find((x) => m.racine.occurrences[x]!.ifc?.decoupesNonFaites)!;
    const { ifc: _i, ...copie } = m.racine.occurrences[id]!;
    const r = { ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, copie: { ...copie, id: "copie" } } } };
    expect(rubriqueBim(r, "copie")!.videsNonPerces).toBe(1);
  });
});
