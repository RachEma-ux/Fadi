/**
 * Matrice ArchiMap (V01), export 3D du diagramme : un essai par critère écrit. Un essai titré « manque » constate
 * l'absence de la fonction ; la ligne reste « partiel » dans docs/workstreams/geodata/V01-MATRICE-CLOTURE.tsv.
 * Le refus d'un calque de lignes par l'export réel est essayé dans apps/web/e2e/geodata-archimap.mjs.
 */
import { describe, expect, it } from "vitest";
import { lireConteneurGlb, lireGlb, maillagesDeScene } from "@parcours/sandbox-planche-model";
import { exporterGlbDiagramme, type SceneGlbDiagramme } from "./glb-diagramme.js";

const FAMILLES = ["batiments", "terrain", "routes", "eau", "vegetation"];
/** Un triangle de 10 m par famille, chacun à sa place en plan, dans le repère local de la zone. */
const sommets = (rang: number) => new Float64Array([20 * rang, 5, 0, 20 * rang + 10, 5, 0, 20 * rang, 15, 0]);
const scene: SceneGlbDiagramme = {
  diagrammeId: "archimap", revision: 1, espacementM: 0,
  repere: { id: "laea-zone", origine: [0, 0, 0], axes: ["est", "nord", "haut"], unite: "m", transformation: { id: "laea-wgs84-zone", version: "1" } },
  calques: FAMILLES.map((coucheId, rang) => ({
    rang, source: { coucheId, versionId: "v1", empreinte: "a".repeat(64) }, titreCalque: coucheId, licence: "Essai", attribution: "Témoin",
    provenance: { sourceId: "synthetique", titre: "Témoin", producteur: "Essai" }, elevation: { mode: "vertical", reference: { id: "z", version: "1" } },
    objets: [{ sourceObjetId: `${coucheId}-1`, positions: sommets(rang), indices: new Uint32Array([0, 1, 2]), couleur: "#1a6b70", opacite: 1 }],
  })),
};

describe("X06 · export 3D par couche", () => {
  it("cinq familles rouvertes : un calque chacune, son objet et sa position exacte, dans un repère nommé", () => {
    const glb = exporterGlbDiagramme(scene);
    const json = lireConteneurGlb(glb).json as unknown as { nodes: { extras?: Record<string, unknown> }[] };
    expect(json.nodes.filter((n) => typeof n.extras?.["titre"] === "string").map((n) => n.extras!["coucheId"])).toEqual(FAMILLES);
    expect(json.nodes[0]!.extras).toMatchObject({ repere: scene.repere });
    const relu = maillagesDeScene(lireGlb(glb), "y");
    expect(relu).toHaveLength(5);
    relu.forEach((maillage, rang) => expect(maillage.positions).toEqual(Array.from(sommets(rang))));
  });
});

describe("D03 · perspective et axonométrie", () => {
  it("même géométrie que la scène affichée", () => {
    const relu = maillagesDeScene(lireGlb(exporterGlbDiagramme(scene)), "y");
    expect(relu.map((m) => m.triangles)).toEqual(FAMILLES.map(() => [0, 1, 2]));
  });

  it("le fichier porte sa caméra, en axonométrie comme en perspective", () => {
    const cameras = (vue?: SceneGlbDiagramme["vue"]) => (lireConteneurGlb(exporterGlbDiagramme({ ...scene, ...(vue ? { vue } : {}) })).json as unknown as { cameras: { type: string }[] }).cameras;
    expect(cameras().map((c) => c.type)).toEqual(["orthographic"]);
    expect(cameras({ type: "deux-points", azimutDeg: 235, hauteurOeilM: 25, zoom: 1, cadre: [0, 0] }).map((c) => c.type)).toEqual(["perspective"]);
  });
});
