/** Proposer échelle et format, lot D1d (C2, volet D : D7-F11-063, -149). */
import { describe, expect, it } from "vitest";
import { lireModelePlanche } from "./delta.js";
import { ajouterFenetre, composerFeuille, creerFeuille, delierFenetre, effacerRemplacements, lierFenetres, modifierFenetre, supprimerFenetre } from "./feuilles.js";
import { type Id, type Modele, ajouterRectangle, modeleVide, modifierAnnotations } from "./geometrie-libre.js";
import { proposerEchelleFormat, zoneDessin } from "./proposition-echelle.js";
import { v3 } from "./vecteur.js";

const L = { projet: "Projet", phase: "Phase", titre: "Titre", date: "Date", numero: "N°", indice: "Indice", echelles: "Échelles", vueDessus: "Vue de dessus" };

function composer(lx: number, ly: number) {
  const m0 = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(lx, 0, 0), v3(0, ly, 0)).modele;
  const f = creerFeuille(m0, { numero: "A101", nom: "Plan" });
  if (!f.ok) throw new Error("feuille");
  const w = ajouterFenetre(f.modele, f.id, { scene: null, echelle: 100, coupe: "aucune", x: 40, y: 30 });
  if (!w.ok) throw new Error("fenêtre");
  return { c: composerFeuille(w.modele, w.modele.annotations!.feuilles![f.id]!, L), id: w.id };
}

describe("Proposer échelle et format", () => {
  it("zone de dessin : cadre moins cartouche, mire et titre", () => {
    expect(zoneDessin({ format: 3, sens: "paysage" })).toEqual({ largeur: 390, hauteur: 297 - 20 - 27 - 10 - 22 });
  });

  it("jusqu'à trois couples échelle de la série et format qui tiennent, avec leur remplissage ; rien n'est appliqué", () => {
    const { c, id } = composer(12, 8);
    const p = proposerEchelleFormat(c, id, "paysage");
    expect(p.length).toBeGreaterThan(0);
    expect(p.length).toBeLessThanOrEqual(3);
    for (const x of p) {
      const z = zoneDessin({ format: x.format, sens: "paysage" });
      expect((12000 / x.echelle) <= z.largeur + 1e-6 && (8000 / x.echelle) <= z.hauteur + 1e-6).toBe(true);
      expect(x.remplissage).toBeGreaterThan(0);
      expect(x.remplissage).toBeLessThanOrEqual(1);
    }
    // 12 × 8 m : 1:50 tient sur A3 paysage (240 × 160 mm dans 390 × 218 mm, 73 %).
    expect(p).toContainEqual({ echelle: 50, format: 3, remplissage: 0.73 });
    expect([...p].map((x) => x.echelle)).toEqual([...p].map((x) => x.echelle).sort((a, b) => a - b));
  });

  it("fenêtre absente : aucune proposition", () => {
    const { c } = composer(4, 3);
    expect(proposerEchelleFormat(c, "inconnue", "paysage")).toEqual([]);
  });
});

describe("Fenêtres liées", () => {
  const base = () => {
    const m0 = ajouterRectangle(modeleVide(), v3(2, 0, 0), v3(6, 0, 0), v3(2, 3, 0)).modele;
    const f = creerFeuille(m0, { numero: "A101", nom: "Plan" });
    if (!f.ok) throw new Error("feuille");
    const a = ajouterFenetre(f.modele, f.id, { scene: null, echelle: 100, coupe: "aucune", x: 40, y: 30 });
    if (!a.ok) throw new Error("a");
    const b = ajouterFenetre(a.modele, f.id, { scene: null, echelle: 100, coupe: "aucune", x: 70, y: 120 });
    if (!b.ok) throw new Error("b");
    const c = ajouterFenetre(b.modele, f.id, { scene: null, echelle: 50, coupe: "aucune", x: 200, y: 120 });
    if (!c.ok) throw new Error("c");
    return { m: c.modele, f: f.id, a: a.id, b: b.id, c: c.id };
  };
  const fen = (m: Modele, f: Id, id: string) => m.annotations!.feuilles![f]!.fenetres.find((w) => w.id === id)!;

  it("lier : même échelle exigée, alignées sur l'axe, lien réciproque, un pas ; porté par le delta", () => {
    const { m, f, a, b, c } = base();
    expect(lierFenetres(m, f, a, c)).toEqual({ ok: false, erreur: "lien-echelle" });
    const r = lierFenetres(m, f, a, b);
    if (!r.ok) throw new Error(r.erreur);
    expect(fen(r.modele, f, a).lien).toBe(b);
    expect(fen(r.modele, f, b).lien).toBe(a);
    expect(fen(r.modele, f, b).x).toBeCloseTo(40, 9);
    expect(fen(r.modele, f, b).y).toBe(120);
    expect(lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))?.annotations?.feuilles?.[f]?.fenetres.find((w) => w.id === b)?.lien).toBe(a);
  });

  it("déplacer l'une déplace l'autre ; changer l'échelle d'une seule est refusé ; délier d'un clic ; supprimer rompt le lien", () => {
    const { m, f, a, b } = base();
    const r = lierFenetres(m, f, a, b);
    if (!r.ok) throw new Error(r.erreur);
    const d = modifierFenetre(r.modele, f, a, { x: 60, y: 40 });
    if (!d.ok) throw new Error(d.erreur);
    expect([fen(d.modele, f, b).x, fen(d.modele, f, b).y]).toEqual([60, 130]);
    expect(modifierFenetre(d.modele, f, b, { echelle: 50 })).toEqual({ ok: false, erreur: "lien-echelle" });
    expect(modifierFenetre(d.modele, f, b, { lien: a } as never)).toEqual({ ok: false, erreur: "lien" });
    const u = delierFenetre(d.modele, f, b);
    if (!u.ok) throw new Error(u.erreur);
    expect([fen(u.modele, f, a).lien, fen(u.modele, f, b).lien]).toEqual([undefined, undefined]);
    const s = supprimerFenetre(d.modele, f, a);
    if (!s.ok) throw new Error(s.erreur);
    expect(fen(s.modele, f, b).lien).toBeUndefined();
  });

  it("un lien non réciproque est refusé à la lecture", () => {
    const { m, f, a, b } = base();
    const r = lierFenetres(m, f, a, b);
    if (!r.ok) throw new Error(r.erreur);
    const brut = JSON.parse(JSON.stringify(r.modele));
    delete brut.annotations.feuilles[f].fenetres.find((w: { id: string }) => w.id === a).lien;
    expect(lireModelePlanche(brut)?.annotations?.feuilles?.[f]).toBeUndefined();
  });
});

