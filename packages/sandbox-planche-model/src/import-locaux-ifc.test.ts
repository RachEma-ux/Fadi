import { expect, it } from "vitest";
import { ajouterRectangle, ajouterNiveau, v3, exporterIfcStructure, relireIfcStructure, lireStep, texteDe, type SourceLocalIfc, guidIfc, modeleVide, lireModelePlanche, locauxTries, mesurerLocal, creerLocal, modifierLocal,
  appliquer, appliquerDeltaPlanche, composer, deltaPartage, differencePlanche, echelle, effacerEntites, miroir, modelePartage, rendreReserve, rotation, transformer, translation, type Modele,
  importerIfcAvecLocaux, importerIfcLu, apercuLocauxIfc, lireIfcStructure, exporterLocauxIfc, SCHEMAS_IFC, estLocal, lireSaisieLocal } from "./index.js";

const g = guidIfc("espace");
const choix = { niveaux: true, trame: false, georef: false };
const options = { schema: SCHEMAS_IFC[0]!, maintenant: new Date(0), nom: "Essai", georef: false, reference: null };
const source = `ISO-10303-21;
HEADER; FILE_SCHEMA(('IFC4')); ENDSEC;
DATA;
#1=IFCPROJECT('${guidIfc("p")}',$,'P',$,$,$,$,(#40),#2);
#2=IFCUNITASSIGNMENT((#3,#4));
#3=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#4=IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.);
#5=IFCBUILDINGSTOREY('${guidIfc("e")}',$,'N',$,$,#6,$,$,.ELEMENT.,3.);
#28=IFCSITE('${guidIfc("site-test")}',$,'Site',$,$,#29,$,$,.ELEMENT.,$,$,$,$,$);
#29=IFCLOCALPLACEMENT($,#10);
#30=IFCBUILDING('${guidIfc("bat-test")}',$,'B',$,$,#31,$,$,.ELEMENT.,$,$,$);
#31=IFCLOCALPLACEMENT(#29,#10);
#32=IFCRELAGGREGATES('${guidIfc("ps")}',$,$,$,#1,(#28));
#33=IFCRELAGGREGATES('${guidIfc("sb")}',$,$,$,#28,(#30));
#34=IFCRELAGGREGATES('${guidIfc("be")}',$,$,$,#30,(#5));
#6=IFCLOCALPLACEMENT(#31,#7);
#7=IFCAXIS2PLACEMENT3D(#8,$,$);
#8=IFCCARTESIANPOINT((0.,0.,3.));
#9=IFCLOCALPLACEMENT(#6,#10);
#10=IFCAXIS2PLACEMENT3D(#11,$,$);
#11=IFCCARTESIANPOINT((0.,0.,0.));
#12=IFCSPACE('${g}',$,'A',$,$,#9,#13,'Salle',.ELEMENT.,.SPACE.,$);
#13=IFCPRODUCTDEFINITIONSHAPE($,$,(#14));
#14=IFCSHAPEREPRESENTATION(#40,'FootPrint','Curve2D',(#15));
#15=IFCPOLYLINE((#16,#17,#18,#19,#16));
#16=IFCCARTESIANPOINT((0.,0.));
#17=IFCCARTESIANPOINT((2.,0.));
#18=IFCCARTESIANPOINT((2.,4.));
#19=IFCCARTESIANPOINT((0.,4.));
#20=IFCRELAGGREGATES('${guidIfc("a")}',$,$,$,#5,(#12));
#21=IFCPROPERTYSET('${guidIfc("ref")}',$,'Pset_SpaceCommon',$,(#22));
#22=IFCPROPERTYSINGLEVALUE('Reference',$,IFCIDENTIFIER('R12'),$);
#23=IFCRELDEFINESBYPROPERTIES('${guidIfc("num")}',$,$,$,(#12),#21);
#24=IFCELEMENTQUANTITY('${guidIfc("q")}',$,'Qto_SpaceBaseQuantities',$,$,(#25,#26));
#25=IFCQUANTITYLENGTH('Height',$,$,2.75,$);
#26=IFCQUANTITYAREA('NetFloorArea',$,$,7.9,$);
#27=IFCRELDEFINESBYPROPERTIES('${guidIfc("mes")}',$,$,$,(#12),#24);
#40=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-5,#10,$);
ENDSEC;
END-ISO-10303-21;`;
const importer = (texte = source, niveaux = true) =>
  importerIfcAvecLocaux(modeleVide(), new TextEncoder().encode(texte), { ...choix, niveaux }, "essai.ifc");

it("sauvegarde la provenance et relit l'agrégation dans chaque schéma", () => {
  const r = importer();
  const m = lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))!;
  const local = locauxTries(m)[0]!;
  expect(local).toMatchObject({ nom: "Salle", numero: "R12", hauteur: 2.75, ifc: { globalId: g, name: "A", code: null, aireNette: 7.9 } });
  expect(mesurerLocal(m, local)).toMatchObject({ altitude: 3, surface: 8, hauteur: 2.75 });
  for (const schema of SCHEMAS_IFC) {
    const retour = exporterLocauxIfc(m, r, { ...options, schema });
    expect(retour.lignes[0]).toMatchObject({ emis: g, surface: 8, refus: null,
      retour: ["hauteur-non-reemis"] });
    expect(retour.lignes[0]!.motifs).toContain("aireDeclaree-absent");
    expect(() => exporterLocauxIfc(m,r,{ ...options,schema,nom:"autre" },retour.fichier)).toThrow("step-perime");
  }
  expect(() => exporterLocauxIfc(modeleVide(),r,options)).toThrow("modele-perime");
  expect(() => exporterLocauxIfc(m,{ ...r, lignes: [] },options)).toThrow("releve-perime");
  expect(importerIfcAvecLocaux(m,source,choix,"bis").lignes[0]?.refus).toBe("deja-importe");
});

