import { describe, expect, it } from "vitest";
import type { ReleveEscaliersP118 } from "./escaliers-p118.js";
import { qualifierEscaliersIfc, releverPaliersP118, type DemandeEscaliersIfc } from "./qualification-escaliers-ifc.js";

const G = { esc: "0aaaaaaaaaaaaaaaaaaaaa", vol: "0bbbbbbbbbbbbbbbbbbbbb", pal: "0ccccccccccccccccccccc", etage: "0ddddddddddddddddddddd" };

/** Fichier STEP minimal écrit à la main : un escalier agrégeant une volée et un palier IfcSlab LANDING. */
function step(o: { decompose?: boolean; landing?: boolean; elevation?: number; unite?: string } = {}) {
  const { decompose = true, landing = true, elevation = 0, unite = ".METRE." } = o;
  return `ISO-10303-21;
HEADER;
FILE_DESCRIPTION((''),'2;1');
FILE_NAME('t.ifc','2026-12-22T00:00:00',(''),(''),'','','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,$,${unite});
#2=IFCUNITASSIGNMENT((#1));
#3=IFCPROJECT('0eeeeeeeeeeeeeeeeeeeee',$,'p',$,$,$,$,(),#2);
#4=IFCBUILDINGSTOREY('${G.etage}',$,'rdc',$,$,$,$,$,.ELEMENT.,${elevation.toFixed(1)});
#10=IFCSHAPEREPRESENTATION($,'Body','Tessellation',(#11));
#11=IFCCARTESIANPOINT((0.,0.,0.));
#12=IFCPRODUCTDEFINITIONSHAPE($,$,(#10));
#20=IFCSTAIR('${G.esc}',$,'A',$,$,$,#12,$,.NOTDEFINED.);
#21=IFCSTAIRFLIGHT('${G.vol}',$,'V',$,$,$,#12,$,$,$,$,$,.NOTDEFINED.);
#22=IFCSLAB('${G.pal}',$,'P',$,$,$,#12,$,${landing ? ".LANDING." : ".FLOOR."});
${decompose ? `#30=IFCRELAGGREGATES('0fffffffffffffffffffff',$,$,$,#20,(#21,#22));\n` : ""}#31=IFCRELCONTAINEDINSPATIALSTRUCTURE('0ggggggggggggggggggggg',$,$,$,(#20,#22),#4);
ENDSEC;
END-ISO-10303-21;
`;
}

const releve: ReleveEscaliersP118 = {
  source: { nativeId: "n", version: "v", bloc: "b" }, motifs: [],
  liaisons: [{ groupe: "A", depart: "rdc", arrivee: "r1", altitudeDepart: 0, altitudeArrivee: 3, volees: ["V1"], contremarches: 18, paliers: [1] }],
  entrees: [
    { id: "V1", niveau: "rdc", statut: "documentée", motifs: [] },
    { id: "REF", niveau: "rdc", statut: "référence de plan", motifs: [] },
  ] as unknown as ReleveEscaliersP118["entrees"],
};
const paliers = [{ id: "P1", niveau: "rdc", revision: "r", sommets: 4, coteHaute: 1.5, statut: "documenté" as const, motifs: [] }];
const demande = (contenu: string, plus: Partial<DemandeEscaliersIfc> = {}): DemandeEscaliersIfc => ({
  piece: "t", version: "v", schema: "IFC4", releve, paliers, contenu, altitudes: { rdc: 0 },
  attendus: [{ sourceId: "V1", globalId: G.esc }, { sourceId: "P1", globalId: G.pal }, { sourceId: "REF", globalId: "0hhhhhhhhhhhhhhhhhhhhh" }], ...plus,
});

describe("LOD-P9 · releverPaliersP118", () => {
  const doc = (path: Record<string, unknown>) => ({ domains: { floorDesign: { levels: { rdc: { id: "rdc", paths: [path, { id: "autre" }] } } } } });
  const ok = { id: "P1", stairLanding: true, designRevision: "r1", closed: true, points: [[0, 0], [1, 0], [1, 1], [0, 1]], baseOffset: 1.2, height: 0.2 };

  it("relève niveau, révision, contour et cote haute ; ignore les tracés non marqués", () => {
    const r = releverPaliersP118(doc(ok));
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ id: "P1", niveau: "rdc", revision: "r1", sommets: 4, statut: "documenté", motifs: [] });
    expect(r[0]!.coteHaute).toBeCloseTo(1.4);
  });

  it("un contour ouvert ou une hauteur absente laisse le palier non évalué, sans valeur inventée", () => {
    const r = releverPaliersP118(doc({ ...ok, closed: false, height: undefined }))[0]!;
    expect(r).toMatchObject({ statut: "non évalué", sommets: null, coteHaute: null });
    expect(r.motifs).toEqual(["contour fermé non vérifiable", "cote haute non vérifiable"]);
    expect(releverPaliersP118({})).toEqual([]);
  });
});

describe("LOD-P9 · qualifierEscaliersIfc", () => {
  it("une agrégation IfcStair → IfcStairFlight et IfcSlab LANDING écrite est relue et qualifie", () => {
    const r = qualifierEscaliersIfc(demande(step()));
    expect(r.lignes.find((l) => l.sourceId === "V1")).toMatchObject({ classe: "IFCSTAIR", corps: true, etage: G.etage, zLocal: true,
      decomposition: { volees: 1, paliers: 1 }, statut: "qualifiée", conserve: null });
    expect(r.lignes.find((l) => l.sourceId === "REF")).toMatchObject({ statut: "hors décompte physique" });
    // Le palier est bien un IfcSlab LANDING, mais la source ne déclare pas sa volée : il n'est jamais qualifié par supposition.
    expect(r.lignes.find((l) => l.sourceId === "P1")).toMatchObject({ classe: "IFCSLAB", statut: "non évaluée", motifs: ["parente-palier-non-declaree"] });
    expect(r.motifs).toEqual([]);
    expect(r.acceptationP118).toBe("NE");
    const dalle = qualifierEscaliersIfc(demande(step({ landing: false }))).lignes.find((l) => l.sourceId === "P1")!;
    expect(dalle.motifs).toContain("palier-sans-classe-landing");
  });

  it("sans agrégation, la décomposition reste non évaluée et l'acceptation NE", () => {
    const r = qualifierEscaliersIfc(demande(step({ decompose: false })));
    expect(r.lignes.find((l) => l.sourceId === "V1")).toMatchObject({ decomposition: null, motifs: ["decomposition-absente"] });
    expect(r.acceptationP118).toBe("NE");
  });

  it("une altitude d'étage, une unité ou un schéma divergents sont relevés", () => {
    expect(qualifierEscaliersIfc(demande(step({ elevation: 3 }))).lignes[0]!.motifs).toContain("altitude-etage-divergente");
    const mm = qualifierEscaliersIfc(demande(step({ unite: ".FOOT." })));
    expect([mm.unite, mm.lignes[0]!.statut, mm.lignes[0]!.motifs.includes("unite-ifc-non-concordante")]).toEqual([false, "non évaluée", true]);
    expect(qualifierEscaliersIfc(demande(step(), { schema: "IFC2X3" })).motifs).toContain("export illisible ou d'un autre schéma");
    expect(qualifierEscaliersIfc(demande("pas un fichier")).lignes[0]!.motifs).toContain("export-illisible");
  });

  it("au réexport, un objet perdu ou une classe changée n'est pas conservé", () => {
    const perdu = qualifierEscaliersIfc(demande(step(), { reexport: { contenu: step().replace(G.esc, "0zzzzzzzzzzzzzzzzzzzzz") } }));
    expect(perdu.lignes[0]).toMatchObject({ conserve: false, statut: "non évaluée" });
    expect(perdu.bilan.perdusAuReexport).toBe(1);
    const garde = qualifierEscaliersIfc(demande(step(), { reexport: { contenu: step() } }));
    expect(garde.lignes[0]).toMatchObject({ conserve: true, statut: "qualifiée" });
  });

  it("un GlobalId absent de la correspondance ou répété dans l'export n'est jamais rattaché", () => {
    const sans = qualifierEscaliersIfc(demande(step(), { attendus: [] }));
    expect(sans.lignes[0]!.motifs).toContain("globalid-absent");
    const double = step().replace("#21=IFCSTAIRFLIGHT", `#99=IFCSTAIR('${G.esc}',$,'A',$,$,$,#12,$,.NOTDEFINED.);\n#21=IFCSTAIRFLIGHT`);
    expect(qualifierEscaliersIfc(demande(double)).lignes[0]).toMatchObject({ statut: "non évaluée", motifs: expect.arrayContaining(["globalid-ambigu"]) });
  });
});
