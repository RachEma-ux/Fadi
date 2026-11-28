/**
 * Cas 4, lot C1, étape 2 : baies hébergées (D4-F5-006) et sens d'ouverture (D4-F5-038). Perçage de part en part (fenêtre,
 * porte au pied), allège depuis le niveau fini ou le pied, refus motivés, baie qui suit le mur régénéré, retrait,
 * placement sous le curseur, tracés de plan, persistance.
 */
import { describe, expect, it } from "vitest";
import { appliquerDeltaPlanche, differencePlanche, lireModelePlanche } from "./delta.js";
import { type Modele, deplacer, estSolide, modeleVide, rattacherOccurrencesNiveau, volume } from "./geometrie-libre.js";
import { modifierBaie, placementBaie, poserBaie, repereSuivant, retirerBaie, traceBaie, type SaisieBaie } from "./baies.js";
import { baseDesBaies, estMur, mursDuModele, poserMurs } from "./murs.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const P = { epaisseur: 0.2, hauteur: 2.5, reference: "axe" as const };
const fenetre: SaisieBaie = { genre: "fenetre", distance: 1, largeur: 1.2, hauteur: 1.35, allege: 0.95, vantaux: 2, main: "gauche", cote: "gauche" };
const porte: SaisieBaie = { genre: "porte", distance: 0.4, largeur: 0.9, hauteur: 2.1, allege: 0, vantaux: 1, main: "gauche", cote: "gauche" };
function murDroit(m: Modele = modeleVide()) {
  const r = ok(poserMurs(m, [[v3(0, 0, 0), v3(4, 0, 0)]], P));
  return { m: r.modele, id: r.ids[0]! };
}
const occ = (m: Modele, id: string) => m.annotations!.murs![id]!.occurrence;

describe("baies : perçage", () => {
  it("fenêtre : percée de part en part, volume retiré exact, mur solide", () => {
    const { m, id } = murDroit();
    const r = ok(poserBaie(m, id, fenetre));
    expect(r.id).toBe("F1");
    const o = occ(r.modele, id);
    expect(estSolide(r.modele, o)).toBe(true);
    expect(volume(r.modele, o)).toBeCloseTo(4 * 0.2 * 2.5 - 1.2 * 1.35 * 0.2, 9);
    expect(mursDuModele(r.modele)[0]!.baies).toHaveLength(1);
  });

  it("porte au pied : creusée depuis le dessous, mur solide", () => {
    const { m, id } = murDroit();
    const r = ok(poserBaie(m, id, porte));
    expect(r.id).toBe("P1");
    expect(volume(r.modele, occ(r.modele, id))).toBeCloseTo(2 - 0.9 * 2.1 * 0.2, 9);
  });

  it("plusieurs baies, repères par genre, comptés sur tout le modèle", () => {
    const { m, id } = murDroit();
    let x = ok(poserBaie(m, id, porte)).modele;
    x = ok(poserBaie(x, id, { ...fenetre, distance: 2.5, largeur: 1 })).modele;
    expect(repereSuivant(x, "porte")).toBe("P2");
    expect(repereSuivant(x, "porte-fenetre")).toBe("PF1");
    expect(volume(x, occ(x, id))).toBeCloseTo(2 - 0.9 * 2.1 * 0.2 - 1 * 1.35 * 0.2, 9);
  });

  it("baie sur le second segment d'un mur en L", () => {
    const r = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0), v3(4, 3, 0)]], P));
    const id = r.ids[0]!;
    const b = ok(poserBaie(r.modele, id, { ...fenetre, distance: 5, largeur: 1 }));
    expect(volume(b.modele, occ(b.modele, id))).toBeCloseTo(7 * 0.2 * 2.5 - 1 * 1.35 * 0.2, 6);
  });

  it("allège comptée depuis le niveau fini du niveau du mur, sinon depuis le pied", () => {
    const { m, id } = murDroit();
    expect(baseDesBaies(m, m.annotations!.murs![id]!)).toEqual({ z: 0, depuis: "pied" });
    const n = ok(ajouterNiveau(m, { nom: "RDC", altitude: 0, hauteur: 2.85 }));
    let x = rattacherOccurrencesNiveau(n.modele, [occ(n.modele, id)], n.id).modele;
    x = ok(modifierSolFini(x, n.id, 0.08)).modele;
    expect(baseDesBaies(x, x.annotations!.murs![id]!)).toEqual({ z: 0.08, depuis: "fini" });
    // Porte d'allège 0 depuis le fini : le trou commence à +0,08, au-dessus du pied (percée par la face).
    const r = ok(poserBaie(x, id, porte));
    expect(volume(r.modele, occ(r.modele, id))).toBeCloseTo(2 - 0.9 * 2.1 * 0.2, 9);
    expect(r.modele.racine.occurrences[occ(r.modele, id)]!.niveau).toBe(n.id);
  });
});