it("ne relâche pas la saisie manuelle et ne fabrique aucun champ", () => {
  const r = importer(source.replace("'Reference'", "'Autre'").replace("'Salle'", "$").replace("'Height'", "'Autre'"));
  const l = locauxTries(r.modele)[0]!;
  expect(l).toMatchObject({ numero: "", nom: "", ifc: { numero: null, longName: null, hauteur: null } });
  expect(mesurerLocal(r.modele,l).hauteur).toBeNull();
  expect(estLocal(l.id, l)).toBe(true);
  expect(estLocal(l.id, { ...l, ifc: undefined })).toBe(false);
  expect(estLocal(l.id, { ...l, ifc: { ...l.ifc, classe: "IFCWALL" } })).toBe(false);
  expect(modifierLocal(r.modele,l.id,{ numero:"", nom:"X" })).toEqual({ ok:false, erreur:"numero" });
  const sans = { ...r.modele, annotations: { ...r.modele.annotations!, locaux: {} } };
  expect(creerLocal(sans,l.face,{ numero:"1", nom:"" })).toEqual({ ok:false, erreur:"face" });
  expect(lireSaisieLocal({ numero:"", nom:"X", usage:"", hauteur:"" })).toEqual({ erreur:"numero" });
});

it("refuse les deux numéros fournis identiques, même si leurs GUID diffèrent", () => {
  const deux = source.replace("#13=IFC", `#41=IFCSPACE('${guidIfc("bis")}',$,$,$,$,#9,#13,$,.ELEMENT.,.SPACE.,$);\n#13=IFC`)
    .replaceAll("(#12)", "(#12,#41)");
  expect(importer(deux).lignes.map(l => l.refus)).toEqual(["numero-pris","numero-pris"]);
  expect(importer(deux.replace(guidIfc("bis"),g)).lignes.map(l => l.refus)).toEqual(["globalid-duplique","globalid-duplique"]);
});

it.each([
  ["#5,(#12)", "#5,(#13)", "agregation-absente"],
  ["#5,(#12)", "#5,(#12,#12)", "agregation-ambigue"],
  ["#5,(#12)", "#1,(#12)", "parent-non-etage"],
  ["#6,#10", "#7,#10", "placement-non-concordant"],
  ["PLACEMENT(#31,#7)", "PLACEMENT(#6,#7)", "placement-non-concordant"],
  [".LENGTHUNIT.,$", ".LENGTHUNIT.,.MILLI.", "unite-longueur-incompatible"],
  ["#19,#16", "#19,#17", "contour-ouvert"],
  ["#17,#18", "#18,#17", "auto-intersection"],
  ["(#15)", "(#15,#15)", "contours-multiples-ou-absents"],
  ["'R12'", "'R123456789012345'", "libelle-trop-long"],
  [g, "abc", "espace-non-concordant"],
  ["(#14)", "(#14,#42)", "trou-en-contact"],
])("refuse sans géométrie orpheline · %s → %s", (a,b,motif) => {
  const t = source.replace(a,b).replace("#40=IFC", `#42=IFCSHAPEREPRESENTATION(#40,'Body','SweptSolid',(#43));
#43=IFCEXTRUDEDAREASOLID(#44,#10,#45,3.);
#44=IFCARBITRARYPROFILEDEFWITHVOIDS(.AREA.,$,#15,(#15));
#45=IFCDIRECTION((0.,0.,1.));
#40=IFC`);
  const r = importer(t);
  expect(r.lignes[0]?.refus).toBe(motif);
  expect(r.modele.racine.faces).toEqual({});
  expect(locauxTries(r.modele)).toHaveLength(0);
  expect(exporterLocauxIfc(r.modele,r,options).lignes[0]?.motifs).toContain(motif);
});

it("ne confond ni classe, ni ordre, ni niveaux homonymes", () => {
  expect(importer(source.replace("IFCSPACE(","IFCZONE(")).lignes).toEqual([]);
  expect(importer(source,false).lignes[0]?.refus).toBe("niveau-non-cree");
  const t = source.replace("#5=IFC", `#50=IFCBUILDINGSTOREY('${guidIfc("autre")}',$,'N',$,$,#6,$,$,.ELEMENT.,0.);\n#5=IFC`);
  const r = importer(t.replace(/DATA;([\s\S]*)ENDSEC;/, (_,bloc:string) => "DATA;" + bloc.split("\n").reverse().join("\n") + "ENDSEC;"));
  expect(r.lignes[0]?.niveauId).toBe(Object.values(r.modele.annotations!.niveaux!).find(n => n.altitude === 3)?.id);
  expect(r.lignes[0]?.refus).toBeNull();
});

it("refuse le STEP tronqué et ne choisit aucune des définitions concurrentes", () => {
  const double = importer(source.replace("#13=IFC","#12=IFC"));
  expect(double.lignes).toEqual([]);
  expect(double.refusDefinitions).toEqual([{ reference:12, motif:"definition-step-dupliquee" }]);
  expect(() => importer(source.slice(0,-20))).toThrow("step-incomplet");
});

it("trace le GUID renouvelé en cas de conflit au retour", () => {
  const r = importer(source.replace(g,guidIfc("projet")));
  const ligne = exporterLocauxIfc(r.modele,r,options).lignes[0]!;
  expect(ligne.retour).toContain("globalid-renouvele");
  expect(ligne.emis).not.toBe(ligne.globalId);
});

