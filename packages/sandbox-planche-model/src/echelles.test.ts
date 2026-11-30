/**
 * Échelles des feuilles (C2, volet D, D1a : D7-F11-063, -204, -033, -062, -149) : série, libellés générés, table des
 * échelles du gabarit d'agence, textes ISO 3098, échelle graphique et nord vrai à taille papier.
 */
import { describe, expect, it } from "vitest";
import type { PlanDeCoupe } from "./annotations.js";
import { gabaritDeLaPlanche, lireGabarit, modeleDepuisGabarit } from "./balises-l4.js";
import { lireModelePlanche } from "./delta.js";
import { ECHELLES_NORMALISEES, type LigneEchelle, echelleGraphiquePapier, echelleNormalisee, echelleValide, estTableEchelles, libelleEchelle, ligneDeLEchelle, lireLibelleEchelle, reglerTableEchelles, texteGraduation } from "./echelles.js";
import { ajouterFenetre, composerFeuille, creerFeuille, modifierFenetre, modifierFeuille, nordSurLePapier } from "./feuilles.js";
import { type Id, type Modele, ajouterRectangle, modeleVide, modifierAnnotations, pousserTirer } from "./geometrie-libre.js";
import { v3 } from "./vecteur.js";

const L = { projet: "Projet", phase: "Phase", titre: "Titre", date: "Date", numero: "N°", indice: "Indice", echelles: "Échelles", vueDessus: "Vue de dessus", echelle: "ÉCHELLE {e}" };

function boite(): Modele {
  const sol = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
  const f = Object.keys(sol.racine.faces)[0] as Id;
  return pousserTirer(sol, f, sol.racine.faces[f]!.normale.z > 0 ? 2 : -2).modele;
}
const coupe: PlanDeCoupe = { id: "c1", origine: v3(0, 0, 1), normale: v3(0, 0, 1), u: v3(1, 0, 0), w: v3(0, 1, 0), demiU: 3, demiW: 3, actif: true, inverse: false, nom: "RDC" };

function feuille(echelle = 100, symboles?: boolean): { m: Modele; id: Id } {
  const base = modifierAnnotations(boite(), (a) => void (a.plansDeCoupe["c1"] = coupe)).modele;
  const f = creerFeuille(base, { numero: "A101", nom: "Plan RDC" });
  if (!f.ok) throw new Error("feuille");
  const w = ajouterFenetre(f.modele, f.id, { scene: null, echelle, coupe: null, x: 40, y: 30, ...(symboles !== undefined ? { symboles } : {}) });
  if (!w.ok) throw new Error("fenêtre");
  return { m: w.modele, id: f.id };
}
const textes = (m: Modele, id: Id) => composerFeuille(m, m.annotations!.feuilles![id]!, L).primitives.filter((p) => p.genre === "texte").map((p) => (p as { texte: string }).texte);

const LIGNE_100: LigneEchelle = { echelle: 100, format: "centimetres", precision: 0, plumes: { coupe: 0.35, vu: 0.13, cache: 0.1 } };

describe("Série et libellés", () => {
  it("série de 10:1 à 1:5000 ; libellé généré ; hors série accepté dans les bornes ; saisie relue", () => {
    expect(ECHELLES_NORMALISEES.map(libelleEchelle)).toEqual(["10:1", "5:1", "2:1", "1:1", "1:2", "1:5", "1:10", "1:20", "1:50", "1:100", "1:200", "1:500", "1:1000", "1:2000", "1:5000"]);
    expect([echelleNormalisee(100), echelleNormalisee(75), echelleNormalisee(0.5)]).toEqual([true, false, true]);
    expect([echelleValide(75), echelleValide(0.25), echelleValide(0.3), echelleValide(20000), echelleValide(12.5), echelleValide(0)]).toEqual([true, true, false, false, false, false]);
    expect([lireLibelleEchelle("1:75"), lireLibelleEchelle("1/200"), lireLibelleEchelle("75"), lireLibelleEchelle("2:1"), lireLibelleEchelle("4 : 1"), lireLibelleEchelle("1:0"), lireLibelleEchelle("abc")]).toEqual([75, 200, 75, 0.5, 0.25, null, null]);
    expect(libelleEchelle(0.25)).toBe("4:1");
  });

  it("titre « ÉCHELLE 1:100 » et champ « Échelles » du cartouche générés, agrandissement compris", () => {
    const { m, id } = feuille(100);
    expect(textes(m, id)).toContain("ÉCHELLE 1:100");
    const w = ajouterFenetre(m, id, { scene: null, echelle: 0.5, coupe: "aucune", x: 250, y: 30 });
    if (!w.ok) throw new Error("fenêtre");
    const t = textes(w.modele, id);
    expect(t).toContain("ÉCHELLE 2:1");
    expect(t).toContain("2:1 · 1:100");
  });
});

