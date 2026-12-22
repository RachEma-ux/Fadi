import { describe, expect, it } from "vitest";
import { sha256Hex } from "./empreinte.js";
import { identifierOccurrencesIfc } from "./geometrie-libre.js";
import { texteCanonique } from "./versions-l7.js";
import {
  SCHEMAS_IFC, ajouterNiveau, appliquerDeltaPlanche, classesAExporter, controlerAvantEmissionIfc, copier, deplacer, deplacerSommets, differencePlanche,
  effacerEntites, enumDe, estDeltaPlanche, exporterIfcStructure, importerIfcStructure, lireIfcStructure, lireModelePlanche, lireStep, modeleVide,
  modifierSolFini, nombreDe, poserEscalier, poserObjetEscalierV2, rattacherOccurrencesNiveau, refDe, refsDe, relireIfcStructure, texteDe, transformer, v3,
  type Contexte, type DeclarationEscalier, type Id, type Matrice4, type Modele, type ParametresTypologieEscalierV2, type SchemaIfc,
} from "./index.js";

function ok<T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
}

const commun = { hauteurM: 3, contremarches: 10, gironM: .3, largeurM: 1, epaisseurM: .1, materiau: "bois", contexte: "interieur", sens: "gauche" } as const;
const appui = { id: "appui", role: "appui", profilM: [v3(1.2, 0, 0), v3(1.4, 0, 0), v3(1.4, .2, 0), v3(1.2, .2, 0)], extrusionM: v3(0, 0, 1.4) } as const;
const source = { document: "essai", version: "v1", groupe: "A", depart: "B", arrivee: "H" };
const deuxVolees: DeclarationEscalier = { repere: "local-escalier-m",
  source: { ...source, volees: [{ id: "X", revision: "r1", contremarches: 5 }, { id: "Y", revision: "r1", contremarches: 5 }] },
  volees: [{ id: "bas", source: "X", rangs: [1, 2, 3, 4, 5] }, { id: "haut", source: "Y", rangs: [6, 7, 8, 9] }],
  supports: [{ ...appui, cible: { palier: 5 } }] };
const uneVolee: DeclarationEscalier = { repere: "local-escalier-m",
  source: { ...source, volees: [{ id: "V", revision: "r1", contremarches: 10 }] },
  volees: [{ id: "unique", source: "V", rangs: [1, 2, 3, 4, 5, 6, 7, 8, 9] }],
  supports: [{ ...appui, cible: { volee: "unique" } }] };
const FORMES: readonly [string, ParametresTypologieEscalierV2, DeclarationEscalier, Record<string, number>][] = [
  ["l", { ...commun, type: "l", contremarchesAvantPalier: 5 }, deuxVolees, { IfcStairFlight: 2, IfcSlab: 1, IfcMember: 1 }],
  ["u", { ...commun, type: "u", contremarchesAvantPalier: 5 }, deuxVolees, { IfcStairFlight: 2, IfcSlab: 1, IfcMember: 1 }],
  ["droit à palier", { ...commun, type: "palier", contremarchesAvantPalier: 5 }, deuxVolees, { IfcStairFlight: 2, IfcSlab: 1, IfcMember: 1 }],
  ["balancé", { ...commun, gironM: .32, type: "balance", contremarchesAvantPalier: 4 }, uneVolee, { IfcStairFlight: 1, IfcMember: 1 }],
  ["courbe", { ...commun, gironM: .32, type: "courbe", trajetM: [[0, 0], [3, 0], [3, 2]], fouleeM: .5 }, uneVolee, { IfcStairFlight: 1, IfcMember: 1 }],
  ["hélicoïdal", { ...commun, gironM: .32, type: "helicoidal", rayonInterieurM: .35, degagementEntreToursM: 2 }, uneVolee, { IfcStairFlight: 1, IfcMember: 1 }],
];

const options = (schema: SchemaIfc) => ({ schema, georef: false, reference: null, nom: "Essai", maintenant: new Date("2026-01-01T00:00:00Z") });
const choix = { niveaux: true, trame: false, georef: false };
const importer = (contenu: string, dans: Modele = modeleVide()) => importerIfcStructure(dans, lireIfcStructure(contenu), choix, "essai.ifc");

