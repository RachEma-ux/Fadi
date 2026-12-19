/**
 * F15.4 : décodage meshopt réel. Ces tests vivent côté web, seul à déclarer `meshoptimizer` : le modèle de la Planche
 * reste sans dépendance (manifest.json) et reçoit le décodeur en paramètre.
 */
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { construireScene, decomprimerMeshopt, exporterGltf, lireGlb, lireLotGltfAvecCompression, modeleVide, poserScene, preparerLotGltf, resumerScene } from "@parcours/sandbox-planche-model";

const oct = (s: unknown) => new TextEncoder().encode(JSON.stringify(s));
const a = new Float32Array([0,0,0,4,0,0,0,2,1]);
const b = new Uint8Array(a.buffer);
const info = {
  asset:{version:"2.0"},buffers:[{uri:"Structure%20A.bin",byteLength:b.length}],
  bufferViews:[{buffer:0,byteOffset:0,byteLength:b.length}],
  accessors:[{bufferView:0,componentType:5126,count:3,type:"VEC3"}],
  meshes:[{primitives:[{attributes:{POSITION:0}}]}],
  nodes:[{mesh:0},{mesh:0,translation:[3,0,0]}],scenes:[{nodes:[0,1]}],
  images:[{uri:"Textures/A.png"}],textures:[{source:0}]
};
const bin={nom:"collection/Structure A.bin",octets:b}, image={nom:"collection/Textures/A.png",octets:new Uint8Array([137,80,78,71])};
const json={nom:"collection/Maquette.gltf",octets:oct(info)};

it("ne charge meshopt qu'à la demande et remplace la vue avant de lire les mêmes positions",async()=>{
  const { MeshoptEncoder } = await import("meshoptimizer/encoder");
  const { MeshoptDecoder } = await import("meshoptimizer/decoder");
  await Promise.all([MeshoptEncoder.ready,MeshoptDecoder.ready]);
  const c=MeshoptEncoder.encodeGltfBuffer(b,3,12,"ATTRIBUTES");
  const compressed={
   ...info,buffers:[{byteLength:b.length,extensions:{EXT_meshopt_compression:{fallback:true}}},{uri:"Structure%20A.bin",byteLength:c.length}],
   bufferViews:[{buffer:0,byteLength:b.length,byteStride:12,extensions:{EXT_meshopt_compression:{buffer:1,byteLength:c.length,byteStride:12,count:3,mode:"ATTRIBUTES"}}}],
   extensionsRequired:["EXT_meshopt_compression"],
  };
  const charge=vi.fn(async()=>({decoder:MeshoptDecoder.decodeGltfBuffer}));
  expect((await decomprimerMeshopt(preparerLotGltf([bin,json,image]),charge)).vuesLues).toBe(0);
  expect(charge).not.toHaveBeenCalled();
  const r=await decomprimerMeshopt(preparerLotGltf([{...bin,octets:c},{...json,octets:oct(compressed)},image]),charge);
  expect(charge).toHaveBeenCalledTimes(1);
  expect(r.vuesLues).toBe(1);
  expect(r.tampons[0]).toHaveLength(0);
  expect(r.tampons.at(-1)).toEqual(b);
});

it("ouvre un GLB meshopt sans repli, garde ses instances, puis relit son export natif GLB", async()=>{
  const {MeshoptDecoder}=await import("meshoptimizer/decoder");
  await MeshoptDecoder.ready;
  const octets=new Uint8Array(readFileSync(new URL("../../../../../../packages/sandbox-planche-model/src/fixtures/Gltf-Meshopt-Triangle.glb",import.meta.url)));
  const l=await lireLotGltfAvecCompression([{nom:"temoin.glb",octets}],{meshopt:async()=>({decoder:MeshoptDecoder.decodeGltfBuffer}),draco:async()=>{throw new Error("Draco inattendu")}});
  expect(l.vuesMeshopt).toBe(1);
  expect(l.lecture.objets.map((x)=>x.cle)).toEqual(["m0p0","m0p0"]);
  expect(resumerScene(l.lecture,1,"y").dimensions).toEqual([7,1,2]);
  expect(resumerScene(l.lecture,1,"z").dimensions).toEqual([7,2,1]);
  const mode=poserScene(modeleVide(),construireScene(l.lecture,1,"y"),1,{format:"glb",fichier:"temoin.glb"});
  const e=exporterGltf(mode.modele);
  expect(resumerScene(lireGlb(e.octets),1,"y").dimensions).toEqual([7,1,2]);
});
