/** Miroir par un plan, côté écran (X-071) : saisie, bilan partagé par le panneau et la vue, plan dessiné. */
import { appliquerLot, CONTRAT_COMMANDES, m, modeleVide, planDeSymetrie, pt, type Commande, type ModeleAtelier } from "@parcours/atelier-model";
import { describe, expect, it } from "vitest";
import { MIROIR_PLAN_VIDE } from "./etat-ui";
import { coinsDuPlan, lectureMiroir, planSaisi } from "./miroir-plan";

let n = 0;
const appliquer = (etat: ModeleAtelier, commands: Commande[]): ModeleAtelier =>
  appliquerLot(etat, { requestId: `e${++n}`, baseRevision: 0, contract: CONTRAT_COMMANDES, label: "essai", commands }).etat;

const modele = (): ModeleAtelier =>
  appliquer(modeleVide(), [
    { type: "niveau.creer", params: { id: "n", nom: "RDC", elevation: 0, hauteur: 3 } },
    { type: "dalle.creer", params: { id: "d", niveauId: "n", contour: [pt(0, 0), pt(4, 0), pt(4, 3), pt(0, 3)], epaisseur: m(0.2) } },
    { type: "poteau.creer", params: { id: "p", niveauId: "n", point: pt(1, 1), formeId: "rectangle", largeur: m(0.2), profondeur: m(0.2), hauteur: m(1) } },
  ]);

describe("saisie du plan", () => {
  it("rien n'est proposé : altitude vide, original gardé, aucun plan", () => {
    expect(MIROIR_PLAN_VIDE).toMatchObject({ altitude: "", copie: true, points: [] });
    expect(lectureMiroir(modele(), ["d"], MIROIR_PLAN_VIDE)).toEqual({ plan: null, refus: null });
  });
  it("virgule décimale, valeur négative et zéro sont lus", () => {
    for (const [texte, altitude] of [["2,75", 2.75], ["-1,2", -1.2], ["0", 0]] as const) expect(planSaisi({ ...MIROIR_PLAN_VIDE, altitude: texte })).toEqual({ type: "horizontal", altitude });
  });
  it("une saisie non comprise est dite, trois points manquants attendent", () => {
    expect(lectureMiroir(modele(), ["d"], { ...MIROIR_PLAN_VIDE, altitude: "abc" })).toEqual({ plan: null, refus: "Altitude non comprise : un nombre de mètres." });
    expect(lectureMiroir(modele(), ["d"], { ...MIROIR_PLAN_VIDE, type: "points", points: [[0, 0, 0], [1, 0, 0]] })).toEqual({ plan: null, refus: null });
    const l = lectureMiroir(modele(), ["d"], { ...MIROIR_PLAN_VIDE, type: "points", points: [[0, 0, 0], [1, 0, 0], [2, 0, 0]] });
    expect(l.plan).toBeNull();
    expect(l.plan === null && l.refus).toContain("alignés");
  });
});

describe("bilan", () => {
  it("la commande ne vise que les objets qui suivent, et le modèle l'accepte", () => {
    const etat = modele();
    const l = lectureMiroir(etat, ["d", "p"], { ...MIROIR_PLAN_VIDE, altitude: "1" });
    if (!l.plan) throw new Error("plan attendu");
    expect(l.bilan.refus.map((r) => r.id)).toEqual(["p"]);
    expect(l.commande?.cibles).toEqual(["d"]);
    expect(Object.keys(appliquer(etat, [l.commande!]).objets)).toHaveLength(3);
  });
  it("aucun objet ne suit : aucune commande, la raison reste", () => {
    const l = lectureMiroir(modele(), ["p"], { ...MIROIR_PLAN_VIDE, altitude: "1" });
    expect(l.plan && [l.commande, l.bilan.refus.length]).toEqual([null, 1]);
  });
  it("le panneau et la vue lisent le même calcul ; une autre saisie le refait", () => {
    const etat = modele(), sel = ["d"], s = { ...MIROIR_PLAN_VIDE, altitude: "1" };
    const l = lectureMiroir(etat, sel, s);
    expect(lectureMiroir(etat, sel, s)).toBe(l);
    expect(lectureMiroir(etat, sel, { ...s, altitude: "2" })).not.toBe(l);
  });
});

describe("plan dessiné", () => {
  it("les coins sont dans le plan et entourent les points", () => {
    for (const plan of [planDeSymetrie({ type: "horizontal", altitude: 2 }), planDeSymetrie({ type: "points", points: [[0, 0, 0], [4, 0, 1], [0, 3, 2]] })]) {
      if ("refus" in plan) throw new Error(plan.refus);
      const coins = coinsDuPlan(plan, [[0, 0, 0], [4, 3, 3]])!;
      for (const c of coins) expect(Math.abs(c.reduce((t, v, i) => t + (v - plan.point[i]!) * plan.normale[i]!, 0))).toBeLessThan(1e-9);
      expect(Math.min(...coins.map((c) => c[0]))).toBeLessThan(0);
      expect(Math.max(...coins.map((c) => c[0]))).toBeGreaterThan(4);
    }
    const plan = planDeSymetrie({ type: "horizontal", altitude: 2 });
    expect("refus" in plan ? null : coinsDuPlan(plan, [])).toBeNull();
  });
});
