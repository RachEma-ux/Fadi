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
    import { ChoisirDossier } from "./modules/sandbox/planche/planche-c3-consultation";
    const sol=ajouterRectangle(modeleVide(),v3(0,0,0),v3(5,0,0),v3(0,4,0)).modele;
    const l=creerLocal(sol,Object.keys(sol.racine.faces)[0],{numero:"1",nom:"Essai"});
    const m=saisirSurface(l.modele,"p",{genre:"part",local:l.id,categorie:"SU",source:"Convention",pourcentage:75});
    const grand=ajouterRectangle(m,v3(8,0,0),v3(1,0,0),v3(0,1,0)).modele;
    window.copie=figerDossierConsultation(grand,{revision:"rev",rubriques:["surfaces","capacite"]});
    function Essai(){
      const [choix,changer]=useState({nom:"",rubriques:[]});
      return <>
        <ChoisirDossier choix={choix} changer={changer}/>
        <SurfacesK2C5 modele={m} id="essai"/>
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
    await page.evaluate(()=>Promise.race([
      navigator.serviceWorker.register("/sw.js").then(()=>navigator.serviceWorker.ready).then(()=>true),
      new Promise((_,reject)=>setTimeout(()=>reject(Error("Installation du lecteur expirée")),30000)),
    ]));
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    assert.equal(await page.locator('input[inputmode="decimal"]').inputValue(),"");
    await page.getByText(langue==="fr"?"Non évaluée, aucune capture K2":"Not evaluated, no accessible K2").waitFor();
    assert.equal(await page.locator("[data-c5-k2]").count(),0);
    const modele=await page.evaluate(()=>window.copie);
    // Position fictive : elle est dans le lien, jamais dans la copie gardée sur l’appareil.
    modele.annotations.reglages.emplacement={latitude:1.234567,longitude:2.345678,altitude:0,nord:0,lieu:"TEMOIN-LIEU"};
    refus=false;
    const date=Date.now();
    donnees={creeLe:new Date(date).toISOString(),maintenant:new Date(date).toISOString(),modele,nom:"Essai",mesure:false};
    const lien=url+"/consultation/essai";
    const panneau=page.locator("[data-c5-copie]");
    const sauver=panneau.locator("button:not([data-copier-references])").first();
    const indisponible=page.locator('[data-consultation="indisponible"]');
    await page.goto(lien);
    await panneau.locator("summary").click();
    await panneau.getByText(langue==="fr"?"Aucune durée valide déclarée":"No valid duration declared").waitFor();
    assert(await sauver.isDisabled());
    await panneau.locator("summary").click();
    await page.locator(".c3-public summary").first().click();
    const questions=page.locator("[data-c5-questions]");
    // Les questions sur la copie sont pliées au départ.
    if(!await questions.locator("output").first().isVisible())await questions.locator("summary").first().click();
    await questions.locator("output").getByText(langue==="fr"?"local documenté":"documented room",{exact:true}).waitFor();
    assert.doesNotMatch(await page.locator(".c3-public").innerText(),/\brev\b|\b[afl]\d+\b/,"Aucun identifiant hors des références techniques");
    await questions.locator('[data-section-pliable="references-techniques"] summary').click();
    assert.match(await questions.innerText(),/rev[\s\S]*(Face) 1 : f\d+/);
    assert.match(await questions.innerText(),/1 · Essai/);
    assert.match(await questions.innerText(),langue==="fr"?/ne permet pas de déduire/:/does not determine/);
    assert(await questions.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await questions.locator("button:not([data-copier-references])").click();
    await questions.locator("select").selectOption("surfaces");
    assert.match(await questions.innerText(),/Convention · 75\s?% · 15 m²/);
    await questions.locator("select").selectOption("matieres");
    await questions.getByText(langue==="fr"?"Aucune matière affectée":"No material assigned").waitFor();
    assert(await questions.locator("button:not([data-copier-references])").isDisabled());
    const sources=page.locator("[data-c5-sources]");
    if(!await sources.locator("select").isVisible())await sources.locator("summary").first().click();
    const choisir=sources.locator("select");
    await choisir.selectOption({index:3});
    await sources.getByText(langue==="fr"?"Aucun objet source identifié":"No source object identified").waitFor();
    assert(await sources.locator("button:not([data-copier-references])").first().isDisabled());
    await choisir.selectOption("0");
    assert.match(await sources.innerText(),/15 m²/);
    assert.match(await page.locator(".c3-public").innerText(),/Gabarit et capacité|Envelope and capacity/i);
    assert.doesNotMatch(await page.locator(".c3-public").innerText(),/Étude d’ombres|Shadow study/i);
    assert(await page.locator('[data-consultation-mode="mesurer"]').isDisabled());
    await page.waitForFunction(()=>!!window.fadiConsultation);
    // Le panneau traduit change la hauteur disponible. Le canevas n'est ajusté par
    // ResizeObserver qu'après la mise en page. Ne jamais attendre la valeur projetée attendue.
    const projectionStable=async()=>{
      await page.evaluate(()=>document.fonts.ready.then(()=>true));
      const fin=Date.now()+30000;
      const mesurer=()=>page.evaluate(async()=>{
        const hote=document.querySelector(".consultation-vue");
        const canevas=hote?.querySelector("canvas");
        if(!canevas||!window.fadiConsultation)return false;
        const taille=()=>{
          const r=hote.getBoundingClientRect();
          const ratio=Math.min(2,window.devicePixelRatio||1);
          if(!r.width||!r.height||canevas.width!==Math.floor(Math.round(r.width)*ratio)||
             canevas.height!==Math.floor(Math.round(r.height)*ratio))return null;
          return [r.width,r.height,canevas.width,canevas.height].join("/");
        };
        const cadre=taille();
        if(!cadre)return false;
        for(let i=0;i<2;i++){
          await new Promise(resolve=>requestAnimationFrame(resolve));
          if(!canevas.isConnected||document.fonts.status!=="loaded"||taille()!==cadre)return false;
        }
        return {cadre,point:window.fadiConsultation.versEcran({x:1,y:1,z:0})};
      });
      while(Date.now()<fin){
        const mesure=await mesurer();
        if(mesure)return mesure;
      }
      throw Error("La taille du canevas ne se stabilise pas.");
    };
    const avant=await projectionStable();
    await sources.locator("button:not([data-copier-references])").first().click();
    const cible=await projectionStable();
    assert.equal(cible.cadre,avant.cadre);
    assert(cible.point&&Math.hypot(avant.point.x-cible.point.x,avant.point.y-cible.point.y)>1);
    await sources.locator("button:not([data-copier-references])").last().click();
    const apres=await projectionStable();
    console.log(width,langue,"cadrage",avant,apres);
    assert.equal(apres.cadre,avant.cadre);
    assert(avant.point&&apres.point);
    assert(Math.abs(avant.point.x-apres.point.x)<0.01&&Math.abs(avant.point.y-apres.point.y)<0.01);
    const enregistrer=async()=>{
      await page.goto(lien);
      await panneau.locator("summary").click();
      await sauver.click();
      await panneau.locator("button:not([data-copier-references])").last().waitFor();
      await page.waitForFunction(()=>document.querySelector("[data-c5-copie] button:not([data-copier-references]):last-of-type")?.disabled===false);
    };
    donnees.copieJusqua=new Date(date+3600000).toISOString();
    await enregistrer();
    await panneau.locator("button:not([data-copier-references])").last().click();
    await page.waitForFunction(()=>document.querySelector("[data-c5-copie] button:not([data-copier-references]):first-of-type")?.disabled===false);
    await page.context().setOffline(true);
    await indisponible.waitFor();
    await page.context().setOffline(false);
    await panneau.waitFor();
    await enregistrer();
    await page.context().setOffline(true);
    await page.reload();
    await panneau.locator("summary").click();
    const gardee=await page.evaluate(()=>new Promise((resolve,reject)=>{
      const ouverture=indexedDB.open("fadi-consultations-c5",1);
      ouverture.onerror=()=>reject(ouverture.error);
      ouverture.onsuccess=()=>{
        const req=ouverture.result.transaction("copies").objectStore("copies").getAll();
        req.onsuccess=()=>{ouverture.result.close();resolve(JSON.stringify(req.result));};
      };
    }));
    assert(gardee.includes("Convention")&&!/emplacement|TEMOIN-LIEU|1\.234567|2\.345678/.test(gardee),"Copie de l’appareil sans position");
    await page.locator(".c3-public summary").first().click();
    if(!await page.locator(".c3-public article").first().isVisible())await page.locator('.c3-public [data-section-pliable="rubrique-surfaces"] > summary').click();
    await page.locator(".c3-public article").first().waitFor();
    assert.match(await page.locator(".c3-public").innerText(),/15 m²/);
    assert.doesNotMatch(await page.locator(".c3-public").innerText(),/Gabarit et capacité|Envelope and capacity/i,"Rubrique non gardée : absente, jamais « non évaluée »");
    await page.locator("[data-copie-etat]",{hasText:langue==="fr"?"Lecture de la copie locale":"Reading the local copy"}).waitFor();
    assert(await page.locator('[data-consultation-mode="mesurer"]').isDisabled());
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.goto(url+"/consultation/autre");
    await indisponible.waitFor();
    await page.goto(lien);
    await panneau.waitFor();
    refus=true;
    await page.context().setOffline(false);
    await page.locator('[data-purge-c5="terminee"]').waitFor();
    await page.context().setOffline(true);
    await page.reload();
    await indisponible.waitFor();
    refus=false;
    await page.context().setOffline(false);
    // Un échec réel de la transaction de suppression laisse les octets sur disque.
    await enregistrer();
    await page.evaluate(()=>{
      const supprimer=IDBObjectStore.prototype.delete;
      IDBObjectStore.prototype.delete=function(cle){
        if(this.name==="copies"){this.transaction.abort();return;}
        return supprimer.call(this,cle);
      };
    });
    refus=true;
    await page.evaluate(()=>window.dispatchEvent(new Event("online")));
    await page.locator('[data-purge-c5="echec"] [role=alert]').waitFor();
    await page.context().setOffline(true);
    await page.reload();
    await indisponible.waitFor();
    assert.equal(await panneau.count(),0);
    refus=false;
    await page.context().setOffline(false);
    // Les deux anciens supports restent lisibles mais refusent toute suppression,
    // même après un nouveau chargement. Le refus doit survivre à la perte du contexte JS.
    await enregistrer();
    const bloquer=()=>{
      if(!sessionStorage.getItem("double-echec"))return;
      const supprimer=IDBObjectStore.prototype.delete,retirer=Storage.prototype.removeItem;
      IDBObjectStore.prototype.delete=function(cle){
        if(this.name==="copies"){this.transaction.abort();return;}
        return supprimer.call(this,cle);
      };
      Storage.prototype.removeItem=function(cle){
        if(this===localStorage&&cle.startsWith("fadi.c5.copie."))throw new DOMException("Suppression refusée","SecurityError");
        return retirer.call(this,cle);
      };
    };
    await page.addInitScript(bloquer);
    await page.evaluate(()=>sessionStorage.setItem("double-echec","1"));
    await page.evaluate(bloquer);
    refus=true;
    await page.evaluate(()=>window.dispatchEvent(new Event("online")));
    const alerte=page.locator('[data-purge-c5="double-echec"] [role=alert]');
    await alerte.waitFor();
    assert.match(await alerte.innerText(),/marqueur local|local marker/);
    await page.context().setOffline(true);
    await page.reload();
    await alerte.waitFor();
    assert.equal(await panneau.count(),0);
    const ancien=await page.evaluate(async()=>{
      const copie=await new Promise((resolve,reject)=>{
        const ouverture=indexedDB.open("fadi-consultations-c5",1);
        ouverture.onerror=()=>reject(ouverture.error);
        ouverture.onsuccess=()=>{
          const db=ouverture.result;
          const req=db.transaction("copies").objectStore("copies").getAll();
          req.onsuccess=()=>resolve(req.result[0]);
          req.onerror=()=>reject(req.error);
          db.close();
        };
      });
      return !!copie?.autorisation&&localStorage.getItem("fadi.c5.copie."+copie.cle)===copie.autorisation;
    });
    assert(ancien,"La copie et son ancien marqueur doivent encore être présents");
    await page.evaluate(()=>sessionStorage.removeItem("double-echec"));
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
    console.log(width,langue,"020, rubriques, K2, sources, retour, révocation, expiration et copie sans position OK");
    await page.close();
  }
  if(process.env.C5_BUILD==="1")await verifierBuild(browser,donnees.modele);
}finally{await browser.close();serveur.close();}

