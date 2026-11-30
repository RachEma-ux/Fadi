/**
 * (C2, volet D, D4a) Cotation sur la feuille : cotes du modèle reprises (D7-F11-154), cotes posées dans la fenêtre
 * (D7-F11-179), chaîne des niveaux (D7-R-015), hauteur depuis le TN (D7-F11-074), cotes de contrôle (D7-F11-145).
 */
import { describe, expect, it } from "vitest";
import type { PlanDeCoupe } from "./annotations.js";
import { chaineNiveaux, cote2D, estCoteControle, estCotesFeuille, hauteurDepuisTN, texteNiveau, valeurControle, referenceControle } from "./cotes-feuille.js";
import { ajouterChaineNiveaux, ajouterControle, ajouterFenetre, composerFeuille, creerFeuille, modifierControle, modifierFenetre, poserCoteFeuille, projectionFenetre, retirerControle, retirerCotesFeuille } from "./feuilles.js";
import { type Id, type Modele, ajouterRectangle, ajouterSegments, baliserEntites, effacerEntites, modeleVide, modifierAnnotations, pousserTirer } from "./geometrie-libre.js";
import { ajouterNiveau } from "./niveaux.js";
import { projeterCoupe } from "./vues-derivees.js";
import { v3 } from "./vecteur.js";

const L = { projet: "Projet", phase: "Phase", titre: "Titre", date: "Date", numero: "N°", indice: "Indice", echelles: "Échelles", vueDessus: "Vue de dessus" };

function boite(m: Modele, x0: number, y0: number, z0: number, l: number, p: number, h: number): Modele {
  const avant = new Set(Object.keys(m.racine.faces));
  const sol = ajouterRectangle(m, v3(x0, y0, z0), v3(l, 0, 0), v3(0, p, 0)).modele;
  const f = Object.keys(sol.racine.faces).find((k) => !avant.has(k)) as Id;
  return pousserTirer(sol, f, sol.racine.faces[f]!.normale.z > 0 ? h : -h).modele;
}
const sommetEn = (m: Modele, x: number, y: number, z: number): Id => Object.values(m.racine.sommets).find((s) => Math.hypot(s.position.x - x, s.position.y - y, s.position.z - z) < 1e-9)!.id;
const planA: PlanDeCoupe = { id: "pa" as Id, origine: v3(2, 1.5, 1), normale: v3(0, 1, 0), u: v3(1, 0, 0), w: v3(0, 0, 1), demiU: 10, demiW: 10, actif: false, inverse: false, nom: "A" };

/** Boîte 4 × 3 × 2 m, deux cotes : une horizontale le long de x (parallèle à la vue de dessus), une verticale. */
function modele(): Modele {
  const m = boite(modeleVide(), 0, 0, 0, 4, 3, 2);
  return modifierAnnotations(m, (a) => {
    a.cotes["k1" as Id] = { id: "k1" as Id, genre: "lineaire", a: v3(0, 0, 0), b: v3(4, 0, 0), position: v3(2, -1, 0) };
    a.cotes["k2" as Id] = { id: "k2" as Id, genre: "lineaire", a: v3(4, 0, 0), b: v3(4, 0, 2), position: v3(4.5, 0, 1) };
    a.plansDeCoupe["pa" as Id] = planA;
  }).modele;
}
function feuilleAvec(m: Modele, w: Parameters<typeof ajouterFenetre>[2]): { m: Modele; f: Id; w: string } {
  const f = creerFeuille(m, { numero: "A01", nom: "Plans" });
  if (!f.ok) throw new Error("feuille");
  const r = ajouterFenetre(f.modele, f.id, w);
  if (!r.ok) throw new Error(r.erreur);
  return { m: r.modele, f: f.id, w: r.id };
}

