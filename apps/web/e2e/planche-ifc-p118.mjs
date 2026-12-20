/**
 * Q12 : aller-retour relationnel du corpus versionné dans la Planche Sandbox.
 * Ce témoin de reconstruction utilise le paquet modèle et ne crée ni compte ni projet.
 */
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tsImport } from "tsx/esm/api";

const { preparerCorpusIfcQ12, exporterIfcQ12, importerIfcQ12 } =
  await tsImport("@parcours/sandbox-planche-model/ifc-q12", import.meta.url);
const { ajouterNiveau, empreintePlanche, exporterIfcStructure, modeleVide, poserDalle, surfaceDalle, volume } =
  await tsImport("@parcours/sandbox-planche-model", import.meta.url);
const { lireGrapheIfcQ12, verifierBaieIfcQ12, verifierTremieIfcQ12 } =
  await tsImport("../../../packages/sandbox-planche-model/src/ifc-q12-admission.ts", import.meta.url);
const { mesurerDalleIfcQ12 } =
  await tsImport("../../../packages/sandbox-planche-model/src/ifc-q12-surfaces.ts", import.meta.url);
const { listeDe, nombreDe, refDe, texteDe } =
  await tsImport("../../../packages/sandbox-planche-model/src/ifc-step.ts", import.meta.url);

function verifier(r) {
  if (!r.ok) assert.fail(JSON.stringify(r));
  return r;
}

function temoinTremieAutonome() {
  // Q12-T1 reproduit le cas R+1 de dalles.test.ts, séparément du corpus P.118.
  const rect = (x, y, l, p) => [{ x, y, z: 0 }, { x: x + l, y, z: 0 },
    { x: x + l, y: y + p, z: 0 }, { x, y: y + p, z: 0 }];
  const rdc = verifier(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 2.9 }));
  const r1 = verifier(ajouterNiveau(rdc.modele, { nom: "R+1", altitude: 2.9, hauteur: 2.9 }));
  const niveau = r1.modele.annotations.niveaux[r1.id];
  const pose = verifier(poserDalle(r1.modele, rect(0, 0, 8, 6), [rect(2, 2, 1.8, 1.2)],
    { epaisseur: 0.22, usage: "plancher", decalage: 0 }, niveau));
  const dalle = pose.modele.annotations.dalles[pose.id];
  assert.equal(pose.modele.racine.occurrences[dalle.occurrence].niveau, r1.id);
  const auBas = contour => contour.map(p => ({ ...p, z: p.z - dalle.epaisseur }));
  const contour = auBas(dalle.contour);

  const step = `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('Q12-T1'),'2;1');
FILE_NAME('Q12-T1.ifc','2026-10-04T00:00:00',(''),(''),'Fadi','Fadi','');
FILE_SCHEMA(('IFC4X3_ADD2'));
ENDSEC;
DATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#2=IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.);
#3=IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.);
#4=IFCUNITASSIGNMENT((#1,#2,#3));
#5=IFCPROJECT('0000000000000000000005',$,'Q12-T1',$,$,$,$,(#10),#4);
#6=IFCCARTESIANPOINT((0.,0.,0.));
#7=IFCAXIS2PLACEMENT3D(#6,$,$);
#8=IFCLOCALPLACEMENT($,#7);
#9=IFCDIRECTION((0.,0.,1.));
#10=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#7,$);
#11=IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#10,$,.MODEL_VIEW.,$);
#12=IFCBUILDINGSTOREY('0000000000000000000012',$,'R+1',$,$,#8,$,$,.ELEMENT.,2.9);
#13=IFCSLAB('0000000000000000000013',$,'Dalle R+1',$,$,#8,#29,$,.FLOOR.);
#14=IFCRELCONTAINEDINSPATIALSTRUCTURE('0000000000000000000014',$,$,$,(#13),#12);
#15=IFCOPENINGELEMENT('0000000000000000000015',$,'Q12-T1',$,$,#8,#38,$,.OPENING.);
#16=IFCRELVOIDSELEMENT('0000000000000000000016',$,$,$,#13,#15);
#17=IFCCARTESIANPOINT((0.,0.,2.68));
#18=IFCAXIS2PLACEMENT3D(#17,$,$);
#20=IFCCARTESIANPOINT((0.,0.));
#21=IFCCARTESIANPOINT((8.,0.));
#22=IFCCARTESIANPOINT((8.,6.));
#23=IFCCARTESIANPOINT((0.,6.));
#24=IFCPOLYLINE((#20,#21,#22,#23,#20));
#25=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#24);
#26=IFCEXTRUDEDAREASOLID(#25,#18,#9,0.22);
#27=IFCSHAPEREPRESENTATION(#11,'Body','SweptSolid',(#26));
#29=IFCPRODUCTDEFINITIONSHAPE($,$,(#27));
#30=IFCCARTESIANPOINT((2.,2.));
#31=IFCCARTESIANPOINT((3.8,2.));
#32=IFCCARTESIANPOINT((3.8,3.2));
#33=IFCCARTESIANPOINT((2.,3.2));
#34=IFCPOLYLINE((#30,#31,#32,#33,#30));
#35=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#34);
#36=IFCEXTRUDEDAREASOLID(#35,#18,#9,0.22);
#37=IFCSHAPEREPRESENTATION(#11,'Body','SweptSolid',(#36));
#38=IFCPRODUCTDEFINITIONSHAPE($,$,(#37));
ENDSEC;
END-ISO-10303-21;`;
  const { graphe } = verifier(lireGrapheIfcQ12(step));
  const preuve = verifier(verifierTremieIfcQ12(graphe, 15, 13));
  assert.equal(preuve.relationVide.id, 16);
  assert.equal(preuve.niveau.args[9], niveau.altitude);
  const mesure = verifier(mesurerDalleIfcQ12(graphe, 13,
    { contour, base: contour[0].z, hauteur: dalle.epaisseur, tremies: dalle.tremies.map(auBas) }));
  assert.equal(mesure.surfaceBrute.apres, 48);
  assert(Math.abs(mesure.surfaceNette.apres - surfaceDalle(dalle)) <= mesure.surfaceNette.borne);
  assert(Math.abs(mesure.volumeNet.apres - volume(pose.modele, dalle.occurrence)) <= mesure.volumeNet.borne);
  return { nom: "Q12-T1", niveau: "R+1", vides: 1, surfaceNette: mesure.surfaceNette, volumeNet: mesure.volumeNet };
}

