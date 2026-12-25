/** Surfaces lisses d'un glTF : les normales du fichier disent quelles arêtes sont lisses, la vue et l'export les suivent. */
import { describe, expect, it } from "vitest";
import { ANGLE_VIF_ALLEGEMENT, allegerScene } from "./alleger-import.js";
import { exporterGltf } from "./echanges-gltf.js";
import { construireScene, lireGltfJson, poserScene } from "./formats-3d.js";
import { adoucirAretes, modeleVide, type Modele } from "./geometrie-libre.js";
import { geometrieVisible } from "./inference.js";
import { normalesLisses, normalesParAngle } from "./lissage.js";
import { decomposerGlb, preparerScenePresentation, type GltfDecompose } from "./scene-presentation.js";
import { v3 } from "./vecteur.js";

const N = 24;
/** Cylindre debout (rayon 1, hauteur 1, axe Z) de `N` pans et deux couvercles ; normales du fichier lisses ou par pan. */
function cylindre(o: { readonly lisse: boolean; readonly normales?: "absentes" | "nulles" | "fausses" }) {
  const P: number[] = [], M: number[] = [], T: number[] = [];
  const sommet = (p: readonly number[], n: readonly number[]) => (P.push(...p), M.push(...n), P.length / 3 - 1);
  const cercle = (i: number) => [Math.cos((2 * Math.PI * i) / N), Math.sin((2 * Math.PI * i) / N)] as const;
  for (let i = 0; i < N; i++) {
    const milieu = cercle(i + 0.5);
    // Sommets jamais partagés : seules les normales disent si l'arête est lisse.
    const [a, b, c, d] = ([[i, 0], [i + 1, 0], [i + 1, 1], [i, 1]] as const).map(([k, h]) => sommet([...cercle(k), h], [...(o.lisse ? cercle(k) : milieu), 0]));
    T.push(a!, b!, c!, a!, c!, d!);
  }
  for (const z of [0, 1]) {
    const bord = Array.from({ length: N }, (_, i) => sommet([...cercle(i), z], [0, 0, z ? 1 : -1]));
    for (let i = 1; i + 1 < N; i++) T.push(...(z ? [bord[0]!, bord[i]!, bord[i + 1]!] : [bord[0]!, bord[i + 1]!, bord[i]!]));
  }
  return fichier(P, o.normales === "nulles" ? M.map(() => 0) : M, T, o.normales);
}
/** Fichier glTF d'un maillage : sommets, normales et triangles. */
function fichier(P: readonly number[], normales: readonly number[], T: readonly number[], defaut?: "absentes" | "nulles" | "fausses") {
  const n = P.length / 3;
  const octets = new Uint8Array(new Float32Array([...P, ...normales]).buffer), indices = new Uint8Array(new Uint32Array(T).buffer);
  const bin = new Uint8Array(octets.length + indices.length);
  bin.set(octets), bin.set(indices, octets.length);
  return {
    json: {
      asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: "Colonne" }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0, ...(defaut === "absentes" ? {} : { NORMAL: 1 }) }, indices: 2 }] }],
      buffers: [{ byteLength: bin.length }], bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 12 * n }, { buffer: 0, byteOffset: 12 * n, byteLength: 12 * n }, { buffer: 0, byteOffset: 24 * n, byteLength: 4 * T.length }],
      accessors: [{ bufferView: 0, componentType: 5126, count: n, type: "VEC3" }, { bufferView: 1, componentType: 5126, count: n, type: defaut === "fausses" ? "VEC2" : "VEC3" }, { bufferView: 2, componentType: 5125, count: T.length, type: "SCALAR" }],
    }, bin,
  };
}
const scene = (o: Parameters<typeof cylindre>[0]) => { const { json, bin } = cylindre(o); return construireScene(lireGltfJson(json, bin, "glb"), 1, "z"); };
const poser = (o: Parameters<typeof cylindre>[0]) => poserScene(modeleVide(), scene(o), 1).modele;
const contenu = (m: Modele) => Object.values(m.definitions)[0]!.contenu;
const adoucies = (m: Modele) => Object.values(contenu(m).aretes).filter((a) => a.adoucie).length;
/** Plus grand écart (degrés) entre la normale montrée d'un point du flanc et celle du vrai cylindre. */
function ecartFlanc(points: Iterable<{ readonly p: readonly number[]; readonly n: readonly number[] }>): number {
  let pire = 0;
  for (const { p, n } of points) if (Math.abs(n[2]!) < 0.5) pire = Math.max(pire, Math.acos(Math.min(1, (p[0]! * n[0]! + p[1]! * n[1]!) / Math.hypot(p[0]!, p[1]!))));
  return (pire * 180) / Math.PI;
}
function pointsGlb(glb: Uint8Array | GltfDecompose) {
  const { json, bin } = (glb instanceof Uint8Array ? decomposerGlb(glb) : glb) as unknown as { json: { meshes: { primitives: { attributes: Record<string, number> }[] }[]; accessors: { bufferView: number; count: number }[]; bufferViews: { byteOffset: number }[] }; bin: Uint8Array };
  return json.meshes.flatMap((x) => x.primitives).flatMap(({ attributes }) => {
    const lire = (k: string) => { const a = json.accessors[attributes[k]!]!, d = bin.byteOffset + json.bufferViews[a.bufferView]!.byteOffset; return new Float32Array(bin.buffer.slice(d, d + 12 * a.count)); };
    const p = lire("POSITION"), n = lire("NORMAL");
    return Array.from({ length: p.length / 3 }, (_, i) => ({ p: [...p.slice(3 * i, 3 * i + 3)], n: [...n.slice(3 * i, 3 * i + 3)] }));
  });
}
const pointsVue = (m: Modele) => geometrieVisible(m).faces.flatMap((f) => [...f.exterieur, ...f.trous.flat()].map((p, i) => { const n = f.normales?.[i] ?? f.normale; return { p: [p.x, p.y, p.z], n: [n.x, n.y, n.z] }; }));

