/**
 * F16 BIM, lot 0 (point 27 validé par Roch le 29.11.2026) : chaque objet d'architecture part avec sa classe IFC ; les baies
 * deviennent des IfcDoor (porte, porte-fenêtre) ou IfcWindow sans géométrie propre ; une ouverture n'est que le trou du
 * mur ; un objet sans classe reste générique, compté et nommé.
 */
import { describe, expect, it } from "vitest";
import { poserBaie, repererBaie, type SaisieBaie } from "./baies.js";
import { poserDalle } from "./dalles.js";
import { poserEscalier } from "./escaliers.js";
import { type Id, type Matrice4, type Modele, ajouterRectangle, copier, echelle, grouper, modeleVide, pousserTirer, renommerOccurrence, rattacherOccurrencesNiveau, transformer } from "./geometrie-libre.js";
import { enumDe, lireStep, texteDe } from "./ifc-step.js";
import { CLASSES_IFC_CHOISIES, SCHEMAS_IFC, baiesHorsPlanIfc, baiesIfc, choixClasseIfc, classerObjetIfc, classerObjetsIfc, classeModifiable, importerIfcStructure, rubriqueBim, selectionAClasser, classeurIfc, classesAExporter, controlerAvantEmissionIfc, exporterIfcStructure, lireIfcStructure, relireIfcStructure } from "./ifc-structure.js";
import { mursDuModele, poserMurs } from "./murs.js";
import { typeDepuisMur } from "./types-murs.js";
import { lireModelePlanche } from "./delta.js";
import { modelePartage, rendreReserve } from "./partage-session.js";
import { empreinteFaces } from "./preuve-ouvrage.js";
import { peindreProprietesIfc } from "./pinceau-proprietes.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { poserToiture } from "./toitures.js";
import { v3 } from "./vecteur.js";

const DATE = new Date("2026-11-29T18:00:00Z");
const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const rect = (x: number, y: number, l: number, p: number, z = 0) => [v3(x, y, z), v3(x + l, y, z), v3(x + l, y + p, z), v3(x, y + p, z)];
const baie = (genre: SaisieBaie["genre"], distance: number, largeur: number, hauteur: number, allege: number): SaisieBaie => ({ genre, distance, largeur, hauteur, allege, vantaux: 1, main: "gauche", cote: "gauche" });

/** Deux niveaux ; au rez un mur et ses quatre baies, une dalle, un escalier, une armoire sans classe ; une toiture en haut. */
function maison(): { m: Modele; armoire: Id; mur: Id; rez: Id } {
  const a = ok(ajouterNiveau(modeleVide(), { nom: "Rez", altitude: 0, hauteur: 3 }));
  const b = ok(ajouterNiveau(a.modele, { nom: "Étage", altitude: 3, hauteur: 3 }));
  let m = ok(modifierSolFini(b.modele, a.id, 0)).modele;
  m = ok(modifierSolFini(m, b.id, 0)).modele;
  const w = ok(poserMurs(m, [[v3(0, 0, 0), v3(8, 0, 0)]], { epaisseur: 0.2, hauteur: 2.6, reference: "axe" }));
  const murId = w.ids[0]!;
  m = w.modele;
  const occMur = m.annotations!.murs![murId]!.occurrence;
  m = rattacherOccurrencesNiveau(m, [occMur], a.id).modele;
  m = ok(poserBaie(m, murId, baie("porte", 0.4, 0.9, 2.1, 0))).modele;
  m = ok(poserBaie(m, murId, baie("fenetre", 2, 1.2, 1.35, 0.95))).modele;
  m = ok(poserBaie(m, murId, baie("porte-fenetre", 4, 1.4, 2.2, 0))).modele;
  m = ok(poserBaie(m, murId, baie("ouverture", 6.2, 0.8, 2, 0))).modele;
  m = ok(poserDalle(m, rect(0, 0.5, 8, 6), [], { epaisseur: 0.2, usage: null, decalage: 0 }, m.annotations!.niveaux![a.id]!)).modele;
  m = ok(poserEscalier(m, v3(1, 2, 0), v3(5, 2, 0), { depart: a.id, arrivee: b.id, largeur: 1, contremarches: 16, paillasse: 0.18 })).modele;
  m = ok(poserToiture(m, rect(0, 0.5, 8, 6, 3), { type: "plate", pente: null, epaisseur: 0.3, decalage: 0 }, m.annotations!.niveaux![b.id]!)).modele;
  // Une armoire : un groupe sans classe.
  const sol = ajouterRectangle(m, v3(10, 0, 0), v3(1.2, 0, 0), v3(0, 0.6, 0)).modele;
  const f = Object.keys(sol.racine.faces).find((id) => !m.racine.faces[id]) as Id;
  const avant = new Set([...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)]);
  const p = pousserTirer(sol, f, sol.racine.faces[f]!.normale.z > 0 ? 2 : -2).modele;
  const g = grouper(p, [...Object.keys(p.racine.faces), ...Object.keys(p.racine.aretes)].filter((id) => !avant.has(id)) as Id[]);
  m = renommerOccurrence(g.modele, g.occurrence, "Armoire").modele;
  m = rattacherOccurrencesNiveau(m, [g.occurrence], a.id).modele;
  // Chaque baie reconstruit le mur : son occurrence se relit à la fin.
  return { m, armoire: g.occurrence, mur: m.annotations!.murs![murId]!.occurrence, rez: a.id };
}

