/** F23.5 : catalogue informatif, proposition native soumise à l’accord. */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
const base=(process.env.BASE_URL??"http://localhost:3001").replace(/\/$/,"");
const navigateur=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??undefined});
const id="recette-agents-catalogue";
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
  await inscrireDansLaPage(p,`f235-${label}-${Date.now()}@example.com`,mdp,base);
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
  const j=await p.json();return j.result??j;
};
try {
  const a=await compte("A"),{p,ctx}=a,A=await jeton(a,"Agent métier");
  await p.goto(`${base}/sandbox`);await p.waitForFunction(()=>!!window.fadiPlanche);
  await p.locator("[data-planche-menu-ouvrir]").click();await p.locator("[data-planche-menu-item='ouvrir']").click();
  await p.locator(`[data-planche-ouvrir-compte='${id}']`).or(p.locator(`[data-planche-ouvrir='${id}']`)).first().click();
  await p.waitForFunction(()=>window.fadiPlanche?.modele().racine.faces.f9);
  await p.locator("[data-planche-bouton-agents]").click();
  const cat=p.locator("[data-planche-catalogue-agents]");
  await cat.locator("summary").click();
  await cat.getByRole("searchbox").fill("épaisseur");
  await cat.locator('[data-planche-catalogue-action="epaissirdalle"]').waitFor();
  assert.equal(await cat.locator('[data-planche-catalogue-action="declarerlocal"]').count(),0);
  await cat.getByRole("searchbox").fill("local");
  await cat.locator('[data-planche-catalogue-action="declarerlocal"]').waitFor();
  assert.equal(await cat.locator("[data-planche-catalogue-action] button").count(),0);
  assert.equal(await p.evaluate(()=>Object.keys(window.fadiPlanche.modele().annotations?.locaux??{}).length),0);
  const lot=(ids)=>({versionBase:1,portee:{genre:"selection",ids},demande:"Déclarer le local explicite",
    proposition:{contrat:"planche-actions/1",nom:"Local témoin",actions:[{action:"declarerlocal",params:{face:"f9",numero:"01",nom:"Salon"}}]}});
  const poste=(ids)=>outil(ctx.request,A,"planche_proposer",{plancheId:id,lot:lot(ids)});
  const refus=(await poste(["e5"])).structuredContent;
  assert.equal(refus.etat,"refusee");assert.equal(refus.motif,"portee");
  const attente=(await poste(["f9"])).structuredContent;
  assert.equal(attente.etat,"attente");
  const voir=p.locator(`[data-planche-agent-proposition="${attente.propositionId}"]`);
  await voir.click();
  const pas=await p.evaluate(()=>window.fadiPlanche.pas());
  assert.equal(await p.evaluate(()=>Object.keys(window.fadiPlanche.modele().annotations?.locaux??{}).length),0);
  await p.locator("[data-planche-agent-proposition-accepter]").click();
  await p.locator('[data-planche-agent-proposition-avis="appliquee"]').waitFor();
  await p.waitForFunction(n=>window.fadiPlanche.pas()===n+1,pas);
  const locaux=await p.evaluate(()=>Object.values(window.fadiPlanche.modele().annotations?.locaux??{}));
  assert.equal(locaux[0]?.nom,"Salon");assert.equal(locaux[0]?.face,"f9");assert.equal(locaux.length,1);
  assert.deepEqual(a.erreurs,[]);
  console.log("F23.5 : catalogue filtrable sans exécution ; refus hors portée ; opération native qui n’est appliquée qu’après le clic, en une étape.");
} finally { await navigateur.close(); }
