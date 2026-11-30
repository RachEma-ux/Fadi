/**
 * Cas 4, lot C2, étape 2 : compression meshopt de la scène de présentation. Le .glb compressé déclare
 * `EXT_meshopt_compression`, pèse moins, et chaque vue se décode à l'identique (sans perte).
 */
import { type Modele, ajouterRectangle, decomposerGlb, modeleVide, preparerScenePresentation, v3 } from "@parcours/sandbox-planche-model";
import { MeshoptDecoder } from "meshoptimizer/decoder";
import { describe, expect, it } from "vitest";
import { compresserScene } from "./scene-compression";

function grille(n: number): Modele {
  let m = modeleVide();
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) m = ajouterRectangle(m, v3(i, j, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
  return m;
}

describe("compression meshopt de la scène", () => {
  it("extension déclarée, fichier plus léger, vues décodées à l'identique", async () => {
    const s = preparerScenePresentation(grille(12)).complete;
    const glb = await compresserScene(s);
    const c = decomposerGlb(glb);
    expect(c.json["extensionsRequired"]).toContain("EXT_meshopt_compression");
    expect(c.json["buffers"][1].extensions.EXT_meshopt_compression.fallback).toBe(true);
    expect(c.bin.byteLength).toBeLessThan(s.bin.byteLength);
    await MeshoptDecoder.ready;
    (c.json["bufferViews"] as { byteOffset?: number; byteLength: number; extensions: { EXT_meshopt_compression: { byteOffset: number; byteLength: number; byteStride: number; count: number; mode: "ATTRIBUTES" | "TRIANGLES" | "INDICES" } } }[]).forEach((v, i) => {
      const x = v.extensions.EXT_meshopt_compression;
      const sortie = new Uint8Array(x.count * x.byteStride);
      MeshoptDecoder.decodeGltfBuffer(sortie, x.count, x.byteStride, c.bin.subarray(x.byteOffset, x.byteOffset + x.byteLength), x.mode);
      const o = (s.json["bufferViews"][i] as { byteOffset?: number }).byteOffset ?? 0;
      const attendu = s.bin.slice(o, o + v.byteLength);
      if (x.mode !== "TRIANGLES") return expect(sortie).toEqual(attendu);
      // Indices de triangles : l'encodeur peut faire tourner les sommets d'un triangle (même sens) ; on compare à rotation près.
      const norm = (t: Uint32Array) => {
        const l: string[] = [];
        for (let k = 0; k < t.length; k += 3) {
          const r = [t[k]!, t[k + 1]!, t[k + 2]!];
          const m = r.indexOf(Math.min(...r));
          l.push([r[m], r[(m + 1) % 3], r[(m + 2) % 3]].join(","));
        }
        return l.sort();
      };
      expect(norm(new Uint32Array(sortie.buffer))).toEqual(norm(new Uint32Array(attendu.buffer)));
    });
  });
});
