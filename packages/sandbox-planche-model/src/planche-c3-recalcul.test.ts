import { describe, expect, it } from "vitest";
import { ajouterRectangle, modeleVide, type Modele } from "./geometrie-libre.js";
import { creerLocal, supprimerLocal } from "./locaux.js";
import { compterComparaisons, composerRecalcul, constaterRecalcul, csvRecalcul, LIMITES_RECALCUL, lireRecalcul, recalculer, surfaceContour, type FichierRecalcul } from "./planche-c3-recalcul.js";
import { releverSurfaces, saisirSurface } from "./planche-c3-surfaces.js";
import { v3 } from "./vecteur.js";

const EMIS = "2026-12-25T13:05:00.000Z";
/** Deux locaux loin de l'origine : 5 × 4 m avec un vide de 1 × 1 m, et 3 × 2 m. */
function dessin() {
  let m: Modele = ajouterRectangle(modeleVide(), v3(1000, 2000, 0), v3(5, 0, 0), v3(0, 4, 0)).modele;
  m = ajouterRectangle(m, v3(1001, 2001, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
  const grande = Object.keys(m.racine.faces).find((f) => m.racine.faces[f]!.trous?.length)!;
  const avant = m;
  m = ajouterRectangle(m, v3(1010, 2000, 0), v3(3, 0, 0), v3(0, 2, 0)).modele;
  const petite = Object.keys(m.racine.faces).find((f) => !avant.racine.faces[f])!;
  const a = creerLocal(m, grande, { numero: "101", nom: "Séjour" });
  if (!a.ok) throw Error(a.erreur);
  const b = creerLocal(a.modele, petite, { numero: "102", nom: "Cuisine" });
  if (!b.ok) throw Error(b.erreur);
  m = saisirSurface(b.modele, "p1", { genre: "part", local: a.id, categorie: "SU", source: "Texte d'essai, art. 2", pourcentage: 100 })!;
  m = saisirSurface(m, "p2", { genre: "part", local: b.id, categorie: "SU", source: "Texte d'essai, art. 2", pourcentage: 50 })!;
  m = saisirSurface(m, "c1", { genre: "citation", document: "notice", categorie: "SU", source: "Notice, p. 1", surface: 23 })!;
  return { m, a: a.id, b: b.id };
}
const copie = (f: FichierRecalcul) => JSON.parse(JSON.stringify(f)) as { -readonly [k in keyof FichierRecalcul]: any }; // eslint-disable-line @typescript-eslint/no-explicit-any
const lu = (v: unknown) => { const r = lireRecalcul(JSON.stringify(v)); if (!r.ok) throw Error(r.motif); return r.fichier; };

describe("fichier de recalcul des surfaces", () => {
  it("relu, il redonne les surfaces de la Planche, vides déduits, et l'écart avec la surface citée", () => {
    const { m } = dessin();
    const r = recalculer(lu(composerRecalcul(m, EMIS)));
    expect(r.lignes.map((l) => [l.numero, l.recalculee, l.dansFichier, l.ecart, l.retenue])).toEqual([["101", 19, 19, 0, 19], ["102", 6, 6, 0, 3]]);
    expect(r.categories[0]).toMatchObject({ categorie: "SU", recalculee: 22, dansFichier: releverSurfaces(m)!.categories[0]!.total, ecart: 0 });
    expect(r.categories[0]!.citees[0]).toMatchObject({ document: "notice", surface: 23, ecart: -1 });
  });

  it("ne porte ni coordonnée du dessin, ni identifiant, ni rien d'autre que ses champs", () => {
    const { m, a, b } = dessin();
    const f = composerRecalcul(m, EMIS)!;
    const texte = JSON.stringify(f);
    for (const id of [a, b, ...Object.keys(m.racine.faces), '"p1"', '"c1"']) expect(texte).not.toContain(id);
    const x = f.locaux.flatMap((l) => l.contour!.exterieur.map((p) => p[0])), y = f.locaux.flatMap((l) => l.contour!.exterieur.map((p) => p[1]));
    expect([Math.min(...x), Math.min(...y), Math.max(...x)]).toEqual([0, 0, 13]);
    expect(Object.keys(f)).toEqual(["format", "emisLe", "uniteLongueur", "uniteSurface", "locaux", "parts", "totaux", "citees"]);
  });

  it("une valeur changée dans le fichier donne un écart sur le local en cause et sur sa catégorie", () => {
    const f = copie(composerRecalcul(dessin().m, EMIS)!);
    f.locaux[0].surface = 18.6;
    const r = recalculer(lu(f));
    expect(r.lignes.map((l) => l.ecart && Math.round(l.ecart * 1000) / 1000)).toEqual([0.4, 0]);
    expect(r.categories[0]!.ecart).toBe(0);
  });

  it("un local supprimé rend sa catégorie non évaluée, sans somme partielle ; une surface citée sans règle reste montrée", () => {
    const { m, b } = dessin();
    const sans = supprimerLocal(m, b);
    if (!sans.ok) throw Error(sans.erreur);
    const cite = saisirSurface(sans.modele, "c2", { genre: "citation", document: "cerfa", categorie: "Autre", source: "Cadre 5", surface: 10 })!;
    const r = recalculer(lu(composerRecalcul(cite, EMIS)));
    expect(r.lignes[1]).toMatchObject({ recalculee: null, ecart: null, retenue: null, motif: "local-supprime" });
    expect(r.categories.map((c) => [c.categorie, c.recalculee, c.citees[0]!.ecart])).toEqual([["SU", null, null], ["Autre", null, null]]);
  });

  describe("constat du fichier", () => {
    /** Deux catégories S (20 m²) et T (10 m²). */
    const deux = (change: (f: ReturnType<typeof copie>) => void = () => {}) => {
      const carre = (x: number, l: number) => ({ exterieur: [[x, 0], [x + l, 0], [x + l, 5], [x, 5]], trous: [] });
      const f = copie({ format: "fadi-recalcul-surfaces/1", emisLe: EMIS, uniteLongueur: "m", uniteSurface: "m²",
        locaux: [{ numero: "1", nom: "A", contour: carre(0, 4), surface: 20, motif: null }, { numero: "2", nom: "B", contour: carre(9, 2), surface: 10, motif: null }],
        parts: [{ categorie: "S", source: "Essai", local: 0, pourcentage: 100 }, { categorie: "T", source: "Essai", local: 1, pourcentage: 100 }],
        totaux: [{ categorie: "S", surface: 20 }, { categorie: "T", surface: 10 }], citees: [] } as unknown as FichierRecalcul);
      change(f);
      return constaterRecalcul(recalculer(lu(f)));
    };
    const ouvrir = (l: { contour: unknown; surface: unknown; motif: unknown }) => Object.assign(l, { contour: null, surface: null, motif: "contour-ouvert" });
    it("un total vidé n'en cache pas un autre, falsifié", () =>
      expect(deux((f) => { f.totaux[0].surface = null; f.totaux[1].surface = 99; })).toEqual({ genre: "total", categorie: "T", ecart: -89 }));
    it("un seul total vidé se dit", () => expect(deux((f) => { f.totaux[0].surface = null; })).toEqual({ genre: "total-absent", categorie: "S" }));
    it("un total écrit alors que le contour est ouvert se dit", () => expect(deux((f) => { ouvrir(f.locaux[1]); })).toEqual({ genre: "total-sans-recalcul", categorie: "T" }));
    it("absent des deux côtés, il est non évalué ; un écart sur un local passe avant tout", () => {
      const sans = (f: ReturnType<typeof copie>) => { ouvrir(f.locaux[1]); f.totaux[1].surface = null; };
      expect(deux(sans)).toEqual({ genre: "non-evaluees", nombre: 1 });
      expect(deux((f) => { sans(f); f.totaux[0].surface = null; f.locaux[0].surface = 21; })).toMatchObject({ genre: "locaux", locaux: [{ numero: "1", ecart: -1 }] });
    });
    it("identique seulement quand tout est écrit et égal", () => expect(deux()).toEqual({ genre: "identique" }));
  });

  it("une comparaison : un bruit de calcul n'est pas un écart, une valeur absente se compte à part", () =>
    expect(compterComparaisons([{ ecart: 1e-13 }, { ecart: -4e-9 }, { ecart: 0 }, { ecart: null }, { ecart: 0.01 }])).toEqual({ ecarts: 1, nonEvaluees: 1 }));

  it("sans règle saisie, il n'y a rien à écrire", () => expect(composerRecalcul(modeleVide(), EMIS)).toBeNull());
});

describe("surface d'un contour", () => {
  const carre = [[0, 0], [4, 0], [4, 4], [0, 4]] as const;
  const trou = (x: number, y: number, c: number) => [[x, y], [x + c, y], [x + c, y + c], [x, y + c]] as const;
  it("dans les deux sens de parcours, avec un vide qui touche le bord", () => {
    expect(surfaceContour({ exterieur: carre, trous: [] })).toBe(16);
    expect(surfaceContour({ exterieur: [...carre].reverse(), trous: [trou(0, 1, 2)] })).toBe(12);
  });
  it("un contour croisé, un vide dehors, à cheval ou dans un autre vide : non évalué", () => {
    expect(surfaceContour({ exterieur: [[0, 0], [4, 4], [4, 0], [0, 4]], trous: [] })).toBeNull();
    for (const trous of [[trou(10, 10, 1)], [trou(3, 1, 2)], [trou(1, 1, 2), trou(1.5, 1.5, 0.5)]]) expect(surfaceContour({ exterieur: carre, trous })).toBeNull();
  });
});

describe("lecture d'un fichier inconnu", () => {
  const base = () => copie(composerRecalcul(dessin().m, EMIS)!);
  const motif = (v: unknown) => { const r = lireRecalcul(typeof v === "string" ? v : JSON.stringify(v)); return r.ok ? null : r.motif; };
  it("dit pourquoi il refuse", () => {
    expect(motif("{")).toBe("illisible");
    expect(motif({ ...base(), format: "autre" })).toBe("format");
    expect(motif([])).toBe("format");
    expect(motif("null")).toBe("format");
    expect(motif(" ".repeat(LIMITES_RECALCUL.octets + 1))).toBe("trop-lourd");
    const lourd = base();
    lourd.locaux[0].contour.exterieur = Array.from({ length: LIMITES_RECALCUL.sommetsParLocal + 1 }, (_, i) => [i, 0]);
    expect(motif(lourd)).toBe("trop-de-sommets");
  });
  it("refuse tout champ manquant, en trop ou d'une autre nature", () => {
    const changer: ((f: ReturnType<typeof base>) => void)[] = [
      (f) => { Object.assign(f, { projet: "x" }); }, (f) => { delete (f as Partial<typeof f>).citees; }, (f) => { f.emisLe = "hier"; }, (f) => { f.uniteSurface = "ft²"; },
      (f) => { f.locaux[0].surface = -1; }, (f) => { f.locaux[0].surface = "19"; }, (f) => { f.locaux[0].contour.exterieur[0] = [0, 1e300]; },
      (f) => { f.locaux[0].contour.exterieur[0] = [null, 0]; }, (f) => { f.locaux[0].contour.exterieur.length = 2; }, (f) => { f.locaux[0].contour = null; },
      (f) => { f.locaux[0].nom = "x".repeat(LIMITES_RECALCUL.texte + 1); }, (f) => { f.parts[0].local = 2; }, (f) => { f.parts[0].local = 0.5; }, (f) => { f.parts[0].pourcentage = 101; },
      (f) => { f.parts[1] = f.parts[0]; }, (f) => { f.parts = []; }, (f) => { f.totaux = []; }, (f) => { f.totaux[1] = f.totaux[0]; }, (f) => { f.citees[0].document = "autre"; }, (f) => { f.citees[0].source = " "; },
    ];
    for (const [i, c] of changer.entries()) { const f = base(); c(f); expect(motif(f), String(i)).toBe("contenu"); }
    expect(motif(base())).toBeNull();
  });
  it("le relevé CSV n'écrit jamais une formule venue du fichier, et garde ses nombres négatifs", () => {
    const f = base();
    for (const [o, c] of [[f.locaux[0], "nom"], [f.locaux[0], "numero"], [f.parts[0], "source"], [f.citees[0], "source"]] as const) o[c] = '=HYPERLINK("x")';
    const csv = csvRecalcul(lu(f));
    expect(csv).not.toMatch(/(^|;)"[=+@]/m);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain('"-1"');
    expect(csv.split("\r\n")[0]).toContain('"Dans le fichier (m²)"');
    for (const debut of ["=1+1", "+1", "-1+1", "@SOMME(A1)", " =1+1"]) {
      const g = base(); g.locaux[0].nom = debut;
      expect(csvRecalcul(lu(g)), debut).toContain(`"'${debut}"`);
    }
  });
});
