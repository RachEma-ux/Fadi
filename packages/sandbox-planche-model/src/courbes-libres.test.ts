import { describe, expect, it } from "vitest";
import {
  type ControleCourbe,
  MSG_COURBE_CROISEE,
  MSG_COURBE_NON_PLANE,
  compterAncres,
  echantillonner,
  estControleCourbe,
  seCroise,
  segmentsMinimum,
} from "./courbes-libres.js";
import { validateursEntites } from "./delta.js";
import { MSG_SEGMENTS_FIGEE, MSG_SEGMENTS_VOLUME, ajouterCourbeControlee, baliserEntites, courbeLibreDeLaSelection, deplacer, infoCourbeLibre, peindreFaces, tourner, modeleVide, pousserTirer, resegmenterCourbe } from "./geometrie-libre.js";
import { dist, v3 } from "./vecteur.js";

const allee: ControleCourbe = {
  type: "bezier",
  fermee: false,
  ancres: [
    { point: v3(0, 0, 0) },
    { point: v3(3, 2, 0), entree: v3(2, 1.5, 0), sortie: v3(4, 2.5, 0) },
    { point: v3(6, 2, 0), entree: v3(5, 3, 0), sortie: v3(7, 1, 0) },
    { point: v3(9, 3, 0) },
  ],
};
const massif: ControleCourbe = { type: "points", fermee: true, points: [v3(0, 0, 0), v3(2, -1, 0), v3(4, 0, 0), v3(4, 3, 0), v3(1, 3, 0)] };

describe("Courbes libres (F03, lot 0) — échantillonnage", () => {
  it("48 segments, les ancres restent des sommets ; courbe ouverte : 49 points", () => {
    const pts = echantillonner(allee, 48);
    expect(pts).toHaveLength(49);
    for (const a of allee.ancres) expect(pts.some((p) => dist(p, a.point) < 1e-9)).toBe(true);
  });

  it("répartis selon la courbure : une travée droite reçoit moins de segments qu'une travée courbe de même longueur", () => {
    const c: ControleCourbe = {
      type: "bezier",
      fermee: false,
      ancres: [{ point: v3(0, 0, 0) }, { point: v3(4, 0, 0), sortie: v3(6, 0, 0) }, { point: v3(6, 2, 0), entree: v3(6, 0, 0) }],
    };
    const pts = echantillonner(c, 20);
    const i = pts.findIndex((p) => dist(p, v3(4, 0, 0)) < 1e-9);
    expect(i).toBeGreaterThan(0);
    expect(i).toBeLessThan(20 - i);
  });

  it("courbe par points : passe par chaque point ; fermée : le premier point n'est pas répété", () => {
    const pts = echantillonner(massif, 30);
    expect(pts).toHaveLength(30);
    for (const p of massif.type === "points" ? massif.points : []) expect(pts.some((q) => dist(p, q) < 1e-9)).toBe(true);
  });

  it("nombre de segments borné : au moins une par travée (3 pour une fermée), au plus 999", () => {
    expect(segmentsMinimum(allee)).toBe(3);
    expect(segmentsMinimum(massif)).toBe(5);
    expect(() => echantillonner(allee, 2)).toThrow(RangeError);
    expect(() => echantillonner(allee, 1000)).toThrow(RangeError);
  });

  it("se croise : un huit est repéré, un massif non", () => {
    const huit = [v3(0, 0, 0), v3(2, 2, 0), v3(2, 0, 0), v3(0, 2, 0)];
    expect(seCroise(huit, true, null)).toBe(true);
    expect(seCroise(echantillonner(massif, 30), true, null)).toBe(false);
  });

  it("ancres d'angle et lisses (Info entité)", () => {
    expect(compterAncres(allee)).toEqual({ angles: 2, lisses: 2 });
    expect(compterAncres(massif)).toEqual({ angles: 0, lisses: 5 });
  });
});

