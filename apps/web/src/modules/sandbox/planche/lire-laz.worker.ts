import { ErreurNuagePoints, type ErreurLectureNuage, type NuagePointsLu } from "@parcours/sandbox-planche-model";
import { lireLazAvec, type CodecLaz } from "./decodeur-laz";
import creerLazPerf from "laz-perf/lib/worker/laz-perf.js";
import binaire from "laz-perf/lib/worker/laz-perf.wasm?url";

export type ReponseLaz = {ok:true;nuage:NuagePointsLu}|{ok:false;code:ErreurLectureNuage};
type Fabrique = (o:{locateFile:(p:string)=>string})=>Promise<CodecLaz>;
const port = self as unknown as {
  onmessage: ((e:MessageEvent<ArrayBuffer>)=>void)|null;
  postMessage: (r:ReponseLaz,t?:Transferable[])=>void;
};
port.onmessage=async ({data})=>{
  try {
    // Le worker entier n'est construit que pour un LAZ ; son import statique ne touche pas le bundle Planche.
    const creer=creerLazPerf as unknown as Fabrique;
    const nuage=await lireLazAvec(new Uint8Array(data),()=>creer({locateFile:(p)=>p.endsWith(".wasm")?binaire:p}));
    port.postMessage({ok:true,nuage},[nuage.points.buffer as ArrayBuffer,...(nuage.couleurs?[nuage.couleurs.buffer as ArrayBuffer]:[])]);
  } catch(e) {
    port.postMessage({ok:false,code:e instanceof ErreurNuagePoints?e.code:"laz-codec"});
  }
};
