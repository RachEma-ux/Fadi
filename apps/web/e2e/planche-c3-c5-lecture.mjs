import {createServer} from "node:http";
import { readFileSync } from "node:fs";
// Recette autonome, sans compte, avec serveur local. La vraie Planche est montée dans une page éphémère.
// CHROMIUM_PATH=/usr/bin/chromium node apps/web/e2e/planche-c3-c5-lecture.mjs
import { build } from "esbuild";
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const { outputFiles } = await build({
  absWorkingDir: fileURLToPath(new URL("../", import.meta.url)),
  stdin: { resolveDir: fileURLToPath(new URL("../src/", import.meta.url)), loader: "tsx", contents: `
    import { createRoot } from "react-dom/client";
    import SandboxPlanche from "./modules/sandbox/SandboxPlanche";
    import "./modules/sandbox/sandbox.css";
    import { LANGUE } from "./lib/i18n";
    import { Traducteur } from "./lib/i18n/traduire";
    import { demarrerTraductionDom } from "./lib/i18n/dom";
    import en from "./lib/i18n/en.json";
    if (LANGUE === "en") demarrerTraductionDom(new Traducteur(en));
    import { useState } from "react";
    import { ajouterRectangle, creerLocal, modeleVide, v3, figerDossierConsultation, saisirSurface } from "@parcours/sandbox-planche-model";
    import { BrowserRouter,Routes,Route } from "react-router-dom";
    import { PageConsultation } from "./modules/sandbox/consultation/PageConsultation";
    import { SurfacesK2C5 } from "./modules/sandbox/planche/planche-c3-c5-sources";
    import { PanneauPropositionsAgents } from "./modules/sandbox/planche/panneau-propositions-agents";
    import { ChoisirDossier } from "./modules/sandbox/planche/planche-c3-consultation";
    const sol=ajouterRectangle(modeleVide(),v3(0,0,0),v3(5,0,0),v3(0,4,0)).modele;
    const l=creerLocal(sol,Object.keys(sol.racine.faces)[0],{numero:"1",nom:"Essai"});
    const m=saisirSurface(l.modele,"p",{genre:"part",local:l.id,categorie:"SU",source:"Convention",pourcentage:75});
    window.copie=figerDossierConsultation(m,{revision:"rev",rubriques:["surfaces"]});
    function Essai(){
      const [couche,poser]=useState(null);
      const [choix,changer]=useState({nom:"",rubriques:[]});
      return <>
        <ChoisirDossier choix={choix} changer={changer}/>
        <SurfacesK2C5 modele={m} id="essai"/>
        <PanneauPropositionsAgents planche="p" verifier={()=>location.search?"perimee":null} surbrillance={poser}/>
        <output id="couche" translate="no">{couche?.id??"aucune"}</output>
      </>;
    }
    createRoot(document.querySelector("#root")).render(<BrowserRouter><Routes>
      <Route path="/consultation/:jeton" element={<PageConsultation/>}/>
      <Route path="/" element={<Essai/>}/>
    </Routes></BrowserRouter>);
  ` },
  external: ["node:module"],
  plugins: [{name:"assets", setup(b) { b.onLoad({filter:/.*/}, args => args.suffix === "?url" ? { contents:readFileSync(args.path), loader:"file" } : undefined); }}],
  jsx: "automatic", outfile: "recette.js", format: "esm", bundle: true, write: false,
  define: { "process.env.NODE_ENV": '"production"' },
});
const fichiers=["/index.html","/assets/recette.js","/assets/recette.css"];
const sw=readFileSync(new URL("../public/sw.js",import.meta.url),"utf8")
  .replace('"__FADI_ASSETS__"',JSON.stringify(fichiers)).replace("__FADI_BUILD__","essai");
