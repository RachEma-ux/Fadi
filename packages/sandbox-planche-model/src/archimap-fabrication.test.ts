/**
 * Matrice ArchiMap (V01), fonctions de fabrication : un essai par critère écrit. Un essai titré « manque » constate
 * l'absence de la fonction ; la ligne reste « partiel » dans docs/workstreams/geodata/V01-MATRICE-CLOTURE.tsv.
 * Témoins synthétiques, aucune donnée réelle.
 */
import { describe, expect, it } from "vitest";
import * as contoursDecoupe from "./contours-decoupe.js";
import { calques3dm, type TraceDecoupe } from "./decoupe-strates.js";
import { stratesDuRelief } from "./strates-relief.js";
import { analyserDecoupe, dxfContours, svgContours, tailleDecoupeMm, type Point2 } from "./contours-decoupe.js";
import { exporterStlImpression, maillageFerme } from "./echanges.js";
import { contoursGabarit, dxfGabarit, mettreAPlat, svgGabarit } from "./fabrication.js";
import { solideDuRelief, tailleImprimeeRelief, type GrilleRelief } from "./relief-solide.js";
import { creerGroupeDepuisFaces, modeleVide } from "./geometrie-libre.js";
import { v3 } from "./vecteur.js";

/** Polylignes d'un DXF : calque (code 8) et abscisses (code 10) de chacune. */
function polylignes(dxf: string): { calque: string; x: number[] }[] {
  const lignes = dxf.split(/\r?\n/), sorties: { calque: string; x: number[] }[] = [];
  let ouverte = false;
  for (let i = 0; i + 1 < lignes.length; i += 2) {
    const code = Number(lignes[i]), valeur = lignes[i + 1]!.trim(), derniere = sorties[sorties.length - 1];
    if (code === 0) { ouverte = valeur === "LWPOLYLINE"; if (ouverte) sorties.push({ calque: "", x: [] }); }
    else if (ouverte && code === 8) derniere!.calque = valeur;
    else if (ouverte && code === 10) derniere!.x.push(Number(valeur));
  }
  return sorties;
}
const sommetsStl = (stl: string) => [...stl.matchAll(/vertex (\S+) (\S+) (\S+)/g)].map((m) => [Number(m[1]), Number(m[2]), Number(m[3])] as const);

describe("X10 · STL solide du relief", () => {
  // Relief de 400 m × 300 m, 60 m de dénivelé, posé loin de l'origine.
  const grille: GrilleRelief = Array.from({ length: 4 }, (_, i) => Array.from({ length: 5 }, (_, j) =>
    ({ x: 50_000 + 100 * j, y: 80_000 + 100 * i, z: 200 + 15 * j })));
  const cas = [500, 1000, 2000, 5000].flatMap((echelle) => [2, 3, 5].map((socleMm) => [echelle, socleMm] as const));

  it.each(cas)("au 1:%i avec un socle de %i mm : maillage fermé, taille et base exactes dans le fichier relu", (echelle, socleMm) => {
    const r = solideDuRelief(grille, socleMm * echelle / 1000);
    if (!r.ok) throw new Error(r.motif);
    expect(maillageFerme(r.maillage.positions, r.maillage.triangles)).toBe(true);
    const stl = exporterStlImpression({ maillages: [r.maillage], omis: { aretesLibres: 0, annotations: 0 } }, echelle);
    if (!stl.ok) throw new Error("export refusé");
    const sommets = sommetsStl(stl.export.contenu);
    const attendu = [400_000 / echelle, 300_000 / echelle, 60_000 / echelle + socleMm];
    attendu.forEach((taille, axe) => {
      expect(Math.min(...sommets.map((s) => s[axe]!))).toBeCloseTo(0, 4);
      expect(Math.max(...sommets.map((s) => s[axe]!))).toBeCloseTo(taille, 3);
    });
    expect(tailleImprimeeRelief(r.empriseM, r.hauteurReliefM, echelle, socleMm).map((v) => Math.round(v * 1000) / 1000))
      .toEqual(attendu.map((v) => Math.round(v * 1000) / 1000));
    // Base : le point le plus bas du relief est au-dessus du plateau de l'épaisseur du socle, exactement.
    const dessus = [...new Set(sommets.map((s) => Math.round(s[2]! * 1000) / 1000))].sort((a, b) => a - b);
    expect(dessus.slice(0, 2)).toEqual([0, socleMm]);
  });
});

