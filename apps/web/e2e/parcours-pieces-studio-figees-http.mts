/** Mission Dot 14 : Parcours / catalogue natif / paquet Studio approuvé sur API locale et PostGIS jetable. */
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { referencePourPortfolio, relireReferencePortfolio } from "../../../packages/domain-model/src/portfolio-paquet-studio.ts";
import { request } from "playwright";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { inviterEtAccepter } from "./lib-invitations.mjs";
const base=new URL(process.env.BASE_URL??"");
assert.ok(base.protocol==="http:"&&base.hostname==="127.0.0.1"&&base.port,"recette locale et base jetable requises");
const contexts=await Promise.all(Array.from({length:3},()=>request.newContext()));
const clients=contexts.map(c=>async(method:string,path:string,data?:unknown)=>{
  const r=await c.fetch(base.origin+path,{method,data,headers:{origin:base.origin}});
  const bytes=await r.body();
  let body;try{body=JSON.parse(bytes.toString("utf8"));}catch{body=null;}
  return {status:r.status(),body,bytes,headers:r.headers()};
});
const [owner,editeur,autre]=clients as [typeof clients[number],typeof clients[number],typeof clients[number]];
const uid=randomUUID().slice(0,8);
const emails=["proprio","editeur","autre"].map(x=>`gde14-${x}-${uid}@example.com`);
const ok=async(r:Promise<Awaited<ReturnType<typeof owner>>>,statut:number)=>{
  const x=await r;assert.equal(x.status,statut,JSON.stringify(x.body));return x.body;
};
const sha=(b:Uint8Array)=>createHash("sha256").update(b).digest("hex");
try{
  for(let i=0;i<contexts.length;i++)
    assert.equal((await inscrireAvecContexte(contexts[i],base.origin,{email:emails[i],password:"gde14-synthese-jetable-123"})).status,201);
  const projet=await ok(owner("POST","/projects",{code:`GDE14-${uid}`,name:"Portfolio synthétique"}),201);
  assert.ok((await inviterEtAccepter(owner,editeur,projet.id,emails[1],"editeur")).ok);
  const p=`/projects/${projet.id}`, s=p+"/studio";
  const avant=await ok(owner("GET",p+"/steps"),200);
  assert.equal(avant.length,21);
  const etude=await ok(editeur("POST",s+"/studies",{name:"Étude synthétique"}),201);
  const e=s+"/studies/"+etude.study.id, v=e+"/variants/"+etude.variant.id;
  const ligne=(id:string,y:number)=>({toolId:"studio.dessin.ligne",params:{id,type:"line",start:{x:0,y},end:{x:4,y}}});
  const ajouter=(baseRevisionId:string,id:string,y:number)=>ok(editeur("POST",v+"/commands",
    {contractVersion:"studio-commands/1",requestId:randomUUID(),baseRevisionId,commands:[ligne(id,y)]}),200);
  const a=await ajouter(etude.revision.id,"ligne-a",0);
  const creer=await ok(editeur("POST",v+"/publications",{title:"Version A",contenu:"dessin-2d"}),201);
  const catalogue=()=>ok(owner("GET",p+"/documents"),200);
  assert.ok(!(await catalogue()).studioPackages.some((x:{publicationId:string})=>x.publicationId===creer.id));
  const uri=e+"/publications/"+creer.id;
  const soumis=await ok(editeur("POST",uri+"/soumettre",{}),200);
  await ok(owner("POST",uri+"/approuver",{manifestHash:soumis.manifestHash,revisionId:soumis.revisionId,documentHash:soumis.documentHash}),200);
  await ok(owner("POST",uri+"/diffuser",{}),200);
  const entree=async()=> (await catalogue()).studioPackages.find((x:{publicationId:string})=>x.publicationId===creer.id);
  const fige=await entree();
  assert.equal(fige.revisionId,a.revision.id);
  const fichier=fige.files.find((f:{format:string})=>f.format==="svg");
  assert.ok(fichier);
  const entreeA=referencePourPortfolio(projet.id,fige,"svg");
  assert.ok(entreeA.ok);
  const fichierA=await owner("GET",fichier.href);
  assert.equal(fichierA.status,200);
  assert.equal(sha(fichierA.bytes),fichier.sha256);
  const b=await ajouter(a.revision.id,"ligne-b",6);
  const ancien=await entree();
  assert.notEqual(b.revision.id,ancien.revisionId);
  assert.equal(ancien.revisionId,fige.revisionId);
  assert.equal(ancien.packageHash,fige.packageHash);
  assert.equal(ancien.freshness,"perimee");
  assert.deepEqual(referencePourPortfolio(projet.id,ancien,"svg"),{ok:false,cause:"non-diffuse"});
  assert.deepEqual(relireReferencePortfolio(entreeA.reference,projet.id,ancien),entreeA);
  assert.deepEqual(relireReferencePortfolio(entreeA.reference,projet.id,{...ancien,status:"retire"}),{ok:false,cause:"non-diffuse"});
  assert.deepEqual(relireReferencePortfolio(entreeA.reference,projet.id,{...ancien,revisionId:b.revision.id}),{ok:false,cause:"revision-ou-empreinte"});
  assert.deepEqual(relireReferencePortfolio(entreeA.reference,projet.id,{...ancien,files:[{...fichier,sha256:"0".repeat(64)}]}),{ok:false,cause:"revision-ou-empreinte"});
  assert.deepEqual(relireReferencePortfolio(entreeA.reference,"autre-projet",ancien),{ok:false,cause:"indisponible"});
  assert.deepEqual((await owner("GET",fichier.href)).bytes,fichierA.bytes);
  assert.equal((await autre("GET",p+"/documents")).status,404);
  assert.equal((await autre("GET",fichier.href)).status,404);
  const pubB=await ok(editeur("POST",v+"/publications",{title:"Version B",contenu:"dessin-2d"}),201);
  const uB=e+"/publications/"+pubB.id;
  const soumiseB=await ok(editeur("POST",uB+"/soumettre",{}),200);
  await ok(owner("POST",uB+"/approuver",{manifestHash:soumiseB.manifestHash,revisionId:soumiseB.revisionId,documentHash:soumiseB.documentHash}),200);
  await ok(owner("POST",uB+"/diffuser",{}),200);
  const remplacee=await entree();
  assert.equal(remplacee.diffusionStatus,"remplace");
  assert.deepEqual(relireReferencePortfolio(entreeA.reference,projet.id,remplacee),entreeA);
  assert.deepEqual((await owner("GET",fichier.href)).bytes,fichierA.bytes);
  await ok(owner("POST",uri+"/retirer",{comment:"Retrait de l'édition témoin"}),200);
  const retiree=await entree();
  assert.equal(retiree.diffusionStatus,"retire");
  assert.deepEqual(relireReferencePortfolio(entreeA.reference,projet.id,retiree),{ok:false,cause:"non-diffuse"});
  const apres=await ok(owner("GET",p+"/steps"),200);
  assert.deepEqual(apres.map((x:{number:number})=>x.number),Array.from({length:21},(_,i)=>i+1));
  console.log("Paquet Studio A absent du catalogue jusqu'à diffusion ; révision/empreinte et SVG inchangés après B ; A historique tant qu'il n'est pas retiré, accès étranger refusé ; Parcours garde les 21 étapes.");
} finally { await Promise.all(contexts.map(c=>c.dispose())); }