describe("Table des échelles (gabarit d'agence)", () => {
  it("validée ligne par ligne, une échelle une fois, un pas ; vide = retirée", () => {
    const m0 = boite();
    expect(reglerTableEchelles(m0, [{ ...LIGNE_100, plumes: { coupe: 3, vu: 0.1, cache: 0.1 } }])).toEqual({ ok: false, erreur: "plume" });
    expect(reglerTableEchelles(m0, [{ ...LIGNE_100, precision: 7 }])).toEqual({ ok: false, erreur: "precision" });
    expect(reglerTableEchelles(m0, [LIGNE_100, { ...LIGNE_100 }])).toEqual({ ok: false, erreur: "doublon" });
    expect(reglerTableEchelles(m0, [{ ...LIGNE_100, echelle: 0.3 }])).toEqual({ ok: false, erreur: "echelle" });
    const r = reglerTableEchelles(m0, [LIGNE_100, { ...LIGNE_100, echelle: 50, format: "metres", precision: 2 }]);
    if (!r.ok) throw new Error("table");
    expect(r.modele.annotations!.reglages!.echellesAgence!.map((l) => l.echelle)).toEqual([50, 100]);
    expect(ligneDeLEchelle(r.modele, 100)).toEqual(LIGNE_100);
    expect(ligneDeLEchelle(r.modele, 200)).toBeUndefined();
    expect(lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))).not.toBeNull();
    const vide = reglerTableEchelles(r.modele, []);
    if (!vide.ok) throw new Error("vide");
    expect(vide.modele.annotations!.reglages!.echellesAgence).toBeUndefined();
    expect(estTableEchelles([{ echelle: 100 }])).toBe(false);
  });

  it("une table invalide reçue est refusée à la lecture du document", () => {
    const r = reglerTableEchelles(boite(), [LIGNE_100]);
    if (!r.ok) throw new Error("table");
    const brut = JSON.parse(JSON.stringify(r.modele));
    brut.annotations.reglages.echellesAgence[0].plumes.coupe = -1;
    expect(lireModelePlanche(brut)).toBeNull();
  });

  it("les plumes et l'unité des cotes de l'échelle s'appliquent à la fenêtre ; sans ligne, traits d'origine", () => {
    const { m, id } = feuille(100);
    const avec = modifierAnnotations(m, (a) => {
      a.cotes["d1"] = { id: "d1", genre: "lineaire", a: v3(0, -0.5, 0.5), b: v3(4, -0.5, 0.5), position: v3(0, -0.8, 0.5) } as never;
    }).modele;
    const epaisseurs = (mm: Modele) => [...new Set(composerFeuille(mm, mm.annotations!.feuilles![id]!, L).primitives.filter((p) => p.genre === "trait" && p.classe === "coupe").map((p) => (p as { epaisseur: number }).epaisseur))];
    expect(epaisseurs(avec)).toEqual([0.5]);
    expect(textes(avec, id)).toContain("4,00");
    const r = reglerTableEchelles(avec, [LIGNE_100]);
    if (!r.ok) throw new Error("table");
    expect(epaisseurs(r.modele)).toEqual([0.35]);
    expect(textes(r.modele, id)).toContain("400");
  });

  it("portée par le gabarit d'agence : lue, appliquée à la nouvelle Planche, reprise par « Enregistrer comme gabarit »", () => {
    const g = lireGabarit(JSON.stringify({ format: "fadi-gabarit/1", nom: "Agence", source: "Charte graphique 2026", balises: [{ nom: "Murs", couleur: "#000000" }], echelles: [LIGNE_100] }));
    if (!g.ok) throw new Error(g.erreur);
    expect(g.gabarit.echelles).toEqual([LIGNE_100]);
    const m = modeleDepuisGabarit(g.gabarit, { nom: "agence.json", texte: "{}" });
    expect(ligneDeLEchelle(m, 100)).toEqual(LIGNE_100);
    expect(gabaritDeLaPlanche(m, "Agence", "Charte").echelles).toEqual([LIGNE_100]);
    expect(lireGabarit(JSON.stringify({ format: "fadi-gabarit/1", nom: "Agence", source: "Charte", balises: [{ nom: "Murs", couleur: "#000000" }], echelles: [{ ...LIGNE_100, format: "pouces" }] })).ok).toBe(false);
  });
});

describe("Textes ISO 3098", () => {
  it("hauteurs des titres et des cotes réglées par feuille dans la série ; hors série refusée", () => {
    const { m, id } = feuille(100);
    expect(modifierFeuille(m, id, { textes: { titres: 4, cotes: 2.5 } })).toEqual({ ok: false, erreur: "textes" });
    const r = modifierFeuille(m, id, { textes: { titres: 5, cotes: 1.8 } });
    if (!r.ok) throw new Error("textes");
    const titres = composerFeuille(r.modele, r.modele.annotations!.feuilles![id]!, L).primitives.filter((p) => p.genre === "texte" && (p.texte === "ÉCHELLE 1:100" || p.texte.startsWith("1 — ")));
    // Titre de la vue à 5 mm, « ÉCHELLE 1:100 » dessous à la hauteur ISO inférieure (3,5 mm).
    expect(titres.map((p) => (p as { taille: number }).taille)).toEqual([5, 3.5]);
    expect(lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))).not.toBeNull();
  });
});

