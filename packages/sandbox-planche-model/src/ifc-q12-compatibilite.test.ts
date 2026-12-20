import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { poserBaie } from "./baies.js";
import { poserDalle, surfaceDalle } from "./dalles.js";
import { modeleVide, rattacherOccurrencesNiveau } from "./geometrie-libre.js";
import { lireGrapheIfcQ12 } from "./ifc-q12-admission.js";
import { lireStep, texteDe } from "./ifc-step.js";
import { exporterIfcStructure, importerIfcStructure, lireIfcStructure, SCHEMAS_IFC } from "./ifc-structure.js";
import { poserMurs } from "./murs.js";
import { ajouterNiveau } from "./niveaux.js";
import { volumePourImpression } from "./representation.js";
import { v3 } from "./vecteur.js";

function exiger<T extends { ok: boolean }>(resultat: T): Extract<T, { ok: true }> {
  if (!resultat.ok) throw Error(JSON.stringify(resultat));
  return resultat as Extract<T, { ok: true }>;
}

function temoin() {
  const niveau = exiger(ajouterNiveau(modeleVide(), { nom: "Rez", altitude: 0, hauteur: 3 }));
  const murs = exiger(poserMurs(niveau.modele, [[v3(0, 0, 0), v3(8, 0, 0)]],
    { reference: "axe", epaisseur: 0.2, hauteur: 2.6 }));
  const mur = murs.modele.annotations!.murs![murs.ids[0]!]!;
  const attache = rattacherOccurrencesNiveau(murs.modele, [mur.occurrence], niveau.id).modele;
  const baie = exiger(poserBaie(attache, mur.id, {
    genre: "porte", distance: 0.4, largeur: 0.9, hauteur: 2.1, allege: 0, vantaux: 1, main: "gauche", cote: "gauche",
  }));
  return exiger(poserDalle(baie.modele, [v3(0, 0.5, 0), v3(8, 0.5, 0), v3(8, 6.5, 0), v3(0, 6.5, 0)],
    [[v3(2, 2, 0), v3(3.8, 2, 0), v3(3.8, 3.2, 0), v3(2, 3.2, 0)]],
    { epaisseur: 0.22, usage: "plancher", decalage: 0 }, baie.modele.annotations!.niveaux![niveau.id]!)).modele;
}

const maintenant = new Date("2026-11-29T18:00:00Z");

// Ici les deux lectures cohabitent dans le même paquet, y compris dans l'image de
// recette sans historique Git. La preuve de livraison compare les octets émis
// par le même témoin sur chaque base d'intégration propre et son candidat Q12.
it.each(SCHEMAS_IFC)("isole l’export ordinaire %s de la lecture stricte Q12", schema => {
  const modele = temoin();
  const options = { schema, nom: "Témoin IFC", maintenant, georef: false, reference: null };
  const avant = exporterIfcStructure(modele, options);
  const geometrie = lireIfcStructure(avant.contenu);
  const dalle = Object.values(modele.annotations!.dalles!)[0]!;
  expect(dalle.tremies).toHaveLength(1);
  expect(surfaceDalle(dalle)).toBeCloseTo(8 * 6 - 1.8 * 1.2, 9);
  expect(avant.classes).toMatchObject({ IfcWall: 1, IfcDoor: 1, IfcSlab: 1 });
  const produits = [...lireStep(avant.contenu).entites.values()].filter(e => /^IFC(WALL|DOOR|SLAB)$/.test(e.type));
  expect(produits).toHaveLength(3);
  expect(new Set(produits.map(e => texteDe(e.args[0])))).toEqual(new Set(avant.globalIds));
  expect(geometrie.sansForme).toContainEqual({ classe: "IfcDoor", globalId: texteDe(produits.find(e => e.type === "IFCDOOR")!.args[0]) });
  expect(volumePourImpression(geometrie.objets.find(o => o.classe === "IfcSlab")!)).toBeCloseTo(surfaceDalle(dalle) * dalle.epaisseur, 8);

  expect(lireGrapheIfcQ12(avant.contenu)).toMatchObject({ ok: true });

  const apres = exporterIfcStructure(modele, options);
  expect(apres).toStrictEqual(avant);
  expect(lireIfcStructure(apres.contenu)).toStrictEqual(geometrie);
});

it("garde l’import IFC tiers stock, sans promotion aux familles métier", () => {
  const tiers = readFileSync(new URL("../../../apps/api/test-corpus/ifc/petit.attendu.ifc", import.meta.url), "utf8");
  const lire = () => lireIfcStructure(tiers);
  const poser = (lecture: ReturnType<typeof lire>) =>
    importerIfcStructure(modeleVide(), lecture, { niveaux: true, trame: true, georef: false }, "petit.ifc");
  const lecture = lire();
  const avant = poser(lecture);
  expect(avant.objets).toBeGreaterThan(0);
  expect(avant.objets).toBe(lecture.objets.length);
  expect(avant.niveaux).toBe(lecture.etages.length);
  expect(avant.modele.annotations?.murs).toBeUndefined();
  expect(avant.modele.annotations?.dalles).toBeUndefined();

  // La lecture valide du graphe IFC ne déclenche aucune promotion en objet métier.
  expect(lireGrapheIfcQ12(tiers)).toMatchObject({ ok: true });
  const relue = lire();
  expect(relue).toStrictEqual(lecture);
  expect(poser(relue)).toStrictEqual(avant);
  const identitesImportees = Object.values(avant.modele.racine.occurrences)
    .map(o => o.ifc && `${o.ifc.classe}/${o.ifc.globalId}`).sort();
  expect(identitesImportees).toEqual(lecture.objets.map(o => `${o.classe}/${o.globalId}`).sort());
});
