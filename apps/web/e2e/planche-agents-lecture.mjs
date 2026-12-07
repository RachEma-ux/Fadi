/** F23.2 : lecture autorisée par la personne ; aucun secret ni image réel dans le banc. */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
const base=(process.env.BASE_URL??"http://localhost:3001").replace(/\/$/,"");
const navigateur=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??undefined});
const id="recette-agents-vue";
const mot=()=>randomBytes(18).toString("hex")+"Z1!";
const modele={
  racine:{
    sommets:Object.fromEntries([[0,0],[4,0],[4,3],[0,3]].map(([x,y],i)=>[`s${i+1}`,{id:`s${i+1}`,position:{x,y,z:0}}])),
    aretes:Object.fromEntries([0,1,2,3].map(i=>[`e${i+5}`,{id:`e${i+5}`,a:`s${i+1}`,b:`s${(i+1)%4+1}`}])),
    faces:{f9:{id:"f9",exterieur:["s1","s2","s3","s4"],trous:[],normale:{x:0,y:0,z:1}}},
    courbes:{},occurrences:{},
  },definitions:{},prochainId:10,
};
async function compte(label){
  const ctx=await navigateur.newContext({viewport:{width:1440,height:920},locale:"fr-CH"});
  const p=await ctx.newPage(), erreurs=[], mdp=mot();
  p.on("pageerror",e=>erreurs.push(e.message));
  await inscrireDansLaPage(p,`f232-${label}-${Date.now()}@example.com`,mdp,base);
  await p.waitForURL(/\/(accueil|projets)$/);
  const put=await ctx.request.put(`${base}/sandbox/planches/${id}`,{data:{nom:`Planche ${label}`,modele,versionBase:0,operations:[]}});
  assert.equal(put.status(),200,await put.text());
  return {ctx,p,mdp,erreurs};
}
const jeton=async (c,nom)=>{
  const r=await c.ctx.request.post(`${base}/sandbox/agents/jetons`,{data:{nom,motDePasse:c.mdp,plancheId:id}});
  assert.equal(r.status(),201,await r.text());return r.json();
};
const outil=async (req,key,name,args)=>{
  const p=await req.post(`${base}/mcp/planche`,{headers:{Authorization:`Bearer ${key.jeton}`},data:{jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args}}});
  if(p.status()!==200)return {statut:p.status()};
  const j=await p.json();assert(j.result);return j.result;
};
try{
  const a=await compte("A"),b=await compte("B"),{p,ctx}=a;
  const A=await jeton(a,"Agent A"),C=await jeton(a,"Second agent A"),B=await jeton(b,"Agent B");
  await p.goto(`${base}/sandbox`);await p.waitForFunction(()=>!!window.fadiPlanche);
  await p.locator("[data-planche-menu-ouvrir]").click(); await p.locator("[data-planche-menu-item='ouvrir']").click();
  await p.locator(`[data-planche-ouvrir-compte="${id}"]`).click();
  await p.waitForFunction(()=>!!window.fadiPlanche.modele().racine.faces.f9);
  await p.evaluate(()=>window.fadiPlanche.choisir(["f9"]));
  const j=await outil(ctx.request,A,"planche_quantites",{plancheId:id});
  assert.equal(j.structuredContent.total.faces,12);assert.equal(j.structuredContent.total.volume,null);
  const avant=await outil(ctx.request,A,"planche_lire",{plancheId:id});
  const g=async(n)=>outil(ctx.request,A,n,{plancheId:id});
  const plus=d=>({plancheId:id,demandeId:d});
  const box=p.locator("[data-planche-agents]");await p.locator("[data-planche-bouton-agents]").click();await box.waitFor();
  const s=(await g("planche_selection")).structuredContent.demandeId;assert(s);
  const e=box.locator(`[data-planche-agents-demande="${s}"]`);await e.waitFor();assert.match(await e.innerText(),/Agent A/);
  assert.equal((await outil(ctx.request,A,"planche_selection",plus(s))).structuredContent.etat,"en_attente");
  await e.locator("[data-planche-agents-autoriser]").click();
  await e.waitFor({state:"detached"});
  assert.deepEqual((await outil(ctx.request,A,"planche_selection",plus(s))).structuredContent.resultat,{ids:["f9"],chemin:[]});

  const d=(await g("planche_capture")).structuredContent.demandeId;
  const cd=box.locator(`[data-planche-agents-demande="${d}"]`);await cd.waitFor();
  const ficheB=await b.ctx.request.get(`${base}/sandbox/planches/${id}`);
  assert.equal(ficheB.status(),200);
  const incarnationB=(await ficheB.json()).incarnation;assert.equal(typeof incarnationB,"string");
  const vueB=await b.ctx.request.get(`${base}/sandbox/agents/vue/${id}?version=1&incarnation=${encodeURIComponent(incarnationB)}`);
  assert.deepEqual((await vueB.json()).demandes,[],"Le compte B ne voit pas la demande");
  await cd.locator("[data-planche-agents-autoriser]").click();await cd.waitFor({state:"detached"});
  for(const [req,k] of [[ctx.request,C],[b.ctx.request,B]]){
    const r=await outil(req,k,"planche_capture",plus(d));
    assert.equal(r.structuredContent.etat,"non_evalue");assert(!r.content.some(x=>x.type==="image"));
  }
  const r=await outil(ctx.request,A,"planche_capture",plus(d));
  const image=r.content.find(x=>x.type==="image");assert(image&&image.mimeType==="image/png");
  assert.equal(Buffer.from(image.data,"base64").subarray(0,8).toString("hex"),"89504e470d0a1a0a");
  assert.equal((await outil(ctx.request,A,"planche_capture",plus(d))).structuredContent.etat,"non_evalue");
  const refuse=(await g("planche_capture")).structuredContent.demandeId;
  const cr=box.locator(`[data-planche-agents-demande="${refuse}"]`);await cr.waitFor();
  await cr.locator("[data-planche-agents-refuser]").click();await cr.waitFor({state:"detached"});
  assert.equal((await outil(ctx.request,A,"planche_capture",plus(refuse))).structuredContent.etat,"non_evalue");
  assert.deepEqual((await outil(ctx.request,A,"planche_lire",{plancheId:id})).structuredContent,avant.structuredContent);
  const journal=await ctx.request.get(`${base}/sandbox/agents/journal`);
  const ev=(await journal.json()).evenements;
  assert(ev.some(x=>x.outil==="planche_capture")&&ev.some(x=>x.outil==="planche_quantites"));
  assert(!JSON.stringify(ev).includes(image.data));
  await ctx.request.post(`${base}/sandbox/agents/jetons/${A.id}/revoquer`);
  assert.equal((await g("planche_capture")).statut,401);
  assert.deepEqual(a.erreurs,[]);assert.deepEqual(b.erreurs,[]);
  console.log("F23.2 : quantités natives, accord à l’écran, capture et sélection à usage unique, isolation, journal et révocation.");
}finally{await navigateur.close();}
