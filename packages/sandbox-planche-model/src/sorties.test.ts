/**
 * Sorties des feuilles (C2, volet D, D2b : D7-F11-206, -213, -162, -184) : couleurs de sortie, table de plumes de
 * l'agence, demi-teinte par fenêtre, styles « Plan de permis » et « Croquis ».
 */
import { describe, expect, it } from "vitest";
import { gabaritDeLaPlanche, lireGabarit, modeleDepuisGabarit } from "./balises-l4.js";
import { lireModelePlanche } from "./delta.js";
import { ajouterFenetre, composerFeuille, creerFeuille, modifierFenetre, modifierFeuille, pdfFeuilles, svgFeuille, type PrimitiveFeuille } from "./feuilles.js";
import { type Id, type Modele, ajouterRectangle, modeleVide, modifierAnnotations, pousserTirer } from "./geometrie-libre.js";
import { CROQUIS, DEMI_TEINTE, type LignePlume, PERMIS_DEFAUT, estSortieFeuille, estTablePlumes, luminance, reglerTablePlumes, rendreBalise, rvbDe, tracerCroquis } from "./sorties.js";
import { v3 } from "./vecteur.js";

const L = { projet: "Projet", phase: "Phase", titre: "Titre", date: "Date", numero: "N°", indice: "Indice", echelles: "Échelles", vueDessus: "Vue de dessus" };
type Trait = Extract<PrimitiveFeuille, { genre: "trait" }>;

/** Boîte de 4 × 3 × 2 m : arêtes du bas balisées « Existant » (rouge), les autres « Murs » (bleu). */
function feuille(): { m: Modele; id: Id } {
  const sol = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
  const f0 = Object.keys(sol.racine.faces)[0] as Id;
  let m = pousserTirer(sol, f0, sol.racine.faces[f0]!.normale.z > 0 ? 2 : -2).modele;
  m = modifierAnnotations(m, (a) => {
    a.balises["b1"] = { id: "b1", nom: "Murs", couleur: "#2f6fd6", visible: true };
    a.balises["b2"] = { id: "b2", nom: "Existant", couleur: "#b3261e", visible: true };
  }).modele;
  m = { ...m, racine: { ...m.racine, aretes: Object.fromEntries(Object.entries(m.racine.aretes).map(([k, a], i) => [k, { ...a, balise: i % 2 ? "b2" : "b1" }])) } } as Modele;
  const f = creerFeuille(m, { numero: "A101", nom: "Plan" });
  if (!f.ok) throw new Error("feuille");
  const w = ajouterFenetre(f.modele, f.id, { scene: null, echelle: 50, coupe: "aucune", x: 40, y: 30 });
  if (!w.ok) throw new Error("fenêtre");
  return { m: w.modele, id: f.id };
}
const composer = (m: Modele, id: Id) => composerFeuille(m, m.annotations!.feuilles![id]!, L);
const traits = (m: Modele, id: Id, balise?: string) => composer(m, id).primitives.filter((p): p is Trait => p.genre === "trait" && (balise === undefined || p.balise === balise));
const regler = (m: Modele, id: Id, sortie: NonNullable<Parameters<typeof modifierFeuille>[2]["sortie"]>) => {
  const r = modifierFeuille(m, id, { sortie });
  if (!r.ok) throw new Error(r.erreur);
  return r.modele;
};