it.each([
  ["-0.0078125", "-0.0078125", -0.0078125, -0.007812],
  ["0.", "0.", 0, 0],
  ["$", "3.", null, 3],
] as const)("conserve les cotes distinctes · Elevation %s et placement %s", (elevation,z,coteSource,coteImportee) => {
  const r = importer(source.replace(".ELEMENT.,3.", ".ELEMENT.," + elevation).replace("0.,0.,3.", "0.,0.," + z));
  expect(r.lignes[0]).toMatchObject({ coteSource, coteImportee, referenceEtage:5, referenceRelation:20, refus:null });
  const local = locauxTries(r.modele)[0]!;
  expect(mesurerLocal(r.modele,local).altitude).toBe(coteImportee);
  expect(local.ifc).toMatchObject({ coteSource, coteImportee });
  expect(r.lignes[0]!.motifs.includes("elevation-absente")).toBe(coteSource === null);
  for (const schema of SCHEMAS_IFC) {
    const l = exporterLocauxIfc(r.modele,r,{ ...options,schema }).lignes[0]!;
    expect(l.coteReemise).toBe(coteImportee);
    expect(l.retour).not.toContain("cote-modifiee");
  }
});

it("deux niveaux de même nom et de même cote conservent deux identités", () => {
  const t = source.replace("#5=IFC", `#50=IFCBUILDINGSTOREY('${guidIfc("homonyme")}',$,'N',$,$,#6,$,$,.ELEMENT.,3.);\n#5=IFC`);
  const r = importer(t);
  const niveaux = Object.values(r.modele.annotations!.niveaux!);
  expect(niveaux).toHaveLength(2);
  const lie = niveaux.find(n => n.nom === "N (2)")!;
  expect(r.lignes[0]).toMatchObject({ referenceEtage:5, etageGlobalId:guidIfc("e"), niveauId:lie.id, refus:null });
  expect(mesurerLocal(r.modele,locauxTries(r.modele)[0]!).niveau?.id).toBe(lie.id);
  expect(exporterLocauxIfc(r.modele,r,options).lignes[0]!.retour).not.toContain("etage-perdu");
});

it("refuse un placement en contradiction avec la cote, dans les deux sens", () => {
  for (const t of [source.replace(".ELEMENT.,3.",".ELEMENT.,4."),source.replace("0.,0.,3.","0.,0.,4.")]) {
    expect(importer(t).lignes[0]?.refus).toBeTruthy();
  }
});

// Cas de sauvegarde construit directement pour tester le contrat du document
// indépendamment de l'import. Le plafond visible ne fournit aucune hauteur IFC.
function documentIfc() {
  const a = ajouterNiveau(modeleVide(), { nom: "N", altitude: 3, hauteur: 4 });
  if (!a.ok) throw new Error(a.erreur);
  const sol = ajouterRectangle(a.modele, v3(0,0,3), v3(2,0,0), v3(0,4,0)).modele;
  const plafond = ajouterRectangle(sol, v3(0,0,7), v3(2,0,0), v3(0,4,0)).modele;
  const face = Object.keys(sol.racine.faces)[0]!;
  const ifc: SourceLocalIfc = {
    classe: "IFCSPACE", reference: 12, globalId: g, etageGlobalId: guidIfc("e"),
    referenceEtage: 5, referenceRelation: 20, coteSource: 3, coteImportee: 3, niveauId: a.id,
    name: "A", longName: null, code: "A", numero: null, aireDeclaree: null, aireNette: 7.9, hauteur: null,
  };
  const local = { id: "l100", face, numero: "", nom: "", ifc };
  const modele = { ...plafond, prochainId: 101, annotations: { ...plafond.annotations!, locaux: { l100: local } } };
  return { modele, local, plafond };
}

it("hors raccord · une hauteur mesurable ne remplace pas la déclaration absente", () => {
  const { modele, local, plafond } = documentIfc();
  expect(lireModelePlanche(JSON.parse(JSON.stringify(modele)))).not.toBeNull();
  expect(mesurerLocal(modele,local)).toMatchObject({ surface: 8, hauteur: null, volume: null, origineHauteur: null });
  expect(creerLocal(plafond,local.face,{ numero:"", nom:"Salle" })).toEqual({ ok:false, erreur:"numero" });
  expect(creerLocal(plafond,local.face,{ numero:"A", nom:"" })).toEqual({ ok:false, erreur:"nom" });
  const manuel = creerLocal(plafond,local.face,{ numero:"A", nom:"Salle" });
  if (!manuel.ok) throw new Error(manuel.erreur);
  expect(mesurerLocal(manuel.modele,locauxTries(manuel.modele)[0]!)).toMatchObject({ hauteur: 4, origineHauteur: "mesuree" });
});

it("hors raccord · refuse une provenance incohérente dans le document", () => {
  const { local } = documentIfc();
  for (const modif of [{ referenceEtage: 12 }, { referenceRelation: 5 }, { classe:"IFCZONE" },
    { etageGlobalId:g }, { numero:"01" }, { longName:"Salle" }, { hauteur:0 }, { coteImportee:Infinity }]) {
    expect(estLocal(local.id,{ ...local, ifc: { ...local.ifc, ...modif } }), JSON.stringify(modif)).toBe(false);
  }
});

it.each(SCHEMAS_IFC)("hors raccord · %s conserve Name sans numéro et évite un repli au bâtiment", schema => {
  const { modele } = documentIfc();
  const fichier = exporterIfcStructure(modele,{ ...options, schema });
  expect(fichier.objets).toBe(1);
  expect(fichier.globalIds).toEqual([guidIfc("objet|racine"),g]);
  const espaces = [...lireStep(fichier.contenu).entites.values()].filter(e => e.type === "IFCSPACE");
  expect(espaces).toHaveLength(1);
  expect(texteDe(espaces[0]!.args[2])).toBe("A");
  expect(espaces[0]!.args[7]).toBeNull();
  const sans = { ...modele, annotations: { ...modele.annotations, niveaux: {} } };
  const retour = exporterIfcStructure(sans,{ ...options,schema });
  expect(retour.locaux).toBe(0);
  expect(retour.contenu).not.toContain("=IFCSPACE(");
});

