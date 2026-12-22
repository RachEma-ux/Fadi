/** Extension plomada, M3 : murs depuis un DXF vectoriel (lecture, paires, baies, bouts, borne, durée, pose). */
import { describe, expect, it } from "vitest";
import { modeleVide } from "./geometrie-libre.js";
import { detecterMursDxf, lireDxfMurs, MAX_ENTITES_DXF_MURS, poserPropositionDxf, resumeCalquesDxf, type LectureDxfMurs, type ReglagesDxfMurs } from "./murs-dxf.js";
import { estMur } from "./murs.js";

type Ligne = readonly [number, number, number, number];
const ligne = ([x1, y1, x2, y2]: Ligne, calque = "MUR") => `0\nLINE\n8\n${calque}\n10\n${x1}\n20\n${y1}\n11\n${x2}\n21\n${y2}`;
const arc = (x: number, y: number, r: number, calque = "PORTE") => `0\nARC\n8\n${calque}\n10\n${x}\n20\n${y}\n40\n${r}\n50\n0\n51\n90`;
const dxf = (entites: readonly string[], insunits: number | null = 6) =>
  [
    ...(insunits === null ? [] : ["0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n" + insunits + "\n0\nENDSEC"]),
    "0\nSECTION\n2\nENTITIES",
    ...entites,
    "0\nENDSEC\n0\nEOF",
  ].join("\n");
const lire = (texte: string): LectureDxfMurs => {
  const r = lireDxfMurs(texte);
  if (!r.ok) throw new Error(r.raison);
  return r.lecture;
};
const R: ReglagesDxfMurs = { epaisseurMin: 0.08, epaisseurMax: 0.5, ecartMax: 0.005, longueurMin: 0.5 };
const detecter = (l: LectureDxfMurs, calques = ["MUR", "PORTE", "FENETRE"], r = R) => {
  const d = detecterMursDxf(l, calques, 1, r);
  if (!d.ok) throw new Error(d.erreur);
  return d.propositions;
};
const proche = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  expect(a.x).toBeCloseTo(b.x, 6);
  expect(a.y).toBeCloseTo(b.y, 6);
};
/** Mur horizontal de y = 0 à y = 0,2, faces interrompues sur [g0, g1]. */
const murAvecVide = (g0: number, g1: number): string[] => [ligne([0, 0, g0, 0]), ligne([g1, 0, 10, 0]), ligne([0, 0.2, g0, 0.2]), ligne([g1, 0.2, 10, 0.2])];

describe("lecture d'un DXF", () => {
  it("unité de $INSUNITS, calques et entités par genre ; textes, blocs, segments courbes comptés et ignorés", () => {
    const poly = "0\nLWPOLYLINE\n8\nMUR\n90\n3\n70\n0\n10\n0\n20\n0\n10\n1\n20\n0\n42\n0.5\n10\n2\n20\n1";
    const l = lire(dxf([ligne([0, 0, 1, 0]), poly, "0\nTEXT\n8\nTEXTE\n10\n0\n20\n0\n1\nCuisine", "0\nINSERT\n8\nMOBILIER\n2\nTABLE", arc(0, 0, 1)], 4));
    expect(l.unite).toBe("mm");
    expect(l.calques.map((c) => c.nom)).toEqual(["MOBILIER", "MUR", "PORTE", "TEXTE"]);
    expect(l.calques.find((c) => c.nom === "MUR")).toMatchObject({ segments: 2, arcs: 1 });
    expect(resumeCalquesDxf(l, ["MUR", "TEXTE", "MOBILIER", "PORTE"])).toEqual({ entites: 6, segments: 2, ignorees: { arcs: 2, textes: 1, blocs: 1, autres: 0 } });
    expect(resumeCalquesDxf(l, ["MUR"]).entites).toBe(3);
  });
  it("unité absente : non supposée ; la recherche la demande", () => {
    const l = lire(dxf([ligne([0, 0, 5, 0]), ligne([0, 0.2, 5, 0.2])], null));
    expect(l.unite).toBeNull();
    expect(detecterMursDxf(l, ["MUR"], NaN, R)).toEqual({ ok: false, erreur: "unite" });
    // Unité saisie : centimètres, le même dessin lu à 0,2 cm d'épaisseur n'est plus un mur.
    expect(detecterMursDxf(l, ["MUR"], 0.01, R)).toEqual({ ok: false, erreur: "aucun" });
  });
  it("refus lisibles : binaire, illisible, vide", () => {
    expect(lireDxfMurs("AutoCAD Binary DXF\r\n\u001a\u0000")).toEqual({ ok: false, raison: "binaire" });
    expect(lireDxfMurs("bonjour\nle monde\nni code\nni valeur")).toEqual({ ok: false, raison: "illisible" });
    expect(lireDxfMurs(dxf([]))).toEqual({ ok: false, raison: "vide" });
  });
});

