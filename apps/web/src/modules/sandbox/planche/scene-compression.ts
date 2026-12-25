/**
 * Compression de la géométrie de la scène de présentation (cas 4, lot C2, volet P, étape 2 ; point 58 du 29.11.2026 :
 * meshopt plutôt que Draco). Extension glTF standard `EXT_meshopt_compression` : chaque vue (attributs, indices) est
 * encodée sans perte par l'encodeur meshoptimizer (MIT, chargé à la demande, jamais à l'ouverture de la Planche) ; le
 * tampon d'origine devient un tampon de repli sans données, comme le fait gltfpack. Three.js lit le résultat avec son
 * décodeur meshopt. Blender ne lit pas cette extension : le téléchargement pour Blender se fait sans compression.
 */
import { type GltfDecompose, glbDeScene } from "@parcours/sandbox-planche-model";

const aligne = (n: number) => Math.ceil(n / 4) * 4;

/** .glb de la scène, géométrie compressée (meshopt). Les accesseurs sont ceux de `preparerScenePresentation` : une vue chacun. */
export async function compresserScene(s: GltfDecompose): Promise<Uint8Array> {
  const { MeshoptEncoder } = await import("meshoptimizer/encoder");
  await MeshoptEncoder.ready;
  const json = structuredClone(s.json) as Record<string, unknown>;
  const accesseurs = (json["accessors"] ?? []) as { bufferView: number; type: string; componentType: number; count: number }[];
  const vues = (json["bufferViews"] ?? []) as { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number; target?: number; extensions?: Record<string, unknown> }[];
  if (accesseurs.length === 0) return glbDeScene(s);
  const morceaux: Uint8Array[] = [];
  let longueur = 0;
  for (const a of accesseurs) {
    const v = vues[a.bufferView]!;
    const source = s.bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
    const indices = v.target === 34963;
    const taille = indices ? 4 : (a.type === "VEC3" ? 3 : a.type === "VEC2" ? 2 : a.type === "VEC4" ? 4 : 1) * (a.componentType === 5123 ? 2 : 4);
    const mode = indices ? (a.count % 3 === 0 ? "TRIANGLES" : "INDICES") : "ATTRIBUTES";
    const code = MeshoptEncoder.encodeGltfBuffer(new Uint8Array(source), a.count, taille, mode);
    v.buffer = 1;
    if (!indices) v.byteStride = taille;
    v.extensions = { EXT_meshopt_compression: { buffer: 0, byteOffset: longueur, byteLength: code.byteLength, byteStride: taille, mode, count: a.count } };
    morceaux.push(code);
    longueur = aligne(longueur + code.byteLength);
  }
  // Images des matières : déjà compressées, recopiées telles quelles.
  for (const image of (json["images"] ?? []) as { bufferView: number }[]) {
    const v = vues[image.bufferView]!;
    morceaux.push(s.bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength));
    v.byteOffset = longueur;
    longueur = aligne(longueur + v.byteLength);
  }
  const bin = new Uint8Array(longueur);
  let o = 0;
  for (const m of morceaux) {
    bin.set(m, o);
    o = aligne(o + m.byteLength);
  }
  json["buffers"] = [{ byteLength: longueur }, { byteLength: s.bin.byteLength, extensions: { EXT_meshopt_compression: { fallback: true } } }];
  json["extensionsUsed"] = [...new Set([...((json["extensionsUsed"] as string[] | undefined) ?? []), "EXT_meshopt_compression"])];
  json["extensionsRequired"] = [...new Set([...((json["extensionsRequired"] as string[] | undefined) ?? []), "EXT_meshopt_compression"])];
  return glbDeScene({ json, bin });
}
