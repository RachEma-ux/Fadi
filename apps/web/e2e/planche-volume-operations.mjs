/** F04.2/F04.4 : Info entité natif, historique unique, vrai Worker volumique et abandon sur un témoin. */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { modelesTemoins } from "./lib-volume-f04.mjs";

const base=(process.env.BASE_URL??"http://localhost:3001").replace(/\/$/,"");
const tmp=await mkdtemp(join(tmpdir(),"fadi-volume-chromium-"));
let navigateur;
try{
  const produire=await modelesTemoins(tmp);
  const petit=produire(0), lourd=produire(3), disjoint=produire(0,3);
  // Témoin F04.3 : source ouverte mais désactivée ; les anciennes faces du résultat restent en place.
  const fautif=structuredClone(produire(0));
  const occV=fautif.modele.racine.occurrences[fautif.occ];
  const defV=fautif.modele.definitions[occV.definition];
  const sourceFautive=defV.volumeCompose.sources[1];
  const geometrieFautive=fautif.modele.definitions[sourceFautive.definition].contenu;
  const faceEnlevee=Object.values(geometrieFautive.faces)[0];
  delete geometrieFautive.faces[faceEnlevee.id];
  sourceFautive.active=false;
  sourceFautive.transformation=[1,0,0,5,0,1,0,2,0,0,1,1,0,0,0,1];
  occV.transformation=[1,0,0,8,0,1,0,4,0,0,1,3,0,0,0,1];
  const monde=id=>{const p=geometrieFautive.sommets[id].position;return [p.x+13,p.y+6,p.z+4];};
  const extremes=faceEnlevee.exterieur.map((id,i,a)=>[...monde(id),...monde(a[(i+1)%a.length])]);
  navigateur=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??undefined});
  const c=await navigateur.newContext({viewport:{width:1440,height:920},locale:"fr-CH"});
  const p=await c.newPage(),erreurs=[];
  p.on("pageerror",e=>erreurs.push(e.message));
  await inscrireDansLaPage(p,`operations-volume-${Date.now()}@example.com`,randomBytes(15).toString("hex")+"Z1!",base);
  await p.waitForURL(/\/(accueil|projets)$/);
  for(const [id,f] of [["volume-f04-leger",petit],["volume-f04-lourd",lourd],["volume-f04-disjoint",disjoint],["volume-f04-defauts",fautif]]){
    const r=await c.request.put(`${base}/sandbox/planches/${id}`,{data:{nom:id,modele:f.modele,versionBase:0,operations:[]}});
    assert.equal(r.status(),200,await r.text());
  }
  await p.goto(`${base}/sandbox`);await p.waitForFunction(()=>!!window.fadiPlanche);
  const liste=p.locator("[data-planche-volume-operations]");
  const ouvrir=async(id,occurence,definition)=>{
    await p.locator("[data-planche-menu-ouvrir]").click();await p.locator("[data-planche-menu-item='ouvrir']").click();
    await p.locator(`[data-planche-ouvrir-compte='${id}']`).or(p.locator(`[data-planche-ouvrir='${id}']`)).first().click();
    await p.waitForFunction(({o,d})=>window.fadiPlanche.modele().definitions[window.fadiPlanche.modele().racine.occurrences[o]?.definition]?.contenu.faces[d],{o:occurence,d:definition});
    await p.evaluate(o=>window.fadiPlanche.choisir([o]),occurence);
    if(await p.evaluate(()=>window.fadiPlanche.panneau()!=="info-entite"))await p.locator('[data-planche-panneau-icone="info-entite"]').click();
    await liste.waitFor();
  };
  const premiereFace=f=>Object.keys(f.modele.definitions[f.modele.racine.occurrences[f.occ].definition].contenu.faces)[0];
  await ouvrir("volume-f04-leger",petit.occ,premiereFace(petit));
  const cases=liste.getByRole("checkbox");
  assert.equal(await cases.count(),1,"la source de base n'a pas de commande qui la désactive");
  const pas=()=>p.evaluate(()=>window.fadiPlanche.pas());
  // Revue #761 : premier geste au chargement à froid du moteur (chemin léger) puis « Active » tout de suite : le second geste
  // attend son tour et se rejoue sur la liste à jour, dans l'ordre (deux pas, aucun perdu).
  const menuLeger=liste.getByRole("combobox");
  const op0=await menuLeger.inputValue(), op1=op0==="intersection"?"union":"intersection";
  const n0=await pas();
  await menuLeger.selectOption(op1);
  await cases.click();
  await p.waitForFunction(i=>window.fadiPlanche.pas()===i+2,n0);
  assert.equal(await menuLeger.inputValue(),op1,"premier geste appliqué");
  assert.equal(await liste.locator('[data-planche-volume-active="false"]').count(),1,"second geste appliqué après le premier");
  assert.equal(await liste.locator("[data-planche-volume-en-attente]").count(),0,"plus aucun geste en attente");
  // Les gestes sont des commandes (registre, Outils, raccourci Maj+Q) sur la ligne courante.
  assert.equal(await liste.locator("[data-planche-volume-courante='true']").count(),1);
  for(const id of ["changer-operation-volume","activer-operation-volume","monter-operation-volume","descendre-operation-volume"])
    assert.equal(await liste.locator(`[data-planche-commande='${id}']`).count(),1,id);
  const n=await pas();
  await p.locator("[data-planche-vue]").focus();
  await p.keyboard.press("Control+Shift+Space");
  await p.keyboard.press("Shift+Q");
  await p.locator("[data-planche-deux-temps-commande='activer-operation-volume']").waitFor();
  await p.keyboard.press("Shift+A");
  await p.waitForFunction(i=>window.fadiPlanche.pas()===i+1,n);
  assert.equal(await liste.locator('[data-planche-volume-active="false"]').count(),0,"Maj+Q Maj+A réactive la ligne courante");
  await menuLeger.selectOption(op0);
  await p.waitForFunction(i=>window.fadiPlanche.pas()===i+2,n);
  await cases.click();
  await p.waitForFunction(i=>window.fadiPlanche.pas()===i+3,n);
  assert.equal(await liste.locator('[data-planche-volume-active="false"]').count(),1);
  const undo=p.locator("[data-planche-annuler]").first();
  if(await undo.isVisible())await undo.click();else{await cases.evaluate(e=>e.blur());await p.keyboard.press("Control+z");}
  await p.waitForFunction(i=>window.fadiPlanche.pas()===i+2,n);
  await p.evaluate(o=>window.fadiPlanche.choisir([o]),petit.occ);
  await liste.waitFor();
  assert.equal(await cases.count(),1);
  assert.equal(await liste.locator('[data-planche-volume-active="false"]').count(),0);

  await ouvrir("volume-f04-lourd",lourd.occ,premiereFace(lourd));
  const j=await pas();
  const menu=liste.getByRole("combobox");
  const avant=await p.evaluate(()=>JSON.stringify(window.fadiPlanche.modele()));
  let liberer;
  const suspension=new Promise(r=>{liberer=r;});
  const motif=/reduction-maillage\.worker(?:[^/]*)(?:\?.*)?$/;
  const retenir=async route=>{await suspension;await route.continue().catch(()=>{});};
  await c.route(motif,retenir);
  try {
    await menu.selectOption("intersection");
    await p.locator("[data-planche-volume-apercu-provisoire]").waitFor();
    await liste.locator("[data-planche-volume-annuler]").click();
    await p.locator("[data-planche-volume-apercu-provisoire]").waitFor({state:"hidden"});
    assert.equal(await pas(),j);
    assert.equal(await p.evaluate(()=>JSON.stringify(window.fadiPlanche.modele())),avant);
  }finally{liberer();await c.unroute(motif,retenir);}
  await menu.selectOption("intersection");
  await p.waitForFunction(i=>window.fadiPlanche.pas()===i+1,j);
  assert.equal(await menu.inputValue(),"intersection");
  // Contre-revue #761 (Codex E) : refus géométrique au chargement à froid du moteur, avec un geste en file. Le refus
  // clôt la file : motif visible, ligne restée active, un seul pas (le geste en attente n'est pas rejoué).
  // Contexte neuf, service worker bloqué : sinon le moteur sort de son cache sans passer par la route qui le diffère.
  const c2=await navigateur.newContext({viewport:{width:1440,height:920},locale:"fr-CH",serviceWorkers:"block",storageState:await c.storageState()});
  const p2=await c2.newPage();
  p2.on("pageerror",e=>erreurs.push(e.message));
  let lacher;
  const retenue=new Promise(r=>{lacher=r;});
  const moteurManifold=/manifold[^/]*\.(?:js|wasm)(?:\?.*)?$/;
  const differer=async route=>{await retenue;await route.continue().catch(()=>{});};
  await p2.route(moteurManifold,differer);
  try{
    await p2.goto(`${base}/sandbox`);await p2.waitForFunction(()=>!!window.fadiPlanche);
    const l2=p2.locator("[data-planche-volume-operations]");
    await p2.locator("[data-planche-menu-ouvrir]").click();await p2.locator("[data-planche-menu-item='ouvrir']").click();
    await p2.locator("[data-planche-ouvrir-compte='volume-f04-disjoint']").or(p2.locator("[data-planche-ouvrir='volume-f04-disjoint']")).first().click();
    await p2.waitForFunction(o=>!!window.fadiPlanche.modele().racine.occurrences[o],disjoint.occ);
    await p2.evaluate(o=>window.fadiPlanche.choisir([o]),disjoint.occ);
    if(await p2.evaluate(()=>window.fadiPlanche.panneau()!=="info-entite"))await p2.locator('[data-planche-panneau-icone="info-entite"]').click();
    await l2.waitFor();
    const k=await p2.evaluate(()=>window.fadiPlanche.pas());
    await l2.getByRole("combobox").selectOption("intersection");
    await l2.getByRole("checkbox").click();
    await l2.locator("[data-planche-volume-en-attente]").waitFor();
    lacher();
    await p2.waitForFunction(i=>window.fadiPlanche.pas()===i+1,k);
    await l2.locator('[role="status"]:not([data-planche-volume-en-attente])').waitFor();
    await p2.waitForTimeout(500);
    assert.equal(await p2.evaluate(()=>window.fadiPlanche.pas()),k+1,"le geste en file n'est pas rejoué après le refus");
    assert.equal(await l2.locator('[data-planche-volume-active="false"]').count(),0,"la ligne reste active");
    assert.equal(await l2.locator("[data-planche-volume-en-attente]").count(),0,"file vidée");
    assert.match(await l2.locator('[role="status"]:not([data-planche-volume-en-attente])').innerText(),/\S/,"motif du refus affiché");
  }finally{lacher();await p2.unroute(moteurManifold,differer);await c2.close();}
  await ouvrir("volume-f04-defauts",fautif.occ,premiereFace(fautif));
  const pasAvantDefaut=await pas();
  const modeleAvantDefaut=await p.evaluate(()=>JSON.stringify(window.fadiPlanche.modele()));
  await liste.getByRole("checkbox").click();
  await liste.getByRole("alert").waitFor();
  const commandeDefauts=liste.locator("[data-planche-commande='voir-aretes-volume']");
  await commandeDefauts.waitFor();
  assert.equal(await commandeDefauts.getAttribute("aria-pressed"),"false");
  assert.equal(await p.evaluate(()=>window.fadiPlanche.defautVolumeCourant()),null);
  await p.locator("[data-planche-vue]").focus();
  await p.keyboard.press("Control+Shift+Space");
  await p.keyboard.press("Shift+Q");
  await p.locator("[data-planche-deux-temps-commande='voir-aretes-volume']").waitFor();
  await p.keyboard.press("x");
  await p.waitForFunction(()=>window.fadiPlanche.defautVolumeCourant()?.length===6);
  const premier=await p.evaluate(()=>window.fadiPlanche.defautVolumeCourant());
  const proche=(a,b)=>a.every((x,i)=>Math.abs(x-b[i])<1e-5);
  assert.ok(extremes.some(s=>proche(s,premier)||proche([...s.slice(3),...s.slice(0,3)],premier)),"segment natif de la bonne source et dans le bon repère");
  const compteur=liste.locator("[data-planche-volume-defaut-courant]");
  assert.match(await compteur.innerText(),/1 sur 3/);
  await liste.getByRole("button",{name:"Défaut suivant"}).click();
  await p.waitForFunction(a=>JSON.stringify(window.fadiPlanche.defautVolumeCourant())!==JSON.stringify(a),premier);
  assert.match(await compteur.innerText(),/2 sur 3/);
  await liste.getByRole("button",{name:"Défaut précédent"}).click();
  await p.waitForFunction(a=>JSON.stringify(window.fadiPlanche.defautVolumeCourant())===JSON.stringify(a),premier);
  await commandeDefauts.click();
  await p.waitForFunction(()=>window.fadiPlanche.defautVolumeCourant()===null);
  await commandeDefauts.click();
  await p.waitForFunction(()=>window.fadiPlanche.defautVolumeCourant()!==null);
  await p.evaluate(()=>window.fadiPlanche.choisir([]));
  await p.waitForFunction(()=>window.fadiPlanche.defautVolumeCourant()===null);
  assert.equal(await pas(),pasAvantDefaut,"diagnostic, parcours et effacement sans pas d’historique");
  assert.equal(await p.evaluate(()=>JSON.stringify(window.fadiPlanche.modele())),modeleAvantDefaut,"aucune géométrie ni source n'est modifiée");
  assert.deepEqual(erreurs,[]);
  console.log("F04.2/4 : liste en Info entité, annulation unique, aperçu puis abandon sans écriture, résultat du Worker en un pas.");
}finally{await navigateur?.close();await rm(tmp,{recursive:true,force:true});}
