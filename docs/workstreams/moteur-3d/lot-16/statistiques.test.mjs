import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { installerCapteurs } from "./capteurs-navigateur.mjs";
import { comparerReperes, rangSup, resumeSerie } from "./statistiques.mjs";
test("ne remplace pas une métrique absente par zéro",()=>{
  assert.deepEqual(resumeSerie([null,undefined,NaN,Infinity]), {n:0,ignores:4,p50:null,p95:null,min:null,max:null});
  assert.deepEqual(resumeSerie([0,1,3,2,4,5]),{n:6,ignores:0,p50:2,p95:5,min:0,max:5});
  assert.throws(()=>rangSup([1],0),RangeError);
});
test("n'attribue pas un CPU, un autre profil ou une autre collecte à la même référence",()=>{
  const ref={sha:"base",corpus:"essai-v1",navigateur:"même",hote:"atelier",materiel:"test",os:"test",modeGraphique:"webgl2",profil:"desktop",ecran:{x:1},dpr:1,collecteGpu:false};
  assert.deepEqual(comparerReperes(ref,{...ref}),[]);
  assert.deepEqual(comparerReperes(ref,{...ref,profil:"mobile-émulé",collecteGpu:true}),["profil","collecteGpu"]);
  assert.deepEqual(comparerReperes({...ref,modeGraphique:null},{...ref,modeGraphique:null}),["modeGraphique"]);
});
test("capteur CPU : snapshots bornés, sans navigateur ni GPU revendiqué",()=>{
  let temps=0; const raf=new Map();let seq=0;
  const x=vm.createContext({structuredClone,performance:{now:()=>temps,getEntriesByType:()=>[]},devicePixelRatio:1,
    requestAnimationFrame:f=>{raf.set(++seq,f);return seq},cancelAnimationFrame:i=>raf.delete(i)});
  vm.runInContext(`(${installerCapteurs.toString()})({capacite:8})`,x);
  const c=x.fadiRecette16;
  c.debut("temoin");
  for(let j=0;j<14;j++){
    temps+=16;
    for(const f of [...raf.values()]){raf.clear();f(temps);}
  }
  const fin=c.fin();assert.equal(fin.ms,224);
  const r=c.relever();
  assert.equal(r.frames.length,8);
  assert.ok(r.frames.every(e=>e.ms===16));
  assert.equal(r.stats.gpu,"inactif");
  assert.equal(r.heapApproxChromium,null);
  assert.equal(c.pending(),0);
  c.effacer();assert.equal(c.relever().frames.length,0);
});
function fauxGpu({disjoint=false,pret=false,perdu=false}={}){
  const micro=[], reprises=[];
  let extrait=0,effaces=0,fin=0,dessins=0,attache=false,cree=0;
  const gl={
    CURRENT_QUERY:20, QUERY_RESULT_AVAILABLE:21, QUERY_RESULT:22,
    getExtension:()=>({TIME_ELAPSED_EXT:1,GPU_DISJOINT_EXT:2}),
    getQuery:()=>attache ? {} : null,
    isContextLost:()=>perdu,
    createQuery:()=>({id:++cree}),
    beginQuery(){attache=true},
    endQuery(){attache=false;fin++},
    deleteQuery(){effaces++},
    getParameter:()=>disjoint,
    getQueryParameter(_q,k){if(k===21)return pret;extrait++;return 400_000;},
    drawArrays(){dessins++},drawElements(){dessins++},
  };
  class Canvas{getContext(){return gl;}}
  const x=vm.createContext({HTMLCanvasElement:Canvas,structuredClone,performance:{now:()=>12,getEntriesByType:()=>[]},
    devicePixelRatio:1,requestAnimationFrame:()=>1,cancelAnimationFrame:()=>{},
    queueMicrotask:f=>micro.push(f),setTimeout:f=>reprises.push(f)});
  vm.runInContext(`(${installerCapteurs.toString()})({gpu:true})`,x);
  const c=x.fadiRecette16; const g=new Canvas().getContext("webgl2");
  return {c,g,micro,reprises, definir(x){if("pret" in x)pret=x.pret;if("perdu" in x)perdu=x.perdu;},
    rendre(){c.debut("dessin");g.drawArrays();g.drawElements();micro.shift()?.();c.fin();},
    etat:()=>({extrait,effaces,fin,dessins,cree})};
}
test("GPU : résultat lu uniquement quand il est prêt, après fin du chronomètre CPU",()=>{
  const f=fauxGpu();f.rendre();
  assert.deepEqual(f.etat(),{extrait:0,effaces:0,fin:1,dessins:2,cree:1});
  assert.equal(f.c.pending(),1);
  f.definir({pret:true});f.reprises.shift()();
  assert.equal(f.c.pending(),0);
  assert.equal(f.c.relever().gpu[0].ms,.4);
  assert.deepEqual(f.etat(),{extrait:1,effaces:1,fin:1,dessins:2,cree:1});
});
test("GPU : requête disjointe, expirée ou contexte perdu ne devient jamais une mesure",()=>{
  const f=fauxGpu({disjoint:true,pret:true});f.rendre();
  assert.equal(f.etat().extrait,0);assert.equal(f.etat().effaces,1);assert.equal(f.c.relever().stats.disjoint,1);
  const lent=fauxGpu();lent.rendre();
  for(let i=0;i<35&&lent.reprises.length;i++)lent.reprises.shift()();
  assert.equal(lent.c.relever().stats.expirations,1);assert.equal(lent.c.pending(),0);
  const perdu=fauxGpu();perdu.rendre();perdu.definir({perdu:true});perdu.reprises.shift()();
  assert.equal(perdu.c.relever().stats.pertes,1);assert.equal(perdu.c.relever().gpu.length,0);
  for(const r of [f,lent,perdu])assert.equal(r.etat().extrait,0);
});
test("le pilote refuse une instance non locale ou sans autorisation de jeu jetable avant Chromium",()=>{
  const script=fileURLToPath(new URL("./lancer-chromium.mjs",import.meta.url));
  const lancer=env=>spawnSync(process.execPath,[script],{env:{...process.env,CE16_INSTANCE_JETABLE:"non",...env},encoding:"utf8"});
  const distant=lancer({BASE_URL:"https://example.test",CE16_INSTANCE_JETABLE:"oui"});
  assert.notEqual(distant.status,0);
  assert.match(distant.stderr,/Instance locale jetable uniquement/);
  const local=lancer({BASE_URL:"http://127.0.0.1:3001"});
  assert.notEqual(local.status,0);
  assert.match(local.stderr,/crée des comptes et projets synthétiques/);
});
