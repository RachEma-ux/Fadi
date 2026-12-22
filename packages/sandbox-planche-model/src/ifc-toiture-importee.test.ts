import { describe, expect, it } from "vitest";
import {
  SCHEMAS_IFC, ajouterRectangle, classerCode, appliquerDeltaPlanche, copier, creerLocal, differencePlanche, effacerEntites,
  enumDe, estDeltaPlanche, exporterIfcStructure, guidIfc,
  identifierOccurrencesIfc, importerIfcStructure, lireIfcStructure, lireModelePlanche, poserBaie, poserMurs, rattacherOccurrencesNiveau, v3,
  lireStep, modeleVide, refDe, refsDe, relireIfcStructure, texteDe, type Modele, type SchemaIfc,
} from "./index.js";

// Témoins synthétiques. Comme dans l'Atelier, le parent ne porte pas de corps.
// Noms identiques et ordre des pans inversé dans la relation : seuls les liens font foi.
const toit = guidIfc("toit"), lien = guidIfc("rel-toit"), panA = guidIfc("pan-a"), panB = guidIfc("pan-b");
const sol = guidIfc("sol"), autonome = guidIfc("autonome"), mur = guidIfc("mur");
const aggregation = `#30=IFCRELAGGREGATES('${lien}',$,$,$,#20,(#22,#21));`;
const atelier = `ISO-10303-21;
HEADER;
FILE_SCHEMA(('IFC4X3_ADD2'));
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
#9=IFCLOCALPLACEMENT($,#6);
#10=IFCBUILDING('${guidIfc("bat")}',$,'B',$,$,#9,$,$,.ELEMENT.,$,$,$);
#11=IFCCARTESIANPOINT((0.,0.,3.));
#12=IFCAXIS2PLACEMENT3D(#11,$,$);
#13=IFCLOCALPLACEMENT(#9,#12);
#14=IFCBUILDINGSTOREY('${guidIfc("etage")}',$,'Etage',$,$,#13,$,$,.ELEMENT.,3.);
#15=IFCBUILDINGSTOREY('${guidIfc("rez")}',$,'Rez',$,$,#9,$,$,.ELEMENT.,0.);
#16=IFCRELAGGREGATES('${guidIfc("racine")}',$,$,$,#8,(#10));
#17=IFCRELAGGREGATES('${guidIfc("etages")}',$,$,$,#10,(#14,#15));
#18=IFCLOCALPLACEMENT(#13,#6);
#19=IFCLOCALPLACEMENT(#9,#6);
#20=IFCROOF('${toit}',$,'A',$,$,#18,$,$,.FLAT_ROOF.);
#21=IFCSLAB('${panA}',$,'A',$,$,#18,#44,$,.ROOF.);
#22=IFCSLAB('${panB}',$,'A',$,$,#18,#49,$,.ROOF.);
#23=IFCSLAB('${sol}',$,'A',$,$,#19,#44,$,.FLOOR.);
#24=IFCROOF('${autonome}',$,'A',$,$,#19,#49,$,.FREEFORM.);
#25=IFCWALL('${mur}',$,'A',$,$,#19,#44,$,.NOTDEFINED.);
${aggregation}
#31=IFCRELCONTAINEDINSPATIALSTRUCTURE('${guidIfc("haut")}',$,$,$,(#20),#14);
#32=IFCRELCONTAINEDINSPATIALSTRUCTURE('${guidIfc("bas")}',$,$,$,(#23,#24,#25),#15);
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

function importer(contenu: string) {
  const lecture = lireIfcStructure(contenu);
  const resultat = importerIfcStructure(modeleVide(), lecture, { niveaux: true, georef: false, trame: false }, "toit.ifc");
  const modele = lireModelePlanche(JSON.parse(JSON.stringify(resultat.modele)));
  if (!modele) throw new Error("Rechargement du modèle refusé");
  const vide = modeleVide();
  const delta: unknown = JSON.parse(JSON.stringify(differencePlanche(vide, modele)));
  if (!estDeltaPlanche(delta)) throw new Error("Delta d'import refusé");
  return { lecture, resultat, modele: appliquerDeltaPlanche(vide, delta) };
}

function emettre(modele: Modele, schema: SchemaIfc) {
  const sortie = exporterIfcStructure(modele, { schema, nom: "Toiture", maintenant: new Date(0), georef: false, reference: null });
  const { entites } = lireStep(sortie.contenu);
  const lignes = [...entites.values()];
  function parGuid(guid: string) {
    const resultats = lignes.filter(e => texteDe(e.args[0]) === guid);
    expect(resultats, guid).toHaveLength(1);
    return resultats[0]!;
  }
  const contenances = (id: number) => lignes.filter(e => e.type === "IFCRELCONTAINEDINSPATIALSTRUCTURE" && refsDe(e.args[4]).includes(id))
    .map(e => entites.get(refDe(e.args[5])!));
  return { sortie, entites, lignes, parGuid, contenances };
}

function occurrence(m: Modele, globalId: string) {
  const objets = Object.values(m.racine.occurrences).filter(o => o.ifc?.globalId === globalId);
  expect(objets).toHaveLength(1);
  return objets[0]!;
}

function perte(pertes: readonly { motif: string; pan: string | null; toit: string | null }[] | undefined) {
  expect(pertes?.some(p => p.motif.trim() && (p.toit === toit || p.pan === panA || p.pan === panB))).toBe(true);
}

function sansParent({ lignes }: ReturnType<typeof emettre>) {
  const toits = lignes.filter(e => e.type === "IFCROOF");
  expect(toits.map(e => texteDe(e.args[0]))).toEqual([autonome]);
  expect(lignes.some(e => e.type === "IFCRELAGGREGATES" && texteDe(e.args[0]) === lien)).toBe(false);
}

function repeterDefinition(source: string, numero: number) {
  const ligne = source.split("\n").find(l => l.startsWith("#" + numero + "="));
  if (!ligne) throw new Error("Définition STEP #" + numero + " absente du témoin");
  return source.replace(ligne, () => ligne + "\n" + ligne);
}

describe.each(SCHEMAS_IFC)("Refus ciblé des doublons STEP en %s", schema => {
  const motif = "definition-step-dupliquee";

  function verifierRefus(source: string, numero: number, survivants: readonly string[]) {
    // importer recharge le JSON, sérialise le delta puis l'applique à un modèle vide.
    const { lecture, resultat, modele } = importer(repeterDefinition(source, numero));
    const retour = emettre(modele, schema);
    sansParent(retour);
    for (const pan of survivants) {
      for (const etat of [resultat.modele, modele]) {
        const ifc = occurrence(etat, pan).donnees?.ifc;
        expect(ifc?.refusToiture).toBe(motif);
        expect(ifc?.toiture).toBeUndefined();
      }
      const dalle = retour.parGuid(pan);
      expect(dalle.type).toBe("IFCSLAB");
      expect(enumDe(dalle.args[8])).not.toBe("ROOF");
      for (const etape of [lecture, resultat, retour.sortie]) {
        expect(etape.pertesToitures).toContainEqual(expect.objectContaining({ pan, motif }));
      }
    }
    if (numero !== 44) {
      expect(occurrence(modele, sol).donnees?.ifc?.refusToiture).toBeUndefined();
      expect(retour.parGuid(sol).type).toBe("IFCSLAB");
    }
    expect(retour.sortie.pertesToitures?.some(p => p.pan === sol)).toBe(false);
  }

  it.each([8, 10, 16, 17, 20, 21, 30, 31, 44])("conserve le refus du groupe après duplication de #%i", numero => {
    // #21 est le pan A, #44 sa forme et celle du sol. Le pan B reste toujours lisible.
    verifierRefus(atelier, numero, numero === 21 || numero === 44 ? [panB] : [panA, panB]);
  });

  it("préserve le diagnostic d’agrégation si deux relations partagent un GlobalId", () => {
    const { lecture, modele } = importer(atelier.replace(guidIfc("haut"), () => lien));
    expect(lecture.pertesToitures).toContainEqual({ toit, pan: null, motif: "agregation-non-attestee" });
    sansParent(emettre(modele, schema));
  });

  it.each([20, 30])("ne déduit pas le refus du seul type ROOF si #%i est répété", numero => {
    verifierRefus(atelier.replaceAll(",.ROOF.);", ",$);"), numero, [panA, panB]);
  });

  it.each(["IFCMATERIAL", "IFCQUANTITYLENGTH", "IFCPROPERTYSINGLEVALUE"])(
    "ne confond pas le nom de %s avec l'identité du toit", type => {
      const args = type === "IFCMATERIAL" ? "" : type === "IFCQUANTITYLENGTH" ? ",$,$,1.,$" : ",$,IFCTEXT('C'),$";
      const source = atelier.replace("#30=", () => `#99=${type}('${toit}'${args});\n#30=`);
      const { lecture, modele } = importer(source);
      expect(lecture.pertesToitures ?? []).toEqual([]);
      expect(emettre(modele, schema).parGuid(toit).type).toBe("IFCROOF");
    },
  );

  it.each([23, 98])("la seconde agrégation exclue vers #%i ne libère pas le premier groupe", membre => {
    const voisin = guidIfc("voisin"), panVoisin = guidIfc("pan-voisin");
    const source = atelier.replace("(#20),#14", "(#20,#26),#14").replace(aggregation, () => [
      aggregation,
      `#26=IFCROOF('${voisin}',$,'A',$,$,#18,$,$,.FLAT_ROOF.);`,
      `#27=IFCSLAB('${panVoisin}',$,'A',$,$,#18,#44,$,.ROOF.);`,
      `#33=IFCRELAGGREGATES('${guidIfc("autre-lien")}',$,$,$,#26,(#27));`,
      `#88=IFCRELAGGREGATES('${guidIfc("autre")}',$,$,$,#20,(#${membre}));`,
      `#98=IFCSLAB('${guidIfc("panC")}',$,'C',$,$,#18,#44,$,.ROOF.);`,
    ].join("\n"));
    for (const texte of [source, repeterDefinition(source, 88)]) {
      const { lecture, modele } = importer(texte);
      const retour = emettre(modele, schema);
      expect(retour.lignes.filter(e => e.type === "IFCROOF").map(e => texteDe(e.args[0])).sort())
        .toEqual([autonome, voisin].sort());
      expect(occurrence(modele, panVoisin).donnees?.ifc?.refusToiture).toBeUndefined();
      if (texte === source) continue;
      expect(lecture.pertesToitures).toContainEqual({ pan: null, toit, motif });
      for (const pan of [panA, panB]) {
        expect(occurrence(modele, pan).donnees?.ifc?.refusToiture).toBe(motif);
        expect(retour.sortie.pertesToitures).toContainEqual({ pan, toit: null, motif });
      }
    }
  });

  it("refuse le pan restant quand le SET vise le numéro répété d'un membre étranger", () => {
    const faux = `#88=IFCSLAB('${guidIfc("faux")}',$,'C',$,$,#18,#44,$,.ROOF.);`;
    const source = atelier.replace("(#22,#21)", "(#22,#88)").replace("#30=", () => faux + "\n#30=");
    verifierRefus(source, 88, [panB]);
  });

  it.each([15, 99])("préserve les deux pans si la définition répétée #%i est étrangère au toit", numero => {
    const source = atelier.replace("#30=", "#99=IFCDIRECTION((1.,0.));\n#30=");
    const { lecture, resultat, modele } = importer(repeterDefinition(source, numero));
    const retour = emettre(modele, schema);
    for (const etape of [lecture, resultat, retour.sortie]) expect(etape.pertesToitures ?? []).toEqual([]);
    const parent = retour.parGuid(toit);
    const relation = retour.parGuid(lien);
    expect(parent.type).toBe("IFCROOF");
    expect(relation.type).toBe("IFCRELAGGREGATES");
    expect(refDe(relation.args[4])).toBe(parent.id);
    expect(new Set(refsDe(relation.args[5]))).toEqual(new Set([retour.parGuid(panA).id, retour.parGuid(panB).id]));
    for (const id of [panA, panB, sol]) expect(occurrence(modele, id).donnees?.ifc?.refusToiture).toBeUndefined();
  });
});

