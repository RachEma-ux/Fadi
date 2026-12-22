// G21-a : solide fermé du relief d'un site (socle saisi, lacunes refusées, aucune coordonnée du site dans le STL).
import { describe, expect, it } from "vitest";
import { exporterStlImpression, maillageFerme } from "./echanges.js";
import { echelleProposeeRelief, lacunesRelief, solideDuRelief, tailleImprimeeRelief, type GrilleRelief } from "./relief-solide.js";
import { encombrementImpression } from "./impression-3d.js";

/** Grille régulière, loin de l'origine comme un site réel en mètres du dessin. */
function grille(lignes: number, colonnes: number, z: (i: number, j: number) => number, decalage = 123_456.5, inverse = false): GrilleRelief {
  return Array.from({ length: lignes }, (_, i) => Array.from({ length: colonnes }, (_, j) =>
    ({ x: decalage + 10 * j, y: decalage + (inverse ? -10 : 10) * i, z: 400 + z(i, j) })));
}

describe("G21-a · solide du relief", () => {
  it("ferme le relief : aucune arête libre, volume d'un relief plat = aire × épaisseur du socle", () => {
    for (const inverse of [false, true]) {
      const r = solideDuRelief(grille(4, 5, () => 0, 0, inverse), 2);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(maillageFerme(r.maillage.positions, r.maillage.triangles)).toBe(true);
      expect(r.maillage.volume).toBeCloseTo(30 * 40 * 2, 6);
      expect(r.empriseM).toEqual([40, 30]);
      expect(r.hauteurReliefM).toBe(0);
    }
  });

  it("garde le relief au-dessus du socle, ramené à l'origine", () => {
    const r = solideDuRelief(grille(3, 3, (i, j) => i + j), 1.5);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const z = r.maillage.positions.filter((_, k) => k % 3 === 2);
    expect(Math.min(...z)).toBe(0);
    expect(Math.max(...z)).toBeCloseTo(4 + 1.5, 9);
    expect(Math.min(...r.maillage.positions)).toBe(0);
    expect(r.hauteurReliefM).toBe(4);
  });

  it("refuse une grille avec lacunes, en disant combien de points manquent ; rien n'est comblé", () => {
    const g = grille(3, 4, () => 0).map((rang, i) => rang.map((p, j) => (i === 1 && j > 1 ? null : p)));
    expect(lacunesRelief(g)).toEqual({ manquants: 2, total: 12 });
    expect(solideDuRelief(g, 2)).toEqual({ ok: false, motif: "lacunes", manquants: 2, total: 12 });
  });

  it("refuse un socle absent ou nul et une grille irrégulière", () => {
    expect(solideDuRelief(grille(2, 2, () => 0), 0)).toEqual({ ok: false, motif: "socle" });
    expect(solideDuRelief(grille(2, 2, () => 0), Number.NaN)).toEqual({ ok: false, motif: "socle" });
    expect(solideDuRelief([[{ x: 0, y: 0, z: 0 }]], 1)).toEqual({ ok: false, motif: "grille" });
    expect(solideDuRelief([[{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }], [{ x: 0, y: 1, z: 0 }]], 1)).toEqual({ ok: false, motif: "grille" });
  });

  it("le STL ne porte ni nom de site ni coordonnée absolue", () => {
    const r = solideDuRelief(grille(3, 3, (i, j) => i * j), 2);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const stl = exporterStlImpression({ maillages: [r.maillage], omis: { aretesLibres: 0, annotations: 0 } }, 1000);
    expect(stl.ok).toBe(true);
    if (!stl.ok) return;
    expect(stl.export.contenu).not.toMatch(/123456|123 456|Site/);
    const sommets = [...stl.export.contenu.matchAll(/vertex (\S+) (\S+) (\S+)/g)].flatMap((m) => [Number(m[1]), Number(m[2]), Number(m[3])]);
    expect(Math.min(...sommets)).toBe(0);
    expect(Math.max(...sommets)).toBeLessThanOrEqual(20);
  });

  it("taille imprimée et échelle proposée, sans jamais changer l'échelle", () => {
    const r = solideDuRelief(grille(3, 3, (i) => 10 * i), 0.01);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(tailleImprimeeRelief(r.empriseM, r.hauteurReliefM, 100, 5)).toEqual([200, 200, 205]);
    const plateau = [150, 150, 100] as const;
    const n = echelleProposeeRelief(r.empriseM, r.hauteurReliefM, plateau, 5)!;
    expect(n).toBe(211);
    const t = tailleImprimeeRelief(r.empriseM, r.hauteurReliefM, n, 5);
    expect(t.every((v, i) => v <= plateau[i]!)).toBe(true);
    expect(tailleImprimeeRelief(r.empriseM, r.hauteurReliefM, n - 1, 5).some((v, i) => v > plateau[i]!)).toBe(true);
    expect(echelleProposeeRelief(r.empriseM, r.hauteurReliefM, plateau, 100)).toBeNull();
    const enc = encombrementImpression([r.maillage], [300, 300, 300], 100);
    expect(enc.ok).toBe(true);
  });

  it("nord tourné de 45° : emprise mesurée sur les côtés de la grille (repère de la pièce), pas sur la boîte tournée", () => {
    const t = (x: number, y: number) => ({ x: (x - y) / Math.SQRT2, y: (x + y) / Math.SQRT2 });
    const grille: GrilleRelief = [0, 1, 2].map((i) => [0, 1, 2].map((j) => ({ ...t(j * 50, i * 50), z: 3 })));
    const s = solideDuRelief(grille, 1);
    if (!s.ok) throw new Error(s.motif);
    expect(s.empriseM[0]).toBeCloseTo(100);
    expect(s.empriseM[1]).toBeCloseTo(100);
    expect(maillageFerme(s.maillage.positions, s.maillage.triangles)).toBe(true);
  });
});
