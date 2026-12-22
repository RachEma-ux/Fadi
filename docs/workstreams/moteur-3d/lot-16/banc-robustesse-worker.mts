/** Référence Node réelle du candidat 16. Les Workers sont réels ; charge et barrières sont synthétiques. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { cpus, release } from "node:os";
import { monitorEventLoopDelay, performance } from "node:perf_hooks";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
const racine=resolve(process.env.FADI_SOURCE??process.cwd());
const dossier=resolve(racine,"apps/web/src/modules/studio/taches");
// Le code mesuré est relevé, jamais figé : deux traces ne se comparent que sur les mêmes empreintes (resumer-worker.mjs).
const sha=spawnSync("git",["rev-parse","HEAD"],{cwd:racine,encoding:"utf8"}).stdout.trim()||null;
const refs:Record<string,string>={};
for(const f of ["ordonnanceur.ts","empreinte.ts"]){
 const b=await readFile(resolve(dossier,f));
 refs[f]=createHash("sha1").update(`blob ${b.length}\0`).update(b).digest("hex");
}
const {Ordonnanceur,engagerApresVerification}=await import(pathToFileURL(resolve(dossier,"ordonnanceur.ts")).href);
const js=`
const {parentPort}=require("node:worker_threads");
const resultats=new Map();
parentPort.on("message", m=>{
  if(m.genre==="relacher") {
    const v=resultats.get(m.id);
    if(v){resultats.delete(m.id);parentPort.postMessage(v);}
    return;
  }
  const t=performance.now();
  let valeur=0x682;
  for(let i=0;i<m.n;i++)valeur=(Math.imul(valeur ^ i, 1664525)+1013904223)>>>0;
  const resultat={id:m.id,genre:"fini",valeur,calculMs:performance.now()-t};
  if(m.retenir) {
    resultats.set(m.id,resultat);
    parentPort.postMessage({id:m.id,genre:"pret",calculMs:resultat.calculMs});
  } else parentPort.postMessage(resultat);
});`;
type Charge={id:string,n:number,retenir:boolean};
type Trace={t:number,genre:string,id?:string,[k:string]:unknown};
const raw:object[]=[];
const copies=Number(process.env.CE16_SESSIONS??2);
assert.ok(Number.isInteger(copies)&&copies>=2&&copies<=10);
const refResultat=new Map<number,number>();
for(let session=0;session<copies;session++){
 const hist=monitorEventLoopDelay({resolution:10});hist.enable();
 const elu=performance.eventLoopUtilization();
 const demarrage=performance.now(), debutMemoire=process.memoryUsage();
 const ws=[new Worker(js,{eval:true}),new Worker(js,{eval:true})];
 await Promise.all(ws.map(w=>new Promise<void>((ok,fail)=>{w.once("online",ok);w.once("error",fail)})));
 const demarrageMs=performance.now()-demarrage;
 const memo:Record<string,unknown>={demarrageMs,debutMemoire,apresDemarrage:process.memoryUsage()};
 const trace:Trace[]=[];
 const t0=performance.now();
 const voir=(genre:string,id?:string,v:object={})=>trace.push({t:performance.now()-t0,genre,...(id?{id}:{}),...v});
 const renvois=new Map<string,{worker:Worker,ok:(n:number)=>void,n:number,detach:()=>void}>();
 let erreurWorker:unknown=null;
 for(const w of ws){
  w.on("error",e=>{erreurWorker=e;voir("worker-error",undefined,{nom:e.name})});
  w.on("message",m=>{
   const p=renvois.get(m.id);
   voir(`worker-${m.genre}`,m.id,{calculMs:m.calculMs});
   if(!p||m.genre!=="fini")return;
   renvois.delete(m.id);p.detach();
   const a=refResultat.get(p.n);
   if(a===undefined)refResultat.set(p.n,m.valeur);
   else assert.equal(a,m.valeur);
   p.ok(m.valeur);
  });
 }
 const ord=new Ordonnanceur({concurrence:2,concurrenceFond:1,delaiMs:4000,gardeMs:0,reprisesMax:0,
   surEvenement:(e:object)=>voir("ordonnanceur",undefined,e),
   executer:({charge,emplacement,signal}:{charge:Charge,emplacement:number,signal:AbortSignal})=>new Promise<number>(ok=>{
     const w=ws[emplacement]!;
     const inter=()=>voir("signal",charge.id);
     signal.addEventListener("abort",inter,{once:true});
     renvois.set(charge.id,{worker:w,ok,n:charge.n,detach:()=>signal.removeEventListener("abort",inter)});
     voir("envoye",charge.id,{emplacement,n:charge.n});
     w.postMessage({genre:"calcul",...charge});
   })
 });
 const delay=(n:number)=>new Promise(ok=>setTimeout(ok,n));
 const attendre=async (f:()=>boolean,n=2500)=>{
  const debut=performance.now();
  while(!f()){
    if(erreurWorker)throw erreurWorker;
    if(performance.now()-debut>n)throw Error("barrière locale non atteinte");
    await delay(2);
  }
 };
 const attendrePret=(id:string)=>attendre(()=>trace.some(e=>e.genre==="worker-pret"&&e.id===id));
 const relacher=(id:string)=>{const p=renvois.get(id);assert.ok(p);voir("relache",id);p.worker.postMessage({genre:"relacher",id});};
 const commits:string[]=[];
 const job=(id:string,{n=1_000_000,retenir=false,classe="interactive",cle=id,revision=id,delaiMs=4000}:{
   n?:number,retenir?:boolean,classe?:"interactive"|"fond",cle?:string,revision?:string,delaiMs?:number}={})=>
  ord.soumettre({cle,classe,nature:"charge-synthetique",charge:{id,n,retenir},empreinte:{revision,parametres:id},delaiMs,
    surResultat:()=>{commits.push(id);voir("engage",id);}
  });
 try {
  for(let i=0;i<3;i++)assert.equal((await job(`chauffe-${i}`).issue).etat,"done");
  memo.apresChauffe=process.memoryUsage();
  for(let i=0;i<8;i++){
   const f=`fond-${i}`,s=`fond-suivant-${i}`, l=job(f,{classe:"fond",retenir:true,n:3_000_000});
   await attendrePret(f);
   const attenteFond=job(s,{classe:"fond",n:3_000_000});
   assert.equal(attenteFond.tache.etat,"queued");
   assert.equal((await job(`lecture-${i}`,{n:i%2?1_000_000:125_000}).issue).etat,"done");
   assert.equal(attenteFond.tache.etat,"queued");
   relacher(f);assert.equal((await l.issue).etat,"done");assert.equal((await attenteFond.issue).etat,"done");
  }
  for(let i=0;i<4;i++){
   let id=`coop-${i}`;
   const demande=job(id,{retenir:true});await attendrePret(id);
   voir("demande-annulation",id);demande.demanderAnnulation();
   assert.equal(demande.tache.etat,"cancel_requested");assert.ok(!commits.includes(id));relacher(id);
   const r=await demande.issue;assert.equal(r.etat,"cancelled");assert.ok(r.nonEngage);
   assert.equal(engagerApresVerification(r.nonEngage,"revision-courante-distincte",()=>true),null);
   assert.equal(engagerApresVerification(r.nonEngage,id,()=>false),null);
   assert.ok(!commits.includes(id));
   id=`ancien-${i}`;
   const ancien=job(id,{cle:`meme-cle-${i}`,retenir:true});await attendrePret(id);
   const actuel=job(`nouveau-${i}`,{cle:`meme-cle-${i}`});
   assert.equal((await ancien.issue).etat,"superseded");assert.equal((await actuel.issue).etat,"done");
   relacher(id);await attendre(()=>ancien.tache.etat==="stale");assert.ok(!commits.includes(id));
   id=`annule-${i}`;
   const dur=job(id,{retenir:true});await attendrePret(id);voir("annulation-ferme",id);dur.annuler();
   assert.equal((await dur.issue).etat,"cancelled");relacher(id);await attendre(()=>!renvois.has(id));assert.ok(!commits.includes(id));
   id=`delai-${i}`;
   const delai=job(id,{retenir:true,delaiMs:50});await attendrePret(id);
   assert.equal((await delai.issue).etat,"timed-out");
   relacher(id);await attendre(()=>!renvois.has(id));assert.ok(!commits.includes(id));
  }
  assert.equal(ord.enCours,0);assert.equal(ord.enFile,0);
  memo.apresParcours=process.memoryUsage();
 } finally {
  ord.toutAnnuler();
  await Promise.all(ws.map(w=>w.terminate()));
  hist.disable();
 }
 memo.apresArret=process.memoryUsage();
 const quant=(x:number)=>Number.isFinite(x)&&x>0&&x<1e12?x/1e6:null;
 raw.push({session,trace,commits,memo,mainEventLoop:{utilisation:performance.eventLoopUtilization(elu),p50Ms:quant(hist.percentile(50)),p95Ms:quant(hist.percentile(95))}});
}
console.log(JSON.stringify({sha,refs,node:process.version,cpu:cpus()[0]?.model,os:release(),raw,
 limites:"Workers Node réels et ordonnancement exact ; rôle du navigateur, GPU, mémoire JS isolée par document, mobile réel et latence en production non mesurés. RSS du processus Node, pas octets GPU."},null,2));
