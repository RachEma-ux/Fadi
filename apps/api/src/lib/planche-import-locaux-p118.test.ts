import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { exporterIfc, importerModeleNatif, type JeuNatif } from "@parcours/atelier-model";
import {
  importerIfcStructure, exporterIfcStructure, importerIfcAvecLocaux, exporterLocauxIfc, lireIfcStructure, lireStep, texteDe, refDe, refsDe,
  locauxTries, modeleVide, SCHEMAS_IFC, sha256Hex, mesurerLocal, lireModelePlanche,
} from "@parcours/sandbox-planche-model";

const horodatage = "2026-12-20T00:00:00.000Z";
const choix = { niveaux: true, trame: false, georef: false };

function sourceP118() {
  const jeu = JSON.parse(readFileSync(new URL("../data/examples/p118-native-model.json", import.meta.url), "utf8")) as JeuNatif;
  return exporterIfc(importerModeleNatif(jeu).modele, {
    projet: { id: "temoin-espaces", code: "P118", nom: "P.118" }, revision: 1, horodatage,
  }).contenu;
}

it("P.118 · l’import historique garde les objets et les niveaux, sans créer de local", () => {
  const lecture = lireIfcStructure(sourceP118());
  expect(lecture.espaces).toBe(119);
  const stock = importerIfcStructure(modeleVide(), lecture, choix, "P118.ifc");
  expect(stock.objets).toBe(1421);
  expect(stock.niveaux).toBe(6);
  expect(locauxTries(stock.modele)).toHaveLength(0);
  const ids = Object.values(stock.modele.racine.occurrences).map(o => o.ifc!.globalId).sort();
  expect(new Set(ids).size).toBe(stock.objets);
  for (const schema of SCHEMAS_IFC) {
    const fichier = exporterIfcStructure(stock.modele, {
      schema, nom: "P118", georef: false, reference: null, maintenant: new Date(horodatage),
    });
    const retour = lireIfcStructure(fichier.contenu);
    expect(retour.espaces).toBe(0);
    expect(retour.etages).toHaveLength(stock.niveaux);
    expect(retour.objets.map(o => o.globalId).sort()).toEqual(ids);
  }
}, 180_000);

