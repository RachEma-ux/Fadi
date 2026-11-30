/**
 * (C2, volet D, D4b) Annotations dérivées des vues : repères de coupe (D7-F11-047), étiquettes de baies (D7-F11-195),
 * escaliers en plan (D7-F11-190), files de trame (D7-F11-197).
 */
import { describe, expect, it } from "vitest";
import type { PlanDeCoupe } from "./annotations.js";
import { filesDuModele, lettreRang, nommerGuide, reperesDesCoupes, styleCommun, styliserTextes } from "./annotations-vues.js";
import { poserBaie, repererBaie } from "./baies.js";
import { poserEscalier } from "./escaliers.js";
import { ajouterFenetre, composerFeuille, creerFeuille, inverserEscalier, modifierFenetre, projectionFenetre, svgFeuille } from "./feuilles.js";
import { type Id, type Modele, modeleVide, modifierAnnotations } from "./geometrie-libre.js";
import { poserMurs } from "./murs.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { v3 } from "./vecteur.js";

const L = { projet: "Projet", phase: "Phase", titre: "Titre", date: "Date", numero: "N°", indice: "Indice", echelles: "Échelles", vueDessus: "Vue de dessus" };
const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
/** Plan vertical à x = 3, regardant vers +x. */
const planX: PlanDeCoupe = { id: "pa" as Id, origine: v3(3, 2, 1), normale: v3(-1, 0, 0), u: v3(0, 1, 0), w: v3(0, 0, 1), demiU: 10, demiW: 10, actif: false, inverse: false, nom: "A" };

/** Deux niveaux, un mur de 6 m le long de x avec une fenêtre et une porte, un escalier du RDC au R+1. */
function maison(): { m: Modele; rdc: Id; mur: Id; escalier: Id } {
  const a = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 }));
  const b = ok(ajouterNiveau(a.modele, { nom: "R+1", altitude: 3, hauteur: 3 }));
  let m = ok(modifierSolFini(b.modele, a.id, 0)).modele;
  m = ok(modifierSolFini(m, b.id, 0)).modele;
  const w = ok(poserMurs(m, [[v3(0, 0, 0), v3(6, 0, 0)]], { epaisseur: 0.2, hauteur: 2.8, reference: "axe" }));
  m = ok(poserBaie(w.modele, w.ids[0]!, { genre: "fenetre", distance: 1, largeur: 1.4, hauteur: 1.6, allege: 0.9, vantaux: 2, main: "gauche", cote: "gauche" })).modele;
  m = ok(poserBaie(m, w.ids[0]!, { genre: "porte", distance: 4, largeur: 0.9, hauteur: 2.15, allege: 0, vantaux: 1, main: "gauche", cote: "gauche" })).modele;
  const e = ok(poserEscalier(m, v3(1, 2, 0), v3(5, 2, 0), { depart: a.id, arrivee: b.id, largeur: 1, contremarches: 17, paillasse: 0.18 }));
  m = modifierAnnotations(e.modele, (an) => void (an.plansDeCoupe["pa" as Id] = planX)).modele;
  return { m, rdc: a.id, mur: w.ids[0]!, escalier: e.id };
}
function avecFenetres(m: Modele, ...ws: Parameters<typeof ajouterFenetre>[2][]): { m: Modele; f: Id; ids: string[] } {
  const f = ok(creerFeuille(m, { numero: "A-02", nom: "Plans" }));
  let mm = f.modele;
  const ids: string[] = [];
  for (const w of ws) {
    const r = ajouterFenetre(mm, f.id, w);
    if (!r.ok) throw new Error(r.erreur);
    mm = r.modele;
    ids.push(r.id);
  }
  return { m: mm, f: f.id, ids };
}
const textesDe = (m: Modele, f: Id, w = 0) => {
  const fen = m.annotations!.feuilles![f]!.fenetres[w]!;
  const p = projectionFenetre(m, fen, { fenetres: m.annotations!.feuilles![f]!.fenetres });
  return { p, textes: (p.annotations?.textes ?? []).map((t) => t.cle) };
};

