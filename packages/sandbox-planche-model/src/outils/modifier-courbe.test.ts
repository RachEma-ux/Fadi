/** Outil « Modifier la courbe » (F03, lot 2, point 81) : points, poignées, ajout, retrait, bascule, refus, téléphone. */
import { describe, expect, it } from "vitest";
import { type ControleCourbe, MSG_POINTS_MINIMUM, ajouterPoint, basculerPoint, deplacerPoignee, deplacerPoint, echantillonner, plusProcheSurCourbe, retirerPoint } from "../courbes-libres.js";
import { MSG_MODIFIER_CROISEE, MSG_MODIFIER_FIGEE, MSG_MODIFIER_VOLUME, ajouterCourbeControlee, contexte, echelle, grouper, modeleVide, modifierCourbe, pousserTirer, transformer, type Modele } from "../geometrie-libre.js";
import { v3, dist } from "../vecteur.js";
import type { EvenementOutil } from "./machine.js";
import { type EtatModifierCourbe, MSG_CHOISIR_COURBE, MSG_DISTANCE_SANS_GESTE, machineModifierCourbe } from "./modifier-courbe.js";
import { TOLERANCE, clic, courbes, echap, faces, partie, rayonV, saisie, touche } from "./essais-formes.js";

const ecran = (x: number, y: number) => ({ x: x * 100, y: y * 100 });
const appui = (x: number, y: number): EvenementOutil => ({ genre: "appui", rayon: rayonV(x, y), tolerance: TOLERANCE, ecran: ecran(x, y) });
const glisser = (x: number, y: number): EvenementOutil => ({ genre: "glisser", rayon: rayonV(x, y), tolerance: TOLERANCE, ecran: ecran(x, y) });
const relache = (x: number, y: number): EvenementOutil => ({ genre: "relache", rayon: rayonV(x, y), tolerance: TOLERANCE, ecran: ecran(x, y) });
/** Tirer de (x, y) à (u, w), comme la vue l'émet : appui, glisser, relâcher, clic. */
const tirer = (x: number, y: number, u: number, w: number) => [appui(x, y), glisser(u, w), relache(u, w), clic(u, w)];

/** Bézier ouverte : angle (0,0), lisse (3,2) poignées (2,2)/(4,2), angle (6,0). */
const BEZ: ControleCourbe = {
  type: "bezier",
  fermee: false,
  ancres: [{ point: v3(0, 0, 0) }, { point: v3(3, 2, 0), entree: v3(2, 2, 0), sortie: v3(4, 2, 0) }, { point: v3(6, 0, 0) }],
};
const FERMEE: ControleCourbe = { type: "points", fermee: true, points: [v3(0, 0, 0), v3(4, 0, 0), v3(4, 3, 0), v3(0, 3, 0)] };

const avec = (c: ControleCourbe, m: Modele = modeleVide()) => ajouterCourbeControlee(m, c, 24).modele;
const libre = (m: Modele) => courbes(m).find((k) => k.genre === "libre")!;
/** Un point de la courbe (pour la choisir par un clic). */
const surCourbe = (m: Modele) => {
  const k = libre(m);
  const a = m.racine.aretes[k.aretes[5]!]!;
  return m.racine.sommets[a.a]!.position;
};

describe("définition d'une courbe : gestes purs", () => {
  it("déplacer un point : ses poignées le suivent", () => {
    const c = deplacerPoint(BEZ, 1, v3(3, 3, 0));
    expect(c.type === "bezier" && c.ancres[1]).toEqual({ point: v3(3, 3, 0), entree: v3(2, 3, 0), sortie: v3(4, 3, 0) });
  });

  it("tirer une poignée d'un point lisse : l'autre reste alignée et garde sa longueur (décision 1)", () => {
    const c = deplacerPoignee(BEZ, 1, "sortie", v3(3, 4, 0));
    const a = c.type === "bezier" ? c.ancres[1]! : null;
    expect(a!.sortie).toEqual(v3(3, 4, 0));
    expect(a!.entree!.x).toBeCloseTo(3);
    expect(a!.entree!.y).toBeCloseTo(1);
  });

  it("ajouter un point (Bézier) : la forme ne change pas", () => {
    const avant = echantillonner(BEZ, 64);
    const c = ajouterPoint(BEZ, 0, 0.5);
    expect(c.type === "bezier" && c.ancres).toHaveLength(4);
    for (const p of avant) expect(plusProcheSurCourbe(c, p)!.distance).toBeLessThan(5e-3);
  });

  it("retirer un point ; jamais sous deux points (trois si fermée)", () => {
    const r = retirerPoint(BEZ, 1);
    expect(r.type === "bezier" ? r.ancres : null).toHaveLength(2);
    expect(() => retirerPoint(retirerPoint(BEZ, 1), 0)).toThrow(MSG_POINTS_MINIMUM);
    expect(() => retirerPoint(retirerPoint(FERMEE, 0), 0)).toThrow(MSG_POINTS_MINIMUM);
  });

  it("bascule : lisse → angle sans poignées ; angle → lisse, poignées dans l'axe des voisins (décision 2)", () => {
    const angle = basculerPoint(BEZ, 1);
    expect(angle.type === "bezier" && angle.ancres[1]).toEqual({ point: v3(3, 2, 0) });
    const lisse = basculerPoint(angle, 1);
    const a = lisse.type === "bezier" ? lisse.ancres[1]! : null;
    expect(a!.entree!.y).toBeCloseTo(2);
    expect(a!.sortie!.y).toBeCloseTo(2);
    expect(dist(a!.entree!, a!.point)).toBeCloseTo(Math.hypot(3, 2) / 3);
    expect(() => basculerPoint(FERMEE, 0)).toThrow();
  });
});

