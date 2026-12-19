/** Mesure locale reproductible. Ne pas en faire un test de durée en CI. */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { compilerVolume,sourceVolume,booleensVolume } from "./lib-volume-f04.mjs";
const tmp=await mkdtemp(join(tmpdir(),"fadi-mesure-volume-"));
const jeu=join(tmp,"mesure.mjs");
try{
 await compilerVolume(jeu,`
import {Worker,parentPort,isMainThread} from "node:worker_threads";
import {performance} from "node:perf_hooks";
import {cpus,availableParallelism} from "node:os";
import {casVolumeMesure as cas} from ${JSON.stringify(sourceVolume)};
import {chargerBooleens} from ${JSON.stringify(booleensVolume)};
import {recalculerVolume,preparerRecalculVolume,calculerRecalculVolume} from "@parcours/sandbox-planche-model";
async function faire(m,id){
  const moteur=await chargerBooleens();
  const t=performance.now(),r=recalculerVolume(m,moteur,id);
  if(!r.ok)throw Error(r.motif??"inconnu");
  return performance.now()-t;
}
if(!isMainThread){
  parentPort.on("message",async travail=>{
    try{
      const moteur=await chargerBooleens();
      const t=performance.now(), r=calculerRecalculVolume(travail,moteur);
      if(!r.ok)throw Error(r.motif);
      parentPort.postMessage({ms:performance.now()-t});
    }catch(e){parentPort.postMessage({erreur:String(e)});}
  });
}else{
  console.log(JSON.stringify({node:process.version,cpu:cpus()[0]?.model,parallele:availableParallelism()}));
  async function mesurer(d){
    const p=preparerRecalculVolume(d.modele,d.occ);
    const t=performance.now(),fil=new Worker(new URL(import.meta.url));
    try{
      const x=await new Promise((r,refus)=>{fil.once("message",r);fil.once("error",refus);fil.postMessage(p.travail);});
      if(x.erreur)throw Error(x.erreur);
      return [performance.now()-t,x.ms];
    }finally{await fil.terminate();}
  }
  const q=xs=>{const s=xs.slice().sort((a,b)=>a-b);return [s[Math.ceil(s.length*.5)-1],s[Math.ceil(s.length*.95)-1]].map(n=>Math.round(n*100)/100);};
  for(const n of (process.env.NIVEAUX??"0,1,2,3,4").split(",").map(Number)){
    const d=cas(n);
    await faire(d.modele,d.occ);
    const direct=[],retour=[],calcul=[];
    for(let i=0;i<7;i++){
      direct.push(await faire(d.modele,d.occ));
      const [a,b]=await mesurer(d);retour.push(a);calcul.push(b);
    }
    console.log(JSON.stringify({n,faces:16*4**n,direct:q(direct),workerRetour:q(retour),workerCalcul:q(calcul),echantillons:7}));
  }
}
`);
 await import(pathToFileURL(jeu).href);
}finally{await rm(tmp,{recursive:true,force:true});}
