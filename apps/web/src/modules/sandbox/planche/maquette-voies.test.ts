/** GEO-122, GEO-123, GWS-280 (E88) — routes, site, ponts et division d'une maquette, avec le vrai moteur manifold-3d. */
import {
  defautsMaillagesImpression, diviserSurPlateau, hauteurRelief, maquetteVoies, solideDuRelief, volumeDuMaillage,
  type AdaptateurBooleens, type DemandeMaquette, type Maillage, type Point2, type TraceMaquette,
} from "@parcours/sandbox-planche-model";
import { beforeAll, describe, expect, it } from "vitest";
import { chargerBooleens } from "./booleens-manifold";

let moteur: AdaptateurBooleens;
beforeAll(async () => { moteur = await chargerBooleens(); });

/** Cas fabriqué : 100 × 80 m, pente de 10 % vers l'est depuis 250 m, posé loin de l'origine et tourné de `tour`. */
const poser = (x: number, y: number, tour = 0): Point2 => ({ x: 500 + x * Math.cos(tour) - y * Math.sin(tour), y: -90 + x * Math.sin(tour) + y * Math.cos(tour) });
const pente = (x: number) => 250 + 0.1 * x;
const grille = (tour = 0, z: (x: number, y: number) => number = pente) => Array.from({ length: 9 }, (_, i) => Array.from({ length: 11 }, (_, j) => ({ ...poser(j * 10, i * 10, tour), z: z(j * 10, i * 10) })));
const ligne = (points: readonly (readonly [number, number])[], tour = 0) => points.map(([x, y]) => poser(x, y, tour));
const RUE = ligne([[40, -5], [40, 85]]);
const demande = (d: Partial<DemandeMaquette>): DemandeMaquette => ({ grille: grille(), voies: [], ponts: [], site: null, reglages: { socleM: 5 }, ...d });
const lire = (d: Partial<DemandeMaquette>) => { const r = maquetteVoies(demande(d), moteur); if (!r.ok) throw new Error(r.motif); return r; };
/** Maillage nu : `facesParTriangle` n'a pas le même type selon qui le produit. */
const nu = ({ positions, triangles }: Pick<Maillage, "positions" | "triangles">): Maillage => ({ positions, triangles });
const volume = (m: Pick<Maillage, "positions" | "triangles">) => volumeDuMaillage(nu(m));
const PLEIN = 100 * 80 * (5 + 5);
const aire = (t: TraceMaquette) => Math.abs(t.points.reduce((s, a, i) => { const b = t.points[(i + 1) % t.points.length]!; return s + a.x * b.y - b.x * a.y; }, 0) / 2);
const cotes = (m: Maillage) => [0, 1, 2].map((a) => { const v = m.positions.filter((_, i) => i % 3 === a); return [Math.min(...v), Math.max(...v)] as const; });
const ferme = (m: Maillage) => expect(defautsMaillagesImpression([{ ...m, id: "x", nom: "x", genre: "racine", solide: false, volume: volume(m), chemin: [], facesParTriangle: [] }])).toEqual({ ouverts: [], nonMesurables: [], volumesNuls: [] });