describe("F16 lot 0 : classe IFC de chaque objet", () => {
  it("mur, dalle, toiture et escalier gardent leur classe ; l'armoire reste générique, rien n'est deviné", () => {
    const { m, armoire, mur } = maison();
    const classe = classeurIfc(m);
    expect(classe(mur)).toEqual({ classe: "IfcWall", origine: "mur", ramenee: false });
    expect(classe(armoire)).toEqual({ classe: "IfcBuildingElementProxy", origine: "generique", ramenee: false });
    const origines = Object.keys(m.racine.occurrences).map((id) => classe(id).origine).sort();
    expect(origines).toEqual(["dalle", "escalier", "generique", "mur", "toiture"]);
  });

  it("baies : porte et porte-fenêtre en IfcDoor, fenêtre en IfcWindow, l'ouverture n'est que le trou du mur", () => {
    const { m, mur, rez } = maison();
    const b = baiesIfc(m);
    expect(b.map((x) => [x.repere, x.classe, x.genre])).toEqual([
      ["P1", "IfcDoor", "porte"],
      ["F1", "IfcWindow", "fenetre"],
      ["PF1", "IfcDoor", "porte-fenetre"],
    ]);
    expect(b.every((x) => x.mur === mur && x.niveau === rez)).toBe(true);
    const f = b[1]!;
    expect([f.largeur, f.hauteur]).toEqual([1.2, 1.35]);
    expect(f.origine.x).toBeCloseTo(2, 9);
    expect(f.origine.z).toBeCloseTo(0.95, 9);
    expect(f.direction).toEqual({ x: 1, y: 0 });
  });

  it.each(SCHEMAS_IFC)("%s : classes écrites, baies sans corps avec repère et dimensions, relu à l'identique", (schema) => {
    const { m } = maison();
    const x = exporterIfcStructure(m, { schema, georef: false, nom: "Maison", maintenant: DATE, reference: null });
    expect(x.classes).toEqual({ IfcWall: 1, IfcSlab: 1, IfcStair: 1, IfcRoof: 1, IfcBuildingElementProxy: 1, IfcDoor: 2, IfcWindow: 1 });
    expect([x.objets, x.baies, x.generiques]).toEqual([5, 3, 1]);
    const f = lireStep(x.contenu);
    const fenetre = [...f.entites.values()].find((e) => e.type === "IFCWINDOW")!;
    // Nom et Tag = repère ; pas de géométrie propre ; hauteur puis largeur.
    expect(texteDe(fenetre.args[2])).toBe("F1");
    expect(fenetre.args[6]).toBeNull();
    expect(texteDe(fenetre.args[7])).toBe("F1");
    expect([fenetre.args[8], fenetre.args[9]]).toEqual([1.35, 1.2]);
    expect(fenetre.args.length).toBe(schema === "IFC2X3" ? 10 : 13);
    // Rangées dans l'étage de leur mur.
    const rez = [...f.entites.values()].find((e) => e.type === "IFCBUILDINGSTOREY" && texteDe(e.args[2]) === "Rez")!;
    const contenu = [...f.entites.values()].find((e) => e.type === "IFCRELCONTAINEDINSPATIALSTRUCTURE" && (e.args[5] as { ref: number }).ref === rez.id)!;
    const ranges = new Set((contenu.args[4] as { ref: number }[]).map((r) => f.entites.get(r.ref)!.type));
    expect(ranges).toEqual(new Set(["IFCWALL", "IFCSLAB", "IFCSTAIR", "IFCBUILDINGELEMENTPROXY", "IFCDOOR", "IFCWINDOW"]));
    const r = relireIfcStructure(x, schema, x.contenu);
    expect(r.ecarts).toEqual([]);
    expect([r.objets, r.baies]).toEqual([5, 3]);
    // Les baies ne sont pas posées à la relecture comme objets : elles sont lues à part.
    expect(lireIfcStructure(x.contenu).sansForme.map((s) => s.classe).sort()).toEqual(["IfcDoor", "IfcDoor", "IfcWindow"]);
  });

  it("une baie perdue dans le fichier est relevée à la relecture", () => {
    const { m } = maison();
    const x = exporterIfcStructure(m, { schema: "IFC4", georef: false, nom: "Maison", maintenant: DATE, reference: null });
    const tronque = x.contenu.replace(/#\d+=IFCWINDOW\([^;]*;\n/, "");
    expect(relireIfcStructure(x, "IFC4", tronque).ecarts).toEqual([{ cle: "baies", attendu: "3", lu: "2" }]);
  });

  it("aperçu du panneau et contrôle : génériques comptés et nommés, jamais classés d'office", () => {
    const { m } = maison();
    expect(classesAExporter(m)).toEqual({
      classes: { IfcWall: 1, IfcSlab: 1, IfcStair: 1, IfcRoof: 1, IfcBuildingElementProxy: 1, IfcDoor: 2, IfcWindow: 1 },
      importes: 0,
      etages: 2,
      locaux: 0,
      total: 8,
      generiques: 1,
      typesMurs: 0,
      choisies: {},
      proprietes: { jeux: 0, objets: 0, proprietes: 0, nonEvaluees: 0 },
      quantites: { objets: 3, nonEvalues: 0, recus: 0 }, electricite: { appareils: 0, cables: 0, ecartes: 0 },
      classifications: { tables: 0, objets: 0 },
      escaliersSansVolees: 0,
      escaliersDecomposables: 0,
      voleesDeclarees: 0,
      escaliersDecomposes: 0,
      voleesDecomposees: 0,
    });
    expect(controlerAvantEmissionIfc(m, { schema: "IFC4", georef: false, reference: null }).find((c) => c.cle === "generiques")).toEqual({ cle: "generiques", niveau: "attention", nombre: 1, noms: "Armoire" });
  });

  it("le repère saisi dans le panneau des baies est le Name et le Tag écrits ; le GlobalId reste lié à la baie", () => {
    const { m } = maison();
    const w = mursDuModele(m)[0]!;
    const avant = baiesIfc(m).find((x) => x.repere === "F1")!;
    const r = ok(repererBaie(m, w.id, "F1", "W-101"));
    const apres = baiesIfc(r.modele).find((x) => x.genre === "fenetre")!;
    expect(apres.repere).toBe("W-101");
    expect(apres.globalId).toBe(avant.globalId);
    const x = exporterIfcStructure(r.modele, { schema: "IFC4", georef: false, nom: "Maison", maintenant: DATE, reference: null });
    const fenetre = [...lireStep(x.contenu).entites.values()].find((e) => e.type === "IFCWINDOW")!;
    expect([texteDe(fenetre.args[2]), texteDe(fenetre.args[7])]).toEqual(["W-101", "W-101"]);
  });

  it("un mur mis à l'échelle emporte ses baies : position et dimensions suivent le maillage du mur", () => {
    const { m, mur } = maison();
    const r = transformer(m, [mur], echelle(v3(0, 0, 0), v3(2, 2, 2)));
    const f = baiesIfc(r.modele).find((x) => x.repere === "F1")!;
    expect(f.origine.x).toBeCloseTo(4, 9);
    expect(f.origine.z).toBeCloseTo(1.9, 9);
    expect(f.largeur).toBeCloseTo(2.4, 9);
    expect(f.hauteur).toBeCloseTo(2.7, 9);
    expect(baiesHorsPlanIfc(r.modele)).toEqual([]);
  });

  it("un mur couché hors du plan : ses baies ne sont pas écrites détachées, le contrôle les nomme", () => {
    const { m, mur } = maison();
    // Rotation d'un quart de tour autour de l'axe x : le mur se couche.
    const couche: Matrice4 = [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1];
    const r = transformer(m, [mur], couche);
    expect(baiesIfc(r.modele)).toEqual([]);
    expect(baiesHorsPlanIfc(r.modele)).toEqual(["P1", "F1", "PF1"]);
    const c = controlerAvantEmissionIfc(r.modele, { schema: "IFC4", georef: false, reference: null }).find((x) => x.cle === "baies-hors-plan");
    expect(c).toEqual({ cle: "baies-hors-plan", niveau: "attention", nombre: 3, noms: "P1, F1, PF1" });
    const x = exporterIfcStructure(r.modele, { schema: "IFC4", georef: false, nom: "Maison", maintenant: DATE, reference: null });
    expect(x.baies).toBe(0);
    expect(relireIfcStructure(x, "IFC4", x.contenu).ecarts).toEqual([]);
  });
});

describe("F16 lot 1 : classe choisie, type et types de murs", () => {
  it("un objet générique se classe dans la liste fermée ; la classe et le type vont sur la définition", () => {
    const { m, armoire, mur } = maison();
    expect(classeModifiable(m, armoire)).toBe(true);
    expect(classeModifiable(m, mur)).toBe(false);
    expect(classerObjetIfc(m, mur, "IfcColumn", "")).toEqual({ ok: false, erreur: "fixe" });
    expect(classerObjetIfc(m, armoire, "IfcWall", "")).toEqual({ ok: false, erreur: "classe" });
    expect(classerObjetIfc(m, armoire, "IfcColumn", "x".repeat(65))).toEqual({ ok: false, erreur: "type" });
    const r = ok(classerObjetIfc(m, armoire, "IfcColumn", " Poteau 30×30 "));
    const def = r.modele.definitions[r.modele.racine.occurrences[armoire]!.definition]!;
    expect(def.classeIfc).toEqual({ classe: "IfcColumn", type: "Poteau 30×30", faces: empreinteFaces(def.contenu) });
    expect(classeurIfc(r.modele)(armoire)).toEqual({ classe: "IfcColumn", origine: "choisie", ramenee: false, type: "Poteau 30×30" });
    // Relu tel quel d'un document (brouillon, delta).
    expect(lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))?.definitions[def.id]?.classeIfc).toEqual(def.classeIfc);
    // Retour au générique sans type : la classe choisie est retirée.
    const g = ok(classerObjetIfc(r.modele, armoire, "IfcBuildingElementProxy", ""));
    expect(g.modele.definitions[def.id]!.classeIfc).toBeUndefined();
    expect(classeurIfc(g.modele)(armoire).origine).toBe("generique");
    expect(CLASSES_IFC_CHOISIES).not.toContain("IfcWall");
  });

  it.each(SCHEMAS_IFC)("%s : classe choisie écrite avec son type (ObjectType, USERDEFINED) ; l'objet n'est plus générique", (schema) => {
    const { m, armoire } = maison();
    const r = ok(classerObjetIfc(m, armoire, "IfcColumn", "Poteau 30×30"));
    const x = exporterIfcStructure(r.modele, { schema, georef: false, nom: "Maison", maintenant: DATE, reference: null });
    expect(x.classes["IfcColumn"]).toBe(1);
    expect(x.generiques).toBe(0);
    const col = [...lireStep(x.contenu).entites.values()].find((e) => e.type === "IFCCOLUMN")!;
    expect(texteDe(col.args[4])).toBe("Poteau 30×30");
    if (schema !== "IFC2X3") expect(x.contenu).toMatch(/IFCCOLUMN\([^;]*\.USERDEFINED\.\);/);
    expect(relireIfcStructure(x, schema, x.contenu).ecarts).toEqual([]);
    expect(controlerAvantEmissionIfc(r.modele, { schema, georef: false, reference: null }).find((c) => c.cle === "generiques")).toBeUndefined();
  });

  it.each(SCHEMAS_IFC)("%s : le mobilier s'écrit en IfcFurnishingElement et revient avec sa classe et son type", (schema) => {
    const { m, armoire } = maison();
    const r = ok(classerObjetIfc(m, armoire, "IfcFurnishingElement", "Armoire haute"));
    const options = { schema, georef: false, nom: "Maison", maintenant: DATE, reference: null };
    const x = exporterIfcStructure(r.modele, options);
    expect([x.classes["IfcFurnishingElement"], x.generiques]).toEqual([1, 0]);
    const meuble = [...lireStep(x.contenu).entites.values()].find((e) => e.type === "IFCFURNISHINGELEMENT")!;
    // Huit attributs dans les trois schémas : cette classe n'a pas de PredefinedType.
    expect([meuble.args.length, texteDe(meuble.args[4])]).toEqual([8, "Armoire haute"]);
    expect(relireIfcStructure(x, schema, x.contenu).ecarts).toEqual([]);
    const relu = importerIfcStructure(modeleVide(), lireIfcStructure(x.contenu), { niveaux: true, trame: false, georef: false }, "a.ifc").modele;
    const id = Object.values(relu.racine.occurrences).find((o) => o.ifc?.classe === "IfcFurnishingElement")!.id;
    expect(rubriqueBim(relu, id)).toMatchObject({ classe: "IfcFurnishingElement", origine: "importee", modifiable: false, type: "Armoire haute" });
  });

  it.each(SCHEMAS_IFC)("%s : le nom de type d'un objet reçu est gardé à l'import, sur son composant et au réexport", (schema) => {
    const { m, armoire } = maison();
    const r = ok(classerObjetIfc(m, armoire, "IfcCovering", "Lambris chêne"));
    const options = { schema, georef: false, nom: "Maison", maintenant: DATE, reference: null };
    const relire = (contenu: string) => importerIfcStructure(modeleVide(), lireIfcStructure(contenu), { niveaux: true, trame: false, georef: false }, "a.ifc").modele;
    const ecrit = (contenu: string) => { const e = [...lireStep(contenu).entites.values()].find((k) => k.type === "IFCCOVERING")!; return [texteDe(e.args[4]), enumDe(e.args[8])]; };
    const x = exporterIfcStructure(r.modele, options), relu = relire(x.contenu), y = exporterIfcStructure(relu, options);
    expect(ecrit(x.contenu)).toEqual(["Lambris chêne", "USERDEFINED"]);
    expect(ecrit(y.contenu)).toEqual(ecrit(x.contenu));
    // Le fichier ne dit pas USERDEFINED : le nom de type reste, et rien n'est ajouté.
    const sans = exporterIfcStructure(relire(x.contenu.replace(".USERDEFINED.", ".CLADDING.")), options);
    expect(ecrit(sans.contenu)).toEqual(["Lambris chêne", schema === "IFC2X3" ? null : "NOTDEFINED"]);
    const occ = Object.values(relu.racine.occurrences).find((o) => o.ifc?.classe === "IfcCovering")!;
    expect(relu.definitions[occ.definition]!.donnees?.["ifc"]?.["typeObjet"]).toEqual({ nom: "Lambris chêne", utilisateur: true });
    expect(rubriqueBim(relu, occ.id)!.type).toBe("Lambris chêne");
    // Un texte lu dans un fichier reste chez l'hôte d'une session partagée, et lui revient.
    const partage = modelePartage(relu, null), porteType = (z: Modele) => z.definitions[occ.definition]!.donnees?.["ifc"]?.["typeObjet"];
    expect(porteType(partage)).toBeUndefined();
    expect(porteType(rendreReserve(partage, relu, null))).toEqual({ nom: "Lambris chêne", utilisateur: true });
  });

  it.each(SCHEMAS_IFC)("%s : un type d'utilisateur ne touche ni les cotes d'une porte ni un attribut d'un autre genre", (schema) => {
    const { m } = maison();
    const x = exporterIfcStructure(m, { schema, georef: false, nom: "Maison", maintenant: DATE, reference: null });
    const lu = lireIfcStructure(x.contenu);
    const essai = (classe: string) => {
      const l = { ...lu, objets: [{ ...lu.objets[0]!, classe, typeObjet: { nom: "T1", utilisateur: true } }] };
      const y = exporterIfcStructure(importerIfcStructure(modeleVide(), l, { niveaux: true, trame: false, georef: false }, "a.ifc").modele, { schema, georef: false, nom: "Maison", maintenant: DATE, reference: null });
      return y.contenu.split("\n").find((k) => k.includes(`=${classe.toUpperCase()}(`))!.split(",$").slice(-6).join(",$");
    };
    const deux = schema === "IFC2X3";
    expect(essai("IfcDoor").endsWith(deux ? ",$,$);" : ",$,$,.USERDEFINED.,.NOTDEFINED.,$);")).toBe(true);
    expect(essai("IfcStairFlight").endsWith(deux ? ",$,$,$,$);" : ",$,$,$,$,.USERDEFINED.);")).toBe(true);
    expect(essai("IfcRoof").endsWith(deux ? ",.NOTDEFINED.);" : ",.USERDEFINED.);")).toBe(true);
    expect(essai("IfcBuildingElementProxy").endsWith(deux ? ",$,$);" : ",$,.USERDEFINED.);")).toBe(true);
  });

  it.each(SCHEMAS_IFC)("%s : un mur d'un type est rattaché à son IfcWallType, couches en IfcMaterialLayerSet", (schema) => {
    const { m } = maison();
    const w = mursDuModele(m)[0]!;
    const t = typeDepuisMur(m, w.id, "Mur béton 20");
    if (!t.ok) throw new Error(JSON.stringify(t));
    expect(classesAExporter(t.modele).typesMurs).toBe(1);
    const x = exporterIfcStructure(t.modele, { schema, georef: false, nom: "Maison", maintenant: DATE, reference: null });
    expect(x.typesMurs).toBe(1);
    const f = lireStep(x.contenu);
    const ents = [...f.entites.values()];
    const type = ents.find((e) => e.type === "IFCWALLTYPE")!;
    expect(texteDe(type.args[2])).toBe("Mur béton 20");
    const def = ents.find((e) => e.type === "IFCRELDEFINESBYTYPE")!;
    const murs = (def.args[4] as { ref: number }[]).map((r) => f.entites.get(r.ref)!.type);
    expect(murs).toEqual(["IFCWALL"]);
    const couche = ents.find((e) => e.type === "IFCMATERIALLAYER")!;
    expect(couche.args.length).toBe(schema === "IFC2X3" ? 3 : 7);
    expect(couche.args[1]).toBeCloseTo(0.2, 9);
    expect(ents.some((e) => e.type === "IFCRELASSOCIATESMATERIAL")).toBe(true);
    expect(relireIfcStructure(x, schema, x.contenu).ecarts).toEqual([]);
    // Un IfcWallType perdu est relevé à la relecture.
    const tronque = x.contenu.replace(/#\d+=IFCWALLTYPE\([^;]*;\n/, "");
    expect(relireIfcStructure(x, schema, tronque).ecarts).toContainEqual({ cle: "types", attendu: "1", lu: "0" });
    // (Codex #637) Mis à l'échelle, le mur n'a plus l'épaisseur de ses couches : plus de rattachement à son type.
    const grand = transformer(t.modele, [w.occurrence], echelle(v3(0, 0, 0), v3(2, 2, 2))).modele;
    const xg = exporterIfcStructure(grand, { schema, georef: false, nom: "Maison", maintenant: DATE, reference: null });
    expect(xg.contenu).not.toContain("IFCRELDEFINESBYTYPE(");
    expect(rubriqueBim(grand, w.occurrence)!.typeMur).toBeNull();
    expect(relireIfcStructure(xg, schema, xg.contenu).ecarts).toEqual([]);
  });

  it("rubrique BIM : classe fixe du mur avec son type et ses baies ; objet générique modifiable ; rien sans occurrence", () => {
    const { m, armoire } = maison();
    const w = mursDuModele(m)[0]!;
    const t = typeDepuisMur(m, w.id, "Mur béton 20");
    if (!t.ok) throw new Error(JSON.stringify(t));
    const murOcc = t.modele.annotations!.murs![w.id]!.occurrence;
    const r = rubriqueBim(t.modele, murOcc)!;
    expect([r.classe, r.origine, r.modifiable, r.typeMur, r.type]).toEqual(["IfcWall", "mur", false, "Mur béton 20", null]);
    expect(r.baies.map((b) => [b.repere, b.classe])).toEqual([["P1", "IfcDoor"], ["F1", "IfcWindow"], ["PF1", "IfcDoor"]]);
    const x = exporterIfcStructure(t.modele, { schema: "IFC4", georef: false, nom: "Maison", maintenant: DATE, reference: null });
    expect(x.globalIds).toContain(r.globalId);
    const a = rubriqueBim(m, armoire)!;
    expect([a.classe, a.origine, a.modifiable, a.occurrences, a.proprietes, a.donnees, a.baies]).toEqual(["IfcBuildingElementProxy", "generique", true, 1, [], [], []]);
    expect(rubriqueBim(m, "inconnue")).toBeNull();
  });
});

