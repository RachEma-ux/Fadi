/** F05.4 — vraie Planche : XYZ, G/H et barre Déplacer. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const modele = JSON.parse(readFileSync(new URL("./donnees/planche-transformations-objet.json", import.meta.url), "utf8"));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  const page = await browser.newPage({ viewport:{width:1440,height:900},locale:"fr-CH" });
  const erreurs = [];
  page.on("pageerror", e=>erreurs.push(e.message));
  await inscrireDansLaPage(page,`f054-${Date.now()}@example.com`,"transformations-f05-ci-123",BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${BASE}/sandbox`);
  await page.waitForFunction(()=>!!window.fadiPlanche);
  await page.evaluate(v=>new Promise((oui,non)=>{
    const r=indexedDB.open("fadi-local");r.onerror=()=>non(r.error);
    r.onsuccess=()=>{
      const tx=r.result.transaction("keyValue","readwrite");
      tx.objectStore("keyValue").put({key:"sandbox-planche-brouillon",value:JSON.stringify({format:"sandbox-planche-brouillon/1",modele:v}),updatedAt:new Date().toISOString()});
      tx.oncomplete=()=>{r.result.close();oui(null);};tx.onerror=()=>non(tx.error);
    };
  }),modele);
  await page.reload();
  await page.waitForFunction(()=>!!window.fadiPlanche?.modele().racine.occurrences.o7);
  const ouvrir=nom=>page.locator(`[data-planche-panneau-icone='${nom}']`).click();
  const selectionner=async(id)=>{
    await ouvrir("navigateur");
    await page.locator(`[data-planche-navigateur-objet='${id}'] .planche-ligne-choix`).click();
    await ouvrir("info-entite");
  };
  const pas=()=>page.evaluate(()=>window.fadiPlanche.pas());
  const vue=page.locator("[data-planche-vue]");
  await selectionner("o7");
  const form=page.locator("[data-planche-transformation-objet]");
  const axe=k=>form.locator(`[data-planche-transformation-axe='${k}']`);
  await form.waitFor();
  let p=await pas();
  await form.locator("[data-planche-transformation-repere]").selectOption("parent");
  assert.equal(await pas(),p);
  assert.equal(await axe("x").inputValue(),"1");
  await axe("x").fill("3500 mm");
  await axe("z").fill("-1,25");
  await form.locator("[data-planche-transformation-appliquer]").click();
  await page.waitForFunction(()=>window.fadiPlanche.modele().racine.occurrences.o7.transformation[3]===3.5);
  assert.equal(await pas(),++p);
  const raccourci=async k=>{await vue.focus();await page.keyboard.press("Control+Shift+Space");await page.keyboard.press("Shift+Q");await page.keyboard.press(k);};
  await raccourci("h");
  await page.waitForFunction(()=>Math.abs(window.fadiPlanche.modele().racine.occurrences.o7.transformation[1])<1e-7);
  assert.equal(await pas(),++p);
  await raccourci("g");
  await page.waitForFunction(()=>Math.abs(window.fadiPlanche.modele().racine.occurrences.o7.transformation[5]-1)<1e-7);
  assert.equal(await pas(),++p);
  const a=await page.evaluate(()=>window.fadiPlanche.modele().racine.occurrences.o7.transformation);
  assert.deepEqual([a[3],a[7],a[11]],[3.5,2,-1.25]);
  assert.deepEqual(erreurs,[]);
  console.log("F05.4 : repère, XYZ avec unités, G/H indépendants et trois pas natifs.");
} finally {await browser.close();}
