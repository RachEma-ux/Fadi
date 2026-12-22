import { describe, expect, it } from "vitest";
import { poserDalle } from "./dalles.js";
import { empreintePlanche } from "./delta.js";
import { controlerCollisionEscalier } from "./escaliers-collisions.js";
import { coupeEscalierF10, planEscalierF10, projeterEscalierF10 } from "./escaliers-f10.js";
import { lireFouleeEscalier, reperesEscalier } from "./escaliers-foulee.js";
import { poserEscalier } from "./escaliers.js";
import type { ParametresTypologieEscalierV2 } from "./escaliers-typologies-v2.js";
import { modeleVide, modifierAnnotations, type Modele } from "./geometrie-libre.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { modifierObjetEscalierV2, poserObjetEscalierV2 } from "./objet-escalier-v2.js";
import { v3 } from "./vecteur.js";

function ok<T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
}
const base = { hauteurM: 3.2, contremarches: 16, gironM: .30, largeurM: 1, epaisseurM: .10, materiau: "bois", contexte: "interieur" } as const;
const l = { ...base, type: "l", sens: "gauche" } as const;
const historiques: ParametresTypologieEscalierV2[] = [l, { ...l, type: "u" }, { ...l, type: "palier" }, { ...l, type: "balance" }, { ...l, type: "u", sens: "droite" }];
const radiales: ParametresTypologieEscalierV2[] = [
  { ...base, type: "courbe", trajetM: [[0, 0], [3, 0], [3, 2]], fouleeM: .5, sens: "gauche" },
  { ...base, type: "helicoidal", gironM: .25, rayonInterieurM: .35, fouleeM: .4, sens: "droite", degagementEntreToursM: 2 },
];
function jeu() {
  const a = ok(ajouterNiveau(modeleVide(), { nom: "Bas", altitude: 1, hauteur: 3.2 }));
  const b = ok(ajouterNiveau(a.modele, { nom: "Haut", altitude: 4.2, hauteur: 3 }));
  const sol = ok(modifierSolFini(ok(modifierSolFini(b.modele, a.id, 0)).modele, b.id, 0)).modele;
  const m = modifierAnnotations(sol, an => {
    an.plansDeCoupe.section = { id: "section", origine: v3(0, 0, 2.95), normale: v3(0, 0, 1), u: v3(1, 0, 0), w: v3(0, 1, 0),
      actif: false, inverse: false, demiU: 20, demiW: 20, nom: "A" };
    an.plansDeCoupe.vide = { ...an.plansDeCoupe.section, id: "vide", origine: v3(0, 0, -10) };
  }).modele;
  return { m, depart: a.id, arrivee: b.id, pose: { depart: a.id, arrivee: b.id, xM: 10, yM: -4, angleRad: Math.PI / 2 } };
}
const plafond = (m: Modele, z: number) => {
  const d = ok(poserDalle(m, [v3(-10, -30, z), v3(30, -30, z), v3(30, 20, z), v3(-10, 20, z)], [], { epaisseur: .2, decalage: 0, usage: null }, null));
  return { modele: d.modele, dalle: d.modele.annotations!.dalles![d.id]!.occurrence };
};