describe("Repères de coupe (D7-F11-047)", () => {
  it("lettres dans l'ordre des feuilles et des fenêtres ; numéro de la feuille ; dérivés, jamais enregistrés", () => {
    expect([0, 1, 25, 26, 27].map(lettreRang)).toEqual(["A", "B", "Z", "AA", "AB"]);
    const { m } = maison();
    const { m: m2, f } = avecFenetres(m, { scene: null, echelle: 100, coupe: "aucune", x: 30, y: 30 }, { scene: null, echelle: 100, coupe: null, x: 200, y: 30, nature: "coupe", coupeVue: { plans: ["pa" as Id] } });
    const r = reperesDesCoupes(m2);
    expect([...r.values()].map((x) => [x.lettre, x.feuille])).toEqual([["A", "A-02"]]);
    // Vue de dessus : trait mixte à x = 3, deux bulles « A » sur « A-02 », flèches vers +x.
    const { p, textes } = textesDe(m2, f);
    expect(textes.filter((t) => t === "A").length).toBe(2);
    expect(textes.filter((t) => t === "A-02").length).toBe(2);
    const axe = p.annotations!.traits.find((t) => t.tirets && Math.abs(t.a.x - 3) < 1e-9 && Math.abs(t.b.x - 3) < 1e-9);
    expect(axe).toBeTruthy();
    // Réglage décoché : plus de repère ; fenêtre de coupe retirée : plus de repère non plus.
    const sans = ok(modifierFenetre(m2, f, m2.annotations!.feuilles![f]!.fenetres[0]!.id, { reperesCoupe: false }));
    expect(textesDe(sans.modele, f).textes.includes("A")).toBe(false);
    const une = avecFenetres(m, { scene: null, echelle: 100, coupe: "aucune", x: 30, y: 30 });
    expect(textesDe(une.m, une.f).textes.includes("A")).toBe(false);
    // Deux feuilles dont la première fenêtre est une coupe (même identifiant local) : deux repères, A puis B.
    const coupe = { scene: null, echelle: 100, coupe: null, x: 30, y: 30, nature: "coupe", coupeVue: { plans: ["pa" as Id] } } as const;
    const f1 = avecFenetres(m, coupe);
    const f2 = ok(creerFeuille(f1.m, { numero: "A-03", nom: "Coupes" }));
    const w2 = ok(ajouterFenetre(f2.modele, f2.id, coupe));
    expect(w2.id).toBe(f1.ids[0]);
    expect([...reperesDesCoupes(w2.modele).values()].map((x) => [x.lettre, x.feuille])).toEqual([["A", "A-02"], ["B", "A-03"]]);
  });

  it("un plan horizontal n'a pas de trace en plan", () => {
    const { m } = maison();
    const h = modifierAnnotations(m, (a) => void (a.plansDeCoupe["pa" as Id] = { ...planX, normale: v3(0, 0, 1), u: v3(1, 0, 0), w: v3(0, 1, 0) })).modele;
    const { m: m2, f } = avecFenetres(h, { scene: null, echelle: 100, coupe: "aucune", x: 30, y: 30 }, { scene: null, echelle: 100, coupe: null, x: 200, y: 30, nature: "coupe", coupeVue: { plans: ["pa" as Id] } });
    expect(textesDe(m2, f).textes.includes("A")).toBe(false);
  });
});

