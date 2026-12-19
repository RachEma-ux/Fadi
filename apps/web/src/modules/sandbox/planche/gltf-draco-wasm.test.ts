import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";
import { lireLotGltfAvecCompression } from "@parcours/sandbox-planche-model";

it("décode le témoin CC0 Lantern avec les deux assets Draco versionnés de Three", async () => {
  const require = createRequire(import.meta.url);
  const loader = require.resolve("three/addons/loaders/DRACOLoader.js");
  const dossier = join(dirname(loader),"../libs/draco/gltf");
  const wrapper = readFileSync(join(dossier,"draco_wasm_wrapper.js"),"utf8");
  // Le code testé provient de la dépendance locale verrouillée, jamais de la maquette glTF.
  const initialiser = runInNewContext(wrapper + "\nDracoDecoderModule", {WebAssembly,TextDecoder,TextEncoder,setTimeout,clearTimeout,performance,console});
  const d = await initialiser({ wasmBinary:readFileSync(join(dossier,"draco_decoder.wasm")) });
  const fixture = new Uint8Array(readFileSync(new URL("../../../../../../packages/sandbox-planche-model/src/fixtures/Gltf-Draco-Lantern.glb",import.meta.url)));
  const r = await lireLotGltfAvecCompression([{nom:"Lantern-extrait.glb",octets:fixture}],{
    meshopt:async()=>{throw Error("meshopt inattendu");},
    draco:async()=>({decoder:async(octets,id)=>{
      const buf=new d.DecoderBuffer(), dec=new d.Decoder(), m=new d.Mesh(), p=new d.DracoFloat32Array(), f=new d.DracoInt32Array();
      try {
        buf.Init(new Int8Array(octets.buffer,octets.byteOffset,octets.byteLength),octets.byteLength);
        const statut=dec.DecodeBufferToMesh(buf,m);
        assert(statut.ok(),statut.error_msg());
        const attr=dec.GetAttributeByUniqueId(m,id);
        assert(dec.GetAttributeFloatForAllPoints(m,attr,p));
        const positions=Array.from({length:p.size()},(_,i)=>p.GetValue(i));
        const indices:number[]=[];
        for(let i=0;i<m.num_faces();i++){dec.GetFaceFromMesh(m,i,f);indices.push(f.GetValue(0),f.GetValue(1),f.GetValue(2));}
        return {positions,indices};
      } finally {for(const o of [f,p,m,dec,buf])d.destroy(o);}
    }}),
  });
  expect(r.primitivesDraco).toBe(1);
  expect(r.lecture.objets[0]!.positions).toHaveLength(756*3);
  expect(r.lecture.objets[0]!.triangles).toHaveLength(3744);
  expect(r.lecture.objets[0]!.positions.every(Number.isFinite)).toBe(true);
  const p=r.lecture.objets[0]!.positions;
  const bas=[-0.129208073,-0.6523504,-0.129208073], haut=[0.129208073,0.6523504,0.129208073];
  // Attribut POSITION : quantification à 11 bits, range Draco 1.3047008514404297.
  const tolerance=1.3047008514404297/(2**11-1)+1e-6;
  for (const k of [0,1,2]) {
    const c=p.filter((_,i)=>i%3===k);
    expect(Math.abs(Math.min(...c)-bas[k]!)).toBeLessThan(tolerance);
    expect(Math.abs(Math.max(...c)-haut[k]!)).toBeLessThan(tolerance);
  }
});
