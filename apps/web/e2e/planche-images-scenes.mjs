/** F14.3 — ZIP réel dans la Planche, PNG à la résolution choisie, JPEG dans le lot d’échange. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";
const BASE=(process.env.BASE_URL??"http://localhost:3001").replace(/\/$/,"");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??undefined});
function entrees(zip){
  const r=new Map();
  for(let i=0;i+30<=zip.length&&zip.readUInt32LE(i)===0x04034b50;){
    const n=zip.readUInt16LE(i+26),e=zip.readUInt16LE(i+28),taille=zip.readUInt32LE(i+18);
    const nom=zip.subarray(i+30,i+30+n).toString("utf8");const d=i+30+n+e;
    r.set(nom,zip.subarray(d,d+taille));i=d+taille;
  }
  return r;
}
try{
  const page=await sectionsOuvertes(browser.newPage({viewport:{width:1440,height:900},locale:"fr-CH",acceptDownloads:true}));
  await inscrireDansLaPage(page,`f143-${Date.now()}@example.com`,"images-scenes-ci-123",BASE);
  await page.waitForURL(/\/(accueil|projets)$/);await page.goto(`${BASE}/sandbox`);
  await page.waitForFunction(()=>!!window.fadiPlanche);
  await page.locator("[data-planche-panneau-icone='scenes']").click();
  await page.locator("[data-planche-scene-ajouter]").click();
  await page.locator("[data-planche-vue-standard='dessus']").click();
  await page.locator("[data-planche-scene-ajouter]").click();
  const pas=await page.evaluate(()=>window.fadiPlanche.pas());
  const ouvrir=page.locator("[data-planche-commande='exporter-images-scenes']");
  await ouvrir.click();
  const cadre=page.locator("[data-planche-cadre-image]");
  await cadre.waitFor();
  assert.match(await cadre.textContent(),/1920 x 1080/);
  const telecharger=async (b)=>{ const d=page.waitForEvent("download");await b.click();const sortie=await d;return entrees(readFileSync(await sortie.path()));};
  const png=await telecharger(page.locator("[data-planche-images-scenes-zip]"));
  assert.equal(png.size,2);
  for(const [nom,octets] of png){assert.match(nom,/\.png$/);assert.equal(octets.subarray(1,4).toString(),"PNG");assert.equal(octets.readUInt32BE(16),1920);assert.equal(octets.readUInt32BE(20),1080);}
  assert.equal(await page.evaluate(()=>window.fadiPlanche.pas()),pas);
  await page.locator("[data-planche-images-scenes-format]").selectOption("jpeg");
  const jpg=await telecharger(page.locator("[data-planche-images-scenes-zip]"));
  assert.equal(jpg.size,2);
  for(const [nom,octets] of jpg){assert.match(nom,/\.jpg$/);assert.equal(octets.readUInt16BE(0),0xffd8);}
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+I");
  await page.keyboard.press("l");
  const lot=page.locator("[data-planche-lot]");await lot.waitFor();
  await lot.locator("[data-planche-lot-nom]").fill("Lot images seul");
  for(const s of ["ifc","dxf","pdf","csv","png"])await lot.locator(`[data-planche-lot-sortie='${s}']`).uncheck();
  await lot.locator("[data-planche-lot-sortie='images-scenes']").check();
  const echange=await telecharger(lot.locator("[data-planche-commande='emettre-lot']"));
  const noms=[...echange.keys()].filter(n=>n.endsWith(".jpg"));
  assert.equal(noms.length,2);
  assert.equal([...echange.keys()].filter(n=>n.endsWith(".zip")).length,0);
  const manifeste=echange.get("manifeste.txt").toString("utf8");
  for(const nom of noms){assert.ok(manifeste.includes(nom));assert.equal(echange.get(nom).readUInt16BE(0),0xffd8);}
  console.log("F14.3 : archives PNG 1920 x 1080 et JPEG, images réutilisées dans le lot unique et son manifeste.");
}finally{await browser.close();}
