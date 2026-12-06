/** F14.4 — scénario de la vraie Planche ; environnement local et base jetable. */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const base=new URL(process.env.BASE_URL??"http://localhost:3001");
assert.ok(["localhost","127.0.0.1","[::1]"].includes(base.hostname),"Utiliser exclusivement une instance locale de recette.");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??undefined});
try {
  const page=await browser.newPage({viewport:{width:1300,height:900},locale:"fr-CH"});
  const erreurs=[];
  page.on("pageerror", e=>erreurs.push(e.message));
  await inscrireDansLaPage(page,`f144-${Date.now()}@example.com`,"recette-f144-locale-123",base.origin);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(new URL("/sandbox",base).href);
  await page.locator("[data-planche-vue] canvas").waitFor({ timeout:60000 });
  await page.waitForFunction(()=>!!window.fadiPlanche);
  await page.locator("[data-planche-panneau-icone='scenes']").click();
  const scenes=page.locator("[data-planche-scenes]");
  const vues=()=>page.evaluate(()=>Object.keys(window.fadiPlanche.modele().annotations?.scenes??{}));
  const image=id=>scenes.locator(`img[data-planche-scene-vignette='${id}']`);
  async function ajouter() {
    const avant=await vues();
    await scenes.locator("[data-planche-scene-ajouter]").click();
    await page.waitForFunction(n=>Object.keys(window.fadiPlanche.modele().annotations?.scenes??{}).length===n+1,avant.length);
    const id=(await vues()).find(x=>!avant.includes(x));
    assert.ok(id);
    await image(id).waitFor();
    await image(id).scrollIntoViewIfNeeded();
    await page.waitForFunction(id=>document.querySelector(`img[data-planche-scene-vignette='${id}']`)?.naturalWidth===160,id);
    return id;
  }
  const a=await ajouter();
  await scenes.locator("[data-planche-vue-standard='iso']").last().click();
  const b=await ajouter();
  assert.notEqual(a,b);
  assert.equal(await scenes.locator("[data-planche-scene-vignette]").count(),2);
  await scenes.locator(`[data-planche-scene-choisir='${b}']`).click();
  const ancienneB=await image(b).getAttribute("src");
  await scenes.locator("[data-planche-scene-maj]").click();
  await image(b).waitFor();
  await image(b).scrollIntoViewIfNeeded();
  await page.waitForFunction(([id,ancienne])=>{
    const img=document.querySelector(`img[data-planche-scene-vignette='${id}']`);
    return img?.naturalWidth===160&&img.src!==ancienne;
  },[b,ancienneB]);
  const imagesAvant=await Promise.all([a,b].map(id=>image(id).getAttribute("src")));
  const instant=()=>page.evaluate(()=>({
    modele:JSON.stringify(window.fadiPlanche.modele()),camera:window.fadiPlanche.camera(),pas:window.fadiPlanche.pas(),
  }));
  const avant=await instant();
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+M");
  await page.keyboard.press("Shift+V");
  await page.waitForFunction(([a,b,x,y])=>{
    const ra=document.querySelector(`img[data-planche-scene-vignette='${a}']`);
    const rb=document.querySelector(`img[data-planche-scene-vignette='${b}']`);
    return ra?.naturalWidth===160&&rb?.naturalWidth===160&&ra.src!==x&&rb.src!==y;
  },[a,b,...imagesAvant]);
  assert.deepEqual(await instant(),avant,"Recalcul des vignettes : aucun changement de caméra, modèle ou historique.");
  await page.setViewportSize({width:390,height:844});
  await scenes.getByRole("button",{name:"Grille des scènes",exact:true}).click();
  assert.equal(await scenes.locator("[data-planche-liste-scenes]").getAttribute("data-planche-scene-grille"),"oui");
  assert.equal(await scenes.locator("[data-planche-scene-vignette]").count(),2);
  assert.deepEqual(erreurs,[]);
  console.log("F14.4 : captures à la création, deux vignettes natives, raccourci Maj+V sans mutation, grille mobile.");
} finally {await browser.close();}