it("ignore DATA et les pseudo-définitions dans les chaînes et commentaires", () => {
  const t = source.replace("HEADER;", "HEADER; FILE_DESCRIPTION(('DATA; #12=IFCSPACE();'),'2;1'); /* DATA; #12= */");
  expect(importer(t).lignes[0]?.refus).toBeNull();
  const double = importer(t.replace("#13=IFC","#12=IFC"));
  expect(double.lignes).toEqual([]);
  expect(double.refusDefinitions).toEqual([{ reference:12, motif:"definition-step-dupliquee" }]);
});

it("refuse au rechargement le doublon de GlobalId, avant toute réutilisation du support", () => {
  const { modele } = importer();
  const local = locauxTries(modele)[0]!;
  const copie = JSON.parse(JSON.stringify(modele));
  copie.annotations.locaux.bis = { ...local, id:"bis" };
  const motifs: string[] = [];
  expect(lireModelePlanche(copie,m => motifs.push(m))).toBeNull();
  expect(motifs).toEqual(["globalid-local-ifc-duplique"]);
});

/** Enregistrée puis relue : la Planche s'ouvre, et le local se mesure pareil. */
const relue = (m: Modele): Modele => {
  const texte = JSON.stringify(m), lu = lireModelePlanche(JSON.parse(texte));
  expect(lu).not.toBeNull();
  expect(JSON.stringify(lu)).toBe(texte);
  return lu!;
};
it("un sol importé déplacé ou tourné garde sa surface, avant et après rechargement", () => {
  const { modele } = importer(), local = locauxTries(modele)[0]!, s = local.ifc!.support!;
  const quart = rotation(v3(0,0,0),v3(0,0,1),Math.PI/2);
  for (const [cas, matrice, niveau] of [["déplacé",translation(v3(12.3456789,-7.1,0)),true],["tourné",rotation(v3(1,1,0),v3(0,0,1),0.7),true],
    ["les deux",composer(translation(v3(5,5,0)),quart),true],["monté hors étage",translation(v3(0,0,1)),false]] as const) {
    const m = relue(transformer(modele,[s.occurrence],matrice).modele), mesure = mesurerLocal(m,locauxTries(m)[0]!);
    expect(mesure, cas).toMatchObject({ etat: "ferme", surface: 8, hauteur: 2.75 });
    expect(mesure.niveau?.id ?? null, cas).toBe(niveau ? local.ifc!.niveauId : null);
    const attendu = appliquer(matrice,v3(1,2,3));
    expect(mesure.centre!.x, cas).toBeCloseTo(attendu.x,6);
    expect(mesure.centre!.y, cas).toBeCloseTo(attendu.y,6);
    // Réexporté à sa nouvelle place ; sans étage, le sol reste un objet : rien ne disparaît.
    const sortie = exporterIfcStructure(m,options);
    expect(sortie.contenu.includes("=IFCSPACE("), cas).toBe(niveau);
    expect(sortie.objets, cas).toBe(niveau ? 0 : 1);
  }
});
it("un sol importé dont la forme change passe « non évalué » avec son motif, et la Planche reste lisible", () => {
  const { modele } = importer(), local = locauxTries(modele)[0]!, s = local.ifc!.support!;
  const deforme = JSON.parse(JSON.stringify(modele));
  const c = deforme.definitions[s.definition].contenu;
  c.sommets[c.faces[local.face].exterieur[0]].position.x -= 1;
  for (const [cas, m, etat] of [
    ["déformé",deforme,"contour-modifie"],
    ["agrandi",transformer(modele,[s.occurrence],echelle(v3(0,0,0),v3(2,1,1))).modele,"contour-modifie"],
    ["miroir",transformer(modele,[s.occurrence],miroir(v3(0,0,0),v3(1,0,0))).modele,"contour-modifie"],
    ["incliné",transformer(modele,[s.occurrence],rotation(v3(0,0,3),v3(1,0,0),0.3)).modele,"non-horizontal"],
    ["effacé",effacerEntites(modele,[s.occurrence]).modele,"contour-ouvert"],
  ] as const) {
    const lu = relue(m as Modele);
    expect(mesurerLocal(lu,locauxTries(lu)[0]!), cas).toMatchObject({ etat, surface: null, niveau: null });
    expect(exporterIfcStructure(lu,options).contenu, cas).not.toContain("=IFCSPACE(");
  }
});
it("session : l'invité mesure le local sans rien qui dise d'où vient son sol ; l'hôte garde tout", () => {
  const { modele } = importer(source.replace("'A',$,$,#9","'12 rue Témoin',$,$,#9"));
  const local = locauxTries(modele)[0]!, s = local.ifc!.support!;
  const partage = modelePartage(modele,null), vu = locauxTries(partage)[0]!;
  expect(Object.keys(vu.ifc!.support!).sort()).toEqual(["definition","empreinte","occurrence"]);
  expect(vu.ifc).toMatchObject({ coteSource: null, coteImportee: null, name: null, longName: null, numero: null, code: null, aireNette: 7.9 });
  expect(JSON.stringify(partage)).not.toContain("12 rue Témoin");
  expect(mesurerLocal(relue(partage),vu)).toMatchObject({ etat: "ferme", surface: 8 });
  expect(modelePartage(partage,null)).toBe(partage);
  // L'opération d'import suit la même règle et mène au même dessin.
  const delta = deltaPartage(differencePlanche(modeleVide(),modele)!,null);
  expect(JSON.stringify(delta)).not.toContain("12 rue Témoin");
  expect(differencePlanche(appliquerDeltaPlanche(modeleVide(),delta),partage)).toBeNull();
  // L'invité renomme le local et déplace le sol : l'hôte reçoit les deux et garde sa provenance.
  const renomme = modifierLocal(partage,vu.id,{ numero: vu.numero, nom: "Atelier" });
  if (!renomme.ok) throw new Error(renomme.erreur);
  const change = transformer(renomme.modele,[s.occurrence],translation(v3(3,0,0))).modele;
  const rendu = rendreReserve(change,modele,null), chezHote = locauxTries(rendu)[0]!;
  expect(chezHote.nom).toBe("Atelier");
  expect(chezHote.ifc).toEqual(local.ifc);
  expect(mesurerLocal(rendu,chezHote)).toMatchObject({ etat: "ferme", surface: 8 });
  // Déformé : l'empreinte de l'ancienne forme ne part plus, l'invité lit « non évalué » lui aussi.
  const deforme = JSON.parse(JSON.stringify(modele));
  deforme.definitions[s.definition].contenu.sommets[deforme.definitions[s.definition].contenu.faces[local.face].exterieur[0]].position.x -= 1;
  const p2 = modelePartage(deforme,null);
  expect(locauxTries(p2)[0]!.ifc!.support).toEqual({ occurrence: s.occurrence, definition: s.definition });
  expect(mesurerLocal(p2,locauxTries(p2)[0]!)).toMatchObject({ etat: "contour-modifie", surface: null });
});
it("un fichier importé deux fois ne double aucun local", () => {
  const r = importer(), bis = importerIfcAvecLocaux(r.modele,new TextEncoder().encode(source),choix,"essai.ifc");
  expect(bis.lignes.map(l => l.refus)).toEqual(["deja-importe"]);
  expect(locauxTries(bis.modele)).toHaveLength(1);
});

