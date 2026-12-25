/** (C03-081) Débit des barres de profilés : plan compté à la main, groupes par source, rien de placé sans saisie. */
import { describe, expect, it } from "vitest";
import { type LigneDebit, listeDebit } from "./debit.js";
import { type Modele, ajouterSegment, grouper, mettreAEchelle, modeleVide, numeroterPieces, poserPiece, poserPiecesSurAretes } from "./geometrie-libre.js";
import { type DebitBarres, NOTE_CHUTE_BARRES, PIECES_BARRES_MAX, cleGroupeBarres, optimiserBarres, texteMotifBarres, texteSignalementBarres } from "./optimisation-barres.js";
import { PLACEMENT_DEFAUT, type SectionProfil, type SourceSection } from "./profiles.js";
import { v3 } from "./vecteur.js";

/** Sections d'essai (données du test) : rectangles centrés de h × b. */
const rect = (h: number, b: number): SectionProfil => ({ exterieur: [{ y: -h / 2, z: -b / 2 }, { y: h / 2, z: -b / 2 }, { y: h / 2, z: b / 2 }, { y: -h / 2, z: b / 2 }], trous: [] });
const S = rect(0.1, 0.05);
const SAISIE: SourceSection = { genre: "saisie" };
const CAT = (source: string): SourceSection => ({ genre: "catalogue", source, edition: "2026", page: "1", ligne: "2" });

/** Pièces droites posées côte à côte, repérées P1, P2… dans l'ordre donné. */
function pieces(longueurs: readonly number[], o: { m?: Modele; section?: SectionProfil; designation?: string; source?: SourceSection; prefixe?: string } = {}): Modele {
  let m = o.m ?? modeleVide();
  const reperes: { occurrence: string; repere: string }[] = [];
  const y0 = Object.keys(m.racine.occurrences).length;
  longueurs.forEach((L, i) => {
    const r = poserPiece(m, { a: v3(0, y0 + i, 0), b: v3(L, y0 + i, 0) }, o.section ?? S, PLACEMENT_DEFAUT, { designation: o.designation ?? "Rect d'essai", source: o.source ?? SAISIE });
    m = r.modele;
    reperes.push({ occurrence: r.occurrence, repere: `${o.prefixe ?? "P"}${i + 1}` });
  });
  return numeroterPieces(m, reperes).modele;
}

/** Même longueur de barre saisie pour tous les groupes. */
const debiter = (m: Modele, barre: number | null, trait: number | null, lignes: readonly LigneDebit[] = listeDebit(m)): DebitBarres[] =>
  optimiserBarres(m, lignes, { longueurs: new Map(barre === null ? [] : lignes.map((l) => [cleGroupeBarres(l), barre])), trait });
const plan = (d: DebitBarres) => d.barres.map((b) => b.pieces.map((p) => p.repere));
const rienDePlace = { barres: [], tropLongues: [], chute: null, tauxChute: null };

/** Pièces + traits entre elles + chute = barre, et aucune pièce ne chevauche la précédente. */
function verifierBarres(d: DebitBarres, trait: number): void {
  for (const b of d.barres) {
    expect(b.pieces.reduce((s, p) => s + p.longueur, 0) + (b.pieces.length - 1) * trait + b.chute).toBeCloseTo(d.longueurBarre!, 9);
    let fin = -trait;
    for (const p of b.pieces) {
      expect(p.position).toBeCloseTo(fin + trait, 9);
      fin = p.position + p.longueur;
    }
  }
  expect(d.barres.reduce((s, b) => s + b.pieces.length, 0) + d.tropLongues.length).toBe(d.pieces);
}

