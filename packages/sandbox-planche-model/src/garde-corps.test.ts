/**
 * Famille F07, lots 0 et 1 (point 45) : chemin d'un objet de bâtiment (tracé, rive de dalle ou de trémie, rive d'escalier)
 * et garde-corps régénérable le long de ce chemin.
 */
import { describe, expect, it } from "vitest";
import { chainerRive, lireChemin, lignePenteEscalier, riveEscalierVisee, riveVisee, rivesDesDalles, traceValable, estSourceChemin } from "./chemins.js";
import { appliquerDeltaPlanche, differencePlanche } from "./delta.js";
import { poserDalle } from "./dalles.js";
import { modifierEscalier, poserEscalier } from "./escaliers.js";
import { MAX_ELEMENTS_GARDE_CORPS, calculGardeCorps, erreurParametresGardeCorps, nombreElementsGardeCorps, estGardeCorps, gardeCorpsDeOccurrence, gardeCorpsDuModele, gardeCorpsIntact, modifierGardeCorps, poserGardeCorps, repereGardeCorps } from "./garde-corps.js";
import { boiteOccurrence, deplacer, modeleVide, type Modele } from "./geometrie-libre.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const rect = (x: number, y: number, l: number, p: number, z = 0) => [v3(x, y, z), v3(x + l, y, z), v3(x + l, y + p, z), v3(x, y + p, z)];
const P = { hauteur: 1, pas: 1.5, barreau: 0.02, vide: 0.11, mainCourante: 0.04 };

/** Rez à 0 et étage à 2,80 (sols finis nuls), dalle de l'étage percée d'une trémie 1,20 × 3,60, escalier dans la trémie. */
function maison(): { m: Modele; rez: string; etage: string; dalle: string; escalier: string } {
  const a = ok(ajouterNiveau(modeleVide(), { nom: "Rez", altitude: 0, hauteur: 2.8 }));
  const b = ok(ajouterNiveau(a.modele, { nom: "Étage", altitude: 2.8, hauteur: 2.8 }));
  let m = ok(modifierSolFini(b.modele, a.id, 0)).modele;
  m = ok(modifierSolFini(m, b.id, 0)).modele;
  const d = ok(poserDalle(m, rect(-3, -3, 8, 10, 2.8), [rect(0, 0, 1.2, 3.6, 2.8)], { epaisseur: 0.2, usage: "plancher", decalage: 0 }, m.annotations!.niveaux![b.id]!));
  // Volée de 3,60 m en plan, du pied (y = 3,60, rez) à l'arrivée (y = 0, étage), 15 contremarches.
  const e = ok(poserEscalier(d.modele, v3(0.6, 3.6, 0), v3(0.6, 0, 0), { depart: a.id, arrivee: b.id, largeur: 1.2, contremarches: 15, paillasse: 0.18 }));
  return { m: e.modele, rez: a.id, etage: b.id, dalle: d.id, escalier: e.id };
}