describe("L01 · découpe laser", () => {
  const anneau = (...p: [number, number][]): Point2[] => [...p, p[0]!].map(([x, y]) => ({ x, y }));
  const emprise = [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 200 }, { x: 0, y: 200 }];
  const analyse = analyserDecoupe([[anneau([10, 10], [110, 10], [110, 60], [10, 60]), anneau([20, 20], [30, 20], [30, 30], [20, 30])]], emprise);
  if (!analyse.ok) throw new Error(analyse.motif);

  it("échelle : dimensions de la pièce et de la matière restante exactes en millimètres", () => {
    expect(tailleDecoupeMm(analyse.empriseM, 500)).toEqual([200, 100]);
    expect(svgContours(analyse.contours, 500, "Témoin")).toContain('width="200mm" height="100mm"');
    expect(analyse.bandeM! * 1000 / 500).toBeCloseTo(20, 6);
  });

  it("les contours d’une couche restent au nu de la pièce, la compensation concerne le relief en strates", () => {
    const x = polylignes(dxfContours(analyse.contours, 500, "Témoin")).flatMap((e) => e.x);
    expect([Math.min(...x), Math.max(...x)]).toEqual([0, 200]);
    expect(Object.keys(contoursDecoupe).filter((n) => /trait|kerf|saign/i.test(n))).toEqual([]);
  });

  it("découpe un relief synthétique suivant l’épaisseur de matière saisie", () => {
    const grille = Array.from({ length: 5 }, (_, y) => Array.from({ length: 5 }, (_, x) => ({ x, y, z: x === 2 && y === 2 ? 2 : 0 })));
    const resultat = stratesDuRelief(grille, 1);
    if (!resultat.ok) throw new Error(resultat.motif);
    expect(resultat.strates.map((s) => s.numero)).toEqual([1, 2]);
    expect(resultat.strates.every((s) => s.contours.some((c) => c.classe === "exterieure"))).toBe(true);
  });
});

describe("L08 · opérations de découpe séparées", () => {
  // Pièce de 400 × 300 mm : un trou traversant et un contour tracé dans la matière (gravure).
  const carre = (x: number, y: number, a: number, b = a) => [v3(x, y, 0), v3(x + a, y, 0), v3(x + a, y + b, 0), v3(x, y + b, 0)];
  const g = creerGroupeDepuisFaces(modeleVide(), [[carre(0, 0, 0.4, 0.3), [...carre(0.05, 0.05, 0.1)].reverse(), [...carre(0.25, 0.1, 0.05)].reverse()], [carre(0.05, 0.05, 0.1)]]);
  const modele = { ...g.modele, definitions: { ...g.modele.definitions, [g.definition]: { ...g.modele.definitions[g.definition]!, donnees: { fabrication: { gabarit: true, classes: {} } } } } };

  it("extérieur, intérieur et gravure : trois calques distincts dans le DXF relu et trois groupes dans le SVG, en millimètres", () => {
    expect(contoursGabarit(modele, g.definition).map((c) => c.classe).sort()).toEqual(["exterieure", "gravure", "interieure"]);
    const entites = polylignes(dxfGabarit(modele, g.definition));
    const largeur = (calque: string) => {
      const liste = entites.filter((e) => e.calque === calque);
      expect(liste, calque).toHaveLength(1);
      return Math.max(...liste[0]!.x) - Math.min(...liste[0]!.x);
    };
    expect(entites).toHaveLength(3);
    expect(largeur("DECOUPE_EXTERIEURE")).toBeCloseTo(400, 3);
    expect(largeur("DECOUPE_INTERIEURE")).toBeCloseTo(50, 3);
    expect(largeur("GRAVURE")).toBeCloseTo(100, 3);
    const svg = svgGabarit(modele, g.definition);
    for (const classe of ["exterieure", "interieure", "gravure"]) expect(svg.match(new RegExp(`<g id="${classe}"`, "g"))).toHaveLength(1);
  });

  it("une pièce sans gravure n'annonce aucun calque de gravure", () => {
    const seul = creerGroupeDepuisFaces(modeleVide(), [[carre(0, 0, 0.4, 0.3)]]);
    const plat = mettreAPlat(seul.modele, [seul.occurrence]);
    expect(polylignes(dxfGabarit(plat.modele, plat.definition)).map((e) => e.calque)).toEqual(["DECOUPE_EXTERIEURE"]);
  });

  it("prépare trois calques distincts pour le 3DM; l’export SKP reste absent", async () => {
    const traces: TraceDecoupe[] = contoursGabarit(modele, g.definition).map((c) => {
      if (c.classe !== "exterieure" && c.classe !== "interieure" && c.classe !== "gravure") throw new Error(c.classe);
      return { classe: c.classe, points: c.points.map(({ x, y }) => ({ x: x * 1000, y: y * 1000 })), ferme: true };
    });
    const calques = calques3dm(traces);
    expect(calques.map((c) => c.nom)).toEqual(["DECOUPE_EXTERIEURE", "DECOUPE_INTERIEURE", "GRAVURE"]);
    expect(calques.every((c) => c.courbes.length === 1 && c.courbes[0]!.points.length >= 4)).toBe(true);
    calques.forEach((calque, i) => {
      const x = calque.courbes[0]!.points.map((p) => p.x);
      expect(Math.max(...x) - Math.min(...x)).toBeCloseTo([400, 50, 100][i]!, 3);
    });
    expect(Object.keys(await import("./index.js")).filter((n) => /skp/i.test(n))).toEqual([]);
  });
});
