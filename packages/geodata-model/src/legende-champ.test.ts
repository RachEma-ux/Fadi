import { describe, expect, it } from "vitest";
import type { CoucheChampScalaire } from "./champs-recit.js";
import { arrondiLecture, echelleCommune, legendeChamp } from "./legende-champ.js";

const g = (values: (number | null)[]) => ({ x0: 0, y0: 0, dx: 1, dy: 1, width: 2, height: values.length / 2, values });
const couche = (pas: (number | null)[][], nature: "estimated" | "scenario" = "estimated"): CoucheChampScalaire => ({
  id: "c", revision: "r", sorte: "scalaire", unite: "mm", repere: { crs: "EPSG:4326", axes: "x-est_y-nord" },
  resultat: { id: "c", revision: "r", unit: "mm", nature, value: null, inputs: [{ datasetId: "d", versionId: "v", artifactId: "a", rightsDecisionIds: ["q"] }], methodologyRef: "m", qualityReportId: "q" },
  pas: pas.map((v, i) => ({ instant: `2025-0${i + 1}-01T00:00:00Z`, grille: g(v) })),
});

describe("légende d'un champ (E57)", () => {
  it("une seule échelle pour tous les pas : elle ne change pas d'un mois à l'autre", () => {
    const l = legendeChamp(couche([[1, 2, 3, 4], [10, 20, 30, 40]]));
    expect(l).toEqual({ unite: "mm", min: 1, max: 40, sousMin: false, surMax: false, pas: 2 });
  });
  it("une valeur isolée n'écrase pas l'échelle, et la légende dit qu'elle la dépasse", () => {
    const l = legendeChamp(couche([[...Array.from({ length: 199 }, (_, i) => i), 9000]]))!;
    expect(l.max).toBeLessThan(200);
    expect(l).toMatchObject({ surMax: true, sousMin: true });
  });
  it("un seul arrondi pour toutes les légendes et lectures", () => {
    expect([116.245, 0.0914, 0.7416, 45.45, 1234.5, -3.424, 0].map(arrondiLecture)).toEqual([116, 0.0914, 0.742, 45.5, 1235, -3.42, 0]);
  });
  it("absence, masque et niveau illustratif : jamais une échelle inventée, jamais un zéro ajouté", () => {
    expect(legendeChamp(couche([[null, null, null, null]]))).toBeNull();
    expect(legendeChamp(couche([[1, 2, 3, 4]], "scenario"))).toBeNull();
    expect(legendeChamp(couche([[5, null, 7, null]]))).toMatchObject({ min: 5, max: 7 });
    expect(echelleCommune([{ values: [0, 5, 7], mask: [false, true, true] }])).toMatchObject({ min: 5, max: 7 });
  });
});
