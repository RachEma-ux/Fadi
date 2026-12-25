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
        { children: [1, 3, 5], extras: { diagrammeId: temoin.diagrammeId, revision: temoin.revision, repere: temoin.repere } },
        { children: [2], translation: [0, 0, 0], extras: {
          coucheId: "calque-synthetique-0", versionId: "v1", empreinte: "a".repeat(64), rang: 0,
          titre: "Calque du témoin", licence: "Licence du témoin", attribution: "Attribution du témoin", provenance, elevation,
        } },
        { name: '["calque-synthetique-0","v1","triangle"]', extras: {
          objetId: '["calque-synthetique-0","v1","triangle"]', sourceObjetId: "triangle", coucheId: "calque-synthetique-0", versionId: "v1",
        } },
        { children: [4], translation: [0, 0, 0], extras: { coucheId: "calque-synthetique-2", versionId: "v1", rang: 2 } },
        { name: '["calque-synthetique-2","v1","triangle"]', extras: { coucheId: "calque-synthetique-2", versionId: "v1" } },
        { name: "camera", camera: 0 },
      ],
      materials: [{ doubleSided: true }, { alphaMode: "BLEND", pbrMetallicRoughness: { baseColorFactor: [expect.any(Number),
        expect.any(Number), expect.any(Number), 0.5] } }],
    });
    const relu = lireGlb(glb);
    expect(relu.objets.map(objet => objet.nom)).toEqual(['["calque-synthetique-0","v1","triangle"]',
      '["calque-synthetique-2","v1","triangle"]']);
    expect(maillagesDeScene(relu, "y").map(objet => objet.positions)).toEqual([Array.from(sommets(2.5)), Array.from(sommets(4.5))]);
  });

  it("écrit la caméra d’ouverture, qui tient la scène écartée (GEO-099)", () => {
    const { nodes, cameras } = lireConteneurGlb(exporterGlbDiagramme({ ...temoin, espacementM: 100 })).json as {
      nodes: { name: string; children?: number[]; camera?: number; matrix?: number[] }[];
      cameras: { type: string; orthographic: { xmag: number; ymag: number; znear: number; zfar: number } }[] };
    const noeud = nodes.at(-1)!;
    expect(nodes[0]!.children).toContain(nodes.length - 1);
    expect([noeud.name, noeud.camera, cameras.length, cameras[0]!.type]).toEqual(["camera", 0, 1, "orthographic"]);
    const m = noeud.matrix!, { xmag, ymag, znear, zfar } = cameras[0]!.orthographic;
    const axe = (i: number) => m.slice(i * 4, i * 4 + 3), produit = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i]!, 0);
    for (const i of [0, 1, 2]) for (const j of [0, 1, 2]) expect(produit(axe(i), axe(j))).toBeCloseTo(i === j ? 1 : 0, 12);
    // Sud-est, vue plongeante, haut de l'image vers le haut.
    expect(axe(2).map(Math.sign)).toEqual([1, -1, 1]);
    expect(axe(1)[2]).toBeGreaterThan(0);
    // Tous les sommets, éclatement compris, sont dans le cadre et entre les deux plans.
    for (const [z, ecart] of [[2.5, 0], [4.5, 200]] as const) {
      const p = sommets(z);
      for (let i = 0; i < p.length; i += 3) {
        const v = [p[i]! - m[12]!, p[i + 1]! - m[13]!, p[i + 2]! + ecart - m[14]!];
        expect(Math.abs(produit(v, axe(0)))).toBeLessThan(xmag);
        expect(Math.abs(produit(v, axe(1)))).toBeLessThan(ymag);
        expect(-produit(v, axe(2))).toBeGreaterThan(znear);
        expect(-produit(v, axe(2))).toBeLessThan(zfar);
      }
    }
  });

  it.each([["un-point", 270, 1.6], ["deux-points", 235, 0], ["deux-points", 35, 900]] as const)(
    "écrit la vue enregistrée à points de fuite : %s, direction %d, œil à %d m (GEO-100)", (type, azimutDeg, hauteurOeilM) => {
      const { nodes, cameras } = lireConteneurGlb(exporterGlbDiagramme({ ...temoin, vue: { type, azimutDeg, hauteurOeilM, zoom: 1, cadre: [0, 0] } })).json as {
        nodes: { matrix?: number[]; extras: object }[]; cameras: { type: string; perspective: { yfov: number; znear: number; zfar: number } }[] };
      const { matrix, extras } = nodes.at(-1)!, m = matrix!, { yfov, znear, zfar } = cameras[0]!.perspective;
      expect(cameras[0]!.type).toBe("perspective");
      expect(extras).toMatchObject({ projection: type === "un-point" ? "1 point de fuite" : "2 points de fuite", hauteurOeilM });
      // Regard horizontal : les verticales restent verticales ; l'œil est à la hauteur demandée au-dessus du point le plus bas.
      expect([m[4], m[5], m[6], m[10]]).toEqual([0, 0, 1, 0].map(v => expect.closeTo(v, 12)));
      expect(m[14]).toBeCloseTo(2.5 + hauteurOeilM, 9);
      for (const z of [2.5, 4.5]) for (let p = sommets(z), i = 0; i < p.length; i += 3) {
        const v = [p[i]! - m[12]!, p[i + 1]! - m[13]!, p[i + 2]! - m[14]!];
        const axe = (k: number) => v.reduce((s, x, j) => s + x * m[k * 4 + j]!, 0), loin = -axe(2);
        expect(loin).toBeGreaterThan(znear);
        expect(loin).toBeLessThan(zfar);
        expect(Math.max(Math.abs(axe(0)), Math.abs(axe(1))) / loin).toBeLessThan(Math.tan(yfov / 2));
      }
    });

  it("écrit une voie en lignes, sans surface ni largeur (GEO-110)", () => {
    const calque = temoin.calques[0]!;
    const voie = { sourceObjetId: "voie", positions: sommets(2.5), indices: new Uint32Array(), segments: new Uint32Array([0, 1, 1, 2]), couleur: "#1a6b70", opacite: 1 };
    const exporter = (objet: object) => exporterGlbDiagramme({ ...temoin, calques: [{ ...calque, objets: [{ ...voie, ...objet }] }] });
    const { json } = lireConteneurGlb(exporter({}));
    expect(json).toMatchObject({ meshes: [{ primitives: [{ mode: 1 }] }], accessors: [{ count: 3 }, { count: 4, type: "SCALAR" }] });
    expect(() => exporter({ segments: new Uint32Array([0, 1, 1]) })).toThrow(RangeError);
    expect(() => exporter({ segments: new Uint32Array([1, 1]) })).toThrow(SurfaceGlbInrepresentable);
  });

  it("porte l’éclatement dans les matrices des calques sans modifier les sommets", () => {
    const avant = exporterGlbDiagramme(temoin);
    const eclate = exporterGlbDiagramme({ ...temoin, espacementM: 1.25 });
    const pose = lireConteneurGlb(eclate);
    expect(pose.json).toMatchObject({ nodes: [
      { extras: { espacementM: 1.25 } }, { translation: [0, 0, 0] }, {}, { translation: [0, 0, 2.5] }, {}, { name: "camera" },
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