describe("chemins (lot 0)", () => {
  it("tracé : au moins deux points distincts à la même altitude ; profil horizontal, longueur en plan", () => {
    expect(traceValable([v3(0, 0, 0)])).toBe(false);
    expect(traceValable([v3(0, 0, 0), v3(1, 0, 0.5)])).toBe(false);
    expect(traceValable([v3(0, 0, 0), v3(0, 0, 0)])).toBe(false);
    const c = lireChemin(modeleVide(), { genre: "trace", points: [v3(0, 0, 1), v3(3, 0, 1), v3(3, 4, 1)] })!;
    expect(c.profil).toBe("horizontal");
    expect(c.longueurPlan).toBeCloseTo(7, 9);
    expect(lireChemin(modeleVide(), { genre: "trace", points: [v3(0, 0, 0)] })).toBeNull();
  });

  it("rives de dalle : contour et trémie au dessus de la dalle ; rive visée ; chaîne d'un coin à l'autre", () => {
    const { m, dalle } = maison();
    const rives = rivesDesDalles(m);
    expect(rives).toHaveLength(8);
    expect(rives.every((r) => r.dalle === dalle && r.a.z === 2.8)).toBe(true);
    const r = riveVisee(m, v3(0.02, 1.8, 2.8), 0.1)!;
    expect(r.tremie).toBe(0);
    let ch = chainerRive([], r)!;
    ch = chainerRive(ch, riveVisee(m, v3(0.6, 3.62, 2.8), 0.1)!)!;
    ch = chainerRive(ch, riveVisee(m, v3(1.18, 1.8, 2.8), 0.1)!)!;
    expect(ch).toHaveLength(4);
    expect(lireChemin(m, { genre: "rive", points: ch })!.longueurPlan).toBeCloseTo(8.4, 9);
    // Une rive déjà suivie, ou qui ne touche pas la chaîne, est refusée.
    expect(chainerRive(ch, riveVisee(m, v3(1.18, 1.8, 2.8), 0.1)!)).toBeNull();
    expect(chainerRive(ch, riveVisee(m, v3(-3, 2, 2.8), 0.1)!)).toBeNull();
    expect(riveVisee(m, v3(3, 3, 2.8), 0.1)).toBeNull();
  });

  it("rive d'escalier : ligne des nez de marche, lue sur l'escalier et qui suit ses changements ; non évaluée sans sol fini", () => {
    const { m, escalier } = maison();
    const vise = riveEscalierVisee(m, v3(0.01, 2, 0), 0.1)!;
    expect(vise.escalier).toBe(escalier);
    const s = { genre: "escalier" as const, escalier, cote: vise.cote };
    const c = lireChemin(m, s)!;
    expect(c.profil).toBe("pente");
    expect(c.points[0]!.x).toBeCloseTo(0, 9);
    expect(c.points[0]!.z).toBeCloseTo(2.8 / 15, 9);
    expect(c.points[1]!.z).toBeCloseTo(2.8, 9);
    expect(c.longueurPlan).toBeCloseTo(3.6, 9);
    const m2 = ok(modifierEscalier(m, escalier, { contremarches: 16 })).modele;
    expect(lireChemin(m2, s)!.points[0]!.z).toBeCloseTo(2.8 / 16, 9);
    const sans = ok(modifierSolFini(m, Object.keys(m.annotations!.niveaux!)[0]!, null));
    expect(lignePenteEscalier(sans.modele, sans.modele.annotations!.escaliers![escalier]!, "gauche")).toBeNull();
    expect(estSourceChemin(s)).toBe(true);
    expect(estSourceChemin({ genre: "escalier", escalier, cote: "haut" })).toBe(false);
    expect(estSourceChemin({ genre: "trace", points: [v3(0, 0, 0)] })).toBe(false);
  });
});

