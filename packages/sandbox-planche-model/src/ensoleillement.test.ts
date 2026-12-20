/** Famille F17 « Analyses » : socle du lot 0 (faces, grille, période, légende) et heures d'ensoleillement du lot 3. */
import { describe, expect, it } from "vitest";
import { MAX_POINTS_ANALYSE, PALETTE_ANALYSE, type FaceAnalyse, classeAnalyse, classesAnalyse, facesAnalyse, grilleAnalyse, grilleFace, instantsPeriode } from "./analyse-solaire.js";
import { calculerEnsoleillement, comparerSeuil, csvEnsoleillement, ensoleillement } from "./ensoleillement.js";
import { ajouterRectangle, modeleVide, type Modele } from "./geometrie-libre.js";
import { boite } from "./outils/essais-modification.js";
import { maillagesPlanche } from "./representation.js";
import { positionSoleil, type MaillageMasques } from "./soleil-l5.js";
import { v3 } from "./vecteur.js";

const LIEU = { annee: 2026, latitude: 46.2, longitude: 6.15, nord: 0 };
const JOUR = (mois: number, jour: number, pasMinutes = 5) => ({ du: { mois, jour }, au: { mois, jour }, pasJours: 1, de: 0, a: 24, pasMinutes });
const face = (m: Modele, test: (f: FaceAnalyse) => boolean) => facesAnalyse(m).filter(test);
const RAD = Math.PI / 180;
/** Déclinaison du jour (midi solaire), pour les formules faites à la main. */
const declinaison = (mois: number, jour: number) => positionSoleil({ annee: 2026, mois, jour, heure: 12, latitude: 46.2 }).declinaison;