it("ne retire que les répétitions exactes consécutives", () => {
  const texte = source.replace("#17,#18,#19,#16","#17,#17,#18,#19,#16,#16");
  const r = importer(texte);
  expect(r.lignes[0]?.surface).toBe(8);
  expect(locauxTries(r.modele)[0]!.ifc!.support!.brutes![0]).toHaveLength(7);
  // Le fichier déclare une précision plus fine que l'écart : les deux sommets sont voulus, le contour reste refusé.
  expect(importer(texte.replace("#17,#17","#17,#41").replace("#40=","#41=IFCCARTESIANPOINT((2.,0.000000001));\n#40=").replace("1.E-5","1.E-10"))
    .lignes[0]?.refus).toMatch(/^sommets-sous-tolerance .*distance 1e-9 m$/);
  expect(importer(texte.replace("#17,#17","#17,#19")).lignes[0]?.refus).toBe("sommet-repete");
});

it("réunit deux sommets voisins sous la tolérance du fichier, et le dit", () => {
  const double = (y: string, precision: string) => source.replace("#17,#18,#19,#16","#17,#41,#18,#19,#16")
    .replace("#40=",`#41=IFCCARTESIANPOINT((2.,${y}));\n#40=`).replace("1.E-5",precision);
  for (const [y, precision] of [["0.000000001","1.E-5"],["0.000000001","$"],["0.000005","1.E-5"]] as const) {
    const r = importer(double(y,precision));
    expect(r.lignes[0], `${y} ${precision}`).toMatchObject({ refus: null, nettoye: true, surface: 8 });
    // Les sommets du fichier restent gardés tels quels dans la provenance.
    expect(locauxTries(r.modele)[0]!.ifc!.support!.brutes![0]).toHaveLength(6);
  }
  expect(importer().lignes[0]).toMatchObject({ refus: null, nettoye: false });
  // Sans Precision, la tolérance est 1e-6 m ; une Precision d'un mètre ne fait disparaître aucun vrai sommet.
  expect(importer(double("0.000005","$")).lignes[0]?.nettoye).toBe(false);
  expect(importer(double("0.5","1.")).lignes[0]).toMatchObject({ refus: null, nettoye: false, surface: 8 });
});

it("donne le même contour nettoyé quel que soit le sommet de départ, et garde un étranglement refusé", () => {
  const points = (liste: string) => source.replace("#16,#17,#18,#19,#16",liste)
    .replace("#40=","#41=IFCCARTESIANPOINT((2.,0.000000001));\n#40=");
  const contour = (texte: string) => {
    const r = importer(texte), sol = r.modele.definitions[locauxTries(r.modele)[0]!.ifc!.support!.definition]!.contenu;
    return Object.values(sol.sommets).map(({ position: p }) => JSON.stringify([p.x,p.y])).sort();
  };
  const attendu = ["[0,0]","[0,4]","[2,0]","[2,4]"];
  for (const liste of ["#16,#17,#41,#18,#19,#16","#41,#18,#19,#16,#17,#41","#17,#16,#19,#18,#41,#17"])
    expect(contour(points(liste)), liste).toEqual(attendu);
  // Proches mais non voisins : le contour se touche lui-même, il n'est pas réparé.
  const etrangle = points("#16,#17,#18,#41,#19,#16");
  expect(importer(etrangle).lignes[0]?.refus).toMatch(/^sommets-sous-tolerance/);
});

it("relit un trou explicite et refuse les vides dégénérés, extérieurs ou en contact", () => {
  const t = source.replace("(#14)","(#14,#42)").replace("#40=",`#42=IFCSHAPEREPRESENTATION(#40,'Body','SweptSolid',(#43));
#43=IFCEXTRUDEDAREASOLID(#44,#10,#45,3.);
#44=IFCARBITRARYPROFILEDEFWITHVOIDS(.AREA.,$,#15,(#46));
#45=IFCDIRECTION((0.,0.,1.));
#46=IFCPOLYLINE((#47,#48,#49,#47));
#47=IFCCARTESIANPOINT((0.5,1.));
#48=IFCCARTESIANPOINT((1.5,1.));
#49=IFCCARTESIANPOINT((0.5,2.));
#40=`);
  const r = importer(t);
  expect(r.lignes[0]?.surface).toBe(7.5);
  for (const schema of SCHEMAS_IFC) {
    const retour = exporterLocauxIfc(r.modele,r,{ ...options,schema });
    expect(retour.lignes[0]?.retour).toEqual(["hauteur-non-reemis"]);
    expect(importer(retour.fichier.contenu).lignes[0]).toMatchObject({ surface:7.5, aireNette:7.9, aireDeclaree:null });
  }
  expect(importer(t.replace("#48,#49","#48,#48")).lignes[0]?.refus).toBe("trou-degenere");
  expect(importer(t.replace("0.5,1.","0.,1.")).lignes[0]?.refus).toBe("trou-en-contact");
  expect(importer(t.replaceAll("0.5,","3.5,").replace("1.5,","4.5,")).lignes[0]?.refus).toBe("trou-hors-surface");
});