it("P.118 · suit chaque espace par identité, y compris les refus, du STEP Atelier au retour", () => {
  const source = sourceP118();
  const table = lireStep(source).entites;
  const espaces = [...table.values()].filter(e => e.type === "IFCSPACE");
  expect(espaces).toHaveLength(119);
  const resultat = importerIfcAvecLocaux(modeleVide(), source, choix, "P118.ifc");
  expect(resultat.lignes).toHaveLength(119);
  expect(resultat.niveaux).toBe(6);
  expect(resultat.objets).toBe(1421);
  expect(resultat.lignes.filter(l => l.aireDeclaree !== null)).toHaveLength(45);
  expect(resultat.lignes.filter(l => l.aireNette !== null)).toHaveLength(119);
  const locaux = locauxTries(resultat.modele);
  console.log("Refus IFC",resultat.lignes.filter(l => l.refus).map(l => [l.name,l.refus]));
  const admis = resultat.lignes.filter(l => l.localId);
  // Les 45 espaces du programme sont donnés dans un repère que la source ne relie pas au plan : dits, jamais posés.
  expect(admis.filter(l => l.aireDeclaree !== null)).toHaveLength(0);
  expect(admis.filter(l => l.aireNette !== null)).toHaveLength(73);
  expect(resultat.lignes.filter(l => l.refus === "repere-non-relie")).toHaveLength(45);
  expect(resultat.lignes.filter(l => l.refus === "trou-degenere")).toHaveLength(1);
  // Sept contours portent deux sommets à un milliardième de mètre : réunis, et comptés.
  expect(resultat.lignes.filter(l => l.nettoye)).toHaveLength(7);
  expect(resultat.lignes.filter(l => l.refus)).toHaveLength(46);
  expect(locaux).toHaveLength(73);
  expect(Object.keys(resultat.modele.racine.occurrences)).toHaveLength(resultat.objets + locaux.length);
  expect(resultat.source).toBe(sha256Hex(source));
  expect(lireModelePlanche(JSON.parse(JSON.stringify(resultat.modele)))).not.toBeNull();
  for (const local of locaux) {
    const mesure = mesurerLocal(resultat.modele,local);
    expect(mesure.niveau?.id).toBe(local.ifc!.niveauId);
    expect(mesure.hauteur).toBeNull();
    expect(mesure.volume).toBeNull();
    expect(mesure.surface).toBeGreaterThan(0);
  }
  for (const schema of SCHEMAS_IFC) {
    const retour = exporterLocauxIfc(resultat.modele, resultat, {
      schema, nom: "P118", georef: false, reference: null, maintenant: new Date(horodatage),
    });
    const refus: Record<string, number> = {};
    const bilan = new Map<number, Record<string, number>>();
    expect(retour.lignes).toHaveLength(119);
    expect(retour.sortie).toBe(sha256Hex(retour.fichier.contenu));
    expect(retour.empreinte).toBe(resultat.empreinte);
    // Les supports de sol ne sont pas des objets génériques.
    const relu = lireIfcStructure(retour.fichier.contenu);
    expect(relu.objets).toHaveLength(1421);
    const objetsEmis = relu.objets.map(o => o.globalId);
    const idsImportes = Object.values(resultat.modele.racine.occurrences).flatMap(o => o.ifc ? [o.ifc.globalId] : []);
    expect(objetsEmis.sort()).toEqual(idsImportes.sort());
    expect(relu.espaces).toBe(locaux.length);
    expect(relu.etages).toHaveLength(resultat.niveaux);
    const entites = [...lireStep(retour.fichier.contenu).entites.values()];
    expect(entites.filter(e => e.type === "IFCFACEBOUND")).toHaveLength(2);
    expect(entites.filter(e => e.type === "IFCQUANTITYAREA" && texteDe(e.args[0]) === "NetFloorArea")).toHaveLength(73);
    expect(entites.filter(e => e.type === "IFCPROPERTYSINGLEVALUE" && texteDe(e.args[0]) === "AireDeclaree")).toHaveLength(0);
    const emis = entites.filter(e => e.type === "IFCSPACE");
    const liens = entites.filter(e => e.type === "IFCRELAGGREGATES");
    for (const e of espaces) {
      const ligne = retour.lignes.find(l => l.reference === e.id)!;
      expect(ligne.globalId).toBe(texteDe(e.args[0]));
      expect(ligne.numero).toBeNull();
      expect(ligne.hauteur).toBeNull();
      expect(ligne.motifs).toContain("numero-absent");
      const ref = ligne.referenceEtage!;
      const etage = table.get(ref)!;
      expect(etage.type).toBe("IFCBUILDINGSTOREY");
      expect(ligne.etageGlobalId).toBe(texteDe(etage.args[0]));
      const relation = table.get(ligne.referenceRelation!)!;
      expect(relation.type).toBe("IFCRELAGGREGATES");
      expect(refDe(relation.args[4])).toBe(ref);
      expect(refsDe(relation.args[5])).toContain(e.id);
      const bilanEtage = bilan.get(ref) ?? {};
      bilan.set(ref, bilanEtage);
      for (const motif of ["source", ligne.refus ?? "cree", ...ligne.retour])
        bilanEtage[motif] = (bilanEtage[motif] ?? 0) + 1;
      if (!ligne.localId) {
        expect(ligne.emis).toBeNull();
        expect(ligne.retour).toContain("import-refuse");
        expect(ligne.refus).toBeTruthy();
        refus[ligne.refus!] = (refus[ligne.refus!] ?? 0) + 1;
        continue;
      }
      expect(ligne.emis).toBe(ligne.globalId);
      expect(ligne.coteReemise).toBe(ligne.coteImportee);
      expect(ligne.retour).not.toContain("etage-perdu");
      expect(ligne.retour).not.toContain("aireNette-non-reemis");
      expect(ligne.retour).not.toContain("aireDeclaree-non-reemis");
      const objets = emis.filter(x => texteDe(x.args[0]) === ligne.globalId);
      expect(objets).toHaveLength(1);
      const x = objets[0]!;
      expect(texteDe(x.args[2])).toBe(texteDe(e.args[2]));
      expect(texteDe(x.args[7])).toBe(texteDe(e.args[7]));
      const parents = liens.filter(r => refsDe(r.args[5]).includes(x.id));
      expect(parents).toHaveLength(1);
      const parent = entites.find(r => r.id === refDe(parents[0]!.args[4]))!;
      expect(texteDe(parent.args[0])).toBe(ligne.etageGlobalId);
      expect(ligne.retour.filter(m => m.startsWith("contour"))).toEqual([]);
    }
    expect(locaux.length + Object.values(refus).reduce((a,b) => a+b, 0)).toBe(119);
    expect(bilan.size).toBe(6);
    expect([...bilan.values()].map(b => b["source"]).sort((a,b) => a! - b!)).toEqual([13,19,20,21,23,23]);
    console.log(schema, locaux.length, "créés", refus, emis.length, "réémis", retour.sortie);
    for (const [ref, compte] of bilan) console.log(schema, texteDe(table.get(ref)!.args[2]), JSON.stringify(compte));
  }
}, 180_000);

