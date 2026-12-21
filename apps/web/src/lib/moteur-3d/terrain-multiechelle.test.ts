import { describe, expect, it } from "vitest";
import { maillerTerrain, type GrilleTerrain, type TuileTerrainDemandee, type TuileTerrainMaillee } from "./terrain-multiechelle";

// Plan incliné du témoin C3, utilisé ici comme grille de recette.
function grille(colonnes: number, lignes: number, lacunes: readonly number[] = [], sens = 1): GrilleTerrain {
  return Array.from({ length: lignes }, (_, ligne) => Array.from({ length: colonnes }, (_, colonne) => {
    const i = ligne * colonnes + colonne;
    const x = colonne, y = ligne * sens;
    return lacunes.includes(i) ? null : { x, y, z: 412 + 0.05 * x - 0.02 * y };
  }));
}

function tuiles(g: GrilleTerrain, demandes: readonly TuileTerrainDemandee[]): readonly TuileTerrainMaillee[] {
  const r = maillerTerrain(g, { cellulesParTuile: 4, tuiles: demandes }, 40_000);
  if (!r.ok) throw new Error(r.motif);
  return r.tuiles;
}

const gauche = { colonne: 0, ligne: 0, pas: 4 };
const droite = { colonne: 1, ligne: 0, pas: 1 };

function cotes(t: TuileTerrainMaillee, colonnes: number, colonne: number) {
  return Array.from(t.echantillons, (i, k) => ({
    i, position: Array.from(t.positions.subarray(3 * k, 3 * k + 3)),
  })).filter((p) => p.i % colonnes === colonne).sort((a, b) => a.i - b.i);
}

const trianglesSources = (t: TuileTerrainMaillee) => Array.from(t.indices, (i) => t.echantillons[i]!);

describe("A10 · tuilage calculé à partir d'une grille numérique lue", () => {
  it("partage exactement les points du bord entre une tuile grossière et une voisine fine", () => {
    const g = grille(9, 5);
    const [a, b] = tuiles(g, [gauche, droite]);
    expect(a?.indices.length).toBe(16 * 3);
    expect(b?.indices.length).toBe(32 * 3);
    expect(cotes(a!, 9, 4)).toEqual(cotes(b!, 9, 4));
    expect(cotes(a!, 9, 4).map((p) => p.i)).toEqual([4, 13, 22, 31, 40]);
    for (const t of [a!, b!]) {
      t.echantillons.forEach((i, k) => {
        const p = g[Math.floor(i / 9)]?.[i % 9];
        expect(Array.from(t.positions.subarray(3 * k, 3 * k + 3))).toEqual([p?.x, p?.y, p?.z]);
      });
    }
  });

  it("conserve exactement les triangles natifs autour d'une lacune intérieure en vue grossière", () => {
    const g = grille(5, 5, [12]);
    const [fin] = tuiles(g, [{ ...gauche, pas: 1 }]);
    const [grossier] = tuiles(g, [gauche]);
    expect(trianglesSources(grossier!)).toEqual(trianglesSources(fin!));
    expect(Array.from(grossier!.echantillons).includes(12)).toBe(false);
    expect(grossier!.indices.length).toBeLessThan(32 * 3);
  });

  it("partage le même bord ouvert quand un point de couture manque", () => {
    const [a, b] = tuiles(grille(9, 5, [22]), [gauche, droite]);
    expect(cotes(a!, 9, 4)).toEqual(cotes(b!, 9, 4));
    expect(cotes(a!, 9, 4).map((p) => p.i)).toEqual([4, 13, 31, 40]);
  });

  it("partage un point qualifié de bord même lorsque la tuile voisine n'y a aucune face", () => {
    const lacunes = Array.from({ length: 45 }, (_, i) => i).filter((i) => i % 9 <= 4 && i !== 22);
    const [a, b] = tuiles(grille(9, 5, lacunes), [gauche, droite]);
    expect(a?.indices.length).toBe(0);
    expect(cotes(a!, 9, 4)).toEqual(cotes(b!, 9, 4));
    expect(cotes(a!, 9, 4).map((p) => p.i)).toEqual([22]);
  });

  it("conserve les bords d'une tuile partielle et l'orientation ascendante des triangles", () => {
    const [a, b] = tuiles(grille(6, 5, [], -1), [gauche, { ...droite, pas: 4 }]);
    expect(cotes(a!, 6, 4)).toEqual(cotes(b!, 6, 4));
    expect(b?.indices.length).toBe(8 * 3);
    for (const tuile of [a!, b!]) {
      const s = (i: number) => tuile.positions.subarray(i * 3, i * 3 + 3);
      for (let i = 0; i < tuile.indices.length; i += 3) {
        const p = s(tuile.indices[i]!), q = s(tuile.indices[i + 1]!), r = s(tuile.indices[i + 2]!);
        expect((q[0]! - p[0]!) * (r[1]! - p[1]!) - (q[1]! - p[1]!) * (r[0]! - p[0]!)).toBeGreaterThan(0);
      }
    }
  });

  it("garde les mailles natives quand un profil se replie", () => {
    const g = grille(5, 5).map((r, y) => r.map((p, x) => x === 2 && y === 2 ? { ...p!, x: 4 } : p));
    const [fin] = tuiles(g, [{ ...gauche, pas: 1 }]);
    const [grossier] = tuiles(g, [gauche]);
    expect(trianglesSources(grossier!)).toEqual(trianglesSources(fin!));
  });

  it("refuse les rangs irréguliers, les échantillons non finis et les demandes hors limites", () => {
    const g = grille(5, 5);
    const demande = { cellulesParTuile: 4, tuiles: [gauche] };
    expect(maillerTerrain(g, demande, 24)).toEqual({ ok: false, motif: "plafond-points" });
    expect(maillerTerrain([g[0]!, g[1]!.slice(1)], demande, 40_000)).toEqual({ ok: false, motif: "grille-invalide" });
    const invalide = [{ x: 0, y: 0, z: Infinity }, g[0]![1]!, g[0]![2]!, g[0]![3]!, g[0]![4]!];
    expect(maillerTerrain([invalide, g[1]!], demande, 40_000)).toEqual({ ok: false, motif: "grille-invalide" });
    for (const tuilesDemandees of [[gauche, gauche], [droite], [{ ...gauche, pas: 0 }]]) {
      expect(maillerTerrain(g, { ...demande, tuiles: tuilesDemandees }, 40_000)).toEqual({ ok: false, motif: "tuilage-invalide" });
    }
    const vides = grille(2, 2, [0, 1, 2, 3]);
    expect(tuiles(vides, [gauche])[0]?.indices.length).toBe(0);
  });
});
