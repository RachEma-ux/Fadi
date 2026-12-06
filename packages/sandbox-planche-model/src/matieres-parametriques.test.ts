import { describe, expect, it } from "vitest";
import { lireModelePlanche } from "./delta.js";
import { ajouterRectangle, modeleVide, modifierAnnotations, type Modele } from "./geometrie-libre.js";
import {
  APPAREILS_PARAMETRIQUES,
  COTE_MAX_PARAMETRIQUE,
  controlerParametres,
  hachureParametrique,
  lireParametres,
  motifParametrique,
  pixelsMotif,
  poserMatiereParametrique,
  type ParametresMatiere,
} from "./matieres-parametriques.js";
import { estMotif } from "./plan-vectoriel.js";
import { cleImageTexture, IMAGES_TEXTURES_MAX_PLANCHE } from "./textures.js";
import { v3 } from "./vecteur.js";

const brique: ParametresMatiere = { genre: "brique", appareil: "panneresse", longueur: 0.22, hauteur: 0.065, joint: 0.01, couleurs: ["#a5532f", "#b5613b", "#9a4a2a"], couleurJoint: "#d9d2c4", graine: 7 };
const img = (e = "c".repeat(64)) => ({ empreinte: e, image: "data:image/png;base64,iVBORw0KGgo=", largeurPx: 920, hauteurPx: 300 });
const planche = (): Modele => ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(2, 0, 0), v3(0, 2, 0)).modele;
const proche = (a: number, b: number) => Math.abs(a - b) < 1e-9;

