/** F04.4 : vrai Worker Maillage et Manifold dans Node (aucune prétention de recette navigateur). */
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine=fileURLToPath(new URL("../../../",import.meta.url));
const tmp=await mkdtemp(join(tmpdir(),"fadi-volumes-"));
const modele=join(racine,"packages/sandbox-planche-model/src/index.ts");
const rep=join(racine,"apps/web/src/modules/sandbox/planche");
const fichierWorker=join(rep,"reduction-maillage.worker.ts");
const worker=join(tmp,"worker.mjs"),jeu=join(tmp,"jeu.mjs");
const manifold=import.meta.resolve("manifold-3d");
const options={bundle:true,platform:"node",format:"esm",alias:{"@parcours/sandbox-planche-model":modele},logLevel:"error",
  plugins:[{name:"manifold-natif",setup(p){p.onResolve({filter:/^manifold-3d$/},()=>({path:manifold,external:true}));}}]};
try{
  await build({...options,outfile:worker,stdin:{resolveDir:racine,contents:`
import {parentPort} from "node:worker_threads";
globalThis.self={onmessage:null,postMessage:x=>parentPort.postMessage(x)};
await import(${JSON.stringify(fichierWorker)});
parentPort.on("message",data=>self.onmessage?.({data}));
`}});
  await build({...options,outfile:jeu,stdin:{resolveDir:racine,contents:`
import assert from "node:assert/strict";
import {Worker as Fil} from "node:worker_threads";
import {ajouterRectangle,pousserTirer,grouper,modeleVide,v3,volume,volumeDe,empreintePlanche,composerVolume,
  preparerRecalculVolume,preparerFermetureVolume,calculerRecalculVolume,poserRecalculVolume,ouvrirVolume,
  preparerEditionSourceVolume} from "@parcours/sandbox-planche-model";
import {recalculVolumeHorsFilRequis,recalculerVolumeHorsFil} from ${JSON.stringify(join(rep,"reduction-hors-fil.ts"))};
import {casVolumeMesure} from ${JSON.stringify(join(racine,"apps/web/e2e/fixtures/volume-compose-synthetique.ts"))};
import {chargerBooleens} from ${JSON.stringify(join(rep,"booleens-manifold.ts"))};
let tues=0;
// Worker de navigateur simulé sur un fil Node : propriétés onmessage/onerror et écouteurs (hôte commun lib/calcul).
globalThis.Worker=class extends EventTarget {
  constructor(){
    super();
    this.fil=new Fil(new URL(${JSON.stringify(pathToFileURL(worker).href)}));
    this.fil.on("message",data=>{const e=new MessageEvent("message",{data});this.onmessage?.(e);this.dispatchEvent(e);});
    this.fil.on("error",err=>{const e=Object.assign(new Event("error"),{message:err?.message??String(err),error:err});this.onerror?.(e);this.dispatchEvent(e);});
  }
  postMessage(data){this.fil.postMessage(data);}
  terminate(){tues++;void this.fil.terminate();}
};
function boite(dx){
  const f=ajouterRectangle(modeleVide(),v3(dx,0,0),v3(2,0,0),v3(0,2,0)).modele;
  const b=pousserTirer(f,Object.keys(f.racine.faces)[0],1.5).modele;
  return grouper(b,[...Object.keys(b.racine.faces),...Object.keys(b.racine.aretes)],{nom:"Cube"});
}
const moteur=await chargerBooleens(),a=boite(0);
const b0=boite(1),d0=b0.modele.definitions[b0.definition],ob0=b0.modele.racine.occurrences[b0.occurrence];
const dB={...d0,id:"d-temoin-B"}, oB={...ob0,id:"o-temoin-B",definition:dB.id};
const m={...a.modele,prochainId:Math.max(a.modele.prochainId,b0.modele.prochainId)+1,
  definitions:{...a.modele.definitions,[dB.id]:dB},racine:{...a.modele.racine,occurrences:{...a.modele.racine.occurrences,[oB.id]:oB}}};
const r=composerVolume(m,moteur,"soustraction",a.occurrence,oB.id);
const empreinte=empreintePlanche(r.modele);
const v=volumeDe(r.modele,r.occurrence).volume;
const l=preparerEditionSourceVolume(v.sources,{type:"activer",id:v.sources[1].id,actif:false});
assert(l.ok);
const p=preparerRecalculVolume(r.modele,r.occurrence,l.sources);
const direct=poserRecalculVolume(p,calculerRecalculVolume(p.travail,moteur));
const asynchrone=await recalculerVolumeHorsFil(p.travail).issue;
assert(asynchrone?.genre==="fini",JSON.stringify(asynchrone));
const applique=poserRecalculVolume(p,asynchrone.resultat);
assert.equal(empreintePlanche(applique.modele),empreintePlanche(direct.modele));
assert.equal(empreintePlanche(r.modele),empreinte);
assert.equal(volume(applique.modele,r.occurrence),6);
const cache=ouvrirVolume(r.modele,r.occurrence);
const ferme=preparerFermetureVolume(cache,r.occurrence);
const retour=await recalculerVolumeHorsFil(ferme.travail).issue;
assert(retour?.genre==="fini");
assert.equal(empreintePlanche(poserRecalculVolume(ferme,retour.resultat).modele),empreintePlanche(poserRecalculVolume(ferme,calculerRecalculVolume(ferme.travail,moteur)).modele));
const abandon=recalculerVolumeHorsFil(ferme.travail);
abandon.annuler();
assert.equal(await abandon.issue,null);
assert.equal(tues,3);
assert(volumeDe(cache,r.occurrence).volume.ouvert);
console.log("F04.4 : vrai fil Manifold, même résultat et même fermeture, abandon sans écriture.");
// Témoin F04.3 : le transport natif distingue succès, refus ordinaire et refus qualifié.
async function retourLourd(f,sources){
  const prep=preparerRecalculVolume(f.modele,f.occ,sources);
  assert(recalculVolumeHorsFilRequis(prep.travail),"le chemin natif doit choisir le Worker");
  const avant=empreintePlanche(f.modele);
  const issue=await recalculerVolumeHorsFil(prep.travail).issue;
  assert.equal(empreintePlanche(f.modele),avant);
  assert(issue?.genre==="fini",JSON.stringify(issue));
  return issue.resultat;
}
for(const [ecart,succes] of [[0.743,true],[3,false]]){
  const f=casVolumeMesure(3,ecart);
  const sources=volumeDe(f.modele,f.occ).volume.sources.map((s,i)=>i===0?s:{...s,operation:"intersection"});
  const resultat=await retourLourd(f,sources);
  assert.equal(resultat.ok,succes);
  if(!succes)assert.equal(resultat.diagnosticAretes,undefined);
}
const brut=casVolumeMesure(3);
const ouvert=structuredClone(brut.modele);
const sources=volumeDe(ouvert,brut.occ).volume.sources;
const def=structuredClone(ouvert.definitions[sources[1].definition]);
def.id="d-f043-worker-c";def.nom="Témoin C ouvert";
delete def.contenu.faces[Object.keys(def.contenu.faces)[0]];
ouvert.definitions[def.id]=def;
const resultat=await retourLourd({modele:ouvert,occ:brut.occ},[...sources,{...sources[1],id:"o-f043-worker-c",definition:def.id}]);
assert.equal(resultat.ok,false);
assert.deepEqual([resultat.diagnosticAretes?.rang,resultat.diagnosticAretes?.nom,resultat.diagnosticAretes?.aretes.length],[3,"Témoin C ouvert",3]);
console.log("F04.3 : le vrai Worker distingue succès, refus sans arêtes et refus avec trois arêtes sur la troisième source.");

`}});
  await import(pathToFileURL(jeu).href);
}finally{await rm(tmp,{recursive:true,force:true});}