const cheminCorpus = new URL("../../api/src/data/examples/p118-native-model.json", import.meta.url);
const { reference } = verifier(preparerCorpusIfcQ12(await readFile(cheminCorpus, "utf8")));
const options = { nom: "P118 Q12", maintenant: new Date("2026-10-04T00:00:00Z") };
const optionsOrdinaires = { ...options, schema: "IFC4X3_ADD2", georef: false, reference: null };
const ordinaire = exporterIfcStructure(reference.modele, optionsOrdinaires);
const premier = verifier(exporterIfcQ12(reference, options));
assert.equal(exporterIfcStructure(reference.modele, optionsOrdinaires).contenu, ordinaire.contenu);
assert.equal(premier.provenance.statut, "reconstruit depuis le corpus versionné");
const familles = ["mur", "porte", "fenetre", "dalle"];
const comptes = premier.niveaux.map(niveau =>
  [niveau.sourceId, ...familles.map(famille => niveau.comptes[famille].admis)]);
assert.deepEqual(comptes, [
  ["ss", 23, 10, 0, 1], ["rdc", 39, 16, 22, 1], ["mezz", 45, 12, 26, 1],
  ["r1", 40, 17, 26, 1], ["r2", 37, 14, 26, 1], ["r3", 36, 15, 26, 1],
]);
assert.equal(premier.niveaux.flatMap(n => n.objets).filter(o => o.etat === "refuse").length, 0);

const { graphe } = verifier(lireGrapheIfcQ12(premier.contenu));
const produitPour = new Map(premier.produits.map(p => [p.sourceId, p]));
const mur = produitPour.get("EX118-rdc-W-009");
const baie = produitPour.get("EX118-rdc-D-002");
const dalle = produitPour.get("EX118-rdc-SLAB-0");
assert(mur && baie && dalle);
const preuveBaie = verifier(verifierBaieIfcQ12(graphe, graphe.parGlobalId.get(baie.globalId).id,
  graphe.parGlobalId.get(mur.globalId).id));
assert.equal(graphe.parGlobalId.get(baie.vides[0]).id, preuveBaie.vide.id);
assert.equal(dalle.vides.length, 4);

