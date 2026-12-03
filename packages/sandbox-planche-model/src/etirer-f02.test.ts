/**
 * F02, lot 2 « Étirer » (point 71, 30 novembre 2026) : entre deux plans, par fenêtre (murs et baies qui suivent),
 * jusqu'à une cible ; refus motivés ; machine de l'outil.
 */
import { describe, expect, it } from "vitest";
import type { SaisieBaie } from "./baies.js";
import { poserBaie } from "./baies.js";
import {
  ERREUR_ETIRER_COMPOSANT,
  ERREUR_ETIRER_MUR_VERTICAL,
  ERREUR_ETIRER_RACCOURCI,
  ErreurEtirer,
  boiteSelection,
  calageCible,
  calerSurCible,
  etirer,
  regleEntreDeuxPlans,
  regleParFenetre,
} from "./etirer-f02.js";
import { type Modele, contexte, copier, grouper, matriceMonde, modeleVide } from "./geometrie-libre.js";
import { poserMurs } from "./murs.js";
import { boite, clicVers, echap, partie, saisie, toutSelectionner, touche } from "./outils/essais-modification.js";
import { machineEtirer } from "./outils/etirer.js";
import { MACHINES_F02 } from "./outils/registre-f02.js";
import { machineParId } from "./outils/index.js";
import { outilParId } from "./catalogue-outils.js";
import { entreeOutil } from "./registre-sandbox.js";
import { v3 } from "./vecteur.js";

const X = v3(1, 0, 0);
const xs = (m: Modele) => Object.values(contexte(m).sommets).map((s) => s.position.x);
const etendue = (m: Modele, ids: readonly string[]) => {
  const b = boiteSelection(m, ids)!;
  return b.max.x - b.min.x;
};
function ok<T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
}

describe("F02 lot 2 : étirer entre deux plans", () => {
  it("géométrie libre : la zone s'allonge, au-delà tout glisse, avant rien ne bouge ; un pas", () => {
    const m = boite(8, 1.2, 0.9);
    const ids = toutSelectionner(m);
    const r = etirer(m, ids, regleEntreDeuxPlans(X, v3(2.2, 0, 0), v3(5.8, 0, 0), 0.6));
    expect(etendue(r.modele, ids)).toBeCloseTo(8.6, 12);
    expect(xs(r.modele).sort((a, b) => a - b)).toEqual([0, 0, 0, 0, 8.6, 8.6, 8.6, 8.6].map((x) => expect.closeTo(x, 12)));
    expect(r.extra).toMatchObject({ deplaces: 4, fixes: 4, etires: 0, pliees: 0 });
  });
  it("raccourcir : signe −, refusé s'il vide la zone (message nommé)", () => {
    const m = boite(8, 1.2, 0.9);
    const r = etirer(m, toutSelectionner(m), regleEntreDeuxPlans(X, v3(2.2, 0, 0), v3(5.8, 0, 0), -1));
    expect(etendue(r.modele, toutSelectionner(m))).toBeCloseTo(7, 12);
    expect(() => regleEntreDeuxPlans(X, v3(2.2, 0, 0), v3(5.8, 0, 0), -3.6)).toThrow(ERREUR_ETIRER_RACCOURCI(3.6));
    expect(ERREUR_ETIRER_RACCOURCI(3.6)).toBe("Raccourcissement trop grand : la zone entre les plans mesure 3,60 m, tapez au plus −3,59 m. Rien n'est modifié.");
  });
  it("plans dans l'autre sens : l'allongement part du côté du plan 2", () => {
    const m = boite(8, 1.2, 0.9);
    const r = etirer(m, toutSelectionner(m), regleEntreDeuxPlans(X, v3(5.8, 0, 0), v3(2.2, 0, 0), 0.5));
    expect(Math.min(...xs(r.modele))).toBeCloseTo(-0.5, 12);
    expect(Math.max(...xs(r.modele))).toBeCloseTo(8, 12);
  });
  it("groupe : étiré dans sa définition ; groupe entièrement au-delà du plan 2 : déplacé (sa définition ne change pas)", () => {
    const m0 = boite(8, 1.2, 0.9);
    const g = grouper(m0, toutSelectionner(m0));
    const r = etirer(g.modele, [g.occurrence], regleEntreDeuxPlans(X, v3(2, 0, 0), v3(6, 0, 0), 1));
    expect(etendue(r.modele, [g.occurrence])).toBeCloseTo(9, 12);
    expect(r.extra.objetsEtires).toBe(1);
    const d = etirer(g.modele, [g.occurrence], regleEntreDeuxPlans(X, v3(-3, 0, 0), v3(-1, 0, 0), 2));
    expect(d.extra.objetsDeplaces).toBe(1);
    expect(d.modele.definitions[g.definition]).toEqual(g.modele.definitions[g.definition]);
    expect(matriceMonde(d.modele, g.occurrence)![3]).toBeCloseTo(2, 12);
  });
  it("composant posé deux fois : l'étirer change les deux (une définition) ; pris deux fois à des places différentes : refus", () => {
    const m0 = boite(4, 1, 1);
    const g = grouper(m0, toutSelectionner(m0), { genre: "composant" });
    const c = copier(g.modele, [g.occurrence], v3(0, 3, 0));
    const autre = Object.keys(c.modele.racine.occurrences).find((id) => id !== g.occurrence)!;
    const r = etirer(c.modele, [g.occurrence], regleEntreDeuxPlans(X, v3(1, 0, 0), v3(3, 0, 0), 1));
    expect(r.extra.composantPartage).toBe(true);
    expect(etendue(r.modele, [autre])).toBeCloseTo(5, 12);
    expect(() => etirer(c.modele, [g.occurrence, autre], regleEntreDeuxPlans(X, v3(1, 0, 0), v3(3, 0, 0), 1))).not.toThrow();
    const decale = copier(g.modele, [g.occurrence], v3(1.5, 3, 0));
    const autre2 = Object.keys(decale.modele.racine.occurrences).find((id) => id !== g.occurrence)!;
    expect(() => etirer(decale.modele, [g.occurrence, autre2], regleEntreDeuxPlans(X, v3(1, 0, 0), v3(3, 0, 0), 1))).toThrow(ERREUR_ETIRER_COMPOSANT);
  });
});