function jeu() {
  const a = ok(ajouterNiveau(modeleVide(), { nom: "Bas", altitude: 1, hauteur: 3 }));
  const b = ok(ajouterNiveau(a.modele, { nom: "Haut", altitude: 4, hauteur: 3 }));
  return { m: ok(modifierSolFini(ok(modifierSolFini(b.modele, a.id, .1)).modele, b.id, .1)).modele, depart: a.id, arrivee: b.id };
}
function natif(p = FORMES[0]![1], d = FORMES[0]![2]) {
  const { m, depart, arrivee } = jeu();
  return ok(poserObjetEscalierV2(m, p, { depart, arrivee, xM: 7, yM: -4, angleRad: .4 }, 2, undefined, d));
}
/** Escaliers du fichier : identité, nom, type, étage, relation et pièces, sans numéro d'entité. */
function escaliersDe(contenu: string) {
  const f = lireStep(contenu), tous = [...f.entites.values()];
  return tous.filter((e) => e.type === "IFCSTAIR").map((e) => {
    const r = tous.filter((x) => x.type === "IFCRELAGGREGATES" && refDe(x.args[4]) === e.id);
    const c = tous.filter((x) => x.type === "IFCRELCONTAINEDINSPATIALSTRUCTURE" && refsDe(x.args[4]).includes(e.id));
    const pieces = r.flatMap((x) => refsDe(x.args[5])).map((id) => f.entites.get(id)!);
    // Une pièce agrégée n'est jamais aussi contenue directement dans un étage.
    const contenues = tous.filter((x) => x.type === "IFCRELCONTAINEDINSPATIALSTRUCTURE").flatMap((x) => refsDe(x.args[4]));
    expect(pieces.some((p) => contenues.includes(p.id))).toBe(false);
    return { globalId: texteDe(e.args[0]), nom: texteDe(e.args[2]), corps: e.args[6] !== null, type: enumDe(e.args[8]), relations: r.map((x) => texteDe(x.args[0])),
      altitude: c.map((x) => nombreDe(f.entites.get(refDe(x.args[5])!)!.args[9])),
      pieces: pieces.map((p) => ({ classe: p.type, globalId: texteDe(p.args[0]), nom: texteDe(p.args[2]), landing: p.type === "IFCSLAB" && enumDe(p.args[8]) === "LANDING" }))
        .sort((x, y) => x.globalId!.localeCompare(y.globalId!)) };
  });
}
const parClasse = (m: Modele, classe: string) => Object.values(m.racine.occurrences).filter((o) => o.ifc?.classe === classe).map((o) => o.id);

describe.each(SCHEMAS_IFC)("Escalier décomposé réimporté puis réexporté, %s", (schema) => {
  it.each(FORMES)("%s : IfcStair, agrégation, classes et GlobalId reviennent, deux fois de suite", (_nom, p, d, classes) => {
    const premier = exporterIfcStructure(natif(p, d).modele, options(schema));
    const attendus = escaliersDe(premier.contenu);
    expect(attendus).toHaveLength(1);
    let contenu = premier.contenu;
    for (let tour = 0; tour < 2; tour++) {
      const lu = importer(contenu);
      expect(lu.pertesEscaliers).toBeUndefined();
      const x = exporterIfcStructure(lu.modele, options(schema));
      expect(x).toMatchObject({ escaliersReemis: 1, ramenees: 0, renouveles: 0, generiques: 0 });
      expect(x.pertesEscaliers).toBeUndefined();
      expect(x.classes).toEqual({ IfcStair: 1, ...classes });
      expect(classesAExporter(lu.modele).classes).toEqual(x.classes);
      expect(relireIfcStructure(x, schema, x.contenu).ecarts).toEqual([]);
      expect(escaliersDe(x.contenu)).toEqual(attendus);
      contenu = x.contenu;
    }
  });

  it("droit d'un seul tenant : inchangé", () => {
    const { m, depart, arrivee } = jeu();
    const a = ok(poserEscalier(m, v3(0, 0, 0), v3(4, 0, 0), { depart, arrivee, largeur: 1, contremarches: 16, paillasse: .18 }));
    const x = exporterIfcStructure(importer(exporterIfcStructure(a.modele, options(schema)).contenu).modele, options(schema));
    expect(x.classes).toEqual({ IfcStair: 1 });
    expect(x.escaliersReemis).toBeUndefined();
  });

  it("valeurs de foulée d'un fichier tiers : gardées telles que lues, jamais ajoutées", () => {
    const fin = schema === "IFC2X3" ? "" : ",.STRAIGHT.";
    let n = 0;
    // Première volée : valeurs et type d'un autre logiciel ; seconde : aucune valeur.
    const tiers = exporterIfcStructure(natif().modele, options(schema)).contenu
      .replace(/(=IFCSTAIRFLIGHT\(.*),5,4,0\.3,0\.3(,\.NOTDEFINED\.)?\);/g, (_l, tete, type = "") => (n++ === 0 ? `${tete},5,4,0.175,0.28${fin});` : `${tete},$,$,$,$${type});`));
    expect(n).toBe(2);
    const lu = importer(tiers).modele;
    const x = exporterIfcStructure(lu, options(schema));
    const volees = (c: string) => [...lireStep(c).entites.values()].filter((e) => e.type === "IFCSTAIRFLIGHT").map((e) => [texteDe(e.args[0]), ...e.args.slice(8)]).sort();
    expect(volees(x.contenu)).toEqual(volees(tiers));
    expect(volees(tiers).map((v) => v[1]).sort()).toEqual([5, null]);
    // Volée déformée : ses valeurs ne sont plus écrites, celles de l'autre ne sont pas inventées.
    const cible = Object.values(lu.racine.occurrences).find((o) => o.ifc?.escalier?.foulee)!.id;
    const deforme = exporterIfcStructure(transformer(lu, [cible], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1.2, 0, 0, 0, 0, 1]).modele, options(schema)).contenu;
    expect(volees(deforme).flatMap((v) => v.slice(1, 5))).toEqual(Array(8).fill(null));
  });
});