const html='<!doctype html><meta charset="utf-8"><meta name="fadi-build" content="essai"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/assets/recette.css"><div id="root"></div><script type="module" src="/assets/recette.js"></script>';
let donnees,refus=false;
const ecritures=[];
const serveur=createServer((req,res)=>{
  const p=new URL(req.url,"http://localhost").pathname;
  function repondre(type,b,status=200){res.writeHead(status,{"Content-Type":type,"Cache-Control":"no-store"});res.end(b);}
  if(req.method!=="GET")ecritures.push(p);
  if(p==="/sw.js")return repondre("application/javascript",sw);
  if(p.startsWith("/assets/")){
    const f=outputFiles.find(f=>f.path.endsWith(p.slice(7)));
    return repondre(p.endsWith(".css")?"text/css":"application/javascript",f?.contents??"",f?200:404);
  }
  if(p.startsWith("/consultation/api/"))return repondre("application/json",JSON.stringify(donnees),refus?404:200);
  if(p.startsWith("/sandbox/agents/propositions/")){
    const proposition={id:"essai",nomJeton:"Test",empreinte:"empreinte",demande:{versionBase:1,portee:{genre:"selection",ids:["f1"]},
      proposition:{nom:"Essai",hypotheses:[],actions:[]}},bilan:{crees:["f1"],modifies:[],effaces:[]}};
    return repondre("application/json",JSON.stringify({propositions:p.endsWith("journal")?[]:[proposition]}));
  }
  repondre("text/html",html);
});
await new Promise(resolve=>serveur.listen(0,"127.0.0.1",resolve));
const url="http://127.0.0.1:"+serveur.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--enable-unsafe-swiftshader"]});
try{
  for(const [width,langue] of [[1280,"fr"],[390,"en"]]){
    const page=await browser.newPage({viewport:{width,height:844}});
    const erreurs=[];
    page.on("pageerror",e=>{console.error(e.message);erreurs.push(e.message);});
    await page.addInitScript(l=>localStorage.setItem("fadi.langue",l),langue);
    await page.goto(url);
    await page.evaluate(async()=>{
      await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
    });
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    assert.equal(await page.locator('input[inputmode="decimal"]').inputValue(),"");
    assert.match(await page.locator("[data-c5-k2]").innerText(),/20 m²/);
    const proposition=page.locator("[data-planche-agent-proposition=essai]");
    const actions=page.locator("[data-c5-couche] button");
    await proposition.click();
    await page.locator("#couche").getByText("essai").or(page.locator("#couche",{hasText:"essai"})).first().waitFor();
    assert(await actions.nth(1).isDisabled()&&await actions.nth(2).isDisabled());
    await actions.first().click();
    await page.locator("#couche",{hasText:"aucune"}).waitFor();
    await page.goto(url+"/?conflit");
    await proposition.click();
    assert(await actions.first().isDisabled());
    const modele=await page.evaluate(()=>window.copie);
    refus=false;
    const date=Date.now();
    donnees={creeLe:new Date(date).toISOString(),maintenant:new Date(date).toISOString(),modele,nom:"Essai",mesure:false};
    const lien=url+"/consultation/essai";
    const panneau=page.locator("[data-c5-copie]");
    const sauver=panneau.locator("button").first();
    const indisponible=page.locator('[data-consultation="indisponible"]');
    await page.goto(lien);
    await panneau.locator("summary").click();
    assert(await sauver.isDisabled());
    await panneau.locator("summary").click();
    await page.locator(".c3-public summary").click();
    const sources=page.locator("[data-c5-sources]");
    await sources.locator("select").selectOption("0");
    assert.match(await sources.innerText(),/15 m²/);
    assert.doesNotMatch(await page.locator(".c3-public").innerText(),/Gabarit et capacité|Étude d’ombres|Shadow study|Envelope and capacity/i);
    assert(await page.locator('[data-consultation-mode="mesurer"]').isDisabled());
    await page.waitForFunction(()=>!!window.fadiConsultation);
    const projection=()=>page.evaluate(()=>window.fadiConsultation.versEcran({x:1,y:1,z:0}));
    const avant=await projection();
    await sources.locator("button").first().click();
    await sources.locator("button").last().click();
    const apres=await projection();
    assert(Math.abs(avant.x-apres.x)<0.01&&Math.abs(avant.y-apres.y)<0.01);
    const enregistrer=async()=>{
      await page.goto(lien);
      await panneau.locator("summary").click();
      await sauver.click();
      await panneau.locator("button").last().waitFor();
      await page.waitForFunction(()=>document.querySelector("[data-c5-copie] button:last-of-type")?.disabled===false);
    };
    donnees.copieJusqua=new Date(date+3600000).toISOString();
    await enregistrer();
    await panneau.locator("button").last().click();
    await page.waitForFunction(()=>document.querySelector("[data-c5-copie] button:first-of-type")?.disabled===false);
    await page.context().setOffline(true);
    await indisponible.waitFor();
    await page.context().setOffline(false);
    await panneau.waitFor();
    await enregistrer();
    await page.context().setOffline(true);
    await page.reload();
    await panneau.locator("summary").click();
    await page.locator("[data-copie-etat]",{hasText:langue==="fr"?"Lecture de la copie locale":"Reading the local copy"}).waitFor();
    assert(await page.locator('[data-consultation-mode="mesurer"]').isDisabled());
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.goto(url+"/consultation/autre");
    await indisponible.waitFor();
    await page.goto(lien);
    await panneau.waitFor();
    refus=true;
    await page.context().setOffline(false);
    await indisponible.waitFor();
    await page.context().setOffline(true);
    await page.reload();
    await indisponible.waitFor();
    refus=false;
    await page.context().setOffline(false);
    await page.clock.install({time:new Date(date)});
    await enregistrer();
    await page.context().setOffline(true);
    await page.locator("[data-copie-etat]",{hasText:langue==="fr"?"Lecture de la copie locale":"Reading the local copy"}).waitFor();
    await page.clock.fastForward(3600001);
    await indisponible.waitFor();
    assert.deepEqual(erreurs,[]);
    assert.deepEqual(ecritures,[]);
    console.log(width,langue,"020, rubriques, K2, sources, retour, révocation, expiration, couche 105 et conflit OK");
    await page.close();
  }
}finally{await browser.close();serveur.close();}
