/** F08.9 : charpente native après aperçu, débit, intégrité toiture et Annuler. Serveur local de recette. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE=(process.env.BASE_URL??"http://localhost:3001").replace(/\/$/,"");
if(!["localhost","127.0.0.1","[::1]"].includes(new URL(BASE).hostname))throw Error("Serveur de recette local requis.");
const OUT=process.env.OUT??"atelier-captures/planche-charpente-bois";
await mkdir(OUT,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
try {
  console.log("Chromium",browser.version());
  const page=await sectionsOuvertes(browser.newPage({locale:"fr-CH",viewport:{width:1500,height:1000}}));
  const erreurs=[];page.on("pageerror",e=>erreurs.push(String(e)));
  page.setDefaultTimeout(25000);
  await inscrireDansLaPage(page,`charpente-${randomUUID()}@example.com`,randomUUID(),BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(BASE+"/sandbox");
  await page.locator("[data-planche-vue] canvas").waitFor({timeout:60000});
  await page.waitForFunction(()=>!!window.fadiPlanche);
  const vue=page.locator("[data-planche-vue]");
  const porte=async (id,touche)=>{
    await vue.focus();
    await page.keyboard.press("Control+Shift+Space");
    await page.keyboard.press("Shift+B");
    await page.locator(`[data-planche-deux-temps-commande="outil:${id}"]`).waitFor();
    await page.keyboard.press(touche);
    await page.waitForFunction(id=>window.fadiPlanche.outil()===id,id);
  };
  const pas=()=>page.evaluate(()=>window.fadiPlanche.pas());
  const toits=()=>page.evaluate(()=>Object.values(window.fadiPlanche.modele().annotations?.toitures??{}));
  await porte("toiture","o");
  await page.locator('[data-planche-option-valeur="type:deux-pans"]').click();
  await page.locator('[data-planche-toiture-champ="pente"]').fill("35");
  for(const [x,y] of [[0,0],[6,0],[6,4],[0,4]]){
    const p=await pointVisiblePlanche(page,{x,y,z:0});
    await page.mouse.move(p.x-4,p.y-4,{steps:3});
    await page.mouse.click(p.x,p.y);
  }
  await vue.focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(()=>!!window.fadiPlanche.etatOutil()?.contour);
  await page.keyboard.press("Enter");
  await page.waitForFunction(()=>Object.keys(window.fadiPlanche.modele().annotations?.toitures??{}).length===1);
  const [toit]=await toits();
  const avant=await pas();
  await porte("charpente-bois","8");
  const b=page.locator("[data-planche-charpente]");
  assert.equal(await b.locator('[data-planche-charpente-champ="entraxe"]').inputValue(),"");
  assert.ok(await b.locator("[data-planche-charpente-poser]").isDisabled());
  await page.evaluate(id=>window.fadiPlanche.choisir([id]),toit.occurrence);
  await page.waitForFunction(id=>document.querySelector("[data-planche-charpente-toiture]")?.getAttribute("data-planche-charpente-toiture")===id,toit.id);
  for(const [k,v] of Object.entries({entraxe:"750",largeurChev:"60",hauteurChev:"140",largeurPanne:"100",hauteurPanne:"200",provenance:"Témoin F08.9"}))
    await b.locator(`[data-planche-charpente-champ="${k}"]`).fill(v);
  await b.locator("[data-planche-charpente-apercu]").click();
  await page.waitForFunction(()=>!document.querySelector("[data-planche-charpente-poser]")?.disabled);
  assert.equal(await pas(),avant);
  await page.screenshot({path:OUT+"/apercu.png"});
  await b.locator('[data-planche-charpente-champ="entraxe"]').fill("700");
  assert.ok(await b.locator("[data-planche-charpente-poser]").isDisabled());
  await b.locator("[data-planche-charpente-apercu]").click();
  await b.locator("[data-planche-charpente-poser]").click();
  await page.waitForFunction(()=>Object.values(window.fadiPlanche.modele().definitions).some(d=>d.nom==="Charpente"&&d.description?.includes("Témoin F08.9")));
  assert.equal(await pas(),avant+1);
  assert.deepEqual(await toits(),[toit]);
  await vue.focus();await page.keyboard.press("Alt+Shift+T");
  const debit=page.locator("[data-planche-debit]");
  await debit.waitFor();
  await debit.locator("[data-planche-debit-ligne]").filter({hasText:"Chevron"}).first().waitFor();
  await debit.locator("[data-planche-debit-ligne]").filter({hasText:"Faîtière"}).first().waitFor();
  await vue.focus();await page.keyboard.press("Control+z");
  await page.waitForFunction(()=>!Object.values(window.fadiPlanche.modele().definitions).some(d=>d.nom==="Charpente"));
  assert.deepEqual(await toits(),[toit]);
  assert.deepEqual(erreurs,[]);
  console.log("F08.9 : aperçu sans écriture, annulation unique et débit natif.");
} finally { await browser.close(); }