describe.each(SCHEMAS_IFC)("Retour de toiture importée en %s", schema => {
  it("conserve deux pans et leur parent sans corps sur deux cycles, sans compter ce parent comme maillage", () => {
    let contenu = atelier;
    for (let cycle = 1; cycle <= 2; cycle++) {
      const { modele, resultat, lecture } = importer(contenu);
      expect(resultat).toMatchObject({ niveaux: 2, objets: 5, triangles: 60, ignores: 0 });
      expect(lecture.sansForme).toEqual([{ classe: "IfcRoof", globalId: toit }]);
      const { sortie, entites, parGuid, contenances } = emettre(modele, schema);
      expect(lecture.pertesToitures ?? []).toEqual([]);
      expect(resultat.pertesToitures ?? []).toEqual([]);
      expect(sortie.pertesToitures ?? []).toEqual([]);
      expect(sortie.classes).toEqual({ IfcSlab: 3, IfcRoof: 1, IfcWall: 1 });
      expect(sortie).toMatchObject({ objets: 5, triangles: 60, renouveles: 0, jeuxProprietes: 1 });
      // Le seul jeu est celui du mur : sa surface nette et ses baies (`Fadi_Mur`).
      expect(sortie.contenu.match(/IFCPROPERTYSET\(.*$/gm)).toEqual([expect.stringContaining("'Fadi_Mur'")]);
      expect(sortie.globalIds).toEqual(Object.keys(modele.racine.occurrences).sort().map(id => modele.racine.occurrences[id]!.ifc!.globalId));
      expect(new Set(sortie.globalIds)).toEqual(new Set([panA, panB, sol, autonome, mur]));
      expect(relireIfcStructure(sortie, schema, sortie.contenu).ecarts).toEqual([]);
      const parent = parGuid(toit), relation = parGuid(lien);
      expect(parent.type).toBe("IFCROOF");
      expect(parent.args[6]).toBeNull();
      expect(enumDe(parent.args[8])).toBe("FLAT_ROOF");
      expect(relation.type).toBe("IFCRELAGGREGATES");
      expect(refDe(relation.args[4])).toBe(parent.id);
      const membres = refsDe(relation.args[5]);
      expect(membres).toHaveLength(2);
      expect(new Set(membres)).toEqual(new Set([parGuid(panA).id, parGuid(panB).id]));
      const etages = contenances(parent.id);
      expect(etages).toHaveLength(1);
      expect(etages[0]?.type).toBe("IFCBUILDINGSTOREY");
      expect(etages[0]?.args[9]).toBe(3);
      for (const guid of [panA, panB]) {
        const pan = parGuid(guid);
        expect(pan.type).toBe("IFCSLAB");
        expect(enumDe(pan.args[8])).toBe("ROOF");
        expect(entites.get(refDe(pan.args[6])!)?.type).toBe("IFCPRODUCTDEFINITIONSHAPE");
        expect(contenances(pan.id)).toEqual([]);
      }
      for (const [guid, classe] of [[sol, "IFCSLAB"], [autonome, "IFCROOF"], [mur, "IFCWALL"]] as const) {
        const ordinaire = parGuid(guid);
        expect(ordinaire.type).toBe(classe);
        expect(refDe(ordinaire.args[6])).not.toBeNull();
        expect(contenances(ordinaire.id).map(e => e?.args[9])).toEqual([0]);
        expect(enumDe(ordinaire.args[8])).not.toBe("ROOF");
      }
      contenu = sortie.contenu;
    }
  });

  it("maintient les maillages, puis le local et enfin la baie dans la liste des GUID", () => {
    const { modele } = importer(atelier);
    const murs = poserMurs(modele, [[v3(6, 0, 0), v3(10, 0, 0)]], { epaisseur: 0.2, hauteur: 2.6, reference: "axe" });
    if (!murs.ok) throw new Error(murs.erreur);
    const porte = poserBaie(murs.modele, murs.ids[0]!, {
      genre: "porte", largeur: 0.9, hauteur: 2.1, distance: 1, allege: 0, vantaux: 1, main: "gauche", cote: "gauche",
    });
    if (!porte.ok) throw new Error(porte.erreur);
    const dalle = ajouterRectangle(porte.modele, v3(6, 1, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
    const local = creerLocal(dalle, Object.keys(dalle.racine.faces)[0]!, { numero: "001", nom: "Local" });
    if (!local.ok) throw new Error(local.erreur);
    const { sortie, parGuid } = emettre(local.modele, schema);
    expect(sortie).toMatchObject({ objets: 7, locaux: 1, baies: 1 });
    expect(sortie.globalIds).toHaveLength(9);
    expect(parGuid(toit).type).toBe("IFCROOF");
    expect(sortie.globalIds).not.toContain(toit);
    expect(sortie.globalIds.slice(7).map(g => parGuid(g).type)).toEqual(["IFCSPACE", "IFCDOOR"]);
    expect(relireIfcStructure(sortie, schema, sortie.contenu).ecarts).toEqual([]);
  });

  it("conserve le type ROOF lu en l'absence de lien, sans inventer un parent", () => {
    const source = atelier.replace(aggregation, "").replace("(#20),#14", "(#20,#21,#22),#14");
    const { lecture, resultat, modele } = importer(source);
    const retour = emettre(modele, schema);
    sansParent(retour);
    for (const guid of [panA, panB]) {
      const pan = retour.parGuid(guid);
      expect(enumDe(pan.args[8])).toBe("ROOF");
      expect(retour.contenances(pan.id).map(e => e?.args[9])).toEqual([3]);
    }
    perte(lecture.pertesToitures);
    perte(resultat.pertesToitures);
  });

  it("conserve le lien attesté sans déduire le type ROOF d'un pan qui en est dépourvu", () => {
    const { lecture, resultat, modele } = importer(atelier.replace("#44,$,.ROOF.", "#44,$,$"));
    const { parGuid } = emettre(modele, schema);
    const parent = parGuid(toit), relation = parGuid(lien);
    expect(refDe(relation.args[4])).toBe(parent.id);
    expect(new Set(refsDe(relation.args[5]))).toEqual(new Set([parGuid(panA).id, parGuid(panB).id]));
    expect(enumDe(parGuid(panA).args[8])).not.toBe("ROOF");
    expect(enumDe(parGuid(panB).args[8])).toBe("ROOF");
    perte(lecture.pertesToitures);
    perte(resultat.pertesToitures);
  });

  const autreToit = `#26=IFCROOF('${guidIfc("autre")}',$,'A',$,$,#18,$,$,.FLAT_ROOF.);`;
  const autreLien = `#27=IFCRELAGGREGATES('${guidIfc("autre-lien")}',$,$,$,#26,(#21));`;
  it.each([
    ["deux parents", atelier.replace(aggregation, [aggregation, autreToit, autreLien].join("\n")).replace("(#20),#14", "(#20,#26),#14")],
    ["deux étages", atelier.replace("(#23,#24,#25)", "(#21,#23,#24,#25)")],
    ["membre répété", atelier.replace("(#22,#21)", "(#22,#21,#21)")],
    ["cycle de décomposition", atelier.replace(aggregation, aggregation + "\n" + autreLien.replace("#26,(#21)", "#21,(#20)"))],
    ["référence pendante dans la décomposition", atelier.replace("(#22,#21)", "(#22,#21,#999)")],
    ["référence pendante dans la contenance", atelier.replace("(#20),#14", "(#20,#999),#14")],
    ["placement du toit pendant", atelier.replace("#18,$,$,.FLAT_ROOF.", "#999,$,$,.FLAT_ROOF.")],
    ["placement du pan pendant", atelier.replace("#18,#44,$,.ROOF.", "#999,#44,$,.ROOF.")],
    ["contenance opposée au placement", atelier.replace("(#20),#14", "(#20),#15")],
    ["corps du pan partiellement lisible", atelier.replace("'SweptSolid',(#41)", "'SweptSolid',(#41,#999)")],
    ["cycle entre étage et bâtiment", atelier.replace(aggregation, aggregation + "\n" + autreLien.replace("#26,(#21)", "#14,(#10)"))],
    ["étage répété dans le bâtiment", atelier.replace("(#14,#15)", "(#14,#14,#15)")],
    ["GUID dupliqué", atelier.replace(aggregation, aggregation + "\n" + autreToit.replace(guidIfc("autre"), toit))],
    ["numéro STEP dupliqué", atelier.replace(aggregation, aggregation + "\n" + aggregation)],
  ])("refuse la reconstruction du parent en cas de %s", (_, contenu) => {
    const { lecture, resultat, modele } = importer(contenu);
    const retour = emettre(modele, schema);
    sansParent(retour);
    expect(retour.sortie.objets).toBe(5);
    perte(lecture.pertesToitures);
    perte(resultat.pertesToitures);
  });

  it("ne traite pas le nom d’une propriété comme une identité de toit", () => {
    const entree = atelier.replace("#40=", `#39=IFCPROPERTYSINGLEVALUE('${toit}',$,IFCTEXT('A'),$);\n#40=`);
    const { modele } = importer(entree);
    const retour = emettre(modele, schema);
    expect(retour.parGuid(toit).type).toBe("IFCROOF");
    expect(refDe(retour.parGuid(lien).args[4])).toBe(retour.parGuid(toit).id);
  });

  it("signale le type de toit inconnu et conserve les liens lus", () => {
    const { modele, resultat } = importer(atelier.replace(".FLAT_ROOF.", ".INCONNU."));
    expect(resultat.pertesToitures).toContainEqual({ pan: null, toit, motif: "type-toit-non-represente" });
    const retour = emettre(modele, schema);
    const parent = retour.parGuid(toit);
    expect(enumDe(parent.args[8])).toBe(schema === "IFC2X3" ? "NOTDEFINED" : null);
    expect(refDe(retour.parGuid(lien).args[4])).toBe(parent.id);
  });

  it("ne reconstruit pas de toit sans niveau importé et garde les types lus", () => {
    const r = importerIfcStructure(modeleVide(), lireIfcStructure(atelier), { niveaux: false, georef: false, trame: false }, "toit.ifc");
    expect(r.niveaux).toBe(0);
    perte(r.pertesToitures);
    const retour = emettre(r.modele, schema);
    sansParent(retour);
    for (const guid of [panA, panB]) expect(enumDe(retour.parGuid(guid).args[8])).toBe("ROOF");
    perte(retour.sortie.pertesToitures);
  });

  it.each(["étage du pan", "type non déclaré", "pan nul"])("refuse une lecture JSON altérée avant import : %s", cas => {
    const contenu = cas === "type non déclaré" ? atelier.replace("#44,$,.ROOF.", "#44,$,$") : atelier;
    const lecture = lireIfcStructure(contenu);
    const objet = lecture.objets.findIndex(o => o.globalId === panA);
    const pan = lecture.pansToiture!.findIndex(p => p.pan === panA);
    expect(lecture.objets[objet]?.etage).toBe(guidIfc("etage"));
    expect(lecture.pansToiture![pan]?.roof).toBe(cas !== "type non déclaré");
    const copie = JSON.parse(JSON.stringify(lecture));
    if (cas === "étage du pan") copie.objets[objet].etage = guidIfc("rez");
    else if (cas === "type non déclaré") copie.pansToiture[pan].roof = true;
    else copie.pansToiture[pan] = null;
    const pose = importerIfcStructure(modeleVide(), copie, { niveaux: true, georef: false, trame: false }, "toit.ifc");
    const retour = emettre(pose.modele, schema);
    sansParent(retour);
    expect(retour.sortie.objets).toBe(5);
    if (cas === "type non déclaré") expect(enumDe(retour.parGuid(panA).args[8])).not.toBe("ROOF");
    const dejaLus = new Set(lecture.pertesToitures?.map(p => p.motif));
    expect(pose.pertesToitures?.some(p => p.motif.trim() && !dejaLus.has(p.motif))).toBe(true);
  });

  it("refuse un GUID source remplacé dans la preuve JSON, même si l'identité de l'objet a aussi changé", () => {
    const { modele } = importer(atelier);
    const document = JSON.parse(JSON.stringify(modele));
    const objet = document.racine.occurrences[occurrence(modele, panA).id];
    const autre = guidIfc("pan-remplace");
    expect(objet.donnees.ifc.toiture.pan).toBe(panA);
    objet.donnees.ifc.toiture.pan = autre;
    for (const guid of [panA, autre]) {
      objet.ifc.globalId = guid;
      const relu = lireModelePlanche(document);
      if (!relu) throw new Error("Rechargement du pan refusé");
      const retour = emettre(relu, schema);
      sansParent(retour);
      expect(enumDe(retour.parGuid(guid).args[8])).not.toBe("ROOF");
      expect(retour.sortie.pertesToitures?.some(p => p.pan === guid && p.motif.trim())).toBe(true);
    }
  });

  it.each([toit, lien])("refuse la collision de %s avec le GUID du site créé au retour", id => {
    const site = guidIfc("site");
    const { modele } = importer(atelier.replace(id, site));
    const retour = emettre(modele, schema);
    sansParent(retour);
    expect(retour.parGuid(site).type).toBe("IFCSITE");
    expect(retour.sortie.pertesToitures?.some(p => p.motif.trim() && p.toit === (id === toit ? site : toit))).toBe(true);
  });

  it("renouvelle le GUID du pan en collision avec le site sans le rattacher au toit", () => {
    const site = guidIfc("site");
    const { modele } = importer(atelier.replace(panA, site));
    const retour = emettre(modele, schema);
    expect(retour.parGuid(site).type).toBe("IFCSITE");
    sansParent(retour);
    expect(retour.sortie.renouveles).toBe(1);
    expect(retour.sortie.globalIds).not.toContain(site);
    const autres = new Set([panB, sol, autonome, mur]);
    const nouveaux = retour.sortie.globalIds.filter(g => !autres.has(g));
    expect(nouveaux).toHaveLength(1);
    expect(retour.parGuid(nouveaux[0]!).type).toBe("IFCSLAB");
    expect(retour.sortie.pertesToitures?.some(p => p.motif.trim() && (p.toit === toit || p.pan === site))).toBe(true);
  });

  it("évite également la collision avec le site après copie, avec ou sans le pan initial", () => {
    const site = guidIfc("site");
    const { modele } = importer(atelier.replace(panA, site));
    const original = occurrence(modele, site);
    const double = copier(modele, [original.id], v3(8, 0, 0)).modele;
    for (const m of [double, effacerEntites(double, [original.id]).modele]) {
      const retour = emettre(m, schema);
      expect(retour.parGuid(site).type).toBe("IFCSITE");
      expect(retour.sortie.globalIds).not.toContain(site);
      expect(new Set(retour.sortie.globalIds).size).toBe(retour.sortie.objets);
      sansParent(retour);
      perte(retour.sortie.pertesToitures);
    }
  });

  it("ne transfère pas la preuve à une copie après suppression de l'original, même si le JSON est réadressé", () => {
    const { modele } = importer(atelier);
    const original = occurrence(modele, panA);
    const double = copier(modele, [original.id], v3(10, 0, 0)).modele;
    const restant = effacerEntites(double, [original.id]).modele;
    const copie = occurrence(restant, panA);
    expect(copie.id).not.toBe(original.id);
    const document = JSON.parse(JSON.stringify(restant));
    document.racine.occurrences[copie.id].donnees.ifc.toiture.occurrence = copie.id;
    const modifie = lireModelePlanche(document);
    if (!modifie) throw new Error("Rechargement de la copie refusé");
    for (const m of [restant, modifie]) {
      const retour = emettre(m, schema);
      sansParent(retour);
      expect(enumDe(retour.parGuid(panA).args[8])).not.toBe("ROOF");
      perte(retour.sortie.pertesToitures);
    }
  });

  it.each(["copie", "collision parent", "collision relation", "suppression", "changement d'étage"])(
    "revalide la relation complète à l'export après %s", action => {
      const { modele } = importer(atelier);
      const pan = occurrence(modele, panA);
      const rez = occurrence(modele, sol).niveau!;
      expect(pan.niveau).not.toBe(rez);
      let modifie: Modele;
      if (action === "copie") modifie = copier(modele, [pan.id], v3(10, 0, 0)).modele;
      else if (action === "suppression") modifie = effacerEntites(modele, [pan.id]).modele;
      else if (action === "changement d'étage") modifie = rattacherOccurrencesNiveau(modele, [pan.id], rez).modele;
      else modifie = identifierOccurrencesIfc(modele, {
        [occurrence(modele, mur).id]: { classe: "IfcWall", globalId: action === "collision parent" ? toit : lien },
      }).modele;
      const retour = emettre(modifie, schema);
      sansParent(retour);
      expect(retour.sortie.objets).toBe(action === "copie" ? 6 : action === "suppression" ? 4 : 5);
      expect(retour.parGuid(panB).type).toBe("IFCSLAB");
      if (action === "collision parent" || action === "collision relation") {
        expect(retour.parGuid(action === "collision parent" ? toit : lien).type).toBe("IFCWALL");
      }
      perte(retour.sortie.pertesToitures);
    },
  );
});

describe.each(SCHEMAS_IFC)("Revue D #878 · le refus de toiture vise un pan établi (%s)", schema => {
  // Le sol #23 (FLOOR) est membre d'un assemblage ordinaire, jamais d'un toit.
  const assemblage = `#97=IFCELEMENTASSEMBLY('${guidIfc("assemblage")}',$,'E',$,$,#19,$,$,.FACTORY.,.NOTDEFINED.);`;
  const relation = `#96=IFCRELAGGREGATES('${guidIfc("rel-assemblage")}',$,$,$,#97,(#23));`;
  const source = atelier.replace("#30=", () => `${assemblage}\n${relation}\n#30=`);

  it.each([96, 97])("une dalle ordinaire sous la définition répétée #%i ne reçoit aucun refus de toiture", numero => {
    const { lecture, resultat, modele } = importer(repeterDefinition(source, numero));
    for (const etat of [resultat.modele, modele]) expect(occurrence(etat, sol).donnees?.ifc?.refusToiture).toBeUndefined();
    const retour = emettre(modele, schema);
    for (const etape of [lecture, resultat, retour.sortie]) {
      expect(etape.pertesToitures?.some(p => p.pan === sol) ?? false).toBe(false);
    }
    // Les pans du toit restent attestés.
    for (const pan of [panA, panB]) expect(occurrence(modele, pan).donnees?.ifc?.refusToiture).toBeUndefined();
  });
});

describe.each(SCHEMAS_IFC)("Revue D #878 · seules les identités IfcRoot sont réservées au retour (%s)", schema => {
  it("une source de classification qui a la forme du GlobalId d'un pan ne renouvelle pas ce pan", () => {
    const { modele } = importer(atelier);
    const code = { table: "Table", edition: "2026", source: panA, code: "A1", libelle: "Essai" };
    const classe = classerCode(modele, occurrence(modele, sol).id, code);
    if (!classe.ok) throw new Error("Classification refusée");
    const retour = emettre(classe.modele, schema);
    expect(retour.lignes.some(e => e.type === "IFCCLASSIFICATION" && texteDe(e.args[0]) === panA)).toBe(true);
    expect(retour.lignes.filter(e => e.type === "IFCSLAB" && texteDe(e.args[0]) === panA)).toHaveLength(1);
    expect(retour.sortie.pertesToitures?.some(p => p.motif === "identite-pan-renouvelee") ?? false).toBe(false);
    expect(retour.lignes.filter(e => e.type === "IFCROOF").map(e => texteDe(e.args[0])).sort()).toEqual([autonome, toit].sort());
  });
});
