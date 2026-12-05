/** Famille F08, lot 2 : optimisation de la découpe (guillotine par bandes, trait de scie, fil). */
import { describe, expect, it } from "vitest";
import { definirPanneau, echelle, grouperVide, modeleVide, modifierAnnotations, numeroterPieces, transformer, type Id, type Modele } from "./geometrie-libre.js";
import { type MetadonneesPanneau, poserPanneau } from "./panneaux-bois.js";
import { listeDebitPanneaux } from "./debit-panneaux.js";
import { PIECES_DECOUPE_MAX, optimiserDecoupe, pagesPlansDecoupe, placerSurFormats, repartirLignes, type PieceDecoupe } from "./optimisation-decoupe.js";
import { v3 } from "./vecteur.js";

const R0 = { origine: v3(0, 0, 0), x: v3(1, 0, 0), y: v3(0, 1, 0), z: v3(0, 0, 1) };
function poser(m: Modele, nom: string, L: number, l: number, e: number, materiau: Id, plus: Partial<MetadonneesPanneau> = {}, dans?: Id): Modele {
  const r = poserPanneau(m, R0, { longueur: L, largeur: l, epaisseur: e }, { nom, materiau, ...(dans ? { dans } : {}) });
  if (!r.ok) throw new Error(r.erreur);
  return definirPanneau(r.modele, r.definition, { ...r.modele.definitions[r.definition]!.panneau!, ...plus }).modele;
}
/** Meuble TV de la maquette 2a : Chêne plaqué 19 (format saisi 2800 × 2070), HDF 3 sans format. */
function meuble(): Modele {
  let m = modifierAnnotations(modeleVide(), (a) => {
    a.materiaux["chene"] = { id: "chene", nom: "Chêne plaqué 19", couleur: "#c8a070", epaisseur: 0.019, format: { longueur: 2.8, largeur: 2.07 } };
    a.materiaux["hdf"] = { id: "hdf", nom: "HDF 3", couleur: "#806040", epaisseur: 0.003 };
  }).modele;
  const L1 = { L1: { epaisseur: 0.0008, matiere: "Chêne" } };
  m = poser(m, "Joue", 0.6, 0.4, 0.019, "chene", { chants: L1 });
  m = poser(m, "Joue", 0.6, 0.4, 0.019, "chene", { chants: L1 });
  m = poser(m, "Dessous", 0.762, 0.4, 0.019, "chene", { chants: L1 });
  m = poser(m, "Dessus", 0.8, 0.4, 0.019, "chene", { chants: { L1: { epaisseur: 0.002 }, l1: { epaisseur: 0.0008 }, l2: { epaisseur: 0.0008 } } });
  return poser(m, "Fond", 0.798, 0.588, 0.003, "hdf", { filVerrouille: false });
}
const piece = (alongFil: number, traversFil: number, rotation = false, repere: string | null = null): PieceDecoupe => ({ repere, designation: "p", alongFil, traversFil, rotation, ligne: 0 });

