import { describe, expect, it } from "vitest";
import { newStudioDocument, validateStudioDocument, type StudioDocument } from "../document-2d.js";
import { STUDIO_MAX_SEGMENTS_APERCU, STUDIO_MAX_TRIANGLES_APERCU, StudioApercuTropLourd, apercuPropositionStudio, type StudioApercuProposition, type StudioEtatTrait } from "./apercu.js";

/** PLA-039 : ce qu'une proposition d'agent changerait, en plan, avant l'accord de la personne. */
const ligne = (id: string, y: number, layerId?: string) => ({ id, type: "line" as const, start: { x: 0, y }, end: { x: 4, y }, ...(layerId ? { layerId } : {}) });
const doc = (x: Partial<StudioDocument>): StudioDocument => validateStudioDocument({ ...newStudioDocument("d"), ...x });
const segments = (a: StudioApercuProposition, etat: StudioEtatTrait) => a.traits.find((t) => t.etat === etat)!.segments;

describe("PLA-039 — aperçu en plan d'une proposition", () => {
  it("[+] créé, déplacé (avec sa position d'avant), supprimé et inchangé rangés à part", () => {
    const avant = doc({ objects: [ligne("fixe", 100), ligne("bouge", 0), ligne("part", 1)] });
    const copie = structuredClone(avant);
    const a = apercuPropositionStudio(avant, doc({ objects: [ligne("fixe", 100), ligne("bouge", 2), ligne("neuf", 3)] }));
    expect(a).toMatchObject({ crees: ["neuf"], modifies: ["bouge"], supprimes: ["part"], nonDessines: [] });
    expect(segments(a, "inchange")).toEqual([[{ x: 0, y: 100 }, { x: 4, y: 100 }]]);
    expect(segments(a, "avant")).toEqual([[{ x: 0, y: 0 }, { x: 4, y: 0 }]]);
    expect(segments(a, "modifie")).toEqual([[{ x: 0, y: 2 }, { x: 4, y: 2 }]]);
    expect(segments(a, "supprime")).toEqual([[{ x: 0, y: 1 }, { x: 4, y: 1 }]]);
    expect(segments(a, "cree")).toEqual([[{ x: 0, y: 3 }, { x: 4, y: 3 }]]);
    expect(avant).toEqual(copie); // le document lu n'est pas touché
  });

  it("[+] un mur percé est modifié par l'ouverture créée, même si son enregistrement ne change pas", () => {
    const mur = { id: "m", type: "wall" as const, axis: [{ x: 0, y: 0 }, { x: 6, y: 0 }], thickness: 0.2, height: 3, base: 0, justification: "center" as const };
    const a = apercuPropositionStudio(doc({ architecture: [mur] }), doc({ architecture: [mur, { id: "o", type: "opening", hostId: "m", position: 2, width: 1, height: 2, sill: 0 }] }));
    expect(a).toMatchObject({ crees: ["o"], modifies: ["m"] });
    expect(segments(a, "avant")).toHaveLength(4);
    expect(segments(a, "modifie")).toHaveLength(8);
    expect(segments(a, "cree")).toHaveLength(2);
  });

  it("[+] un solide 3D est vu de dessus", () => {
    const a = apercuPropositionStudio(doc({}), doc({ solides: [{ id: "b", type: "box", placement: { origin: { x: 1, y: 1, z: 5 }, rotation: 0 }, width: 2, depth: 1, height: 4 }] }));
    const p = segments(a, "cree").flat();
    expect([Math.min(...p.map((q) => q.x)), Math.max(...p.map((q) => q.x)), Math.min(...p.map((q) => q.y)), Math.max(...p.map((q) => q.y))]).toEqual([1, 3, 1, 2]);
  });

  it("[−] un changement sur un calque masqué est nommé, pas dessiné ", () => {
    const layers = [{ id: "k", name: "Masqué", visible: false, locked: false }];
    const a = apercuPropositionStudio(doc({ layers }), doc({ layers, objects: [ligne("n", 0, "k")] }));
    expect(a).toMatchObject({ crees: ["n"], nonDessines: [{ id: "n", motif: "calque masqué" }] });
    expect(a.traits.every((t) => t.segments.length === 0)).toBe(true);
  });

  it("[−] trop de traits : refus, jamais un aperçu tronqué", () => {
    const n = 21, contour = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
    const lourd = doc({ graphismes: Array.from({ length: Math.ceil(STUDIO_MAX_SEGMENTS_APERCU / 5000) + n }, (_, i) => ({ id: `h${i}`, type: "hachure" as const, contour, angle: 0, espacement: 0.0201 })) });
    expect(() => apercuPropositionStudio(doc({}), lourd)).toThrow(StudioApercuTropLourd);
  });

  it("[−] triangles comptés avant tout maillage : le refus ne coûte pas le calcul", () => {
    const sommets = [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }];
    // 60 faces au niveau 4 : 15 360 triangles chacune ; seul le nombre de faces compte ici.
    const s = (id: string) => ({ id, type: "surface-subdivision" as const, sommets, faces: Array.from({ length: 60 }, () => [0, 1, 2] as [number, number, number]), niveau: 4 });
    const d = { ...doc({}), subdivisions: Array.from({ length: Math.ceil(STUDIO_MAX_TRIANGLES_APERCU / 15360) + 200 }, (_, i) => s(`s${i}`)) };
    expect(() => apercuPropositionStudio(d, d)).toThrow(StudioApercuTropLourd);
  });
});
