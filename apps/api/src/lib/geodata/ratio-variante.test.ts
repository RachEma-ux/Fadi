import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { toleranceAire } from "./ratio-spatial.js";
import { definitionRatioVariante, qualifierRatioVariante, sqlRatioVariante, type AiresVariante } from "./ratio-variante.js";

const aires = (a: Partial<AiresVariante> = {}): AiresVariante => ({
  denominateur: 96, contour: 48, couverte: 68, refuses: 0, perimetre: 200, horsPerimetre: 0, empriseDeclaree: true, renseignee: 150, lacune: 50, ...a,
});

describe("emprise-couche-sur-variante/1", () => {
  it("rapporte la mesure à la variante et la couverture au périmètre d'étude", () => {
    expect(qualifierRatioVariante(aires())).toEqual({
      etat: "mesure", numerateurM2: 68, denominateurM2: 96, nonClasseM2: 28, pourcentage: 100 * (68 / 96), precision: 100 * 0.0079 * 48 / 96, couverture: 0.75,
    });
  });
  it("laisse la couverture nulle sans emprise déclarée, et la donne à 0 quand l'emprise déclarée ne touche pas le périmètre", () => {
    expect(qualifierRatioVariante(aires({ empriseDeclaree: false, renseignee: null, lacune: null }))).toMatchObject({ etat: "mesure", couverture: null });
    expect(qualifierRatioVariante(aires({ renseignee: 0, lacune: 200 }))).toMatchObject({ etat: "mesure", couverture: 0 });
  });
  it("refuse une variante qui sort du périmètre, mais pas le bruit numérique d'une limite commune", () => {
    expect(qualifierRatioVariante(aires({ horsPerimetre: 0.5 }))).toEqual({ etat: "indisponible", motif: "hors_perimetre" });
    expect(qualifierRatioVariante(aires({ horsPerimetre: 1e-8 }))).toMatchObject({ etat: "mesure" });
  });
  it("tient pour complète une emprise qui couvre tout le périmètre au bruit près, jamais une lacune réelle", () => {
    // 0,002 m² manquent sur un bord commun : l'arrondi des sommets, pas une lacune.
    expect(qualifierRatioVariante(aires({ renseignee: 199.998, lacune: 0 }))).toMatchObject({ couverture: 1 });
    expect(qualifierRatioVariante(aires({ renseignee: 200 + 1e-8, lacune: 0 }))).toMatchObject({ couverture: 1 });
    expect(qualifierRatioVariante(aires({ renseignee: 199.9, lacune: 0.1 }))).toMatchObject({ couverture: 0.9995 });
    const infime = qualifierRatioVariante(aires({ renseignee: 200, lacune: 0.001 }));
    expect(infime.etat === "mesure" && infime.couverture! < 1).toBe(true);
  });
  it.each([null, NaN, -1, 201])("refuse une emprise déclarée non mesurable : %s", renseignee => {
    expect(qualifierRatioVariante(aires({ renseignee }))).toEqual({ etat: "indisponible", motif: "incoherence" });
  });
  it("écrit dans sa définition les nombres que le calcul emploie", () => {
    const d = definitionRatioVariante;
    const nombre = (n: number) => String(n).replace(".", ",");
    for (const texte of [d.contenance, d.couverture, d.limites[0]]) expect(texte).toContain(`${nombre(d.ecartBordDegres)} degré`);
    expect(d.precision).toContain(`${nombre(d.arrondiSommetM)} m`);
    expect(d.tolerance).toContain("0,000001 m²");
    expect([toleranceAire(1), toleranceAire(1e12)]).toEqual([1e-6, 1e12 * 16 * Number.EPSILON]);
    // L'écart couvre deux arrondis en diagonale à 7 décimales, sans aller au double.
    expect(d.ecartBordDegres).toBeGreaterThan(Math.SQRT2 * 1e-7);
    expect(d.ecartBordDegres).toBeLessThan(2 * Math.SQRT2 * 1e-7);
    expect(sqlRatioVariante.split(`, ${d.ecartBordDegres})`)).toHaveLength(3);
  });
  it("garde la définition admise telle quelle : la modifier demande une révision 2 et une nouvelle décision", () => {
    // Décision : docs/workstreams/studio05/ASP-L12/ADMISSION.md.
    expect(createHash("sha256").update(JSON.stringify(definitionRatioVariante)).digest("hex")).toBe("37e9a4c9b05c5dae5dce9e4098f203c182faf8e55a7fef029eaa7b4ff7c2552e");
  });
  it("donne une précision propre à chaque variante, d'après son contour et son aire", () => {
    const precision = (contour: number, denominateur: number) => {
      const q = qualifierRatioVariante(aires({ contour, denominateur, couverte: 0 }));
      return q.etat === "mesure" ? q.precision : null;
    };
    expect(precision(400, 10_000)).toBeCloseTo(0.0316, 10);
    expect(precision(40, 100)).toBeCloseTo(0.316, 10);
    expect(qualifierRatioVariante(aires({ contour: null }))).toMatchObject({ motif: "incoherence" });
  });
  it("refuse une lacune non mesurable", () => {
    expect(qualifierRatioVariante(aires({ lacune: null }))).toEqual({ etat: "indisponible", motif: "incoherence" });
  });
  it("refuse un périmètre, une variante ou un objet non mesurable", () => {
    expect(qualifierRatioVariante(aires({ perimetre: null }))).toEqual({ etat: "indisponible", motif: "perimetre" });
    expect(qualifierRatioVariante(aires({ denominateur: null }))).toMatchObject({ motif: "denominateur" });
    expect(qualifierRatioVariante(aires({ horsPerimetre: null }))).toMatchObject({ motif: "incoherence" });
    expect(qualifierRatioVariante(aires({ refuses: 1 }))).toMatchObject({ motif: "geometries", refuses: 1 });
  });
});
