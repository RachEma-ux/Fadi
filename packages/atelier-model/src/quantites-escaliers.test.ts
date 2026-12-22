import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONTRAT_COMMANDES, appliquerLot } from "./commandes/index.js";
import { genererTableau } from "./documents/tableaux.js";
import { csvQuantites } from "./echanges/plan.js";
import { importerModeleNatif, type JeuNatif } from "./import/natif.js";
import { modeleVide, niveauxOrdonnes, objetsDeClasse, type ModeleAtelier } from "./modele.js";
import { maillageObjet } from "./projection/maillage.js";
import { quantites } from "./quantites.js";
import { m, pt } from "./unites.js";

const JEU = JSON.parse(readFileSync(new URL("../../../apps/api/src/data/examples/p118-native-model.json", import.meta.url), "utf8")) as JeuNatif;
const escalier = (id: string, referencePlanSeulement: boolean) => ({
  type: "escalier.creer",
  params: { id, niveauId: "n", a: pt(0, 0), b: pt(3, 0), largeur: m(1), hauteurAFranchir: m(3), niveauDepartId: "n", niveauArriveeId: "n1", contremarches: 18, referencePlanSeulement },
});
const deux = (): ModeleAtelier =>
  appliquerLot(modeleVide(), {
    requestId: "r", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "r",
    commands: [
      { type: "niveau.creer", params: { id: "n", nom: "RdC", elevation: 0, hauteur: 3 } },
      { type: "niveau.creer", params: { id: "n1", nom: "R+1", elevation: 3, hauteur: 3 } },
      escalier("reel", false),
      escalier("rappel", true),
    ],
  }).etat;

describe("métrés : escaliers en référence de plan (X-054)", () => {
  it("un escalier absent de la 3D n'est pas compté, et le métré le dit", () => {
    const e = deux();
    expect(maillageObjet(e, e.objets["rappel"]!)).toBeNull();
    const q = quantites(e);
    expect(q.totaux.escaliers).toBe(1);
    expect(q.niveaux[0]).toMatchObject({ escaliers: 1, escaliersNonComptes: 1 });
    expect(q.niveaux[1]).not.toHaveProperty("escaliersNonComptes");
    expect(genererTableau(e, "synthese").total!.at(-1)).toBe(1);
    expect(csvQuantites(e)).toContain("1 escaliers (1 en référence de plan, non comptés)");
  });

  it("exemple livré : à chaque niveau, le métré compte exactement les escaliers que la 3D dessine", () => {
    const { modele } = importerModeleNatif(JEU);
    const q = quantites(modele);
    for (const [i, n] of niveauxOrdonnes(modele).entries()) {
      expect(q.niveaux[i]!.escaliers).toBe(objetsDeClasse(modele, "escalier", n.id).filter((o) => maillageObjet(modele, o)).length);
    }
    const nonComptes = q.niveaux.reduce((s, n) => s + (n.escaliersNonComptes ?? 0), 0);
    expect(nonComptes).toBeGreaterThan(0);
    expect(q.totaux.escaliers + nonComptes).toBe(32);
  });
});