describe("murs proposés", () => {
  it("une paire de lignes parallèles : un mur dans l'axe, épaisseur au mm, écart relevé", () => {
    const [p, ...reste] = detecter(lire(dxf([ligne([0, 0, 5, 0]), ligne([5, 0.2, 0, 0.2])])));
    expect(reste).toEqual([]);
    expect(p).toMatchObject({ id: "d1", epaisseur: 0.2, baies: [] });
    expect(p!.longueur).toBeCloseTo(5, 9);
    proche(p!.a, { x: 0, y: 0.1 });
    proche(p!.b, { x: 5, y: 0.1 });
  });
  it("hors de la plage d'épaisseur, trop court ou pas assez parallèle : aucun mur", () => {
    expect(detecterMursDxf(lire(dxf([ligne([0, 0, 5, 0]), ligne([0, 0.6, 5, 0.6])])), ["MUR"], 1, R)).toEqual({ ok: false, erreur: "aucun" });
    expect(detecterMursDxf(lire(dxf([ligne([0, 0, 0.4, 0]), ligne([0, 0.2, 0.4, 0.2])])), ["MUR"], 1, R)).toEqual({ ok: false, erreur: "aucun" });
    expect(detecterMursDxf(lire(dxf([ligne([0, 0, 5, 0]), ligne([0, 0.2, 5, 0.21])])), ["MUR"], 1, R)).toEqual({ ok: false, erreur: "aucun" });
  });
  it("seuls les calques cochés comptent ; aucun calque coché : refus", () => {
    const l = lire(dxf([ligne([0, 0, 5, 0]), ligne([0, 0.2, 5, 0.2], "COTE")]));
    expect(detecterMursDxf(l, ["MUR"], 1, R)).toEqual({ ok: false, erreur: "aucun" });
    expect(detecter(l, ["MUR", "COTE"])).toHaveLength(1);
    expect(detecterMursDxf(l, [], 1, R)).toEqual({ ok: false, erreur: "calques" });
  });
  it("réglages vides ou incohérents : refus, rien n'est supposé", () => {
    const l = lire(dxf([ligne([0, 0, 5, 0]), ligne([0, 0.2, 5, 0.2])]));
    expect(detecterMursDxf(l, ["MUR"], 1, { ...R, ecartMax: NaN })).toEqual({ ok: false, erreur: "reglage" });
    expect(detecterMursDxf(l, ["MUR"], 1, { ...R, epaisseurMin: 0.6 })).toEqual({ ok: false, erreur: "reglage" });
  });
  it("angle : chaque bout va jusqu'à l'axe de l'autre mur", () => {
    const p = detecter(lire(dxf([ligne([0, 0, 5, 0]), ligne([0, 0, 0, 4]), ligne([0.2, 0.2, 5, 0.2]), ligne([0.2, 0.2, 0.2, 4])])));
    expect(p).toHaveLength(2);
    const h = p.find((x) => Math.abs(x.a.y - x.b.y) < 1e-9)!;
    const v = p.find((x) => Math.abs(x.a.x - x.b.x) < 1e-9)!;
    proche(h.a, { x: 0.1, y: 0.1 });
    proche(h.b, { x: 5, y: 0.1 });
    proche(v.a, { x: 0.1, y: 0.1 });
    proche(v.b, { x: 0.1, y: 4 });
  });
  it("jonction en T : une face continue, un seul mur sans baie ; le mur qui arrive va jusqu'à l'axe", () => {
    const p = detecter(lire(dxf([ligne([0, 0, 10, 0]), ligne([0, 0.2, 4.9, 0.2]), ligne([5.1, 0.2, 10, 0.2]), ligne([4.9, 0.2, 4.9, 3]), ligne([5.1, 0.2, 5.1, 3])])));
    expect(p).toHaveLength(2);
    const h = p.find((x) => Math.abs(x.a.y - x.b.y) < 1e-9)!;
    expect(h.longueur).toBeCloseTo(10, 6);
    expect(h.baies).toEqual([]);
    const v = p.find((x) => Math.abs(x.a.x - x.b.x) < 1e-9)!;
    expect(Math.min(v.a.y, v.b.y)).toBeCloseTo(0.1, 6);
  });
  it("baies : porte qualifiée par un arc de battant, fenêtre par des traits de vitrage, non qualifiée sinon", () => {
    const porte = detecter(lire(dxf([...murAvecVide(4, 5), arc(4, 0.2, 0.9)])));
    expect(porte).toHaveLength(1);
    expect(porte[0]!.baies).toHaveLength(1);
    expect(porte[0]!.baies[0]!.genre).toBe("porte");
    expect(porte[0]!.baies[0]!.distance).toBeCloseTo(4, 6);
    expect(porte[0]!.baies[0]!.largeur).toBeCloseTo(1, 6);
    const fenetre = detecter(lire(dxf([...murAvecVide(4, 5), ligne([4, 0.08, 5, 0.08], "FENETRE"), ligne([4, 0.12, 5, 0.12], "FENETRE")])));
    expect(fenetre[0]!.baies.map((b) => b.genre)).toEqual(["fenetre"]);
    expect(detecter(lire(dxf(murAvecVide(4, 5))))[0]!.baies.map((b) => b.genre)).toEqual(["non-qualifiee"]);
    // L'arc d'un calque non coché ne qualifie rien.
    expect(detecter(lire(dxf([...murAvecVide(4, 5), arc(4, 0.2, 0.9)])), ["MUR"])[0]!.baies.map((b) => b.genre)).toEqual(["non-qualifiee"]);
  });
  it("croisement : un mur qui traverse l'interruption sépare les deux tronçons", () => {
    const p = detecter(lire(dxf([...murAvecVide(4.9, 5.1), ligne([4.9, -3, 4.9, 0]), ligne([5.1, -3, 5.1, 0]), ligne([4.9, 0.2, 4.9, 3]), ligne([5.1, 0.2, 5.1, 3])])));
    expect(p.filter((x) => Math.abs(x.a.y - x.b.y) < 1e-9)).toHaveLength(2);
    expect(p.every((x) => x.baies.length === 0)).toBe(true);
  });
});