describe("Foulée de l'escalier relu", () => {
  it.each([...historiques, ...radiales])("place un point de foulée sur chaque marche de $type et y mesure l'échappée", p => {
    const { m, pose } = jeu();
    const r = ok(poserObjetEscalierV2(m, p, pose, 2));
    const f = ok(lireFouleeEscalier(r.modele, r.occurrence));
    expect(f.marches.map(x => x.rang)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
    const { modele, dalle } = plafond(r.modele, 8);
    const avant = empreintePlanche(modele);
    for (const x of f.marches.filter((_, i) => i % 7 === 0)) {
      const c = ok(controlerCollisionEscalier(modele, r.occurrence, dalle, x.point));
      expect(c.etat).toBe("separes");
      // Sous-face de la dalle à 7,80 m ; marche à 1 m + rang × 0,20 m.
      expect(ok(c.echappee).hauteurM).toBeCloseTo(6.8 - .2 * x.rang);
    }
    expect(empreintePlanche(modele)).toBe(avant);
  });

  it("droit : la foulée est l'axe enregistré ; un point posé sur la marche mais hors de l'axe est refusé", () => {
    const { m, depart, arrivee } = jeu();
    const e = ok(poserEscalier(m, v3(0, 0, 0), v3(4.5, 0, 0), { depart, arrivee, contremarches: 16, largeur: 1, paillasse: .18 }));
    const occurrence = e.modele.annotations!.escaliers![e.id]!.occurrence;
    const f = ok(lireFouleeEscalier(e.modele, occurrence));
    expect(f.marches).toHaveLength(15);
    expect(f.marches[0]!.point).toEqual(v3(.15, 0, 1.2));
    const { modele, dalle } = plafond(e.modele, 8);
    const sur = (y: number) => ok(controlerCollisionEscalier(modele, occurrence, dalle, v3(.15, y, 1.2))).echappee;
    expect(ok(sur(0)).hauteurM).toBeCloseTo(6.6);
    expect(sur(.4)).toMatchObject({ ok: false, erreur: "non-evaluee", motif: "point hors de la ligne de foulée" });
  });

  it("rien n'est supposé : distance de foulée non déclarée ou forme sans foulée", () => {
    const { m, pose } = jeu();
    const { fouleeM: _, ...sans } = radiales[1] as Extract<ParametresTypologieEscalierV2, { type: "helicoidal" }>;
    const h = ok(poserObjetEscalierV2(m, sans, pose, 2));
    expect(lireFouleeEscalier(h.modele, h.occurrence)).toMatchObject({ ok: false, motif: "distance de foulée non déclarée" });
    expect(reperesEscalier(h.modele, h.occurrence)!.arriveesM).toHaveLength(1);
    const d = ok(poserObjetEscalierV2(m, { ...base, type: "divergent", contremarchesAvantPalier: 8, profondeurPalierM: 1.25 }, pose, 1));
    expect(lireFouleeEscalier(d.modele, d.occurrence)).toMatchObject({ ok: false, motif: "ligne de foulée absente pour cette forme" });
    const { modele, dalle } = plafond(d.modele, 8);
    expect(ok(controlerCollisionEscalier(modele, d.occurrence, dalle, v3(10, -3.9, 1.2))).echappee).toMatchObject({ ok: false, erreur: "non-evaluee" });
  });
});

describe("Plan et coupe séparés de la même révision", () => {
  it.each(historiques)("$type : le plan ne dépend pas d'un plan de coupe, la coupe égale la projection F10", p => {
    const { m, pose } = jeu();
    const r = ok(poserObjetEscalierV2(m, p, pose, 2));
    const plan = ok(planEscalierF10(r.modele, r.occurrence)), coupe = ok(coupeEscalierF10(r.modele, r.occurrence, "section"));
    const f10 = ok(projeterEscalierF10(r.modele, r.occurrence, "section"));
    expect(plan.plan).toEqual(f10.plan);
    expect(coupe.coupe).toEqual(f10.coupe);
    expect(coupe.signature).toBe(plan.signature);
    expect(plan.coupeNonEvaluee).toBeNull();
    expect(plan.reperes!.departM).toMatchObject({ x: expect.closeTo(10), y: expect.closeTo(-4), z: expect.closeTo(1) });
    for (const [id, motif] of [["vide", "coupe vide"], ["absent", "plan de coupe absent ou identité invalide"]] as const)
      expect(coupeEscalierF10(r.modele, r.occurrence, id)).toEqual({ ok: false, erreur: "non-evaluee", motif });
  });
  it("divergent, étude version 1 seulement : même coupe que la projection F10, foulée non évaluée", () => {
    const { m, pose } = jeu();
    const p = { ...base, type: "divergent", contremarchesAvantPalier: 8, profondeurPalierM: 1.25 } as const;
    expect(poserObjetEscalierV2(m, p, pose, 2).ok).toBe(false);
    const r = ok(poserObjetEscalierV2(m, p, pose, 1));
    expect(ok(coupeEscalierF10(r.modele, r.occurrence, "section")).coupe).toEqual(ok(projeterEscalierF10(r.modele, r.occurrence, "section")).coupe);
    expect(ok(planEscalierF10(r.modele, r.occurrence)).foulee.ok).toBe(false);
  });
  it.each(radiales)("$type : plan dessiné, coupe non évaluée avec son motif", p => {
    const { m, pose } = jeu();
    const r = ok(poserObjetEscalierV2(m, p, pose, 2));
    const motif = "coupe des formes courbe et hélicoïdale non qualifiée";
    expect(ok(planEscalierF10(r.modele, r.occurrence)).coupeNonEvaluee).toBe(motif);
    expect(coupeEscalierF10(r.modele, r.occurrence, "section")).toMatchObject({ ok: false, motif });
  });
});

describe("Réédition et identifiants gardés par la définition racine", () => {
  it.each([historiques[0]!, ...radiales])("$type : refuse si une donnée d'extension de la définition vise une marche remplacée", p => {
    const { m, pose } = jeu();
    const r = ok(poserObjetEscalierV2(m, p, pose, 2));
    const objet = r.modele.annotations!.escaliersV2![r.id]!, racine = r.modele.racine.occurrences[r.occurrence]!.definition;
    const d = r.modele.definitions[racine]!, marche = Object.keys(d.contenu.occurrences)[0]!;
    const avec = (valeur: unknown): Modele => ({ ...r.modele, definitions: { ...r.modele.definitions,
      [racine]: { ...d, donnees: { essai: { cible: valeur } } as unknown as NonNullable<typeof d.donnees> } } });
    const edite = { ...p, largeurM: 1.1 };
    expect(modifierObjetEscalierV2(avec(marche), r.id, edite, objet.signature)).toEqual({ ok: false, erreur: "non-evaluee",
      motif: "une donnée du dessin vise une pièce que la réédition remplace" });
    const libre = ok(modifierObjetEscalierV2(avec("note libre"), r.id, edite, objet.signature));
    expect(libre.modele.definitions[racine]!.donnees).toEqual({ essai: { cible: "note libre" } });
  });
});