describe("routes d'une maquette (GEO-122)", () => {
  it("creusée : toute la largeur descend de la profondeur saisie, en suivant le terrain", () => {
    const r = lire({ voies: [{ id: "a", axe: RUE, largeurM: 4, mode: "creusee" }], reglages: { socleM: 5, profondeurCreuseeM: 0.5 } });
    expect(volume(r.relief)).toBeCloseTo(PLEIN - 4 * 80 * 0.5, 1);
    for (const [x, creux] of [[37.9, 0], [38.1, 0.5], [40, 0.5], [41.9, 0.5], [42.1, 0]] as const)
      expect(hauteurRelief(r.relief, { x, y: 33 })).toBeCloseTo(5 + 0.1 * x - creux, 4);
    expect(r.encastrees).toEqual([]);
    expect(new Set(r.traces.map((t) => t.calque))).toEqual(new Set(["VOIES_CREUSEES"]));
    ferme(r.relief);
  });
  it("encastrée : la pièce remplit le creux au jeu près et affleure le terrain", () => {
    const r = lire({ voies: [{ id: "a", axe: ligne([[40, 10], [40, 70]]), largeurM: 4, mode: "encastree" }], reglages: { socleM: 5, encastrement: { profondeurM: 1, jeuM: 0.25 } } });
    expect(volume(r.relief)).toBeCloseTo(PLEIN - 4 * 60 * 1, 1);
    expect(r.encastrees.map((p) => [p.id, p.calque])).toEqual([["V1", "VOIES_ENCASTREES"]]);
    const piece = r.encastrees[0]!.maillage;
    expect(volume(piece)).toBeCloseTo(3.5 * 59.5 * 1, 1);
    expect(hauteurRelief(piece, { x: 40, y: 40 })).toBeCloseTo(9, 4);
    expect(cotes(piece)[0]).toEqual([expect.closeTo(38.25, 4), expect.closeTo(41.75, 4)]);
    expect(cotes(piece)[1]).toEqual([expect.closeTo(10.25, 4), expect.closeTo(69.75, 4)]);
    ferme(piece);
  });
  it("gravée : une rainure suit le contour, le milieu de la route reste en place", () => {
    const r = lire({ voies: [{ id: "a", axe: ligne([[40, 10], [40, 70]]), largeurM: 4, mode: "gravee" }], reglages: { socleM: 5, gravure: { profondeurM: 0.4, largeurM: 0.5 } } });
    expect(volume(r.relief)).toBeCloseTo(PLEIN - 2 * (4 + 60) * 0.5 * 0.4, 1);
    expect(hauteurRelief(r.relief, { x: 40, y: 40 })).toBeCloseTo(9, 4);
    expect(hauteurRelief(r.relief, { x: 38, y: 40 })).toBeCloseTo(8.8 - 0.4, 4);
    expect(r.traces).toHaveLength(1);
    expect(r.traces[0]).toMatchObject({ calque: "VOIES_GRAVEES", ferme: true });
    expect(aire(r.traces[0]!)).toBeCloseTo(240, 3);
  });
  it("chaque mode reste sur son calque ; deux routes qui se croisent ne font qu'un creux", () => {
    const croix = [{ id: "a", axe: RUE, largeurM: 4, mode: "creusee" }, { id: "b", axe: ligne([[-5, 40], [105, 40]]), largeurM: 6, mode: "creusee" }] as const;
    const r = lire({ voies: [...croix, { id: "c", axe: ligne([[70, 5], [90, 5]]), largeurM: 2, mode: "gravee" }, { id: "d", axe: ligne([[70, 70], [90, 70]]), largeurM: 3, mode: "encastree" }],
      reglages: { socleM: 5, profondeurCreuseeM: 0.5, gravure: { profondeurM: 0.2, largeurM: 0.2 }, encastrement: { profondeurM: 1, jeuM: 0 } } });
    expect(volume(r.relief)).toBeCloseTo(PLEIN - (4 * 80 + 6 * 100 - 24) * 0.5 - 2 * 22 * 0.2 * 0.2 - 60, 0);
    expect(new Set(r.traces.map((t) => t.calque))).toEqual(new Set(["VOIES_CREUSEES", "VOIES_ENCASTREES", "VOIES_GRAVEES"]));
    // Les quatre quarts du croisement, coupés au bord de la maquette : aucun trait sur le bord lui-même.
    const creusees = r.traces.filter((t) => t.calque === "VOIES_CREUSEES");
    expect(creusees.map((t) => [t.ferme, t.points.length])).toEqual(Array(4).fill([false, 3]));
  });
  it("un virage garde sa largeur, un angle très fermé ne part pas en pointe", () => {
    const equerre = lire({ voies: [{ id: "a", axe: ligne([[20, 20], [60, 20], [60, 60]]), largeurM: 4, mode: "creusee" }], reglages: { socleM: 5, profondeurCreuseeM: 0.5 } });
    expect(PLEIN - volume(equerre.relief)).toBeCloseTo((40 * 4 + 40 * 4) * 0.5, 1);
    const epingle = lire({ voies: [{ id: "a", axe: ligne([[20, 40], [60, 40], [20, 42]]), largeurM: 4, mode: "creusee" }], reglages: { socleM: 5, profondeurCreuseeM: 0.5 } });
    expect(Math.max(...epingle.traces.flatMap((t) => t.points.map((p) => p.x)))).toBeLessThan(62.01);
  });
  it("le nord tourné ne change ni les volumes ni les hauteurs", () => {
    const voie = (tour: number) => lire({ grille: grille(tour), voies: [{ id: "a", axe: ligne([[20, 20], [60, 20], [60, 60]], tour), largeurM: 4, mode: "encastree" }], reglages: { socleM: 5, encastrement: { profondeurM: 1, jeuM: 0.25 } } });
    const droit = voie(0), tourne = voie(0.6);
    expect(volume(tourne.relief)).toBeCloseTo(volume(droit.relief), 0);
    expect(volume(tourne.encastrees[0]!.maillage)).toBeCloseTo(volume(droit.encastrees[0]!.maillage), 1);
    expect(tourne.empriseM).toEqual([expect.closeTo(100, 6), expect.closeTo(80, 6)]);
  });
  it("largeur absente, axe illisible, route hors du site, jeu trop grand : dits, jamais inventés", () => {
    const r = lire({ voies: [{ id: "sans", axe: RUE, largeurM: null, mode: "creusee" }, { id: "point", axe: ligne([[40, 40]]), largeurM: 4, mode: "creusee" }, { id: "loin", axe: ligne([[200, 0], [200, 80]]), largeurM: 4, mode: "creusee" },
      { id: "etroite", axe: RUE, largeurM: 0.4, mode: "encastree" }], reglages: { socleM: 5, profondeurCreuseeM: 0.5, encastrement: { profondeurM: 1, jeuM: 0.25 } } });
    expect(r.nonEvalues.map((n) => [n.id, n.motif])).toEqual([["etroite", "jeu"], ["sans", "largeur"], ["point", "axe"], ["loin", "hors-emprise"]]);
    expect(r.encastrees).toEqual([]);
  });
  it("un réglage manquant ou une profondeur qui perce le socle refuse", () => {
    const voies = [{ id: "a", axe: RUE, largeurM: 4, mode: "creusee" }] as const;
    expect(maquetteVoies(demande({ voies }), moteur)).toEqual({ ok: false, motif: "reglage", reglage: "creusee" });
    expect(maquetteVoies(demande({ voies: [{ ...voies[0], mode: "gravee" }] }), moteur)).toEqual({ ok: false, motif: "reglage", reglage: "gravure" });
    expect(maquetteVoies(demande({ voies: [{ ...voies[0], mode: "encastree" }] }), moteur)).toEqual({ ok: false, motif: "reglage", reglage: "encastrement" });
    expect(maquetteVoies(demande({ voies, reglages: { socleM: 5, profondeurCreuseeM: 5 } }), moteur)).toEqual({ ok: false, motif: "profondeur", profondeurM: 5, socleM: 5 });
    expect(maquetteVoies(demande({ voies, reglages: { socleM: 0, profondeurCreuseeM: 1 } }), moteur)).toEqual({ ok: false, motif: "socle" });
    const trouee = grille().map((l, i) => l.map((p, j) => (i === 2 && j === 3 ? null : p)));
    expect(maquetteVoies(demande({ grille: trouee, voies }), moteur)).toEqual({ ok: false, motif: "lacunes", manquants: 1, total: 99 });
  });
});

