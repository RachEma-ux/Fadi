/** Témoin Q03 synthétique, sans réseau, fichier de projet ni écriture : le lecteur IFC doit soustraire chaque vide une fois. */
import assert from "node:assert/strict";
import { exporterIfc, guidIfc, volumeMaillage } from "@parcours/atelier-model";
import { importerModeleNatifQualifie } from "../../../../packages/atelier-model/src/import/qualification-natif.js";
import { lireIfc } from "../../src/lib/atelier-ifc.js";

const resultat = importerModeleNatifQualifie({
  nativeId: "source-synthetique",
  domains: {
    levels: [{ id: "etage", elevation: 0 }],
    floorDesign: { levels: { etage: { id: "etage", elevation: 0,
      walls: [{ kind: "wall", id: "mur", type: "mur", lineRef: "axe", a: [0, 0], b: [8, 0], thickness: 0.2, height: 3 }],
      doors: [{ kind: "door", id: "porte", hostWallId: "mur", t: 0.25, width: 1, height: 2, sill: 0 }],
      windows: [{ kind: "window", id: "fenetre", hostWallId: "mur", t: 0.75, width: 1.5, height: 1, sill: 1.2 }],
    } } },
  },
});
assert.equal(resultat.etat, "importe");
assert.deepEqual(resultat.baies.admissibles, { portes: 1, fenetres: 1 });
const projet = { id: "temoin-synthetique", nom: "Témoin synthétique Q03", code: "Q03" };
const { contenu } = exporterIfc(resultat.modeleTemoinIfc, { projet, revision: 1, horodatage: "2026-12-20T00:00:00Z" });
const lecture = await lireIfc(new TextEncoder().encode(contenu));
const niveau = guidIfc(`${projet.id}|niveau|etage`);
assert.deepEqual(lecture.etages.map((e) => e.globalId), [niveau]);
for (const [id, classe] of [["mur", "IfcWall"], ["porte", "IfcDoor"], ["fenetre", "IfcWindow"]] as const) {
  const produits = lecture.produits.filter((p) => p.globalId === guidIfc(`${projet.id}|${id}`));
  assert.equal(produits.length, 1);
  assert.equal(produits[0]?.classe, classe);
  assert.equal(produits[0]?.etageGlobalId, niveau);
  if (id === "mur") {
    const attendu = (8 * 3 - 1 * 2 - 1.5 * 1) * 0.2;
    assert.ok(Math.abs(volumeMaillage(produits[0]!.maillage) - attendu) < 1e-5, "net du mur réouvert IFC différent du témoin");
  }
}
console.log("Qualification Q03 : trois produits relus dans le même étage ; deux vides soustraits une fois (témoin synthétique).");
