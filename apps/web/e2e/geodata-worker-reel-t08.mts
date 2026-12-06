/** T08 : exécute le Worker Studio natif dans un vrai fil Node ; shim de transport de test, aucun navigateur revendiqué. */
import assert from "node:assert/strict";
import { isMainThread, parentPort, workerData, Worker as Fil } from "node:worker_threads";
import { setTimeout as pause } from "node:timers/promises";
import { COMPOSITION_INITIALE, type ResolutionDiagrammeCE01 } from "@parcours/geodata-model";
import { Ordonnanceur } from "../src/modules/studio/taches/ordonnanceur.ts";
import { creerPiloteDiagrammeSite, calculerDiagrammeSite } from "../src/modules/studio/taches/pilote-diagramme-ce04.ts";
import { executeurHotes } from "../src/modules/studio/taches/pool-studio.ts";
import { HoteWorker } from "../src/modules/studio/workers/hote-worker.ts";
import { validerValeurStudio } from "../src/modules/studio/workers/validation-messages.ts";
if (!isMainThread) {
  const port=parentPort!;
  const portee={onmessage:null as ((e:{data:unknown})=>void)|null,postMessage:(x:unknown)=>port.postMessage(x)};
  (globalThis as unknown as {self:typeof portee}).self=portee;
  await import("../src/modules/studio/workers/studio.worker.ts");
  port.on("message",data=>{
    if(workerData?.coupure) process.exit(18); // panne transport intentionnelle et limitée au banc.
    setTimeout(()=>portee.onmessage?.({data}),45);
  });
} else {
  const fils:Fil[]=[];
  const hote=new HoteWorker({delaiMs:9000,workerDisponible:()=>true,valider:validerValeurStudio,
    creer:()=>{
      const fil=new Fil(new URL(import.meta.url),{workerData:{coupure:fils.length===0}});
      fils.push(fil);
      let arrete=false;
      return {
        postMessage:(message:unknown)=>fil.postMessage(message),
        terminate:()=>{arrete=true;void fil.terminate();},
        addEventListener:(type:string,fn:(e:unknown)=>void)=>{
          if(type==="message")fil.on(type,data=>fn({data}));
          if(type==="messageerror"||type==="error")fil.on(type,(e)=>{if(type==="error")console.error(String(e));fn(e);});
          if(type==="error")fil.on("exit",code=>{if(!arrete&&code!==0)fn({code});});
        },
      } as unknown as Worker;
    }});
  const ordonnanceur=new Ordonnanceur({executer:executeurHotes([hote]),concurrence:1,delaiMs:9000,reprisesMax:1});
  const zone={id:"zone-temoin",revision:1,geometrie:{type:"Polygon",coordinates:[[[-7.6,33.5],[-7.59,33.5],[-7.59,33.51],[-7.6,33.5]]]}};
  const resolution=(revision:number):ResolutionDiagrammeCE01=>({genre:"pret",cleCalcul:`temoin/revision/${revision}`,composition:COMPOSITION_INITIALE,
    provenance:{zone:{zoneId:zone.id,revision,crsSource:"OGC:CRS84"},composition:{carteId:"carte-temoin",revision},
      methode:{id:"contour-site",version:"1"},couches:[]}});
  const pilote=creerPiloteDiagrammeSite(ordonnanceur,"c2-t08");
  try {
    const r=resolution(1);
    const premier=await pilote.demander(r,zone,async()=>r);
    assert.equal(hote.creations,2,"un seul redémarrage après la panne du fil");
    assert.equal(premier.genre,"pret");
    if(premier.genre!=="pret"||r.genre!=="pret")throw new Error("Le pilote doit produire une valeur");
    assert.deepEqual(premier.valeur,calculerDiagrammeSite({zone,attendue:r.provenance.zone}));
    const p=pilote.demander(r,zone,async()=>r);
    for(let i=0;i<100&&hote.enCours===0;i++)await pause(2);
    assert.equal(hote.enCours,1);
    const r2=resolution(2),z2={...zone,revision:2};
    const courante=pilote.demander(r2,z2,async()=>r2);
    assert.deepEqual(await p,{genre:"perime"});
    const nouveau=await courante;
    assert.equal(nouveau.genre,"pret");
    if(nouveau.genre==="pret")assert.equal(nouveau.valeur.definition.revision,2);
    let lectures=0;
    const retire=await pilote.demander(r2,z2,async()=>++lectures===1?r2:{genre:"indisponible",entree:"acces"});
    assert.deepEqual(retire,{genre:"refus"});
    const ctrl=new AbortController();
    const demande=pilote.demander(r2,z2,async()=>r2,ctrl.signal);
    for(let i=0;i<100&&hote.enCours===0;i++)await pause(2);
    assert.equal(hote.enCours,1);
    ctrl.abort();
    assert.deepEqual(await demande,{genre:"annule"});
    console.log("T08 : vrai Worker Studio sous Node ; une reprise après la panne, égalité du contour direct, version tardive écartée, contrôle d'accès relu, calcul en cours annulé.");
  } finally {hote.arreter();await Promise.allSettled(fils.map(f=>f.terminate()));}
}
