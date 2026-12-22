/** F18.6a sans UI : le vrai Worker des Scripts dans un fil Node ; aucune preuve Chromium revendiquée. */
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine=fileURLToPath(new URL("../../../",import.meta.url));
const tmp=await mkdtemp(join(tmpdir(),"fadi-schema-recette-"));
const modele=join(racine,"packages/sandbox-planche-model/src/index.ts");
const fichierWorker=join(racine,"apps/web/src/modules/sandbox/planche/scripts-planche.worker.ts");
const fichierClient=join(racine,"apps/web/src/modules/sandbox/planche/schema-parametrique-execution.ts");
const exemples=join(racine,"packages/sandbox-planche-model/src/__fixtures__/schema-parametrique.ts");
const worker=join(tmp,"worker.mjs"),jeu=join(tmp,"jeu.mjs");
const fixtureChromium=process.argv.includes("--fixture-chromium");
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
import {ajouterRectangle,modeleVide,v3,modifierAnnotations,REGLAGES_DEFAUT,empreintePlanche,lireModelePlanche,differencePlanche,estDeltaPlanche,appliquerDeltaPlanche} from "@parcours/sandbox-planche-model";
import {lancerSchemaParametrique} from ${JSON.stringify(fichierClient)};
import {exemplesSchemas} from ${JSON.stringify(exemples)};
let demarrages=0;
function creer(){
 demarrages++;
 const w=new Worker(new URL(${JSON.stringify(pathToFileURL(worker).href)}));
 const a={onmessage:null,onerror:null,postMessage:d=>w.postMessage(d),terminate:()=>w.terminate()};
 w.on("message",data=>a.onmessage?.({data})); w.on("error",err=>a.onerror?.(err)); return a;
}
const m0=modifierAnnotations(ajouterRectangle(modeleVide(),v3(8,8,0),v3(1,0,0),v3(0,1,0)).modele,a=>{
 a.reglages={...REGLAGES_DEFAUT,parametres:{h:{id:"h",nom:"Hauteur",valeur:2.4}}};
}).modele;
let m=m0;
const lancer=(a,s)=>lancerSchemaParametrique(a,s,{courant:()=>m,creer});
for(const s of exemplesSchemas){
 const debut=m;
 const a=await lancer(debut,s).issue; if(!a.ok)throw new Error(JSON.stringify(a));
 m=a.modele;
 const id=m.annotations.schemasParametriques[s.id].groupe;
 const b=await lancer(m,s).issue; if(!b.ok)throw new Error(JSON.stringify(b));
 assert.equal(b.modele.annotations.schemasParametriques[s.id].groupe,id);
 assert.deepEqual(b.modele.racine.faces,m0.racine.faces);
 assert.equal(Object.keys(b.modele.racine.occurrences).length,Object.keys(debut.racine.occurrences).length+1);
 const delta=differencePlanche(debut,b.modele);
 assert(estDeltaPlanche(delta));
 assert.equal(empreintePlanche(appliquerDeltaPlanche(debut,delta)),empreintePlanche(b.modele));
 m=b.modele;
}
const relue=lireModelePlanche(JSON.parse(JSON.stringify(m)));
assert(relue); assert.equal(empreintePlanche(relue),empreintePlanche(m));
if(${fixtureChromium}){console.log(JSON.stringify(relue));}else{
const final=m, n=demarrages, s=exemplesSchemas[0];
const boucle={...s,noeuds:s.noeuds.map(x=>x.id==="pas"?{id:"pas",type:"calcul",operation:"sinus",a:"pas"}:x)};
assert.deepEqual(await lancer(m,boucle).issue,{ok:false,raison:"cycle"}); assert.equal(demarrages,n);
const annule=lancer(m,s);annule.arreter();assert.deepEqual((await annule.issue).raison,"arrete");
const perime=lancer(m,s);m=m0;assert.deepEqual(await perime.issue,{ok:false,raison:"perime"});
assert.equal(Object.keys(final.racine.occurrences).length,4);
const face=Object.keys(m0.racine.faces)[0];
const native={
 version:2,id:"lecture-v2",nom:"Lecture native",
 controles:{u:{min:0.5,max:2,unite:"m"}},
 noeuds:[
  {id:"z",type:"parametre",valeur:0},{id:"u",type:"parametre",valeur:1},
  {id:"a",type:"appel",fonction:"selection",entrees:[]},
  {id:"b",type:"indice",liste:"a",indice:"z"},{id:"c",type:"appel",fonction:"aire",entrees:["b"]},
  {id:"p",type:"point",xyz:["z","z","z"]},{id:"g",type:"appel",fonction:"boite",entrees:["p","c","u","u"]},
  {id:"h",type:"appel",fonction:"composant",entrees:["g"]},
 ],
};
const lancerNatif=(s)=>lancerSchemaParametrique(m,s,{courant:()=>m,creer,selection:[face]});
const recherche=await lancerNatif(native).issue;
if(!recherche.ok)throw new Error(JSON.stringify(recherche));
assert.deepEqual(recherche.modele.racine.faces,m.racine.faces);
assert.equal(Object.keys(recherche.modele.definitions).length,2);
const lu2=lireModelePlanche(recherche.modele);
assert.equal(lu2?.annotations?.schemasParametriques?.["lecture-v2"]?.schema.controles?.u?.max,2);
const refusMutation={...native,noeuds:[...native.noeuds,{id:"y",type:"appel",fonction:"effacer",entrees:["b"]}]};
const refus=await lancerNatif(refusMutation).issue;
assert.equal(refus.raison,"execution");assert.equal(refus.controle.erreur.cle,"introuvable");
assert.equal(Object.keys(m.racine.occurrences).length,0);
console.log("F18.6b : vrai Worker ; lecture sélection sur instantané, géométrie de copie imbriquée et refus d’écriture du modèle d’origine.");
console.log("F18.6a : Worker Scripts, 4 graphes synthétiques, relance sans doublon, relecture et delta, cycle, annulation et résultat périmé refusés.");
}
`}});
  await import(pathToFileURL(jeu).href);
}finally{await rm(tmp,{recursive:true,force:true});}