describe("modèle : modifierCourbe", () => {
  it("retrace la courbe en un pas, avec le même nombre de segments ; une courbe fermée garde sa face", () => {
    const m = avec(FERMEE);
    const r = modifierCourbe(m, libre(m).id, { ...FERMEE, points: FERMEE.points.map((p, i) => (i === 2 ? v3(5, 4, 0) : p)) });
    expect(libre(r.modele).aretes).toHaveLength(24);
    expect(faces(r.modele)).toHaveLength(1);
    expect(libre(r.modele).controle).toMatchObject({ type: "points", fermee: true });
  });

  it("refus motivés, rien ne change : croisement, courbe figée, courbe qui borde un volume (décision 3)", () => {
    const m = avec(FERMEE);
    const k = libre(m).id;
    expect(() => modifierCourbe(m, k, { ...FERMEE, points: [v3(0, 0, 0), v3(4, 3, 0), v3(4, 0, 0), v3(0, 3, 0)] })).toThrow(MSG_MODIFIER_CROISEE);
    const { controle: _c, ...figee } = libre(m);
    const mf: Modele = { ...m, racine: { ...m.racine, courbes: { ...m.racine.courbes, [k]: figee } } };
    expect(() => modifierCourbe(mf, k, FERMEE)).toThrow(MSG_MODIFIER_FIGEE);
    const volume = pousserTirer(m, Object.keys(m.racine.faces)[0]!, 1).modele;
    expect(() => modifierCourbe(volume, k, FERMEE)).toThrow(MSG_MODIFIER_VOLUME);
  });
});