describe("débit des barres de profilés (C03-081)", () => {
  it("cas compté à la main : barres de 6 m, trait de 5 mm", () => {
    // Triées : 3,5 (P2), 3 (P1), 2,4 (P4), 2 (P3), 1 (P5).
    // Barre 1 : 3,5 + 2,4 = 5,905 avec le trait, reste 0,095. Barre 2 : 3 + 2 = 5,005 ; + 1 = 6,010 > 6, reste 0,995.
    // Barre 3 : 1, reste 5.
    const [d, ...reste] = debiter(pieces([3, 3.5, 2, 2.4, 1]), 6, 0.005);
    expect(reste).toEqual([]);
    expect(d).toMatchObject({ designation: "Rect d'essai", source: SAISIE, longueurBarre: 6, nonEvalue: null, pieces: 5, tropLongues: [], signalements: [] });
    expect(plan(d!)).toEqual([["P2", "P4"], ["P1", "P3"], ["P5"]]);
    expect(d!.barres[0]!.pieces.map((p) => p.position)).toEqual([0, expect.closeTo(3.505, 9)]);
    expect(d!.barres.map((b) => b.chute)).toEqual([expect.closeTo(0.095, 9), expect.closeTo(0.995, 9), expect.closeTo(5, 9)]);
    expect(d!.chute).toBeCloseTo(6.09, 9);
    expect(NOTE_CHUTE_BARRES).toBe("la chute comprend le trait de la dernière coupe");
    expect(d!.tauxChute).toBeCloseTo(6.09 / 18, 9);
    verifierBarres(d!, 0.005);
  });

  it("le trait de scie peut demander une barre de plus ; un trait de 0 saisi est admis", () => {
    const m = pieces([3, 3]);
    const sans = debiter(m, 6, 0)[0]!;
    expect([sans.barres.length, sans.chute, sans.tauxChute]).toEqual([1, 0, 0]);
    const avec = debiter(m, 6, 0.004)[0]!;
    expect(avec.barres).toHaveLength(2);
    expect(avec.chute).toBeCloseTo(6, 9);
    verifierBarres(sans, 0);
    verifierBarres(avec, 0.004);
  });

  it("une pièce égale à la barre l'occupe seule ; une pièce trop longue est mise à part, sans barre ni coupe", () => {
    const d = debiter(pieces([6, 6.001, 1]), 6, 0.003)[0]!;
    expect(plan(d)).toEqual([["P1"], ["P3"]]);
    expect(d.barres[0]!.chute).toBe(0);
    expect(d.tropLongues.map((p) => [p.repere, p.longueur])).toEqual([["P2", 6.001]]);
    verifierBarres(d, 0.003);
    const toutes = debiter(pieces([7]), 6, 0.003)[0]!;
    expect(toutes).toMatchObject({ nonEvalue: null, barres: [], chute: null, tauxChute: null });
    expect(toutes.tropLongues).toHaveLength(1);
  });

  it("même désignation, deux sources ou deux sections : groupes séparés, chacun avec sa longueur de barre", () => {
    let m = pieces([2], { source: CAT("Catalogue A"), prefixe: "A" });
    m = pieces([2], { m, source: CAT("Catalogue B"), prefixe: "B" });
    m = pieces([2], { m, source: CAT("Catalogue B"), section: rect(0.12, 0.05), prefixe: "C" });
    const l = listeDebit(m);
    expect(l).toHaveLength(3);
    const [a, b, c] = l.map(cleGroupeBarres);
    expect(new Set([a, b, c]).size).toBe(3);
    const r = optimiserBarres(m, l, { longueurs: new Map([[a!, 6], [b!, 4]]), trait: 0 });
    expect(r.map((d) => [d.longueurBarre, d.nonEvalue, plan(d).length])).toEqual([[6, null, 1], [4, null, 1], [null, "sans-longueur", 0]]);
  });

  it("longueurs et angles différents d'un même profil partagent leurs barres ; le biais est signalé, jamais compté", () => {
    // Cadre 4 × 3 m à onglets : quatre pièces, deux lignes de débit, un seul groupe.
    let m = modeleVide();
    const Q = [v3(0, 0, 0), v3(4, 0, 0), v3(4, 3, 0), v3(0, 3, 0)];
    for (let i = 0; i < 4; i++) m = ajouterSegment(m, Q[i]!, Q[(i + 1) % 4]!).modele;
    m = poserPiecesSurAretes(m, Object.keys(m.racine.aretes), S, PLACEMENT_DEFAUT, { designation: "Rect d'essai", source: SAISIE }).modele;
    const [d, ...reste] = debiter(m, 7.01, 0.01);
    expect(reste).toEqual([]);
    expect(d!.signalements).toEqual(["biais"]);
    expect(d!.barres.map((b) => b.pieces.map((p) => p.longueur))).toEqual([[4, 3], [4, 3]]);
    expect(d!.barres[0]!.pieces[0]!.angles.map((x) => Math.round(x * 1e6) / 1e6)).toEqual([45, 45]);
    expect(d!.chute).toBeCloseTo(0, 9);
    expect(texteSignalementBarres("biais")).toBe("longueur à l'axe, surlongueur de biais non comptée");
  });

  it("une pièce recoupée par un profil est placée à sa longueur à l'axe, et signalée", () => {
    const m = pieces([2]);
    const d = Object.values(m.definitions).find((x) => x.piece)!;
    const recoupee: Modele = { ...m, definitions: { ...m.definitions, [d.id]: { ...d, piece: { ...d.piece!, coupesProfil: 1 } } } };
    expect(debiter(recoupee, 6, 0)[0]).toMatchObject({ nonEvalue: null, signalements: ["recoupee"] });
  });

  it("« non évalué » avec son motif, et rien de placé : saisies absentes ou refusées", () => {
    const m = pieces([2, 1]);
    const cas: [number | null, number | null, string][] = [
      [null, 0.003, "sans-longueur"],
      [0, 0.003, "longueur-invalide"],
      [-6, 0.003, "longueur-invalide"],
      [Number.NaN, 0.003, "longueur-invalide"],
      [6, null, "sans-trait"],
      [6, -0.001, "trait-invalide"],
      [6, Number.NaN, "trait-invalide"],
      [6, Number.POSITIVE_INFINITY, "trait-invalide"],
    ];
    for (const [barre, trait, motif] of cas) expect(debiter(m, barre, trait)[0], `${barre} / ${trait}`).toMatchObject({ nonEvalue: motif, pieces: 2, ...rienDePlace });
    for (const x of ["sans-longueur", "longueur-invalide", "sans-trait", "trait-invalide", "echelle", "plafond"] as const) expect(texteMotifBarres(x)).toMatch(/^non évalué : /);
  });

  it("une pièce mise à l'échelle rend son groupe non évalué, pas les autres", () => {
    let m = pieces([2, 1]);
    const g = grouper(m, [Object.keys(m.racine.occurrences)[0]!]);
    m = mettreAEchelle(g.modele, [g.occurrence], v3(0, 0, 0), { x: 2, y: 1, z: 1 }).modele;
    m = pieces([1], { m, designation: "Autre", prefixe: "A" });
    const r = debiter(m, 6, 0);
    expect(r.find((d) => d.designation === "Rect d'essai")).toMatchObject({ nonEvalue: "echelle", pieces: 2, ...rienDePlace });
    expect(r.find((d) => d.designation === "Autre")).toMatchObject({ nonEvalue: null, pieces: 1 });
  });

  it("au-delà du plafond, rien n'est placé ; au plafond, tout l'est", () => {
    const m = pieces([1]);
    const l = listeDebit(m)[0]!;
    const n = (k: number): LigneDebit[] => [{ ...l, nombre: k, chemins: Array.from({ length: k }, () => l.chemins[0]!) }];
    expect(debiter(m, 6, 0, n(PIECES_BARRES_MAX + 1))[0]).toMatchObject({ nonEvalue: "plafond", ...rienDePlace });
    const d = debiter(m, 6, 0, n(PIECES_BARRES_MAX))[0]!;
    expect(d.nonEvalue).toBeNull();
    expect(d.barres).toHaveLength(334);
  });

  it("ordre stable : même plan, quel que soit l'ordre des lignes ; repères rangés comme des nombres", () => {
    const m = pieces([2, 1.5, 2, 1, 2, 1.5, 2, 1, 2, 2]);
    const l = listeDebit(m);
    const a = debiter(m, 6, 0.004);
    expect(debiter(m, 6, 0.004)).toEqual(a);
    expect(debiter(m, 6, 0.004, [...l].reverse())).toEqual(a);
    expect(plan(a[0]!)[0]).toEqual(["P1", "P3", "P2"]);
    expect(a[0]!.barres.flatMap((b) => b.pieces).filter((p) => p.longueur === 2).map((p) => p.repere)).toEqual(["P1", "P3", "P5", "P7", "P9", "P10"]);
    verifierBarres(a[0]!, 0.004);
  });

  it("aucune ligne : aucun groupe", () => {
    expect(debiter(modeleVide(), 6, 0.003)).toEqual([]);
  });
});
