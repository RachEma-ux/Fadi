/** Extension plomada, M3 : murs depuis un DXF vectoriel (lecture, paires, baies, bouts, borne, durée, pose). */
import { describe, expect, it } from "vitest";
import { modeleVide } from "./geometrie-libre.js";
import { detecterMursDxf, lireDxfMurs, MAX_ENTITES_DXF_MURS, poserPropositionDxf, propositionAvecEpaisseur, resumeCalquesDxf, type LectureDxfMurs, type ReglagesDxfMurs } from "./murs-dxf.js";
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
  if (!r?.ok) throw new Error(r?.raison ?? "annulé");
  return r.lecture;
};
const R: ReglagesDxfMurs = { epaisseurMin: 0.08, epaisseurMax: 0.5, ecartMax: 0.005, longueurMin: 0.5, largeurBaieMax: 3 };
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

describe("M3-r1 · lecture", () => {
  it("fichier tronqué (sans EOF) : refusé avec son motif", () => {
    expect(lireDxfMurs(dxf([ligne([0, 0, 5, 0])]).replace("\n0\nEOF", ""))).toEqual({ ok: false, raison: "tronque" });
  });
  it("coordonnée vide : jamais lue 0 ; l'entité est ignorée et comptée", () => {
    const l = lire(dxf([ligne([0, 0, 5, 0]), "0\nLINE\n8\nMUR\n10\n\n20\n0\n11\n5\n21\n0.2"]));
    expect(l.segments).toHaveLength(1);
    expect(l.ecartees.incompletes).toBe(1);
  });
  it("espace papier (67) et entités invisibles (60) : exclues et comptées", () => {
    const l = lire(dxf([ligne([0, 0, 5, 0]), "0\nLINE\n8\nMUR\n67\n1\n10\n0\n20\n0\n11\n5\n21\n0", "0\nLINE\n8\nMUR\n60\n1\n10\n0\n20\n0\n11\n5\n21\n0"]));
    expect(l.segments).toHaveLength(1);
    expect(l.ecartees).toMatchObject({ papier: 1, invisibles: 1 });
  });
  it("extrusion (0, 0, −1) : polyligne et arc remis en miroir ; autre extrusion ignorée et comptée", () => {
    const poly = (z: string) => `0\nLWPOLYLINE\n8\nMUR\n90\n2\n70\n0\n10\n1\n20\n2\n10\n3\n20\n2\n210\n0\n220\n0\n230\n${z}`;
    const l = lire(dxf([poly("-1"), poly("0.7071"), "0\nARC\n8\nPORTE\n10\n1\n20\n0\n40\n1\n50\n0\n51\n90\n230\n-1"]));
    expect(l.segments).toEqual([{ a: { x: -1, y: 2 }, b: { x: -3, y: 2 }, calque: "MUR" }]);
    expect(l.ecartees.horsPlan).toBe(1);
    expect(l.arcs[0]!.centre).toEqual({ x: -1, y: 0 });
    expect(l.arcs[0]!.angles![0]).toBeCloseTo(Math.PI / 2, 9);
    expect(l.arcs[0]!.angles![1]).toBeCloseTo(Math.PI, 9);
  });
  it("lecture linéaire : une polyligne de 160 000 sommets est lue vite ; au-delà de la borne, refus", () => {
    const n = 160_000;
    const sommets = Array.from({ length: n }, (_, k) => `10\n${k}\n20\n${k % 2}`).join("\n");
    const t0 = performance.now();
    const l = lire(dxf([`0\nLWPOLYLINE\n8\nMUR\n90\n${n}\n70\n0\n${sommets}`]));
    expect(performance.now() - t0).toBeLessThan(2000);
    expect(l.segments).toHaveLength(n - 1);
    expect(lireDxfMurs(dxf([`0\nLWPOLYLINE\n8\nMUR\n70\n0\n${Array.from({ length: 400_001 }, (_, k) => `10\n${k}\n20\n0`).join("\n")}`]))).toEqual({ ok: false, raison: "trop" });
  });
  it("lecture annulée : rien n'est rendu", () => {
    expect(lireDxfMurs(dxf([ligne([0, 0, 5, 0])]), () => true)).toBeNull();
  });
});