describe("borne, durée et annulation", () => {
  /** n murs courts (2 lignes chacun), répartis en grille. */
  const grille = (n: number) => dxf(Array.from({ length: n }, (_, k) => {
    const x = (k % 100) * 3;
    const y = Math.floor(k / 100) * 30 + (k % 100) * 0.25;
    return `${ligne([x, y, x + 2, y])}\n${ligne([x, y + 0.2, x + 2, y + 0.2])}`;
  }));
  it(`${MAX_ENTITES_DXF_MURS} entités sur les calques cochés : traitées sans comparer tous les segments entre eux`, () => {
    const l = lire(grille(MAX_ENTITES_DXF_MURS / 2));
    expect(resumeCalquesDxf(l, ["MUR"]).entites).toBe(MAX_ENTITES_DXF_MURS);
    const t0 = performance.now();
    const p = detecter(l, ["MUR"]);
    const ms = performance.now() - t0;
    expect(p).toHaveLength(MAX_ENTITES_DXF_MURS / 2);
    // Essai de durée : bien en deçà du délai du calcul hors du fil principal (5 s), même sur une machine lente.
    expect(ms).toBeLessThan(3000);
  });
  it("même borne, murs alignés par rangées (interruptions à qualifier) : même essai de durée", () => {
    const alignes = dxf(Array.from({ length: MAX_ENTITES_DXF_MURS / 2 }, (_, k) => {
      const x = (k % 100) * 3;
      const y = Math.floor(k / 100) * 3;
      return `${ligne([x, y, x + 2, y])}\n${ligne([x, y + 0.2, x + 2, y + 0.2])}`;
    }));
    const l = lire(alignes);
    const t0 = performance.now();
    const p = detecter(l, ["MUR"]);
    const ms = performance.now() - t0;
    // Chaque rangée est un mur, ses 99 interruptions vides sont des baies non qualifiées.
    expect(p).toHaveLength(100);
    expect(p[0]!.baies).toHaveLength(99);
    expect(ms).toBeLessThan(3000);
  });
  it("au-delà de la borne : refus avec motif", () => {
    const l = lire(grille(MAX_ENTITES_DXF_MURS / 2) .replace("0\nENDSEC\n0\nEOF", `${ligne([0, 50, 1, 50])}\n0\nENDSEC\n0\nEOF`));
    expect(detecterMursDxf(l, ["MUR"], 1, R)).toEqual({ ok: false, erreur: "trop" });
  });
  it("annulation : le calcul s'arrête dès que la demande arrive", () => {
    expect(detecterMursDxf(lire(grille(100)), ["MUR"], 1, R, () => true)).toEqual({ ok: false, erreur: "annule" });
  });
});

