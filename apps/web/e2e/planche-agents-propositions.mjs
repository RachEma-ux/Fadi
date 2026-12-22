/** F23.3 : création en attente, accord humain, journal, refus hors portée et version. */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
const base=(process.env.BASE_URL??"http://localhost:3001").replace(/\/$/,"");
const navigateur=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??undefined});
const id="recette-agents-propositions";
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
  await inscrireDansLaPage(p,`f233-${label}-${Date.now()}@example.com`,mdp,base);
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
  const A=await jeton(a,"Agent A"),C=await jeton(a,"Autre agent du compte");
  await p.goto(`${base}/sandbox`);await p.waitForFunction(()=>!!window.fadiPlanche);
  await p.locator("[data-planche-menu-ouvrir]").click();await p.locator("[data-planche-menu-item='ouvrir']").click();
  const compteP=p.locator(`[data-planche-ouvrir-compte='${id}']`),
    local=p.locator(`[data-planche-ouvrir='${id}']`);
  await compteP.or(local).first().click();
  await p.waitForFunction(()=>window.fadiPlanche?.modele().racine.faces.f9);
  const box=p.locator("[data-planche-agents-propositions]");
  await p.locator("[data-planche-bouton-agents]").click();await box.waitFor();
  const lot=(versionBase,ids)=>({versionBase,portee:{genre:"selection",ids},demande:"Décaler le témoin d’un mètre",
    proposition:{contrat:"planche-actions/1",nom:"Décalage contrôlé",hypotheses:[{texte:"Sans changement d’échelle",motif:"Recette synthétique"}],
      actions:[{action:"deplacer",params:{elements:["f9"],vecteur:[0,0,1]}}]}});
  const dedans=["f9","e5","e6","e7","e8"],cible={plancheId:id};
  const poster=async x=>(await outil(ctx.request,A,"planche_proposer",{...cible,lot:x})).structuredContent;
  const lire=async()=>(await outil(ctx.request,A,"planche_lire",cible)).structuredContent;
  const avant=await lire();
  assert.deepEqual(await poster(lot(1,["f9"])),{etat:"refusee",motif:"portee"});
  const d=await poster(lot(1,dedans));assert.equal(d.etat,"attente");
  const autres=await b.ctx.request.get(`${base}/sandbox/agents/propositions/${id}`);
  assert.deepEqual((await autres.json()).propositions,[]);
  assert.equal((await outil(ctx.request,C,"planche_proposition_etat",{...cible,propositionId:d.propositionId})).structuredContent.etat,"indisponible");
  const choix=box.locator(`[data-planche-agent-proposition="${d.propositionId}"]`);
  await choix.click();
  const hypotheses=box.locator('[data-section-pliable="hypotheses-agent"]');
  assert(!await hypotheses.evaluate(e=>e.open),"Les hypothèses sont pliées au départ");
  assert.match(await hypotheses.locator("summary").innerText(),/1 hypothèse/);
  await hypotheses.locator("summary").click();
  assert.match(await box.innerText(),/Sans changement d’échelle/);
  assert.match(await box.innerText(),/Face 1/);
  assert.doesNotMatch(await box.innerText(),/\bf9\b/,"Aucun identifiant hors des références techniques");
  assert.deepEqual(await lire(),avant,"La simulation ne sauve rien");
  const pas=await p.evaluate(()=>window.fadiPlanche.pas());
  await box.locator("[data-planche-agent-proposition-accepter]").click();
  await box.locator('[data-planche-agent-proposition-avis="appliquee"]').waitFor();
  await p.waitForFunction(n=>window.fadiPlanche.pas()===n+1,pas);
  assert.equal((await lire()).version,2);
  assert.equal((await outil(ctx.request,A,"planche_proposition_etat",{...cible,propositionId:d.propositionId})).structuredContent.etat,"appliquee");
  const h=await ctx.request.get(`${base}/sandbox/agents/propositions/${id}/journal`);
  const j=(await h.json()).propositions;
  assert.equal(j.length,1);assert.equal(j[0].acteur,"agent");assert.equal(j[0].demande.proposition.nom,"Décalage contrôlé");
  assert.deepEqual(await poster(lot(1,dedans)),{etat:"refusee",motif:"perimee"});
  const e=await poster(lot(2,dedans));
  await box.locator(`[data-planche-agent-proposition="${e.propositionId}"]`).click();
  await box.locator("[data-planche-agent-proposition-refuser]").click();
  await box.locator('[data-planche-agent-proposition-avis="refusee"]').waitFor();
  assert.equal((await lire()).version,2);
  assert.deepEqual(a.erreurs,[]);assert.deepEqual(b.erreurs,[]);
  console.log("F23.3 : refus hors portée et version, accord humain seul, une opération, journal attribué et refus explicite.");
}finally{await navigateur.close();}