describe("surfaces lisses d'un glTF importé", () => {
  it("flanc lisse, bords nets : seules les arêtes lisses du fichier sont adoucies", () => {
    const m = poser({ lisse: true });
    expect(adoucies(m)).toBe(N);
    expect(Object.keys(contenu(m).aretes)).toHaveLength(3 * N);
    expect(ecartFlanc(pointsVue(m))).toBeLessThan(0.01);
    // Les couvercles restent plats : aucune normale ne penche.
    expect(pointsVue(m).filter(({ n }) => Math.abs(n[2]!) > 0.001 && Math.abs(n[2]!) < 0.999)).toEqual([]);
  });

  it("un fichier à pans nets garde ses facettes", () => {
    const m = poser({ lisse: false });
    expect(adoucies(m)).toBe(0);
    expect(geometrieVisible(m).faces.some((f) => f.normales)).toBe(false);
    expect(ecartFlanc(pointsVue(m))).toBeCloseTo(180 / N, 3);
  });

  it.each(["absentes", "nulles", "fausses"] as const)("normales %s : l'objet est posé, à facettes", (normales) => {
    expect(adoucies(poser({ lisse: true, normales }))).toBe(0);
  });

  it("l'export glTF écrit les mêmes normales que la vue, et l'objet relu reste lisse", () => {
    const m = poser({ lisse: true }), octets = exporterGltf(m).octets;
    const { json, bin } = decomposerGlb(octets);
    expect(ecartFlanc(pointsGlb(octets))).toBeLessThan(0.05);
    const relu = poserScene(modeleVide(), construireScene(lireGltfJson(json, bin, "glb"), 1, "z"), 1).modele;
    expect(adoucies(relu)).toBe(N);
  });

  it("allégé, à l'import ou pour la présentation, un dôme reste lisse et garde son bord net", () => {
    // Demi-sphère fermée par un disque plat.
    const P: number[] = [], M: number[] = [], T: number[] = [], R = 16;
    const sommet = (p: readonly number[], n: readonly number[]) => (P.push(...p), M.push(...n), P.length / 3 - 1);
    const point = (i: number, j: number) => { const a = (2 * Math.PI * (i % (2 * R))) / (2 * R), b = (Math.PI * j) / (2 * R); return [Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)]; };
    for (let j = 0; j < R; j++) for (let i = 0; i < 2 * R; i++) {
      const [a, b, c, d] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([k, h]) => { const p = h === R ? [0, 0, 1] : point(k!, h!); return sommet(p, p); });
      T.push(a!, b!, c!, ...(j + 1 < R ? [a!, c!, d!] : []));
    }
    const fond = Array.from({ length: 2 * R }, (_, i) => sommet(point(i, 0), [0, 0, -1]));
    for (let i = 1; i + 1 < 2 * R; i++) T.push(fond[0]!, fond[i + 1]!, fond[i]!);
    const { json, bin } = fichier(P, M, T), s = construireScene(lireGltfJson(json, bin, "glb"), 1, "z");
    const { scene: a, bilan } = allegerScene(s, { part: 0.4, ecartMax: 0.05, angleVif: ANGLE_VIF_ALLEGEMENT });
    expect(bilan.trianglesApres).toBeLessThan(bilan.trianglesAvant / 2);
    const entier = poserScene(modeleVide(), s, 1).modele, allege = poserScene(modeleVide(), a, 1).modele;
    const presente = preparerScenePresentation(entier, { budget: 400, ecartMax: 0.05 });
    expect(presente.rapport.budgetAtteint).toBe(true);
    for (const points of [pointsVue(entier), pointsVue(allege), pointsGlb(exporterGltf(allege).octets), pointsGlb(presente.allegee)]) {
      expect(points.length).toBeGreaterThan(0);
      for (const { p, n } of points) {
        // Sur le bord, le fond regarde vers le bas et le dôme vers l'extérieur ; ailleurs, la normale suit le rayon.
        if (n[2]! < -0.99) expect(p[2]).toBeCloseTo(0, 6);
        else expect((Math.acos(Math.min(1, p[0]! * n[0]! + p[1]! * n[1]! + p[2]! * n[2]!)) * 180) / Math.PI).toBeLessThan(12);
      }
    }
  });

  it("une arête durcie à la main redevient nette", () => {
    const m = poser({ lisse: true }), occurrence = Object.keys(m.racine.occurrences)[0]!;
    const douces = Object.values(contenu(m).aretes).filter((a) => a.adoucie).map((a) => a.id);
    const dur = adoucirAretes(m, douces, false, { dans: occurrence }).modele;
    expect(normalesLisses(contenu(dur)).size).toBe(0);
  });
});

it("maillage nu : deux triangles se mélangent sous l'angle donné, pas au-dessus", () => {
  const P = [v3(0, 0, 0), v3(1, 0, 0), v3(0, 1, 0), v3(1, -1, 0.3)], T = [[0, 1, 2], [0, 3, 1]] as const;
  const [plat] = normalesParAngle(P, T, 5), [doux] = normalesParAngle(P, T, 40);
  expect(plat![0]).toEqual(v3(0, 0, 1));
  expect(doux![0].z).toBeLessThan(0.999);
  expect(doux![2]).toEqual(v3(0, 0, 1));
});
