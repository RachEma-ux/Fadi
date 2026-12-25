/**
 * Cas 4, lot C2, étape 2 : compression meshopt de la scène de présentation. Le .glb compressé déclare
 * `EXT_meshopt_compression`, pèse moins, et chaque vue se décode à l'identique (sans perte).
 */
import { type Modele, ajouterRectangle, decomposerGlb, modeleVide, modifierAnnotations, peindreFacesCote, preparerScenePresentation, v3 } from "@parcours/sandbox-planche-model";
import { MeshoptDecoder } from "meshoptimizer/decoder";
import { describe, expect, it } from "vitest";
import { colorerPixels } from "./images-scene";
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

  it("images des matières recopiées telles quelles, à leur nouvelle place", async () => {
    const image = Uint8Array.of(0xff, 0xd8, 0xff, 1, 2, 3, 4);
    let m = modifierAnnotations(grille(3), (a) => {
      a.materiaux["bois"] = { id: "bois", nom: "Bois", couleur: "#805030", texture: { empreinte: "a".repeat(64), largeur: 1, hauteur: 1, licence: "Essai", largeurPx: 8, hauteurPx: 8, type: "image/jpeg" } };
    }).modele;
    m = peindreFacesCote(m, Object.keys(m.racine.faces), "recto", "bois").modele;
    const s = preparerScenePresentation(m, { images: new Map([["bois", { complete: { octets: image, type: "image/jpeg" as const }, allegee: { octets: image, type: "image/jpeg" as const } }]]) }).complete;
    const c = decomposerGlb(await compresserScene(s));
    const v = c.json["bufferViews"][c.json["images"][0].bufferView];
    expect(v.extensions).toBeUndefined();
    expect(v.buffer).toBe(0);
    expect(c.bin.slice(v.byteOffset, v.byteOffset + v.byteLength)).toEqual(image);
  });
});

describe("coloris écrit dans l'image", () => {
  it("neutre : pixels inchangés ; désaturé : gris ; assombri : moitié ; l'opacité ne change jamais", () => {
    const px = () => Uint8ClampedArray.of(200, 40, 40, 255, 10, 200, 90, 120);
    const passe = (c: { teinte: number; saturation: number; luminosite: number }) => { const p = px(); colorerPixels(p, c); return [...p]; };
    expect(passe({ teinte: 0, saturation: 100, luminosite: 100 })).toEqual([...px()]);
    const gris = passe({ teinte: 0, saturation: 0, luminosite: 100 });
    expect(Math.max(...gris.slice(0, 3)) - Math.min(...gris.slice(0, 3))).toBeLessThanOrEqual(1);
    expect(passe({ teinte: 0, saturation: 100, luminosite: 50 })).toEqual([100, 20, 20, 255, 5, 100, 45, 120]);
  });
});