describe("outil Modifier la courbe", () => {
  it("un clic sur une courbe la choisit ; tirer un point : un pas « Modifier la courbe », la courbe suit", () => {
    const p = partie(machineModifierCourbe, avec(BEZ));
    const q = surCourbe(p.modele);
    p.jouer(clic(q.x, q.y));
    expect(p.vue().apercu.points?.length).toBe(5);
    p.jouer(...tirer(3, 2, 3, 3));
    expect(p.operations).toEqual(["Modifier la courbe"]);
    const k = libre(p.modele);
    expect(k.controle?.type === "bezier" && k.controle.ancres[1]).toEqual({ point: v3(3, 3, 0), entree: v3(2, 3, 0), sortie: v3(4, 3, 0) });
    expect(k.aretes).toHaveLength(24);
  });

  it("juste après, une distance tapée refait le geste à cette distance (le pas est remplacé)", () => {
    const p = partie(machineModifierCourbe, avec(BEZ));
    const q = surCourbe(p.modele);
    p.jouer(clic(q.x, q.y), ...tirer(3, 2, 3, 3), saisie("0.5"));
    expect(p.operations).toEqual(["Modifier la courbe (corrigé)"]);
    const k = libre(p.modele);
    expect(k.controle?.type === "bezier" && k.controle.ancres[1]!.point.y).toBeCloseTo(2.5);
    const r = partie(machineModifierCourbe, avec(BEZ)).jouer(saisie("0.5"));
    expect(r.vue().erreur).toBe(MSG_DISTANCE_SANS_GESTE);
  });

  it("clic sur la courbe : ajoute un point ; Suppr retire le point choisi ; double-clic bascule", () => {
    const p = partie(machineModifierCourbe, avec(BEZ));
    const q = surCourbe(p.modele);
    p.jouer(clic(q.x, q.y), clic(q.x, q.y));
    expect(p.operations).toEqual(["Modifier la courbe"]);
    const nb = (m: Modele) => { const c = libre(m).controle; return c?.type === "bezier" ? c.ancres.length : -1; };
    expect(nb(p.modele)).toBe(4);
    p.jouer(clic(6, 0), touche("Suppr"));
    expect(nb(p.modele)).toBe(3);
    p.jouer(clic(0, 0), clic(0, 0, true));
    const c = libre(p.modele).controle;
    expect(c?.type === "bezier" && c.ancres[0]!.sortie).toBeTruthy();
    expect(p.operations).toHaveLength(3);
  });

  it("refus : courbe qui se croiserait, rien ne change ; clic dans le vide sans courbe : motif", () => {
    const m = avec(FERMEE);
    const p = partie(machineModifierCourbe, m);
    const q = surCourbe(m);
    p.jouer(clic(q.x, q.y), ...tirer(4, 3, -2, 1.5));
    expect(p.operations).toEqual([]);
    expect(p.vue().erreur).toContain(MSG_MODIFIER_CROISEE);
    expect(p.modele).toBe(m);
    expect(partie(machineModifierCourbe, avec(BEZ)).jouer(clic(9, 9)).vue().erreur).toBe(MSG_CHOISIR_COURBE);
  });

  it("téléphone : option edition (Angle / lisse, Retirer le point, Terminer) ; Échap quitte la courbe", () => {
    const p = partie(machineModifierCourbe, avec(BEZ));
    const q = surCourbe(p.modele);
    p.jouer(clic(q.x, q.y));
    const dispo = () => Object.fromEntries((p.vue().options ?? []).find((o) => o.id === "edition")!.valeurs.map((v) => [v.id, v.disponible]));
    expect(dispo()).toEqual({ basculer: false, retirer: false, terminer: true });
    p.jouer(clic(3, 2));
    expect(dispo()).toEqual({ basculer: true, retirer: true, terminer: true });
    const t = machineModifierCourbe.configurer!(p.etat, "edition", "basculer", p.ctx());
    expect(t.operation).toBe("Modifier la courbe");
    p.jouer(echap);
    expect(p.vue().options).toBeUndefined();
  });

  it("(revue Codex) courbe droite verticale : ses points se visent et se tirent dans une vue de face", () => {
    const droite: ControleCourbe = { type: "bezier", fermee: false, ancres: [{ point: v3(0, 0, 0) }, { point: v3(0, 0, 3) }] };
    const m = avec(droite);
    const k = libre(m).id;
    const ctx = { modele: m, selection: [], separateurDecimal: "." as const };
    const face = (x: number, z: number, genre: "appui" | "glisser" | "relache"): EvenementOutil => ({ genre, rayon: { origine: v3(x, -10, z), direction: v3(0, 1, 0) }, tolerance: TOLERANCE, ecran: ecran(x, z) });
    let etat: EtatModifierCourbe = { ...machineModifierCourbe.initial(), courbe: k };
    etat = machineModifierCourbe.traiter(etat, face(0, 3, "appui"), ctx).etat;
    expect(etat.prise).toMatchObject({ genre: "point", indice: 1 });
    etat = machineModifierCourbe.traiter(etat, face(1, 3, "glisser"), ctx).etat;
    const t = machineModifierCourbe.traiter(etat, face(1, 3, "relache"), ctx);
    expect(t.operation).toBe("Modifier la courbe");
    const c = libre(t.modele!).controle;
    expect(c?.type === "bezier" && c.ancres[1]!.point).toEqual(v3(1, 0, 3));
  });

  it("(revue Codex) courbe inclinée dans un groupe à l'échelle non uniforme : le plan de visée contient la courbe affichée", () => {
    const inclinee: ControleCourbe = { type: "points", fermee: false, points: [v3(0, 0, 0), v3(1, 1, 1), v3(3, 0, 3)] };
    const m0 = avec(inclinee);
    const g = grouper(m0, [libre(m0).id]);
    const m = transformer(g.modele, [g.occurrence], echelle(v3(0, 0, 0), v3(2, 1, 1))).modele;
    const k = Object.values(contexte(m, g.occurrence).courbes).find((x) => x.genre === "libre")!.id;
    const ctx = { modele: m, selection: [], dans: g.occurrence, separateurDecimal: "." as const };
    const etat = machineModifierCourbe.traiter({ ...machineModifierCourbe.initial(), courbe: k }, appui(6, 0), ctx).etat;
    expect(etat.prise).toMatchObject({ genre: "point", indice: 2 });
  });
});
