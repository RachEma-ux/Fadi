import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { poserBaie } from "./baies.js";
import { empreintePlanche } from "./delta.js";
import { poserDalle } from "./dalles.js";
import { sha256Hex } from "./empreinte.js";
import { modeleVide, rattacherOccurrencesNiveau } from "./geometrie-libre.js";
import { exporterIfcStructure, importerIfcStructure, lireIfcStructure, SCHEMAS_IFC } from "./ifc-structure.js";
import { poserMurs } from "./murs.js";
import { ajouterNiveau } from "./niveaux.js";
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

// Empreintes relevées sur le stock main 4b1a53b2, avant le chemin relationnel.
const PREMIERS_EXPORTS = {
  IFC2X3: "9be8960d328710ab80f8d6c0494e9ecf188daa1ce468d74b3b3e9f695fb4ca53",
  IFC4: "be251cf33e41aa825fd0d087b6846565a7d68b704a81dcbda3762b392159e76a",
  IFC4X3_ADD2: "20a37dffb65f36e8b6cbcc1416e476aac6712ee1ca242e840f95f94e0bcbe1c3",
} as const;

it.each(SCHEMAS_IFC)("préserve octet à octet le premier IFC ordinaire %s", schema => {
  const exporte = exporterIfcStructure(temoin(), { schema, nom: "Témoin IFC", maintenant, georef: false, reference: null });
  expect(sha256Hex(exporte.contenu)).toBe(PREMIERS_EXPORTS[schema]);
});

it("garde l’import IFC tiers stock, sans promotion aux familles métier", () => {
  const tiers = readFileSync(new URL("../../../apps/api/test-corpus/ifc/petit.attendu.ifc", import.meta.url), "utf8");
  const lecture = lireIfcStructure(tiers);
  const { modele } = importerIfcStructure(modeleVide(), lecture, { niveaux: true, trame: true, georef: false }, "petit.ifc");
  expect(empreintePlanche(modele)).toBe("81932b8209caba0e");
  expect(modele.annotations?.murs).toBeUndefined();
  expect(modele.annotations?.dalles).toBeUndefined();
});
