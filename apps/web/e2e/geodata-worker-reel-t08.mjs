/**
 * Essai T08 du Geospatial Diagram Engine : le vrai Worker du Studio, dans un vrai fil Node, sous l'ordonnanceur du Studio.
 * Une panne de fil est reprise une seule fois ; une révision plus récente écarte la précédente ; le droit retiré pendant le
 * calcul et l'annulation ne rendent aucune valeur. Seul le transport des messages est adapté : ce n'est pas un essai de navigateur.
 * NODE_OPTIONS=--import=tsx node apps/web/e2e/geodata-worker-reel-t08.mjs
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Worker as Fil } from "node:worker_threads";
import { setTimeout as pause } from "node:timers/promises";
import { build } from "esbuild";
import { COMPOSITION_INITIALE } from "@parcours/geodata-model";
import { Ordonnanceur } from "../src/modules/studio/taches/ordonnanceur.ts";
import { creerPiloteDiagrammeSite, calculerDiagrammeSite } from "../src/modules/studio/taches/pilote-diagramme-ce04.ts";
import { executeurHotes } from "../src/modules/studio/taches/pool-studio.ts";
import { HoteWorker } from "../src/modules/studio/workers/hote-worker.ts";
import { validerValeurStudio } from "../src/modules/studio/workers/validation-messages.ts";
// Le fil exécute le Worker du Studio tel quel ; `self` et ses messages passent par le port du fil.
const dossier = mkdtempSync(join(tmpdir(), "gde-t08-"));
const banc = join(dossier, "banc.mjs");
await build({
  stdin: { resolveDir: fileURLToPath(new URL("../src/", import.meta.url)), loader: "ts", contents: `
    import { parentPort, workerData } from "node:worker_threads";
    const portee = { onmessage: null, postMessage: (x) => parentPort.postMessage(x) };
    globalThis.self = portee;
    await import("./modules/studio/workers/studio.worker.ts");
    parentPort.on("message", (data) => {
      if (workerData.coupure) process.exit(18); // Panne voulue du premier fil.
      setTimeout(() => portee.onmessage?.({ data }), 45);
    });
  ` },
  outfile: banc, bundle: true, platform: "node", format: "esm", target: "node22", logLevel: "error",
});
const fils=[];
const hote=new HoteWorker({delaiMs:9000,workerDisponible:()=>true,valider:validerValeurStudio,
  creer:()=>{
    const fil=new Fil(banc,{workerData:{coupure:fils.length===0}});
    fils.push(fil);
    let arrete=false;
    return {
      postMessage:message=>fil.postMessage(message),
      terminate:()=>{arrete=true;void fil.terminate();},
      addEventListener:(type,fn)=>{
        if(type==="message")fil.on(type,data=>fn({data}));
        if(type==="messageerror"||type==="error")fil.on(type,(e)=>{if(type==="error")console.error(String(e));fn(e);});
        if(type==="error")fil.on("exit",code=>{if(!arrete&&code!==0)fn({code});});
      },
    };
  }});
const ordonnanceur=new Ordonnanceur({executer:executeurHotes([hote]),concurrence:1,delaiMs:9000,reprisesMax:1});
const zone={id:"zone-temoin",revision:1,geometrie:{type:"Polygon",coordinates:[[[-7.6,33.5],[-7.59,33.5],[-7.59,33.51],[-7.6,33.5]]]}};
const resolution=revision=>({genre:"pret",cleCalcul:`temoin/revision/${revision}`,composition:COMPOSITION_INITIALE,
  provenance:{zone:{zoneId:zone.id,revision,crsSource:"OGC:CRS84"},composition:{carteId:"carte-temoin",revision},
    methode:{id:"contour-site",version:"1"},couches:[]}});
const pilote=creerPiloteDiagrammeSite(ordonnanceur,"c2-t08");
try {
  const r=resolution(1);
  const premier=await pilote.demander(r,zone,async()=>r);
  assert.equal(hote.creations,2,"un seul redémarrage après la panne du fil");
  assert.equal(premier.genre,"pret");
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
  console.log("OK vrai Worker du Studio sous Node : une reprise après la panne, même contour que le calcul direct, révision tardive écartée, droit relu, calcul annulé");
} finally {hote.arreter();await Promise.allSettled(fils.map(f=>f.terminate()));rmSync(dossier,{recursive:true,force:true});}