describe("Symboles à taille papier", () => {
  it("échelle graphique : longueur ronde de 25 à 60 mm de papier, graduée", () => {
    expect(echelleGraphiquePapier(100)).toEqual({ longueur: 5, papier: 50, graduations: [0, 1, 2, 3, 4, 5] });
    expect(echelleGraphiquePapier(50)).toEqual({ longueur: 2, papier: 40, graduations: [0, 0.5, 1, 1.5, 2] });
    expect(echelleGraphiquePapier(0.5).papier).toBe(40);
    for (const e of ECHELLES_NORMALISEES) {
      const g = echelleGraphiquePapier(e);
      expect(g.papier).toBeGreaterThan(24);
      expect(g.papier).toBeLessThanOrEqual(60);
    }
    expect(texteGraduation(2.5, ",", false)).toBe("2,5");
    expect(texteGraduation(5, ",", true)).toBe("5 m");
  });

  it("nord vrai posé d'après l'Emplacement pour une vue en plan ; sans Emplacement, non posé et signalé", () => {
    const { m, id } = feuille(100, true);
    const f0 = composerFeuille(m, m.annotations!.feuilles![id]!, L);
    expect(f0.fenetres[0]!.nord).toBe("absent");
    expect(f0.primitives.some((p) => p.genre === "texte" && p.texte === "N")).toBe(false);
    expect(f0.primitives.some((p) => p.genre === "texte" && p.texte === "5 m")).toBe(true);
    const avec = modifierAnnotations(m, (a) => void (a.reglages = { ...a.reglages!, emplacement: { latitude: 46.2, longitude: 6.1, nord: 90 } })).modele;
    const w = avec.annotations!.feuilles![id]!.fenetres[0]!;
    const n = nordSurLePapier(avec, w);
    // Nord à 90° (vers +x du dessin) : vers la droite sur le papier.
    if (n.etat !== "pose") throw new Error("nord");
    expect(n.direction.x).toBeCloseTo(1, 9);
    expect(n.direction.y).toBeCloseTo(0, 9);
    const f1 = composerFeuille(avec, avec.annotations!.feuilles![id]!, L);
    expect(f1.fenetres[0]!.nord).toBe("pose");
    expect(f1.primitives.some((p) => p.genre === "texte" && p.texte === "N")).toBe(true);
    // Nord à 0° : vers le haut de la feuille (y papier négatif).
    const haut = nordSurLePapier(modifierAnnotations(avec, (a) => void (a.reglages = { ...a.reglages!, emplacement: { latitude: 46.2, longitude: 6.1, nord: 0 } })).modele, w);
    if (haut.etat !== "pose") throw new Error("nord");
    expect(haut.direction.y).toBeCloseTo(-1, 9);
  });

  it("débordement : l'échelle graphique et le nord comptent dans le cadre (relecture Codex #601)", () => {
    const { m, id } = feuille(100, true);
    const avec = modifierAnnotations(m, (a) => void (a.reglages = { ...a.reglages!, emplacement: { latitude: 46.2, longitude: 6.1, nord: 0 } })).modele;
    const f = avec.annotations!.feuilles![id]!;
    const c0 = composerFeuille(avec, f, L).fenetres[0]!;
    // Dessin seul dans le cadre (bord droit à 410 mm), symboles au-delà : la fenêtre déborde.
    const x = 410 - c0.largeur - 1;
    const r = modifierFenetre(avec, id, f.fenetres[0]!.id, { x });
    if (!r.ok) throw new Error(r.erreur);
    const c1 = composerFeuille(r.modele, r.modele.annotations!.feuilles![id]!, L);
    expect(c1.fenetres[0]!.x + c1.fenetres[0]!.largeur).toBeLessThan(410);
    expect(c1.fenetres[0]!.depasse).toBe(true);
    const sans = modifierFenetre(r.modele, id, f.fenetres[0]!.id, { symboles: false });
    if (!sans.ok) throw new Error(sans.erreur);
    expect(composerFeuille(sans.modele, sans.modele.annotations!.feuilles![id]!, L).fenetres[0]!.depasse).toBe(false);
  });

  it("une scène en perspective n'a pas de nord ; symboles retirés d'un clic", () => {
    const { m, id } = feuille(100, true);
    const sc = modifierAnnotations(m, (a) => void ((a.scenes as Record<string, unknown>)["s1"] = { id: "s1", nom: "Vue", position: v3(10, -10, 5), cible: v3(0, 0, 0), champDeVision: 50, projection: "perspective" })).modele;
    const w = sc.annotations!.feuilles![id]!.fenetres[0]!;
    expect(nordSurLePapier(sc, { ...w, scene: "s1" })).toEqual({ etat: "sans-objet" });
    const r = modifierFenetre(m, id, w.id, { symboles: false });
    if (!r.ok) throw new Error("symboles");
    expect(composerFeuille(r.modele, r.modele.annotations!.feuilles![id]!, L).fenetres[0]!.nord).toBeUndefined();
  });
});
