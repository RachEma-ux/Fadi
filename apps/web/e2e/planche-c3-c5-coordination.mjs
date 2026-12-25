import { readFileSync } from "node:fs";
// Recette autonome, sans compte ni réseau. La vraie Planche est montée dans une page éphémère.
// CHROMIUM_PATH=/usr/bin/chromium node apps/web/e2e/planche-c3-c5-coordination.mjs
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
    import { ajouterRectangle, creerLocal, creerReserve, ajouterReference, referencesDe, modeleVide, v3,
      creerFonctionsPlanche, baliserOccurrences, ANNOTATIONS_VIDES, reporterOperation, differencePlanche,
      pousserTirer } from "@parcours/sandbox-planche-model";
    import { positionsReference, maillagesReference } from "@parcours/sandbox-planche-model";
    const obj=["v 0 0 5","v 0.1 1 5","v 1 10 5","f 1 2 3"].join("\\n");
    const sansAire=positionsReference(maillagesReference("obj",new TextEncoder().encode(obj)).maillages);
    import { CoordinationC5, VisiteC5 } from "./modules/sandbox/planche/planche-c3-c5-coordination";
    import { creerSynchroServeur } from "./modules/sandbox/planche/synchro-serveur";
    import { ApiSessionsDessin, SuiviSession } from "./modules/sandbox/planche/session-dessin";
    // Serveur simulé, deux auteurs et la règle de report employée par la route.
    const sol=()=>ajouterRectangle(modeleVide(),v3(0,0,0),v3(1,0,0),v3(0,1,0)).modele;
    function session(concurrent) {
      const base=JSON.parse(JSON.stringify(sol()));
      const face=Object.keys(base.racine.faces)[0];
      const modifier=n=>pousserTirer(base,face,n).modele;
      const ajouter=x=>ajouterRectangle(base,v3(x,0,0),v3(1,0,0),v3(0,1,0)).modele;
      const ops=[{seq:1,auteurId:"a",auteur:"A",libelle:"A",annule:null,
        delta:differencePlanche(base,concurrent?modifier(1):ajouter(3))}];
      const api=new ApiSessionsDessin(async (url,init)=>{
        if (init?.method==="POST") {
          const c=JSON.parse(init.body);
          const r=reporterOperation(base,ops.map(o=>o.delta),c.delta);
          if (!r.ok) return Response.json({error:"conflit",entrees:r.entrees,seq:ops.length},{status:409});
          ops.push({seq:2,auteurId:"b",auteur:"B",libelle:"B",annule:null,delta:r.delta});
          return Response.json({seq:2,delta:r.delta,rejoue:false},{status:201});
        }
        const depuis=Number(new URL(url,location.href).searchParams.get("depuis")??0);
        return Response.json({session:{},participants:[],droit:"dessine",operations:ops.slice(depuis)});
      });
      const afficher=texte=>document.querySelector("#session").textContent=texte;
      const s=new SuiviSession(api,"p1","sd_1",base,[],{
        dessin:m=>afficher("faces "+Object.keys(m.racine.faces).length),
        refus:r=>document.querySelector("#refus").textContent=(r.genre==="refus"?r.code:r.genre)+" "+ops.length,etat:()=>{}
      });
      s.operer("B",base,concurrent?modifier(2):ajouter(6));
    }
    function Essai() {
      const [m,set]=useState(()=>{
        const f=creerFonctionsPlanche(modeleVide());
        const a=f.api.grouper(f.api.boite([0,0,2.5],6,0.3,0.5),"Essai");
        const b=f.api.grouper(f.api.boite([2,-1,2.6],0.3,2,0.3),"Essai");
        let m=f.modele();
        const balises=Object.fromEntries(["b1","b2"].map(id=>[id,{id,nom:id,couleur:"#888888",visible:true}]));
        m={...m,annotations:{...m.annotations??ANNOTATIONS_VIDES,balises}};
        m=baliserOccurrences(baliserOccurrences(m,[a],"b1").modele,[b],"b2").modele;
        m=ajouterRectangle(m,v3(0,0,0),v3(1,0,0),v3(0,1,0)).modele;
        m=creerLocal(m,Object.keys(m.racine.faces)[0],{numero:"A",nom:"Essai"}).modele;
        m=creerReserve(m,{point:v3(0.2,0.2,0),objet:null,description:"OPR",aujourdhui:"2026-12-20"}).modele;
        return ajouterReference(m,{format:"ifc",nom:"Test",echelle:1,triangles:1,date:"2026-12-20",
          fichier:{id:"sbxref_123e4567-e89b-12d3-a456-426614174000",empreinte:"a".repeat(64),taille:1234}}).modele;
      });
      const [etat,dire]=useState("");
      const [sync]=useState(()=>{
        let version=0;
        const s=creerSynchroServeur({
          lireVersions:async()=>({}),ecrireVersions:async()=>{},
          annoncer:(id,e)=>dire(e.genre),
          envoyer:async(id,nom,modele,base)=>{
            if(!navigator.onLine)return {genre:"hors-ligne"};
            if(!modele.annotations.reserves)return {genre:"refus"};
            if(version!==base)return {genre:"conflit",serveur:{version}};
            return {genre:"enregistre",version:++version,modifieLe:new Date().toISOString()};
          }
        });
        window.addEventListener("online",()=>s.reprendre());
        return {s,autre:()=>version++};
      });
      const props={modele:m,appliquer:set,lecture:false};
      return <>
        <CoordinationC5 {...props} reference={referencesDe(m)[0]} choisir={()=>{}} reperer={()=>{}}
          positions={location.search==="?aligne" ? sansAire.positions : new Float32Array([0,0,0,1,0,0,0,1,0])}/>
        <VisiteC5 {...props}/>
        <button id="envoi" onClick={()=>sync.s.enregistre("p","Planche",m)}>Envoyer</button>
        <button id="autre" onClick={sync.autre}>Autre</button><output id="etat">{etat}</output>
        <button id="compatible" onClick={()=>session(false)}>A</button>
        <button id="incompatible" onClick={()=>session(true)}>B</button><output id="session"/><output id="refus"/>
      </>;
    }
    createRoot(document.querySelector("#root")).render(location.pathname==="/" ? <SandboxPlanche/> : <Essai/>);
  ` },
  external: ["node:module"],
  plugins: [{name:"assets", setup(b) { b.onLoad({filter:/.*/}, args => args.suffix === "?url" ? { contents:readFileSync(args.path), loader:"file" } : undefined); }}],
  jsx: "automatic", outfile: "recette.js", format: "esm", bundle: true, write: false,
  define: { "process.env.NODE_ENV": '"production"' },
});
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args:["--enable-unsafe-swiftshader"] });
try {
  for (const [width, langue] of [[1280,"fr"], [390,"en"]]) {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    const erreurs = [];
    page.on("pageerror", e => { console.error(e.message); erreurs.push(e.message); });
    await page.addInitScript(l => localStorage.setItem("fadi.langue",l),langue);
    page.setDefaultTimeout(45000);
    await page.route("**/*", route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/" || path === "/essai") return route.fulfill({contentType:"text/html",body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>*{box-sizing:border-box}body{margin:0;font:14px Arial}</style><link rel="stylesheet" href="/recette.css"><div id="root"></div><script type="module" src="/recette.js"></script>'});
      const fichier = outputFiles.find(f=>f.path.endsWith(path));
      if (fichier) return route.fulfill({body:fichier.text,contentType:path.endsWith(".css")?"text/css":"application/javascript"});
      return route.fulfill({status:404,body:"{}"});
    });
    await page.goto("http://localhost/");
    await page.waitForFunction(()=>!!window.fadiPlanche);
    const vue=page.locator("[data-planche-vue]");
    await vue.focus();
    for(const k of ["Control+Shift+Space","r"])await page.keyboard.press(k);
    const panneau=page.locator(".c5-coordination");
    await panneau.waitFor();
    await vue.focus();
    await page.keyboard.press("Control+Alt+Shift+8");
    const opr=page.locator(".c5-opr");
    await opr.waitFor();
    await page.goto("http://localhost/essai");
    const section=panneau.locator("section:visible");
    const bouton=i=>section.locator("button").nth(i);
    const fichier=async b=>{
      const [d]=await Promise.all([page.waitForEvent("download"),b.click()]);
      return JSON.parse(readFileSync(await d.path(),"utf8"));
    };
    await section.locator("input").first().fill("0");
    await bouton(0).click();
    assert.equal((await fichier(bouton(1))).horsTolerance,null);
    await section.locator("input").last().fill("Document");
    assert.ok(await bouton(1).isDisabled());
    await bouton(0).click();
    const piece=await fichier(bouton(1));
    assert.equal(piece.tolerance,0);
    assert.ok(piece.horsTolerance.length>0);
    // Règle d'or (revue Codex de #836) : les deux commandes du visa portent pictogramme et raccourci.
    for(const id of ["reperer-ecarts-visa","piece-visa"]){
      const b=section.locator(`[data-planche-commande=${id}]`);
      assert.ok(await b.locator("svg").count()>0,id);
      assert.match(await b.getAttribute("title"),/^Ctrl.+Space, |^Ctrl.+Espace, /,id);
    }
    await panneau.locator("nav button").last().click();
    for(const [i,id] of [[0,"b1"],[1,"b2"]])await section.locator("select").nth(i).selectOption(id);
    await bouton(0).click();
    await section.locator("article").waitFor();
    await bouton(0).click();
    await section.locator("article").getByText(/Retrouvé|Matched/).waitFor();
    await section.locator("input").fill("Accord à vérifier");
    await bouton(1).click();
    await section.getByText("Accord à vérifier",{exact:true}).waitFor();
    const compte=await fichier(bouton(3));
    assert.equal(compte.rapport.lignes[0].etat,"retrouve");
    await opr.locator("select").first().selectOption({index:1});
    await opr.locator("select").last().selectOption({index:1});
    await opr.locator("button").first().click();
    await opr.locator("p").filter({hasText:"OPR"}).waitFor();
    await opr.locator("input").fill("Note de visite");
    await opr.locator("button").nth(1).click();
    await opr.getByText("Note de visite",{exact:true}).waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    // D11-F19d-006 : la coupure réelle de Chromium est visible dans l'état de la file.
    for(const conflit of [false,true]) {
      await page.context().setOffline(true);
      await page.waitForFunction(()=>!navigator.onLine);
      await page.locator("#envoi").click();
      await page.waitForFunction(()=>document.querySelector("#etat").innerText==="attente");
      if(conflit)await page.locator("#autre").click();
      await page.context().setOffline(false);
      await page.waitForFunction(t=>document.querySelector("#etat").innerText===t,conflit?"conflit":"enregistre");
    }
    // D11-F18-048 : deux opérations compatibles, puis conflit sur la même face.
    await page.locator("#compatible").click();
    await page.waitForFunction(()=>document.querySelector("#session").innerText==="faces 3");
    await page.locator("#incompatible").click();
    await page.waitForFunction(()=>document.querySelector("#refus").innerText==="conflit 1");
    assert.deepEqual(erreurs,[]);
    console.log(width,langue,"OK");
    await page.goto("http://localhost/essai?aligne");
    await section.locator('[data-planche-commande="reperer-ecarts-visa"]').click();
    assert.equal(await section.getByRole("status").innerText(),langue==="fr"?"Aucun point ou triangle exploitable":"No usable point or triangle");
    assert.ok(await section.locator('[data-planche-commande="piece-visa"]').isDisabled());
    assert.deepEqual(erreurs,[]);
    await page.close();
  }
} finally { await browser.close(); }