describe("F02 lot 2 : étirer par fenêtre, mur et baies", () => {
  const P = { epaisseur: 0.2, hauteur: 2.5, reference: "axe" as const };
  const fen = (distance: number): SaisieBaie => ({ genre: "fenetre", distance, largeur: 1.2, hauteur: 1.35, allege: 0.95, vantaux: 2, main: "gauche", cote: "gauche" });
  function murAvecBaies() {
    const r = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(7.6, 0, 0)]], P));
    const id = r.ids[0]!;
    const b1 = ok(poserBaie(r.modele, id, fen(1.2)));
    const b2 = ok(poserBaie(b1.modele, id, fen(5.6)));
    return { m: b2.modele, id };
  }
  it("l'extrémité prise s'allonge par l'axe ; la baie prise suit, l'autre garde sa place ; le mur est régénéré", () => {
    const { m, id } = murAvecBaies();
    const occ = m.annotations!.murs![id]!.occurrence;
    const r = etirer(m, [occ], regleParFenetre((p) => p.x > 4.6, v3(1, 0, 0)));
    const w = r.modele.annotations!.murs![id]!;
    expect(w.axe.map((p) => p.x)).toEqual([0, expect.closeTo(8.6, 9)]);
    expect(w.baies!.map((b) => b.distance)).toEqual([expect.closeTo(1.2, 9), expect.closeTo(6.6, 9)]);
    expect(r.extra.murs).toEqual([{ id, avant: expect.closeTo(7.6, 9), apres: expect.closeTo(8.6, 9) }]);
    expect(r.extra).toMatchObject({ baiesDeplacees: 1, baiesGardees: 1 });
    expect(r.extra.remplacees[occ]).toBe(w.occurrence);
  });
  it("un mur ne s'étire pas en hauteur : refus motivé", () => {
    const { m, id } = murAvecBaies();
    const occ = m.annotations!.murs![id]!.occurrence;
    expect(() => etirer(m, [occ], regleParFenetre(() => true, v3(0, 0, 0.5)))).not.toThrow();
    expect(() => etirer(m, [occ], regleParFenetre((p) => p.x > 4.6, v3(0, 0, 0.5)))).toThrow(ERREUR_ETIRER_MUR_VERTICAL);
  });
});

describe("F02 lot 2 : étirer jusqu'à une cible", () => {
  it("boîte calée sur deux coins opposés, axe par axe ; axe verrouillé ou coins au même niveau : dimension gardée", () => {
    const m = boite(3, 1.6, 1);
    const ids = toutSelectionner(m);
    const b = boiteSelection(m, ids)!;
    const k = calageCible(b, v3(0, 0, 0), v3(3.6, 2, 0.8));
    expect(k.facteurs).toEqual({ x: expect.closeTo(1.2, 12), y: expect.closeTo(1.25, 12), z: expect.closeTo(0.8, 12) });
    const r = calerSurCible(m, ids, k.matrice);
    const b2 = boiteSelection(r.modele, ids)!;
    expect([b2.max.x, b2.max.y, b2.max.z]).toEqual([3.6, 2, 0.8].map((x) => expect.closeTo(x, 12)));
    expect(calageCible(b, v3(0, 0, 0), v3(3.6, 2, 0.8), new Set(["z"])).facteurs.z).toBe(1);
    expect(calageCible(b, v3(0, 0, 0.5), v3(3.6, 2, 0.5)).apres.z).toBe(1);
    expect(() => calageCible(b, v3(1, 1, 1), v3(1, 1, 1))).toThrow(ErreurEtirer);
  });
});

