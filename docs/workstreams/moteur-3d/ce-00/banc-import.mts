/** Vrai protocole import Planche sur Worker Node, avec pont de messages Web minimal. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
const root=resolve(process.env.FADI_SOURCE??process.cwd());
const dir=resolve(root,"apps/web/src/modules/sandbox/planche");
const refs={"import-planche.worker.ts":"82c92df552dd1c662f3a1ecd8190b7ea728200aa","import-hors-fil.ts":"dd11bb857da15c4ff6fd0fb9ab3256b225d4e5e7"};
for(const [f,h] of Object.entries(refs)){
  const b=await readFile(resolve(dir,f));
  assert.equal(createHash("sha1").update(`blob ${b.length}\0`).update(b).digest("hex"),h);
}
const {lancerImport}=await import(pathToFileURL(resolve(dir,"import-hors-fil.ts")).href);
const requireFadi=createRequire(resolve(root,"package.json"));
const loader=pathToFileURL(requireFadi.resolve("tsx/esm/api")).href;
const workerSource=`
import { parentPort, workerData } from 'node:worker_threads';
globalThis.self={onmessage:null,postMessage:(x)=>parentPort.postMessage(x)};
const {register}=await import(workerData.loader);
register();
await import(workerData.module);
parentPort.on('message',data=>globalThis.self.onmessage({data}));
`;
const module=pathToFileURL(resolve(dir,"import-planche.worker.ts")).href;
let store=new Map<string,string>();
Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>{store.set(k,v);},removeItem:(k:string)=>{store.delete(k);}}});
const workerTimeout=30_000;
function run(donnees:string, report:(e:unknown)=>void, cancel=false) {
  let stop:Promise<number>|undefined;
  const x=lancerImport({format:"obj",donnees,echelle:1,nom:"CE00"}, report,{
    creer:()=>{
      const w=new Worker(new URL(`data:text/javascript,${encodeURIComponent(workerSource)}`),{workerData:{module,loader},execArgv:[]});
      const adapter={onmessage:null as (((x:{data:unknown})=>void)|null),onerror:null as ((e:unknown)=>void)|null,
        postMessage:(m:unknown)=>w.postMessage(m),terminate:()=>{stop=w.terminate();}};
      w.on("message",data=>adapter.onmessage?.({data}));
      w.on("error",e=>{console.error(e);adapter.onerror?.(e);});
      return adapter;
    }
  });
  if(cancel) x.annuler();
  const timer=setTimeout(()=>x.annuler(),workerTimeout);
  return x.issue.finally(async()=>{clearTimeout(timer);if(stop)await stop;});
}
function obj(n:number) {
  return Array.from({length:n},(_,i)=>`v ${i*3} 0 0\nv ${i*3+1} 0 0\nv ${i*3} 1 0\nf ${3*i+1} ${3*i+2} ${3*i+3}`).join("\n");
}
const reglage="fadi.sandbox.planche.import.debit";
const reg=(trianglesParSeconde:number)=>store.set(reglage,JSON.stringify({trianglesParSeconde,mesure:"2026-12-06T00:00:00Z"}));
reg(100);
assert.deepEqual(await run(obj(2400),()=>{}),{genre:"trop-gros",triangles:2400,borne:2000});
assert.deepEqual(await run(obj(2400),()=>{},true),{genre:"annule"});
const illisible=await run("pas un fichier OBJ",()=>{});
assert.equal(illisible.genre,"erreur");
const raw:object[]=[];
reg(10000);
for(const n of [120,1200]){
  let reference="";
  const donnees=obj(n);
  for(let i=-1;i<6;i++){
    const init=performance.now();const etats:unknown[]=[];
    const r=await run(donnees,e=>etats.push(e));
    const ms=performance.now()-init;
    assert.equal(r.genre,"fini",JSON.stringify(r));
    assert.equal(r.triangles,n);
    assert.ok(r.contenus.length>0);
    const sha256=createHash("sha256").update(JSON.stringify(r.contenus)).digest("hex");
    if(!reference) reference=sha256;else assert.equal(sha256,reference);
    raw.push({i,phase:i<0?"echauffement":"mesure",triangles:n,octets:Buffer.byteLength(donnees),ms,sha256,phases:etats.map((x:any)=>x.phase)});
  }
}
console.log(JSON.stringify({base:"185fcbd8f464d3888b594a711d4ffdcaf51511da",refs,node:process.version,raw,
  preuves:["surplafond 2400/2000","annulation","fichier illisible"],limites:"mesure inclut démarrage Worker et copie du message, pas le clic ou la pose navigateur"},null,2));