describe("Cotes du modèle reprises (D7-F11-154)", () => {
  it("vue de dessus : la cote horizontale est reprise, la verticale (vue en raccourci) listée non reprise", () => {
    const { m, f, w } = feuilleAvec(modele(), { scene: null, echelle: 100, coupe: "aucune", x: 30, y: 30 });
    const fen = m.annotations!.feuilles![f]!.fenetres[0]!;
    const p = projectionFenetre(m, fen);
    expect(p.reprises).toBe(1);
    expect(p.nonReprises).toEqual(["k2"]);
    expect(p.cotes.map((c) => c.texte)).toEqual(["4,00"]);
    const comp = composerFeuille(m, m.annotations!.feuilles![f]!, L);
    expect(comp.fenetres[0]!.cotes).toEqual({ reprises: 1, nonReprises: ["k2"], feuille: 0, orphelines: 0 });
    // Réglage décoché : rien n'est repris, rien n'est listé.
    const sans = modifierFenetre(m, f, w, { cotesModele: false });
    expect(sans.ok).toBe(true);
    if (!sans.ok) return;
    const p2 = projectionFenetre(sans.modele, sans.modele.annotations!.feuilles![f]!.fenetres[0]!);
    expect([p2.reprises, p2.nonReprises?.length]).toEqual([0, 0]);
    expect(modifierFenetre(m, f, w, { cotesModele: true as unknown as false })).toEqual({ ok: false, erreur: "cotes" });
  });

  it("coupe A (vue suivant +y) : la cote verticale devient vraie grandeur, reprise", () => {
    const { m, f } = feuilleAvec(modele(), { scene: null, echelle: 100, coupe: null, x: 30, y: 30, nature: "coupe", coupeVue: { plans: ["pa" as Id] } });
    const p = projectionFenetre(m, m.annotations!.feuilles![f]!.fenetres[0]!);
    expect(p.cotes.map((c) => c.texte).sort()).toEqual(["2,00", "4,00"]);
    expect(p.nonReprises).toEqual([]);
  });
});

describe("Cotes posées dans la fenêtre (D7-F11-179)", () => {
  it("mesure dans le plan de la vue, suit le modèle, devient orpheline si un sommet disparaît", () => {
    const base = feuilleAvec(modele(), { scene: null, echelle: 100, coupe: "aucune", x: 30, y: 30 });
    const a = sommetEn(base.m, 0, 3, 2);
    const b = sommetEn(base.m, 4, 0, 2);
    const r = poserCoteFeuille(base.m, base.f, base.w, a, b);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const fen = r.modele.annotations!.feuilles![base.f]!.fenetres[0]!;
    expect(fen.cotesFeuille).toEqual([{ id: "c1", a, b, decalage: 0.8 }]);
    // Diagonale du dessus (4 × 3) : 5 m, mesurée dans la vue.
    expect(projectionFenetre(r.modele, fen).cotes.some((c) => c.texte === "5,00")).toBe(true);
    // Le modèle 3D ne porte rien : aucune cote ajoutée à ses annotations.
    expect(Object.keys(r.modele.annotations!.cotes)).toEqual(["k1", "k2"]);
    expect(poserCoteFeuille(base.m, base.f, base.w, a, a)).toEqual({ ok: false, erreur: "cotes" });
    expect(poserCoteFeuille(base.m, base.f, base.w, a, "s999" as Id)).toEqual({ ok: false, erreur: "cotes" });
    // Sommet effacé : la cote reste listée, orpheline, et n'est plus dessinée.
    const arete = Object.values(r.modele.racine.aretes).find((x) => x.a === a || x.b === a)!;
    const sans = effacerEntites(r.modele, [arete.id]).modele;
    const sansSommet = sans.racine.sommets[a] ? effacerEntites(sans, Object.values(sans.racine.aretes).filter((x) => x.a === a || x.b === a).map((x) => x.id)).modele : sans;
    if (!sansSommet.racine.sommets[a]) {
      const comp = composerFeuille(sansSommet, sansSommet.annotations!.feuilles![base.f]!, L);
      expect(comp.fenetres[0]!.cotes?.orphelines).toBe(1);
      const nettoye = retirerCotesFeuille(sansSommet, base.f, base.w, true);
      expect(nettoye.ok && nettoye.modele.annotations!.feuilles![base.f]!.fenetres[0]!.cotesFeuille).toBeUndefined();
    }
    expect(estCotesFeuille([{ id: "c1", a, b, decalage: 1 }, { id: "c1", a, b, decalage: 1 }])).toBe(false);
  });

  it("sommets projetés (superposés dans la vue : une accroche) et passage papier → vue fournis à l'interface", () => {
    const { m, f } = feuilleAvec(modele(), { scene: null, echelle: 100, coupe: "aucune", x: 30, y: 30 });
    const comp = composerFeuille(m, m.annotations!.feuilles![f]!, L);
    const fc = comp.fenetres[0]!;
    // Vue de dessus d'une boîte : 8 sommets, 4 positions sur le papier.
    expect(fc.sommets!.length).toBe(4);
    const s = fc.sommets!.find((q) => q.id === sommetEn(m, 4, 3, 2) || q.id === sommetEn(m, 4, 3, 0))!;
    expect(fc.vue!.x0 + (s.x - fc.x) / fc.vue!.k).toBeCloseTo(4, 6);
    expect(fc.vue!.y1 - (s.y - fc.y) / fc.vue!.k).toBeCloseTo(3, 6);
  });
});