it.each(SCHEMAS_IFC)("raccord lecteur %s · le séparateur commenté et le nom de propriété ne changent pas l’identité", schema => {
  const t = source.replace("'IFC4'", "'" + schema + "'");
  for (const texte of [
    t.replace("#20=", "#20/* note */="),
    t.replace("'Reference'", "'" + g + "'"),
  ]) {
    expect.soft(importer(texte).lignes[0]).toMatchObject({ globalId:g, refus:null, surface:8 });
  }
});

it.each(SCHEMAS_IFC)("raccord lecteur %s · aucun gagnant, seul le local dépendant est refusé", schema => {
  const bis = guidIfc("autre");
  const t = source.replace("'IFC4'", "'" + schema + "'").replace("#13=IFC", `#41=IFCSPACE('${bis}',$,'B',$,$,#9,#42,'Bureau',.ELEMENT.,.SPACE.,$);
#42=IFCPRODUCTDEFINITIONSHAPE($,$,(#43));
#43=IFCSHAPEREPRESENTATION(#40,'FootPrint','Curve2D',(#44));
#44=IFCPOLYLINE((#16,#17,#18,#19,#16));
#45=IFCRELAGGREGATES('${guidIfc("autre-lien")}',$,$,$,#5,(#41));
#13=IFC`);
  for (const [id, contenu] of [
    [20, `IFCRELAGGREGATES('${guidIfc("autre-parent")}',$,$,$,#1,(#12))`],
    [15, "IFCPOLYLINE((#16,#17,#18,#16))"],
    [26, "IFCQUANTITYAREA('NetFloorArea',$,$,9.,$)"],
  ] as const) {
    const variante = "#" + id + "/* note */=" + contenu + ";";
    const ligne = t.split("\n").find(l => l.startsWith("#" + id + "="))!;
    for (const paire of [[ligne,variante],[variante,ligne]]) {
      const r = importer(t.replace(ligne,paire.join("\n")));
      expect(r.refusDefinitions).toEqual([{ reference:id, motif:"definition-step-dupliquee" }]);
      expect(r.lignes).toMatchObject([
        { globalId:g, refus:"definition-step-dupliquee", localId:null, surface:null },
        { globalId:bis, refus:null, surface:8 },
      ]);
      expect(locauxTries(r.modele)).toHaveLength(1);
    }
  }
});

it("raccord lecteur · une référence répétée hors du chemin du local reste signalée et liée au relevé", () => {
  const intact = importer();
  const texte = source.replace("#40=", `#51=IFCCARTESIANPOINT((1.,0.));
#51/* note */=IFCCARTESIANPOINT((2.,0.));
#51=IFCCARTESIANPOINT((3.,0.));
#40=`);
  const r = importer(texte);
  expect(r.lignes).toEqual(intact.lignes);
  expect(r.refusDefinitions).toEqual([{ reference:51, motif:"definition-step-dupliquee" }]);
  expect(exporterLocauxIfc(r.modele,r,options).refusDefinitions).toEqual(r.refusDefinitions);
  expect(() => exporterLocauxIfc(r.modele,{ ...r, refusDefinitions:[] },options)).toThrow("releve-perime");
});

function deuxBureaux(schema: string, numero: string) {
  const bis = guidIfc("bureau");
  const t = source.replace("'IFC4'", "'" + schema + "'").replace("#40=", `#41=IFCSPACE('${bis}',$,'B',$,$,#9,#42,'Bureau',.ELEMENT.,.SPACE.,$);
#42=IFCPRODUCTDEFINITIONSHAPE($,$,(#43));
#43=IFCSHAPEREPRESENTATION(#40,'FootPrint','Curve2D',(#44));
#44=IFCPOLYLINE((#45,#46,#47,#48,#45));
#45=IFCCARTESIANPOINT((3.,0.));
#46=IFCCARTESIANPOINT((6.,0.));
#47=IFCCARTESIANPOINT((6.,4.));
#48=IFCCARTESIANPOINT((3.,4.));
#49=IFCRELAGGREGATES('${guidIfc("lien-b")}',$,$,$,#5,(#41));
#50=IFCPROPERTYSET('${guidIfc("jeu-b")}',$,'Pset_SpaceCommon',$,(#51));
#51=IFCPROPERTYSINGLEVALUE('Reference',$,IFCIDENTIFIER('${numero}'),$);
#52=IFCRELDEFINESBYPROPERTIES('${guidIfc("num-b")}',$,$,$,(#41),#50);
#40=`);
  return { t, bis };
}

