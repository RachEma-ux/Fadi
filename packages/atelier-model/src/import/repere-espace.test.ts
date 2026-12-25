/** (X-381) Un espace natif, au repère non relié au plan, se déclare en place par un geste explicite, réversible, dit à l'IFC. */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { appliquerLot, CONTRAT_COMMANDES } from "../commandes/index.js";
import { exporterIfc } from "../echanges/ifc.js";
import { objetsDeClasse, type ModeleAtelier } from "../modele.js";
import { importerModeleNatif, type JeuNatif } from "./natif.js";
import { declarerEnPlaceSurLePlan, repereRelieAuPlan } from "./repere-espace.js";

const JEU = JSON.parse(readFileSync(new URL("../../../../apps/api/src/data/examples/p118-native-model.json", import.meta.url), "utf8")) as JeuNatif;
const { modele } = importerModeleNatif(JEU);
const appliquer = (m: ModeleAtelier, commands: ReturnType<typeof declarerEnPlaceSurLePlan>) => appliquerLot(m, { contract: CONTRAT_COMMANDES, requestId: "place", baseRevision: 1, label: "Place", commands }).etat;
const compte = (m: ModeleAtelier, valeur: "T" | "F") => {
  const r = exporterIfc(m, { projet: { id: "p118", code: "P118", nom: "P118" }, revision: 1, horodatage: "2026-12-25T00:00:00.000Z" });
  return (r.contenu.match(new RegExp(`'RepereRelieAuPlan',\\$,IFCBOOLEAN\\(\\.${valeur}\\.\\)`, "g")) ?? []).length;
};

it("deux espaces déclarés en place : l'IFC le dit pour eux seuls, leur contour ne bouge pas, le retrait rend l'état d'avant", () => {
  const espaces = objetsDeClasse(modele, "espace"), choisis = espaces.slice(0, 2);
  expect(espaces.map(repereRelieAuPlan)).toEqual(espaces.map(() => false));
  const m = appliquer(modele, declarerEnPlaceSurLePlan(choisis, true));
  expect([compte(modele, "F"), compte(modele, "T"), compte(m, "F"), compte(m, "T")]).toEqual([45, 0, 43, 2]);
  for (const o of choisis) {
    expect(m.objets[o.id]!.params).toEqual(o.params);
    expect(m.objets[o.id]!.proprietes["repere:relie-au-plan"]).toEqual({ valeur: true, provenance: "saisie", statut: "declaree" });
  }
  // Sélection mêlée : seuls les espaces non évalués sont touchés.
  expect(declarerEnPlaceSurLePlan(objetsDeClasse(m, "espace").slice(0, 5), true)).toHaveLength(3);
  const retire = appliquer(m, declarerEnPlaceSurLePlan(objetsDeClasse(m, "espace"), false));
  expect([compte(retire, "F"), compte(retire, "T")]).toEqual([45, 0]);
});

it("un objet dont la source ne dit rien n'est jamais déclaré par ce geste", () => {
  const murs = objetsDeClasse(modele, "mur");
  expect(declarerEnPlaceSurLePlan(murs, true)).toEqual([]);
  expect(repereRelieAuPlan(murs[0]!)).toBeNull();
});
