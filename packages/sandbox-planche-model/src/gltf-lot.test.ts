import { expect, it, vi } from "vitest";
import { lireLotGltfAvecCompression, lireLotGltfLocal, preparerLotGltf } from "./gltf-lot.js";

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

it("résout les compagnons du lot sans transformer les octets, conserve les instances et refuse le manquant",()=>{
  const r=lireLotGltfLocal([bin,json,image]);
  expect(r.fichier.tampons[0]).toBe(b);
  expect(new Set(r.fichier.compagnons)).toEqual(new Set([image.nom,bin.nom]));
  expect(r.lecture.objets).toHaveLength(2);
  expect(r.lecture.objets[0]!.positions).toEqual([...a]);
  expect(r.lecture.objets[0]!.cle).toBe(r.lecture.objets[1]!.cle);
  expect(r.lecture.omis).toContain("textures");
  expect(()=>preparerLotGltf([json,image])).toThrow("Structure%20A.bin");
  expect(()=>preparerLotGltf([json,image,bin,bin])).toThrow("en double");
  expect(()=>preparerLotGltf([{...json,octets:oct({...info,images:[{uri:"https://example.com/a.png"}]})},bin])).toThrow("non locale");
});

it("ne transmet au décodeur Draco que la vue validée et réutilise les poses du lecteur natif",async()=>{
  const d={...info,extensionsRequired:["KHR_draco_mesh_compression"],
    accessors:[{componentType:5126,count:3,type:"VEC3"},{componentType:5123,count:3,type:"SCALAR"}],
    meshes:[{primitives:[{attributes:{POSITION:0},indices:1,extensions:{KHR_draco_mesh_compression:{bufferView:0,attributes:{POSITION:7}}}}]}],
  };
  const fermer=vi.fn();
  const decoder=vi.fn(async()=>({positions:[...a],indices:[0,1,2]}));
  const r=await lireLotGltfAvecCompression([{...json,octets:oct(d)},bin,image],{meshopt:async()=>{throw Error("meshopt non requis")},draco:async()=>({decoder,fermer})});
  expect(decoder).toHaveBeenCalledWith(b,7);
  expect(fermer).toHaveBeenCalledTimes(1);
  expect(r.primitivesDraco).toBe(1);
  expect(r.lecture.objets[1]!.pose[3]).toBe(3);
  expect(r.lecture.objets[1]!.triangles).toEqual([0,1,2]);
  await expect(lireLotGltfAvecCompression([{...json,octets:oct(d)},bin,image],{meshopt:async()=>{throw Error("meshopt non requis")},draco:async()=>({decoder:async()=>({positions:[...a],indices:[0,9,2]})})})).rejects.toThrow("incohérent");
});

it("l’archive glTF dédiée restitue l’entrée et tous les compagnons octet pour octet", async () => {
  const {ecrireArchiveLotGltf,lireArchiveLotGltf}=await import("./gltf-lot.js");
  const liste=[bin,json,image];
  const archive=ecrireArchiveLotGltf(liste);
  expect(lireArchiveLotGltf(archive)).toEqual(liste);
  expect(lireArchiveLotGltf(json.octets)).toBeNull();
  // Les archives d'avant (JSON, base 64) se relisent toujours.
  const ancienne={asset:{version:"2.0"},extras:{fadiLotGltfV1:{format:"fadi-gltf-originals/1",pieces:liste.map((p)=>({nom:p.nom,octets:p.octets.length,base64:Buffer.from(p.octets).toString("base64")}))}}};
  expect(lireArchiveLotGltf(oct(ancienne))).toEqual(liste);
  expect(()=>lireArchiveLotGltf(archive.slice(0,-8))).toThrow();
  const copie=structuredClone(ancienne);
  copie.extras.fadiLotGltfV1.pieces[0]!.base64="!";
  expect(()=>lireArchiveLotGltf(oct(copie))).toThrow("invalides");
});

it("identifie avant lecture seulement les compagnons référencés, avec leurs chemins relatifs",async()=>{
  const {compagnonsGltfAttendus}=await import("./gltf-lot.js");
  expect(compagnonsGltfAttendus(json)).toEqual([{nom:bin.nom,uri:"Structure%20A.bin"},{nom:image.nom,uri:"Textures/A.png"}]);
  const mauvais={...json,octets:oct({...info,images:[{uri:"../HorsDuLot.png"}]})};
  expect(()=>compagnonsGltfAttendus(mauvais)).toThrow("non locale");
});

it("Draco : près de la limite, les normales ne sont pas lues et le fichier reste accepté",async()=>{
  const essai=async(sommets:number)=>{
    const d={...info,extensionsRequired:["KHR_draco_mesh_compression"],
      accessors:[{componentType:5126,count:sommets,type:"VEC3"},{componentType:5125,count:3,type:"SCALAR"},{componentType:5126,count:sommets,type:"VEC3"}],
      meshes:[{primitives:[{attributes:{POSITION:0,NORMAL:2},indices:1,extensions:{KHR_draco_mesh_compression:{bufferView:0,attributes:{POSITION:7,NORMAL:8}}}}]}]};
    // Seul l'appel compte ici : rien n'est décodé.
    const decoder=vi.fn(async(..._:unknown[])=>{throw Error("arrêt")});
    await expect(lireLotGltfAvecCompression([{...json,octets:oct(d)},bin,image],{meshopt:async()=>{throw Error("meshopt non requis")},draco:async()=>({decoder})})).rejects.toThrow();
    return decoder.mock.calls.map((x)=>x.slice(1));
  };
  const plein=64*1024*1024/12;
  expect(await essai(3)).toEqual([[7,undefined,8]]);
  expect(await essai(Math.floor(plein*0.75))).toEqual([[7]]);
  expect(await essai(Math.ceil(plein)+1)).toEqual([]);
});