describe("M3-r1 · recherche", () => {
  it("largeur maximale d'une baie : au-delà, deux murs séparés", () => {
    const l = lire(dxf(murAvecVide(2, 14).map((x) => x.replace("\n10\n10\n", "\n10\n16\n"))));
    const deux = detecter(l, ["MUR"], { ...R, largeurBaieMax: 3 });
    expect(deux).toHaveLength(2);
    expect(detecter(l, ["MUR"], { ...R, largeurBaieMax: 13 })).toHaveLength(1);
    expect(detecterMursDxf(l, ["MUR"], 1, { ...R, largeurBaieMax: NaN })).toEqual({ ok: false, erreur: "reglage" });
  });
  it("un trumeau plus court que la longueur cherchée reste, entre deux baies du même mur", () => {
    const faces = (y: number) => [ligne([0, y, 2, y]), ligne([3, y, 3.3, y]), ligne([4.3, y, 8, y])];
    const [p, ...reste] = detecter(lire(dxf([...faces(0), ...faces(0.2)])), ["MUR"]);
    expect(reste).toEqual([]);
    expect(p!.longueur).toBeCloseTo(8, 6);
    expect(p!.baies.map((b) => [b.distance, b.largeur].map((x) => Math.round(x * 1000) / 1000))).toEqual([[2, 1], [3.3, 1]]);
  });
  it("fenêtre dessinée avec ses traits d'appui et son vitrage : une baie, aucun faux mur", () => {
    const fenetre = [...murAvecVide(4, 5.2), ligne([4, 0, 5.2, 0], "FENETRE"), ligne([4, 0.2, 5.2, 0.2], "FENETRE"), ligne([4, 0.1, 5.2, 0.1], "FENETRE")];
    for (const eMin of [0.08, 0.12]) {
      const p = detecter(lire(dxf(fenetre)), ["MUR", "FENETRE"], { ...R, epaisseurMin: eMin });
      expect(p).toHaveLength(1);
      expect(p[0]!.epaisseur).toBe(0.2);
      expect(p[0]!.baies.map((b) => b.genre)).toEqual(["fenetre"]);
      expect(p[0]!.baies[0]!.largeur).toBeCloseTo(1.2, 6);
    }
  });
  it("mur à trois traits : les épaisseurs possibles sont proposées, rien n'est tranché seul", () => {
    const [p] = detecter(lire(dxf([ligne([0, 0, 6, 0]), ligne([0, 0.2, 6, 0.2]), ligne([0, 0.3, 6, 0.3])])), ["MUR"]);
    expect(p!.epaisseurs?.map((x) => x.epaisseur)).toEqual([0.1, 0.2, 0.3]);
    const q = { hauteur: 2.5, baie: null, altitude: 0, niveau: null };
    expect(poserPropositionDxf(modeleVide(), p!, q)).toEqual({ ok: false, erreur: "epaisseur" });
    const choix = p!.epaisseurs!.find((x) => x.epaisseur === 0.3)!;
    const r = poserPropositionDxf(modeleVide(), p!, { ...q, epaisseur: choix });
    if (!r.ok) throw new Error(r.erreur);
    const w = r.modele.annotations!.murs![r.mur]!;
    expect(w.epaisseur).toBe(0.3);
    expect(w.axe[0]!.y).toBeCloseTo(0.15, 6);
    // Ce qui est montré est ce qui est posé.
    const montre = propositionAvecEpaisseur(p!, choix);
    expect(montre.epaisseur).toBe(w.epaisseur);
    expect(montre.a.y).toBeCloseTo(w.axe[0]!.y, 9);
    expect(propositionAvecEpaisseur(p!, undefined)).toBe(p);
  });
  it("sens de la porte lu dans l'arc ; un cercle ne qualifie pas une porte", () => {
    const [p] = detecter(lire(dxf([...murAvecVide(4, 5), arc(4, 0.2, 0.9)])));
    expect(p!.baies[0]).toMatchObject({ genre: "porte", sens: { cote: "gauche", main: "gauche" } });
    // Charnière sur l'autre tableau, battant vers le bas : poussée à droite, main gauche.
    const bas = "0\nARC\n8\nPORTE\n10\n5\n20\n0\n40\n0.9\n50\n180\n51\n270";
    expect(detecter(lire(dxf([...murAvecVide(4, 5), bas])))[0]!.baies[0]).toMatchObject({ genre: "porte", sens: { cote: "droite", main: "gauche" } });
    const cercle = "0\nCIRCLE\n8\nPORTE\n10\n4\n20\n0.2\n40\n0.9";
    expect(detecter(lire(dxf([...murAvecVide(4, 5), cercle])))[0]!.baies.map((b) => b.genre)).toEqual(["non-qualifiee"]);
    const d = detecterMursDxf(lire(dxf([...murAvecVide(4, 5), arc(4, 0.2, 0.9)])), ["MUR", "PORTE"], 1, R);
    expect(d.ok && d.arcsPortes).toBe(1);
  });
  it("autour de 180° : deux tronçons tracés en sens opposés, à moins d'un degré, forment un mur", () => {
    const p = detecter(lire(dxf([ligne([0, 0, 4, 0.001]), ligne([0, 0.2, 4, 0.201]), ligne([9, -0.002, 5, 0.001]), ligne([9, 0.198, 5, 0.201])])), ["MUR"]);
    expect(p).toHaveLength(1);
    expect(p[0]!.baies).toHaveLength(1);
  });
  it("autour de 180° : un défaut d'arrondi, dans un sens ou dans l'autre, sur le premier, le dernier ou le tronçon du milieu", () => {
    const e = 1e-7;
    const faces = (x0: number, x1: number, pente: number) => [0, 0.2].map((y) => ligne([x0, y, x1, y + pente]));
    for (const [g, m, d] of [[-e, 0, 0], [e, 0, 0], [0, 0, -e], [0, 0, e], [0, -e, 0], [0, e, 0], [-e, 0, -e], [-e, -e, 0]] as const) {
      const p = detecter(lire(dxf([...faces(0, 4, g), ...faces(5, 9, m), ...faces(10, 14, d)])), ["MUR"]);
      expect(p, `${g} ${m} ${d}`).toHaveLength(1);
      expect(p[0]!.longueur).toBeCloseTo(14, 6);
      expect(p[0]!.baies.map((b) => Math.round(b.largeur * 1000) / 1000)).toEqual([1, 1]);
    }
  });
  it("mur rond fermé en fines facettes : la recherche se termine, et les murs droits du même calque sortent", () => {
    for (const n of [400, 3000]) {
      const cercle = (rayon: number) =>
        Array.from({ length: n }, (_, k) => {
          const [a, b] = [(2 * Math.PI * k) / n, (2 * Math.PI * (k + 1)) / n];
          return ligne([30 + rayon * Math.cos(a), 30 + rayon * Math.sin(a), 30 + rayon * Math.cos(b), 30 + rayon * Math.sin(b)]);
        });
      const droits = [ligne([0, 0, 6, 0]), ligne([0, 0.2, 6, 0.2]), ligne([0, 5, 0, 9]), ligne([0.2, 5, 0.2, 9])];
      const debut = performance.now();
      const p = detecter(lire(dxf([...cercle(10), ...cercle(10.2), ...droits])), ["MUR"]);
      expect(performance.now() - debut, `${n} facettes`).toBeLessThan(5_000);
      expect(p.filter((m) => Math.abs(m.longueur - 6) < 1e-6)).toHaveLength(1);
      expect(p.filter((m) => Math.abs(m.longueur - 4) < 1e-6)).toHaveLength(1);
    }
  }, 30_000);
  it("loin de l'origine : mêmes murs, mêmes cotes", () => {
    const X = 2_600_000;
    const Y = 1_200_000;
    const deplace = murAvecVide(4, 5).map((x) => x.replace(/\n10\n([\d.]+)\n20\n([\d.]+)\n11\n([\d.]+)\n21\n([\d.]+)/, (_, a, b, c, d) => `\n10\n${+a + X}\n20\n${+b + Y}\n11\n${+c + X}\n21\n${+d + Y}`));
    const [p] = detecter(lire(dxf([...deplace, arc(4 + X, 0.2 + Y, 0.9)])));
    expect(p!.epaisseur).toBe(0.2);
    expect(p!.a.x - X).toBeCloseTo(0, 6);
    expect(p!.a.y - Y).toBeCloseTo(0.1, 6);
    expect(p!.baies[0]!.distance).toBeCloseTo(4, 6);
  });
});

describe("M3-r1 · pose", () => {
  it("allège demandée seulement s'il y a une fenêtre ; une porte refusée n'empêche pas le mur", () => {
    const [p] = detecter(lire(dxf([...murAvecVide(4, 5), arc(4, 0.2, 0.9)])));
    const r = poserPropositionDxf(modeleVide(), p!, { hauteur: 2.5, baie: { hauteur: 2.8, allege: null }, altitude: 0, niveau: null });
    if (!r.ok) throw new Error(r.erreur);
    expect(r.refusees).toEqual([{ genre: "porte", erreur: "trop-haute" }]);
    expect(r.modele.annotations!.murs![r.mur]).toBeDefined();
    const [f] = detecter(lire(dxf([...murAvecVide(4, 5), ligne([4, 0.08, 5, 0.08], "FENETRE"), ligne([4, 0.12, 5, 0.12], "FENETRE")])));
    expect(poserPropositionDxf(modeleVide(), f!, { hauteur: 2.5, baie: { hauteur: 1.2, allege: null }, altitude: 0, niveau: null })).toEqual({ ok: false, erreur: "allege" });
  });
});