// C5_BUILD=1 après npm run build. Aucun remplacement du HTML, du service worker ni des modules de production.
async function verifierBuild(browser,modele){
  const dist=new URL("../dist/",import.meta.url);
  const carte=JSON.parse(readFileSync(new URL("chargement.json",dist),"utf8"));
  const maintenant=new Date().toISOString();
  const publicTest={creeLe:maintenant,maintenant,copieJusqua:new Date(Date.now()+3600000).toISOString(),
    nom:"Essai",mesure:false,modele};
  const serveurBuild=createServer((req,res)=>{
    const chemin=new URL(req.url,"http://localhost").pathname;
    if(chemin==="/consultation/api/essai"){
      res.setHeader("Content-Type","application/json");
      return res.end(JSON.stringify(publicTest));
    }
    const fichier=chemin==="/consultation/essai"?"index.html":chemin.slice(1);
    if(!fichier.startsWith("/")&&/^[a-zA-Z0-9_.\/-]+$/.test(fichier)&&!fichier.includes("..")){
      try{
        const contenu=readFileSync(new URL(fichier,dist));
        const types={js:"application/javascript",css:"text/css",html:"text/html",json:"application/json",wasm:"application/wasm",woff2:"font/woff2"};
        res.setHeader("Content-Type",types[fichier.split(".").at(-1)]??"application/octet-stream");
        return res.end(contenu);
      }catch{/* Ressource inconnue. */}
    }
    res.writeHead(404);res.end("{}");
  });
  await new Promise(resolve=>serveurBuild.listen(0,"127.0.0.1",resolve));
  const page=await browser.newPage({viewport:{width:390,height:844}});
  try{
    const morceaux=[];
    page.on("response",r=>{
      const chemin=new URL(r.url()).pathname;
      if(r.ok()&&/\/PageConsultation-[\w-]+\.js$/.test(chemin))morceaux.push({chemin,sw:r.fromServiceWorker()});
    });
    await page.goto("http://127.0.0.1:"+serveurBuild.address().port+"/consultation/essai");
    await page.locator('[data-consultation="pret"]').waitFor();
    assert(morceaux.length&&!carte.initial.includes(morceaux[0].chemin));
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:60000});
    assert(await page.evaluate(async chemin=>(await caches.match(chemin))?.ok,morceaux[0].chemin));
    const panneau=page.locator("[data-c5-copie]");
    await panneau.locator("summary").click();
    await panneau.locator("button:not([data-copier-references])").first().click();
    await panneau.locator("button:not([data-copier-references]):last-of-type:enabled").waitFor();
    await page.context().setOffline(true);
    await page.reload();
    await panneau.locator("summary").click();
    await panneau.locator("[data-copie-etat]",{hasText:/Lecture de la copie locale|Reading the local copy/}).waitFor();
    assert(morceaux.length>=2&&morceaux.at(-1).sw&&morceaux.at(-1).chemin===morceaux[0].chemin);
    console.log("Build réel",carte.build,"module dynamique hors réseau",morceaux.at(-1));
  }finally{await page.close();serveurBuild.close();}
}
