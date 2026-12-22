/** Mission Dot 17 : témoin du dépôt P.118 sur API locale et base jetable. Ne pas exécuter en préproduction. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash, randomBytes } from "node:crypto";
import { request, type APIResponse } from "playwright";
import { diagrammeZone } from "@parcours/geodata-model";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
const base=new URL(process.env.BASE_URL??"");
assert.ok(base.protocol==="http:"&&["localhost","127.0.0.1"].includes(base.hostname)&&base.port,"API locale et base jetable requises");
const ct=await request.newContext(), headers={origin:base.origin};
const api=base.origin+"/geodata/api";
const lire=async(r:APIResponse,status:number)=>{assert.equal(r.status(),status,(await r.text()).slice(0,300));return r.json()};
const sha=(cone:Uint8Array)=>createHash("sha256").update(cone).digest("hex");
try{
  assert.equal((await inscrireAvecContexte(ct,base.origin,{email:`gde17-p118-${Date.now()}@example.com`,password:randomBytes(18).toString("hex")})).status,201);
  assert.deepEqual(await lire(await ct.get(base.origin+"/projects"),200),[]);
  const initial=await lire(await ct.get(api+"/zones"),200);
  assert.deepEqual(initial.zones,[]);
  const fixture=await readFile(new URL("../../api/src/data/examples/p118-parcel.json",import.meta.url));
  const p=JSON.parse(fixture.toString("utf8")) as {sourceVersion:string;crsHypothesis:string;officialArea:number;areaLambert:number;
    vertexOrder:string[];bornesWgs84FromSource:{id:string;wgs84:{frame:string;lat:number;lon:number}}[]};
  assert.equal(p.sourceVersion,"8.19.0");
  assert.match(p.crsHypothesis,/hypothèse/i);
  assert.equal(p.vertexOrder.length,4);
  assert.equal(new Set(p.vertexOrder).size,4);
  const contour=p.vertexOrder.map(id=>{
    const pt=p.bornesWgs84FromSource.find(b=>b.id===id)?.wgs84;
    assert.equal(pt?.frame,"geographic");
    assert.ok(pt&&Number.isFinite(pt.lon)&&Number.isFinite(pt.lat));
    return [pt.lon,pt.lat];
  });
  const exemple=await lire(await ct.post(base.origin+"/examples/p118-exemple-complet/import",{headers,timeout:120000}),201);
  assert.equal(exemple.exampleMode,"reference");
  assert.equal(exemple.studio?.installe,true);
  const projet=base.origin+"/projects/"+exemple.id;
  const steps=await lire(await ct.get(projet+"/steps"),200);
  assert.deepEqual(steps.map((x:{number:number})=>x.number),Array.from({length:21},(_,i)=>i+1));
  const studio=projet+"/studio";
  const etudes=await lire(await ct.get(studio+"/studies"),200);
  assert.equal(etudes.exemple?.etat,"complete");
  const {variants:variantes}=await lire(await ct.get(studio+"/studies/"+etudes.studies[0].id+"/variants"),200);
  assert.equal(variantes.length,6);
  assert.deepEqual((await lire(await ct.get(api+"/zones"),200)).zones,[],"l'exemple ne publie pas automatiquement une zone GeoData");
  const geometrie={type:"Polygon",coordinates:[[...contour,contour[0]]]};
  const z=await lire(await ct.post(api+"/zones",{headers,data:{nom:"P.118 · contour d'exemple",nature:"zone",provenance:"coordonnees",
    texte:"Exemple du dépôt uniquement ; hypothèse de transformation, aucune altitude ni valeur cadastrale propre à cette zone.",
    provenanceDetail:`p118-parcel.json v${p.sourceVersion} SHA256 ${sha(fixture)}`,geometrie}}),201);
  assert.equal(z.revision,1);assert.equal(z.geometrieReparee,false);
  assert.match(z.avertissement,/indicative/);assert.equal(z.crs,"EPSG:4326");
  assert.ok(z.aireM2>0 && Math.abs(z.aireM2-p.officialArea)<20);
  const zoneRelue=(await lire(await ct.get(api+"/zones"),200)).zones.find((a:{id:string})=>a.id===z.id);
  assert.deepEqual(zoneRelue.geometrie,z.geometrie);
  const avant=diagrammeZone(z),apres=diagrammeZone(zoneRelue);
  assert.ok(avant?.barreMetres&&avant.chemins.length===1);
  // Les deux plans portent aussi des fonctions de projection : la comparaison vise leur contenu.
  assert.deepEqual(JSON.parse(JSON.stringify(apres)),JSON.parse(JSON.stringify(avant)));
  assert.equal(avant.definition.revision,1);
  console.log(`P.118 exemple v${p.sourceVersion} SHA256 ${sha(fixture).slice(0,12)} : 4 bornes de référence, zone privée relecture exacte, plan 2D natif, 6 variantes BIM et 21 étapes. Aires distinctes Lambert ${p.areaLambert.toFixed(2)} m² / inscrite ${p.officialArea} m² / zone GeoData ${z.aireM2.toFixed(2)} m². Pas d'altimétrie ni de transfert intégré.`);
} finally{await ct.dispose();}