describe("site et ponts (GEO-123)", () => {
  const contour = ligne([[20, 20], [60, 20], [60, 40], [40, 40], [40, 60], [20, 60]]);
  it("site creusé : la surface exacte du contour, en L, descend de la profondeur saisie", () => {
    const r = lire({ site: { contour, mode: "creuse" }, reglages: { socleM: 5, profondeurSiteM: 2 } });
    expect(PLEIN - volume(r.relief)).toBeCloseTo(1200 * 2, 0);
    expect(hauteurRelief(r.relief, { x: 30, y: 50 })).toBeCloseTo(8 - 2, 4);
    expect(hauteurRelief(r.relief, { x: 50, y: 50 })).toBeCloseTo(10, 4);
    expect(r.traces.map((t) => [t.calque, t.ferme])).toEqual([["SITE_CREUSE", true]]);
  });
  it("site gravé : seul son contour est tracé ; sans réglage, refus", () => {
    const r = lire({ site: { contour, mode: "grave" }, reglages: { socleM: 5, gravure: { profondeurM: 0.5, largeurM: 0.4 } } });
    expect(PLEIN - volume(r.relief)).toBeCloseTo(160 * 0.4 * 0.5, 1);
    expect(hauteurRelief(r.relief, { x: 30, y: 50 })).toBeCloseTo(8, 4);
    expect(maquetteVoies(demande({ site: { contour, mode: "creuse" } }), moteur)).toEqual({ ok: false, motif: "reglage", reglage: "site" });
    expect(lire({ site: { contour: contour.slice(0, 2), mode: "grave" }, reglages: { socleM: 5, gravure: { profondeurM: 0.5, largeurM: 0.4 } } }).nonEvalues).toEqual([{ genre: "site", id: "site", motif: "axe" }]);
  });
  const pont = { id: "p", axe: ligne([[30, 40], [50, 40]]), largeurM: 6, franchit: poser(40, 40), hauteurLibreM: 4.5, epaisseurM: 1 } as const;
  it("un pont est une pièce à part, à sa hauteur libre au-dessus de la voie franchie, même creusée", () => {
    const r = lire({ voies: [{ id: "a", axe: RUE, largeurM: 4, mode: "creusee" }], ponts: [pont], reglages: { socleM: 5, profondeurCreuseeM: 0.5 } });
    expect(r.ponts).toHaveLength(1);
    const p = r.ponts[0]!;
    expect([p.dessousM, p.dessusM]).toEqual([expect.closeTo(254 + 4.5, 6), expect.closeTo(254 + 5.5, 6)]);
    expect(cotes(p.maillage)[2]).toEqual([expect.closeTo(9 + 4.5, 4), expect.closeTo(9 + 5.5, 4)]);
    expect(volume(p.maillage)).toBeCloseTo(120, 2);
    expect(p.toucheTerrain).toBe(false);
    // Le relief ne garde aucune trace du pont.
    expect(volume(r.relief)).toBeCloseTo(PLEIN - 160, 1);
  });
  it("sans hauteur, épaisseur ou largeur : non évalué ; dans le terrain : dit ; au bord : coupé", () => {
    const r = lire({ ponts: [{ ...pont, id: "h", hauteurLibreM: null }, { ...pont, id: "e", epaisseurM: null }, { ...pont, id: "l", largeurM: null }, { ...pont, id: "f", franchit: poser(-20, 40) },
      { ...pont, id: "bas", axe: ligne([[30, 40], [95, 40]]), hauteurLibreM: 4 }, { ...pont, id: "bord", axe: ligne([[40, 40], [40, 120]]) }] });
    expect(r.nonEvalues.map((n) => [n.id, n.motif])).toEqual([["h", "hauteur"], ["e", "epaisseur"], ["l", "largeur"], ["f", "hors-emprise"]]);
    expect(r.ponts.map((p) => [p.id, p.toucheTerrain])).toEqual([["bas", true], ["bord", false]]);
    expect(cotes(r.ponts[1]!.maillage)[1]).toEqual([expect.closeTo(40, 4), expect.closeTo(80, 4)]);
  });
});

