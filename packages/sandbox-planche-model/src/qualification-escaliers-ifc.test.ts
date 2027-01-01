import { describe, expect, it } from "vitest";
import type { ReleveEscaliersP118 } from "./escaliers-p118.js";
import { poserEscalier } from "./escaliers.js";
import type { DeclarationEscalier } from "./escaliers-supports.js";
import { modeleVide } from "./geometrie-libre.js";
import { lireStep, texteDe } from "./ifc-step.js";
import { exporterEscalierIfcDecompose, exporterIfcStructure, importerIfcStructure, lireIfcStructure } from "./ifc-structure.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { poserObjetEscalierV2 } from "./objet-escalier-v2.js";
import { v3 } from "./vecteur.js";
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
    const pieds = qualifierEscaliersIfc(demande(step({ unite: ".FOOT." })));
    expect([pieds.unite, pieds.lignes[0]!.statut, pieds.lignes[0]!.motifs.includes("unite-ifc-non-concordante")]).toEqual([false, "non évaluée", true]);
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

describe("LOD-P9 · acceptation et pièces agrégées", () => {
  const sansPalier: Partial<DemandeEscaliersIfc> = { paliers: [],
    releve: { ...releve, liaisons: releve.liaisons.map((l) => ({ ...l, paliers: [] })) } };
  const accepter = (contenu: string, plus: Partial<DemandeEscaliersIfc> = {}) =>
    qualifierEscaliersIfc(demande(contenu, { ...sansPalier, reexport: { contenu }, ...plus }));

  it("OK seulement si tout est relu, décomposé et conservé", () => {
    expect(accepter(step()).acceptationP118).toBe("OK");
    expect(qualifierEscaliersIfc(demande(step(), sansPalier)).acceptationP118).toBe("NE");
  });

  it("une entrée ou un tracé sans identifiant a sa ligne, non évaluée, et empêche l'acceptation", () => {
    const anonyme = { id: "", niveau: "rdc", statut: "non évaluée", motifs: ["id absent"] } as unknown as ReleveEscaliersP118["entrees"][number];
    const r = accepter(step(), { releve: { ...sansPalier.releve!, entrees: [...releve.entrees, anonyme] } });
    expect(r.lignes).toHaveLength(3);
    expect(r.lignes[2]).toMatchObject({ sourceId: null, globalId: null, statut: "non évaluée", motifs: ["releve-non-documente", "identifiant-absent"] });
    expect(r.acceptationP118).toBe("NE");
    const p = accepter(step(), { paliers: [{ ...paliers[0]!, id: null }] });
    expect(p.lignes.at(-1)).toMatchObject({ genre: "palier", sourceId: null, statut: "non évaluée", motifs: ["identifiant-absent"] });
    expect(p.acceptationP118).toBe("NE");
  });

  it("une seule volée décomposée ne vaut pas pour les autres, et un palier déclaré sans tracé empêche l'acceptation", () => {
    const autre = "0kkkkkkkkkkkkkkkkkkkkk";
    const deux = step().replace("#21=IFC", `#25=IFCSTAIR('${autre}',$,'B',$,$,$,#12,$,.NOTDEFINED.);\n#21=IFC`).replace("(#20,#22),#4", "(#20,#25,#22),#4");
    const r = accepter(deux, { attendus: [{ sourceId: "V1", globalId: G.esc }, { sourceId: "V2", globalId: autre }],
      releve: { ...sansPalier.releve!, entrees: [releve.entrees[0]!, { ...releve.entrees[0]!, id: "V2" }] } });
    expect(r.bilan.voleesQualifiees).toBe(2);
    expect(r.motifs).toEqual(["décomposition volée / palier non prouvée pour 1 volée(s) qualifiée(s)"]);
    expect(r.acceptationP118).toBe("NE");
    expect(accepter(step(), { releve }).acceptationP118).toBe("NE");
  });

  const sansCorpsPropre = (s: string) => s.replace("'A',$,$,$,#12", "'A',$,$,$,$");
  const membre = (corps: string) => sansCorpsPropre(step()).replace("#30=", `#23=IFCMEMBER('0mmmmmmmmmmmmmmmmmmmmm',$,'S',$,$,$,${corps},$,.NOTDEFINED.);\n#30=`).replace("(#21,#22)", "(#21,#22,#23)");
  it.each([
    ["volée sans corps", sansCorpsPropre(step()).replace("'V',$,$,$,#12", "'V',$,$,$,$"), "corps-absent"],
    ["support sans corps", membre("$"), "corps-absent"],
    ["enfant absent du fichier", sansCorpsPropre(step()).replace("(#21,#22)", "(#21,#22,#99)"), "decomposition-ambigue"],
    ["enfant cité deux fois", step().replace("(#21,#22)", "(#21,#22,#21)"), "decomposition-ambigue"],
    ["dalle qui n'est pas un palier", step({ landing: false }), "partie-non-reconnue"],
  ])("%s : relevé avec son motif", (_nom, contenu, motif) => {
    const r = accepter(contenu);
    expect(r.lignes[0]!.motifs).toContain(motif);
    expect(r.acceptationP118).toBe("NE");
  });

  const volee = (contenu: string, reexport = contenu) => accepter(contenu, { attendus: [{ sourceId: "V1", globalId: G.vol }], reexport: { contenu: reexport } }).lignes[0]!;
  const sousEscalier = sansCorpsPropre(step());
  it("une volée identifiée elle-même est lue avec l'escalier qui la porte", () => {
    expect(volee(sousEscalier)).toMatchObject({ classe: "IFCSTAIRFLIGHT", corps: true, etage: G.etage, zLocal: true, decomposition: { volees: 1, paliers: 1 }, conserve: true, statut: "qualifiée", motifs: [] });
  });

  it.each([
    ["sans escalier", sousEscalier.replace("(#21,#22)", "(#22)"), "classe-inattendue"],
    ["portée par autre chose qu'un escalier", sousEscalier.replace("#20=IFCSTAIR(", "#20=IFCRAMP("), "classe-inattendue"],
    ["portée deux fois", sousEscalier.replace("#31=", "#32=IFCRELAGGREGATES('0nnnnnnnnnnnnnnnnnnnnn',$,$,$,#20,(#21));\n#31="), "classe-inattendue"],
    ["sans corps", sousEscalier.replace("'V',$,$,$,#12", "'V',$,$,$,$"), "corps-absent"],
    ["escalier hors de tout étage", sousEscalier.replace("(#20,#22),#4", "(#22),#4"), "contenance-non-unique"],
  ])("volée %s : non évaluée, avec son motif", (_nom, contenu, motif) => {
    expect(volee(contenu)).toMatchObject({ statut: "non évaluée", motifs: expect.arrayContaining([motif]) });
  });

  it("une volée passée sous un autre escalier au réexport n'est pas conservée", () => {
    expect(volee(sousEscalier, sousEscalier.replace(G.esc, "0ppppppppppppppppppppp"))).toMatchObject({ conserve: false, motifs: ["identite-non-conservee"] });
  });

  it("un support avec corps est une pièce reconnue", () => {
    expect(accepter(membre("#12")).acceptationP118).toBe("OK");
  });

  it("une décomposition changée au réexport n'est pas conservée", () => {
    const r = accepter(step(), { reexport: { contenu: step({ decompose: false }) } });
    expect(r.lignes[0]).toMatchObject({ conserve: false, statut: "non évaluée" });
  });
});