describe("Remplacements par fenêtre", () => {
  const base = () => {
    let m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
    m = modifierAnnotations(m, (a) => void (a.balises["b1"] = { id: "b1", nom: "Mobilier", couleur: "#2f6fd6", visible: true })).modele;
    const ids = Object.keys(m.racine.aretes);
    m = { ...m, racine: { ...m.racine, aretes: { ...m.racine.aretes, [ids[0]!]: { ...m.racine.aretes[ids[0]!]!, balise: "b1" } } } } as Modele;
    const f = creerFeuille(m, { numero: "A101", nom: "Plan" });
    if (!f.ok) throw new Error("feuille");
    const w = ajouterFenetre(f.modele, f.id, { scene: null, echelle: 50, coupe: "aucune", x: 40, y: 30 });
    if (!w.ok) throw new Error("fenêtre");
    return { m: w.modele, f: f.id, w: w.id };
  };
  const traits = (m: Modele, f: Id) => composerFeuille(m, m.annotations!.feuilles![f]!, L).primitives.filter((p) => p.genre === "trait" && p.balise === "b1");

  it("balise cachée et plume par balise dans la fenêtre seule ; la scène et le modèle restent inchangés ; porté par le delta", () => {
    const { m, f, w } = base();
    expect(traits(m, f).length).toBeGreaterThan(0);
    const c = modifierFenetre(m, f, w, { remplacements: { cachees: ["b1"] } });
    if (!c.ok) throw new Error(c.erreur);
    expect(traits(c.modele, f)).toHaveLength(0);
    expect(c.modele.racine).toEqual(m.racine);
    const p = modifierFenetre(m, f, w, { remplacements: { plumes: [{ balise: "b1", plume: 0.7 }] } });
    if (!p.ok) throw new Error(p.erreur);
    expect(traits(p.modele, f).every((t) => t.genre === "trait" && t.epaisseur === 0.7)).toBe(true);
    expect(lireModelePlanche(JSON.parse(JSON.stringify(p.modele)))?.annotations?.feuilles?.[f]?.fenetres[0]?.remplacements).toEqual({ plumes: [{ balise: "b1", plume: 0.7 }] });
    const retour = effacerRemplacements(p.modele, f, w);
    if (!retour.ok) throw new Error(retour.erreur);
    expect(traits(retour.modele, f).every((t) => t.genre === "trait" && t.epaisseur !== 0.7)).toBe(true);
  });

  it("balise inconnue, plume hors bornes ou poché inconnu : refusés", () => {
    const { m, f, w } = base();
    expect(modifierFenetre(m, f, w, { remplacements: { cachees: ["zz"] } })).toEqual({ ok: false, erreur: "remplacements" });
    expect(modifierFenetre(m, f, w, { remplacements: { plumes: [{ balise: "b1", plume: 5 }] } })).toEqual({ ok: false, erreur: "remplacements" });
    expect(modifierFenetre(m, f, w, { remplacements: { poche: "bleu" } as never })).toEqual({ ok: false, erreur: "remplacements" });
  });
});