describe("F12 lot 7a : matières paramétriques", () => {
  it("aucune valeur par défaut : chaque champ dont l'appareil a besoin est demandé", () => {
    expect(controlerParametres(brique)).toBeNull();
    const { longueur: _l, ...sansLongueur } = brique;
    expect(controlerParametres(sansLongueur as ParametresMatiere)).toBe("longueur");
    expect(controlerParametres({ ...brique, appareil: "flamand" })).toBe("largeur");
    expect(controlerParametres({ ...brique, joint: 0.07 })).toBe("joint");
    expect(controlerParametres({ ...brique, couleurs: [] })).toBe("couleurs");
    expect(controlerParametres({ ...brique, couleurs: ["rouge"] })).toBe("couleurs");
    expect(controlerParametres({ ...brique, appareil: "droit" })).toBe("appareil");
    expect(controlerParametres({ genre: "carrelage", appareil: "decale", longueur: 0.6, hauteur: 0.3, joint: 0.003, decalage: { n: 1, d: 9 }, couleurs: ["#dddddd"], couleurJoint: "#888888", graine: 0 })).toBe("decalage");
    expect(controlerParametres({ genre: "parquet", appareil: "hongrie", longueur: 0.4, hauteur: 0.07, joint: 0, couleurs: ["#c49a68"], couleurJoint: "#7a5530", graine: 0 })).toBe("angle");
    expect(controlerParametres({ genre: "pierre", appareil: "assises-reglees", joint: 0.015, assises: [0.3, 0.2], longueurMin: 0.6, longueurMax: 0.25, couleurs: ["#cfcac0"], couleurJoint: "#9b958a", graine: 1 })).toBe("bornes");
    expect(controlerParametres({ ...brique, pasPapier: 0 })).toBe("pas-papier");
    // Anglais : une panneresse = deux boutisses et un joint (règle de l'appareil, pas une donnée).
    expect(controlerParametres({ ...brique, appareil: "anglais", largeur: 0.1 })).toBe("proportions");
    expect(controlerParametres({ ...brique, appareil: "anglais", largeur: 0.105 })).toBeNull();
  });

  it("motif périodique : la période de chaque appareil", () => {
    const m = motifParametrique(brique)!;
    expect(proche(m.largeur, 0.23) && proche(m.hauteur, 0.15)).toBe(true);
    expect(m.elements).toHaveLength(2);
    expect(motifParametrique({ ...brique, appareil: "flamand", largeur: 0.105 })!.largeur).toBeCloseTo(0.345, 9);
    const dec = motifParametrique({ genre: "carrelage", appareil: "decale", longueur: 0.6, hauteur: 0.3, joint: 0.003, decalage: { n: 1, d: 3 }, couleurs: ["#dddddd"], couleurJoint: "#888888", graine: 0 })!;
    expect(dec.hauteur).toBeCloseTo(0.909, 9);
    expect(dec.elements.map((e) => e.pts[0]![0])).toEqual([0, expect.closeTo(0.201, 9), expect.closeTo(0.402, 9)]);
    const br = motifParametrique({ genre: "parquet", appareil: "baton-rompu", longueur: 0.4, hauteur: 0.07, joint: 0, couleurs: ["#c49a68"], couleurJoint: "#7a5530", graine: 0 })!;
    expect(br.largeur).toBeCloseTo(0.4 * Math.SQRT2, 9);
    const pierre = motifParametrique({ genre: "pierre", appareil: "assises-reglees", joint: 0.015, assises: [0.3, 0.2], longueurMin: 0.25, longueurMax: 0.6, couleurs: ["#cfcac0"], couleurJoint: "#9b958a", graine: 1 })!;
    expect(pierre.hauteur).toBeCloseTo(0.53, 9);
    for (const g of ["brique", "carrelage", "parquet", "pierre"] as const) expect(APPAREILS_PARAMETRIQUES[g].length).toBeGreaterThan(1);
  });

  it("hasard reproductible : même graine, même motif ; autre graine, autre répartition", () => {
    const a = motifParametrique(brique)!, b = motifParametrique(brique)!;
    expect(a).toEqual(b);
    const parquet: ParametresMatiere = { genre: "parquet", appareil: "anglaise", longueur: 0.4, hauteur: 0.07, joint: 0, couleurs: ["#c49a68"], couleurJoint: "#7a5530", graine: 3 };
    expect(motifParametrique(parquet)).toEqual(motifParametrique(parquet));
    expect(motifParametrique({ ...parquet, graine: 4 })).not.toEqual(motifParametrique(parquet));
  });

  it("image : 2 px par mm, plus grand côté plafonné à 2 048 px", () => {
    expect(pixelsMotif({ largeur: 0.46, hauteur: 0.15 })).toEqual({ largeurPx: 920, hauteurPx: 300 });
    const g = pixelsMotif({ largeur: 3, hauteur: 1.5 });
    expect(g).toEqual({ largeurPx: COTE_MAX_PARAMETRIQUE, hauteurPx: 1024 });
  });

  it("hachure : joints d'assise au pas papier saisi, montants en tirets décalés ; aucune sans pas papier", () => {
    expect(hachureParametrique(brique)).toBeNull();
    const h = hachureParametrique({ ...brique, pasPapier: 1.5 })!;
    expect(h[0]).toEqual({ angle: 0, x0: 0, y0: 0, dx: 0, dy: 1.5, tirets: [] });
    expect(h[1]).toMatchObject({ angle: 90, dx: 1.5, tirets: [1.5, -1.5] });
    expect(h[1]!.dy).toBeCloseTo(2.3, 3);
    expect(estMotif("h1", { id: "h1", nom: "Brique · hachure", familles: h, source: { genre: "parametrique" } })).toBe(true);
  });

  it("créer en un pas : matière, paramètres, texture à la taille de la période, hachure rangée ; modifier refait en place", () => {
    const m = planche();
    const r = poserMatiereParametrique(m, "Brique rouge 220×65", { ...brique, pasPapier: 1.5 }, img(), IMAGES_TEXTURES_MAX_PLANCHE);
    if (!r.ok) throw new Error(r.erreur);
    const mat = r.modele.annotations!.materiaux[r.id]!;
    expect(mat).toMatchObject({ nom: "Brique rouge 220×65", couleur: "#a5532f", parametrique: { appareil: "panneresse" } });
    expect(mat.texture!.largeur).toBeCloseTo(0.23, 9);
    expect(mat.texture!.hauteur).toBeCloseTo(0.15, 9);
    expect(r.modele.annotations!.textures![cleImageTexture("c".repeat(64))]).toBeDefined();
    const motif = r.modele.annotations!.motifs![mat.motif!]!;
    expect(motif.source).toEqual({ genre: "parametrique" });
    // Relecture (fichier, delta) : paramètres et hachure tiennent.
    expect(lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))?.annotations?.materiaux[r.id]?.parametrique).toEqual({ ...brique, pasPapier: 1.5 });
    // Modifier : nouvelle image (nouvelle empreinte), l'ancienne quitte la Planche ; la hachure reste le même motif.
    const r2 = poserMatiereParametrique(r.modele, "Brique rouge 220×65", { ...brique, joint: 0.012, pasPapier: 2 }, img("d".repeat(64)), IMAGES_TEXTURES_MAX_PLANCHE, r.id);
    if (!r2.ok) throw new Error(r2.erreur);
    const mat2 = r2.modele.annotations!.materiaux[r.id]!;
    expect(mat2.motif).toBe(mat.motif);
    expect(Object.keys(r2.modele.annotations!.textures!)).toEqual([cleImageTexture("d".repeat(64))]);
    expect(r2.modele.annotations!.motifs![mat.motif!]!.familles[0]!.dy).toBe(2);
    // Sans hachure : le motif paramétrique qui n'est plus employé disparaît.
    const r3 = poserMatiereParametrique(r2.modele, "Brique rouge 220×65", brique, img("d".repeat(64)), IMAGES_TEXTURES_MAX_PLANCHE, r.id);
    if (!r3.ok) throw new Error(r3.erreur);
    expect(r3.modele.annotations!.materiaux[r.id]!.motif).toBeUndefined();
    expect(r3.modele.annotations!.motifs?.[mat.motif!]).toBeUndefined();
  });

  it("refus : nom vide, image mal formée, budget des images, matière absente", () => {
    const m = planche();
    expect(poserMatiereParametrique(m, " ", brique, img(), IMAGES_TEXTURES_MAX_PLANCHE)).toEqual({ ok: false, erreur: "nom" });
    expect(poserMatiereParametrique(m, "B", brique, { ...img(), image: "pas une image" }, IMAGES_TEXTURES_MAX_PLANCHE)).toEqual({ ok: false, erreur: "image" });
    expect(poserMatiereParametrique(m, "B", brique, img(), 10)).toEqual({ ok: false, erreur: "budget" });
    expect(poserMatiereParametrique(m, "B", brique, img(), IMAGES_TEXTURES_MAX_PLANCHE, "m999")).toEqual({ ok: false, erreur: "absente" });
    const { joint: _j, ...sansJoint } = brique;
    expect(poserMatiereParametrique(m, "B", sansJoint as ParametresMatiere, img(), IMAGES_TEXTURES_MAX_PLANCHE)).toEqual({ ok: false, erreur: "joint" });
  });

  it("relecture : des paramètres mal formés sont refusés ; un ancien fichier sans paramètres se relit", () => {
    expect(lireParametres({ ...brique, autre: 1 })).toBeNull();
    expect(lireParametres({ ...brique, longueur: "0.22" })).toBeNull();
    expect(lireParametres(brique)).toEqual(brique);
    const m = modifierAnnotations(planche(), (a, id) => {
      const k = id("m");
      a.materiaux[k] = { id: k, nom: "Ancienne", couleur: "#808080" };
    }).modele;
    expect(lireModelePlanche(JSON.parse(JSON.stringify(m)))).not.toBeNull();
    const faux = modifierAnnotations(m, (a) => {
      const k = Object.keys(a.materiaux)[0]!;
      a.materiaux[k] = { ...a.materiaux[k]!, parametrique: { ...brique, joint: -1 } };
    }).modele;
    expect(lireModelePlanche(JSON.parse(JSON.stringify(faux)))).toBeNull();
  });
});