describe("LOD-P9 · cohérence avec les escaliers natifs de la Planche", () => {
  function ok<T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> {
    if (!r.ok) throw Error(JSON.stringify(r));
    return r as Extract<T, { ok: true }>;
  }
  const maintenant = new Date("2026-01-01T00:00:00Z");
  function jeu() {
    const a = ok(ajouterNiveau(modeleVide(), { nom: "Bas", altitude: 1, hauteur: 3 }));
    const b = ok(ajouterNiveau(a.modele, { nom: "Haut", altitude: 4, hauteur: 3 }));
    return { m: ok(modifierSolFini(ok(modifierSolFini(b.modele, a.id, .1)).modele, b.id, .1)).modele, depart: a.id, arrivee: b.id };
  }
  const relire = (schema: "IFC2X3" | "IFC4", contenu: string, reexport?: string) => {
    const escaliers = [...lireStep(contenu).entites.values()].filter((e) => e.type === "IFCSTAIR");
    expect(escaliers).toHaveLength(1);
    return qualifierEscaliersIfc(demande(contenu, { schema, altitudes: { rdc: 1 }, paliers: [],
      attendus: [{ sourceId: "V1", globalId: texteDe(escaliers[0]!.args[0])! }], ...(reexport ? { reexport: { contenu: reexport } } : {}) })).lignes[0]!;
  };

  it.each(["IFC2X3", "IFC4"] as const)("%s : un L décomposé, sans corps propre, est relu par le corps de toutes ses parties", (schema) => {
    const { m, depart, arrivee } = jeu();
    const declaration: DeclarationEscalier = { repere: "local-escalier-m",
      source: { document: "essai", version: "v1", groupe: "A", depart: "B", arrivee: "H",
        volees: [{ id: "X", revision: "r1", contremarches: 5 }, { id: "Y", revision: "r1", contremarches: 5 }] },
      volees: [{ id: "bas", source: "X", rangs: [1, 2, 3, 4, 5] }, { id: "haut", source: "Y", rangs: [6, 7, 8, 9] }],
      supports: [{ id: "appui", role: "appui", cible: { palier: 5 },
        profilM: [v3(1.2, 0, 0), v3(1.4, 0, 0), v3(1.4, .2, 0), v3(1.2, .2, 0)], extrusionM: v3(0, 0, 1.4) }] };
    const l = ok(poserObjetEscalierV2(m, { type: "l", sens: "gauche", hauteurM: 3, contremarches: 10, contremarchesAvantPalier: 5,
      largeurM: 1, gironM: .3, epaisseurM: .1, materiau: "bois", contexte: "interieur" },
      { depart, arrivee, xM: 7, yM: -4, angleRad: 0 }, 2, undefined, declaration));
    const { contenu } = ok(exporterEscalierIfcDecompose(l.modele, l.occurrence, { nom: "L", maintenant, schema })).export;
    expect(relire(schema, contenu)).toMatchObject({ corps: true, decomposition: { volees: 2, paliers: 1 }, statut: "qualifiée", motifs: [] });
    // Réimporté puis réexporté, il garde son identité, sa classe et sa décomposition.
    const retour = importerIfcStructure(modeleVide(), lireIfcStructure(contenu), { niveaux: true, trame: false, georef: false }, "l.ifc");
    const reexport = exporterIfcStructure(retour.modele, { schema, georef: false, reference: null, nom: "L", maintenant }).contenu;
    expect(relire(schema, contenu, reexport)).toMatchObject({ corps: true, decomposition: { volees: 2, paliers: 1 }, conserve: true, statut: "qualifiée", motifs: [] });
    // Une seule partie sans corps suffit : l'escalier n'est plus qualifié.
    const palier = [...lireStep(contenu).entites.values()].find((e) => e.type === "IFCSLAB")!;
    const sansCorps = contenu.replace(new RegExp(`(#${palier.id}\\s*=\\s*IFCSLAB\\((?:[^,]*,){6})[^,]*,`), "$1$,");
    expect(sansCorps).not.toBe(contenu);
    expect(relire(schema, sansCorps)).toMatchObject({ corps: false, statut: "non évaluée", motifs: ["corps-absent"] });
  });

  it.each(["IFC2X3", "IFC4"] as const)("%s : un droit non décomposé garde son corps et son identité au réexport", (schema) => {
    const { m, depart, arrivee } = jeu();
    const d = ok(poserEscalier(m, v3(0, 0, 0), v3(4, 0, 0), { depart, arrivee, largeur: 1, contremarches: 16, paillasse: .18 }));
    const options = { schema, georef: false, reference: null, nom: "Droit", maintenant };
    const premier = exporterIfcStructure(d.modele, options);
    const retour = importerIfcStructure(modeleVide(), lireIfcStructure(premier.contenu), { niveaux: true, trame: false, georef: false }, premier.nomFichier);
    expect(relire(schema, premier.contenu, exporterIfcStructure(retour.modele, options).contenu))
      .toMatchObject({ corps: true, decomposition: null, conserve: true, statut: "qualifiée", motifs: ["decomposition-absente"] });
  });
});
