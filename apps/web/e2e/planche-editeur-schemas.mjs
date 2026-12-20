/** F18.6b : graphe natif, aperçu sans écriture, refus, enregistrement et usage téléphone. */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync,readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
const base=(process.env.BASE_URL??"http://localhost:3001").replace(/\/$/,"");
const out=process.env.OUT??"atelier-captures/planche-editeur-schemas";
const fixture=JSON.parse(readFileSync(new URL("./fixtures/planche-ajuster-dynamique.json",import.meta.url),"utf8"));
const id="recette-editeur-schemas";
mkdirSync(out,{recursive:true});
const navigateur=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??undefined});
try{
  const ctx=await navigateur.newContext({viewport:{width:1440,height:960},locale:"fr-CH"});
  const p=await ctx.newPage(),erreurs=[];
  p.on("pageerror",e=>erreurs.push(e.message));
  await inscrireDansLaPage(p,`schemas-${Date.now()}@example.com`,randomBytes(18).toString("hex")+"A9!",base);
  await p.waitForURL(/\/(accueil|projets)$/);
  const r=await ctx.request.put(`${base}/sandbox/planches/${id}`,{data:{nom:"Éditeur de schémas",modele:fixture.modele,versionBase:0,operations:[]}});
  assert(r.ok(),`${r.status()} ${await r.text()}`);
  async function ouvrir(){
    await p.goto(`${base}/sandbox`);
    await p.waitForFunction(()=>!!window.fadiPlanche);
    await p.locator("[data-planche-menu-ouvrir]").click();
    await p.locator("[data-planche-menu-item='ouvrir']").click();
    // Une Planche déjà ouverte dans ce navigateur est listée localement, plus sous le compte.
    await p.locator(`[data-planche-ouvrir-compte='${id}']`).or(p.locator(`[data-planche-ouvrir='${id}']`)).first().click();
    await p.waitForFunction(x=>!!window.fadiPlanche?.modele().racine.occurrences[x],fixture.source);
  }
  async function ouvrirSchemas(){
    await p.locator('[data-planche-panneau-icone="scripts"]').click();
    await p.locator("[data-planche-schema-onglet]").click();
    await p.locator("[data-planche-schemas]").waitFor();
  }
  await ouvrir();
  await p.locator("[data-planche-menu-ouvrir]").click();
  await p.locator('[data-planche-menu-item="extensions"]').click();
  await p.locator('[data-planche-extension-interrupteur="scripts"]').click();
  await p.keyboard.press("Escape");await p.keyboard.press("Escape");
  await ouvrirSchemas();
  const panneau=p.locator("[data-planche-schemas]"),appliquer=panneau.locator("[data-planche-schema-appliquer]");
  await panneau.locator("[data-planche-schema-exemple]").click();
  const modele=()=>p.evaluate(()=>window.fadiPlanche.modele());
  const pas=()=>p.evaluate(()=>window.fadiPlanche.pas());
  const avant=await modele(),initial=await pas();
  const noeud=panneau.getByRole("combobox",{name:"Nœud sélectionné",exact:true});
  await noeud.selectOption("hauteur");
  const curseur=panneau.locator("[data-planche-schema-curseur]");
  await curseur.focus();
  await curseur.press("End");
  await panneau.locator("summary").click();
  const code=await panneau.locator("[data-planche-schema-code]").innerText();
  assert.match(code,/planche\.boite/);
  await panneau.and(p.locator('[data-planche-schema-apercu="pret"]')).waitFor();
  assert.deepEqual(await modele(),avant);
  assert.equal(await pas(),initial);
  await panneau.locator('input[inputmode="decimal"]').first().fill("99");
  await panneau.locator('[data-planche-schema-erreur="forme"]').waitFor();
  assert(await appliquer.isDisabled());
  assert.deepEqual(await modele(),avant);
  await panneau.locator('input[inputmode="decimal"]').first().fill("3");
  await appliquer.click();
  const table=()=>p.evaluate(()=>window.fadiPlanche.modele().annotations?.schemasParametriques);
  await p.waitForFunction(()=>Object.values(window.fadiPlanche.modele().annotations?.schemasParametriques??{}).length===1);
  const entree=Object.values(await table())[0];
  assert.equal(await pas(),initial+1);
  assert.equal(entree.schema.noeuds.find(x=>x.id==="hauteur").valeur,3);
  assert.equal(Object.keys((await modele()).racine.occurrences).length,Object.keys(avant.racine.occurrences).length+1);
  await p.screenshot({path:`${out}/bureau.png`});
  await p.waitForFunction(async ({id,groupe})=>{
    const r=await fetch(`/sandbox/planches/${id}`);if(!r.ok)return false;
    const o=await r.json();return Object.values(o.modele?.annotations?.schemasParametriques??{}).some(x=>x.groupe===groupe);
  },{id,groupe:entree.groupe});
  await ouvrir();await ouvrirSchemas();
  await panneau.getByRole("combobox",{name:"Choisir un schéma",exact:true}).selectOption(entree.schema.id);
  await p.setViewportSize({width:412,height:860});
  await noeud.selectOption("hauteur");
  await curseur.waitFor();
  assert.equal(await curseur.inputValue(),"3");
  assert.equal(await panneau.getByRole("button",{name:"Ajouter un nœud",exact:true}).count(),0);
  assert(await panneau.evaluate(e=>e.scrollWidth<=e.clientWidth+2),"Le panneau déborde sur téléphone");
  await p.screenshot({path:`${out}/telephone.png`});
  assert.deepEqual(erreurs,[]);
  console.log("F18.6b : vrai Worker, schéma borné, refus sans mutation, pose en un pas, réouverture et téléphone.");
}finally{await navigateur.close();}
