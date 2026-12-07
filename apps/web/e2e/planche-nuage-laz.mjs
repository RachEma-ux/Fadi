import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendreSynchroAuRepos } from "./lib-synchro-planche.mjs";

const BASE=(process.env.BASE_URL??"http://localhost:3001").replace(/\/$/,"");
const OUT=process.env.OUT??"atelier-captures/planche-nuage-laz";
mkdirSync(OUT,{recursive:true});
const base=readFileSync(new URL("./fixtures/nuage-laz/nuage-7.las",import.meta.url));
const compresse=readFileSync(new URL("./fixtures/nuage-laz/nuage-7.laz",import.meta.url));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??undefined});
try {
  for(const [extension,octets] of [["las",base],["laz",compresse]]){
    const ctx=await browser.newContext({viewport:{width:1440,height:900},locale:"fr-CH"});
    const req=[], erreurs=[];
    ctx.on("request",r=>{if(/laz-perf.*\.wasm(?:\?|$)/i.test(r.url()))req.push(r.url());});
    const p=await ctx.newPage();p.on("filechooser",()=>{});p.on("pageerror",e=>erreurs.push(e.message));
    await inscrireDansLaPage(p,`nuage-wasm-${extension}-${Date.now()}@example.com`,"nuage-wasm-planche-123",BASE);
    await p.waitForURL(/\/(accueil|projets)$/);
    await p.goto(`${BASE}/sandbox`);
    const vue=p.locator("[data-planche-vue]");
    const ouvrir=async()=>{
      await p.waitForFunction(()=>!!window.fadiPlanche);
      await vue.focus();await p.keyboard.press("Control+Shift+Space");await p.keyboard.press("Shift+I");
      await p.locator("[data-planche-deux-temps-commande='nuage']").waitFor();
      await p.keyboard.press("n");
      await p.locator("[data-planche-nuage]").waitFor();
    };
    await ouvrir();
    const pan=p.locator("[data-planche-nuage]");
    const charger=async (nom,buffer)=>{
      const [f]=await Promise.all([p.waitForEvent("filechooser"),pan.locator("[data-planche-commande='charger-reference']").click()]);
      await f.setFiles({name:nom,mimeType:"application/octet-stream",buffer});
    };
    if(extension==="laz"){
      const horsListe=Buffer.from(compresse);horsListe[104]=128+10;
      await charger("formes-onde.laz",horsListe);
      const err=pan.locator("[data-planche-nuage-erreur]");await err.waitFor();
      assert.match(await err.textContent(),/formes d’onde.+LAS non compressé/);
      assert.equal(req.length,0);
    }
    await charger(`nuage-7.${extension}`,octets);
    await p.waitForFunction(()=>window.fadiPlanche?.couleursNuage()?.nuage===4);
    assert.match(await pan.locator("[data-planche-nuage-fiche]").textContent(),/mètre, Z vertical/);
    assert.equal(await pan.locator("[data-planche-nuage-couleurs]").count(),1);
    const r=await p.evaluate(()=>Object.values(window.fadiPlanche.modele().annotations.references)[0]);
    assert.equal(r.format,extension);
    assert.equal(r.nuage.points,4);
    assert.equal(r.echelle,1);
    assert.equal(r.fichier.empreinte,createHash("sha256").update(octets).digest("hex"));
    const archive=await ctx.request.get(`${BASE}/sandbox/references/${r.fichier.id}`);
    assert(archive.ok());
    assert.deepEqual(await archive.body(),octets);
    if(extension==="las")assert.equal(req.length,0,"aucun WASM LAZ importé pour LAS");
    else {
      assert(req.length>=1&&req.every(u=>new URL(u).origin===new URL(BASE).origin),"le WASM LAZ vient exclusivement du serveur Fadi");
      // Dessin écrit ici et envoi terminé avant de recharger (sinon la référence peut manquer au rechargement, CI #775).
      await attendreSynchroAuRepos(p);
      await p.reload();
      await ouvrir();
      await p.waitForFunction(()=>window.fadiPlanche?.couleursNuage()?.nuage===4);
    }
    await p.screenshot({path:`${OUT}/nuage-${extension}.png`});
    assert.deepEqual(erreurs,[]);
    await ctx.close();
  }
  console.log("LAS/LAZ : 4 points et RGB natif, mètres, archive exacte, WASM local paresseux, refus waveform et relecture.");
}finally {
  await browser.close();
}
