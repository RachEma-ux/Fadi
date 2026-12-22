import assert from "node:assert/strict";
import { poserToiture } from "./toitures.js";
import { describe, expect, it } from "vitest";
import {
  ajouterRectangle, grouper, identifierOccurrencesIfc, modeleVide, pousserTirer, rattacherOccurrencesNiveau,
} from "./geometrie-libre.js";
import { ajouterNiveau } from "./niveaux.js";
import { v3 } from "./vecteur.js";
import { guidIfc } from "./echanges-ifc.js";
import { exporterIfcStructure, importerIfcStructure, lireIfcStructure, SCHEMAS_IFC, type SchemaIfc } from "./ifc-structure.js";
import { lireModelePlanche } from "./delta.js";
import { capturerToituresIfc, mesurerDessus } from "./qualification-toiture-ifc.js";

const pan = guidIfc("pan"), toit = guidIfc("toit"), etage = guidIfc("étage");
const source = `ISO-10303-21;
HEADER;
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCROOF('${toit}',$,$,$,$,#18,$,$,.FLAT_ROOF.);
#2=IFCSLAB('${pan}',$,$,$,$,#18,#8,$,.ROOF.);
#3=IFCRELAGGREGATES('${guidIfc("lien")}',$,$,$,#1,(#2));
#4=IFCBUILDINGSTOREY('${etage}',$,$,$,$,#13,$,$,.ELEMENT.,3.);
#5=IFCRELCONTAINEDINSPATIALSTRUCTURE('${guidIfc("contenance")}',$,$,$,(#1),#4);
#6=IFCEXTRUDEDAREASOLID(#19,#16,#11,1.);
#10=IFCCARTESIANPOINT((0.,0.,0.));
#11=IFCDIRECTION((0.,0.,1.));
#12=IFCAXIS2PLACEMENT3D(#15,$,$);
#13=IFCLOCALPLACEMENT($,#12);
#15=IFCCARTESIANPOINT((0.,0.,3.));
#16=IFCAXIS2PLACEMENT3D(#10,$,$);
#18=IFCLOCALPLACEMENT(#13,#16);
#19=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,2.,3.);
#7=IFCSHAPEREPRESENTATION($,'Body','SweptSolid',(#6));
#8=IFCPRODUCTDEFINITIONSHAPE($,$,(#7));
ENDSEC;
END-ISO-10303-21;`;

function cas(schema: SchemaIfc = "IFC4", entree = source) {
  const niveau = ajouterNiveau(modeleVide(), { nom: "N", altitude: 3, hauteur: 3 });
  assert(niveau.ok);
  const rect = ajouterRectangle(niveau.modele, v3(0,0,3), v3(2,0,0), v3(0,3,0)).modele;
  const face = Object.values(rect.racine.faces)[0]!;
  const bloc = pousserTirer(rect, face.id, face.normale.z > 0 ? 1 : -1).modele;
  const groupe = grouper(bloc, Object.keys(bloc.racine.faces), { genre: "composant", nom: "Pan" });
  const id = groupe.occurrence;
  const lie = identifierOccurrencesIfc(groupe.modele, { [id]: { classe: "IfcSlab", globalId: pan } }).modele;
  const m = rattacherOccurrencesNiveau(lie, [id], niveau.id).modele;
  const preuve = capturerToituresIfc(m, { schema, maintenant: new Date(0), georef: false, reference: null, nom: "Test" },
    entree, [{ toit, etage, altitude: 3, usage: "couverture", pente: null, pans: [{ globalId: pan, projection: 6, perimetre: 10 }] }]);
  return { m, id, preuve };
}

describe.each(SCHEMAS_IFC)("Relevé toiture %s", schema => {
  it("sépare pente déclarée absente et horizontale mesurée, conserve chaque perte", () => {
    const { m, preuve } = cas(schema);
    const r = preuve.relire(m, preuve.contenu);
    expect(r.concordant).toBe(true);
    expect(r.toitures[0]?.pans[0]).toMatchObject({ penteSource: null, penteGeometrique: 0, surface: 6 });
    expect(r.motifs.map(x => x.motif)).toEqual(expect.arrayContaining([
      "pente-absente", "parent-perdu", "agregation-perdue", "type-roof-perdu",
    ]));
  });
  it("refuse un autre modèle même si le GlobalId subsiste", () => {
    const { m, id, preuve } = cas(schema);
    const sansNiveau = rattacherOccurrencesNiveau(m, [id], null).modele;
    expect(preuve.relire(sansNiveau, preuve.contenu).concordant).toBe(false);
    const deplace = structuredClone(m);
    const occ = deplace.racine.occurrences[id]!;
    Object.assign(occ, { transformation: [...occ.transformation.slice(0, 3), 1, ...occ.transformation.slice(4)] });
    expect(preuve.relire(deplace, preuve.contenu).concordant).toBe(false);
  });
});

