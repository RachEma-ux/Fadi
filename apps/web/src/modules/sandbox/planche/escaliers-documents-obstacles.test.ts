/** F07.4-suite : carte Escaliers, coupe F10 sur un plan choisi et diagnostic d'un obstacle désigné. */
import { describe, expect, it } from "vitest";
import {
  activerVariante, ajouterNiveau, creerVariante, empreintePlanche, masquerEntites, modeleVide, modifierAnnotations, modifierObjetEscalierV2, modifierSolFini, poserDalle, poserMurs,
  poserEscalier, poserObjetEscalierV2, suivreVariante, v3, type ParametresTypologieEscalierV2,
} from "@parcours/sandbox-planche-model";
import { preparerActionsBimEscalier, type CibleBimEscalier } from "./escaliers-v2-bim-actions";
import { capacitesLectureBimNatives, listerObstaclesEscalier } from "./escaliers-v2-bim-hote";

const ok = <T extends { readonly ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const l: ParametresTypologieEscalierV2 = { type: "l", sens: "gauche", hauteurM: 3.2, contremarches: 16, gironM: 0.3, largeurM: 1, epaisseurM: 0.1, materiau: "bois", contexte: "interieur" };

function scene() {
  const a = ok(ajouterNiveau(modeleVide(), { nom: "Bas", altitude: 0, hauteur: 3.2 }));
  const b = ok(ajouterNiveau(a.modele, { nom: "Haut", altitude: 3.2, hauteur: 3 }));
  const sol = ok(modifierSolFini(ok(modifierSolFini(b.modele, a.id, 0)).modele, b.id, 0)).modele;
  const e = ok(poserObjetEscalierV2(sol, l, { depart: a.id, arrivee: b.id, xM: 0, yM: 0, angleRad: 0 }, 2));
  const d = ok(poserDalle(e.modele, [v3(-1, -1.5, 3), v3(1.5, -1.5, 3), v3(1.5, 1.5, 3), v3(-1, 1.5, 3)], [], { epaisseur: 0.2, decalage: 0, usage: null }, null));
  const w = ok(poserMurs(d.modele, [[v3(-0.5, -0.6, 0), v3(2.5, -0.6, 0)], [v3(-0.5, -3, 0), v3(2.5, -3, 0)], [v3(1, -0.4, 0), v3(1, 0.4, 0)]], { reference: "axe", epaisseur: 0.2, hauteur: 3 }));
  const m = modifierAnnotations(w.modele, (an) => {
    an.plansDeCoupe.c1 = { id: "c1", nom: "AA", origine: v3(0, 0, 1.5), normale: v3(0, -1, 0), u: v3(1, 0, 0), w: v3(0, 0, 1), demiU: 6, demiW: 4, actif: false, inverse: false };
    an.plansDeCoupe.c2 = { ...an.plansDeCoupe.c1, id: "c2", nom: "BB", origine: v3(0, -8, 1.5) };
  }).modele;
  const mur = (i: number) => m.annotations!.murs![w.ids[i]!]!.occurrence;
  return { m, escalier: e, bas: a.id, haut: b.id, dalle: m.annotations!.dalles![d.id]!.occurrence, contact: mur(0), ecart: mur(1), traverse: mur(2) };
}
const cibleDe = (modele: CibleBimEscalier["modele"], occurrence: string, revision = 1): CibleBimEscalier => ({ planche: "P", modele, occurrence, revision, lecture: true, objetV2Identifie: true });
const preparer = (c: CibleBimEscalier, lire = () => c as CibleBimEscalier | null) => preparerActionsBimEscalier(c, lire, capacitesLectureBimNatives(c.modele, c.occurrence))!;

describe("coupe sur un plan choisi", () => {
  it("exige l'affichage du plan puis un plan de coupe du dessin ; plan et coupe portent la même signature", () => {
    const s = scene(), c = cibleDe(s.m, s.escalier.occurrence), a = preparer(c), avant = empreintePlanche(s.m);
    expect(a.couper("c1")).toEqual({ etat: "refusee", raison: "indisponible" });
    const plan = a.executer("bim-plans-coupes");
    expect(plan).toMatchObject({ donnees: { genre: "plan-f10", ok: true, coupes: [{ id: "c1", nom: "AA" }, { id: "c2", nom: "BB" }] } });
    expect(plan).not.toHaveProperty("coupe");
    const signature = s.m.annotations!.escaliersV2![s.escalier.id]!.signature;
    expect(a.couper("c1")).toMatchObject({ donnees: { signature }, coupe: { ok: true, planId: "c1", signature } });
    expect(a.couper("c2")).toMatchObject({ coupe: { ok: false, motif: "coupe vide" } });
    expect(a.couper("inconnu")).toEqual({ etat: "refusee", raison: "indisponible" });
    expect(empreintePlanche(s.m)).toBe(avant);
  });
  it("une révision modifiée invalide la coupe ; la nouvelle carte relit l'objet réédité", () => {
    const s = scene(), c = cibleDe(s.m, s.escalier.occurrence);
    let courante: CibleBimEscalier = c;
    const a = preparer(c, () => courante);
    a.executer("bim-plans-coupes"); a.executer("bim-controles");
    const objet = s.m.annotations!.escaliersV2![s.escalier.id]!;
    const edite = ok(modifierObjetEscalierV2(s.m, s.escalier.id, { ...l, largeurM: 1.2 }, objet.signature));
    courante = cibleDe(edite.modele, s.escalier.occurrence, 2);
    expect(a.couper("c1")).toEqual({ etat: "refusee", raison: "perimee" });
    expect(a.controlerObstacle(s.dalle, null)).toEqual({ etat: "refusee", raison: "perimee" });
    const b = preparer(courante);
    b.executer("bim-plans-coupes");
    const relue = b.couper("c1");
    expect(relue).toMatchObject({ coupe: { ok: true, signature: edite.modele.annotations!.escaliersV2![s.escalier.id]!.signature } });
    expect(objet.signature).not.toBe(edite.modele.annotations!.escaliersV2![s.escalier.id]!.signature);
  });
});

describe("obstacle désigné", () => {
  it("sépare traversée, contact et séparation ; l'échappée ne vient que d'une marche choisie", () => {
    const s = scene(), a = preparer(cibleDe(s.m, s.escalier.occurrence)), avant = empreintePlanche(s.m);
    expect(a.controlerObstacle(s.dalle, null)).toEqual({ etat: "refusee", raison: "indisponible" });
    expect(a.executer("bim-controles")).not.toHaveProperty("diagnostic");
    for (const [id, rapport] of [[s.traverse, "collision"], [s.contact, "contact"], [s.ecart, "separes"]] as const)
      expect(a.controlerObstacle(id, null)).toMatchObject({ diagnostic: { obstacle: id, rapport, echappee: null } });
    const r = a.controlerObstacle(s.dalle, 2);
    expect(r).toMatchObject({ diagnostic: { rapport: "separes", echappee: { ok: true, marche: { rang: 2, role: "marche" } } } });
    if (r.etat === "controles" && r.diagnostic?.echappee?.ok) expect(r.diagnostic.echappee.hauteurM).toBeCloseTo(2.4);
    // Marche hors de l'emprise de la dalle : rien au-dessus, donc non évaluée.
    expect(a.controlerObstacle(s.dalle, 15)).toMatchObject({ diagnostic: { echappee: { ok: false, motif: "aucune face au-dessus du point" } } });
    expect(a.controlerObstacle(s.dalle, 99)).toEqual({ etat: "refusee", raison: "indisponible" });
    expect(a.controlerObstacle(s.escalier.occurrence, null)).toEqual({ etat: "refusee", raison: "indisponible" });
    expect(empreintePlanche(s.m)).toBe(avant);
  });
  it("liste les objets visibles et distingue ceux à l'aplomb", () => {
    const s = scene(), o = s.escalier.occurrence;
    expect(Object.fromEntries(listerObstaclesEscalier(s.m, o).map((x) => [x.id, x.aplomb]))).toEqual({ [s.dalle]: true, [s.contact]: true, [s.traverse]: true, [s.ecart]: false });
    expect(listerObstaclesEscalier(masquerEntites(s.m, [s.dalle]).modele, o).map((x) => x.id)).not.toContain(s.dalle);
  });
  it("vaut aussi pour l'escalier droit natif", () => {
    const s = scene();
    const e = ok(poserEscalier(s.m, v3(0, -3, 0), v3(4.5, -3, 0), { depart: s.bas, arrivee: s.haut, contremarches: 16, largeur: 1, paillasse: 0.18 }));
    const a = preparer(cibleDe(e.modele, e.modele.annotations!.escaliers![e.id]!.occurrence));
    a.executer("bim-controles");
    expect(a.controlerObstacle(s.ecart, 1)).toMatchObject({ diagnostic: { rapport: "collision" } });
  });
});

describe("toute la volée", () => {
  const volee = async (c: CibleBimEscalier) => {
    const a = preparer(c);
    a.executer("bim-controles");
    const r = await a.controlerVolee();
    if (r.etat !== "controles" || !r.volee?.ok) throw Error(JSON.stringify(r));
    return r.volee;
  };
  it("trie traversée, contact puis hauteurs, et nomme la marche du minimum", async () => {
    const s = scene(), avant = empreintePlanche(s.m), v = await volee(cibleDe(s.m, s.escalier.occurrence));
    expect(v.lignes.map((x) => [x.obstacle, x.rapport])).toEqual([[s.traverse, "collision"], [s.contact, "contact"], [s.dalle, "separes"]]);
    expect(v.minimum).toMatchObject({ obstacle: s.dalle, marches: { de: { rang: 5, role: "marche" } } });
    // Sous-face de la dalle à 2,80 m, marche 5 à 1,00 m.
    expect(v.minimum!.hauteurM).toBeCloseTo(1.8);
    expect(v.portee).toEqual({ variante: null, masques: 0 });
    expect(v.entreVolees).toMatchObject({ rapport: "separes", hauteurM: null });
    expect(v.facesDe(v.lignes[2]!).length).toBeGreaterThan(1);
    expect(empreintePlanche(s.m)).toBe(avant);
  });
  it("laisse de côté un objet masqué et le compte", async () => {
    const s = scene(), v = await volee(cibleDe(masquerEntites(s.m, [s.dalle]).modele, s.escalier.occurrence));
    expect(v.lignes.map((x) => x.obstacle)).not.toContain(s.dalle);
    expect(v).toMatchObject({ minimum: null, portee: { masques: 1 } });
  });
  it("ne propose ni ne contrôle un objet d'une variante inactive, et nomme la variante active", async () => {
    const s = scene(), o = s.escalier.occurrence, b = ok(creerVariante(s.m, "Mezzanine"));
    const pose = ok(poserDalle(b.modele, [v3(-1, -1.5, 2.6), v3(1.5, -1.5, 2.6), v3(1.5, 1.5, 2.6), v3(-1, 1.5, 2.6)], [], { epaisseur: 0.2, decalage: 0, usage: null }, null));
    const avec = suivreVariante(b.modele, pose.modele), base = ok(activerVariante(avec, null)).modele, basse = avec.annotations!.dalles![pose.id]!.occurrence;
    const v = await volee(cibleDe(avec, o));
    expect(v).toMatchObject({ minimum: { obstacle: basse }, portee: { variante: "Mezzanine", masques: 0 } });
    expect(v.minimum!.hauteurM).toBeCloseTo(1.4);
    expect(listerObstaclesEscalier(base, o).map((x) => x.id)).not.toContain(basse);
    expect(await volee(cibleDe(base, o))).toMatchObject({ minimum: { obstacle: s.dalle }, portee: { variante: null, masques: 0 } });
  });
  it("sans objet à l'aplomb, la liste est vide ; une cible périmée est refusée", async () => {
    const s = scene(), seul = masquerEntites(s.m, [s.dalle, s.contact, s.traverse]).modele;
    expect(await volee(cibleDe(seul, s.escalier.occurrence))).toMatchObject({ lignes: [], minimum: null, portee: { masques: 3 } });
    const c = cibleDe(s.m, s.escalier.occurrence);
    let courante: CibleBimEscalier | null = c;
    const a = preparer(c, () => courante);
    expect(await a.controlerVolee()).toEqual({ etat: "refusee", raison: "indisponible" });
    a.executer("bim-controles");
    const attente = a.controlerVolee();
    courante = null;
    expect(await attente).toEqual({ etat: "refusee", raison: "perimee" });
  });
});