describe("F17, lot 0 — socle : faces, grille, période, légende", () => {
  it("faces lues à tous les niveaux, avec leur normale et leur aire", () => {
    const fs = facesAnalyse(boite(4, 3, 2));
    expect(fs).toHaveLength(6);
    const dessus = fs.find((f) => f.normale.z > 0.99)!;
    expect(dessus.aire).toBeCloseTo(12, 9);
    expect(dessus.cle).toBe(dessus.face);
    expect(facesAnalyse(boite(4, 3, 2), new Set([dessus.cle]))).toHaveLength(1);
  });

  it("grille au pas choisi : 4 × 3 m au pas de 1 m = 12 points de 1 m² ; une petite face reçoit un point", () => {
    const dessus = face(boite(4, 3, 2), (f) => f.normale.z > 0.99)[0]!;
    const g = grilleFace(dessus, 1);
    expect(g).toHaveLength(12);
    expect(g.every((p) => Math.abs(p.position.z - 2) < 1e-9 && Math.abs(p.aire - 1) < 1e-9)).toBe(true);
    expect(grilleFace(dessus, 20)).toHaveLength(1);
  });

  it("refus motivés de la grille : aucune face, pas hors bornes, plafond de points annoncé", () => {
    const fs = facesAnalyse(boite(4, 3, 2));
    expect(grilleAnalyse([], 1)).toEqual({ ok: false, refus: "faces" });
    expect(grilleAnalyse(fs, 0)).toEqual({ ok: false, refus: "pas" });
    const grand = facesAnalyse(boite(100, 100, 1));
    const r = grilleAnalyse(grand, 0.5);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.refus).toBe("trop");
    expect(!r.ok && (r.total ?? 0) > MAX_POINTS_ANALYSE).toBe(true);
  });

  it("face longue et mince en biais : le balayage suit les points posés, pas la boîte englobante (1 km × 1 km)", () => {
    const P = (x: number, y: number) => v3(x, y, 0);
    const mince = { exterieur: [P(0, 0), P(1000, 700), P(1000, 700.01), P(0, 0.01)], trous: [], normale: v3(0, 0, 1), aire: 10 };
    const debut = performance.now();
    const g = grilleFace(mince, 0.1);
    expect(performance.now() - debut).toBeLessThan(500);
    expect(g.length).toBeGreaterThan(0);
    // Plafond : la pose s'arrête au premier point en trop.
    expect(grilleFace({ exterieur: [P(0, 0), P(100, 0), P(100, 100), P(0, 100)], trous: [], normale: v3(0, 0, 1), aire: 10000 }, 0.1, 50)).toHaveLength(51);
  });

  it("période : soleil levé seulement, temps représenté ; une année au pas de 7 jours ≈ la moitié des heures de l'année", () => {
    const an = instantsPeriode({ du: { mois: 1, jour: 1 }, au: { mois: 12, jour: 31 }, pasJours: 7, de: 0, a: 24, pasMinutes: 15 }, LIEU);
    expect(an.ok).toBe(true);
    if (!an.ok) return;
    expect(an.jours).toBe(365);
    expect(an.calcules).toBe(53);
    expect(an.instants.every((t) => t.hauteur > 0)).toBe(true);
    const heures = an.instants.reduce((s, t) => s + t.heures, 0);
    expect(heures).toBeGreaterThan(4300);
    expect(heures).toBeLessThan(4500);
    // Passage de l'an : du 1er décembre au 31 janvier = 62 jours.
    const hiver = instantsPeriode({ du: { mois: 12, jour: 1 }, au: { mois: 1, jour: 31 }, pasJours: 1, de: 8, a: 16, pasMinutes: 60 }, LIEU);
    expect(hiver.ok && hiver.jours).toBe(62);
  });

  it("refus motivés de la période : date, heures, pas, trop d'instants", () => {
    expect(instantsPeriode({ ...JOUR(2, 30), du: { mois: 2, jour: 30 } }, LIEU)).toEqual({ ok: false, refus: "dates" });
    expect(instantsPeriode({ ...JOUR(6, 21), de: 18, a: 8 }, LIEU)).toEqual({ ok: false, refus: "heures" });
    expect(instantsPeriode({ ...JOUR(6, 21), pasMinutes: 1 }, LIEU)).toEqual({ ok: false, refus: "pas" });
    expect(instantsPeriode({ du: { mois: 1, jour: 1 }, au: { mois: 12, jour: 31 }, pasJours: 1, de: 0, a: 24, pasMinutes: 5 }, LIEU)).toEqual({ ok: false, refus: "trop" });
  });

  it("légende commune : cinq classes d'égale étendue, palette des Couleurs d'analyse", () => {
    expect(PALETTE_ANALYSE).toEqual(["#440154", "#3b528b", "#21918c", "#5ec962", "#fde725"]);
    const c = classesAnalyse([0, 1, 5, 9.99, 10])!;
    expect(c.pas).toBe(2);
    expect(c.bornes).toEqual([0, 2, 4, 6, 8, 10]);
    expect(c.compte).toEqual([2, 0, 1, 0, 2]);
    expect(classeAnalyse(10, 0, 2)).toBe(4);
    expect(classesAnalyse([])).toBeNull();
    expect(classesAnalyse([3, 3])!.pas).toBe(1);
  });
});

