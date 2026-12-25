import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONTRAT_COMMANDES, appliquerLot } from "./commandes/index.js";
import { grilleTableau } from "./documents/feuilles.js";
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
    const synthese = genererTableau(e, "synthese");
    expect(synthese.total!.at(0)).toBe("Total");
    expect(synthese.total!.at(-1)).toBe(1);
    expect(synthese.lignes.at(-1)!.filter((c) => c !== "")).toEqual(["1 escalier en plan seul, non compté"]);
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
    expect(genererTableau(modele, "synthese").lignes.at(-1)![0]).toBe(`${nonComptes} escaliers en plan seul, non comptés`);
  });

  it("sans escalier en référence de plan, le tableau n'ajoute aucune ligne", () => {
    const e = deux();
    delete (e.objets as Record<string, unknown>)["rappel"];
    expect(genererTableau(e, "synthese").lignes).toHaveLength(2);
  });

  it("sur une feuille, la phrase s'écrit à côté du titre : la grille ne prend ni largeur ni hauteur", () => {
    const e = deux();
    const sans = { ...e, objets: { ...e.objets } } as typeof e;
    delete (sans.objets as Record<string, unknown>)["rappel"];
    const [avec, temoin] = [e, sans].map((x) => grilleTableau(genererTableau(x, "synthese"), 200));
    expect(avec).toEqual({ ...temoin, phrases: ["1 escalier en plan seul, non compté"] });
    expect(temoin!.phrases).toEqual([]);
  });

  it("un bloc non évalué suit la même règle : phrase entière hors de la grille, total court", () => {
    const t = { ...genererTableau(deux(), "synthese") };
    const phrase = "bloc « Module d'essai au nom très long » (o2, RdC)\u00a0: définition absente";
    const g = grilleTableau({ ...t, lignes: [...t.lignes.slice(0, 2), [phrase, ...t.colonnes.slice(1).map(() => null)]], phrases: [2], total: ["Total partiel, 1 bloc non évalué", ...t.total!.slice(1)] }, 200);
    expect(g.phrases).toEqual([phrase]);
    expect(g.lignes).toHaveLength(3);
    expect(g.colonnes[0]).toBeLessThan(25);
  });
});
