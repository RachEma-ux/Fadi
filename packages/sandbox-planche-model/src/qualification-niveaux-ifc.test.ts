import { describe, expect, it } from "vitest";
import { REGLAGES_DEFAUT } from "./annotations.js";
import { lireModelePlanche } from "./delta.js";
import { globalIdNiveau, guidIfc } from "./echanges-ifc.js";
import { ajouterRectangle, grouper, modeleVide, modifierAnnotations, rattacherOccurrencesNiveau, type Modele } from "./geometrie-libre.js";
import { lireStep, refDe, refsDe, texteDe } from "./ifc-step.js";
import { exporterIfcStructure, importerIfcStructure, lireIfcStructure, SCHEMAS_IFC, type SchemaIfc } from "./ifc-structure.js";
import { creerLocal } from "./locaux.js";
import { ajouterNiveau } from "./niveaux.js";
import { qualifierNiveauxIfc } from "./qualification-niveaux-ifc.js";
import { v3 } from "./vecteur.js";

type Entree = Parameters<typeof qualifierNiveauxIfc>[0];
type Preuve = Entree["preuves"][number];

function exporter(modele: Modele, schema: SchemaIfc, reference = 0) {
  return exporterIfcStructure(modele, { schema, nom: "Témoin synthétique", maintenant: new Date(0), georef: true, reference });
}

function declarerRepere(modele: Modele) {
  return modifierAnnotations(modele, a => {
    a.reglages = { ...REGLAGES_DEFAUT, pointDeBase: { e: 2600120, n: 1199870, systeme: "EPSG:2056", systemeVertical: "LN02", rotation: 30 } };
  }).modele;
}

/** Niveaux synthétiques sans données P.118. Toutes les variantes STEP restent en mémoire. */
function temoin(schema: SchemaIfc = "IFC4") {
  const base = declarerRepere(modeleVide());
  const rez = ajouterNiveau(base, { nom: "Rez", altitude: 0, hauteur: 3 });
  if (!rez.ok) throw new Error(rez.erreur);
  const haut = ajouterNiveau(rez.modele, { nom: "Haut", altitude: 3, hauteur: 3 });
  if (!haut.ok) throw new Error(haut.erreur);
  const preuves: Preuve[] = [rez, haut].map(({ id }, i) => ({
    sourceId: "source-" + i, planId: "source-" + i, niveauId: id, altitude: i * 3,
    unite: "m", repere: "local", datum: "LN02", reference: 0, temoins: [],
  }));
  const modele = haut.modele;
  const contenu = exporter(modele, schema).contenu;
  return { piece: "piece-synthetique", version: "version-1", modele, schema, contenu, preuves };
}