describe("F12 lot 7a : palette", () => {
  it("les paramètres voyagent avec la matière ; mal formés, ils refusent le fichier", async () => {
    const { exporterPalette, importerPalette, lirePalette, textePalette } = await import("./bibliotheque-matieres.js");
    const r = poserMatiereParametrique(planche(), "Brique rouge", { ...brique, pasPapier: 1.5 }, img(), IMAGES_TEXTURES_MAX_PLANCHE);
    if (!r.ok) throw new Error(r.erreur);
    const texte = textePalette(exporterPalette(r.modele));
    const lu = lirePalette(texte);
    if (!lu.ok) throw new Error(lu.erreur);
    expect(lu.palette.matieres[0]!.parametrique).toEqual({ ...brique, pasPapier: 1.5 });
    const im = importerPalette(planche(), lu.palette)!;
    const mat = Object.values(im.modele.annotations!.materiaux)[0]!;
    // La matière entre avec ses paramètres ; l'interface refait sa texture et sa hachure (images non transportées).
    expect(mat.parametrique).toEqual({ ...brique, pasPapier: 1.5 });
    expect(mat.texture).toBeUndefined();
    const faux = JSON.parse(texte);
    faux.matieres[0].parametrique.joint = -1;
    expect(lirePalette(JSON.stringify(faux))).toMatchObject({ ok: false, erreur: "matiere" });
  });
  it("nom long (relecture Codex de #728) : la hachure reste sous la borne des motifs, la Planche se relit", () => {
    const nom = "B".repeat(80);
    const r = poserMatiereParametrique(planche(), nom, { ...brique, pasPapier: 1.5 }, img(), IMAGES_TEXTURES_MAX_PLANCHE);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const x = r.modele.annotations!.materiaux[r.id]!;
    expect(estMotif(x.motif!, r.modele.annotations!.motifs?.[x.motif!])).toBe(true);
    expect(lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))).not.toBeNull();
  });
});

describe("F12 lot 7a : pierre (revue de Dot sur #728)", () => {
  it("pierre : chaque longueur reste entre les bornes saisies, et chaque assise se raccorde", () => {
    for (const appareil of ["assises-reglees", "assises-irregulieres"] as const)
      for (const graine of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
        const p = { genre: "pierre", appareil, assises: [.15, .20], longueurMin: .20, longueurMax: .40,
          joint: .01, couleurs: ["#797570"], couleurJoint: "#bbbbbb", graine } as const;
        const m = motifParametrique(p)!;
        const longueurs = m.elements.map(({ pts }) => Math.max(...pts.map(([x]) => x)) - Math.min(...pts.map(([x]) => x)));
        expect(longueurs.every((l) => l >= .20 - 1e-9 && l <= .40 + 1e-9)).toBe(true);
        for (let i = 0; i < longueurs.length; i += 4)
          expect(longueurs.slice(i, i + 4).reduce((n, l) => n + l + p.joint, 0)).toBeCloseTo(m.largeur, 10);
      }
  });
});
