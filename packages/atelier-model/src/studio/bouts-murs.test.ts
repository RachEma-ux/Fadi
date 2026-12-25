/** Bouts de mur coupés en biais (angle de deux murs) : même volume, aucun creux, IFC relu à l'identique. */
import { describe, expect, it } from "vitest";
import { applyStudioCommands } from "./composition/commandes.js";
import { newStudioDocument } from "./composition/document.js";
import type { StudioCommand, StudioDocument } from "./composition/types.js";
import { exportStudioIfc } from "./ifc.js";
import { lireIfcStudio } from "./import-ifc/import-ifc.js";
import { boutsConserves, geometrieMur } from "./architecture/geometrie.js";
import { studioQuantitesArchitecture } from "./architecture/quantites.js";
import type { StudioWall } from "./architecture/types.js";

const META = { studyName: "Angles", variantName: "Variante", timestamp: "2026-12-25T00:00:00Z", key: "angles" };
const commande = (toolId: string, params: unknown) => ({ toolId, params }) as StudioCommand;
const mur = (over: Partial<StudioWall> = {}): StudioWall => ({ id: "m", type: "wall", axis: [{ x: 0, y: 0 }, { x: 4, y: 0 }], thickness: 0.2, height: 3, base: 0, justification: "center", ...over });
const poser = (...l: StudioCommand[]) => applyStudioCommands(newStudioDocument("d"), l);
const anneau = (w: StudioWall) => { const g = geometrieMur(w); if (!g.ok) throw new Error(g.raison); return g.valeur; };
const net = (p: { x: number; y: number }) => [p.x, p.y].map((v) => Math.round(v * 1e9) / 1e9 + 0);

describe("bouts de mur coupés en biais", () => {
  it("deux murs d'équerre se touchent sur toute leur coupe, sans creux ni superposition, et chacun garde son volume", () => {
    const a = mur({ bouts: { fin: -1 } }), b = mur({ id: "n", axis: [{ x: 4, y: 0 }, { x: 4, y: 3 }], bouts: { debut: 1 } });
    // Coin extérieur (4,1 ; -0,1) et coin intérieur (3,9 ; 0,1) communs aux deux murs.
    const sommets = (w: StudioWall) => anneau(w).anneau.map(net);
    for (const coin of [[4.1, -0.1], [3.9, 0.1]]) { expect(sommets(a)).toContainEqual(coin); expect(sommets(b)).toContainEqual(coin); }
    const doc = poser(commande("studio.architecture.mur", a), commande("studio.architecture.mur", b));
    const volumes = studioQuantitesArchitecture(doc.architecture!).map((q) => (q.type === "wall" ? q.volumeNet : 0));
    // Union des deux murs : 4,1 × 0,2 + 2,9 × 0,2, sur 3 m.
    expect(volumes[0]).toBeCloseTo(4 * 0.2 * 3, 9);
    expect(volumes[0]! + volumes[1]!).toBeCloseTo((4.1 + 2.9) * 0.2 * 3, 9);
  });

  it("le volume est celui du mur à bouts droits pour les trois références d'axe et plusieurs segments", () => {
    for (const justification of ["left", "center", "right"] as const) for (const axis of [mur().axis, [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }]])
      expect(anneau(mur({ justification, axis, bouts: { debut: 0.7, fin: -0.3 } })).aire).toBeCloseTo(anneau(mur({ justification, axis })).aire, 9);
  });

  it("une baie qui touche la coupe est refusée ; contre la coupe, elle passe", () => {
    const o = (position: number) => commande("studio.architecture.ouverture", { id: "o", type: "opening", hostId: "m", position, width: 1, height: 2, sill: 0 });
    const a = commande("studio.architecture.mur", mur({ bouts: { fin: -1 } }));
    expect(() => poser(a, o(2.95))).toThrow(/jonction d’angle/);
    expect(poser(a, o(2.9)).architecture).toHaveLength(2);
  });

  it("une symétrie rend l'image exacte du mur", () => {
    const w = mur({ justification: "left", bouts: { debut: 0.5, fin: -1 } }), doc = poser(commande("studio.architecture.mur", w));
    const image = applyStudioCommands(doc, [commande("studio.dessin.symetrie", { ids: ["m"], axisStart: { x: 0, y: 0 }, axisEnd: { x: 0, y: 1 }, keepSource: false })]).architecture![0] as StudioWall;
    const tri = (l: number[][]) => l.map((p) => p.join(" ")).sort();
    expect(tri(anneau(image).anneau.map(net))).toEqual(tri(anneau(w).anneau.map((p) => net({ x: -p.x, y: p.y }))));
    expect(image.bouts).toEqual({ debut: -0.5, fin: 1 });
  });

  it("modifier le tracé à un bout rend ce bout droit et garde l'autre ; changer la référence les rend droits tous deux", () => {
    const w = mur({ bouts: { debut: 1, fin: -1 } });
    expect(boutsConserves(w, w.axis, "center")).toEqual({ bouts: { debut: 1, fin: -1 } });
    expect(boutsConserves(w, [{ x: 0, y: 0 }, { x: 5, y: 0 }], "center")).toEqual({ bouts: { debut: 1 } });
    expect(boutsConserves(w, [{ x: 0, y: 0 }, { x: 4, y: 1 }], "center")).toEqual({});
    expect(boutsConserves(w, w.axis, "left")).toEqual({});
  });

  it("une coupe nulle, vide, démesurée ou inconnue est refusée", () => {
    for (const bouts of [{}, { debut: 0 }, { fin: 5 }, { fin: Number.NaN }, { milieu: 1 }]) expect(() => poser(commande("studio.architecture.mur", { ...mur(), bouts }))).toThrow();
  });
});