it("P.118 · permutation des définitions sans changement d’identité ni de motif", () => {
  const source = sourceP118();
  const definition = /^#\d+\s*=.*;$/gm;
  const ordre = source.match(definition)!;
  expect(ordre.filter(l => /=\s*IFCSPACE\(/i.test(l))).toHaveLength(119);
  const melange = [...ordre];
  let graine = 118;
  for (let i = melange.length - 1; i > 0; i--) {
    graine = (Math.imul(1664525, graine) + 1013904223) >>> 0;
    const j = graine % (i + 1);
    [melange[i], melange[j]] = [melange[j]!, melange[i]!];
  }
  function bilan(definitions: string[]) {
    let k = 0;
    const t = source.replace(definition, () => definitions[k++]!);
    const { lignes } = importerIfcAvecLocaux(modeleVide(),t,choix,"P118.ifc");
    const crees = lignes.filter(l => l.localId).map(l => l.globalId).sort();
    console.log("GUID créés",crees.length,sha256Hex(JSON.stringify(crees)));
    return lignes.map(l => [l.globalId, l.etageGlobalId, !!l.localId, l.refus, ...l.motifs]).sort((a,b) => String(a[0]).localeCompare(String(b[0])));
  }
  const initial = bilan(ordre);
  const inverse = bilan([...ordre].reverse());
  const permute = bilan(melange);
  expect(inverse).toEqual(initial);
  expect(permute).toEqual(initial);
}, 300_000);

it("P.118 · raccord lecteur, seule la relation dupliquée de mezzanine invalide ses 20 espaces", () => {
  const source = sourceP118();
  const lire = (texte: string) => importerIfcAvecLocaux(modeleVide(),texte,choix,"P118.ifc");
  const initial = lire(source);
  // Les numéros STEP suivent le jeu natif : la relation est retrouvée par son étage, jamais figée.
  const mezzanine = initial.lignes.filter(l => l.referenceEtage === 42);
  expect(mezzanine).toHaveLength(20);
  const relation = mezzanine[0]!.referenceRelation!;
  expect(mezzanine.every(l => l.referenceRelation === relation)).toBe(true);
  const original = source.match(new RegExp(`^#${relation}=IFCRELAGGREGATES\\(.*$`, "m"))![0];
  expect(original).toContain(",#42,(");
  const autre = original.replace(`#${relation}=`, `#${relation}/* note */=`).replace(",#42,(", ",#34,(");
  expect(autre).toContain(",#34,(");
  expect(initial.lignes.some(l => l.referenceEtage === 34)).toBe(true);
  const cibles = new Set(mezzanine.map(l => l.globalId));
  for (const paire of [[original,autre],[autre,original]]) {
    const r = lire(source.replace(original,paire.join("\n")));
    expect(r.objets).toBe(initial.objets);
    expect(r.niveaux).toBe(initial.niveaux);
    expect(r.lignes).toHaveLength(119);
    expect(r.refusDefinitions).toEqual([{ reference:relation, motif:"definition-step-dupliquee" }]);
    const refuses = r.lignes.filter(l => l.refus === "definition-step-dupliquee");
    expect(refuses).toHaveLength(20);
    expect(new Set(refuses.map(l => l.globalId))).toEqual(cibles);
    expect(refuses.every(l => l.localId === null && l.surface === null)).toBe(true);
    const autres = (resultat: typeof r) => resultat.lignes.filter(l => !cibles.has(l.globalId))
      .map(l => ({ ...l, localId: !!l.localId }));
    expect(autres(r)).toHaveLength(99);
    expect(autres(r)).toEqual(autres(initial));
  }
}, 300_000);