describe("Chaîne des niveaux (D7-R-015)", () => {
  it("arrêts aux traits horizontaux et aux niveaux déclarés ; cote totale ; cotes de niveau ; rien sans géométrie", () => {
    let m = boite(boite(modeleVide(), 0, 0, 0, 4, 3, 2), 0, 0, 2.5, 4, 3, 0.2);
    m = modifierAnnotations(m, (a) => void (a.plansDeCoupe["pa" as Id] = planA)).modele;
    const n1 = ajouterNiveau(m, { nom: "RDC", altitude: 0, hauteur: 2 });
    if (!n1.ok) throw new Error(n1.erreur);
    const n2 = ajouterNiveau(n1.modele, { nom: "R+1", altitude: 2.5, hauteur: 2.5 });
    if (!n2.ok) throw new Error(n2.erreur);
    m = n2.modele;
    const d = projeterCoupe(m, { plans: ["pa" as Id] });
    const ch = chaineNiveaux(m, d, d.cadre!.min.x + 1, 0.025, 2, ",");
    const textes = ch.map((c) => c.texte);
    expect(textes).toContain("2,00");
    expect(textes).toContain("0,50");
    expect(textes).toContain("0,20");
    expect(textes).toContain("2,70");
    expect(textes).toContain("±0,00 RDC");
    expect(textes).toContain("+2,50 R+1");
    expect(chaineNiveaux(m, d, 99, 0.025, 2, ",")).toEqual([]);
    expect(texteNiveau(-0.4, 2, ",")).toBe("−0,40");
  });

  it("seulement sur une coupe ; ajoutée en un pas et retirée en changeant de nature", () => {
    const { m, f, w } = feuilleAvec(modele(), { scene: null, echelle: 100, coupe: null, x: 30, y: 30, nature: "coupe", coupeVue: { plans: ["pa" as Id] } });
    const r = ajouterChaineNiveaux(m, f, w, 1.23456);
    if (!r.ok) throw new Error(r.erreur);
    expect(r.ok && r.modele.annotations!.feuilles![f]!.fenetres[0]!.chainesNiveaux).toEqual([1.235]);
    if (!r.ok) return;
    expect(projectionFenetre(r.modele, r.modele.annotations!.feuilles![f]!.fenetres[0]!).cotes.some((c) => c.texte === "2,00")).toBe(true);
    const plat = modifierFenetre(r.modele, f, w, { nature: undefined, coupeVue: undefined });
    expect(plat.ok && plat.modele.annotations!.feuilles![f]!.fenetres[0]!.chainesNiveaux).toBeUndefined();
    const autre = feuilleAvec(modele(), { scene: null, echelle: 100, coupe: "aucune", x: 30, y: 30 });
    expect(ajouterChaineNiveaux(autre.m, autre.f, autre.w, 1)).toEqual({ ok: false, erreur: "cotes" });
  });
});

describe("Hauteur depuis le terrain naturel (D7-F11-074)", () => {
  /** Toit à deux pans sur la boîte (égouts à 2 m, faîtage à 3 m) et TN à −0,5 m désigné par balise. */
  function avecToitEtTN(): { m: Modele; tn: Id } {
    let m = ajouterSegments(modele(), [[v3(0, 0, 2), v3(0, 3, 2)], [v3(2, 0, 3), v3(2, 3, 3)], [v3(4, 0, 2), v3(4, 3, 2)], [v3(0, 0, 2), v3(2, 0, 3)], [v3(2, 0, 3), v3(4, 0, 2)], [v3(0, 3, 2), v3(2, 3, 3)], [v3(2, 3, 3), v3(4, 3, 2)]]).modele;
    const avant = new Set(Object.keys(m.racine.faces));
    m = ajouterRectangle(m, v3(-2, -2, -0.5), v3(8, 0, 0), v3(0, 7, 0)).modele;
    const faces = Object.keys(m.racine.faces).filter((f) => !avant.has(f)) as Id[];
    let tn = "" as Id;
    m = modifierAnnotations(m, (a, id) => {
      tn = id("b");
      a.balises[tn] = { id: tn, nom: "TN", couleur: "#808080", visible: true };
    }).modele;
    return { m: baliserEntites(m, faces, tn).modele, tn };
  }

  it("du point bas du TN à l'égout et au faîtage, règle écrite ; sans TN « non évaluée »", () => {
    const { m, tn } = avecToitEtTN();
    const d = projeterCoupe(m, { plans: ["pa" as Id], tn });
    const h = hauteurDepuisTN(m, d, tn, 0.025, 2, ",");
    expect(h.map((c) => c.texte)).toEqual(["TN – égout 2,50", "TN – faîtage 3,50", "règle : depuis le point bas du TN"]);
    expect(hauteurDepuisTN(m, d, undefined, 0.025, 2, ",").map((c) => c.texte)).toEqual(["Hauteur depuis le TN : non évaluée"]);
    // Sans toit : non évaluée, rien n'est supposé.
    const sansToit = projeterCoupe(modele(), { plans: ["pa" as Id] });
    expect(hauteurDepuisTN(modele(), sansToit, tn, 0.025, 2, ",").map((c) => c.texte)).toEqual(["Hauteur depuis le TN : non évaluée"]);
  });

  it("réglage de la fenêtre de coupe seulement, repris à la feuille", () => {
    const { m: m0, tn } = avecToitEtTN();
    const { m, f, w } = feuilleAvec(m0, { scene: null, echelle: 100, coupe: null, x: 30, y: 30, nature: "coupe", coupeVue: { plans: ["pa" as Id], tn } });
    const r = modifierFenetre(m, f, w, { hauteurTN: true });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const comp = composerFeuille(r.modele, r.modele.annotations!.feuilles![f]!, { ...L, hauteurTN: { egout: "TN to eaves {v}" } });
    expect(comp.primitives.some((p) => p.genre === "texte" && p.texte === "TN to eaves 2,50")).toBe(true);
    const dessus = feuilleAvec(m0, { scene: null, echelle: 100, coupe: "aucune", x: 30, y: 30 });
    const plat = modifierFenetre(dessus.m, dessus.f, dessus.w, { hauteurTN: true });
    expect(plat.ok && plat.modele.annotations!.feuilles![dessus.f]!.fenetres[0]!.hauteurTN).toBeUndefined();
  });
});

