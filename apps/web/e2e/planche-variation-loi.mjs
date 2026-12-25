import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE=(process.env.BASE_URL??"http://localhost:3001").replace(/\/$/,"");
const OUT=process.env.OUT??"atelier-captures/planche-variation-loi";
mkdirSync(OUT,{recursive:true});
const f=JSON.parse(readFileSync(new URL("./fixtures/planche-variation-hasard.json",import.meta.url),"utf8"));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??undefined});
try {
  const ctx=await browser.newContext({viewport:{width:1440,height:1200},locale:"fr-CH"});
  const p=await ctx.newPage(), erreurs=[];
  p.on("pageerror",e=>erreurs.push(e.message));
  await inscrireDansLaPage(p,`loi-${Date.now()}@example.com`,"loi-planche-123",BASE);
  await p.waitForURL(/\/(accueil|projets)$/);
  const planche="recette-variation-loi";
  const r=await ctx.request.put(`${BASE}/sandbox/planches/${planche}`,{data:{nom:"Recette variation par une loi",modele:f.modele,versionBase:0,operations:[]}});
  assert(r.ok(),`Fixture : ${r.status()} ${await r.text()}`);
  await p.goto(`${BASE}/sandbox`);
  await p.waitForFunction(()=>!!window.fadiPlanche);
  await p.locator("[data-planche-menu-ouvrir]").click();
  await p.locator("[data-planche-menu-item='ouvrir']").click();
  await p.locator(`[data-planche-ouvrir-compte='${planche}']`).click();
  await p.waitForFunction((id)=>!!window.fadiPlanche?.modele().racine.occurrences[id],f.id);
  await p.locator("[data-planche-menu-ouvrir]").click();
  await p.locator('[data-planche-menu-item="extensions"]').click();
  await p.locator('[data-planche-extensions] [data-planche-extension-interrupteur="dynamiques"]').click();
  await p.keyboard.press("Escape");
  await p.keyboard.press("Escape");
  const modele=()=>p.evaluate(()=>window.fadiPlanche.modele());
  const choisir=(ids)=>p.evaluate((x)=>window.fadiPlanche.choisir(x),ids);
  const champ=(key)=>p.locator(`[data-varier-loi-champ="${key}"]`);
  const valeur=(key)=>p.locator(`[data-varier-loi-${key}]`);
  const vue=p.locator("[data-planche-vue]");
  const avant=await modele();
  await choisir([f.id]);
  await vue.focus();
  await p.keyboard.press("Control+Shift+Space"); await p.keyboard.press("Shift+Q"); await p.keyboard.press("y");
  await p.locator('[data-planche-variation="loi"]').waitFor();
  assert.equal(await p.evaluate(()=>window.fadiPlanche.panneau()),"dynamique");
  await champ("min").fill("1"); await champ("max").fill("2");
  await champ("rayon").fill("2");
  await valeur("pointer").click();
  // Un clic dans la scène native fournit l’attracteur dans le plan de sélection.
  const M=avant.racine.occurrences[f.id].transformation;
  const point=[M[3],M[7],M[11]];
  // L’ouverture cadre les ouvrages, ici le seul composant, à 4 m de son point d’insertion : « Cadrer » montre tout le dessin.
  await p.locator("[data-planche-cadrer]").first().click();
  await p.waitForFunction(([x,y,z])=> {
    const e=window.fadiPlanche.versEcran({x,y,z}), v=document.querySelector("[data-planche-vue]").getBoundingClientRect();
    return !!e && e.x>0 && e.y>0 && e.x<v.width && e.y<v.height;
  },point);
  const cible=await p.evaluate(([x,y,z])=>window.fadiPlanche.versEcran({x,y,z}),point);
  assert(cible,"Point d’insertion projeté");
  await vue.click({position:cible});
  await valeur("apercu").waitFor();
  assert.deepEqual(await modele(),avant);
  await valeur("source").selectOption("formule");
  await valeur("formule").fill("inconnue(x)");
  await valeur("refus").waitFor();
  assert.match(await valeur("refus").textContent(),/loi est invalide/i);
  assert(await valeur("appliquer").isDisabled());
  assert.deepEqual(await modele(),avant);
  await valeur("formule").fill("1");
  await valeur("apercu").waitFor();
  await p.waitForFunction(()=>(window.fadiPlanche.apercuConge()?.bleu ?? 0)>0);
  await valeur("appliquer").click();
  await p.waitForFunction(()=>window.fadiPlanche.pas()===1);
  const apres=await modele();
  assert.equal(apres.racine.occurrences[f.id].transformation[0],2*M[0]);
  await vue.focus(); await p.keyboard.press("Control+z");
  await p.waitForFunction(()=>window.fadiPlanche.pas()===0);
  assert.deepEqual(await modele(),avant);

  await choisir([f.id]);
  await valeur("source").selectOption("image");
  const png=await p.evaluate(()=> {
    const c=document.createElement("canvas");
    c.width=2; c.height=1;
    const g=c.getContext("2d");
    g.fillStyle="black"; g.fillRect(0,0,1,1);
    g.fillStyle="white"; g.fillRect(1,0,1,1);
    return c.toDataURL("image/png").split(",")[1];
  });
  const buffer=Buffer.from(png,"base64");
  await valeur("image").setInputFiles({name:"loi-test.png",mimeType:"image/png",buffer});
  await champ("largeur").fill("2"); await champ("hauteur").fill("1");
  // Au point d’insertion (pixel noir), modèle à l’échelle 1,5.
  await champ("min").fill("1.5");
  await p.waitForFunction(()=>Object.hasOwn(window.fadiPlanche.apercuConge() ?? {}, "image-loi"));
  await valeur("apercu").waitFor();
  await valeur("appliquer").click();
  await p.waitForFunction(()=>window.fadiPlanche.pas()===1);
  const imageApres=await modele();
  assert.equal(imageApres.racine.occurrences[f.id].transformation[0],1.5*M[0]);
  const [image]=Object.values(imageApres.annotations.imagesVariation);
  assert.equal(image.empreinte,createHash("sha256").update(buffer).digest("hex"));
  const original=await ctx.request.get(`${BASE}/sandbox/fonds/${image.id}`);
  assert(original.ok());
  assert.deepEqual(await original.body(),buffer);
  await p.screenshot({path:`${OUT}/variation-loi.png`});
  assert.deepEqual(erreurs,[]);
  console.log("Varier par une loi : attracteur pointé, formule refusée et appliquée, un seul Annuler, image projetée et original relu octet pour octet.");
} finally {
  await browser.close();
}
