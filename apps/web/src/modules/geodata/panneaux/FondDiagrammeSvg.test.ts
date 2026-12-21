import { describe, expect, it } from "vitest";
import { avisFondSvg } from "./FondDiagrammeSvg";

describe("GDE-L04b · avis du repli SVG", () => {
  it("déclare le rendu simplifié, les calques dessinés et ceux non évalués, sans rien omettre", () => {
    const avis = avisFondSvg({
      groupes: [{ id: "calque-a", coucheId: "a", titre: "Communes", opacite: 1, elements: [] }],
      nonEvalues: [{ coucheId: "b", titre: "Altitude", motif: "raster" }, { coucheId: "c", titre: "Bâtiments", motif: "volume" }],
    }, true);
    expect(avis).toBe("Rendu simplifié sans WebGL · Calques dessinés : Communes · Non évalué (raster, aucun pixel) : Altitude · Non évalué (trop d'objets) : Bâtiments · Relief non évalué");
  });
  it("pendant la lecture, ne prétend dessiner aucun calque", () => {
    expect(avisFondSvg(null, false)).toBe("Rendu simplifié sans WebGL");
  });
});