describe("baies : refus motivés", () => {
  const { m, id } = murDroit();
  it.each([
    [{ largeur: 0 }, "largeur"],
    [{ hauteur: -1 }, "hauteur"],
    [{ allege: -0.1 }, "allege"],
    [{ distance: 3.5 }, "distance"],
    [{ hauteur: 2.5, allege: 0 }, "trop-haute"],
    [{ allege: 1.5 }, "trop-haute"],
  ] as const)("%j → %s", (changement, erreur) => {
    expect(poserBaie(m, id, { ...fenetre, ...changement })).toEqual({ ok: false, erreur });
  });
  it("chevauchement, baie à cheval sur un angle, mur absent ou modifié à la main", () => {
    const x = ok(poserBaie(m, id, fenetre)).modele;
    expect(poserBaie(x, id, { ...porte, distance: 1.5 })).toEqual({ ok: false, erreur: "chevauchement" });
    const l = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0), v3(4, 3, 0)]], P));
    expect(poserBaie(l.modele, l.ids[0]!, { ...fenetre, distance: 3.5 })).toEqual({ ok: false, erreur: "distance" });
    expect(poserBaie(m, "w404", fenetre)).toEqual({ ok: false, erreur: "mur-absent" });
    const bouge = deplacer(m, [occ(m, id)], v3(1, 0, 0)).modele;
    expect(poserBaie(bouge, id, fenetre)).toEqual({ ok: false, erreur: "mur-modifie" });
  });
});

describe("baies : suivre le mur, modifier, retirer", () => {
  it("un mur voisin posé en L régénère le mur : la baie reste percée", () => {
    const { m, id } = murDroit();
    const x = ok(poserBaie(m, id, fenetre)).modele;
    const y = ok(poserMurs(x, [[v3(4, 0, 0), v3(4, 3, 0)]], P)).modele;
    const w = y.annotations!.murs![id]!;
    expect(w.baies).toHaveLength(1);
    expect(estSolide(y, w.occurrence)).toBe(true);
    // Onglet : le mur gagne 0,1 × 0,2 × 2,5 / 2 de chaque côté… on vérifie seulement le trou : volume < mur plein.
    const plein = ok(poserMurs(ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], P)).modele, [[v3(4, 0, 0), v3(4, 3, 0)]], P)).modele;
    const wPlein = mursDuModele(plein).find((v) => v.axe[0]!.y === 0 && v.axe[1]!.x === 4)!;
    expect(volume(plein, wPlein.occurrence)! - volume(y, w.occurrence)!).toBeCloseTo(1.2 * 1.35 * 0.2, 9);
  });

  it("modifier la distance et le genre ; retirer rebouche le mur", () => {
    const { m, id } = murDroit();
    const x = ok(poserBaie(m, id, fenetre)).modele;
    const y = ok(modifierBaie(x, id, "F1", { distance: 2, genre: "porte-fenetre" }));
    expect(y.id).toBe("PF1");
    expect(y.modele.annotations!.murs![id]!.baies![0]!.distance).toBe(2);
    expect(modifierBaie(x, id, "F9", { distance: 2 })).toEqual({ ok: false, erreur: "baie-absente" });
    const z = ok(retirerBaie(y.modele, id, "PF1")).modele;
    expect(z.annotations!.murs![id]!.baies).toBeUndefined();
    expect(volume(z, occ(z, id))).toBeCloseTo(2, 9);
  });
});

