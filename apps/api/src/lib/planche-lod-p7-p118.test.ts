/** LOD-P7. P.118 en mémoire. Deux populations Atelier, aucune création de local par l'import Planche. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";
import { aireNette, exporterIfc, guidIfc as guidAtelier, importerModeleNatif, type JeuNatif } from "@parcours/atelier-model";
import {
  SCHEMAS_IFC, capturerLocauxIfc, importerIfcStructure, lireIfcStructure, lireStep,
  locauxTries, modeleVide, nombreDe, qualifierLocauxIfc, refDe, refsDe, texteDe,
} from "@parcours/sandbox-planche-model";

type Etage = {
  id: string;
  rooms: { level: string; code: string; name: string; area: number }[];
  paths: { role: string; id: string; name: string; closed: boolean; height: number }[];
};
type Exemple = JeuNatif & {
  nativeId: string; exampleId: string; sourceVersion: string; registry: { name: string };
  domains: { floorDesign: { levels: Record<string, Etage> } };
};
const horodatage = "2026-12-20T00:00:00Z"; // Horloge de recette Q01.

function importerP118() {
  const brut = readFileSync(new URL("../data/examples/p118-native-model.json", import.meta.url));
  assert.equal(createHash("sha256").update(brut).digest("hex"), "c577f1b3e182b81dee915cb6346699a6e5175c50b0899322d7bfac68a56baa83");
  const jeu = JSON.parse(brut.toString("utf8")) as Exemple;
  assert(jeu.nativeId && jeu.nativeId === jeu.registry.id);
  assert.equal(jeu.sourceVersion, "8.19.0");
  const { modele: atelier, rapport } = importerModeleNatif(jeu);
  const repartition: Record<string, number[]> = {};
  for (const [niveau, etage] of Object.entries(jeu.domains.floorDesign.levels)) {
    assert.equal(etage.id, niveau);
    const traces = etage.paths.filter(p => p.role === "room");
    repartition[niveau] = [etage.rooms.length, traces.length];
    for (const r of etage.rooms) {
      assert(r.level === niveau && r.code && r.name && r.area > 0);
      const espace = atelier.objets[`${niveau}-espace-${r.code}`];
      assert(espace?.classe === "espace" && espace.niveauId === niveau);
      assert.equal(espace.params.nom, r.name);
      assert.equal(espace.params.code, r.code);
      assert.deepEqual(espace.params.aireDeclaree, { value: r.area, unit: "m2" });
    }
    for (const p of traces) {
      assert(p.id && p.closed && p.height === 0);
      const piece = atelier.objets[p.id];
      assert(piece?.classe === "piece" && piece.niveauId === niveau);
      const { code, nom, aireDeclaree } = piece.params;
      assert.equal(code === null ? nom : `${code} · ${nom}`, p.name);
      assert.equal(aireDeclaree, null);
    }
  }
  assert.deepEqual(repartition, { ss: [4, 9], rdc: [8, 13], mezz: [8, 12], r1: [9, 14], r2: [7, 12], r3: [9, 14] });

  const relations = Object.values(atelier.relations).filter(r => r.kind === "correspond-a")
    .map(({ sourceId, targetId }) => ({ sourceId, targetId }));
  assert.equal(relations.length, 41);
  assert.equal(new Set(relations.map(r => r.sourceId)).size, 38);
  assert.equal(new Set(relations.map(r => r.targetId)).size, 41);
  for (const { sourceId, targetId } of relations) {
    const fiche = atelier.objets[sourceId], trace = atelier.objets[targetId];
    assert(fiche?.classe === "espace" && trace?.classe === "piece");
    assert(fiche.niveauId === trace.niveauId && fiche.params.code && fiche.params.code === trace.params.code);
  }
  const problemes = rapport.problemes.filter(p => p.type === "sans-correspondance" || p.type === "aire-ecart")
    .map(({ type, objetId, message }) => ({ type, objetId, message }));
  assert.equal(problemes.filter(p => p.type === "sans-correspondance").length, 23);
  assert.equal(problemes.filter(p => p.type === "aire-ecart").length, 14);

  const projet = { id: jeu.nativeId, nom: jeu.registry.name, code: jeu.exampleId };
  const { contenu } = exporterIfc(atelier, { projet, revision: 1, horodatage });
  const { entites, schema } = lireStep(contenu);
  assert.equal(schema, "IFC4X3_ADD2");
  const ecrits = [...entites.values()].filter(e => e.type === "IFCSPACE");
  const parGuid = new Map(ecrits.map(e => [texteDe(e.args[0]), e]));
  assert.equal(ecrits.length, 119);
  assert.equal(parGuid.size, 119);
  const agregations = [...entites.values()].filter(e => e.type === "IFCRELAGGREGATES");
  const definitions = [...entites.values()].filter(e => e.type === "IFCRELDEFINESBYPROPERTIES");
  const espaces = Object.values(atelier.objets).filter(o => o.classe === "espace" || o.classe === "piece").map(o => {
    assert(o.niveauId);
    const globalId = guidAtelier(`${projet.id}|${o.id}`);
    const niveauGlobalId = guidAtelier(`${projet.id}|niveau|${o.niveauId}`);
    const e = parGuid.get(globalId);
    assert(e);
    const parents = agregations.filter(r => refsDe(r.args[5]).includes(e.id)).map(r => entites.get(refDe(r.args[4])!));
    assert.equal(parents.length, 1);
    assert.equal(parents[0]?.type, "IFCBUILDINGSTOREY");
    assert.equal(texteDe(parents[0].args[0]), niveauGlobalId);
    const { code, nom, aireDeclaree } = o.params;
    assert(nom);
    assert.equal(texteDe(e.args[2]), code ?? nom);
    assert.equal(texteDe(e.args[7]), nom);
    const polygones = o.classe === "espace" ? o.params.polygones : [o.params];
    const aire = polygones.reduce((s, p) => s + aireNette(p.contour, p.trous), 0);
    const mesure = Math.round(aire * 1e6) / 1e6; // Précision de NetFloorArea dans l'export Atelier.
    const jeux = definitions.filter(d => refsDe(d.args[4]).includes(e.id)).map(d => entites.get(refDe(d.args[5])!));
    const quantites = jeux.filter(j => j?.type === "IFCELEMENTQUANTITY" && texteDe(j.args[2]) === "Qto_SpaceBaseQuantities")
      .flatMap(j => refsDe(j!.args[5])).map(id => entites.get(id));
    const proprietes = jeux.filter(j => j?.type === "IFCPROPERTYSET" && texteDe(j.args[2]) === "Fadi_Piece")
      .flatMap(j => refsDe(j!.args[4])).map(id => entites.get(id));
    const nettes = quantites.filter(q => q?.type === "IFCQUANTITYAREA" && texteDe(q.args[0]) === "NetFloorArea");
    const declarees = proprietes.filter(p => p?.type === "IFCPROPERTYSINGLEVALUE" && texteDe(p.args[0]) === "AireDeclaree");
    assert.deepEqual(nettes.map(q => nombreDe(q!.args[3])), [mesure]);
    assert.deepEqual(declarees.map(p => nombreDe(p!.args[2])), aireDeclaree ? [aireDeclaree.value] : []);
    return { id: o.id, classe: o.classe, globalId, niveauGlobalId, code, nom, surfaceDeclaree: aireDeclaree?.value ?? null, surfaceMesuree: mesure };
  });
  assert.equal(espaces.filter(e => e.classe === "espace").length, 45);
  assert.equal(espaces.filter(e => e.classe === "piece").length, 74);
  assert.equal(espaces.filter(e => e.code === null).length, 17);
  assert.equal(new Set(espaces.map(e => e.globalId)).size, 119);

  const lecture = lireIfcStructure(contenu);
  assert.equal(lecture.espaces, 119);
  const choix = { niveaux: true, trame: false, georef: false };
  const fichier = "atelier.ifc";
  const source = { piece: jeu.nativeId, version: jeu.sourceVersion, contenu, espaces, relations, problemes, choix, fichier };
  const { modele, niveaux } = importerIfcStructure(modeleVide(), lecture, choix, fichier);
  assert.equal(niveaux, 6);
  assert.deepEqual(locauxTries(modele), []);
  return { modele, source };
}

let exemple: ReturnType<typeof importerP118>;
beforeAll(() => { exemple = importerP118(); }, 120_000);

// Import Planche d'un contenu IFC, partagé en lecture seule entre les essais qui relisent le même contenu (les variantes
// sont les mêmes pour les trois schémas d'émission). Le modèle est figé : aucun essai ne peut le modifier. Quatre
// contenus au plus sont gardés, le plus ancien sort d'abord.
const importsPartages = new Map<string, ReturnType<typeof importerIfcStructure>["modele"]>();
function importerPartage(contenu: string, choix: Parameters<typeof importerIfcStructure>[2], fichier: string) {
  const cle = createHash("sha256").update(JSON.stringify([contenu, choix, fichier])).digest("hex");
  let modele = importsPartages.get(cle);
  if (!modele) {
    modele = contenu === exemple.source.contenu && choix === exemple.source.choix && fichier === exemple.source.fichier
      ? exemple.modele
      : importerIfcStructure(modeleVide(), lireIfcStructure(contenu), choix, fichier).modele;
    if (importsPartages.size >= 4) importsPartages.delete(importsPartages.keys().next().value!);
    importsPartages.set(cle, modele);
  }
  assert(Object.isFrozen(modele) && Object.isFrozen(modele.racine) && Object.isFrozen(modele.definitions));
  return { modele };
}

it.each(SCHEMAS_IFC)("LOD-P7 P.118 %s : 119 pertes individuelles à l'import Planche et aucun IfcSpace réexporté", schema => {
  const { modele, source } = exemple;
  const { piece, version, relations, problemes } = source;
  const options = { schema, georef: false, reference: null, nom: piece, maintenant: new Date(horodatage) };
  const emission = capturerLocauxIfc(modele, options, version, source);
  const relecture = lireStep(emission.contenu);
  assert.equal(relecture.schema, schema);
  assert.equal([...relecture.entites.values()].filter(e => e.type === "IFCSPACE").length, 0);

  const rapport = qualifierLocauxIfc({ modele, version, emission, source: structuredClone(source) });
  assert.equal(rapport.schema, schema);
  assert.equal(rapport.version, version);
  assert.equal(rapport.acceptationP118, "NE");
  assert.deepEqual(rapport.locaux, []);
  assert.deepEqual(rapport.motifs, []);
  const retour = rapport.source;
  assert(retour && retour.piece === piece && retour.version === version);
  assert.deepEqual(retour.relations, relations);
  assert.deepEqual(retour.problemes, problemes);
  assert.equal(retour.espaces.length, 119);
  for (const attendu of source.espaces) {
    const ligne = retour.espaces.find(l => l.id === attendu.id);
    expect(ligne).toMatchObject({ ...attendu, etape: "import-planche", numero: null,
      hauteurDeclaree: null, hauteurMesuree: null });
    expect(ligne?.motifs).toContain("local-non-importe");
    expect(ligne?.motifs).not.toContain("source-ifc-non-concordante");
  }
}, 120_000);

it("ne conclut pas à 119 pertes à partir d'une Planche vide sans rapport avec l'import", () => {
  const { source } = exemple;
  const { version } = source;
  const modele = modeleVide();
  const emission = capturerLocauxIfc(modele, {
    schema: "IFC4", georef: false, reference: null, nom: source.piece, maintenant: new Date(horodatage),
  }, version, source);
  const rapport = qualifierLocauxIfc({ modele, emission, version, source });
  expect(rapport.motifs).toContain("source-ifc-non-concordante");
  expect(rapport.source).toBeNull();
}, 120_000);

it("refuse les substitutions de source après émission", () => {
  const { modele, source } = exemple;
  const { version } = source;
  const emission = capturerLocauxIfc(modele, {
    schema: "IFC4", georef: false, reference: null, nom: source.piece, maintenant: new Date(horodatage),
  }, version, source);
  for (const autre of [{ version: "autre" }, { piece: "autre" }, { espaces: [] }, { relations: [] }, { problemes: [] }]) {
    const rapport = qualifierLocauxIfc({ modele, emission, version, source: { ...source, ...autre } });
    expect(rapport.motifs).toContain("source-ifc-non-concordante");
    expect(rapport.source).toBeNull();
  }
}, 120_000);

it("ne crédite pas un inventaire vide ou une mesure étrangère aux quantités relues", () => {
  const { modele, source } = exemple;
  const { version } = source;
  const options = { schema: "IFC4" as const, georef: false, reference: null, nom: source.piece, maintenant: new Date(horodatage) };
  const incomplet = { ...source, espaces: [] };
  const vide = qualifierLocauxIfc({ modele, version, source: incomplet, emission: capturerLocauxIfc(modele, options, version, incomplet) });
  expect(vide.motifs).toContain("source-ifc-non-concordante");
  expect(vide.source).toBeNull();

  const premier = source.espaces[0]!;
  const modifie = { ...source, espaces: [{ ...premier, surfaceMesuree: -1 }, ...source.espaces.slice(1)] };
  const emission = capturerLocauxIfc(modele, options, version, modifie);
  const rapport = qualifierLocauxIfc({ modele, version, source: modifie, emission });
  expect(rapport.motifs).toContain("source-ifc-non-concordante");
  const ligne = rapport.source?.espaces.find(e => e.id === premier.id);
  expect(ligne?.surfaceMesuree).toBeNull();
  expect(ligne?.motifs).toContain("source-ifc-non-concordante");
}, 120_000);

it("refuse les placements relatifs incohérents avant capture sans invalider les autres espaces P.118", () => {
  const source = structuredClone(exemple.source);
  const { version, choix, fichier } = source;
  const { entites } = lireStep(source.contenu);
  const parGuid = new Map([...entites.values()].filter(e => e.type === "IFCSPACE").map(e => [texteDe(e.args[0]), e]));
  const variantes = new Map([
    ["EX118-mezz-BAND-0", "$"], // F1 : le placement de cet espace, sans repère
    ["mezz-espace-M01", "#900001"], // référence absente
    ["mezz-espace-M02", "#6"], // point au lieu d'un repère
    ["mezz-espace-M03", "#40"], // décalage de l'étage appliqué une seconde fois
    ["mezz-espace-M04", "#900002"], // axes parallèles
    ["mezz-espace-M05", "#900003"], // axes permutés
  ]);
  for (const id of [900001, 900002, 900003]) assert(!entites.has(id));
  source.contenu = source.contenu.replace("#9=IFCAXIS2PLACEMENT3D(#6,#7,#8);", [
    "#9=IFCAXIS2PLACEMENT3D(#6,#7,#8);",
    "#900002=IFCAXIS2PLACEMENT3D(#6,#7,#7);",
    "#900003=IFCAXIS2PLACEMENT3D(#6,#8,#7);",
  ].join("\n"));
  assert(source.contenu.includes("#900003=IFCAXIS2PLACEMENT3D"));
  for (const [id, repere] of variantes) {
    const attendu = source.espaces.find(e => e.id === id);
    assert(attendu);
    const placement = refDe(parGuid.get(attendu.globalId)?.args[5]);
    const original = `#${placement}=IFCLOCALPLACEMENT(#41,#9);`;
    assert(source.contenu.includes(original));
    source.contenu = source.contenu.replace(original, `#${placement}=IFCLOCALPLACEMENT(#41,${repere});`);
  }
  assert.equal(source.contenu.match(/=IFCLOCALPLACEMENT\(#41,\$\);/g)?.length, 1);
  const { modele } = importerIfcStructure(modeleVide(), lireIfcStructure(source.contenu), choix, fichier);
  const emission = capturerLocauxIfc(modele, {
    schema: "IFC4", georef: false, reference: null, nom: source.piece, maintenant: new Date(horodatage),
  }, version, source);
  const rapport = qualifierLocauxIfc({ modele, version, source, emission });
  const lignes = rapport.source?.espaces;
  assert(lignes && lignes.length === 119);
  for (const attendu of source.espaces) {
    const ligne = lignes.find(l => l.id === attendu.id);
    assert(ligne);
    expect(ligne).toMatchObject({ globalId: attendu.globalId, classe: attendu.classe, etape: "import-planche" });
    expect(ligne.motifs).toContain("local-non-importe");
    if (variantes.has(attendu.id)) {
      expect.soft(ligne, attendu.id).toMatchObject({ surfaceDeclaree: null, surfaceMesuree: null });
      expect.soft(ligne.motifs, attendu.id).toContain("source-ifc-non-concordante");
    } else {
      expect(ligne, attendu.id).toMatchObject(attendu);
      expect(ligne.motifs).not.toContain("source-ifc-non-concordante");
    }
  }
  expect(rapport.motifs).toContain("source-ifc-non-concordante");
}, 120_000);

it("refuse les surfaces des espaces dont le placement de l'étage manque", () => {
  const source = structuredClone(exemple.source);
  const { version, choix, fichier } = source;
  const temoin = source.espaces.find(espace => espace.id === "EX118-mezz-BAND-0");
  assert(temoin);
  assert.equal(temoin.surfaceMesuree, 5.732916);
  const { entites } = lireStep(source.contenu);
  const etage = [...entites.values()].find(e => e.type === "IFCBUILDINGSTOREY" && texteDe(e.args[0]) === temoin.niveauGlobalId);
  const placement = entites.get(refDe(etage?.args[5]) ?? -1);
  assert(placement?.type === "IFCLOCALPLACEMENT");
  const parent = refDe(placement.args[0]);
  const repere = refDe(placement.args[1]);
  assert(parent !== null && repere !== null);
  const lignePlacement = `#${placement.id}=IFCLOCALPLACEMENT(#${parent},#${repere});`;
  assert(source.contenu.includes(lignePlacement));
  source.contenu = source.contenu.replace(lignePlacement, `#${placement.id}=IFCLOCALPLACEMENT(#${parent},$);`);

  const { modele } = importerIfcStructure(modeleVide(), lireIfcStructure(source.contenu), choix, fichier);
  const emission = capturerLocauxIfc(modele, {
    schema: "IFC4", georef: false, reference: null, nom: source.piece, maintenant: new Date(horodatage),
  }, version, source);
  const rapport = qualifierLocauxIfc({ modele, version, source, emission });
  const espacesRelus = rapport.source?.espaces;
  assert(espacesRelus && espacesRelus.length === 119);
  const ligneTemoin = espacesRelus.find(e => e.id === temoin.id);
  expect(ligneTemoin?.surfaceMesuree).toBeNull();
  expect(rapport.motifs).toContain("source-ifc-non-concordante");
  const etageTouche = source.espaces.filter(s => s.niveauGlobalId === temoin.niveauGlobalId);
  expect(etageTouche).toHaveLength(20);
  for (const attendu of source.espaces) {
    const ligne = espacesRelus.find(e => e.id === attendu.id);
    assert(ligne);
    expect(ligne).toMatchObject({ globalId: attendu.globalId, classe: attendu.classe, etape: "import-planche" });
    expect(ligne.motifs).toContain("local-non-importe");
    if (attendu.niveauGlobalId === temoin.niveauGlobalId) {
      expect(ligne, attendu.id).toMatchObject({ surfaceDeclaree: null, surfaceMesuree: null });
      expect(ligne.motifs).toContain("source-ifc-non-concordante");
    } else {
      expect(ligne, attendu.id).toMatchObject(attendu);
      expect(ligne.motifs).not.toContain("source-ifc-non-concordante");
    }
  }
}, 120_000);

it.each(SCHEMAS_IFC)("P.118 %s : le doublon de l'agrégation ne refuse que la mezzanine", schema => {
  const { source } = exemple;
  // Relation étage → espaces retrouvée par ses étages, jamais par son rang dans le fichier.
  const mezzanine = source.espaces.find(e => e.id === "EX118-mezz-BAND-0")!.niveauGlobalId;
  const numero = (guid: string) => source.contenu.split("\n").find(l => l.includes(`=IFCBUILDINGSTOREY('${guid}'`))?.split("=")[0];
  const etage = numero(mezzanine), voisin = numero(source.espaces.find(e => e.niveauGlobalId !== mezzanine)!.niveauGlobalId);
  assert(etage && voisin);
  const relations = source.contenu.split("\n").filter(l => l.includes("=IFCRELAGGREGATES(") && l.includes(`,${etage},(`));
  const [relation] = relations;
  assert(relation && relations.length === 1);
  const autre = relation.replace(`,${etage},(`, `,${voisin},(`);
  const ids = new Set(source.espaces.filter(e => e.niveauGlobalId === mezzanine).map(e => e.id));
  assert.equal(ids.size, 20);

  function relire(contenu: string) {
    const copie = { ...source, contenu };
    const { modele } = importerPartage(contenu, copie.choix, copie.fichier);
    const emission = capturerLocauxIfc(modele, {
      schema, georef: false, reference: null, nom: copie.piece, maintenant: new Date(horodatage),
    }, copie.version, copie);
    const rapport = qualifierLocauxIfc({ modele, version: copie.version, source: copie, emission });
    assert.equal(rapport.acceptationP118, "NE");
    const lignes = rapport.source?.espaces;
    assert(lignes && lignes.length === 119);
    if (contenu !== source.contenu) expect(rapport.motifs).toContain("definition-step-dupliquee");
    const autres = lignes.filter(e => !ids.has(e.id));
    assert.equal(autres.length, 99);
    return {
      touchees: lignes.filter(e => ids.has(e.id)),
      empreinte: createHash("sha256").update(JSON.stringify(autres)).digest("hex"),
    };
  }

  const intact = relire(source.contenu);
  expect(intact.touchees.every(e => !e.motifs.includes("source-ifc-non-concordante"))).toBe(true);
  for (const [premiere, seconde] of [[relation, autre], [autre, relation]] as const) {
    const double = premiere + "\n" + seconde.replace("=", "/* note */=");
    const resultat = relire(source.contenu.replace(relation, () => double));
    expect(resultat.empreinte).toBe(intact.empreinte);
    expect(resultat.touchees).toHaveLength(20);
    for (const ligne of resultat.touchees) {
      expect(ligne.motifs, ligne.id).toContain("definition-step-dupliquee");
      expect(ligne.motifs, ligne.id).toContain("source-ifc-non-concordante");
      expect(ligne).toMatchObject({ surfaceDeclaree: null, surfaceMesuree: null });
    }
  }
}, 180_000);

