import { describe, expect, it } from "vitest";
import { admettreToitsQ14, JEU_TOITURE_Q14, NON_EVALUE_Q14, type ToitAdmisQ14 } from "./q14-toit.js";

/**
 * Fichiers STEP synthétiques (pas P.118) : la forme d'écriture de l'Atelier (IfcRoof → IfcRelAggregates → IfcSlab,
 * identifiant dans `Fadi_Identite`) ; le témoin P.118 réel est joué côté API, sur l'export du corpus versionné.
 */
const G = (n: number) => `${String(n).padStart(4, "0")}${"A".repeat(18)}`; // GlobalId de 22 caractères, synthétique.

interface Toit {
  readonly n: number;
  readonly id?: string | null;
  readonly anneau?: boolean;
  readonly relation?: boolean;
  readonly pan?: "IFCSLAB" | "IFCBEAM";
  readonly etages?: number[];
  readonly gidPan?: string;
  readonly idToiture?: string;
}

function fichier(toits: readonly Toit[]): string {
  const l: string[] = [];
  const etages = [1, 2];
  l.push(`#1=IFCBUILDINGSTOREY('${G(9001)}',$,'R+3',$,$,$,$,$,.ELEMENT.,13.2);`);
  l.push(`#2=IFCBUILDINGSTOREY('${G(9002)}',$,'R+4',$,$,$,$,$,.ELEMENT.,16.4);`);
  l.push("#3=IFCDIRECTION((0.,0.,1.));");
  const contenus = new Map<number, number[]>(etages.map((e) => [e, []]));
  for (const t of toits) {
    const b = t.n * 100;
    l.push(`#${b + 1}=IFCCARTESIANPOINT((0.,0.));`, `#${b + 2}=IFCCARTESIANPOINT((4.,0.));`, `#${b + 3}=IFCCARTESIANPOINT((4.,3.));`);
    l.push(`#${b + 4}=IFCPOLYLINE((#${b + 1},#${b + 2},#${b + 3},#${b + 1}));`);
    l.push(t.anneau
      ? `#${b + 5}=IFCARBITRARYPROFILEDEFWITHVOIDS(.AREA.,$,#${b + 4},(#${b + 4}));`
      : `#${b + 5}=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#${b + 4});`);
    l.push(`#${b + 6}=IFCEXTRUDEDAREASOLID(#${b + 5},$,#3,0.25);`);
    l.push(`#${b + 7}=IFCSHAPEREPRESENTATION($,'Body','SweptSolid',(#${b + 6}));`);
    l.push(`#${b + 8}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${b + 7}));`);
    l.push(`#${b + 9}=${t.pan ?? "IFCSLAB"}('${t.gidPan ?? G(b + 9)}',$,'Pan',$,$,$,#${b + 8},$,.ROOF.);`);
    l.push(`#${b + 10}=IFCROOF('${G(b + 10)}',$,'Toit ${t.n}',$,$,$,$,$,.FLAT_ROOF.);`);
    if (t.relation !== false) l.push(`#${b + 11}=IFCRELAGGREGATES('${G(b + 11)}',$,$,$,#${b + 10},(#${b + 9}));`);
    if (t.id !== null) {
      l.push(`#${b + 12}=IFCPROPERTYSINGLEVALUE('Identifiant',$,IFCIDENTIFIER('${t.id ?? `T-${t.n}`}'),$);`);
      l.push(`#${b + 13}=IFCPROPERTYSET('${G(b + 13)}',$,'Fadi_Identite',$,(#${b + 12}));`);
      l.push(`#${b + 14}=IFCRELDEFINESBYPROPERTIES('${G(b + 14)}',$,$,$,(#${b + 10}),#${b + 13});`);
    }
    if (t.idToiture !== undefined) {
      l.push(`#${b + 15}=IFCPROPERTYSINGLEVALUE('Identifiant',$,IFCIDENTIFIER('${t.idToiture}'),$);`);
      l.push(`#${b + 16}=IFCPROPERTYSET('${G(b + 16)}',$,'${JEU_TOITURE_Q14}',$,(#${b + 15}));`);
      l.push(`#${b + 17}=IFCRELDEFINESBYPROPERTIES('${G(b + 17)}',$,$,$,(#${b + 10}),#${b + 16});`);
    }
    for (const e of t.etages ?? [1]) contenus.get(e)!.push(b + 10);
  }
  for (const [e, ps] of contenus) if (ps.length) l.push(`#${8000 + e}=IFCRELCONTAINEDINSPATIALSTRUCTURE('${G(8000 + e)}',$,$,$,(${ps.map((p) => `#${p}`).join(",")}),#${e});`);
  return ["ISO-10303-21;", "HEADER;", "FILE_SCHEMA(('IFC4X3_ADD2'));", "ENDSEC;", "DATA;", ...l, "ENDSEC;", "END-ISO-10303-21;"].join("\n");
}

const admis = (contenu: string) => {
  const r = admettreToitsQ14(contenu);
  if (!r.ok) throw new Error(r.erreur);
  return r.toits;
};

describe("Q14a · admission des toits IFC", () => {
  it("deux toits distincts : identité, relation, pans et niveau par les relations IFC ; valeurs non prouvées « non évaluées »", () => {
    const [dalle, acrotere] = admis(fichier([{ n: 1, id: "EX-roof" }, { n: 2, id: "EX-parapet", anneau: true }]));
    expect(dalle).toMatchObject({
      etat: "admis", idMetier: "EX-roof", globalId: G(110), typeIfc: "FLAT_ROOF",
      composition: { forme: "decomposee", relation: G(111), pans: [{ globalId: G(109), anneau: false }] },
      niveau: { globalId: G(9001), nom: "R+3", altitude: 13.2 },
      type: NON_EVALUE_Q14, pente: NON_EVALUE_Q14, epaisseur: NON_EVALUE_Q14, occurrence: null,
      promotion: { etat: "refusee", motif: "epaisseur-non-prouvee" },
    });
    expect(acrotere).toMatchObject({ etat: "admis", idMetier: "EX-parapet", promotion: { etat: "refusee", motif: "anneau-non-representable" } });
    // Le corps extrudé (0,25 m) n'est jamais lu comme épaisseur de couverture.
    expect((dalle as ToitAdmisQ14).epaisseur).toBe(NON_EVALUE_Q14);
  });

  it("refuse sans relation attestée, avec un pan qui n'est pas une dalle, ou sans identifiant métier", () => {
    const t = admis(fichier([{ n: 1, relation: false }, { n: 2, pan: "IFCBEAM" }, { n: 3, id: null }]));
    expect(t.map((x) => x.etat === "refuse" && x.motif)).toEqual(["relation-absente", "pan-non-dalle", "identifiant-absent"]);
  });

  it("identifiant métier recyclé : les deux toits sont refusés ; GlobalId en collision : refusé", () => {
    expect(admis(fichier([{ n: 1, id: "X" }, { n: 2, id: "X" }])).map((x) => x.etat === "refuse" && x.motif)).toEqual(["identifiant-double", "identifiant-double"]);
    expect(admis(fichier([{ n: 1, gidPan: G(9001) }]))[0]).toMatchObject({ etat: "refuse", motif: "globalid-double" });
  });

  it("Fadi_Identite et le jeu toiture portent deux identifiants différents : refusé, aucun des deux retenu en silence", () => {
    expect(admis(fichier([{ n: 1, id: "EX-A", idToiture: "EX-B" }]))[0]).toMatchObject({ etat: "refuse", motif: "identifiant-double", idMetier: "EX-A" });
    expect(admis(fichier([{ n: 1, id: "EX-A", idToiture: "EX-A" }]))[0]).toMatchObject({ etat: "admis", idMetier: "EX-A" });
  });

  it("niveau absent ou contradictoire (deux étages) : refusé, jamais deviné par l'altitude", () => {
    expect(admis(fichier([{ n: 1, etages: [] }]))[0]).toMatchObject({ etat: "refuse", motif: "niveau-absent" });
    expect(admis(fichier([{ n: 1, etages: [1, 2] }]))[0]).toMatchObject({ etat: "refuse", motif: "niveau-multiple" });
  });

  it("un fichier illisible est refusé en entier", () => {
    expect(admettreToitsQ14("pas un IFC")).toMatchObject({ ok: false });
  });
});