describe("IP-4c : volée, palier et rampe déclarés à la main", () => {
  const exporter = (m: Modele, schema: (typeof SCHEMAS_IFC)[number]) => exporterIfcStructure(m, { schema, georef: false, nom: "Maison", maintenant: DATE, reference: null });
  const PIECES = [["IfcStairFlight", "IFCSTAIRFLIGHT", null], ["IfcSlab.LANDING", "IFCSLAB", "LANDING"], ["IfcRamp", "IFCRAMP", null], ["IfcRampFlight", "IFCRAMPFLIGHT", null]] as const;

  it.each(SCHEMAS_IFC.flatMap((schema) => PIECES.map((x) => [schema, ...x] as const)))("%s, %s : écrit, relu à l'import et réécrit, sans escalier ni valeur inventés", (schema, choix, entite, predefini) => {
    const { m, armoire } = maison();
    for (const type of ["", "Type A"]) {
      const r = ok(classerObjetIfc(m, armoire, choix, type)).modele;
      expect(choixClasseIfc(classeurIfc(r)(armoire))).toBe(choix);
      const relireObjet = (contenu: string) => {
        const tous = [...lireStep(contenu).entites.values()], e = tous.find((x) => x.type === entite && texteDe(x.args[2]) === "Armoire")!;
        // L'escalier posé avec l'outil reste le seul IfcStair ; la pièce déclarée n'est agrégée à rien.
        expect(tous.filter((x) => x.type === "IFCSTAIR")).toHaveLength(1);
        expect(e.args[6]).not.toBeNull();
        if (entite === "IFCSLAB") expect(enumDe(e.args[8])).toBe(predefini);
        if (entite === "IFCSTAIRFLIGHT") expect(e.args.slice(8, 12)).toEqual([null, null, null, null]);
        return texteDe(e.args[0]);
      };
      const x = exporter(r, schema);
      const guid = relireObjet(x.contenu);
      expect(relireIfcStructure(x, schema, x.contenu).ecarts).toEqual([]);
      if (type) expect(x.contenu).toContain("'Type A'");
      const lu = importerIfcStructure(modeleVide(), lireIfcStructure(x.contenu), { niveaux: true, trame: false, georef: false }, "essai.ifc").modele;
      const objet = Object.values(lu.racine.occurrences).find((o) => o.ifc?.globalId === guid)!;
      expect(rubriqueBim(lu, objet.id)).toMatchObject({ classe: choix.split(".")[0], origine: "importee", modifiable: false, ...(predefini ? { predefini } : {}) });
      const encore = exporter(lu, schema);
      expect(relireObjet(encore.contenu)).toBe(guid);
      // Le type prédéfini écrit la première fois se retrouve au second export, type d'utilisateur compris.
      const fin = (contenu: string) => [...lireStep(contenu).entites.values()].find((e) => e.type === entite && texteDe(e.args[0]) === guid)!.args.slice(8);
      expect(fin(encore.contenu)).toEqual(fin(x.contenu));
      expect([encore.ramenees, encore.pertesEscaliers]).toEqual([0, undefined]);
    }
  });

  it("la liste des points porte le nombre d'attributs du schéma : un en IFC4, deux en IFC4X3 (TagList vide)", () => {
    const { m } = maison();
    for (const [schema, n] of [["IFC4", 1], ["IFC4X3_ADD2", 2]] as const) {
      const listes = [...lireStep(exporter(m, schema).contenu).entites.values()].filter((x) => x.type === "IFCCARTESIANPOINTLIST3D");
      expect(listes.length).toBeGreaterThan(0);
      for (const l of listes) expect(l.args).toHaveLength(n);
    }
  });

  it("le palier est relu d'un document ; une autre valeur prédéfinie est refusée", () => {
    const { m, armoire } = maison();
    const r = ok(classerObjetIfc(m, armoire, "IfcSlab.LANDING", "")).modele;
    const def = r.racine.occurrences[armoire]!.definition;
    const brut = JSON.parse(JSON.stringify(r));
    expect(lireModelePlanche(brut)?.definitions[def]?.classeIfc).toMatchObject({ classe: "IfcSlab", predefini: "LANDING" });
    for (const faux of [{ classe: "IfcSlab", predefini: "ROOF" }, { classe: "IfcRamp", predefini: "LANDING" }]) {
      brut.definitions[def].classeIfc = faux;
      expect(lireModelePlanche(brut)).toBeNull();
    }
    expect(classerObjetIfc(m, armoire, "IfcSlab", "")).toEqual({ ok: false, erreur: "classe" });
  });

  it("plusieurs objets se classent en un seul état ; les classes fixes et les noms de type restent", () => {
    const { m, armoire, mur } = maison();
    const type = ok(classerObjetIfc(m, armoire, "IfcColumn", "Type A")).modele;
    const avant = new Set(Object.keys(type.racine.occurrences));
    // Un second objet, de définition et de nom de type différents : chacun doit garder le sien.
    const carre = ajouterRectangle(type, v3(20, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
    const seul = grouper(carre, [...Object.keys(carre.racine.faces), ...Object.keys(carre.racine.aretes)] as Id[]).modele;
    const copie = Object.keys(seul.racine.occurrences).find((id) => !avant.has(id))! as Id;
    const deux = ok(classerObjetIfc(seul, copie, "IfcColumn", "Type B")).modele;
    const ids = [armoire, copie, mur];
    expect(selectionAClasser(deux, ids)).toMatchObject({ modifiables: [armoire, copie], fixes: 1, choix: "IfcColumn", liees: 0, classes: expect.arrayContaining([{ classe: "IfcColumn", origine: "choisie", nombre: 2 }]) });
    const r = ok(classerObjetsIfc(deux, ids, "IfcRampFlight"));
    expect(r.classes).toBe(2);
    expect([armoire, copie].map((id) => classeurIfc(r.modele)(id))).toEqual(["Type A", "Type B"].map((type) => ({ classe: "IfcRampFlight", origine: "choisie", ramenee: false, type })));
    expect(classeurIfc(r.modele)(mur).classe).toBe("IfcWall");
    expect(classerObjetsIfc(deux, [mur], "IfcRampFlight")).toEqual({ ok: false, erreur: "fixe" });
    expect(classerObjetsIfc(deux, ids, "IfcWall")).toEqual({ ok: false, erreur: "classe" });
    // Une occurrence d'un composant classée seule : l'autre est annoncée.
    expect(selectionAClasser(copier(deux, [armoire], v3(5, 0, 0)).modele, [armoire]).liees).toBe(1);
  });

  it("le pinceau recopie un palier déclaré", () => {
    const { m, armoire } = maison();
    const sol = ajouterRectangle(m, v3(20, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
    const g = grouper(sol, [...Object.keys(sol.racine.faces), ...Object.keys(sol.racine.aretes)] as Id[]);
    const r = ok(classerObjetIfc(g.modele, armoire, "IfcSlab.LANDING", "")).modele;
    const p = ok(peindreProprietesIfc(r, armoire, g.occurrence, { classe: true, jeux: false, classification: false, balise: false }));
    expect(choixClasseIfc(classeurIfc(p.modele)(g.occurrence))).toBe("IfcSlab.LANDING");
  });
});