const variantesExclusion = ["même numéro", "copie #900001", "mur"] as const;
it.each(SCHEMAS_IFC.flatMap(schema => variantesExclusion.map(variante => ({ schema, variante }))))(
  "P.118 $schema : exclusion ciblée d'un espace ($variante)", ({ schema, variante }) => {
    const { source } = exemple;
    // L'espace est désigné par son nom : son numéro STEP change avec le reste du fichier.
    const cible = source.espaces.find(e => e.id === "EX118-mezz-BAND-0");
    assert(cible);
    const ligne = source.contenu.split("\n").find(l => l.includes(`=IFCSPACE('${cible.globalId}',`));
    const numero = ligne?.match(/^#\d+=/)?.[0];
    assert(ligne && numero);
    function relire(contenu: string) {
      const copie = { ...source, contenu };
      const { modele } = importerPartage(contenu, copie.choix, copie.fichier);
      const emission = capturerLocauxIfc(modele, {
        schema, georef: false, reference: null, nom: copie.piece, maintenant: new Date(horodatage),
      }, copie.version, copie);
      return qualifierLocauxIfc({ modele, version: copie.version, source: copie, emission });
    }
    let contenu: string;
    if (variante === "même numéro") {
      const absent = relire(source.contenu.replace(ligne, ""));
      expect(absent.source).toBeNull();
      expect(absent.motifs).toContain("source-ifc-non-concordante");
      expect(absent.motifs).not.toContain("definition-step-dupliquee");
      contenu = source.contenu.replace(ligne, () => ligne + "\n" + ligne.replace("=", "/* note */="));
    } else if (variante === "copie #900001") {
      expect(source.contenu).not.toMatch(/^#900001=/m);
      contenu = source.contenu.replace(ligne, () => ligne + "\n" + ligne.replace(numero, "#900001="));
    } else {
      const mur = source.contenu.match(/^(#\d+)=IFCWALL\('([^']+)'/m);
      assert(mur && mur[2] !== cible.globalId);
      contenu = source.contenu.replace(mur[0], () => `${mur[1]}=IFCWALL('${cible.globalId}'`);
    }
    const double = relire(contenu);
    expect(double.acceptationP118).toBe("NE");
    expect(double.motifs).toEqual(expect.arrayContaining(["source-ifc-non-concordante", "definition-step-dupliquee"]));
    const espaces = double.source?.espaces;
    assert(espaces && espaces.length === 119);
    const refuse = espaces.find(e => e.id === cible.id);
    expect(refuse?.motifs).toEqual(expect.arrayContaining(["source-ifc-non-concordante", "definition-step-dupliquee"]));
    expect(refuse).toMatchObject({ surfaceDeclaree: null, surfaceMesuree: null });
    const autres = espaces.filter(e => e.id !== cible.id);
    expect(autres).toHaveLength(118);
    for (const e of autres) {
      const attendu = source.espaces.find(s => s.id === e.id);
      assert(attendu);
      expect(e).toMatchObject(attendu);
      expect(e.motifs).not.toContain("source-ifc-non-concordante");
      expect(e.motifs).not.toContain("definition-step-dupliquee");
    }
  }, 180_000);