describe("grande pièce sur le plateau (GWS-280)", () => {
  const piece = () => { const s = solideDuRelief(grille(), 5); if (!s.ok) throw new Error(s.motif); return s.maillage; };
  const diviser = (plateau: readonly [number, number, number], m: Maillage = nu(piece())) => { const r = diviserSurPlateau(m, plateau, 500, moteur); if (!r.ok) throw new Error(r.motif); return r; };
  it("une pièce qui tient reste entière", () => {
    const r = diviser([200, 160, 30]);
    expect(r.parAxe).toEqual([1, 1, 1]);
    expect(r.blocs).toHaveLength(1);
    expect(r.tailleMm).toEqual([expect.closeTo(200, 6), expect.closeTo(160, 6), expect.closeTo(30, 6)]);
  });
  it("chaque bloc tient sur le plateau, et leur réunion redonne la pièce", () => {
    const r = diviser([90, 90, 16]);
    expect(r.parAxe).toEqual([3, 2, 2]);
    for (const b of r.blocs) { b.tailleMm.forEach((v, a) => expect(v).toBeLessThanOrEqual([90, 90, 16][a]! + 1e-3)); ferme(b.maillage); expect(cotes(b.maillage).map((c) => c[0])).toEqual([0, 0, 0]); }
    expect(r.blocs.reduce((s, b) => s + volume(b.maillage), 0)).toBeCloseTo(volume(piece()), 0);
    // Altitudes gardées : le dessus de chaque bloc du haut, remis à sa place, est celui du terrain.
    const haut = r.blocs.find((b) => b.niveau === 2 && b.colonne === 3 && b.rang === 1)!;
    expect(hauteurRelief(haut.maillage, { x: 90 - haut.origineM[0], y: 20 })! + haut.origineM[2]).toBeCloseTo(5 + 9, 4);
  });
  it("les numéros viennent de la place : ordre des triangles changé, creux ajouté, ils ne bougent pas", () => {
    const m = piece(), n = m.triangles.length / 3;
    const melange = { positions: m.positions, triangles: Array.from({ length: n }, (_, t) => m.triangles.slice(3 * (n - 1 - t), 3 * (n - t))).flat() };
    const cle = (r: ReturnType<typeof diviser>) => r.blocs.map((b) => [b.numero, b.niveau, b.rang, b.colonne, ...b.origineM.map((v) => Math.round(v * 1000))]);
    expect(cle(diviser([90, 90, 16], melange))).toEqual(cle(diviser([90, 90, 16])));
    const creuse = lire({ voies: [{ id: "a", axe: RUE, largeurM: 4, mode: "creusee" }], reglages: { socleM: 5, profondeurCreuseeM: 0.5 } }).relief;
    expect(diviser([90, 90, 16], creuse).blocs.map((b) => b.numero)).toEqual(diviser([90, 90, 16]).blocs.map((b) => b.numero));
  });
  it("une place sans matière garde son numéro, qui manque ; plusieurs morceaux sont comptés", () => {
    const pentu = solideDuRelief(grille(0, (x) => 250 + 0.4 * x), 5);
    if (!pentu.ok) throw new Error(pentu.motif);
    const r = diviser([100, 160, 23], nu(pentu.maillage));
    expect(r.parAxe).toEqual([2, 1, 4]);
    expect(r.blocs.map((b) => b.numero)).toEqual([1, 2, 3, 4, 5, 6, 8]);
    const deux = lire({ voies: [{ id: "a", axe: ligne([[20, 10], [40, 10]]), largeurM: 4, mode: "encastree" }, { id: "b", axe: ligne([[20, 50], [40, 50]]), largeurM: 4, mode: "encastree" }], reglages: { socleM: 5, encastrement: { profondeurM: 1, jeuM: 0 } } });
    expect(deux.encastrees.map((p) => [p.id, Math.round(cotes(p.maillage)[1]![0])])).toEqual([["V1", 8], ["V2", 48]]);
    expect(diviser([200, 200, 200], moteur.union(deux.encastrees[0]!.maillage, deux.encastrees[1]!.maillage)).blocs.map((b) => b.morceaux)).toEqual([2]);
  });
  it("saisie illisible, pièce vide ou trop de blocs : refus", () => {
    expect(diviserSurPlateau(nu(piece()), [0, 90, 90], 500, moteur)).toEqual({ ok: false, motif: "saisie" });
    expect(diviserSurPlateau({ positions: [], triangles: [] }, [90, 90, 90], 500, moteur)).toEqual({ ok: false, motif: "vide" });
    expect(diviserSurPlateau(nu(piece()), [10, 10, 10], 500, moteur)).toEqual({ ok: false, motif: "nombre", nombre: 960, max: 200 });
  });
});