describe("F02 lot 2 : outil Étirer", () => {
  it("catalogue, registre, raccourci Maj+Q, E, icône", () => {
    expect(MACHINES_F02.map((m) => m.id)).toContain("etirer");
    expect(machineParId("etirer")).toBe(machineEtirer);
    expect(outilParId("etirer")).toMatchObject({ libelle: "Étirer", famille: "modification" });
    expect(entreeOutil("etirer")).toMatchObject({ raccourci: "Ctrl+Maj+Espace, Maj+Q, E", pictogramme: { source: "fadi", nom: "etirer" } });
  });
  it("deux plans au clic, allongement tapé : un pas « Étirer » ; consignes ; panneau", () => {
    const m = boite(8, 1.2, 0.9);
    const p = partie(machineEtirer, m, toutSelectionner(m), ",");
    expect(p.vue().consigne).toBe("Étirer entre deux plans : cliquez le premier plan (flèches : changer d'axe).");
    p.jouer(clicVers(v3(2.2, 0, 0), v3(2.2, -10, 0.5)));
    expect(p.vue().consigne).toBe("Étirer entre deux plans : cliquez le second plan.");
    p.jouer(clicVers(v3(5.8, 0, 0), v3(5.8, -10, 0.5)));
    p.configurer("allongement", "0,60");
    const v = p.vue();
    expect(v.etirer).toMatchObject({ mode: "plans", axe: "x", zone: expect.closeTo(3.6, 9), deplaces: 4, fixes: 4, pret: true, longueurApres: expect.closeTo(8.6, 9) });
    expect(v.consigne).toBe("Étirer entre deux plans : zone de 3,60 m, allongement +0,60 m (longueur 8,60 m). Tapez une longueur ou cliquez ; Entrée : appliquer.");
    expect(v.apercu.pointilles?.length).toBeGreaterThan(2);
    p.jouer(touche("Entree"));
    expect(p.operations).toEqual(["Étirer"]);
    expect(Math.max(...xs(p.modele))).toBeCloseTo(8.6, 9);
  });
  it("saisie d'un raccourcissement trop grand : refus, rien n'est modifié ; Échap reprend les plans puis quitte", () => {
    const m = boite(8, 1.2, 0.9);
    const p = partie(machineEtirer, m, toutSelectionner(m), ",");
    p.jouer(clicVers(v3(2.2, 0, 0), v3(2.2, -10, 0.5)), clicVers(v3(5.8, 0, 0), v3(5.8, -10, 0.5)), saisie("-4"));
    expect(p.operations).toEqual([]);
    expect(p.vue().erreur).toBe(ERREUR_ETIRER_RACCOURCI(3.6));
    p.jouer(echap);
    expect(p.vue().consigne).toMatch(/cliquez le premier plan/);
    expect(machineEtirer.traiter(p.etat, echap, p.ctx()).outilPrecedent).toBe(true);
  });
  it("flèches : changer d'axe ; mode cible par le panneau : dimensions tapées", () => {
    const m = boite(3, 1.6, 1);
    const p = partie(machineEtirer, m, toutSelectionner(m), ",");
    p.jouer(touche("FlecheHaut"));
    expect(p.vue().etirer?.axe).toBe("z");
    p.configurer("mode", "cible");
    expect(p.vue().consigne).toBe("Étirer jusqu'à une cible : cliquez le premier coin de la cible.");
    p.jouer(saisie("3,6;2;0,8"));
    expect(p.operations).toEqual(["Étirer"]);
    const b = boiteSelection(p.modele, toutSelectionner(m))!;
    expect([b.max.x, b.max.y, b.max.z]).toEqual([3.6, 2, 0.8].map((x) => expect.closeTo(x, 9)));
  });
  it("sans sélection : un clic choisit l'objet", () => {
    const m0 = boite(2, 2, 2);
    const g = grouper(m0, toutSelectionner(m0));
    const p = partie(machineEtirer, g.modele, [], ",");
    expect(p.vue().consigne).toBe("Étirer : sélectionnez d'abord des objets, ou cliquez un objet.");
    p.jouer(clicVers(v3(1, 0, 1), v3(1, -10, 1)));
    expect(p.selection).toEqual([g.occurrence]);
  });
});
