import { describe, expect, it } from "vitest";
import { motifParametrique, type ParametresMatiere } from "@parcours/sandbox-planche-model";
import { translationsUtiles } from "./parametrique-image";

const dans = (x: number, y: number, pts: readonly (readonly [number, number])[]) => {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]!, [xj, yj] = pts[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};

/** Part de la tuile couverte par les éléments posés aux translations retenues (échantillonnage régulier). */
function couverture(p: ParametresMatiere): number {
  const mo = motifParametrique(p)!;
  const polys = mo.elements.flatMap((e) => translationsUtiles(e.pts, mo.largeur, mo.hauteur).map(([i, k]) => e.pts.map(([x, y]) => [x + i * mo.largeur, y + k * mo.hauteur] as const)));
  let n = 0, couverts = 0;
  for (let a = 0.5; a < 60; a++)
    for (let b = 0.5; b < 60; b++) {
      n++;
      if (polys.some((q) => dans((a / 60) * mo.largeur, (b / 60) * mo.hauteur, q))) couverts++;
    }
  return couverts / n;
}

const lames = { genre: "parquet", longueur: 0.4, hauteur: 0.07, joint: 0, couleurs: ["#c49a68"], couleurJoint: "#7a5530", graine: 0 } as const;

describe("F12 lot 7a : image des matières paramétriques (relecture Codex de #728)", () => {
  it("bâton rompu et point de Hongrie sans joint : toute la tuile est couverte par les lames", () => {
    expect(couverture({ ...lames, appareil: "baton-rompu" })).toBeGreaterThan(0.995);
    expect(couverture({ ...lames, appareil: "hongrie", angle: 45 })).toBeGreaterThan(0.995);
  });

  it("un élément dans la tuile garde au moins sa propre position", () => {
    expect(translationsUtiles([[0.1, 0.1], [0.2, 0.1], [0.2, 0.2]], 1, 1)).toContainEqual([0, 0]);
  });
});