describe("Étiquettes de baies (D7-F11-195)", () => {
  it("repère, largeur × hauteur en cm, allège ; « ? » sans repère, jamais inventé ; repère saisi puis retiré", () => {
    const { m, rdc, mur } = maison();
    const { m: m2, f, ids } = avecFenetres(m, { scene: null, echelle: 50, coupe: null, x: 30, y: 30, nature: "plan-etage", etage: { niveau: rdc }, etiquettesBaies: true, reperesCoupe: false });
    let p = textesDe(m2, f).p;
    const baies = p.annotations!.textes.filter((t) => t.cle === "baie");
    expect(baies.map((t) => t.valeurs)).toEqual([{ repere: "?", l: "140", h: "160" }, { repere: "?", l: "90", h: "215" }]);
    expect(p.annotations!.textes.filter((t) => t.cle === "allege").map((t) => t.valeurs!["a"])).toEqual(["0,90"]);
    const r = ok(repererBaie(m2, mur, "F1" as Id, " F12 "));
    p = textesDe(r.modele, f).p;
    expect(p.annotations!.textes.find((t) => t.cle === "baie")!.valeurs!["repere"]).toBe("F12");
    const c = composerFeuille(r.modele, r.modele.annotations!.feuilles![f]!, L);
    const tx = c.primitives.filter((q) => q.genre === "texte").map((q) => (q as { texte: string }).texte);
    expect(tx).toContain("F12 · 140×160");
    expect(tx).toContain("allège 0,90");
    expect(tx).toContain("? · 90×215");
    const vide = ok(repererBaie(r.modele, mur, "F1" as Id, ""));
    expect(vide.modele.annotations!.murs![mur]!.baies!.find((b) => b.id === "F1")!.repere).toBeUndefined();
    expect(repererBaie(r.modele, mur, "F1" as Id, "x".repeat(17))).toEqual({ ok: false, erreur: "repere" });
    // Sans le réglage : aucune étiquette.
    const sans = ok(modifierFenetre(m2, f, ids[0]!, { etiquettesBaies: undefined }));
    expect(textesDe(sans.modele, f).p.annotations).toBeUndefined();
  });
});

describe("Escalier en plan (D7-F11-190)", () => {
  it("contremarches, coupe oblique et partie haute en tirets, flèche numérotée 1 à 17 ; sens inversé par fenêtre", () => {
    const { m, rdc, escalier } = maison();
    const { m: m2, f, ids } = avecFenetres(m, { scene: null, echelle: 50, coupe: null, x: 30, y: 30, nature: "plan-etage", etage: { niveau: rdc }, escaliersPlan: true, reperesCoupe: false });
    let p = textesDe(m2, f).p;
    const a = p.annotations!;
    expect(a.textes.map((t) => t.cle)).toEqual(["1", "17"]);
    expect(a.traits.some((t) => t.tirets)).toBe(true);
    expect(a.traits.some((t) => t.epais)).toBe(true);
    expect(a.escaliers).toHaveLength(1);
    expect(a.escaliers[0]!.inverse).toBe(false);
    // Coupe à 1,10 m (défaut) : la flèche s'arrête à la coupe, avant l'arrivée.
    expect(a.escaliers[0]!.p.x).toBeLessThan(5);
    const inv = ok(inverserEscalier(m2, f, ids[0]!, escalier));
    expect(inv.modele.annotations!.feuilles![f]!.fenetres[0]!.escaliersInverses).toEqual([escalier]);
    p = textesDe(inv.modele, f).p;
    expect(p.annotations!.escaliers[0]!.inverse).toBe(true);
    expect(p.annotations!.escaliers[0]!.p.x).toBeCloseTo(1, 6);
    const retour = ok(inverserEscalier(inv.modele, f, ids[0]!, escalier));
    expect(retour.modele.annotations!.feuilles![f]!.fenetres[0]!.escaliersInverses).toBeUndefined();
    expect(inverserEscalier(m2, f, ids[0]!, "e999" as Id)).toEqual({ ok: false, erreur: "absent" });
    const c = composerFeuille(m2, m2.annotations!.feuilles![f]!, L);
    expect(c.fenetres[0]!.escaliers).toHaveLength(1);
  });
});

