/** Scène native : anneau, aperçu sans sélection et confirmation ; les bornes monde sont testées dans le modèle. */
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendreSynchroAuRepos } from "./lib-synchro-planche.mjs";
const base=new URL(process.env.BASE_URL??"http://localhost:3001");
assert.ok(["localhost","127.0.0.1","[::1]"].includes(base.hostname), "Instance locale jetable requise");
const fixture=JSON.parse(readFileSync(new URL("../../../packages/sandbox-planche-model/src/fixtures/planche-f05-6-boucle.json", import.meta.url), "utf8"));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
try {
  const page=await browser.newPage({viewport:{width:1440,height:940},locale:"fr-CH"});
  const erreurs=[]; page.on("pageerror",e=>erreurs.push(e.message));
  await inscrireDansLaPage(page,`boucle-${randomUUID()}@example.com`,"recette-boucle-123",base.origin);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(new URL("/sandbox",base).href);
  await page.waitForFunction(()=>!!window.fadiPlanche);
  // Planche au repos avant de semer : sinon son propre enregistrement (dessin vide) écrase la graine (E-16, 22.12).
  await attendreSynchroAuRepos(page, { envoiAccepte: true });
  await page.evaluate(g=>new Promise((ok,refus)=>{
    const r=indexedDB.open("fadi-local"); r.onerror=()=>refus(r.error);
    r.onsuccess=()=>{
      const tx=r.result.transaction("keyValue","readwrite");
      tx.objectStore("keyValue").put({key:"sandbox-planche-brouillon",value:JSON.stringify({format:"sandbox-planche-brouillon/1",modele:g}),updatedAt:new Date().toISOString()});
      tx.oncomplete=()=>{r.result.close();ok(null);}; tx.onerror=()=>refus(tx.error);
    };
  }),fixture.anneau);
  await page.reload();
  const face=fixture.fermeAttendu[0];
  await page.waitForFunction(id=>!!window.fadiPlanche?.modele().racine.faces[id],face);
  const choisir=(ids)=>page.evaluate(a=>window.fadiPlanche.choisir(a),ids);
  const selection=()=>page.evaluate(()=>window.fadiPlanche.selection());
  await choisir([face]);
  const avant=await page.evaluate(()=>({pas:window.fadiPlanche.pas(),modele:window.fadiPlanche.modele()}));
  const vue=page.locator("[data-planche-vue]");
  const commande=async()=>{
    await vue.focus();
    await page.keyboard.press("Control+Shift+Space");
    await page.keyboard.press("Shift+q");
    await page.keyboard.press("o");
    await page.locator("[data-planche-boucle-faces]").waitFor();
  };
  await commande();
  assert.equal(await page.locator("[data-planche-boucle-resultat]").getAttribute("data-planche-boucle-resultat"),"4");
  assert.deepEqual(await selection(),[face]);
  await page.locator("[data-planche-boucle-annuler]").click();
  assert.deepEqual(await selection(),[face]);
  await commande();
  await page.locator("[data-planche-boucle-valider]").click();
  assert.deepEqual(new Set(await selection()),new Set(fixture.fermeAttendu));
  assert.deepEqual(await page.evaluate(()=>({pas:window.fadiPlanche.pas(),modele:window.fadiPlanche.modele()})),avant);
  assert.deepEqual(erreurs,[]);
  console.log("✓ F05.6 : commande clavier native, boucle de quatre faces, aperçu/annulation sans mutation, une seule sélection");
} finally {await browser.close();}
