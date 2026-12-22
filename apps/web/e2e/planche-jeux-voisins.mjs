/** F11.7 : scène de recette native, six mesures, aperçu, obstacle et un seul Annuler. */
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendreSynchroAuRepos } from "./lib-synchro-planche.mjs";
const base = new URL(process.env.BASE_URL ?? "http://localhost:3001");
assert.ok(["localhost","127.0.0.1","[::1]"].includes(base.hostname),"Instance locale jetable requise");
const f = JSON.parse(readFileSync(new URL("../../../packages/sandbox-planche-model/src/fixtures/planche-f11-7-jeux.json",import.meta.url),"utf8"));
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined});
try {
  const page=await browser.newPage({viewport:{width:1440,height:940},locale:"fr-CH"});
  const erreurs=[];page.on("pageerror",e=>erreurs.push(e.message));
  await inscrireDansLaPage(page,`jeu-${randomUUID()}@example.com`,"recette-jeu-locale-123",base.origin);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(new URL("/sandbox",base).href);
  await page.waitForFunction(()=>!!window.fadiPlanche);
  // Planche au repos avant de semer : sinon son propre enregistrement (dessin vide) écrase la graine (E-16, 22.12).
  await attendreSynchroAuRepos(page, { envoiAccepte: true });
  await page.evaluate(g=>new Promise((ok,refus)=>{
    const r=indexedDB.open("fadi-local");r.onerror=()=>refus(r.error);
    r.onsuccess=()=>{
      const tx=r.result.transaction("keyValue","readwrite");
      tx.objectStore("keyValue").put({key:"sandbox-planche-brouillon",value:JSON.stringify({format:"sandbox-planche-brouillon/1",modele:g}),updatedAt:new Date().toISOString()});
      tx.oncomplete=()=>{r.result.close();ok(null);};tx.onerror=()=>refus(tx.error);
    };
  }),f.modele);
  await page.reload();
  await page.waitForFunction(id=>!!window.fadiPlanche?.modele().racine.occurrences[id],f.cible);
  const lire=()=>page.evaluate(()=>({modele:window.fadiPlanche.modele(),pas:window.fadiPlanche.pas()}));
  const init=await lire();
  await page.evaluate(id=>window.fadiPlanche.choisir([id]),f.cible);
  const vue=page.locator("[data-planche-vue]");
  const ouvrir=async()=>{
    await vue.focus();
    await page.keyboard.press("Control+Shift+Space");
    await page.keyboard.press("Shift+q");
    await page.keyboard.press("z");
    await page.locator("[data-planche-jeux-voisins]").waitFor();
  };
  await ouvrir();
  assert.equal(await page.locator("[data-planche-jeu-direction]").count(),6);
  const x=page.locator('[data-planche-jeu-direction="x+"]');
  await x.waitFor();
  assert.match(await x.innerText(),/3[,.]000 m/);
  await x.click();
  const saisie=page.locator("[data-planche-jeu-saisie]");
  const prevoir=page.locator("[data-planche-jeu-prevoir]");
  const confirmer=page.locator("[data-planche-jeu-confirmer]");
  await saisie.fill("10 m");
  await prevoir.click();
  await page.locator('[data-planche-jeu-refus="collision"]').waitFor();
  assert.equal(await confirmer.isDisabled(),true);
  assert.deepEqual(await lire(),init);
  await saisie.fill("1 m");
  await prevoir.click();
  assert.equal(await confirmer.isDisabled(),false);
  assert.deepEqual(await lire(),init);
  await confirmer.click();
  await page.waitForFunction(p=>window.fadiPlanche.pas()===p+1,init.pas);
  const fin=await lire();
  assert.equal(fin.modele.racine.occurrences[f.cible].transformation[3],init.modele.racine.occurrences[f.cible].transformation[3]+2);
  await vue.focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction(p=>window.fadiPlanche.pas()===p,init.pas);
  assert.deepEqual(await lire(),init);
  assert.deepEqual(erreurs,[]);
  console.log("✓ F11.7 : six mesures, aperçu sans écriture, obstacle refusé, +2 m vers le voisin à 1 m et Annuler");
}finally{await browser.close();}