describe("LOD-P4 · niveaux de la Planche", () => {
  it.each(SCHEMAS_IFC)("%s · un étage exclu pour doublon ne disqualifie pas son voisin", schema => {
    const entree = temoin(schema);
    const haut = guidIfc(`niveau|${entree.preuves[1]!.niveauId}`);
    const ligne = entree.contenu.split("\n").find(s => s.includes(`=IFCBUILDINGSTOREY('${haut}'`))!;
    const contenu = entree.contenu.replace(ligne, () => ligne + "\n" + ligne);
    const [rez, etage] = qualifierNiveauxIfc({ ...entree, contenu }).lignes;
    expect(etage?.motifs).toContain("definition-step-dupliquee");
    expect(etage?.zLocal).toBe(false);
    expect(rez).toMatchObject({ identite: true, zLocal: true, altitudeLocaleMetres: 0 });
    expect(rez?.motifs).not.toContain("definition-step-dupliquee");
  });

  it.each(SCHEMAS_IFC)("%s · étage vide identifié par GlobalId, zéro explicite et datum distinct du Z local", schema => {
    const entree = temoin(schema);
    const avant = structuredClone(entree);
    const rapport = qualifierNiveauxIfc(entree);
    expect(rapport.acceptationP118).toBe("NE");
    expect(rapport.lignes).toHaveLength(2);
    for (const p of entree.preuves) {
      const ligne = rapport.lignes.find(l => l.sourceId === p.sourceId);
      expect(ligne).toMatchObject({
        niveauId: p.niveauId, globalId: guidIfc(`niveau|${p.niveauId}`), identite: true, zLocal: true,
        unite: true, elevation: true, placement: true, datum: schema !== "IFC2X3", conserve: false,
      });
      if (schema === "IFC2X3") expect(ligne?.motifs).toContain("datum-absent");
    }
    expect(entree).toEqual(avant);
  });

  it.each(SCHEMAS_IFC)("%s · un IfcSpace agrégé suffit à occuper le rez même sans contenance directe", schema => {
    const entree = temoin(schema);
    const rez = entree.preuves[0]!.niveauId;
    const haut = entree.preuves[1]!.niveauId;
    expect(qualifierNiveauxIfc(entree).lignes.find(l => l.niveauId === rez)).toMatchObject({ identite: true, zLocal: true });

    const sol = ajouterRectangle(entree.modele, v3(0, 0, 0), v3(3, 0, 0), v3(0, 3, 0)).modele;
    const local = creerLocal(sol, Object.keys(sol.racine.faces)[0]!, { numero: "001", nom: "Séjour", usage: "Habitation" });
    if (!local.ok) throw new Error(local.erreur);
    const contenu = exporter(local.modele, schema).contenu;
    const entites = [...lireStep(contenu).entites.values()];
    const etage = entites.find(e => e.type === "IFCBUILDINGSTOREY" && texteDe(e.args[0]) === guidIfc(`niveau|${rez}`));
    const espace = entites.find(e => e.type === "IFCSPACE" && texteDe(e.args[2]) === "001");
    if (!etage || !espace) throw new Error("Étage ou local absent du STEP");
    expect(entites.filter(e => e.type === "IFCRELAGGREGATES" && refDe(e.args[4]) === etage.id
      && refsDe(e.args[5]).includes(espace.id))).toHaveLength(1);
    expect(entites.filter(e => e.type === "IFCRELCONTAINEDINSPATIALSTRUCTURE" && refDe(e.args[5]) === etage.id)).toHaveLength(0);

    const { lignes } = qualifierNiveauxIfc({ ...entree, modele: local.modele, contenu });
    expect(lignes.find(l => l.niveauId === haut)).toMatchObject({ identite: true, zLocal: true });
    const occupe = lignes.find(l => l.niveauId === rez);
    expect(occupe).toMatchObject({ identite: false, zLocal: false });
    expect(occupe?.motifs).toContain("lien-ifc-non-concordant");

    // L'exclusion de la relation par le lecteur ne prouve pas que l'étage est vide.
    const relation = entites.find(e => e.type === "IFCRELAGGREGATES" && refDe(e.args[4]) === etage.id)!;
    const definition = contenu.split("\n").find(s => s.startsWith(`#${relation.id}=`))!;
    const double = contenu.replace(definition, () => definition + "\n" + definition);
    const relu = qualifierNiveauxIfc({ ...entree, modele: local.modele, contenu: double });
    expect(relu.lignes.find(l => l.niveauId === haut)?.zLocal).toBe(true);
    const ambigu = relu.lignes.find(l => l.niveauId === rez);
    expect(ambigu).toMatchObject({ identite: false, zLocal: false, datum: false });
    expect(ambigu?.motifs).toContain("definition-step-dupliquee");
  });
});

/** Vise l'étage haut sans dépendre de l'ordre des lignes du rapport. */
function verifierHaut(entree: Entree) {
  const ligne = qualifierNiveauxIfc(entree).lignes.find(l => l.niveauId === entree.preuves[1]!.niveauId);
  if (!ligne) throw new Error("Niveau haut manquant au relevé");
  return ligne;
}

function modifierPreuve(changement: Partial<Preuve>) {
  const entree = temoin();
  return verifierHaut({ ...entree, preuves: [entree.preuves[0]!, { ...entree.preuves[1]!, ...changement }] });
}

function variante(modifier: (texte: string, guid: string) => string) {
  const entree = temoin();
  const contenu = modifier(entree.contenu, guidIfc(`niveau|${entree.preuves[1]!.niveauId}`));
  expect(contenu).not.toBe(entree.contenu);
  return verifierHaut({ ...entree, contenu });
}

