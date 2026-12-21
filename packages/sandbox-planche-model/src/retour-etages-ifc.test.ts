import { describe, expect, it } from "vitest";
import { REGLAGES_DEFAUT } from "./annotations.js";
import { lireModelePlanche } from "./delta.js";
import { repeterEtage } from "./etages-repetes.js";
import { guidIfc } from "./echanges-ifc.js";
import { modeleVide, modifierAnnotations, rattacherOccurrencesNiveau } from "./geometrie-libre.js";
import { exporterIfcStructure, importerIfcStructure, lireIfcStructure, SCHEMAS_IFC } from "./ifc-structure.js";
import { poserMurs } from "./murs.js";
import { ajouterNiveau, modifierNiveau } from "./niveaux.js";
import { v3 } from "./vecteur.js";

const choix = { niveaux: true, trame: false, georef: true };
const ids = [guidIfc("original A"), guidIfc("original B")];
function exemple() {
  let m = modeleVide();
  for (const x of [0, 10]) {
    const n = ajouterNiveau(m, { nom: "Lot " + x, altitude: 0, hauteur: 3 });
    if (!n.ok) throw Error(n.erreur);
    const mur = poserMurs(n.modele, [[v3(x, 0, 0), v3(x + 4, 0, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" });
    if (!mur.ok) throw Error("mur");
    const occ = Object.keys(mur.modele.racine.occurrences).find(id => !m.racine.occurrences[id])!;
    m = rattacherOccurrencesNiveau(mur.modele, [occ], n.id).modele;
  }
  return modifierAnnotations(m, a => {
    a.reglages = { ...REGLAGES_DEFAUT, pointDeBase: { e: 2600120, n: 1199870, systeme: "EPSG:2056", systemeVertical: "LN02", rotation: 0 } };
  }).modele;
}

describe.each(SCHEMAS_IFC)("%s · retour des étages", schema => {
  const options = { schema, georef: true, reference: 0, nom: "Essai", maintenant: new Date(0) };
  const natif = exporterIfcStructure(exemple(), options).contenu;
  const source = lireIfcStructure(natif).etages.reduce((s, e, i) => s.replace(e.globalId, ids[i]!), natif);
  function importer(s: string, cible = modeleVide()) {
    return importerIfcStructure(cible, lireIfcStructure(s), choix, "essai.ifc");
  }
  it("deux étages à Z égal, ordre inversé, édition et réouverture", () => {
    const lignes = source.split("\n");
    const [a, b] = lignes.flatMap((l, i) => l.includes("=IFCBUILDINGSTOREY(") ? [i] : []);
    [lignes[a!], lignes[b!]] = [lignes[b!]!, lignes[a!]!];
    const { modele } = importer(lignes.join("\n"));
    const n = Object.values(modele.annotations!.niveaux!)[0]!;
    const edit = modifierNiveau(modele, n.id, { nom: "Autre", altitude: 0, hauteur: 4 });
    if (!edit.ok) throw Error(edit.erreur);
    const ouvert = lireModelePlanche(JSON.parse(JSON.stringify(edit.modele)))!;
    const retour = lireIfcStructure(exporterIfcStructure(ouvert, options).contenu);
    expect(retour.etages.map(e => e.globalId).sort()).toEqual([...ids].sort());
    const liens = (s: typeof retour) => s.objets.map(o => [o.globalId, o.etage]).sort();
    expect(liens(retour)).toEqual(liens(lireIfcStructure(source)));
  });
  it("datum attesté et zéro explicite, sans écraser un calage existant", () => {
    const { modele } = importer(source);
    expect(modele.annotations?.reglages?.pointDeBase?.systemeVertical).toBe("LN02");
    const retour = exporterIfcStructure(modele, options);
    expect(retour.contenu).toContain("'LN02'");
    expect(lireIfcStructure(retour.contenu).georef?.h).toBe(0);
    expect(importer(source.replace("'LN02'", "'Autre'"), modele).modele.annotations?.reglages?.pointDeBase?.systemeVertical).toBe("LN02");
    expect(importerIfcStructure(modeleVide(), lireIfcStructure(source), { ...choix, georef: false }, "x").pointDeBase).toBe(false);
    expect(importer(source.replace("'LN02'", "$")).modele.annotations?.reglages?.pointDeBase?.systemeVertical).toBeUndefined();
  });
  it("aucun gagnant sur doublon, rattachements séparés par référence STEP", () => {
    const { modele } = importer(source.replace(ids[1]!, ids[0]!));
    const retour = lireIfcStructure(exporterIfcStructure(modele, options).contenu);
    expect(new Set(retour.objets.map(o => o.etage))).toHaveLength(2);
    expect(retour.etages.map(e => e.globalId)).not.toContain(ids[0]);
  });
  it.each(["", "Z" + "0".repeat(21), "court"])("refus explicite d’un GUID absent ou invalide %s", g => {
    const s = source.replace("'" + ids[0] + "'", g ? "'" + g + "'" : "$");
    const r = importer(s);
    const motif = g ? "globalid-invalide" : "globalid-absent";
    expect(Object.values(r.refusEtages)).toContain(motif);
    const retour = exporterIfcStructure(r.modele, options);
    expect(Object.values(retour.refusEtages)).toEqual([motif]);
    expect(lireIfcStructure(retour.contenu).etages.map(e => e.globalId)).not.toContain(g);
  });
  it("conflit avec un objet, puis avec un étage déjà importé", () => {
    const objet = lireIfcStructure(source).objets[0]!.globalId;
    const conflit = importer(source.replace(ids[0]!, objet));
    expect(Object.values(conflit.refusEtages)).toContain("globalid-conflit");
    const sortie = exporterIfcStructure(conflit.modele, options);
    expect(sortie.globalIds).toContain(objet);
    expect(lireIfcStructure(sortie.contenu).etages.map(e => e.globalId)).not.toContain(objet);
    const deux = importer(source, importer(source).modele);
    expect(Object.values(deux.refusEtages)).toEqual(["globalid-conflit", "globalid-conflit"]);
    const relus = lireIfcStructure(exporterIfcStructure(deux.modele, options).contenu).etages.map(e => e.globalId);
    expect(new Set(relus).size).toBe(4);
    expect(relus).toEqual(expect.arrayContaining(ids));
  });
  it("une copie ne reçoit pas l’identité de l’original", () => {
    const { modele } = importer(source);
    const r = repeterEtage(modele, Object.keys(modele.annotations!.niveaux!)[0]!, { fois: 1, hauteur: 3, noms: ["Copie"] });
    if (!r.ok) throw Error(r.erreur);
    expect(r.modele.annotations!.niveaux![r.ids[0]!]!.ifc).toBeUndefined();
    const relus = lireIfcStructure(exporterIfcStructure(r.modele, options).contenu).etages.map(e => e.globalId);
    expect(new Set(relus).size).toBe(3);
    expect(relus).toEqual(expect.arrayContaining(ids));
  });
  it("une contenance multiple ne choisit pas le dernier lien", () => {
    const ligne = source.split("\n").find(l => l.includes("=IFCRELCONTAINEDINSPATIALSTRUCTURE("))!;
    const double = source.replace(ligne, ligne + "\n" + ligne.replace(/^#\d+/, "#999999"));
    expect(Object.values(importer(double).refusEtages)).toContain("contenance-ambigue");
  });
  it("un datum orphelin ou une hauteur omise ne valent pas preuve", () => {
    const orphelin = schema === "IFC2X3"
      ? source.replace(/^#\d+=IFCRELDEFINESBYPROPERTIES.*$/gm, "")
      : source.replace(/IFCMAPCONVERSION\(#\d+,/, "IFCMAPCONVERSION(#999999,");
    expect(importer(orphelin).modele.annotations?.reglages?.pointDeBase?.systemeVertical).toBeUndefined();
    const sansH = schema === "IFC2X3"
      ? source.replace(/('OrthogonalHeight',\$,)[^,]+,/, "$1$,")
      : source.replace(/(IFCMAPCONVERSION\([^,]+,[^,]+,[^,]+,[^,]+,)[^,]+,/, "$1$,");
    expect(lireIfcStructure(sansH).georef?.h).toBeNull();
    const retour = exporterIfcStructure(importer(source).modele, { ...options, reference: null });
    expect(retour.georef).toBeNull();
  });
});