describe("pose d'une proposition", () => {
  const [mur] = detecter(lire(dxf([...murAvecVide(4, 5), arc(4, 0.2, 0.9)])));
  it("mur posé dans l'axe, marqué « proposé depuis un DXF », avec sa porte", () => {
    const r = poserPropositionDxf(modeleVide(), mur!, { hauteur: 2.5, baie: { hauteur: 2.1, allege: 0 }, altitude: 0, niveau: null });
    if (!r.ok) throw new Error(r.erreur + (r.detail ?? ""));
    const w = r.modele.annotations!.murs![r.mur]!;
    expect(w.provenance).toBe("dxf");
    expect(estMur(r.mur, w)).toBe(true);
    expect(w.epaisseur).toBe(0.2);
    expect(w.baies?.map((b) => b.genre)).toEqual(["porte"]);
  });
  it("hauteur vide, ou baie sans ses cotes : refus, rien n'est posé", () => {
    expect(poserPropositionDxf(modeleVide(), mur!, { hauteur: NaN, baie: null, altitude: 0, niveau: null })).toEqual({ ok: false, erreur: "hauteur" });
    expect(poserPropositionDxf(modeleVide(), mur!, { hauteur: 2.5, baie: null, altitude: 0, niveau: null })).toEqual({ ok: false, erreur: "baie-saisie" });
  });
  it("une baie non qualifiée devient une ouverture", () => {
    const [p] = detecter(lire(dxf(murAvecVide(4, 5))));
    const r = poserPropositionDxf(modeleVide(), p!, { hauteur: 2.5, baie: { hauteur: 1.2, allege: 0.9 }, altitude: 0, niveau: null });
    if (!r.ok) throw new Error(r.erreur + (r.detail ?? ""));
    expect(r.modele.annotations!.murs![r.mur]!.baies?.map((b) => b.genre)).toEqual(["ouverture"]);
  });
});
