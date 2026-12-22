/** Plan à lire : murs réunis aux angles et noms de locaux d'étages superposés ; rien ne change sans l'option. */
import { describe, expect, it } from "vitest";
import { contoursMursReunis, studioPlanArchitecture } from "./architecture/plan.js";
import { applyStudioCommands } from "./composition/commandes.js";
import { newStudioDocument } from "./composition/document.js";
import type { StudioCommand, StudioDocument } from "./composition/types.js";
import { exportStudioSvg } from "./export.js";
import { composerFeuilleStudio } from "./feuille.js";
import { studioVueNiveau } from "./vue-niveau.js";

const mur = (id: string, a: [number, number], b: [number, number], niveauId?: string) => ({ toolId: "studio.architecture.mur", params: { id, type: "wall", axis: [{ x: a[0], y: a[1] }, { x: b[0], y: b[1] }], thickness: 0.2, height: 3, base: 0, justification: "center", ...(niveauId ? { niveauId } : {}) } });
const doc = (cs: unknown[]): StudioDocument => applyStudioCommands(newStudioDocument("d"), cs as StudioCommand[]);
const local = (id: string, niveauId: string, nom: string) => ({ toolId: "studio.dessin.polyligne", params: { id, type: "polyline", closed: true, niveauId, points: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }], local: { numero: "01", nom, usage: null, vides: [], base: 0, surfaceSource: null, hauteur: null, origineHauteur: null } } });
const niveau = (id: string, cote: number) => ({ toolId: "studio.niveau.definir", params: { id, nom: id, cote } });
const FEUILLE = { format: "A3", orientation: "paysage", scale: 50, architecture: true } as const;

describe("murs réunis", () => {
  const croix = doc([mur("a", [-2, 0], [2, 0]), mur("b", [0, -2], [0, 2])]);
  it("au croisement, aucun trait ne traverse l'autre mur", () => {
    const traits = [...contoursMursReunis(studioPlanArchitecture(croix.architecture).murs).values()].flat();
    for (const [p, q] of traits) { const m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; expect(Math.abs(m.x) < 0.099 && Math.abs(m.y) < 2 - 0.001 && Math.abs(m.y) < 0.101).toBe(false); }
    // Quatre branches : deux longs côtés et un bout chacune.
    expect(traits.reduce((l, [p, q]) => l + Math.hypot(q.x - p.x, q.y - p.y), 0)).toBeCloseTo(4 * (2 * 1.9 + 0.2), 6);
  });
  it("deux étages superposés gardent chacun leur contour", () => {
    const d = doc([niveau("n1", 0), niveau("n2", 3), mur("a", [-2, 0], [2, 0], "n1"), mur("b", [0, -2], [0, 2], "n2")]);
    const r = contoursMursReunis(studioPlanArchitecture(d.architecture).murs);
    expect([r.get("a")!.length, r.get("b")!.length]).toEqual([4, 4]);
  });
  it("SVG et feuille : seulement sur demande", () => {
    expect(exportStudioSvg(croix)).toContain("<polygon");
    expect(exportStudioSvg(croix)).toBe(exportStudioSvg(croix, {}));
    const svg = exportStudioSvg(croix, { lisible: true });
    expect(svg).not.toContain("<polygon");
    expect(svg.match(/data-architecture="wall"/g)).toHaveLength(2);
    const traits = (o: object) => composerFeuilleStudio(croix, { ...FEUILLE, ...o }).drawing.flatMap((c) => c.primitives).length;
    // Deux rectangles de quatre côtés, puis quatre branches de trois traits.
    expect([traits({}), traits({ lisible: true })]).toEqual([8, 12]);
    expect(() => composerFeuilleStudio(croix, { ...FEUILLE, lisible: 1 as never })).toThrow();
  });
});

describe("noms des locaux de plusieurs étages", () => {
  const d = doc([niveau("n1", 0), niveau("n2", 3), local("l1", "n1", "Séjour"), local("l2", "n2", "Chambre")]);
  const caches = (s: string) => (s.match(/<text display="none" data-local=/g) ?? []).length, noms = (s: string) => (s.match(/<text[^>]*data-local=/g) ?? []).length;
  it("superposés, ils sont masqués et gardés dans le fichier ; un seul étage les écrit ; sans l'option, rien ne change", () => {
    const tous = exportStudioSvg(d, { lisible: true }), un = exportStudioSvg(studioVueNiveau(d, "n1"), { lisible: true });
    expect([noms(tous), caches(tous)]).toEqual([2, 2]);
    expect([noms(un), caches(un)]).toEqual([1, 0]);
    expect(caches(exportStudioSvg(d))).toBe(0);
  });
  it("feuille : le nom d'un seul étage s'écrit, ceux de deux étages jamais, et aucun sans l'option", () => {
    const textes = (x: StudioDocument, o: object) => composerFeuilleStudio(x, { ...FEUILLE, ...o }).drawing.flatMap((c) => c.primitives).flatMap((p) => (p.type === "texte" ? [p.texte] : []));
    expect(textes(studioVueNiveau(d, "n1"), { lisible: true })).toEqual(["01 Séjour"]);
    expect(textes(d, { lisible: true })).toEqual([]);
    expect(textes(studioVueNiveau(d, "n1"), {})).toEqual([]);
  });
});
