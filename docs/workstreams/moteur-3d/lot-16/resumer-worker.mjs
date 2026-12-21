import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { resumeSerie } from "./statistiques.mjs";
const traces=await Promise.all(process.argv.slice(2).map(async p=>JSON.parse(await readFile(p,"utf8"))));
assert.ok(traces.length>0,"Préciser les traces Node");
for(const x of traces)assert.deepEqual([x.sha,x.refs,x.cpu,x.node,x.os],[traces[0].sha,traces[0].refs,traces[0].cpu,traces[0].node,traces[0].os]);
const a=traces.flatMap(x=>x.raw);
const r={demarrage:[],fond:[],lecturePetite:[],lectureMoyenne:[],attenteFond:[],annulationCoop:[],timeout:[],mainEventLoopP95:[]};
const h={sessions:a.length,traceEvenements:0,commits:0,reponsesPerimees:0,annulations:0,timeouts:0};
for(const s of a){
 r.demarrage.push(s.memo.demarrageMs);r.mainEventLoopP95.push(s.mainEventLoop.p95Ms);
 const parId=new Map();h.traceEvenements+=s.trace.length;h.commits+=s.commits.length;
 for(const e of s.trace)if(e.genre==="ordonnanceur"){const etats=parId.get(e.id)??new Map();etats.set(e.etat,e);parId.set(e.id,etats);}
 for(const t of parId.values()){
   const q=t.get("queued"), start=t.get("running"),done=t.get("done");
   if(t.has("stale"))h.reponsesPerimees++;
   if(t.has("cancelled"))h.annulations++;
   if(t.has("timed-out")){h.timeouts++;r.timeout.push(t.get("timed-out").t-start.t);}
   if(t.has("cancel_requested")&&t.has("cancelled"))r.annulationCoop.push(t.get("cancelled").t-t.get("cancel_requested").t);
   if(!done)continue;
   if(q.cle.startsWith("fond")){r.fond.push(done.t-start.t);if(q.cle.startsWith("fond-suivant"))r.attenteFond.push(start.t-q.t);}
   if(q.cle.startsWith("lecture-"))r[Number(q.cle.slice(8))%2?"lectureMoyenne":"lecturePetite"].push(done.t-start.t);
 }
}
console.log(JSON.stringify({h,statsMs:Object.fromEntries(Object.entries(r).map(([k,x])=>[k,resumeSerie(x)]))},null,2));