for (const numero of ["R12", "R13"]) {
  for (const variante of ["identique", "quantité avant", "quantité après"]) {
    it.each(SCHEMAS_IFC)(`R2 %s · #23 ${variante}, B en ${numero}`, schema => {
      const { t, bis } = deuxBureaux(schema, numero);
      const conflit = numero === "R12";
      const avant = importer(t);
      expect(avant.lignes.map(l => l.refus)).toEqual(conflit ? ["numero-pris","numero-pris"] : [null,null]);
      const ligne = t.split("\n").find(l => l.startsWith("#23="))!;
      const autre = variante === "identique" ? ligne : ligne.replace("#21", "#24");
      const paire = variante === "quantité avant" ? [autre,ligne] : [ligne,autre];
      const r = importer(t.replace(ligne, paire.join("\n")));
      expect(r.refusDefinitions).toEqual([{ reference:23, motif:"definition-step-dupliquee" }]);
      expect(r.lignes).toMatchObject([
        { globalId:g, refus:"definition-step-dupliquee", localId:null, surface:null },
        conflit ? { globalId:bis, refus:"numero-pris", localId:null, surface:null }
          : { globalId:bis, numero, refus:null, surface:12, referenceEtage:5, referenceRelation:49 },
      ]);
      expect(locauxTries(r.modele).map(l => l.ifc?.globalId)).toEqual(conflit ? [] : [bis]);
    });
  }
}

for (const ids of [[21], [22], [21,22], [21,23], [22,23], [21,22,23]]) {
  for (const numero of ["R12","R13"]) {
    it.each(SCHEMAS_IFC)(`R3 %s · doublons ${ids.join("+")}, B en ${numero}`, schema => {
      const { t, bis } = deuxBureaux(schema, numero);
      const conflit = numero === "R12";
      const avant = importer(t);
      expect(avant.lignes.map(l => l.refus)).toEqual(conflit ? ["numero-pris","numero-pris"] : [null,null]);
      const double = t.split("\n").flatMap(l => ids.some(id => l.startsWith("#" + id + "=")) ? [l,l] : [l]);
      const r = importer(double.join("\n"));
      expect(r.refusDefinitions.map(d => d.reference)).toEqual(ids);
      expect(r.lignes).toMatchObject([
        { globalId:g, numero:null, refus:"definition-step-dupliquee", localId:null, surface:null },
        conflit ? { globalId:bis, refus:"numero-pris", localId:null, surface:null }
          : { globalId:bis, numero, refus:null, surface:12, referenceEtage:5, referenceRelation:49 },
      ]);
      expect(locauxTries(r.modele).map(l => l.ifc?.globalId)).toEqual(conflit ? [] : [bis]);
    });
  }
}

it.each(SCHEMAS_IFC)("R3 %s · les deux numéros concurrents restent réservés dans les deux ordres", schema => {
  for (const numero of ["R12", "R14"]) {
    const { t } = deuxBureaux(schema, numero);
    const ligne = t.split("\n").find(l => l.startsWith("#22="))!;
    const autre = ligne.replace("R12", " r14 ");
    for (const paire of [[ligne,autre],[autre,ligne]]) {
      const r = importer(t.replace(ligne,paire.join("\n")));
      expect(r.lignes.map(l => l.refus)).toEqual(["definition-step-dupliquee","numero-pris"]);
      expect(locauxTries(r.modele)).toHaveLength(0);
    }
  }
});

