/**
 * Cas 4, lot C1, étape 6 « Dessiner à plusieurs » : report d'une opération après celles déjà enregistrées.
 */
import { describe, expect, it } from "vitest";
import { differencePlanche } from "./delta.js";
import { entreesTouchees, operationsAnnulees, reporterOperation } from "./dessin-a-plusieurs.js";
import { ajouterRectangle, modeleVide, pousserTirer } from "./geometrie-libre.js";
import { v3 } from "./vecteur.js";

const rectangle = (m: ReturnType<typeof modeleVide>, x: number) => ajouterRectangle(m, v3(x, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;

describe("dessiner à plusieurs : report d'une opération", () => {
  it("une opération qui rendrait le dessin illisible est refusée, et le dessin déjà enregistré n'est pas récrit", () => {
    const base = rectangle(modeleVide(), 0);
    const b = differencePlanche(base, rectangle(base, 5))!;
    const [cle, sommet] = Object.entries(b.racine!.sommets!)[0]!;
    const fausse = { ...b, racine: { ...b.racine, sommets: { ...b.racine!.sommets, [cle]: { ...sommet!, position: { ...sommet!.position, x: Number.NaN } } } } } as typeof b;
    expect(reporterOperation(base, [], fausse)).toEqual({ ok: false, motif: "illisible", entrees: [] });
    const faces = Object.fromEntries(Object.entries(base.racine.faces).map(([id, f]) => [id, { ...f, toJSON: () => { throw new Error("dessin entier récrit"); } }]));
    const lourd = { ...base, racine: { ...base.racine, faces } };
    expect(reporterOperation(lourd, [], b).ok).toBe(true);
  });

  it("deux rectangles tracés en même temps sur le même dessin : le second est renuméroté, les deux restent", () => {
    const base = rectangle(modeleVide(), 0);
    const a = differencePlanche(base, rectangle(base, 2))!;
    const b = differencePlanche(base, rectangle(base, 5))!;
    // Mêmes numéros pris des deux côtés.
    expect([...entreesTouchees(a)].some((e) => entreesTouchees(b).has(e))).toBe(true);
    const r = reporterOperation(base, [a], b);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Object.keys(r.modele.racine.faces)).toHaveLength(3);
    expect(Object.keys(r.modele.racine.aretes)).toHaveLength(12);
    const xs = Object.values(r.modele.racine.sommets).map((s) => s.position.x).sort((p, q) => p - q);
    expect(xs).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 5, 5, 6, 6]);
    expect(r.modele.prochainId).toBeGreaterThan(rectangle(base, 2).prochainId);
    // Rien d'enregistré avant : l'opération passe telle quelle.
    const seul = reporterOperation(base, [], b);
    expect(seul.ok && seul.delta).toEqual(b);
  });

  it("la même face changée par deux personnes : la seconde opération est refusée, entrées nommées", () => {
    const base = rectangle(modeleVide(), 0);
    const face = Object.keys(base.racine.faces)[0]!;
    const a = differencePlanche(base, pousserTirer(base, face, 1).modele)!;
    const b = differencePlanche(base, pousserTirer(base, face, 2).modele)!;
    const r = reporterOperation(base, [a], b);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.motif).toBe("conflit");
    expect(r.entrees.length).toBeGreaterThan(0);
  });

  it("annuler sa propre opération après celle d'un autre : l'inverse est reporté ; refusé si l'autre l'a touchée", () => {
    const vide = modeleVide();
    const apresMoi = rectangle(vide, 0);
    const moi = differencePlanche(vide, apresMoi)!;
    const autre = differencePlanche(apresMoi, rectangle(apresMoi, 3))!;
    const inverse = differencePlanche(apresMoi, vide)!;
    const r = reporterOperation(apresMoi, [autre], inverse);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // Mon rectangle est parti, celui de l'autre reste.
    expect(Object.values(r.modele.racine.sommets).map((s) => s.position.x).sort((p, q) => p - q)).toEqual([3, 3, 4, 4]);
    expect(moi).toBeTruthy();
    // L'autre a poussé ma face : mon annulation est refusée.
    const face = Object.keys(apresMoi.racine.faces)[0]!;
    const pousse = differencePlanche(apresMoi, pousserTirer(apresMoi, face, 1).modele)!;
    expect(reporterOperation(apresMoi, [pousse], inverse)).toMatchObject({ ok: false, motif: "conflit" });
  });
});

describe("operationsAnnulees", () => {
  it("une annulation annulée rétablit ; l'opération rétablie peut de nouveau être annulée", () => {
    expect([...operationsAnnulees([{ seq: 1, annule: null }, { seq: 2, annule: 1 }])]).toEqual([1]);
    expect([...operationsAnnulees([{ seq: 1, annule: null }, { seq: 2, annule: 1 }, { seq: 3, annule: 2 }])]).toEqual([2]);
    expect([...operationsAnnulees([{ seq: 1, annule: null }, { seq: 2, annule: 1 }, { seq: 3, annule: 2 }, { seq: 4, annule: 1 }])].sort()).toEqual([1, 2]);
  });
});