describe("Couleurs de sortie", () => {
  it("d'origine : tout en noir, épaisseurs inchangées ; couleur : traits balisés à la couleur de leur balise", () => {
    const { m, id } = feuille();
    const avant = traits(m, id);
    expect(avant.length).toBeGreaterThan(0);
    expect(avant.every((t) => t.couleur === undefined && t.trace === undefined)).toBe(true);
    const c = regler(m, id, { couleurs: "couleur" });
    expect(traits(c, id, "b2").every((t) => t.couleur?.join() === rvbDe("#b3261e")!.join())).toBe(true);
    expect(svgFeuille(composer(c, id))).toContain('stroke="rgb(179,38,30)"');
    const pdf = new TextDecoder("latin1").decode(pdfFeuilles([composer(c, id)], "t"));
    expect(pdf).toContain("0.702 0.149 0.1176 RG");
    // Le cadre et le cartouche restent noirs.
    expect(composer(c, id).primitives.filter((p) => p.calque === "habillage" && p.genre === "trait").every((p) => (p as Trait).couleur === undefined)).toBe(true);
  });

  it("niveaux de gris : luminance sans table, gris de la table sinon ; noir et blanc : plume de la table, noir", () => {
    const { m, id } = feuille();
    const g = regler(m, id, { couleurs: "gris" });
    const l = luminance(rvbDe("#b3261e")!);
    expect(traits(g, id, "b2")[0]!.couleur).toEqual([l, l, l]);
    const t = reglerTablePlumes(g, [{ couleur: "#B3261E", plume: 0.7, gris: 50 }]);
    if (!t.ok) throw new Error(t.erreur);
    const avecTable = traits(t.modele, id, "b2");
    expect(avecTable.every((x) => x.couleur?.join() === "0.5,0.5,0.5" && x.epaisseur === 0.7)).toBe(true);
    // Une couleur sans ligne garde sa luminance et ses épaisseurs.
    expect(traits(t.modele, id, "b1").every((x) => x.epaisseur !== 0.7)).toBe(true);
    const nb = regler(t.modele, id, { couleurs: "noir-blanc" });
    expect(traits(nb, id, "b2").every((x) => x.couleur === undefined && x.epaisseur === 0.7)).toBe(true);
    expect(rendreBalise("#b3261e", "gris", { couleur: "#b3261e", gris: 100 })).toEqual({ couleur: null, plume: null });
  });

  it("table de plumes : validée, une couleur une fois, un pas, portée par le delta et le gabarit d'agence", () => {
    const { m } = feuille();
    const ligne: LignePlume = { couleur: "#2f6fd6", plume: 0.35, gris: 70 };
    expect(reglerTablePlumes(m, [{ ...ligne, couleur: "bleu" }])).toEqual({ ok: false, erreur: "couleur" });
    expect(reglerTablePlumes(m, [{ ...ligne, plume: 4 }])).toEqual({ ok: false, erreur: "plume" });
    expect(reglerTablePlumes(m, [{ ...ligne, gris: 120 }])).toEqual({ ok: false, erreur: "gris" });
    expect(reglerTablePlumes(m, [ligne, { ...ligne, couleur: "#2F6FD6" }])).toEqual({ ok: false, erreur: "doublon" });
    expect(estTablePlumes([{ ...ligne, autre: 1 }])).toBe(false);
    const r = reglerTablePlumes(m, [ligne]);
    if (!r.ok) throw new Error(r.erreur);
    expect(r.modele.annotations!.reglages!.plumesAgence).toEqual([ligne]);
    const vide = reglerTablePlumes(r.modele, []);
    expect(vide.ok && vide.modele.annotations!.reglages!.plumesAgence).toBeUndefined();
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(r.modele)));
    expect(relu?.annotations?.reglages?.plumesAgence).toEqual([ligne]);
    const g = gabaritDeLaPlanche(r.modele, "Agence", "Charte 2026");
    expect(g.plumes).toEqual([ligne]);
    const lu = lireGabarit(JSON.stringify(g));
    if (!lu.ok) throw new Error(lu.erreur);
    expect(modeleDepuisGabarit(lu.gabarit, { nom: "g.json", texte: JSON.stringify(g) }).annotations!.reglages!.plumesAgence).toEqual([ligne]);
    expect(lireGabarit(JSON.stringify({ ...g, plumes: [{ couleur: "#zzzzzz", gris: 0 }] })).ok).toBe(false);
  });
});

