/** Proposer échelle et format, lot D1d (C2, volet D : D7-F11-063, -149). */
import { describe, expect, it } from "vitest";
import { lireModelePlanche } from "./delta.js";
import { ajouterFenetre, composerFeuille, creerFeuille, delierFenetre, dimensionsFeuille, effacerRemplacements, longueurRouleau, modifierFeuille, svgFeuille, lierFenetres, modifierFenetre, supprimerFenetre } from "./feuilles.js";
import { type Id, type Modele, ajouterRectangle, modeleVide, modifierAnnotations } from "./geometrie-libre.js";
import { positionDansLaZone, proposerEchelleFormat, zoneDessin } from "./proposition-echelle.js";
import { v3 } from "./vecteur.js";

const L = { projet: "Projet", phase: "Phase", titre: "Titre", date: "Date", numero: "N°", indice: "Indice", echelles: "Échelles", vueDessus: "Vue de dessus" };

function composer(lx: number, ly: number) {
  const m0 = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(lx, 0, 0), v3(0, ly, 0)).modele;
  const f = creerFeuille(m0, { numero: "A101", nom: "Plan" });
  if (!f.ok) throw new Error("feuille");
  const w = ajouterFenetre(f.modele, f.id, { scene: null, echelle: 100, coupe: "aucune", x: 40, y: 30 });
  if (!w.ok) throw new Error("fenêtre");
  return { c: composerFeuille(w.modele, w.modele.annotations!.feuilles![f.id]!, L), id: w.id, m: w.modele, f: f.id };
}

describe("Position ramenée dans la zone de dessin (proposition appliquée)", () => {
  it("garde la fenêtre si elle tient, la pousse vers l'intérieur sinon, la pose à l'origine si elle est plus grande", () => {
    // A3 paysage : zone de 390 mm de large à partir de la reliure (20 mm), jusqu'au cadre à 410 mm.
    expect(positionDansLaZone({ format: 3, sens: "paysage" }, 40, 30, 200, 100)).toEqual({ x: 40, y: 30 });
    expect(positionDansLaZone({ format: 3, sens: "paysage" }, 40, 30, 380, 100)).toEqual({ x: 30, y: 30 });
    expect(positionDansLaZone({ format: 3, sens: "paysage" }, 40, 30, 500, 100)).toEqual({ x: 20, y: 30 });
  });
});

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

describe("Formats allongés, rouleau, zones et repères", () => {
  it("allongés ISO 5457 : A3×3 = 420 × 891 mm ; combinaison non permise refusée", () => {
    expect(dimensionsFeuille({ format: 3, sens: "portrait", allonge: 3 })).toEqual({ largeur: 420, hauteur: 891 });
    expect(dimensionsFeuille({ format: 2, sens: "paysage", allonge: 4 })).toEqual({ largeur: 1680, hauteur: 594 });
    const { m, f } = (() => { const r = composer(4, 3); return { m: r.m, f: r.f }; })();
    expect(modifierFeuille(m, f, { format: 0, allonge: 3 })).toEqual({ ok: false, erreur: "allonge" });
    const ok = modifierFeuille(m, f, { format: 3, allonge: 3 });
    if (!ok.ok) throw new Error(ok.erreur);
    expect(composerFeuille(ok.modele, ok.modele.annotations!.feuilles![f]!, L).largeur).toBe(891);
    expect(lireModelePlanche(JSON.parse(JSON.stringify(ok.modele)))?.annotations?.feuilles?.[f]?.allonge).toBe(3);
    // Revenir au format A retire l'allonge (aucune clé laissée à `undefined`).
    const retour = modifierFeuille(ok.modele, f, { format: 3, allonge: undefined });
    if (!retour.ok) throw new Error(retour.erreur);
    expect("allonge" in retour.modele.annotations!.feuilles![f]!).toBe(false);
  });

  it("rouleau : largeur choisie, longueur calculée d'après les fenêtres, bornée", () => {
    const { m, f } = composer(12, 8);
    const r = modifierFeuille(m, f, { rouleau: 594 });
    if (!r.ok) throw new Error(r.erreur);
    const feuille = r.modele.annotations!.feuilles![f]!;
    const L1 = longueurRouleau(r.modele, feuille);
    // Fenêtre à x = 40 mm, 120 mm de large au 1:100 : 170 mm suffiraient ; la longueur ne descend pas sous la largeur.
    expect(L1).toBe(594);
    const c = composerFeuille(r.modele, feuille, L);
    expect([c.largeur, c.hauteur]).toEqual([L1, 594]);
    const loin = modifierFenetre(r.modele, f, feuille.fenetres[0]!.id, { x: 2000 });
    if (!loin.ok) throw new Error(loin.erreur);
    expect(longueurRouleau(loin.modele, loin.modele.annotations!.feuilles![f]!)).toBe(2130);
    expect(modifierFeuille(m, f, { rouleau: 700 as 594 })).toEqual({ ok: false, erreur: "rouleau" });
  });

  it("zones et repères : centrage, repérage 1…n / A…, pliage A4 ; une fenêtre dans la zone de texte est signalée", () => {
    const { m, f } = composer(4, 3);
    const r = modifierFeuille(m, f, { reperes: true });
    if (!r.ok) throw new Error(r.erreur);
    const feuille = r.modele.annotations!.feuilles![f]!;
    const c = composerFeuille(r.modele, feuille, L);
    expect(c.zones?.texte.largeur).toBe(180);
    const textes = c.primitives.filter((p) => p.genre === "texte").map((p) => (p as { texte: string }).texte);
    expect(textes).toEqual(expect.arrayContaining(["1", "8", "A", "F"]));
    expect(c.primitives.filter((p) => p.genre === "trait" && p.epaisseur === 0.7)).toHaveLength(4);
    expect(svgFeuille(c, { zones: true })).toContain('data-zone-feuille="texte"');
    expect(c.fenetres[0]!.depasse).toBe(false);
    const dansTexte = modifierFenetre(r.modele, f, feuille.fenetres[0]!.id, { x: 300 });
    if (!dansTexte.ok) throw new Error(dansTexte.erreur);
    expect(composerFeuille(dansTexte.modele, dansTexte.modele.annotations!.feuilles![f]!, L).fenetres[0]!.depasse).toBe(true);
    // Sans repères, la même position n'est pas signalée (cadre seul).
    const sans = modifierFeuille(dansTexte.modele, f, { reperes: false });
    if (!sans.ok) throw new Error(sans.erreur);
    expect(composerFeuille(sans.modele, sans.modele.annotations!.feuilles![f]!, L).fenetres[0]!.depasse).toBe(false);
  });
});