describe("LOD-P4 · preuves IFC indépendantes", () => {
  it("ne crédite pas un autre schéma sur la foi des mêmes GlobalId", () => {
    const ligne = verifierHaut({ ...temoin("IFC4"), schema: "IFC4X3_ADD2" });
    expect(ligne.identite).toBe(false);
    expect(ligne.motifs).toContain("lien-ifc-non-concordant");
  });

  const ruptures: [string, (texte: string, guid: string) => string][] = [
    ["GlobalId absent", (t, g) => t.replace("'" + g + "'", "$")],
    ["GlobalId réattribué", (t, g) => t.replace(g, () => guidIfc("autre-niveau"))],
    ["classe divergente", (t, g) => t.replace("IFCBUILDINGSTOREY('" + g, () => "IFCBUILDING('" + g)],
    ["numéro STEP répété", (t, g) => {
      const ligne = t.split("\n").find(s => s.includes("IFCBUILDINGSTOREY('" + g))!;
      return t.replace(ligne, () => ligne + "\n" + ligne);
    }],
    ["GlobalId doublé", (t, g) => {
      const ligne = t.split("\n").find(s => s.includes("IFCBUILDINGSTOREY('" + g))!;
      return t.replace(ligne, () => ligne + "\n" + ligne.replace(/^#\d+=/, "#99999="));
    }],
  ];
  it.each(ruptures)("%s · ni le nom ni la cote ne remplacent l’identité", (_, modifier) => {
    const ligne = variante(modifier);
    expect(ligne).toMatchObject({ identite: false, zLocal: false });
    expect(ligne.motifs).toContain("lien-ifc-non-concordant");
  });

  it("une définition apparente dans une chaîne ou un commentaire n'est pas un doublon", () => {
    const ligne = variante(t => t.replace("'Haut'", "'Haut #2= l''étage'").replace("DATA;", "DATA; /* #2= */"));
    expect(ligne.identite).toBe(true);
  });

  it("un contexte privé de son repère ne prouve pas le datum", () => {
    const ligne = variante(t => t.replace(/1.E-05,#\d+,/, "1.E-05,#99999,"));
    expect(ligne.datum).toBe(false);
  });

  it("un placement seul ne prouve pas Elevation", () => {
    const ligne = variante(t => t.replace(".ELEMENT.,3.);", ".ELEMENT.,$);"));
    expect(ligne).toMatchObject({ elevation: false, zLocal: false });
    expect(ligne.motifs).toContain("altitude-non-declaree");
  });

  it("une élévation seule ne compense pas le décalage du placement", () => {
    const ligne = variante(t => t.replace("IFCCARTESIANPOINT((0.,0.,3.))", "IFCCARTESIANPOINT((0.,0.,4.))"));
    expect(ligne).toMatchObject({ placement: false, zLocal: false });
    expect(ligne.motifs).toContain("placement-non-concordant");
  });

  it.each(["implicite", "millimètre"])("refuse l’unité de longueur %s", unite => {
    const ligne = variante(t => unite === "implicite"
      ? t.replace(/IFCUNITASSIGNMENT\(\(#\d+,/, "IFCUNITASSIGNMENT((")
      : t.replace(".LENGTHUNIT.,$,.METRE.", ".LENGTHUNIT.,.MILLI.,.METRE."));
    expect(ligne).toMatchObject({ unite: false, zLocal: false });
    expect(ligne.motifs).toContain("unite-ifc-non-concordante");
  });

  it("le CRS horizontal ne remplace pas un datum absent dans le STEP", () => {
    const ligne = variante(t => t.replace("'LN02'", "$"));
    expect(ligne).toMatchObject({ datum: false, zLocal: true });
    expect(ligne.motifs).toContain("datum-absent");
  });

  it("la référence verticale doit aussi correspondre à OrthogonalHeight", () => {
    const ligne = modifierPreuve({ reference: 1 });
    expect(ligne).toMatchObject({ datum: false, zLocal: true });
    expect(ligne.motifs).toContain("datum-divergent");
  });
});

describe("LOD-P4 · rattachement de la preuve au niveau", () => {
  it.each(["piece", "version"])("sans %s, aucun niveau n’est attesté", champ => {
    const rapport = qualifierNiveauxIfc({ ...temoin(), [champ]: " " });
    expect(rapport.motifs).toContain("source-absente-ou-contradictoire");
    expect(rapport.lignes.map(l => l.identite)).toEqual([false, false]);
  });

  it("signale une liste absente sans compléter les preuves à partir des étages", () => {
    const rapport = qualifierNiveauxIfc({ ...temoin(), preuves: [] });
    expect(rapport.motifs).toContain("listes-absentes");
    expect(rapport.lignes).toEqual([]);
  });

  it("un niveau supplémentaire dans le document exclut une correspondance exhaustive", () => {
    const entree = temoin();
    const rapport = qualifierNiveauxIfc({ ...entree, preuves: entree.preuves.slice(0, 1) });
    expect(rapport.motifs).toContain("niveau-sans-correspondance");
    expect(rapport.lignes[0]?.identite).toBe(false);
  });

  it("la version et la pièce accompagnent chaque relevé, indépendamment de l’ordre des preuves", () => {
    const entree = temoin();
    const rapport = qualifierNiveauxIfc({ ...entree, preuves: [...entree.preuves].reverse() });
    expect(rapport).toMatchObject({ piece: entree.piece, version: entree.version, schema: entree.schema });
    expect(rapport.lignes.map(l => l.zLocal)).toEqual([true, true]);
  });

  const ruptures: [Partial<Preuve>, string][] = [
    [{ sourceId: "", planId: "" }, "identifiant-invalide"],
    [{ sourceId: "source-0", planId: "source-0" }, "identifiant-duplique"],
    [{ planId: "autre" }, "identifiant-du-plan-divergent"],
    [{ altitude: null }, "altitude-non-declaree"],
    [{ altitude: 0 }, "altitude-divergente"],
    [{ repere: "geographic" }, "repere-non-concordant"],
    [{ repere: "cadastral" }, "repere-non-concordant"],
    [{ repere: null }, "repere-non-concordant"],
  ];
  it.each(ruptures)("%j · Z local non évalué (%s)", (changement, motif) => {
    const ligne = modifierPreuve(changement);
    expect(ligne.zLocal).toBe(false);
    expect(ligne.motifs).toContain(motif);
  });

  it("une unité absente de la preuve n’est pas déduite du STEP", () => {
    expect(modifierPreuve({ unite: null }).zLocal).toBe(false);
  });

  it.each([[null, "datum-absent"], ["autre", "datum-divergent"]] as const)(
    "datum source %s · le Z local reste distinct", (datum, motif) => {
      const ligne = modifierPreuve({ datum });
      expect(ligne).toMatchObject({ zLocal: true, datum: false });
      expect(ligne.motifs).toContain(motif);
    },
  );
});

function reimporter(contenu: string, schema: SchemaIfc, cible = modeleVide()) {
  const lecture = lireIfcStructure(contenu);
  const { modele } = importerIfcStructure(cible, lecture, { niveaux: true, trame: false, georef: false }, "temoin.ifc");
  return { modele, contenu: exporter(modele, schema).contenu };
}

/** L’objet importé fournit le témoin indépendant du nom et de l'ordre de l’étage. */
function temoinImporte(schema: SchemaIfc) {
  const rez = ajouterNiveau(modeleVide(), { nom: "Rez", altitude: 0, hauteur: 3 });
  if (!rez.ok) throw new Error(rez.erreur);
  const plan = ajouterRectangle(rez.modele, v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
  const groupe = grouper(plan, Object.keys(plan.racine.faces));
  const initial = rattacherOccurrencesNiveau(groupe.modele, [groupe.occurrence], rez.id).modele;
  const importation = reimporter(exporter(initial, schema).contenu, schema);
  const objet = Object.values(importation.modele.racine.occurrences)[0];
  if (!objet?.ifc || !objet.niveau) throw new Error("Occurrence IFC sans niveau");
  const preuve: Preuve = {
    sourceId: "source-rez", planId: "source-rez", niveauId: objet.niveau, altitude: 0,
    unite: "m", repere: "local", datum: null, reference: null, temoins: [objet.ifc.globalId],
  };
  return { ...importation, schema, piece: "piece-importee", version: "version-2", preuves: [preuve] };
}

describe.each(["IFC4", "IFC4X3_ADD2"] as const)("LOD-P4 · datum au retour en %s", schema => {
  const reference = 432.15;
  it.each([
    { cas: "système vertical retiré après l'import", hauteur: reference, motif: "datum-absent" },
    { cas: "LN02 avec une référence différente", hauteur: reference + 1, motif: "datum-divergent" },
    { cas: "LN02 et même référence", hauteur: reference, motif: null },
  ] as const)("$cas", ({ hauteur, motif }) => {
    const source = temoinImporte(schema);
    const modele = declarerRepere(source.modele);
    const contenu = exporter(modele, schema, reference).contenu;
    const preuves = source.preuves.map(p => ({ ...p, datum: "LN02", reference }));
    const entree = { ...source, modele, contenu, preuves };
    expect(qualifierNiveauxIfc(entree).lignes[0]).toMatchObject({ datum: true, datumVertical: "LN02" });

    // Le lecteur restitue le repère horizontal et le système vertical écrit dans le fichier.
    const retour = importerIfcStructure(modeleVide(), lireIfcStructure(contenu),
      { niveaux: true, trame: false, georef: true }, "temoin.ifc");
    expect(retour.pointDeBase).toBe(true);
    expect(retour.modele.annotations?.reglages?.pointDeBase?.systemeVertical).toBe("LN02");
    const sansVertical = modifierAnnotations(retour.modele, (a) => {
      const { systemeVertical: _retire, ...point } = a.reglages!.pointDeBase!;
      a.reglages = { ...a.reglages!, pointDeBase: point };
    }).modele;
    const cible = motif === "datum-absent" ? sansVertical : declarerRepere(retour.modele);
    const reexport = { modele: cible, contenu: exporter(cible, schema, hauteur).contenu };
    const attendu = { datum: motif === null, datumVertical: motif === null ? "LN02" : null };
    const seul = qualifierNiveauxIfc({ ...entree, ...reexport }).lignes[0]!;
    expect(seul).toMatchObject(attendu);
    if (motif) expect(seul.motifs).toContain(motif);

    const combine = qualifierNiveauxIfc({ ...entree, reexport }).lignes[0]!;
    expect(combine).toMatchObject({ conserve: true, zLocal: true, zLocalReexport: true, ...attendu });
    if (motif) expect(combine.motifs).toContain(motif);
    else expect(combine.motifs).toEqual([]);
  });
});

describe("LOD-P4 · réimportation et réexportation en mémoire", () => {
  it("le STEP avec objet ne prouve pas un étage vide dans le modèle", () => {
    const entree = temoinImporte("IFC4");
    const modele = { ...entree.modele, racine: { ...entree.modele.racine, occurrences: {} } };
    const preuves = entree.preuves.map(p => ({ ...p, temoins: [] }));
    expect(qualifierNiveauxIfc({ ...entree, modele, preuves }).lignes[0]?.identite).toBe(false);
  });

  it("un étage occupé ne peut pas se présenter comme un étage vide", () => {
    const entree = temoinImporte("IFC4");
    const rapport = qualifierNiveauxIfc({ ...entree, preuves: [{ ...entree.preuves[0]!, temoins: [] }] });
    expect(rapport.lignes[0]).toMatchObject({ identite: false, zLocal: false, conserve: false });
    expect(rapport.lignes[0]?.motifs).toContain("lien-ifc-non-concordant");
  });

  it.each(SCHEMAS_IFC)("%s · identité conservée si le niveau et le témoin importé concordent", schema => {
    const entree = temoinImporte(schema);
    const reexport = reimporter(entree.contenu, schema);
    // Q15 : l'étage importé garde le GlobalId de sa source, d'un export à l'autre.
    const attendu = globalIdNiveau(entree.modele.annotations!.niveaux![entree.preuves[0]!.niveauId]!);
    expect(lireIfcStructure(entree.contenu).etages.map(e => e.globalId)).toEqual([attendu]);
    expect(lireIfcStructure(reexport.contenu).etages.map(e => e.globalId)).toEqual([attendu]);
    const rapport = qualifierNiveauxIfc({ ...entree, reexport });
    expect(rapport.lignes).toMatchObject([{
      globalId: attendu, globalIdReexport: attendu, identite: true, zLocal: true, conserve: true, datum: false,
    }]);
  });

  it.each(SCHEMAS_IFC)("%s · aucun rapprochement par nom ou altitude quand l’identité change", schema => {
    const entree = temoinImporte(schema);
    const occupe = ajouterNiveau(modeleVide(), { nom: "Déjà présent", altitude: -3, hauteur: 3 });
    if (!occupe.ok) throw new Error(occupe.erreur);
    const reexport = reimporter(entree.contenu, schema, occupe.modele);
    const ligne = qualifierNiveauxIfc({ ...entree, reexport }).lignes[0]!;
    expect(ligne).toMatchObject({ identite: true, zLocal: true, conserve: false });
    const relu = lireIfcStructure(reexport.contenu);
    const objet = relu.objets.find(o => o.globalId === entree.preuves[0]!.temoins[0]);
    if (!objet?.etage) throw new Error("Le témoin de réexport doit appartenir à un étage");
    expect(relu.etages.filter(e => e.globalId === objet.etage)).toHaveLength(1);
    expect(ligne.globalIdReexport).toBe(objet.etage);
    expect(ligne.globalIdReexport).not.toBe(ligne.globalId);
    expect(ligne.motifs).toContain("identite-non-conservee");
  });

  it("la simple égalité des GlobalId d’étage vide ne prouve pas la conservation", () => {
    const entree = temoin();
    const reexport = reimporter(entree.contenu, entree.schema);
    expect(lireIfcStructure(reexport.contenu).etages).toEqual(lireIfcStructure(entree.contenu).etages);
    const lignes = qualifierNiveauxIfc({ ...entree, reexport }).lignes;
    expect(lignes.map(l => l.conserve)).toEqual([false, false]);
    expect(lignes.map(l => l.globalIdReexport)).toEqual([null, null]);
  });

  it("un étage supplémentaire sans niveau Planche au retour invalide la conservation", () => {
    const entree = temoinImporte("IFC4");
    const reexport = reimporter(entree.contenu, entree.schema);
    const etage = reexport.contenu.split("\n").find(s => s.includes("=IFCBUILDINGSTOREY("))!;
    const ajout = etage.replace(/^#\d+=/, "#99999=").replace(/'[^']+'/, () => "'" + guidIfc("intrus") + "'");
    const contenu = reexport.contenu.replace(etage, () => etage + "\n" + ajout);
    const ligne = qualifierNiveauxIfc({ ...entree, reexport: { ...reexport, contenu } }).lignes[0]!;
    expect(ligne.conserve).toBe(false);
    expect(ligne.motifs).toContain("niveau-sans-correspondance");
  });

  it("une identité préservée ne prouve pas la cote en mètres du réexport", () => {
    const entree = temoinImporte("IFC4");
    const reexport = reimporter(entree.contenu, entree.schema);
    const contenu = reexport.contenu.replace(".LENGTHUNIT.,$,.METRE.", ".LENGTHUNIT.,.MILLI.,.METRE.");
    const ligne = qualifierNiveauxIfc({ ...entree, reexport: { ...reexport, contenu } }).lignes[0]!;
    expect(ligne).toMatchObject({ zLocal: true, conserve: true, zLocalReexport: false });
    expect(ligne.motifs).toContain("unite-ifc-non-concordante");
  });

  it("un témoin réattribué dans le réexport invalide une identité de niveau apparemment égale", () => {
    const entree = temoinImporte("IFC4");
    const reexport = reimporter(entree.contenu, entree.schema);
    const gid = entree.preuves[0]!.temoins[0]!;
    const contenu = reexport.contenu.replace(gid, () => guidIfc("nouvel-objet"));
    expect(contenu).not.toBe(reexport.contenu);
    const ligne = qualifierNiveauxIfc({ ...entree, reexport: { ...reexport, contenu } }).lignes[0]!;
    expect(ligne.conserve).toBe(false);
    expect(ligne.motifs).toContain("identite-non-conservee");
  });
});

describe.each(SCHEMAS_IFC)("LOD-P4 · pan de toiture importé en %s", schema => {
  const pan = guidIfc("pan"), voisin = guidIfc("voisin"), toit = guidIfc("toit"), lien = guidIfc("lien");
  const source = `ISO-10303-21;
HEADER;FILE_SCHEMA(('IFC4'));ENDSEC;
DATA;
#1=IFCCARTESIANPOINT((0.,0.,3.));
#2=IFCAXIS2PLACEMENT3D(#1,$,$);
#3=IFCLOCALPLACEMENT($,#2);
#4=IFCBUILDINGSTOREY('${guidIfc("etage")}',$,'Haut',$,$,#3,$,$,.ELEMENT.,3.);
#5=IFCCARTESIANPOINTLIST3D(((0.,0.,0.),(1.,0.,0.),(0.,1.,0.)),$);
#6=IFCTRIANGULATEDFACESET(#5,$,$,((1,2,3)),$);
#7=IFCSHAPEREPRESENTATION($,'Body','Tessellation',(#6));
#8=IFCPRODUCTDEFINITIONSHAPE($,$,(#7));
#9=IFCROOF('${toit}',$,'Toit',$,$,#3,$,$,.FLAT_ROOF.);
#10=IFCSLAB('${pan}',$,'Pan',$,$,#3,#8,$,.ROOF.);
#11=IFCSLAB('${voisin}',$,'Pan',$,$,#3,#8,$,.ROOF.);
#12=IFCRELAGGREGATES('${lien}',$,$,$,#9,(#11,#10));
#13=IFCRELCONTAINEDINSPATIALSTRUCTURE('${guidIfc("contenance")}',$,$,$,(#9),#4);
#14=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#15=IFCUNITASSIGNMENT((#14));
ENDSEC;
END-ISO-10303-21;`;
  const { modele, contenu } = reimporter(source, schema);
  const objet = Object.values(modele.racine.occurrences).find(o => o.ifc?.globalId === pan);
  if (!objet?.niveau) throw new Error("Pan sans niveau");
  const preuve: Preuve = { sourceId: "haut", planId: "haut", niveauId: objet.niveau, altitude: 3,
    unite: "m", repere: "local", datum: null, reference: null, temoins: [pan] };
  const entree = { modele, contenu, schema, preuves: [preuve], piece: "toit", version: "1" };
  const entites = [...lireStep(contenu).entites.values()];
  const idPan = entites.find(e => texteDe(e.args[0]) === pan)!.id;
  const etage = entites.find(e => e.type === "IFCBUILDINGSTOREY")!.id;
  const relation = contenu.split("\n").find(s => s.includes(`=IFCRELAGGREGATES('${lien}'`))!;
  // Seul le second membre disparaît. Le pan témoin reste présent.
  const sansVoisin = relation.replace(/\(#[\d,#]+\)\);$/, `(#${idPan}));`);
  const directe = `#9999=IFCRELCONTAINEDINSPATIALSTRUCTURE('${guidIfc("directe")}',$,$,$,(#${idPan}),#${etage});`;

  it.each(["IFCMATERIAL", "IFCQUANTITYLENGTH", "IFCPROPERTYSINGLEVALUE"])(
    "préserve le niveau si le nom de %s reprend son GlobalId", type => {
      const args = type === "IFCMATERIAL" ? "" : type === "IFCQUANTITYLENGTH" ? ",$,$,1.,$" : ",$,IFCTEXT('C'),$";
      const haut = guidIfc(`niveau|${preuve.niveauId}`);
      const texte = contenu.replace("DATA;", () => `DATA;\n#9999=${type}('${haut}'${args});`);
      const [ligne] = qualifierNiveauxIfc({ ...entree, contenu: texte }).lignes;
      expect(ligne).toMatchObject({ identite: true, zLocal: true, altitudeLocaleMetres: 3 });
    },
  );

  function qualifierApresReouverture(step: string) {
    const lecture = lireIfcStructure(step);
    const importe = importerIfcStructure(modeleVide(), lecture,
      { niveaux: true, trame: false, georef: false }, "toiture.ifc");
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(importe.modele)));
    if (!relu) throw new Error("Modèle de toiture illisible");
    const niveaux = Object.values(relu.annotations?.niveaux ?? {});
    expect(niveaux).toHaveLength(1);
    const niveau = niveaux[0]!;
    expect(niveau.altitude).toBe(3);
    const retour = exporter(relu, schema).contenu;
    const qualifier = (temoins: string[]) => qualifierNiveauxIfc({
      ...entree, modele: relu, contenu: retour, preuves: [{ ...preuve, niveauId: niveau.id, temoins }],
    }).lignes[0]!;
    return { qualifier, objets: lireIfcStructure(retour).objets.map(o => o.globalId).sort() };
  }

  it("atteste les deux pans à 3 m après import, réouverture JSON et réexport", () => {
    const { qualifier, objets } = qualifierApresReouverture(contenu);
    expect(objets).toEqual([pan, voisin].sort());
    expect(qualifier([pan, voisin])).toMatchObject({ identite: true, zLocal: true, altitudeLocaleMetres: 3 });
  });

  it.each([["pan", pan], ["relation", lien]])("conserve le refus du doublon STEP après réouverture : %s", (_, guid) => {
    const definitions = contenu.split("\n").filter(s => s.includes(`('${guid}'`));
    expect(definitions).toHaveLength(1);
    const definition = definitions[0]!;
    const double = contenu.replace(definition, () => definition + "\n" + definition);
    const { qualifier, objets } = qualifierApresReouverture(double);
    expect(objets).toEqual(guid === pan ? [voisin] : [pan, voisin].sort());
    // Après exclusion du pan dupliqué, son voisin ne peut pas attester seul le niveau.
    const groupes = guid === pan ? [[pan, voisin], [voisin]] : [[pan, voisin]];
    for (const temoins of groupes) {
      const ligne = qualifier(temoins);
      expect.soft(ligne).toMatchObject({ zLocal: false, altitudeLocaleMetres: null });
      expect.soft(ligne.motifs).toContain("definition-step-dupliquee");
    }
  });

  it("suit le pan par la décomposition du toit, puis la contenance du toit, aux deux émissions", () => {
    const reexport = reimporter(contenu, schema);
    const ligne = qualifierNiveauxIfc({ ...entree, reexport }).lignes[0]!;
    expect(ligne).toMatchObject({ identite: true, zLocal: true, altitudeLocaleMetres: 3, zLocalReexport: true });
    expect(ligne.globalIdReexport).not.toBeNull();
  });

  it.each([
    ["relation absente", contenu.replace(relation, "")],
    ["GUID de relation absent", contenu.replace(`'${lien}'`, "$")],
    ["GUID de relation substitué", contenu.replace(lien, () => guidIfc("substitution"))],
    ["contenance concurrente", contenu.replace(relation, () => relation + "\n" + directe)],
    ["contenance directe à la place de la relation", contenu.replace(relation, () => directe)],
    ["type du pan différent", contenu.replaceAll(".ROOF.", ".FLOOR.")],
    ["représentation du pan non conforme", contenu.replaceAll("'Body'", "'Facetation'")],
    ["ensemble de membres incomplet", contenu.replace(relation, () => sansVoisin)],
  ])("refuse une chaîne modifiée dans le STEP : %s", (_, modifie) => {
    expect(modifie).not.toBe(contenu);
    const ligne = qualifierNiveauxIfc({ ...entree, contenu: modifie }).lignes[0]!;
    expect(ligne).toMatchObject({ identite: false, zLocal: false, altitudeLocaleMetres: null });
    expect(ligne.motifs).toContain("lien-ifc-non-concordant");
  });

  it.each(["absente", "altérée"])("refuse la preuve du modèle %s à STEP inchangé", cas => {
    const copie = JSON.parse(JSON.stringify(modele));
    const ifc = copie.racine.occurrences[objet.id].donnees.ifc;
    if (cas === "absente") delete ifc.toiture;
    else ifc.toiture.lien.relation = guidIfc("substitution");
    const ligne = qualifierNiveauxIfc({ ...entree, modele: copie }).lignes[0]!;
    expect(ligne).toMatchObject({ identite: false, zLocal: false });
    expect(ligne.motifs).toContain("lien-ifc-non-concordant");
  });

  it("ne remplace pas le lien initial par une dalle ordinaire directement contenue au retour", () => {
    const reexport = reimporter(contenu.replace(relation, () => directe).replaceAll(".ROOF.", ".FLOOR."), schema);
    expect(reexport.contenu).not.toContain(lien);
    expect(qualifierNiveauxIfc({ ...entree, ...reexport }).lignes[0]?.zLocal).toBe(true);
    const ligne = qualifierNiveauxIfc({ ...entree, reexport }).lignes[0]!;
    expect(ligne).toMatchObject({ identite: true, zLocal: true, conserve: false, zLocalReexport: false });
  });

  it("refuse le retour si une autre relation a été réellement importée entre les émissions", () => {
    const autre = guidIfc("autre-lien");
    const reexport = reimporter(contenu.replace(lien, () => autre), schema);
    expect(reexport.contenu).toContain(autre);
    expect(qualifierNiveauxIfc({ ...entree, ...reexport }).lignes[0]?.zLocal).toBe(true);
    const ligne = qualifierNiveauxIfc({ ...entree, reexport }).lignes[0]!;
    expect(ligne).toMatchObject({ identite: true, zLocal: true, conserve: false, zLocalReexport: false });
    expect(ligne.motifs).toContain("identite-non-conservee");
  });
});