describe("F17, lot 3 — heures d'ensoleillement par face", () => {
  const demande = (m: Modele, faces: FaceAnalyse[], periode = JOUR(6, 21)) => ({ faces, maillages: maillagesPlanche(m), pas: 1, periode, lieu: { ...LIEU, longitude: null } });

  it("toiture plate sans masque, 21 juin : la durée du jour calculée à la main (± 0,1 h)", () => {
    const m = boite(4, 3, 3);
    const r = ensoleillement(demande(m, face(m, (f) => f.normale.z > 0.99)));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const d = declinaison(6, 21) * RAD;
    const attendu = (2 * Math.acos(-Math.tan(46.2 * RAD) * Math.tan(d))) / RAD / 15;
    expect(attendu).toBeGreaterThan(15.4);
    const f = r.resultat.faces[0]!;
    expect(f.points).toBe(12);
    // Pas de 5 min, soleil au milieu du pas : écart d'au plus un pas sur la journée.
    expect(Math.abs(f.moyenne - attendu)).toBeLessThan(0.1);
    expect(Math.abs(f.min - attendu)).toBeLessThan(0.1);
    expect(f.inclinaison).toBeCloseTo(0, 6);
    expect(f.orientation).toBeNull();
    expect(r.resultat.conformite).toBe("non-evaluee");
  });

  it("garde le repère et la période du départ quand les entrées changent pendant le calcul", () => {
    const m = boite(4, 3, 3);
    const toiture = face(m, (f) => f.normale.z > 0.99)[0]!;
    const exterieur = toiture.exterieur.map((p) => ({ ...p }));
    const normale = { ...toiture.normale };
    const geometrie = { ...toiture, exterieur, normale };
    const periode = JOUR(6, 21);
    const d = demande(m, [geometrie], periode);
    const reference = ensoleillement(d);
    const calcul = calculerEnsoleillement(d);
    let pas = calcul.next();
    expect(pas.done).toBe(false);
    for (const p of exterieur) p.z += 10;
    normale.z = -1;
    periode.du.jour = periode.au.jour = 22;
    while (!pas.done) pas = calcul.next();
    expect(pas.value).toEqual(reference);
    if (!pas.value.ok) throw new Error(pas.value.refus);
    expect(pas.value.resultat.faces[0]!.repere.exterieur[0]!.z).toBe(3);
    expect(pas.value.resultat.faces[0]!.repere.normale.z).toBe(1);
    expect(pas.value.resultat.periode.du.jour).toBe(21);
  });

  it("garde les mêmes masques pour tous les points du calcul découpé", () => {
    const m = boite(4, 3, 3);
    const maillages: MaillageMasques[] = [];
    const d = { ...demande(m, face(m, (f) => f.normale.z > 0.99)), maillages, periode: { ...JOUR(6, 21), de: 10, a: 14 } };
    const reference = ensoleillement(d);
    const calcul = calculerEnsoleillement(d);
    let pas = calcul.next();
    expect(pas.done).toBe(false);
    maillages.push({ positions: [-10, -10, 5, 14, -10, 5, 14, 13, 5, -10, 13, 5], triangles: [0, 1, 2, 0, 2, 3] });
    const apresAjout = ensoleillement(d);
    expect(apresAjout.ok && apresAjout.resultat.faces[0]!.moyenne).toBe(0);
    while (!pas.done) pas = calcul.next();
    expect(pas.value).toEqual(reference);
  });

  it("façade sud sans masque, 21 mars : le soleil passe du plan est-ouest au plan est-ouest (formule à la main, ± 0,15 h)", () => {
    const m = boite(4, 3, 3);
    const sud = face(m, (f) => f.normale.y < -0.99);
    const r = ensoleillement(demande(m, sud, JOUR(3, 21)));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const d = declinaison(3, 21) * RAD;
    const phi = 46.2 * RAD;
    // Déclinaison positive : soleil au sud du plan est-ouest quand |H| < Hₑₒ, cos Hₑₒ = tan δ / tan φ.
    const H = d > 0 ? Math.acos(Math.tan(d) / Math.tan(phi)) : Math.acos(-Math.tan(phi) * Math.tan(d));
    const attendu = (2 * H) / RAD / 15;
    expect(r.resultat.faces[0]!.moyenne).toBeGreaterThan(attendu - 0.15);
    expect(r.resultat.faces[0]!.moyenne).toBeLessThan(attendu + 0.15);
    expect(r.resultat.faces[0]!.orientation).toBeCloseTo(180, 6);
    expect(r.resultat.faces[0]!.inclinaison).toBeCloseTo(90, 6);
    // Façade nord le même jour : le soleil ne passe jamais devant (hors des heures où δ > 0 le met au nord-est / nord-ouest).
    const nord = ensoleillement(demande(m, face(m, (f) => f.normale.y > 0.99), JOUR(12, 21)));
    expect(nord.ok && nord.resultat.faces[0]!.max).toBe(0);
  });

  it("cour au nord d'un mur haut, 21 décembre : aucune heure ; sans le mur, plusieurs heures", () => {
    const sol = (m: Modele) => ajouterRectangle(m, v3(26, 2, 0), v3(8, 0, 0), v3(0, 6, 0)).modele;
    const avec = sol(boite(60, 1, 30));
    const sans = sol(modeleVide());
    const cour = (m: Modele) => face(m, (f) => Math.abs(f.normale.z) > 0.99 && f.exterieur.every((p) => p.y >= 2 - 1e-9 && Math.abs(p.z) < 1e-9));
    // Le sol regarde vers le haut (sinon le soleil n'est jamais devant : le test ne prouverait rien).
    const up = (fs: FaceAnalyse[]) => fs.map((f) => (f.normale.z > 0 ? f : { ...f, normale: v3(0, 0, 1) }));
    const rSans = ensoleillement({ ...demande(sans, up(cour(sans)), JOUR(12, 21, 10)), pas: 2 });
    const rAvec = ensoleillement({ ...demande(avec, up(cour(avec)), JOUR(12, 21, 10)), pas: 2 });
    expect(rSans.ok && rSans.resultat.faces[0]!.min).toBeGreaterThan(7);
    expect(rAvec.ok && rAvec.resultat.faces[0]!.max).toBe(0);
  });

  it("refus si les données sont insuffisantes : pas d'Emplacement, aucune face, période invalide", () => {
    const m = boite(4, 3, 3);
    const fs = facesAnalyse(m);
    expect(ensoleillement({ ...demande(m, fs), lieu: null })).toEqual({ ok: false, refus: "emplacement" });
    expect(ensoleillement(demande(m, []))).toEqual({ ok: false, refus: "faces" });
    expect(ensoleillement(demande(m, fs, { ...JOUR(6, 21), de: 20, a: 6 }))).toEqual({ ok: false, refus: "heures" });
  });

  it("calcul découpé : un avancement par point, résultat seulement à la fin", () => {
    const m = boite(4, 3, 3);
    const g = calculerEnsoleillement(demande(m, face(m, (f) => f.normale.z > 0.99), JOUR(6, 21, 30)));
    const pas: number[] = [];
    let r = g.next();
    while (!r.done) {
      pas.push(r.value.faits);
      expect(r.value.total).toBe(12);
      r = g.next();
    }
    expect(pas).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
    expect(r.value.ok).toBe(true);
  });

  it("calcul et conformité séparés : comparaison seulement à un seuil saisi avec sa source", () => {
    const m = boite(4, 3, 3);
    const r = ensoleillement(demande(m, face(m, (f) => f.normale.z > 0.99)));
    if (!r.ok) throw new Error("calcul refusé");
    expect(comparerSeuil(r.resultat, { heuresParJour: 2, source: "  " })).toEqual({ ok: false, refus: "source" });
    expect(comparerSeuil(r.resultat, { heuresParJour: 30, source: "programme" })).toEqual({ ok: false, refus: "seuil" });
    const c = comparerSeuil(r.resultat, { heuresParJour: 2, source: "Programme de l'opération, § 4" });
    expect(c.ok && c.comparaison.statut).toBe("comparaison-seuil-saisi");
    expect(c.ok && c.comparaison.faces[0]!.atteint).toBe(true);
  });

  it("CSV : période, hypothèses, conformité non évaluée, une ligne par face en heures", () => {
    const m = boite(4, 3, 3);
    const r = ensoleillement(demande(m, face(m, (f) => f.normale.z > 0.99)));
    if (!r.ok) throw new Error("calcul refusé");
    const csv = csvEnsoleillement(r.resultat);
    const lignes = csv.trim().split("\r\n");
    expect(lignes[1]).toContain("du 21/06 au 21/06 (1 jours");
    expect(lignes[1]).toContain("heure solaire");
    expect(lignes.filter((l) => l.startsWith("# Hypothèse")).length).toBe(5);
    expect(csv).toContain("# Conformité : non évaluée");
    expect(lignes.at(-2)).toContain("heures moyennes (h)");
    const derniere = lignes.at(-1)!.split(";");
    expect(derniere).toHaveLength(10);
    expect(derniere[5]).toBe("12");
    expect(derniere[6]).toMatch(/^15,\d\d$/);
  });
});