describe("aller-retour IFC des murs coupés", () => {
  /** Le calque d'arrivée est celui de l'import ; tout le reste doit revenir tel quel. */
  const relire = (d: StudioDocument) => {
    const l = applyStudioCommands(newStudioDocument("copie"), lireIfcStudio(exportStudioIfc(d, META)).commandes).architecture!;
    return l.map((x) => { if (x.type === "opening") return x; const { layerId: _calque, ...reste } = x; return reste; }) as typeof l;
  };
  it("mur, coupes, baies et volumes reviennent à l'identique, dans les deux sens de l'axe, mur plus épais que long compris", () => {
    for (const justification of ["left", "center", "right"] as const) for (const axis of [[{ x: 1, y: 2 }, { x: 5, y: 2 }], [{ x: 5, y: 2 }, { x: 1, y: 2 }], [{ x: 1, y: 2 }, { x: 3.4, y: 5.2 }]]) {
      for (const bouts of [{ debut: 1 }, { fin: -0.414213562 }, { debut: 0.5, fin: 0.5 }, { debut: 1, fin: -1 }]) {
        const d = poser(commande("studio.architecture.mur", mur({ axis, justification, bouts })), commande("studio.architecture.ouverture", { id: "o", type: "opening", hostId: "m", position: 1, width: 0.9, height: 2.1, sill: 0, kind: "porte" }));
        const r = relire(d);
        expect(r).toEqual(d.architecture);
        expect(studioQuantitesArchitecture(r)).toEqual(studioQuantitesArchitecture(d.architecture!));
      }
    }
    for (const bouts of [undefined, { fin: 1 }, { debut: 0.5, fin: 0.5 }]) {
      const court = poser(commande("studio.architecture.mur", mur({ axis: [{ x: 0, y: 0 }, { x: 0.25, y: 0 }], thickness: 0.3, ...(bouts ? { bouts } : {}) })));
      expect(relire(court)).toEqual(court.architecture);
    }
  });

  it("une coupe déclarée qui n'est pas celle du corps est refusée, jamais corrigée", () => {
    const d = poser(commande("studio.architecture.mur", mur({ bouts: { fin: -1 } })));
    const r = lireIfcStudio(exportStudioIfc(d, META).replace("IFCLABEL('-1')", "IFCLABEL('-0.5')"));
    expect(r.commandes.some((c) => c.toolId === "studio.architecture.mur")).toBe(false);
  });
});
