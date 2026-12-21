import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../client";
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
  it("un calque refusé par le serveur est déclaré non évalué, sans faire tomber les autres", () => {
    const avis = avisFondSvg({
      groupes: [{ id: "calque-a", coucheId: "a", titre: "Communes", opacite: 1, elements: [] }],
      nonEvalues: [{ coucheId: "p", titre: "Privée", motif: "refuse" }],
    }, false);
    expect(avis).toBe("Rendu simplifié sans WebGL · Calques dessinés : Communes · Non évalué (lecture refusée) : Privée");
  });
});

describe("GDE-L04b · lecture du fond", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it("transmet le filtre de chaque calque au serveur, qui l'applique avant sa borne d'objets", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => { urls.push(url); return Response.json({ zone: { id: "z", revision: 1 }, vue: [0, 0, 1, 1], calques: [] }); });
    await api.fondDiagramme("z", 1, [
      { coucheId: "a", versionId: "a1", filtre: { propriete: "code", operateur: "egal", valeur: "X 1" } },
      { coucheId: "b", versionId: "b1", filtre: null },
    ]);
    await api.fondDiagramme("z", 1, [{ coucheId: "b", versionId: "b1", filtre: null }]);
    const q = new URL(urls[0]!, "http://h").searchParams;
    expect(q.get("couches")).toBe("a:a1,b:b1");
    expect(JSON.parse(q.get("filtres")!)).toEqual([{ coucheId: "a", propriete: "code", operateur: "egal", valeur: "X 1" }]);
    expect(new URL(urls[1]!, "http://h").searchParams.has("filtres")).toBe(false);
  });
});