describe("optimisation de la découpe : maquette 2a", () => {
  it("une bande de 399,2, quatre pièces de la plus longue à la plus courte, six coupes numérotées", () => {
    const m = meuble();
    const r = optimiserDecoupe(m, listeDebitPanneaux(m), 0.004);
    const chene = r.find((x) => x.materiau === "chene")!;
    expect(chene.nonEvalue).toBeNull();
    expect(chene.formats).toHaveLength(1);
    const f = chene.formats[0]!;
    expect(f.pieces.map((q) => [Math.round(q.x * 1e4) / 10, Math.round(q.dx * 1e4) / 10])).toEqual([
      [0, 798.4],
      [802.4, 762],
      [1568.4, 600],
      [2172.4, 600],
    ]);
    expect(f.coupes.map((c) => c.genre)).toEqual(["refente", "tronconnage", "tronconnage", "tronconnage", "tronconnage", "affleurage"]);
    expect(f.coupes.map((c) => c.numero)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(f.coupes[0]!.a.y).toBeCloseTo(0.3992, 9);
    expect(f.coupes[5]!.a.y).toBeCloseTo(0.398, 9);
    expect(chene.tauxChute!).toBeCloseTo(0.81, 2);
    expect(chene.chute!).toBeCloseTo(2.8 * 2.07 - (0.7984 * 0.398 + 0.762 * 0.3992 + 2 * 0.6 * 0.3992), 9);
  });

  it("sans format : non évalué, rien n'est placé ; sans trait de scie : non évalué", () => {
    const m = meuble();
    const lignes = listeDebitPanneaux(m);
    expect(optimiserDecoupe(m, lignes, 0.004).find((x) => x.materiau === "hdf")).toMatchObject({ nonEvalue: "sans-format", formats: [], chute: null, pieces: 1 });
    expect(optimiserDecoupe(m, lignes, null).every((x) => x.nonEvalue !== null && x.formats.length === 0)).toBe(true);
  });

  it("même entrée, même plan", () => {
    const m = meuble();
    const l = listeDebitPanneaux(m);
    expect(JSON.stringify(optimiserDecoupe(m, l, 0.004))).toBe(JSON.stringify(optimiserDecoupe(m, l, 0.004)));
  });

  it("revue Codex de #697 : chaque pièce garde le repère de son occurrence (P1, P1, P2 identiques)", () => {
    let m = modifierAnnotations(modeleVide(), (a) => {
      a.materiaux["mdf"] = { id: "mdf", nom: "MDF", couleur: "#aaaaaa", format: { longueur: 2.8, largeur: 2.07 } };
    }).modele;
    for (let k = 0; k < 3; k++) m = poser(m, "Tablette", 0.6, 0.3, 0.019, "mdf");
    const occs = Object.keys(m.racine.occurrences) as Id[];
    m = numeroterPieces(m, [{ occurrence: occs[0]!, repere: "P1" }, { occurrence: occs[1]!, repere: "P1" }, { occurrence: occs[2]!, repere: "P2" }]).modele;
    const l = listeDebitPanneaux(m);
    expect(l).toHaveLength(1);
    const d = optimiserDecoupe(m, l, 0.004)[0]!;
    expect(d.formats[0]!.pieces.map((q) => q.piece.repere).sort()).toEqual(["P1", "P1", "P2"]);
  });

  it("pièce mise à l'échelle : la matière n'est pas évaluée", () => {
    let m = modifierAnnotations(modeleVide(), (a) => {
      a.materiaux["mdf"] = { id: "mdf", nom: "MDF", couleur: "#aaaaaa", format: { longueur: 2.8, largeur: 2.07 } };
    }).modele;
    const g = grouperVide(m);
    m = poser(g.modele, "Plateau", 1, 0.5, 0.02, "mdf", {}, g.occurrence);
    m = transformer(m, [g.occurrence], echelle(v3(0, 0, 0), v3(2, 1, 1))).modele;
    expect(optimiserDecoupe(m, listeDebitPanneaux(m), 0.004)[0]!.nonEvalue).toBe("echelle");
  });
});

describe("optimisation de la découpe : placement", () => {
  const F = { longueur: 2, largeur: 1 };
  it("trait de scie retiré entre deux pièces et entre deux bandes ; nouveau format quand il manque de place", () => {
    const r = placerSurFormats([piece(1, 0.5), piece(0.996, 0.5), piece(1, 0.5)], F, 0.004);
    expect(r.formats).toHaveLength(2);
    expect(r.formats[0]!.pieces.map((q) => [q.x, q.y])).toEqual([[0, 0], [1.004, 0]]);
    const r2 = placerSurFormats([piece(2, 0.498), piece(2, 0.498)], F, 0.004);
    expect(r2.formats).toHaveLength(1);
    expect(r2.formats[0]!.pieces[1]!.y).toBeCloseTo(0.502, 12);
  });

  it("fil verrouillé : jamais tournée, trop grande sinon ; fil libre : tourne si besoin", () => {
    expect(placerSurFormats([piece(0.5, 1.5)], F, 0.004).tropGrandes).toHaveLength(1);
    const r = placerSurFormats([piece(0.5, 1.5, true)], F, 0.004);
    expect(r.tropGrandes).toHaveLength(0);
    expect(r.formats[0]!.pieces[0]).toMatchObject({ dx: 1.5, dy: 0.5, tournee: true });
  });

  it("plafond de pièces : rien n'est placé au-delà", () => {
    let m = modifierAnnotations(modeleVide(), (a) => {
      a.materiaux["m"] = { id: "m", nom: "M", couleur: "#000000", format: { longueur: 2.8, largeur: 2.07 } };
    }).modele;
    m = poser(m, "P", 0.1, 0.1, 0.019, "m");
    const l = listeDebitPanneaux(m);
    const gros = [{ ...l[0]!, nombre: PIECES_DECOUPE_MAX + 1 }];
    expect(optimiserDecoupe(m, gros, 0.004)[0]!.nonEvalue).toBe("plafond");
  });
});

describe("plans de coupe en PDF", () => {
  it("une page A4 paysage par format, cartouche et coupes ; matière non évaluée sans page", async () => {
    const { pagesPlansDecoupe } = await import("./optimisation-decoupe.js");
    const { pdfFeuilles, relirePdf } = await import("./feuilles.js");
    const m = meuble();
    const d = optimiserDecoupe(m, listeDebitPanneaux(m), 0.004);
    const L = { titre: (i: number, n: number) => `Plan de coupe · format ${i} sur ${n}`, matiere: "Matière", formatSaisi: "Format brut (saisi)", traitSaisi: "Trait de scie (saisi)", pieces: "Pièces", coupes: "Coupes", chute: "Chute", filDuFormat: "fil du format", suiteCoupes: (de: number, a: number, g: string) => { const n = { refente: "refente", tronconnage: "tronçonnage", affleurage: "affleurage" }[g]; return de === a ? `${de} ${n}` : `${de} à ${a} ${n}s`; }, projet: "Essai", pied: "A4 paysage", separateur: "," as const };
    const pages = pagesPlansDecoupe(d, 0.004, (id) => (id ? m.annotations!.materiaux[id]!.nom : ""), L);
    expect(pages).toHaveLength(1);
    expect(pages[0]).toMatchObject({ largeur: 297, hauteur: 210 });
    const textes = pages[0]!.primitives.flatMap((p) => (p.genre === "texte" ? [p.texte] : []));
    expect(textes).toEqual(expect.arrayContaining(["Chêne plaqué 19", "2800,0 × 2070,0 mm", "4,0 mm", "1 refente", "2 à 5 tronçonnages", "6 affleurage", "Joue 600,0 × 399,2 · 2", "81 % · 4,70 m²"]));
    const lu = relirePdf(pdfFeuilles(pages, "plans-de-coupe"));
    expect(lu?.pages).toHaveLength(1);
  });
});

describe("plans de coupe en PDF : cartouche borné (revue Codex de #697)", () => {
  it("18 pièces repérées et 36 suites de coupes : rien sous le pied ni hors du cadre", () => {
    const F = { longueur: 2.8, largeur: 2.07 };
    const pieces = Array.from({ length: 18 }, (_, k) => piece(1.4, 0.1, false, `P${k + 1}`));
    const r = placerSurFormats(pieces, F, 0.004);
    const d = { materiau: "m" as Id, format: F, nonEvalue: null, formats: r.formats, pieces: 18, tropGrandes: [], chute: 0, tauxChute: 0 };
    const L = { titre: () => "t", matiere: "M", formatSaisi: "F", traitSaisi: "T", pieces: "P", coupes: "C", chute: "Chute", filDuFormat: "fil", suiteCoupes: (de: number, a: number) => `${de}-${a}`, projet: "Projet", pied: "Pied", separateur: "," as const };
    for (const page of pagesPlansDecoupe([d], 0.004, () => "MDF", L)) {
      const cartouche = page.primitives.flatMap((p) => (p.genre === "texte" && p.x > 222 ? [p] : []));
      const corps = cartouche.filter((p) => p.texte !== "Projet" && p.texte !== "Pied");
      expect(Math.max(...corps.map((p) => p.y))).toBeLessThan(189);
      expect(corps.some((p) => p.texte === "Chute")).toBe(true);
      expect(corps.some((p) => p.texte.startsWith("+ "))).toBe(true);
    }
  });
  it("répartition : tout si cela tient, sinon le reste d'une liste courte va à l'autre", () => {
    expect(repartirLignes(3, 4, 20)).toEqual([3, 4]);
    expect(repartirLignes(3, 30, 20)).toEqual([3, 17]);
    expect(repartirLignes(30, 30, 20)).toEqual([10, 10]);
  });
});