describe("Files de trame (D7-F11-197)", () => {
  it("guides nommés : bulle en haut ou à gauche en plan, même nom sur la coupe ; noms refusés ou retirés", () => {
    const { m } = maison();
    let mm = modifierAnnotations(m, (a) => {
      a.guides["g1" as Id] = { id: "g1" as Id, genre: "ligne", origine: v3(0, 0, 0), direction: v3(0, 1, 0) };
      a.guides["g2" as Id] = { id: "g2" as Id, genre: "ligne", origine: v3(0, 0, 0), direction: v3(1, 0, 0) };
      a.guides["g3" as Id] = { id: "g3" as Id, genre: "point", origine: v3(0, 0, 0) };
    }).modele;
    expect(nommerGuide(mm, "g3" as Id, "1")).toEqual({ ok: false, erreur: "genre" });
    mm = ok(nommerGuide(mm, "g1" as Id, " 1 ")).modele;
    mm = ok(nommerGuide(mm, "g2" as Id, "A")).modele;
    expect(nommerGuide(mm, "g2" as Id, "1")).toEqual({ ok: false, erreur: "doublon" });
    expect(nommerGuide(mm, "g2" as Id, "123456789")).toEqual({ ok: false, erreur: "nom" });
    expect(filesDuModele(mm).map((x) => x.guide.nom)).toEqual(["1", "A"]);
    const { m: m2, f } = avecFenetres(mm, { scene: null, echelle: 100, coupe: "aucune", x: 30, y: 30, filesTrame: true, reperesCoupe: false }, { scene: null, echelle: 100, coupe: null, x: 200, y: 30, nature: "coupe", coupeVue: { plans: ["pa" as Id] }, filesTrame: true });
    const plan = textesDe(m2, f, 0).p.annotations!;
    expect(plan.textes.map((t) => t.cle).sort()).toEqual(["1", "A"]);
    // File 1 (verticale) : bulle au-dessus du dessin ; file A (horizontale) : bulle à gauche.
    const b1 = plan.cercles[plan.textes.findIndex((t) => t.cle === "1")]!;
    const bA = plan.cercles[plan.textes.findIndex((t) => t.cle === "A")]!;
    expect(b1.c.y).toBeGreaterThan(2);
    expect(bA.c.x).toBeLessThan(0);
    // Coupe à x = 3 vers +x : la file A (le long de x) la perce ; la file 1 (le long de y) lui est parallèle.
    const coupe = textesDe(m2, f, 1).p.annotations!;
    expect(coupe.textes.map((t) => t.cle)).toEqual(["A"]);
    const sans = ok(nommerGuide(m2, "g2" as Id, ""));
    expect("nom" in sans.modele.annotations!.guides["g2" as Id]!).toBe(false);
  });
});

describe("Police, hauteur, alignement (D7-F11-186)", () => {
  it("plusieurs textes et cotes en un pas ; valeur mixte ; contenu inchangé ; repris sur la feuille et en SVG", () => {
    let m = modifierAnnotations(modeleVide(), (a) => {
      a.cotes["k1" as Id] = { id: "k1" as Id, genre: "lineaire", a: v3(0, 0, 0), b: v3(4, 0, 0), position: v3(2, -1, 0) };
      a.cotes["k2" as Id] = { id: "k2" as Id, genre: "lineaire", a: v3(0, 0, 0), b: v3(0, 3, 0), position: v3(-1, 1.5, 0), hauteurTexte: 3.5 };
      a.textes["t1" as Id] = { id: "t1" as Id, genre: "repere", ancre: v3(1, 1, 0), position: v3(2, 2, 0), texte: "Séjour" };
    }).modele;
    const ids = ["k1", "k2", "t1", "f9"] as Id[];
    expect(styleCommun(m, ids)).toEqual({ police: undefined, hauteurTexte: "mixte", alignement: undefined, nombre: 3 });
    expect(styliserTextes(m, ["f9" as Id], { police: "serif" })).toEqual({ ok: false, erreur: "vide" });
    expect(styliserTextes(m, ids, { hauteurTexte: 4 })).toEqual({ ok: false, erreur: "style" });
    m = ok(styliserTextes(m, ids, { police: "serif", hauteurTexte: 5, alignement: "gauche" })).modele;
    expect(styleCommun(m, ids)).toEqual({ police: "serif", hauteurTexte: 5, alignement: "gauche", nombre: 3 });
    expect(m.annotations!.textes["t1" as Id]!.texte).toBe("Séjour");
    const r = avecFenetres(m, { scene: null, echelle: 100, coupe: "aucune", x: 30, y: 30 });
    const c = composerFeuille(r.m, r.m.annotations!.feuilles![r.f]!, L);
    const t = c.primitives.find((q) => q.genre === "texte" && (q as { texte: string }).texte === "4,00") as { taille: number; ancre: string; police: string };
    expect([t.taille, t.ancre, t.police]).toEqual([5, "debut", "serif"]);
    expect(svgFeuille(c)).toContain("Times");
    // Retour au défaut : le champ est retiré.
    m = ok(styliserTextes(m, ids, { police: null })).modele;
    expect("police" in m.annotations!.cotes["k1" as Id]!).toBe(false);
  });
});
