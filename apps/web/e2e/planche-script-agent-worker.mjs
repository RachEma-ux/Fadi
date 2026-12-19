/** F23.4 : vrai Worker des Scripts dans un fil Node, sans prétendre à une preuve Chromium. */
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine=fileURLToPath(new URL("../../../",import.meta.url));
const tmp=await mkdtemp(join(tmpdir(),"fadi-schema-recette-"));
const modele=join(racine,"packages/sandbox-planche-model/src/index.ts");
const fichierWorker=join(racine,"apps/web/src/modules/sandbox/planche/scripts-planche.worker.ts");
const fichierClient=join(racine,"apps/web/src/modules/sandbox/planche/agents-script-execution.ts");
const worker=join(tmp,"worker.mjs"),jeu=join(tmp,"jeu.mjs");
const options={bundle:true,platform:"node",format:"esm",alias:{"@parcours/sandbox-planche-model":modele},logLevel:"error"};
try{
  await build({...options,outfile:worker,stdin:{resolveDir:racine,contents:`
import {parentPort} from "node:worker_threads";
globalThis.self={onmessage:null,postMessage:x=>parentPort.postMessage(x)};
await import(${JSON.stringify(fichierWorker)});
parentPort.on("message",data=>self.onmessage?.({data}));
`}});
  await build({...options,outfile:jeu,stdin:{resolveDir:racine,contents:`
import assert from "node:assert/strict";
import {Worker} from "node:worker_threads";
import {ajouterRectangle,modeleVide,v3,empreintePlanche,lireDemandeScriptAgent,simulerPropositionAgent} from "@parcours/sandbox-planche-model";
import {lancerScriptProposeApresAccord} from ${JSON.stringify(fichierClient)};
const m=ajouterRectangle(modeleVide(),v3(0,0,0),v3(3,0,0),v3(0,2,0)).modele;
const face=Object.keys(m.racine.faces)[0],indices=[face,...Object.keys(m.racine.aretes)];
const base=empreintePlanche(m);
let demarrages=0,accord=false,courant=m;
const creer=()=>{
  demarrages++;
  const w=new Worker(new URL(${JSON.stringify(pathToFileURL(worker).href)}));
  const a={onmessage:null,onerror:null,postMessage:d=>w.postMessage(d),terminate:()=>void w.terminate()};
  w.on("message",data=>a.onmessage?.({data}));w.on("error",err=>a.onerror?.(err));return a;
};
const lancer=d=>lancerScriptProposeApresAccord(m,d,{accord:()=>accord,courant:()=>courant,creer});
const demande=(ids,script)=>lireDemandeScriptAgent({versionBase:1,portee:{genre:"selection",ids},nom:"Décaler",demande:"Témoin",script});
const source='planche.deplacer('+JSON.stringify(face)+', [0,0,1]);';
const d=demande(indices,source);
assert(d);
const avant=await lancer(d).issue;
assert.deepEqual(avant,{ok:false,raison:"perimee"});
assert.equal(demarrages,0);
accord=true;
const r=await lancer(d).issue;
assert(r.ok,JSON.stringify(r));
const serveur=simulerPropositionAgent(m,1,d);
assert(serveur.ok);
assert.equal(empreintePlanche(r.modele),empreintePlanche(serveur.modele));
assert.equal(empreintePlanche(m),base);
const hors=await lancer(demande([face],source)).issue;
assert.deepEqual(hors,{ok:false,raison:"portee"});
const obs=lancer(d);accord=false;
assert.deepEqual(await obs.issue,{ok:false,raison:"perimee"});
accord=true;
const stop=lancer(d);stop.arreter();
assert.deepEqual(await stop.issue,{ok:false,raison:"indisponible"});
console.log("F23.4 : aucun Worker avant accord ; vrai Worker, résultat canonique, hors portée, accord périmé et arrêt.");
`}});
  await import(pathToFileURL(jeu).href);
}finally{await rm(tmp,{recursive:true,force:true});}
