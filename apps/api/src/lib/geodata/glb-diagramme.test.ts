import { describe, expect, it } from "vitest";
import { lireConteneurGlb, lireGlb, maillagesDeScene } from "@parcours/sandbox-planche-model";
import { exporterGlbDiagramme, SurfaceGlbInrepresentable, type SceneGlbDiagramme } from "./glb-diagramme.js";

const provenance = { sourceId: "source-synthetique", titre: "Témoin synthétique", producteur: "Banc de recette" };
const elevation = { mode: "vertical", reference: { id: "verticale-test", version: "v1" } } as const;
const sommets = (z: number) => new Float64Array([2_600_000.125, 24, z, 2_600_001.125, 24, z, 2_600_000.125, 25, z]);

/** Deux calques visibles avec un rang déclaré occupé par un calque masqué. */
const temoin: SceneGlbDiagramme = {
  diagrammeId: "diagramme-synthetique", revision: 1, espacementM: 0,
  repere: { id: "repere-synthetique", origine: [0, 0, 0], axes: ["est", "nord", "haut"], unite: "m",
    transformation: { id: "transformation-synthetique", version: "v1" } },
  calques: [0, 2].map(rang => ({
    rang, source: { coucheId: `calque-synthetique-${rang}`, versionId: "v1", empreinte: "a".repeat(64) },
    titreCalque: "Calque du témoin", licence: "Licence du témoin", attribution: "Attribution du témoin", provenance, elevation,
    objets: [{ sourceObjetId: "triangle", positions: sommets(2.5 + rang), indices: new Uint32Array([0, 1, 2]),
      couleur: "#1a6b70", opacite: rang === 0 ? 1 : 0.5 }],
  })),
};

describe("GDE-L11 · GLB synthétique", () => {
  it("conserve les identifiants de calque, de version et d’objet, les attributions et la provenance", () => {
    const glb = exporterGlbDiagramme(temoin);
    const json = lireConteneurGlb(glb).json;
    expect(json).toMatchObject({
      asset: { version: "2.0" },
      scenes: [{ nodes: [0] }],
      nodes: [
        { children: [1, 3], extras: { diagrammeId: temoin.diagrammeId, revision: temoin.revision, repere: temoin.repere } },
        { children: [2], translation: [0, 0, 0], extras: {
          coucheId: "calque-synthetique-0", versionId: "v1", empreinte: "a".repeat(64), rang: 0,
          titre: "Calque du témoin", licence: "Licence du témoin", attribution: "Attribution du témoin", provenance, elevation,
        } },
        { name: '["calque-synthetique-0","v1","triangle"]', extras: {
          objetId: '["calque-synthetique-0","v1","triangle"]', sourceObjetId: "triangle", coucheId: "calque-synthetique-0", versionId: "v1",
        } },
        { children: [4], translation: [0, 0, 0], extras: { coucheId: "calque-synthetique-2", versionId: "v1", rang: 2 } },
        { name: '["calque-synthetique-2","v1","triangle"]', extras: { coucheId: "calque-synthetique-2", versionId: "v1" } },
      ],
      materials: [{ doubleSided: true }, { alphaMode: "BLEND", pbrMetallicRoughness: { baseColorFactor: [expect.any(Number),
        expect.any(Number), expect.any(Number), 0.5] } }],
    });
    const relu = lireGlb(glb);
    expect(relu.objets.map(objet => objet.nom)).toEqual(['["calque-synthetique-0","v1","triangle"]',
      '["calque-synthetique-2","v1","triangle"]']);
    expect(maillagesDeScene(relu, "y").map(objet => objet.positions)).toEqual([Array.from(sommets(2.5)), Array.from(sommets(4.5))]);
  });

  it("porte l’éclatement dans les matrices des calques sans modifier les sommets", () => {
    const avant = exporterGlbDiagramme(temoin);
    const eclate = exporterGlbDiagramme({ ...temoin, espacementM: 1.25 });
    const pose = lireConteneurGlb(eclate);
    expect(pose.json).toMatchObject({ nodes: [
      { extras: { espacementM: 1.25 } }, { translation: [0, 0, 0] }, {}, { translation: [0, 0, 2.5] }, {},
    ] });
    expect(pose.bin).toEqual(lireConteneurGlb(avant).bin);
    const relu = lireGlb(eclate);
    expect(relu.objets.map(objet => objet.pose[7])).toEqual([2.5, 7]);
    const maillages = maillagesDeScene(relu, "y");
    expect(maillages.map(objet => objet.positions)).toEqual([Array.from(sommets(2.5)), Array.from(sommets(7))]);
    expect(maillages.map(objet => objet.triangles)).toEqual([[0, 1, 2], [0, 1, 2]]);
    expect(exporterGlbDiagramme(temoin)).toEqual(avant);
    expect(exporterGlbDiagramme({ ...temoin, calques: [...temoin.calques].reverse() })).toEqual(avant);
  });

  it("signale une scène vide, une présentation invalide et un objet inutilisable", () => {
    expect(() => exporterGlbDiagramme({ ...temoin, calques: [] })).toThrow(RangeError);
    expect(() => exporterGlbDiagramme({ ...temoin, espacementM: -1 })).toThrow(RangeError);
    expect(() => exporterGlbDiagramme({ ...temoin, espacementM: 1e39 })).toThrow(RangeError);
    const calque = temoin.calques[0]!;
    const objet = calque.objets[0]!;
    expect(() => exporterGlbDiagramme({ ...temoin, calques: [{ ...calque,
      objets: [{ ...objet, indices: new Uint32Array([0, 1, 3]) }],
    }] })).toThrow(RangeError);
  });

  it("refuse un objet dont une face disparaît lors de la conversion Float32", () => {
    const calque = temoin.calques[0]!;
    const objet = calque.objets[0]!;
    // Les deux composantes du témoin GEOS ont respectivement 1 m² et 0,30 m².
    const positions = new Float64Array([
      65_001, 0, 0, 65_002, 0, 0, 65_002, 1, 0, 65_001, 1, 0,
      -65_000, 0, 0, -64_999.997, 0, 0, -64_999.997, 100, 0, -65_000, 100, 0,
    ]);
    const indices = new Uint32Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    expect(positions[15]! > positions[12]!).toBe(true);
    expect(Math.fround(positions[15]! - positions[0]!)).toBe(Math.fround(positions[12]! - positions[0]!));
    expect(() => exporterGlbDiagramme({ ...temoin, calques: [{ ...calque, objets: [{ ...objet, positions, indices }] }] }))
      .toThrow(SurfaceGlbInrepresentable);
  });
});