const { graphe: grapheOrdinaire } = verifier(lireGrapheIfcQ12(ordinaire.contenu));
function videsDeDalle(graphe, globalIdDalle) {
  const hote = graphe.parGlobalId.get(globalIdDalle);
  assert(hote);
  return [...graphe.relationsVides].flatMap(([idVide, liens]) => {
    if (!liens.some(lien => refDe(lien.args[4]) === hote.id)) return [];
    const preuve = verifier(verifierTremieIfcQ12(graphe, idVide, hote.id));
    return [{ vide: texteDe(preuve.vide.args[0]), lien: texteDe(preuve.relationVide.args[0]) }];
  });
}

const preuveDalles = premier.produits.filter(p => p.classe === "IfcSlab").map(p => {
  const avant = videsDeDalle(grapheOrdinaire, p.globalId);
  const apres = videsDeDalle(graphe, p.globalId);
  assert.deepEqual(apres.map(v => v.vide).sort(), [...p.vides].sort());
  for (const vide of avant) assert(apres.some(rep => vide.vide === rep.vide && vide.lien === rep.lien));
  return { sourceId: p.sourceId, avant, apres };
});
assert.equal(preuveDalles.reduce((total, p) => total + p.apres.length, 0), 20);

const initiale = empreintePlanche(reference.modele);
let revision = reference;
let fichier = premier;
for (const cycle of [1, 2]) {
  const retour = verifier(importerIfcQ12(modeleVide(), fichier.contenu, revision));
  assert.equal(empreintePlanche(retour.modele), initiale);
  assert.deepEqual(retour.produits, premier.produits);
  assert.deepEqual(retour.metres, premier.metres);
  assert.equal(retour.metres.length, 436);
  assert(retour.metres.every(p => p.mesures.every(m => m.ecart <= m.borne)));
  fichier = verifier(exporterIfcQ12(retour.reference, options));
  assert.equal(fichier.contenu, premier.contenu);
  revision = retour.reference;
  console.log("Cycle", cycle, "436 objets relus, identités, hôtes et métrés conservés");
}

function modifierFichier(motif, remplacement) {
  const modifie = premier.contenu.replace(motif, remplacement);
  assert.notEqual(modifie, premier.contenu);
  return modifie;
}

function entiteDe(argument) {
  const entite = graphe.entites.get(refDe(argument));
  assert(entite);
  return entite;
}

const hoteContradictoire = premier.produits.find(p => p.classe === "IfcWall" && p.niveau === baie.niveau && p.globalId !== baie.hote);
assert(hoteContradictoire);
const autreHote = graphe.parGlobalId.get(hoteContradictoire.globalId);
const { relationVide, hote, vide: videBaie } = preuveBaie;
const forme = entiteDe(videBaie.args[6]);
const representation = entiteDe(listeDe(forme.args[2])[0]);
const extrusion = entiteDe(listeDe(representation.args[3])[0]);
const position = entiteDe(extrusion.args[1]);
const origine = entiteDe(position.args[0]);
const z = nombreDe(listeDe(origine.args[0])[2]);
assert(z !== null);

const affectation = [...graphe.entites.values()].find(e => e.type === "IFCUNITASSIGNMENT");
assert(affectation);
const uniteLongueur = listeDe(affectation.args[0]).map(entiteDe).find(e => e.args[1]?.enum === "LENGTHUNIT");
assert(uniteLongueur);
const nouvelleUnite = Math.max(...graphe.entites.keys()) + 1;
const affecterUnite = new RegExp(`(^#${affectation.id}=IFCUNITASSIGNMENT\\(\\([^)]*)#${uniteLongueur.id}(?=[,)])`, "m");
const uniteContradictoire = `#${nouvelleUnite}=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);`;
const videDalle = graphe.parGlobalId.get(dalle.vides[0]);
const idVideEtranger = "0000000000000000000991";
const idLienEtranger = "0000000000000000000992";
assert(!graphe.parGlobalId.has(idVideEtranger) && !graphe.parGlobalId.has(idLienEtranger));
const corpsVide = forme.id;
const placementVide = refDe(videBaie.args[5]);
const ouvertureEtrangere = `#${nouvelleUnite}=IFCOPENINGELEMENT('${idVideEtranger}',$,$,$,$,#${placementVide},#${corpsVide},$,.OPENING.);`;
const lienEtranger = `#${nouvelleUnite + 1}=IFCRELVOIDSELEMENT('${idLienEtranger}',$,$,$,#${hote.id},#${nouvelleUnite});`;
const renfoncement = vide => modifierFichier(new RegExp(`(^#${vide.id}=.*)\\.OPENING\\.\\);$`, "m"), "$1.RECESS.);");