describe("Cotes de contrôle (D7-F11-145)", () => {
  it("deux sommets, formule et source saisies ; valeur en plan ; référence ; « non renseigné » sans sommet", () => {
    const { m, f } = feuilleAvec(modele(), { scene: null, echelle: 100, coupe: "aucune", x: 30, y: 30 });
    const a = sommetEn(m, 0, 0, 0);
    const b = sommetEn(m, 4, 3, 2);
    const r = ajouterControle(m, f, a, b, "Retrait limite nord");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const c = r.modele.annotations!.feuilles![f]!.controles![0]!;
    expect(c).toEqual({ id: "q1", nom: "Retrait limite nord", a, b, formule: "", source: "" });
    expect(valeurControle(r.modele, c)).toBeCloseTo(5, 9);
    expect(valeurControle(r.modele, { ...c, b: "s999" as Id })).toBeNull();
    expect(referenceControle(r.modele).altitude).toBeNull();
    const r2 = modifierControle(r.modele, f, "q1", { formule: "distance ≥ H/2", source: "PLU art. 7" });
    expect(r2.ok && r2.modele.annotations!.feuilles![f]!.controles![0]).toMatchObject({ formule: "distance ≥ H/2", source: "PLU art. 7" });
    if (!r2.ok) return;
    // Dessinée sur la vue de dessus avec son nom.
    const comp = composerFeuille(r2.modele, r2.modele.annotations!.feuilles![f]!, L);
    expect(comp.primitives.some((p) => p.genre === "texte" && p.texte === "Retrait limite nord : 5,00")).toBe(true);
    // Scène enregistrée vue de dessus (caméra à 10 m) : la direction est normalisée, le contrôle reste dessiné ;
    // une scène oblique dont la composante z vaut -1 ne passe pas pour une vue de dessus.
    const avecScene = (position: ReturnType<typeof v3>) => {
      const ms = modifierAnnotations(r2.modele, (x) => void (x.scenes = { ...(x.scenes ?? {}), sc: { id: "sc" as Id, nom: "Dessus", position, cible: v3(2, 1.5, 0), champDeVision: 60, projection: "parallele" } })).modele;
      const fw = ms.annotations!.feuilles![f]!;
      const w2 = modifierFenetre(ms, f, fw.fenetres[0]!.id, { scene: "sc" as Id });
      if (!w2.ok) throw new Error(w2.erreur);
      return composerFeuille(w2.modele, w2.modele.annotations!.feuilles![f]!, L).primitives.some((p) => p.genre === "texte" && p.texte === "Retrait limite nord : 5,00");
    };
    expect(avecScene(v3(2, 1.5, 10))).toBe(true);
    expect(avecScene(v3(-3, 1.5, 1))).toBe(false);
    expect(retirerControle(r2.modele, f, "q1").ok).toBe(true);
    expect(estCoteControle({ id: "q1", nom: "x", a, b: a, formule: "", source: "" })).toBe(false);
    expect(cote2D({ x: 0, y: 0 }, { x: 0, y: 0 }, 1, "", 0.1)).toBeNull();
  });
});