describe("Courbes libres (F03, lot 0) — dans le modèle", () => {
  it("une seule courbe « libre » qui garde sa définition ; ouverte : aucune face", () => {
    const r = ajouterCourbeControlee(modeleVide(), allee, 48);
    const k = Object.values(r.modele.racine.courbes);
    expect(k).toHaveLength(1);
    expect(k[0]!.genre).toBe("libre");
    expect(k[0]!.aretes).toHaveLength(48);
    expect(k[0]!.controle).toEqual(allee);
    expect(Object.keys(r.modele.racine.faces)).toHaveLength(0);
  });

  it("fermée et plane : elle reçoit sa face", () => {
    const r = ajouterCourbeControlee(modeleVide(), massif, 30);
    expect(Object.keys(r.modele.racine.faces)).toHaveLength(1);
    expect(Object.values(r.modele.racine.courbes)[0]!.aretes).toHaveLength(30);
  });

  it("refus motivés : courbe qui se croise, courbe fermée non plane", () => {
    const croisee: ControleCourbe = { type: "points", fermee: false, points: [v3(0, 0, 0), v3(4, 4, 0), v3(4, 0, 0), v3(0, 4, 0)] };
    expect(() => ajouterCourbeControlee(modeleVide(), croisee, 40)).toThrow(MSG_COURBE_CROISEE);
    const gauche: ControleCourbe = { type: "points", fermee: true, points: [v3(0, 0, 0), v3(2, 0, 1), v3(2, 2, 0), v3(0, 2, 1)] };
    expect(() => ajouterCourbeControlee(modeleVide(), gauche, 20)).toThrow(MSG_COURBE_NON_PLANE);
  });

  it("déplacée entière : sa définition suit ; déformée en partie : elle devient figée", () => {
    const m = ajouterCourbeControlee(modeleVide(), allee, 12).modele;
    const k = Object.values(m.racine.courbes)[0]!;
    const sommets = Object.keys(m.racine.sommets);
    const tout = deplacer(m, sommets, v3(1, 0, 0)).modele;
    const k2 = tout.racine.courbes[k.id]!;
    expect(k2.controle?.type === "bezier" && k2.controle.ancres[0]!.point).toEqual(v3(1, 0, 0));
    const partie = deplacer(m, [sommets[3]!], v3(0, 0, 1)).modele;
    expect(partie.racine.courbes[k.id]!.controle).toBeUndefined();
  });

  it("segments changés en un pas (Info entité) ; la face d'une courbe fermée est recréée", () => {
    const m = ajouterCourbeControlee(modeleVide(), massif, 30).modele;
    const k = Object.values(m.racine.courbes)[0]!;
    const r = resegmenterCourbe(m, k.id, 12);
    expect(r.courbe).not.toBeNull();
    expect(r.modele.racine.courbes[r.courbe!]!.aretes).toHaveLength(12);
    expect(Object.keys(r.modele.racine.faces)).toHaveLength(1);
    expect(() => resegmenterCourbe(m, k.id, 2)).toThrow(RangeError);
  });

  it("refus : courbe figée, ou qui a servi à un volume", () => {
    const m = ajouterCourbeControlee(modeleVide(), massif, 20).modele;
    const k = Object.values(m.racine.courbes)[0]!;
    const face = Object.keys(m.racine.faces)[0]!;
    const volume = pousserTirer(m, face, 1).modele;
    expect(() => resegmenterCourbe(volume, k.id, 12)).toThrow(MSG_SEGMENTS_VOLUME);
    const figee = deplacer(m, [Object.keys(m.racine.sommets)[2]!], v3(0, 0, 1)).modele;
    expect(() => resegmenterCourbe(figee, k.id, 12)).toThrow(MSG_SEGMENTS_FIGEE);
  });

  it("temps réel : la courbe libre et sa définition passent le validateur ; une définition fausse est refusée", () => {
    const m = ajouterCourbeControlee(modeleVide(), allee, 12).modele;
    const k = Object.values(m.racine.courbes)[0]!;
    expect(validateursEntites.courbes(k.id, JSON.parse(JSON.stringify(k)))).toBe(true);
    expect(validateursEntites.courbes(k.id, { ...k, controle: { type: "bezier", fermee: false, ancres: [{ point: 3 }] } })).toBe(false);
    expect(estControleCourbe(massif)).toBe(true);
  });

  it("Info entité : la sélection d'une courbe (toutes ses arêtes) la désigne ; genre, points, segments, plan, fermée", () => {
    const m = ajouterCourbeControlee(modeleVide(), allee, 48).modele;
    const k = Object.values(m.racine.courbes)[0]!;
    expect(courbeLibreDeLaSelection(m, k.aretes)).toBe(k.id);
    expect(courbeLibreDeLaSelection(m, k.aretes.slice(1))).toBeNull();
    const i = infoCourbeLibre(m, k.id)!;
    expect(i).toMatchObject({ genre: "bezier", points: { total: 4, angles: 2, lisses: 2 }, segments: 48, segmentsMin: 3, fermee: false, plan: { orientation: "horizontal", altitude: 0 }, balise: null });
    expect(i.longueur).toBeGreaterThan(9);
    const figee = deplacer(m, [Object.keys(m.racine.sommets)[3]!], v3(0, 0, 1)).modele;
    expect(infoCourbeLibre(figee, k.id)).toMatchObject({ genre: "figee", points: null, segmentsMin: null });
    const ferme = ajouterCourbeControlee(modeleVide(), massif, 30).modele;
    expect(infoCourbeLibre(ferme, Object.keys(ferme.racine.courbes)[0]!)?.fermee).toBe(true);
  });

  it("une autre courbe libre déplacée ou tournée : celle-ci garde sa définition (remarque Codex, #626)", () => {
    const m1 = ajouterCourbeControlee(modeleVide(), allee, 12).modele;
    const k1 = Object.values(m1.racine.courbes)[0]!;
    const m2 = ajouterCourbeControlee(m1, { type: "points", fermee: false, points: [v3(0, 10, 0), v3(3, 12, 0), v3(6, 10, 0)] }, 12).modele;
    const k2 = Object.values(m2.racine.courbes).find((k) => k.id !== k1.id)!;
    const sommets2 = [...new Set(k2.aretes.flatMap((e) => [m2.racine.aretes[e]!.a, m2.racine.aretes[e]!.b]))];
    const deplace = deplacer(m2, sommets2, v3(1, 0, 0)).modele;
    expect(deplace.racine.courbes[k1.id]!.controle).toEqual(allee);
    expect(deplace.racine.courbes[k2.id]!.controle?.type).toBe("points");
    const tourne = tourner(m2, k2.aretes, v3(0, 10, 0), v3(0, 0, 1), Math.PI / 2).modele;
    expect(tourne.racine.courbes[k1.id]!.controle).toEqual(allee);
  });

  it("segments changés : balise des arêtes et matière de la face gardées (remarque Codex, #626)", () => {
    let m = ajouterCourbeControlee(modeleVide(), massif, 30).modele;
    const k = Object.values(m.racine.courbes)[0]!;
    const face = Object.keys(m.racine.faces)[0]!;
    m = baliserEntites(m, k.aretes, "jardin").modele;
    m = peindreFaces(m, [face], "gazon").modele;
    const r = resegmenterCourbe(m, k.id, 12);
    const k2 = r.modele.racine.courbes[r.courbe!]!;
    expect(k2.aretes.every((e) => r.modele.racine.aretes[e]!.balise === "jardin")).toBe(true);
    const f2 = Object.values(r.modele.racine.faces)[0]!;
    expect(f2.materiauRecto).toBe(m.racine.faces[face]!.materiauRecto);
    expect(f2.materiauRecto).toBeDefined();
  });
});