it("un espace dont le repère n'est pas relié au plan est dit avec son étage et son aire déclarée, jamais posé", () => {
  const avec = (valeur: string, aire = "") => {
    const texte = source.replace("ENDSEC;\nEND-ISO", `#50=IFCPROPERTYSET('${guidIfc("piece")}',$,'Fadi_Piece',$,(#51${aire ? ",#53" : ""}));
#51=IFCPROPERTYSINGLEVALUE('RepereRelieAuPlan',$,${valeur},$);
#52=IFCRELDEFINESBYPROPERTIES('${guidIfc("rel-piece")}',$,$,$,(#12),#50);
${aire ? `#53=IFCPROPERTYSINGLEVALUE('AireDeclaree',$,IFCAREAMEASURE(${aire}),$);\n` : ""}ENDSEC;
END-ISO`);
    const r = importerIfcLu(modeleVide(), { octets: new TextEncoder().encode(texte), texte, lecture: lireIfcStructure(texte) }, choix, "essai.ifc");
    return { ...r.locaux!, locaux: locauxTries(r.modele).length };
  };
  expect(avec("IFCBOOLEAN(.F.)", "12.5")).toMatchObject({ locaux: 0, crees: 0, refuses: [], nonPoses: [{ etage: "N", nom: "A Salle", aire: 12.5 }] });
  // Aire absente : non donnée, jamais zéro ni l'aire du contour.
  expect(avec("IFCBOOLEAN(.F.)").nonPoses).toEqual([{ etage: "N", nom: "A Salle", aire: null }]);
  // Une valeur illisible ne prouve pas que le repère est celui du plan.
  expect(avec("IFCLABEL('non')")).toMatchObject({ locaux: 0, nonPoses: [{ nom: "A Salle" }] });
  expect(avec("IFCBOOLEAN(.T.)")).toMatchObject({ locaux: 1, crees: 1, nonPoses: [] });
});

it("annonce avant l'import le sort des locaux, puis importe d'après la lecture déjà faite", () => {
  const lire = (texte: string) => ({ octets: new TextEncoder().encode(texte), texte, lecture: lireIfcStructure(texte) });
  const autre = (id: number, nom: string, points: string) => `#${id}=IFCSPACE('${guidIfc(nom)}',$,'${nom}',$,$,#9,#${id + 1},'Local ${nom}',.ELEMENT.,.SPACE.,$);
#${id + 1}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${id + 2}));
#${id + 2}=IFCSHAPEREPRESENTATION(#40,'FootPrint','Curve2D',(#${id + 3}));
#${id + 3}=IFCPOLYLINE((${points}));
#${id + 4}=IFCRELAGGREGATES('${guidIfc(`rel ${nom}`)}',$,$,$,#5,(#${id}));
`;
  const trois = lire(source.replace("ENDSEC;\nEND-ISO", `#60=IFCCARTESIANPOINT((2.,0.000001));
${autre(50, "N1", "#16,#17,#60,#18,#19,#16")}${autre(70, "X1", "#16,#17,#16,#17,#16")}ENDSEC;
END-ISO`));
  const vide = modeleVide();
  const bilan = { crees: 2, dejaImportes: 0, nettoyes: ["N1 Local N1"], refuses: [{ nom: "X1 Local X1", motif: "sommet-repete" }], definitionsRepetees: 0,
    nonPoses: [], recouvrements: [{ etage: "N", noms: ["A Salle", "N1 Local N1"], aire: 8 }] };
  expect(apercuLocauxIfc(vide, trois, choix)).toEqual(bilan);
  const r = importerIfcLu(vide, trois, choix, "trois.ifc");
  expect(r.locaux).toEqual(bilan);
  // La provenance porte l'empreinte des octets reçus, comme l'import qui lit lui-même le fichier.
  const direct = importerIfcAvecLocaux(vide, trois.octets, choix, "trois.ifc");
  expect(r.modele).toEqual(direct.modele);
  // Second import : déjà importés, donc ni créés, ni comptés comme refusés.
  expect(apercuLocauxIfc(r.modele, trois, choix)).toEqual({ ...bilan, crees: 0, dejaImportes: 2, nettoyes: [], recouvrements: [] });
  // Sans les niveaux : refusés, avec l'étage pour motif.
  expect(apercuLocauxIfc(vide, trois, { ...choix, niveaux: false })?.refuses.map((x) => x.motif)).toEqual(["niveau-non-cree", "niveau-non-cree", "niveau-non-cree"]);
  // Fin du fichier manquante : les objets s'importent, les locaux ne sont pas évalués.
  const coupe = lire(source.replace("ENDSEC;\nEND-ISO-10303-21;", "ENDSEC;"));
  expect(importerIfcLu(vide, coupe, choix, "coupe.ifc")).toMatchObject({ locaux: null, niveaux: 1 });
});

it("le numéro d'un local importé survit à l'export, modifié ou non, et le texte d'origine reste", () => {
  const m = importer().modele, id = locauxTries(m)[0]!.id;
  const change = (c: Parameters<typeof modifierLocal>[2]) => {
    const r = modifierLocal(m, id, c);
    if (!r.ok) throw new Error(JSON.stringify(r));
    return r.modele;
  };
  for (const schema of SCHEMAS_IFC) {
    const retour = (x: Modele) => {
      const [l] = locauxTries(importer(exporterIfcStructure(x, { ...options, schema }).contenu).modele);
      return [l?.numero, l?.nom, l?.ifc?.name];
    };
    expect([retour(m), retour(change({ numero: "B-77", nom: "Bureau neuf" }))])
      .toEqual([["R12", "Salle", "A"], ["B-77", "Bureau neuf", "A"]]);
  }
});

it("pose les locaux ensemble : le dessin existant n'est pas reconstruit pour chacun d'eux", () => {
  const plusieurs = (n: number) => {
    const reperes: string[] = [];
    let espaces = "";
    for (let i = 0; i < n; i++) {
      const b = 1000 + 10 * i, x = 5 * i;
      reperes.push(`#${b}`);
      espaces += `#${b}=IFCSPACE('${guidIfc(`e${i}`)}',$,'A${i}',$,$,#9,#${b + 1},'Salle ${i}',.ELEMENT.,.SPACE.,$);
#${b + 1}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${b + 2}));
#${b + 2}=IFCSHAPEREPRESENTATION(#40,'FootPrint','Curve2D',(#${b + 3}));
#${b + 3}=IFCPOLYLINE((#${b + 4},#${b + 5},#${b + 6},#${b + 4}));
#${b + 4}=IFCCARTESIANPOINT((${x}.,0.));
#${b + 5}=IFCCARTESIANPOINT((${x + 4}.,0.));
#${b + 6}=IFCCARTESIANPOINT((${x + 4}.,4.));
`;
    }
    return source.replace(/#12=[\s\S]*?(?=#40=)/, `${espaces}#20=IFCRELAGGREGATES('${guidIfc("a")}',$,$,$,#5,(${reperes.join(",")}));\n`);
  };
  const lectures = (n: number) => {
    const base = importer(source.replace(`'${g}'`, `'${guidIfc("ancien")}'`)).modele;
    let lues = 0;
    const definitions = Object.fromEntries(Object.entries(base.definitions).map(([id, d]) =>
      [id, Object.defineProperty({ ...d }, "contenu", { enumerable: true, get: () => { lues++; return d.contenu; } })]));
    const texte = plusieurs(n);
    const r = importerIfcLu({ ...base, definitions }, { octets: new TextEncoder().encode(texte), texte, lecture: lireIfcStructure(texte) }, choix, "n.ifc");
    expect(r.locaux).toMatchObject({ crees: n, refuses: [] });
    const locaux = locauxTries(r.modele);
    expect(locaux).toHaveLength(n + 1);
    expect(new Set(locaux.flatMap((l) => [l.id, l.face, l.ifc!.support?.occurrence, l.ifc!.support?.definition])).size).toBe(4 * (n + 1));
    expect(locaux.filter((l) => l.nom !== "Salle").every((l) => mesurerLocal(r.modele, l).surface === 8)).toBe(true);
    return lues;
  };
  expect(lectures(12)).toBe(lectures(2));
});

it.each(SCHEMAS_IFC)("%s : la Planche aux locaux importés s'exporte ; numéro, aires et aire déclarée comptés à la relecture", (schema) => {
  const modele = importer().modele;
  const x = exporterIfcStructure(modele, { ...options, schema });
  const r = relireIfcStructure(x, schema, x.contenu);
  expect(r.ecarts).toEqual([]);
  expect(r.identique).toBe(true);
  expect(r.jeuxProprietes).toBeGreaterThan(0);
});