const vide = modeleVide();
const refPerimee = { ...reference, modele: modeleVide() };
const negatif = [
  { motif: "relation-vide-absente", sourceId: baie.sourceId, texte:
    modifierFichier(new RegExp(`^#${relationVide.id}=.*;\\n`, "m"), "") },
  { motif: "hote-contradictoire", sourceId: baie.sourceId, texte:
    modifierFichier(new RegExp(`(^#${relationVide.id}=.*,)#${hote.id}(,#${videBaie.id}\\);)$`, "m"), `$1#${autreHote.id}$2`) },
  { motif: "vide-hors-hote", sourceId: baie.sourceId, texte:
    modifierFichier(new RegExp(`^#${origine.id}=IFCCARTESIANPOINT\\(\\(.*\\)\\);$`, "m"),
      `#${origine.id}=IFCCARTESIANPOINT((0.,0.,${(z + 100).toFixed(6)}));`) },
  { motif: "global-id-duplique", texte:
    modifierFichier(new RegExp(`(^#${graphe.parGlobalId.get(baie.globalId).id}=IFCDOOR\\()'[^']+'`, "m"), `$1'${mur.globalId}'`) },
  { motif: "unite-ambigue", texte:
    modifierFichier(affecterUnite, `${uniteContradictoire}\n$1#${uniteLongueur.id},#${nouvelleUnite}`) },
  { motif: "unite-ambigue", texte:
    modifierFichier(affecterUnite, `${uniteContradictoire}\n$1#${nouvelleUnite},#${uniteLongueur.id}`) },
  { motif: "identifiant-pris", texte: premier.contenu, cible: reference.modele },
  { motif: "reconstruction-modifiee", texte: premier.contenu, revision: refPerimee },
  { motif: "nature-vide-contradictoire", sourceId: dalle.sourceId, texte: renfoncement(videDalle) },
  { motif: "nature-vide-contradictoire", sourceId: baie.sourceId, texte: renfoncement(videBaie) },
  { motif: "produit-divergent", texte:
    modifierFichier("\nENDSEC;\nEND-ISO-10303-21;", `\n${ouvertureEtrangere}\n${lienEtranger}\nENDSEC;\nEND-ISO-10303-21;`) },
];
const refus = negatif.map(cas => {
  const cible = cas.cible ?? vide;
  const avant = empreintePlanche(cible);
  const resultat = importerIfcQ12(cible, cas.texte, cas.revision ?? reference);
  assert.equal(resultat.ok, false);
  assert.equal(resultat.motif, cas.motif);
  if (cas.sourceId) assert.equal(resultat.sourceId, cas.sourceId);
  assert.equal(Object.hasOwn(resultat, "metres"), false);
  assert.equal(Object.hasOwn(resultat, "modele"), false);
  assert.equal(empreintePlanche(cible), avant);
  return resultat;
});

const temoin = premier.metres.filter(p => [mur.sourceId, baie.sourceId, dalle.sourceId].includes(p.sourceId));
const grandeurs = new Map(temoin.map(p => [p.sourceId, p.mesures.map(m => m.grandeur)]));
assert.deepEqual(grandeurs.get(mur.sourceId), ["volume-brut", "volume-net"]);
assert.deepEqual(grandeurs.get(baie.sourceId), ["largeur", "hauteur", "allege", "surface-ouverture", "volume-vide"]);
assert.deepEqual(grandeurs.get(dalle.sourceId), ["surface-brute", "surface-nette", "volume-brut", "volume-net"]);
const tremieAutonome = temoinTremieAutonome();
console.log(premier.provenance.statut, "sur", premier.niveaux.length, "niveaux");
console.table(comptes.map(([niveau, murs, portes, fenetres, dalles]) => ({ niveau, murs, portes, fenetres, dalles })));
console.log("Témoins Q12", JSON.stringify(temoin));
console.log("Témoin synthétique", JSON.stringify(tremieAutonome));
console.log("Vides de dalle explicités ou réutilisés", JSON.stringify(preuveDalles));
console.log("Refus Q12 sans mutation ni quantité", JSON.stringify(refus));

if (process.env.OUT) {
  await mkdir(process.env.OUT, { recursive: true });
  await writeFile(join(process.env.OUT, fichier.nomFichier), fichier.contenu);
  await writeFile(join(process.env.OUT, "releve-q12.json"), JSON.stringify({
    provenance: premier.provenance, comptes, produits: premier.produits, metres: premier.metres, tremieAutonome, preuveDalles, refus,
  }, null, 2) + "\n");
}