describe("baies : placement, tracés, persistance", () => {
  const { m, id } = murDroit();
  const w = m.annotations!.murs![id]!;
  it("placement centré sous le curseur, gardé dans le segment, côté de poussée", () => {
    expect(placementBaie(w, v3(2, 0.3, 1), 1)).toEqual({ distance: 1.5, cote: "gauche", avant: 1.5, apres: 1.5 });
    expect(placementBaie(w, v3(0.2, -0.05, 1), 1)).toMatchObject({ distance: 0, cote: "droite" });
    expect(placementBaie(w, v3(2, 3, 1), 1)).toBeNull();
  });
  it("tracés : porte un battant et un arc, fenêtre deux vantaux, ouverture le trou seul", () => {
    const x = ok(poserBaie(m, id, porte)).modele;
    const ww = x.annotations!.murs![id]!;
    const t = traceBaie(x, ww, ww.baies![0]!)!;
    expect(t.battants).toHaveLength(1);
    expect(t.arcs).toHaveLength(1);
    // Main gauche, poussée à gauche : charnière au début de la baie, battant ouvert vers la gauche de l'axe.
    expect(t.battants[0]![0]).toEqual(v3(0.4, 0.1, 0));
    expect(t.battants[0]![1].x).toBeCloseTo(0.4, 9);
    expect(t.battants[0]![1].y).toBeCloseTo(1, 9);
    expect(traceBaie(x, ww, { ...ww.baies![0]!, genre: "fenetre", vantaux: 2 })!.arcs).toHaveLength(2);
    expect(traceBaie(x, ww, { ...ww.baies![0]!, genre: "ouverture" })!.battants).toEqual([]);
  });
  it("persistance : document relu, delta, baie invalide refusée", () => {
    const x = ok(poserBaie(m, id, porte)).modele;
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(x)));
    expect(relu?.annotations?.murs?.[id]?.baies).toEqual(x.annotations!.murs![id]!.baies);
    const d = differencePlanche(m, x)!;
    expect(appliquerDeltaPlanche(m, d)?.annotations?.murs?.[id]?.baies).toHaveLength(1);
    const ww = x.annotations!.murs![id]!;
    expect(estMur(id, ww)).toBe(true);
    expect(estMur(id, { ...ww, baies: [{ ...ww.baies![0]!, vantaux: 3 }] })).toBe(false);
    expect(estMur(id, { ...ww, baies: [{ ...ww.baies![0]!, genre: "lucarne" }] })).toBe(false);
  });
});

describe("baies : plan vectoriel", () => {
  it("vue de dessus : battant et arc de la porte tracés, vus et en tirets", async () => {
    const { projeterPlan } = await import("./plan-vectoriel.js");
    const { m, id } = murDroit();
    const x = ok(poserBaie(m, id, porte)).modele;
    const sans = projeterPlan(m, { direction: v3(0, 0, -1) }, { plan: null });
    const avec = projeterPlan(x, { direction: v3(0, 0, -1) }, { plan: null });
    const n = (p: typeof avec, c: string) => p.traits.filter((t) => t.classe === c).length;
    expect(n(avec, "cache") - n(sans, "cache")).toBeGreaterThanOrEqual(12);
    expect(avec.traits.some((t) => t.classe === "vu" && Math.abs(t.a.x - 0.4) < 1e-9 && Math.abs(Math.abs(t.b.y - t.a.y) - 0.9) < 1e-9)).toBe(true);
  });

  it("mur masqué ou hors de l'état des travaux : aucun tracé de baie", async () => {
    const { projeterPlan } = await import("./plan-vectoriel.js");
    const { m, id } = murDroit();
    const x = ok(poserBaie(m, id, porte)).modele;
    const o = occ(x, id);
    const avec = (patch: object): Modele => ({ ...x, racine: { ...x.racine, occurrences: { ...x.racine.occurrences, [o]: { ...x.racine.occurrences[o]!, ...patch } } } });
    const dessus = { direction: v3(0, 0, -1) };
    expect(projeterPlan(avec({ masquee: true }), dessus, { plan: null }).traits).toHaveLength(0);
    expect(projeterPlan(avec({ statut: "projete" }), dessus, { plan: null, etat: "existant" }).traits).toHaveLength(0);
    expect(projeterPlan(avec({ statut: "projete" }), dessus, { plan: null, etat: "projete" }).traits.length).toBeGreaterThan(0);
  });
});
