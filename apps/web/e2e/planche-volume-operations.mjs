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
  const petit=produire(0), lourd=produire(3);
  navigateur=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??undefined});
  const c=await navigateur.newContext({viewport:{width:1440,height:920},locale:"fr-CH"});
  const p=await c.newPage(),erreurs=[];
  p.on("pageerror",e=>erreurs.push(e.message));
  await inscrireDansLaPage(p,`operations-volume-${Date.now()}@example.com`,randomBytes(15).toString("hex")+"Z1!",base);
  await p.waitForURL(/\/(accueil|projets)$/);
  for(const [id,f] of [["volume-f04-leger",petit],["volume-f04-lourd",lourd]]){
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
  // Revue #761 : premier geste au chargement à froid du moteur (chemin léger) puis « Active » tout de suite : la liste
  // reste bloquée pendant le chargement, le second geste n'est jamais perdu en silence (refusé, puis rejouable).
  const menuLeger=liste.getByRole("combobox");
  const op0=await menuLeger.inputValue(), op1=op0==="intersection"?"union":"intersection";
  const n0=await pas();
  await menuLeger.selectOption(op1);
  await cases.click({force:true,timeout:2000}).catch(()=>{});
  await p.waitForFunction(i=>window.fadiPlanche.pas()===i+1,n0);
  await p.waitForTimeout(300);
  assert.equal(await pas(),n0+1,"un seul pas pour le premier geste");
  assert.equal(await menuLeger.inputValue(),op1);
  assert.equal(await liste.locator('[data-planche-volume-active="false"]').count(),0,"le second geste n'est pas parti sur une liste périmée");
  assert.equal(await cases.isDisabled(),false,"liste rendue à la fin du calcul");
  // Les gestes sont des commandes (registre, Outils, raccourci Maj+Q) sur la ligne courante.
  assert.equal(await liste.locator("[data-planche-volume-courante='true']").count(),1);
  for(const id of ["changer-operation-volume","activer-operation-volume","monter-operation-volume","descendre-operation-volume"])
    assert.equal(await liste.locator(`[data-planche-commande='${id}']`).count(),1,id);
  await menuLeger.selectOption(op0);
  await p.waitForFunction(i=>window.fadiPlanche.pas()===i+2,n0);
  const n=await pas();
  await p.locator("[data-planche-vue]").focus();
  await p.keyboard.press("Control+Shift+Space");
  await p.keyboard.press("Shift+Q");
  await p.locator("[data-planche-deux-temps-commande='activer-operation-volume']").waitFor();
  await p.keyboard.press("Shift+A");
  await p.waitForFunction(i=>window.fadiPlanche.pas()===i+1,n);
  assert.equal(await liste.locator('[data-planche-volume-active="false"]').count(),1);
  await cases.click();
  await p.waitForFunction(i=>window.fadiPlanche.pas()===i+2,n);
  assert.equal(await liste.locator('[data-planche-volume-active="false"]').count(),0);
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
  assert.deepEqual(erreurs,[]);
  console.log("F04.2/4 : liste en Info entité, annulation unique, aperçu puis abandon sans écriture, résultat du Worker en un pas.");
}finally{await navigateur?.close();await rm(tmp,{recursive:true,force:true});}