describe("Escalier importé puis modifié : rien n'est écrit qui ne soit plus vrai", () => {
  const schema = "IFC4" as const;
  const premier = exporterIfcStructure(natif().modele, options(schema));
  const attendus = escaliersDe(premier.contenu);
  const lu = importer(premier.contenu).modele;
  const [volee, autre] = parClasse(lu, "IfcStairFlight") as [Id, Id];
  const palier = parClasse(lu, "IfcSlab")[0]!;
  const pieces = Object.keys(lu.racine.occurrences);
  const nomDe = (id: Id) => lu.racine.occurrences[id]!.nom ?? lu.definitions[lu.racine.occurrences[id]!.definition]!.nom;
  const exporter = (m: Modele) => exporterIfcStructure(m, options(schema));
  const etirer: Matrice4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1.1, 0, 0, 0, 0, 1];
  const quart: Matrice4 = [0, -1, 0, 3, 1, 0, 0, 2, 0, 0, 1, 0, 0, 0, 0, 1];
  const sommetDe = (id: Id) => Object.values(lu.definitions[lu.racine.occurrences[id]!.definition]!.contenu.sommets)[0]!;
  /** Contenu de la volée remplacé sans toucher à ses points ni au nombre de ses faces. */
  const redecouper = (changer: (c: Contexte) => Contexte): Modele => {
    const id = lu.racine.occurrences[volee]!.definition, d = lu.definitions[id]!, contenu = changer(d.contenu);
    expect(contenu.sommets).toEqual(d.contenu.sommets);
    expect(Object.keys(contenu.faces).sort()).toEqual(Object.keys(d.contenu.faces).sort());
    return { ...lu, definitions: { ...lu.definitions, [id]: { ...d, contenu } } };
  };
  const autreNiveau = Object.keys(lu.annotations!.niveaux!).find((n) => n !== lu.racine.occurrences[volee]!.niveau)!;

  it("l'escalier entier déplacé ou tourné sur son étage reste un escalier", () => {
    for (const m of [deplacer(lu, pieces, v3(5, 1, 0)).modele, transformer(lu, pieces, quart).modele]) {
      const x = exporter(m);
      expect(x.escaliersReemis).toBe(1);
      expect(x.pertesEscaliers).toBeUndefined();
      expect(escaliersDe(x.contenu)).toEqual(attendus);
      expect(controlerAvantEmissionIfc(m, options(schema)).some((c) => c.cle === "escaliers-modifies")).toBe(false);
    }
  });

  const cas: readonly [string, () => Modele, Id, string][] = [
    ["volée déplacée seule", () => deplacer(lu, [volee], v3(0, 0, .5)).modele, volee, "piece-deplacee"],
    ["volée étirée", () => transformer(lu, [volee], etirer).modele, volee, "piece-deformee"],
    ["forme éditée dans la volée", () => {
      const s = sommetDe(volee);
      return deplacerSommets(lu, new Map([[s.id, v3(s.position.x + .05, s.position.y, s.position.z)]]), { dans: volee }).modele;
    }, volee, "piece-deformee"],
    ["faces de la volée redécoupées sur les mêmes points", () => redecouper((c) => {
      const f = Object.values(c.faces).find((x) => x.exterieur.length >= 4)!;
      return { ...c, faces: { ...c.faces, [f.id]: { ...f, exterieur: f.exterieur.slice(0, 3) } } };
    }), volee, "piece-deformee"],
    ["palier supprimé", () => effacerEntites(lu, [palier]).modele, palier, "piece-absente"],
    ["volée copiée", () => copier(lu, [volee], v3(8, 0, 0)).modele, volee, "piece-copiee"],
    ["volée rattachée à l'autre étage", () => rattacherOccurrencesNiveau(lu, [volee], autreNiveau).modele, volee, "piece-autre-etage"],
  ];
  it.each(cas)("%s : ni IfcStair ni agrégation, pièce et motif nommés, classes et GlobalId gardés", (_nom, modifier, piece, motif) => {
    const m = modifier(), x = exporter(m);
    const { ifc } = lu.racine.occurrences[piece]!;
    expect(escaliersDe(x.contenu)).toEqual([]);
    expect(x.escaliersReemis).toBeUndefined();
    expect(x.pertesEscaliers).toEqual([{ escalier: attendus[0]!.globalId, nomEscalier: attendus[0]!.nom, piece: ifc!.globalId, nomPiece: nomDe(piece), motif }]);
    expect(controlerAvantEmissionIfc(m, options(schema)).find((c) => c.cle === "escaliers-modifies"))
      .toEqual({ cle: "escaliers-modifies", niveau: "attention", nombre: 1, isolees: 0, pieces: [{ motif, nom: nomDe(piece) }] });
    const relu = lireIfcStructure(x.contenu);
    expect(relireIfcStructure(x, schema, x.contenu).ecarts).toEqual([]);
    for (const id of [volee, autre]) if (m.racine.occurrences[id]) {
      const g = m.racine.occurrences[id]!.ifc!.globalId;
      expect(relu.objets.find((o) => o.globalId === g)).toMatchObject({ classe: "IfcStairFlight" });
    }
    expect(x.contenu.includes(".LANDING.")).toBe(piece !== palier);
    // Classes comptées avant l'export comme dans le fichier.
    expect(classesAExporter(m).classes).toEqual(x.classes);
  });

  it("un contour écrit depuis un autre sommet, une face masquée ou une matière ne changent pas la forme", () => {
    const m = redecouper((c) => ({ ...c, faces: Object.fromEntries(Object.entries(c.faces).reverse().map(([id, f], i) =>
      [id, { ...f, exterieur: [...f.exterieur.slice(1), f.exterieur[0]!], masquee: i === 0, materiauRecto: "bois" }])) }));
    const x = exporter(m);
    expect(escaliersDe(x.contenu)).toEqual(attendus);
    // La face masquée est bien écrite : le corps du fichier est le même.
    const triangles = (contenu: string) => lireIfcStructure(contenu).objets.map((o) => [o.globalId, o.triangles.length]);
    expect(triangles(x.contenu)).toEqual(triangles(exporter(lu).contenu));
  });

  it("annuler ou défaire la modification rend la preuve valable", () => {
    for (const [, modifier] of cas) {
      expect(exporter(modifier()).escaliersReemis).toBeUndefined();
      // Annuler rend l'état d'avant ; il n'a pas été altéré par la modification.
      expect(escaliersDe(exporter(lu).contenu)).toEqual(attendus);
    }
    const deplace = deplacer(lu, [volee], v3(.3, -.2, .5)).modele;
    expect(escaliersDe(exporter(deplacer(deplace, [volee], v3(-.3, .2, -.5)).modele).contenu)).toEqual(attendus);
    const change = rattacherOccurrencesNiveau(lu, [volee], autreNiveau).modele;
    expect(escaliersDe(exporter(rattacherOccurrencesNiveau(change, [volee], lu.racine.occurrences[volee]!.niveau!).modele).contenu)).toEqual(attendus);
    const copie = copier(lu, [volee], v3(8, 0, 0)).modele;
    const nouvelle = Object.keys(copie.racine.occurrences).find((id) => !lu.racine.occurrences[id])!;
    expect(escaliersDe(exporter(effacerEntites(copie, [nouvelle]).modele).contenu)).toEqual(attendus);
  });

  it("un delta de modification puis son inverse, enregistrés et relus, rendent l'escalier", () => {
    const deplace = deplacer(lu, [volee], v3(0, 0, .5)).modele;
    const aller = JSON.parse(JSON.stringify(differencePlanche(lu, deplace))), retour = JSON.parse(JSON.stringify(differencePlanche(deplace, lu)));
    expect(estDeltaPlanche(aller) && estDeltaPlanche(retour)).toBe(true);
    const document = lireModelePlanche(JSON.parse(JSON.stringify(lu)))!;
    const la = appliquerDeltaPlanche(document, aller);
    expect(exporter(la).pertesEscaliers).toHaveLength(1);
    expect(escaliersDe(exporter(appliquerDeltaPlanche(la, retour)).contenu)).toEqual(attendus);
  });

  it("l'escalier entièrement supprimé ne laisse aucune annonce", () => {
    const x = exporter(effacerEntites(lu, pieces).modele);
    expect([x.classes, x.pertesEscaliers, x.escaliersReemis]).toEqual([{}, undefined, undefined]);
  });

  it("une preuve altérée dans le document n'est pas crue", () => {
    const brut = JSON.parse(JSON.stringify(lu));
    brut.racine.occurrences[volee].ifc.escalier.lien.escalier = "0000000000000000000000";
    const x = exporter(lireModelePlanche(brut)!);
    expect(escaliersDe(x.contenu)).toEqual([]);
    expect(x.pertesEscaliers!.map((p) => p.motif).sort()).toEqual(["piece-absente", "preuve-invalide"]);
  });

  it("réimporté dans la Planche qui porte l'original : l'original garde ses identités, l'exemplaire n'en prend aucune", () => {
    const original = natif().modele;
    const x = exporter(importer(premier.contenu, original).modele);
    expect(escaliersDe(x.contenu)).toEqual(attendus);
    expect(x.renouveles).toBe(4);
    expect(x.pertesEscaliers).toMatchObject([{ escalier: attendus[0]!.globalId, motif: "identite-reservee" }]);
    expect(relireIfcStructure(x, schema, x.contenu).ecarts).toEqual([]);
    // Dit avant l'export : un seul IfcStair annoncé, et le motif.
    const m = importer(premier.contenu, original).modele;
    expect(x.classes.IfcStair).toBe(1);
    expect(classesAExporter(m).classes).toEqual(x.classes);
    expect(controlerAvantEmissionIfc(m, options(schema)).find((c) => c.cle === "escaliers-modifies"))
      .toEqual({ cle: "escaliers-modifies", niveau: "attention", nombre: 1, isolees: 0, pieces: [{ motif: "identite-reservee", nom: attendus[0]!.nom }] });
  });

  it.each(["escalier", "relation"] as const)("identité de l'%s déjà portée par un autre objet : annoncée comme à l'export", (cle) => {
    const lien = lu.racine.occurrences[volee]!.ifc!.escalier!.lien!;
    const { m, depart, arrivee } = jeu();
    const autreObjet = ok(poserEscalier(m, v3(20, 0, 0), v3(24, 0, 0), { depart, arrivee, largeur: 1, contremarches: 16, paillasse: .18 }));
    const occ = autreObjet.modele.annotations!.escaliers![autreObjet.id]!.occurrence;
    const porteur = identifierOccurrencesIfc(autreObjet.modele, { [occ]: { classe: "IfcBuildingElementProxy", globalId: lien[cle] } }).modele;
    const n = importer(premier.contenu, porteur).modele, x = exporter(n);
    expect(x.pertesEscaliers).toMatchObject([{ motif: "identite-reservee" }]);
    expect(classesAExporter(n).classes).toEqual(x.classes);
    expect(controlerAvantEmissionIfc(n, options(schema)).find((c) => c.cle === "escaliers-modifies")).toMatchObject({ nombre: 1, pieces: [{ motif: "identite-reservee" }] });
  });

  it("le même fichier importé deux fois : un seul motif, « escalier en double », pour l'escalier entier", () => {
    const m = importer(premier.contenu, lu).modele, x = exporter(m);
    expect(escaliersDe(x.contenu)).toEqual([]);
    expect(x.pertesEscaliers).toEqual([{ escalier: attendus[0]!.globalId, nomEscalier: attendus[0]!.nom, piece: null, nomPiece: null, motif: "escalier-en-double" }]);
    expect(classesAExporter(m).classes).toEqual(x.classes);
    expect(relireIfcStructure(x, schema, x.contenu).ecarts).toEqual([]);
  });

  // Le sceau n'a pas de clé : une preuve refaite de bout en bout doit rester sans effet sur le texte du fichier.
  it.each([
    ["type qui ferme la ligne STEP", { type: "STRAIGHT.);#9999=IFCWALL('0000000000000000000000',$,$,$,$,$,$,$,.NOTDEFINED" }],
    ["type inconnu", { type: "TOBOGGAN" }],
    ["contremarches non entières", { foulee: { contremarches: 5.5, marches: 4, hauteur: .3, giron: .3 } }],
    ["marches hors des entiers exacts", { foulee: { contremarches: 5, marches: 1e21, hauteur: .3, giron: .3 } }],
  ] as const)("preuve forgée et rescellée, %s : refusée, rien n'en est écrit", (_nom, forge) => {
    const brut = JSON.parse(JSON.stringify(lu));
    const { sceau: _, ...preuve } = { ...brut.racine.occurrences[volee].ifc.escalier, ...forge };
    brut.racine.occurrences[volee].ifc.escalier = { ...preuve, sceau: sha256Hex(texteCanonique(preuve)) };
    const x = exporter(lireModelePlanche(brut)!);
    expect(x.pertesEscaliers!.map((p) => p.motif)).toContain("preuve-invalide");
    expect(x.contenu).not.toMatch(/#9999=|TOBOGGAN|5\.5,4|1e\+21/);
    const ligne = [...lireStep(x.contenu).entites.values()].find((e) => e.type === "IFCSTAIRFLIGHT" && texteDe(e.args[0]) === lu.racine.occurrences[volee]!.ifc!.globalId)!;
    expect([ligne.args.slice(8, 12), enumDe(ligne.args[12])]).toEqual([[null, null, null, null], "NOTDEFINED"]);
  });

  it("témoin : la même preuve rescellée sans falsification est acceptée", () => {
    const brut = JSON.parse(JSON.stringify(lu));
    const { sceau: _, ...preuve } = brut.racine.occurrences[volee].ifc.escalier;
    brut.racine.occurrences[volee].ifc.escalier = { ...preuve, sceau: sha256Hex(texteCanonique(preuve)) };
    expect(escaliersDe(exporter(lireModelePlanche(brut)!).contenu)).toEqual(attendus);
  });

  it("deux IfcStair qui revendiquent la même pièce : aucun lien n'est attesté", () => {
    const f = lireStep(premier.contenu), stair = [...f.entites.values()].find((e) => e.type === "IFCSTAIR")!;
    const relation = [...f.entites.values()].find((e) => e.type === "IFCRELAGGREGATES" && refDe(e.args[4]) === stair.id)!;
    const ligne = (id: number) => premier.contenu.split("\n").find((l) => l.startsWith(`#${id}=`))!;
    const second = ligne(stair.id).replace(/^#\d+=IFCSTAIR\('[^']+'/, "#90001=IFCSTAIR('1000000000000000000001'");
    const lien = ligne(relation.id).replace(/^#\d+=IFCRELAGGREGATES\('[^']+'/, "#90002=IFCRELAGGREGATES('1000000000000000000002'").replace(`#${stair.id},`, "#90001,");
    const lus = importer(premier.contenu.replace("ENDSEC;\nEND-ISO", `${second}\n${lien}\nENDSEC;\nEND-ISO`));
    expect(Object.values(lus.modele.racine.occurrences).some((o) => o.ifc?.escalier?.lien)).toBe(false);
    expect(new Set(lus.pertesEscaliers!.map((p) => p.motif))).toEqual(new Set(["agregation-incomplete", "agregation-non-attestee"]));
    expect(escaliersDe(exporter(lus.modele).contenu)).toEqual([]);
  });

  it("importé sans les étages : l'escalier est gardé, rangé au bâtiment", () => {
    const sans = importerIfcStructure(modeleVide(), lireIfcStructure(premier.contenu), { ...choix, niveaux: false }, "essai.ifc").modele;
    expect(escaliersDe(exporter(sans).contenu)).toMatchObject([{ globalId: attendus[0]!.globalId, pieces: attendus[0]!.pieces }]);
  });
});

describe("Fichier ambigu ou incomplet : l'agrégation n'est pas supposée", () => {
  const contenu = exporterIfcStructure(natif().modele, options("IFC4")).contenu;
  const ligne = (type: string) => contenu.split("\n").find((l) => l.includes(`=${type}(`))!;
  const escalier = ligne("IFCSTAIR"), volee = ligne("IFCSTAIRFLIGHT");
  const n = (l: string) => /^#(\d+)=/.exec(l)![1]!;
  const relation = contenu.split("\n").find((l) => l.includes("=IFCRELAGGREGATES(") && l.includes(`,#${n(escalier)},(`))!;
  const ajouter = (l: string) => contenu.replace("ENDSEC;\nEND-ISO", `${l}\nENDSEC;\nEND-ISO`);
  // Table hors de `it.each(` : ses expressions régulières portent des apostrophes et des parenthèses que le
  // relevé des titres de tests (sources-tracabilite.ts) prendrait pour des chaînes.
  const casAmbigus: [string, string, string][] = [
    ["deux relations pour un escalier", ajouter(relation.replace(/^#\d+=IFCRELAGGREGATES\('.{22}'/, "#900001=IFCRELAGGREGATES('0aaaaaaaaaaaaaaaaaaaaa'")), "agregation-non-attestee"],
    ["GlobalId de l'escalier porté deux fois", ajouter(escalier.replace(/^#\d+/, "#900001")), "agregation-non-attestee"],
    ["pièce citée deux fois", contenu.replace(relation, relation.replace(/\(#(\d+),/, "(#$1,#$1,")), "agregation-incomplete"],
    ["pièce absente du fichier", contenu.replace(relation, relation.replace(/\(#(\d+),/, "(#999999,")), "agregation-incomplete"],
    ["volée sans corps", contenu.replace(volee, volee.replace(/^(#\d+=IFCSTAIRFLIGHT\('.{22}',(?:#\d+|\$),'[^']*',\$,\$,#\d+,)#\d+/, "$1$")), "agregation-incomplete"],
    ["escalier hors de tout étage", contenu.replace(new RegExp(`^#\\d+=IFCRELCONTAINEDINSPATIALSTRUCTURE\\(.*\\(#${n(escalier)}\\).*$`, "m"), ""), "agregation-non-attestee"],
    ["relation définie deux fois", ajouter(relation), "agregation-non-attestee"],
  ];
  it.each(casAmbigus)("%s", (_nom, faux, motif) => {
    expect(faux).not.toBe(contenu);
    const lu = importer(faux);
    expect(lu.pertesEscaliers!.map((p) => p.motif)).toContain(motif);
    const x = exporterIfcStructure(lu.modele, options("IFC4"));
    expect(escaliersDe(x.contenu)).toEqual([]);
    expect(x.escaliersReemis).toBeUndefined();
    // Les volées lues gardent leur classe, sans escalier.
    expect(x.classes.IfcStairFlight ?? 0).toBeGreaterThan(0);
  });

  it("escalier qui porte lui-même un corps : objet posé, pièces non rattachées, perte dite", () => {
    const forme = /^#\d+=IFCSTAIRFLIGHT\('.{22}',(?:#\d+|\$),'[^']*',\$,\$,#\d+,(#\d+)/.exec(volee)![1]!;
    const lu = importer(contenu.replace(escalier, escalier.replace(/,\$,\$,\.NOTDEFINED\.\);$/, `,${forme},$,.NOTDEFINED.);`)));
    expect(lu.pertesEscaliers!.map((p) => p.motif)).toEqual(["escalier-avec-corps"]);
    expect(exporterIfcStructure(lu.modele, options("IFC4")).classes).toEqual({ IfcStair: 1, IfcStairFlight: 2, IfcSlab: 1, IfcMember: 1 });
  });
});
