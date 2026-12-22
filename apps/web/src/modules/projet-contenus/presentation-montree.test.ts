import { MeshoptDecoder } from "meshoptimizer/decoder";
import { describe, expect, it } from "vitest";
import { ajouterRectangle, ambiancePubliee, decomposerGlb, modeleVide, preparerScenePresentation, presentationSansPosition, v3, type Modele } from "@parcours/sandbox-planche-model";
import { compresserScene } from "../sandbox/planche/scene-compression";

/** Positions relues d'une scène compressée, comme le fait le lecteur. */
async function positions(octets: Uint8Array): Promise<number[]> {
  await MeshoptDecoder.ready;
  const { json, bin } = decomposerGlb(octets);
  const vues = json["bufferViews"] as { target: number; extensions: { EXT_meshopt_compression: { byteOffset: number; byteLength: number; byteStride: number; count: number; mode: "ATTRIBUTES" } } }[];
  return vues.filter((v) => v.target === 34962).flatMap((v) => {
    const x = v.extensions.EXT_meshopt_compression, o = new Uint8Array(x.count * x.byteStride);
    MeshoptDecoder.decodeGltfBuffer(o, x.count, x.byteStride, bin.subarray(x.byteOffset, x.byteOffset + x.byteLength), x.mode);
    return [...new Float32Array(o.buffer)];
  });
}

describe("présentation montrée aux membres, telle que la Planche la publie", () => {
  it("la géométrie compressée du terrain part, celle du bâtiment reste lisible", async () => {
    const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const carre = (d: number) => ajouterRectangle(modeleVide(), v3(d, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele.racine;
    const m = {
      ...modeleVide(),
      racine: { ...modeleVide().racine, occurrences: { a: { id: "a", definition: "t", transformation: I, donnees: { "terrain-geodata": {} } }, b: { id: "b", definition: "m", transformation: I } } },
      definitions: { t: { id: "t", nom: "Terrain", genre: "groupe", contenu: carre(77.125) }, m: { id: "m", nom: "Mur", genre: "groupe", contenu: carre(1.5) } },
    } as unknown as Modele;
    const s = preparerScenePresentation(m);
    const scenes = { complete: await compresserScene(s.complete), allegee: await compresserScene(s.allegee) };
    expect(await positions(scenes.complete)).toContain(77.125);
    const r = presentationSansPosition({ nom: "Villa", scenes, ambiance: ambiancePubliee(undefined), sons: {} });
    if (!r.ok) throw new Error(r.motif);
    const lues = await positions(r.scenes.complete);
    expect(lues).toContain(1.5);
    expect(lues).not.toContain(77.125);
    expect(decomposerGlb(r.scenes.complete).json["buffers"]).toHaveLength(2);
  });
});