describe("Demi-teinte par fenêtre", () => {
  it("balise choisie en gris 40 % et trait de 0,25 mm, les autres inchangées ; balise inconnue refusée", () => {
    const { m, id } = feuille();
    const r = modifierFenetre(m, id, "v1", { demiTeinte: ["b2"] });
    if (!r.ok) throw new Error(r.erreur);
    const c = regler(r.modele, id, { couleurs: "couleur" });
    expect(traits(c, id, "b2").every((t) => t.couleur?.join() === "0.6,0.6,0.6" && t.epaisseur === DEMI_TEINTE.epaisseur)).toBe(true);
    expect(traits(c, id, "b1").every((t) => t.couleur?.join() === rvbDe("#2f6fd6")!.join())).toBe(true);
    expect(modifierFenetre(m, id, "v1", { demiTeinte: ["b9"] })).toEqual({ ok: false, erreur: "demi-teinte" });
    expect(modifierFenetre(m, id, "v1", { demiTeinte: ["b1", "b1"] })).toEqual({ ok: false, erreur: "demi-teinte" });
    // La scène et le modèle sont inchangés : seule la fenêtre porte le réglage.
    expect(r.modele.racine).toEqual(m.racine);
  });
});

describe("Styles de sortie", () => {
  it("Plan de permis : coupé à 0,7 mm et textes de 5 et 3,5 mm (réglages modifiables) ; l'échelle ne change pas", () => {
    const { m, id } = feuille();
    const p = regler(m, id, { style: "permis" });
    const c = composer(p, id);
    expect(c.echelles).toEqual([50]);
    const titre = c.primitives.find((q) => q.genre === "texte" && q.gras && q.texte.startsWith("1 —")) as { taille: number };
    expect(titre.taille).toBe(PERMIS_DEFAUT.titres);
    const r = regler(m, id, { style: "permis", permis: { coupe: 1, titres: 7, cotes: 5 } });
    const t2 = composer(r, id).primitives.find((q) => q.genre === "texte" && q.gras && q.texte.startsWith("1 —")) as { taille: number };
    expect(t2.taille).toBe(7);
    expect(modifierFeuille(m, id, { sortie: { style: "permis", permis: { coupe: 1, titres: 4.2, cotes: 5 } } })).toEqual({ ok: false, erreur: "sortie" });
    expect(estSortieFeuille({ style: "aquarelle" })).toBe(false);
  });

  it("Croquis : traits tremblés aux extrémités exactes, déterministes ; cotes et habillage droits", () => {
    const a = { x: 10, y: 10 };
    const b = { x: 70, y: 10 };
    const t = tracerCroquis(a, b);
    expect(t[0]).toEqual(a);
    expect(t[t.length - 1]).toEqual(b);
    expect(t.length).toBe(11);
    expect(t.every((q) => Math.abs(q.y - 10) <= CROQUIS.amplitude)).toBe(true);
    expect(t.some((q) => Math.abs(q.y - 10) > 0.01)).toBe(true);
    expect(tracerCroquis(a, b)).toEqual(t);
    const { m, id } = feuille();
    const c = composer(regler(m, id, { style: "croquis" }), id);
    const dessin = c.primitives.filter((p): p is Trait => p.genre === "trait" && p.classe === "vu");
    expect(dessin.length).toBeGreaterThan(0);
    expect(dessin.every((p) => p.trace && p.trace[0] === p.a)).toBe(true);
    expect(c.primitives.filter((p): p is Trait => p.genre === "trait" && (p.classe === "cote" || p.calque === "habillage")).every((p) => !p.trace)).toBe(true);
    expect(svgFeuille(c)).toContain("<polyline");
    const pdf = new TextDecoder("latin1").decode(pdfFeuilles([c], "t"));
    expect(pdf).toMatch(/ m( [0-9.-]+ [0-9.-]+ l){3,} S/);
  });
});
