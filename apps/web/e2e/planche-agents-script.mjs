/** F23.4 : le script affiché reste inerte avant l’accord, même avec lecture de la proposition. */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
const base=(process.env.BASE_URL??"http://localhost:3001").replace(/\/$/,"");
const navigateur=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??undefined});
const id="recette-agents-script";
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
  await inscrireDansLaPage(p,`f234-${label}-${Date.now()}@example.com`,mdp,base);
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
try{
  const a=await compte("A"),{p,ctx}=a,A=await jeton(a,"Agent scripts");
  await p.goto(`${base}/sandbox`);await p.waitForFunction(()=>!!window.fadiPlanche);
  await p.locator("[data-planche-menu-ouvrir]").click();await p.locator("[data-planche-menu-item='ouvrir']").click();
  await p.locator(`[data-planche-ouvrir-compte='${id}']`).or(p.locator(`[data-planche-ouvrir='${id}']`)).first().click();
  await p.waitForFunction(()=>window.fadiPlanche?.modele().racine.faces.f9);
  const box=p.locator("[data-planche-agents-propositions]");
  await p.locator("[data-planche-bouton-agents]").click();await box.waitFor();
  const src='// Déplacer le témoin\nplanche.deplacer("f9", [0, 0, 1]);';
  const lot=(versionBase,ids,script=src)=>({versionBase,portee:{genre:"selection",ids},nom:"Script témoin",
    demande:"Déplacer le rectangle sans écriture avant accord",script});
  const cible={plancheId:id},dedans=["f9","e5","e6","e7","e8"];
  const poste=async x=>outil(ctx.request,A,"planche_proposer_script",{...cible,lot:x});
  const lire=async()=>(await outil(ctx.request,A,"planche_lire",cible)).structuredContent;
  assert.equal((await poste(lot(1,dedans,"const x = 1;"))).error?.code,-32602);
  const avant=await lire(),premier=(await poste(lot(1,dedans))).structuredContent;
  assert.equal(premier.etat,"attente");
  await box.locator(`[data-planche-agent-proposition="${premier.propositionId}"]`).click();
  const source=box.locator("[data-planche-agent-script]");
  assert.equal(await source.textContent(),src);
  assert.equal(await box.getByRole("button",{name:"Accepter et exécuter",exact:true}).count(),1);
  assert.deepEqual(await lire(),avant);
  const pas=await p.evaluate(()=>window.fadiPlanche.pas());
  await box.locator("[data-planche-agent-proposition-accepter]").click();
  await box.locator('[data-planche-agent-proposition-avis="appliquee"]').waitFor();
  await p.waitForFunction(n=>window.fadiPlanche.pas()===n+1,pas);
  assert.equal((await lire()).version,2);
  const hist=(await (await ctx.request.get(`${base}/sandbox/agents/propositions/${id}/journal`)).json()).propositions;
  assert.equal(hist[0].demande.script,src);
  const hors=(await poste(lot(2,["f9"]))).structuredContent;
  assert.equal(hors.etat,"attente","Aucun calcul géométrique avant l’accord");
  await box.locator(`[data-planche-agent-proposition="${hors.propositionId}"]`).click();
  await box.locator("[data-planche-agent-proposition-accepter]").click();
  await box.locator('[data-planche-agent-proposition-avis="portee"]').waitFor();
  assert.equal((await lire()).version,2);
  await box.locator("[data-planche-agent-proposition-refuser]").click();
  await box.locator('[data-planche-agent-proposition-avis="refusee"]').waitFor();
  assert.equal((await lire()).version,2);
  assert.deepEqual(a.erreurs,[]);
  console.log("F23.4 : texte affiché intact, clic avant Worker et pose unique, source journalisée, refus hors portée.");
}finally{await navigateur.close();}