it.each([
  ["parent", source.replace(/#1=IFCROOF.*;/, ""), "parent-absent"],
  ["lien", source.replace(/#3=IFCRELAGGREGATES.*;/, ""), "agregation-invalide"],
  ["deux parents", source.replace("ENDSEC;\nEND-", "#9=IFCRELAGGREGATES('d',$,$,$,#4,(#2));\nENDSEC;\nEND-"), "agregation-invalide"],
  ["identité", source.replace(pan, toit), "pan-absent"],
])("contrôle la source %s", (_, entree, motif) => {
  const { m, preuve } = cas("IFC4", entree);
  const r = preuve.relire(m, preuve.contenu);
  expect(r.motifs.map(x => x.motif)).toContain(motif);
  expect(r.toitures[0]?.pans[0]?.surface).toBeNull();
});

it.each([
  ["schéma", "IFC4", "IFC2X3"], ["classe", "IFCSLAB(", "IFCWALL("], ["unité", ".METRE.", ".FOOT."],
  ["altitude", ".ELEMENT.,3.", ".ELEMENT.,4."], ["représentation", "'Tessellation'", "'SurfaceModel'"],
  ["identité", pan, toit],
])("rejette un retour modifié (%s)", (_, avant, apres) => {
  const { m, preuve } = cas();
  const fichier = preuve.contenu.replace(avant, apres);
  expect(fichier).not.toBe(preuve.contenu);
  const r = preuve.relire(m, fichier);
  expect(r.concordant).toBe(false);
  expect(r.toitures[0]?.pans[0]?.surface).toBeNull();
  expect(r.motifs.map(x => x.motif)).toContain("octets-divergents");
});

it("ne confond pas deux pans et rejette les triangles dégénérés", () => {
  const positions = [0,0,0, 1,0,1, 1,2,1, 0,2,0, 2,0,0, 2,2,0];
  const a = [0,1,2, 0,2,3], b = [1,4,5, 1,5,2];
  for (const triangles of [a,b]) {
    const mesure = mesurerDessus({ positions, triangles });
    expect(mesure?.pente).toBeCloseTo(45);
    expect(mesure?.surface).toBeCloseTo(2*Math.SQRT2);
  }
  expect(mesurerDessus({ positions, triangles: [...a,...b] })).toBeNull();
  expect(mesurerDessus({ positions, triangles: [0,0,1] })).toBeNull();
});

it("une pente modifiée hors STEP invalide aussi la preuve", () => {
  const r = poserToiture(modeleVide(), [v3(0,0,0), v3(6,0,0), v3(6,4,0), v3(0,4,0)],
    { type: "monopente", pente: 20, epaisseur: 0.25, decalage: 0 }, null, 1);
  assert(r.ok);
  const preuve = capturerToituresIfc(r.modele, { schema: "IFC4", maintenant: new Date(0), georef: false,
    reference: null, nom: "Essai" }, source, [{ toit, etage, altitude: 3, usage: "couverture", pente: 20,
    pans: [{ globalId: pan, projection: 24, perimetre: 20 }] }]);
  const modifie = structuredClone(r.modele);
  Object.assign(modifie.annotations!.toitures![r.id]!, { pente: 25 });
  const resultat = preuve.relire(modifie, preuve.contenu);
  expect(resultat.concordant).toBe(false);
  expect(resultat.motifs.map(x => x.motif)).toContain("etat-divergent");
});

it("rejette deux produits de même GlobalId au retour", () => {
  const { m, preuve } = cas();
  const ligne = preuve.contenu.split("\n").find(s => s.includes("=IFCSLAB("))!;
  const double = preuve.contenu.replace(ligne, () => ligne + "\n" + ligne.replace(/^#\d+/, "#99999"));
  const resultat = preuve.relire(m, double);
  expect(resultat.motifs.map(x => x.motif)).toContain("identite-ambigue");
  expect(resultat.toitures[0]?.pans[0]?.surface).toBeNull();
});

it("retire l'évidement d'un dessus triangulé sans compter la sous-face", () => {
  const positions = [0,0,1, 4,0,1, 4,4,1, 0,4,1, 1,1,1, 3,1,1, 3,3,1, 1,3,1, 0,0,0, 4,0,0, 4,4,0];
  const triangles = [0,1,5, 0,5,4, 1,2,6, 1,6,5, 2,3,7, 2,7,6, 3,0,4, 3,4,7, 10,9,8, 0,8,1];
  expect(mesurerDessus({ positions, triangles })).toEqual({ pente: 0, surface: 12, projection: 12 });
});

// Deux pans de 2 × 4 m, dans l'ordre inverse des attentes dans le SET.
const second = guidIfc("second"), relation = guidIfc("relation");
const deuxPans = `ISO-10303-21;
HEADER;
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#2=IFCUNITASSIGNMENT((#1));
#3=IFCCARTESIANPOINT((0.,0.,0.));
#4=IFCDIRECTION((0.,0.,1.));
#5=IFCDIRECTION((1.,0.,0.));
#6=IFCAXIS2PLACEMENT3D(#3,#4,#5);
#7=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-6,#6,$);
#8=IFCPROJECT('${guidIfc("projet")}',$,'Essai',$,$,$,$,(#7),#2);
#11=IFCCARTESIANPOINT((0.,0.,3.));
#12=IFCAXIS2PLACEMENT3D(#11,$,$);
#13=IFCLOCALPLACEMENT($,#12);
#14=IFCBUILDINGSTOREY('${etage}',$,'Etage',$,$,#13,$,$,.ELEMENT.,3.);
#18=IFCLOCALPLACEMENT(#13,#6);
#20=IFCROOF('${toit}',$,'A',$,$,#18,$,$,.FLAT_ROOF.);
#21=IFCSLAB('${pan}',$,'A',$,$,#18,#44,$,.ROOF.);
#22=IFCSLAB('${second}',$,'A',$,$,#18,#49,$,.ROOF.);
#30=IFCRELAGGREGATES('${relation}',$,$,$,#20,(#22,#21));
#31=IFCRELCONTAINEDINSPATIALSTRUCTURE('${guidIfc("haut")}',$,$,$,(#20),#14);
#40=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,2.,4.);
#41=IFCEXTRUDEDAREASOLID(#40,#6,#4,0.2);
#43=IFCSHAPEREPRESENTATION(#7,'Body','SweptSolid',(#41));
#44=IFCPRODUCTDEFINITIONSHAPE($,$,(#43));
#45=IFCCARTESIANPOINT((2.,0.,0.));
#46=IFCAXIS2PLACEMENT3D(#45,$,$);
#47=IFCEXTRUDEDAREASOLID(#40,#46,#4,0.2);
#48=IFCSHAPEREPRESENTATION(#7,'Body','SweptSolid',(#47));
#49=IFCPRODUCTDEFINITIONSHAPE($,$,(#48));
ENDSEC;
END-ISO-10303-21;`;

describe.each(SCHEMAS_IFC)("Raccord P5 · %s", schema => {
  const options = { schema, maintenant: new Date(0), georef: false, reference: null, nom: "Deux pans" };
  const { modele } = importerIfcStructure(modeleVide(), lireIfcStructure(deuxPans),
    { niveaux: true, georef: false, trame: false }, "toit.ifc");
  const attente = { toit, etage, altitude: 3, usage: "couverture" as const, pente: null,
    pans: [pan, second].map(globalId => ({ globalId, projection: 8, perimetre: 12 })) };

  function surfaces(m: typeof modele, entree = deuxPans) {
    const preuve = capturerToituresIfc(m, options, entree, [attente]);
    return preuve.relire(m, preuve.contenu).toitures[0]!.pans.map(p => p.surface);
  }

  function verifierRefus(entree: string) {
    const importe = importerIfcStructure(modeleVide(), lireIfcStructure(entree),
      { niveaux: true, georef: false, trame: false }, "atelier.ifc").modele;
    for (const m of [modele, importe]) {
      const preuve = capturerToituresIfc(m, options, entree, [attente]);
      const r = preuve.relire(m, preuve.contenu);
      expect(r.toitures[0]!.pans.map(p => p.surface)).toEqual([null, null]);
      expect(r.motifs.some(p => p.etape === "source" && p.toit === toit
        && p.motif === "definition-step-dupliquee")).toBe(true);
    }
  }

  it("refuse tout le groupe si le membre brut #88 est répété avec un GUID étranger", () => {
    const faux = "#88=IFCSLAB('" + guidIfc("faux") + "',$,'C',$,$,#18,#44,$,.ROOF.);";
    const entree = deuxPans.replace("(#22,#21)", "(#22,#88)").replace("#30=", () => faux + "\n#30=");
    expect(() => capturerToituresIfc(modele, options, entree, [attente]))
      .toThrow("membres-attendus-non-bijectifs");
    verifierRefus(entree.replace(faux, () => faux + "\n" + faux));
  });

  // Seconde lecture #878 : une seconde agrégation du même toit vers un troisième pan, définie deux fois, est
  // écartée par le lecteur. Le toit qui en est le parent n'est plus prouvé : son groupe seul est refusé.
  it("refuse le groupe dont une seconde agrégation #88 est définie deux fois", () => {
    const pan3 = "#99=IFCSLAB('" + guidIfc("troisieme") + "',$,'C',$,$,#18,#44,$,.ROOF.);";
    const rel = "#88=IFCRELAGGREGATES('" + guidIfc("seconde-relation") + "',$,$,$,#20,(#99));";
    expect(() => capturerToituresIfc(modele, options, deuxPans.replace("#40=", () => pan3 + "\n" + rel + "\n#40="), [attente]))
      .toThrow("membres-attendus-non-bijectifs");
    verifierRefus(deuxPans.replace("#40=", () => pan3 + "\n" + rel + "\n" + rel + "\n#40="));
  });

  // Même hiérarchie que le témoin Atelier, deux étages dans le SET du bâtiment.
  const atelier = deuxPans.replace("#13=IFCLOCALPLACEMENT($,#12);", () => [
    "#9=IFCLOCALPLACEMENT($,#6);",
    "#10=IFCBUILDING('" + guidIfc("bat") + "',$,'B',$,$,#9,$,$,.ELEMENT.,$,$,$);",
    "#13=IFCLOCALPLACEMENT(#9,#12);",
    "#15=IFCBUILDINGSTOREY('" + guidIfc("rez") + "',$,'Rez',$,$,#9,$,$,.ELEMENT.,0.);",
    "#16=IFCRELAGGREGATES('" + guidIfc("racine") + "',$,$,$,#8,(#10));",
    "#17=IFCRELAGGREGATES('" + guidIfc("etages") + "',$,$,$,#10,(#14,#15));",
  ].join("\n"));

  it.each([8, 10, 16, 17])("refuse la chaîne Atelier passant par #%i répété", id => {
    const ligne = atelier.split("\n").find(l => l.startsWith("#" + id + "="))!;
    verifierRefus(atelier.replace(ligne, () => ligne + "\n" + ligne));
  });

  it("préserve le toit si seul l'étage frère est répété ou le séparateur commenté", () => {
    const ligne = atelier.split("\n").find(l => l.startsWith("#15="))!;
    expect(surfaces(modele, atelier)).toEqual([8, 8]);
    expect(surfaces(modele, atelier.replace(ligne, () => ligne + "\n" + ligne))).toEqual([8, 8]);
    expect(surfaces(modele, atelier.replace("#16=", "#16/* note */="))).toEqual([8, 8]);
  });

  function deuxToits() {
    const voisin = guidIfc("voisin"), a = guidIfc("voisin-a"), b = guidIfc("voisin-b");
    const attentes = [attente, { ...attente, toit: voisin,
      pans: attente.pans.map((p, i) => ({ ...p, globalId: i === 0 ? a : b })) }];
    // Deux toits dans la même contenance. #30 et ses deux pans restent intacts.
    const source = atelier.replace("(#20),#14", "(#20,#50),#14").replace("#40=", () => [
      "#23=IFCSLAB('" + guidIfc("sol") + "',$,'Sol',$,$,#18,#44,$,.FLOOR.);",
      "#98=IFCSLAB('" + guidIfc("tiers") + "',$,'C',$,$,#18,#44,$,.ROOF.);",
      "#50=IFCROOF('" + voisin + "',$,'B',$,$,#18,$,$,.FLAT_ROOF.);",
      "#51=IFCSLAB('" + a + "',$,'V',$,$,#18,#44,$,.ROOF.);",
      "#52=IFCSLAB('" + b + "',$,'V',$,$,#18,#49,$,.ROOF.);",
      "#53=IFCRELAGGREGATES('" + guidIfc("lien-voisin") + "',$,$,$,#50,(#51,#52));",
      "#40=",
    ].join("\n"));
    const importer = (texte: string) => importerIfcStructure(modeleVide(), lireIfcStructure(texte),
      { niveaux: true, georef: false, trame: false }, "atelier.ifc").modele;
    return { source, attentes, importer };
  }

  it("préserve #50 dans la contenance commune quand seul #20 est répété", () => {
    const { source, attentes, importer } = deuxToits();
    const ligne = source.split("\n").find(l => l.startsWith("#20="))!;
    const double = source.replace(ligne, () => ligne + "\n" + ligne);
    for (const m of [importer(source), importer(double)]) {
      const preuve = capturerToituresIfc(m, options, double, attentes);
      const r = preuve.relire(m, preuve.contenu);
      expect(r.toitures.map(t => t.pans.map(p => p.surface))).toEqual([[null, null], [8, 8]]);
      expect(r.motifs.filter(p => p.etape === "source" && p.motif === "definition-step-dupliquee")
        .map(p => p.toit)).toEqual([toit]);
    }
  });

  const horsRacine = ["IFCMATERIAL", "IFCPRESENTATIONLAYERASSIGNMENT", "IFCPERSON"];
  function ajouterNom(source: string, type: string, nom: string) {
    const fin = type === "IFCMATERIAL" ? (schema === "IFC2X3" ? "" : ",$,$")
      : type === "IFCPERSON" ? ",'Nom',$,$,$,$,$,$" : ",$,(#43),$";
    return source.replace("DATA;", () => "DATA;\n#80=" + type + "('" + nom + "'" + fin + ");");
  }

  it.each(horsRacine)("refuse dès la capture un %s substitué au pan de même nom", type => {
    const entree = ajouterNom(atelier, type, pan).replace("(#22,#21)", "(#22,#80)");
    const importe = importerIfcStructure(modeleVide(), lireIfcStructure(entree),
      { niveaux: true, georef: false, trame: false }, "substitution.ifc").modele;
    for (const m of [modele, importe]) {
      expect(() => capturerToituresIfc(m, options, entree, [attente])).toThrow("membres-attendus-non-bijectifs");
    }
  });

  it.each(horsRacine)(
    "ignore les noms de %s identiques à un GlobalId", type => {
      for (const id of [pan, toit, relation, etage]) {
        const entree = ajouterNom(deuxPans, type, id);
        const importe = importerIfcStructure(modeleVide(), lireIfcStructure(entree),
          { niveaux: true, georef: false, trame: false }, "noms.ifc").modele;
        for (const m of [modele, importe]) expect(surfaces(m, entree), id).toEqual([8, 8]);
      }
    });

  it.each([23, 98])("refuse le seul toit parent d'une seconde agrégation exclue vers #%i", membre => {
    const { source, attentes, importer } = deuxToits();
    const ligne = "#88=IFCRELAGGREGATES('" + guidIfc("autre") + "',$,$,$,#20,(#" + membre + "));";
    const simple = source.replace("#40=", () => ligne + "\n#40=");
    const double = simple.replace(ligne, () => ligne + "\n" + ligne);
    const intact = importer(source);
    const initial = capturerToituresIfc(intact, options, source, attentes);
    expect(initial.relire(intact, initial.contenu).toitures.map(t => t.pans.map(p => p.surface)))
      .toEqual([[8, 8], [8, 8]]);
    expect(() => capturerToituresIfc(intact, options, simple, attentes)).toThrow("membres-attendus-non-bijectifs");
    for (const m of [intact, importer(double)]) {
      const preuve = capturerToituresIfc(m, options, double, attentes);
      const r = preuve.relire(m, preuve.contenu);
      expect(r.toitures.map(t => t.pans.map(p => p.surface))).toEqual([[null, null], [8, 8]]);
      expect(r.motifs.filter(p => p.etape === "source" && p.motif === "definition-step-dupliquee")
        .map(p => p.toit)).toEqual([toit]);
    }
  });

  it("conserve les deux mesures seulement avec la relation source", () => {
    expect(surfaces(modele)).toEqual([8, 8]);
    expect(surfaces(modele, deuxPans.replace(relation, () => guidIfc("autre")))).toEqual([null, null]);
  });

  it.each(["altérée", "retirée"])("ne crédite aucun pan après refus de la preuve %s", cas => {
    const copie = JSON.parse(JSON.stringify(modele));
    const id = Object.values(modele.racine.occurrences).find(o => o.ifc?.globalId === pan)!.id;
    const a = copie.racine.occurrences[id];
    if (cas === "altérée") a.donnees.ifc.toiture.empreinte += "!";
    else delete a.donnees;
    const m = lireModelePlanche(copie);
    assert(m);
    expect(exporterIfcStructure(m, options).pertesToitures?.map(p => p.motif)).toContain("agregation-non-concordante");
    const preuve = capturerToituresIfc(m, options, deuxPans, [attente]);
    const r = preuve.relire(m, preuve.contenu);
    expect(r.motifs.map(d => d.motif)).toContain("agregation-non-concordante");
    expect(r.toitures[0]!.pans.map(p => p.surface)).toEqual([null, null]);
  });

  it.each([21, 30, 20, 31, 14, 41])("écarte la définition répétée #%i après réimport", id => {
    const ligne = deuxPans.split("\n").find(l => l.startsWith("#" + id + "="))!;
    const entree = deuxPans.replace(ligne, () => ligne + "\n" + ligne);
    const lecture = lireIfcStructure(entree);
    expect(lecture.pertesToitures?.length).toBeGreaterThan(0);
    const m = importerIfcStructure(modeleVide(), lecture,
      { niveaux: true, georef: false, trame: false }, "double.ifc").modele;
    const preuve = capturerToituresIfc(m, options, entree, [attente]);
    const r = preuve.relire(m, preuve.contenu);
    expect(r.toitures[0]!.pans.map(p => p.surface)).toEqual([null, null]);
    expect(r.motifs.map(p => p.motif)).toContain("definition-step-dupliquee");
  });

  it.each([true, false])("ne choisit aucune des deux relations contradictoires (avant %s)", avant => {
    const ligne = deuxPans.split("\n").find(l => l.startsWith("#30="))!;
    const autre = ligne.replace("#30=", "#30 /* commentaire */ =").replace("#20,", "#999,");
    expect(surfaces(modele, deuxPans.replace(ligne, () => avant ? autre + ligne : ligne + autre))).toEqual([null, null]);
  });

  it("respecte un refus de lecture même sans doublon STEP", () => {
    const entree = deuxPans.replace(guidIfc("haut"), () => relation);
    expect(lireIfcStructure(entree).pertesToitures?.map(p => p.motif)).toContain("agregation-non-attestee");
    expect(surfaces(modele, entree)).toEqual([null, null]);
  });

  it("isole les doublons étrangers et ignore les pseudo-définitions", () => {
    const entree = deuxPans.replace("#40=", "#999=IFCDIRECTION((1.,0.));#999=IFCDIRECTION((0.,1.));/* #30= */#40=")
      .replace("'Essai'", "'Essai ''#21=;'''");
    expect(surfaces(modele, entree)).toEqual([8, 8]);
  });

  it.each(["$", "*", "'texte'", "(#21)"])("refuse dès la capture le membre brut %s", valeur => {
    const entree = deuxPans.replace("(#22,#21)", () => "(#22,#21," + valeur + ")");
    expect(() => capturerToituresIfc(modele, options, entree, [attente]))
      .toThrow("membres-attendus-non-bijectifs");
  });

  it("refuse dès la capture les attentes répétées, incomplètes ou étrangères", () => {
    expect(() => capturerToituresIfc(modele, options, deuxPans, [attente, attente]))
      .toThrow("membres-attendus-non-bijectifs");
    for (const ids of [[second, second], [pan], [pan, guidIfc("intrus")]]) {
      const pans = ids.map(globalId => ({ globalId, projection: 8, perimetre: 12 }));
      expect(() => capturerToituresIfc(modele, options, deuxPans, [{ ...attente, pans }]))
        .toThrow("membres-attendus-non-bijectifs");
    }
  });
});