describe("garde-corps (lot 1)", () => {
  it("valeurs saisies : refus nommés, aucune valeur par défaut", () => {
    expect(erreurParametresGardeCorps(P)).toBeNull();
    expect(erreurParametresGardeCorps({ ...P, hauteur: 0 })).toBe("hauteur");
    expect(erreurParametresGardeCorps({ ...P, mainCourante: 1 })).toBe("main-courante");
    expect(erreurParametresGardeCorps({ ...P, pas: 0.01 })).toBe("pas");
    expect(erreurParametresGardeCorps({ ...P, barreau: -1 })).toBe("barreau");
    expect(erreurParametresGardeCorps({ ...P, vide: Number.NaN })).toBe("vide");
  });

  it("poteaux à chaque coin et au pas ; barreaux pour que le vide ne dépasse pas la valeur saisie", () => {
    const c = lireChemin(modeleVide(), { genre: "trace", points: [v3(0, 0, 0), v3(3, 0, 0)] })!;
    const k = calculGardeCorps(c, P);
    // 3,00 m au pas de 1,50 : 2 intervalles, 3 poteaux.
    expect(k.poteaux.map((p) => p.pied.x)).toEqual([0, 1.5, 3]);
    // Intervalle libre 1,46 : n = ceil((1,46 − 0,11) / 0,13) = 11 barreaux, vide (1,46 − 0,22) / 12 ≤ 0,11.
    expect(k.barreaux).toHaveLength(22);
    const vide = (1.46 - 11 * 0.02) / 12;
    expect(vide).toBeLessThanOrEqual(0.11);
    expect(k.barreaux[0]!.pied.x).toBeCloseTo(0.02 + vide + 0.01, 9);
    expect(k.mainCourante).toBeCloseTo(3, 9);
  });

  it("le long de la trémie (rive de dalle) : un groupe rattaché au niveau, repère GC1, dessus de main courante à +1,00", () => {
    const { m, etage } = maison();
    const ch = [v3(1.2, 0, 2.8), v3(1.2, 3.6, 2.8), v3(0, 3.6, 2.8), v3(0, 0, 2.8)];
    const r = ok(poserGardeCorps(m, { genre: "rive", points: ch }, P, etage));
    const g = r.modele.annotations!.gardeCorps![r.id]!;
    expect(r.id.startsWith("k")).toBe(true);
    expect(repereGardeCorps(r.modele, r.id)).toBe("GC1");
    expect(r.modele.racine.occurrences[g.occurrence]!.niveau).toBe(etage);
    const b = boiteOccurrence(r.modele, g.occurrence)!;
    expect(b.min.z).toBeCloseTo(2.8, 9);
    expect(b.max.z).toBeCloseTo(3.8, 9);
    expect(gardeCorpsIntact(r.modele, g)).toBe(true);
    expect(gardeCorpsDeOccurrence(r.modele, g.occurrence)?.id).toBe(r.id);
    const k = calculGardeCorps(lireChemin(r.modele, g.chemin)!, g);
    // 3,60 + 1,20 + 3,60 : 3 + 1 + 3 intervalles, 8 poteaux.
    expect(k.poteaux).toHaveLength(8);
  });

  it("géométrie démesurée (barreau et vide minuscules) : refusée avant toute construction, nombre compté comme le calcul", () => {
    const { m, etage } = maison();
    const ch = [v3(1.2, 0, 2.8), v3(1.2, 3.6, 2.8), v3(0, 3.6, 2.8), v3(0, 0, 2.8)];
    const lu = lireChemin(m, { genre: "rive", points: ch })!;
    const k = calculGardeCorps(lu, P);
    expect(nombreElementsGardeCorps(lu, P)).toBe(k.poteaux.length + k.barreaux.length);
    const minuscule = { ...P, barreau: 1e-9, vide: 1e-9 };
    expect(nombreElementsGardeCorps(lu, minuscule)).toBeGreaterThan(MAX_ELEMENTS_GARDE_CORPS);
    expect(poserGardeCorps(m, { genre: "rive", points: ch }, minuscule, etage)).toEqual({ ok: false, erreur: "trop-d-elements" });
    const r = ok(poserGardeCorps(m, { genre: "rive", points: ch }, P, etage));
    expect(modifierGardeCorps(r.modele, r.id, { vide: 1e-9, barreau: 1e-9 })).toEqual({ ok: false, erreur: "trop-d-elements" });
  });

  it("escaliers superposés (même emprise, deux étages) : la rive visée est celle de l'altitude du point", () => {
    const { m, rez, etage, escalier } = maison();
    const c = ok(ajouterNiveau(m, { nom: "Combles", altitude: 5.6, hauteur: 2.8 }));
    const m2 = ok(modifierSolFini(c.modele, c.id, 0)).modele;
    const haut = ok(poserEscalier(m2, v3(0.6, 3.6, 2.8), v3(0.6, 0, 2.8), { depart: etage, arrivee: c.id, largeur: 1.2, contremarches: 15, paillasse: 0.18 }));
    expect(riveEscalierVisee(haut.modele, v3(0, 1.8, 1.4), 0.1)).toEqual({ escalier, cote: expect.any(String) });
    expect(riveEscalierVisee(haut.modele, v3(0, 1.8, 4.2), 0.1)?.escalier).toBe(haut.id);
    expect(rez).toBeTruthy();
  });

  it("le long de l'escalier : suit la pente ; Régénérer relit l'escalier modifié ; rattaché au niveau de départ", () => {
    const { m, rez, escalier } = maison();
    const r = ok(poserGardeCorps(m, { genre: "escalier", escalier, cote: "gauche" }, P));
    const g = r.modele.annotations!.gardeCorps![r.id]!;
    expect(r.modele.racine.occurrences[g.occurrence]!.niveau).toBe(rez);
    const b = boiteOccurrence(r.modele, g.occurrence)!;
    expect(b.min.z).toBeCloseTo(2.8 / 15, 6);
    expect(b.max.z).toBeCloseTo(3.8, 6);
    const m2 = ok(modifierEscalier(r.modele, escalier, { contremarches: 16 })).modele;
    const x = ok(modifierGardeCorps(m2, r.id));
    expect(Object.keys(x.modele.annotations!.gardeCorps!)).toEqual([r.id]);
    expect(boiteOccurrence(x.modele, x.modele.annotations!.gardeCorps![r.id]!.occurrence)!.min.z).toBeCloseTo(2.8 / 16, 6);
  });

  it("modifier : mêmes identifiant et repère ; refusé si le groupe a été modifié à la main ; chemin illisible refusé", () => {
    const { m } = maison();
    const r = ok(poserGardeCorps(m, { genre: "trace", points: [v3(-2, -2, 2.8), v3(2, -2, 2.8)] }, P));
    const x = ok(modifierGardeCorps(r.modele, r.id, { hauteur: 1.1, pas: 1 }));
    const g = x.modele.annotations!.gardeCorps![r.id]!;
    expect(g.hauteur).toBe(1.1);
    expect(boiteOccurrence(x.modele, g.occurrence)!.max.z).toBeCloseTo(3.9, 9);
    expect(gardeCorpsDuModele(x.modele).map((y) => y.id)).toEqual([r.id]);
    const bouge = deplacer(x.modele, [g.occurrence], v3(0, 1, 0)).modele;
    expect(modifierGardeCorps(bouge, r.id, { hauteur: 1 })).toEqual({ ok: false, erreur: "construction" });
    expect(modifierGardeCorps(x.modele, r.id, { vide: 0 })).toEqual({ ok: false, erreur: "vide" });
    expect(poserGardeCorps(m, { genre: "escalier", escalier: "e999", cote: "gauche" }, P)).toEqual({ ok: false, erreur: "chemin" });
    expect(modifierGardeCorps(m, "k999")).toEqual({ ok: false, erreur: "absent" });
  });

  it("document : la table voyage dans un delta ; garde-corps reçu jamais cru sur parole", () => {
    const { m, escalier } = maison();
    const r = ok(poserGardeCorps(m, { genre: "escalier", escalier, cote: "droite" }, P));
    const g = r.modele.annotations!.gardeCorps![r.id]!;
    const delta = differencePlanche(modeleVide(), r.modele)!;
    expect(appliquerDeltaPlanche(modeleVide(), delta)?.annotations?.gardeCorps?.[r.id]).toEqual(g);
    expect(estGardeCorps(r.id, g)).toBe(true);
    expect(estGardeCorps(r.id, { ...g, hauteur: -1 })).toBe(false);
    expect(estGardeCorps(r.id, { ...g, chemin: { genre: "rive", points: [] } })).toBe(false);
    expect(estGardeCorps("k0", g)).toBe(false);
  });
});
