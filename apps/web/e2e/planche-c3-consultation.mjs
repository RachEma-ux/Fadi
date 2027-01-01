import { readFileSync } from "node:fs";
// Recette autonome, sans compte ni réseau. La vraie Planche est montée dans une page éphémère.
// CHROMIUM_PATH=/usr/bin/chromium node apps/web/e2e/planche-c3-consultation.mjs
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
    import { ajouterRectangle, creerLocal, modeleVide, v3, figerDossierConsultation, saisirSurface, ajouterNiveau, poserMurs, poserBaie, copieDeConsultation } from "@parcours/sandbox-planche-model";
    import { MemoryRouter,Routes,Route } from "react-router-dom";
    import { PageConsultation } from "./modules/sandbox/consultation/PageConsultation";
    import { ChoisirDossier, RetourDossier } from "./modules/sandbox/planche/planche-c3-consultation";
    const sol = ajouterRectangle(modeleVide(),v3(0,0,0),v3(5,0,0),v3(0,4,0)).modele;
    const local = creerLocal(sol,Object.keys(sol.racine.faces)[0],{numero:"1",nom:"Essai"});
    const m = saisirSurface(local.modele,"p",{genre:"part",local:local.id,categorie:"SU",source:"Convention",pourcentage:75});
    const lien = {jeton:"copie-essai",creeLe:"2026-01-02T12:00:00Z",nom:"Test",mesure:false,echeance:null,revoqueLe:null};
    // Deux pièces d'essai et une porte, puis la copie que le serveur rangerait pour un lien avec visite.
    function copieAvecVisite(){
      let v = ajouterNiveau(modeleVide(),{nom:"Rez",altitude:0,hauteur:3}).modele;
      for (const [nom,x] of [["Salle",0],["Bureau",4.2]]) {
        const s = ajouterRectangle(v,v3(x,0,0),v3(4,0,0),v3(0,4,0)).modele;
        v = creerLocal(s,Object.keys(s.racine.faces).find(f=>!v.racine.faces[f]),{numero:String(x),nom,hauteur:3}).modele;
      }
      const mur = poserMurs(v,[[v3(4.1,0,0),v3(4.1,4,0)]],{epaisseur:0.2,hauteur:3,reference:"axe"});
      const porte = poserBaie(mur.modele,mur.ids[0],{genre:"porte",distance:1.5,largeur:1,hauteur:2.1,allege:0,vantaux:1,main:"gauche",cote:"gauche"});
      const c = copieDeConsultation(figerDossierConsultation(porte.modele,{revision:"r",rubriques:["visite"]}),"Test",{accordee:false,depot:true});
      return {...lien,modele:c.modele};
    }
    window.copieAvecVisite = copieAvecVisite;
    function Essai(){
      const [modele,appliquer] = useState(m);
      const [choix,changer] = useState({nom:"",rubriques:[],position:false});
      const props = {modele,appliquer,choix,changer,lecture:false};
      return <><ChoisirDossier {...props}/><button id="figer" onClick={()=>window.copie={...lien,modele:figerDossierConsultation(modele,{revision:"revision1",rubriques:choix.rubriques})}}>Test</button>
        <RetourDossier {...props} lien={lien}/></>;
    }
    createRoot(document.querySelector("#root")).render(location.pathname==="/" ? <SandboxPlanche/> :
      location.pathname==="/essai" ? <Essai/> : <MemoryRouter initialEntries={["/consultation/copie-essai"]}>
      <Routes><Route path="/consultation/:jeton" element={<PageConsultation/>}/></Routes></MemoryRouter>);
  ` },
  external: ["node:module"],
  plugins: [{name:"assets", setup(b) { b.onLoad({filter:/.*/}, args => args.suffix === "?url" ? { contents:readFileSync(args.path), loader:"file" } : undefined); }}],
  jsx: "automatic", outfile: "recette.js", format: "esm", bundle: true, write: false,
  define: { "process.env.NODE_ENV": '"production"' },
});
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args:["--enable-unsafe-swiftshader"] });
try {
  for (const [width, langue] of [[1280,"fr"],[390,"en"],[390,"fr"],[1280,"en"]]) {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    const erreurs = [];
    page.on("pageerror", e => { console.error(e.message); erreurs.push(e.message); });
    await page.addInitScript(l => localStorage.setItem("fadi.langue",l),langue);
    page.setDefaultTimeout(45000);
    let copie;
    const ecritures=[];
    await page.route("**/*", route => {
      const path = new URL(route.request().url()).pathname;
      if(route.request().method()!=="GET") ecritures.push(path);
      if(path==="/sandbox/consultations")return route.fulfill({json:route.request().method()==="POST"
        ? {lien:{nom:"Dessin B",jeton:"test-b",mesure:true,creeLe:"2026-01-02T12:00:00Z",echeance:null,revoqueLe:null}}
        : {liens:[]}});
      if(path==="/consultation/api/copie-essai") return route.fulfill({json:copie});
      if (path === "/" || path === "/essai" || path==="/public") return route.fulfill({contentType:"text/html",body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>*{box-sizing:border-box}body{margin:0;font:14px Arial}</style><link rel="stylesheet" href="/recette.css"><div id="root"></div><script type="module" src="/recette.js"></script>'});
      const fichier = outputFiles.find(f=>f.path.endsWith(path));
      if (fichier) return route.fulfill({body:fichier.text,contentType:path.endsWith(".css")?"text/css":"application/javascript"});
      return route.fulfill({status:404,body:"{}"});
    });
    await page.goto("http://localhost/");
    await page.waitForFunction(()=>!!window.fadiPlanche);
    await page.locator("[data-planche-vue]").focus();
    await page.keyboard.press("Control+Alt+7");
    await page.locator("[data-planche-consultations] .c3-dossier").first().waitFor();
    // Deux dessins dans la même session, aucun lien réel créé.
    const racine=page.locator("[data-planche-consultations] .c3-dossier").first();
    const nom=racine.locator("input:not([type=checkbox])");
    const surfaces=racine.locator("[data-planche-consultation-rubrique=surfaces]");
    await nom.fill("Copie de A");
    await surfaces.check();
    const menu=page.locator("[data-planche-menu-ouvrir]");
    const nouveau=async titre=>{
      await menu.click();
      await page.locator("[data-planche-menu-item=nouvelle]").click();
      await page.locator("[data-planche-volet-nom]").fill(titre);
      await page.locator("[data-planche-volet-valider]").click();
      await page.locator('[data-planche-nom="'+titre+'"]').waitFor();
    };
    await nouveau("Dessin B");
    if(!await racine.isVisible()){
      await page.locator("[data-planche-vue]").focus();
      await page.keyboard.press("Control+Alt+7");
    }
    await racine.waitFor();
    const partageB=[await nom.inputValue(),await surfaces.isChecked()];
    const [requete]=await Promise.all([
      page.waitForRequest(r=>r.method()==="POST"&&new URL(r.url()).pathname==="/sandbox/consultations"),
      page.locator('[data-planche-commande="creer-lien"]').click(),
    ]);
    const envoi=requete.postDataJSON();
    assert.equal(envoi.nom,"Dessin B");
    assert.equal(envoi.modele.annotations?.reglages?.donneesExtensions?.["planche-c3-dossier"],undefined);
    await menu.click();
    await page.locator("[data-planche-menu-item=extensions]").click();
    await page.locator("[data-planche-extension-interrupteur=controle]").click();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    const controle=page.locator("[data-planche-panneau-icone=controle]");
    await controle.click();
    const pc6=page.locator(".c3-chantier nav button").nth(2);
    await pc6.click();
    const point=page.locator('.c3-chantier input[placeholder="X, Y, Z"]');
    await point.fill("1, 2, 3");
    await nouveau("Dessin C");
    if(!await pc6.isVisible())await controle.click();
    await pc6.click();
    assert.deepEqual([...partageB,await point.inputValue()],["",false,""],"Saisies de consultation et PC6 isolées par dessin");
    await page.goto("http://localhost/essai");
    const ombres=page.locator("[data-planche-consultation-rubrique=ombres]");
    assert.ok(await ombres.isDisabled(),"L’étude d’ombres dépend de la position");
    const heures=page.locator("[data-planche-consultation-heures]");
    await page.locator("[data-planche-consultation-position]").check();
    assert.equal(await heures.count(),0,"Dates et heures : dites seulement avec l’étude d’ombres");
    for (const c of await page.locator("input[type=checkbox]").all()) await c.check();
    await heures.getByText(langue==="en"?"The dates and times of the shadows in your views are sent with this link.":"Les dates et heures des ombres de vos vues partent avec ce lien.").waitFor();
    if (process.env.OUT) await page.screenshot({path:`${process.env.OUT}-heures-${width}-${langue}.png`,fullPage:true});
    await page.locator("#figer").click();
    copie=await page.evaluate(()=>window.copie);
    ecritures.length=0;
    await page.goto("http://localhost/public");
    await page.locator(".c3-public summary").click();
    const dossier=page.locator(".c3-public");
    await dossier.locator("article").first().waitFor();
    assert.match(await dossier.innerText(),/15 m²/);
    const decision=dossier.locator("section").last();
    assert.ok(await decision.locator("button").isDisabled());
    await decision.locator("input").nth(0).fill("Essai MO");
    await decision.locator("input").nth(1).fill("2026-01-03");
    await decision.locator("select").selectOption("valider");
    const [d]=await Promise.all([page.waitForEvent("download"),decision.locator("button").click()]);
    const data=readFileSync(await d.path());
    assert.ok(!data.toString().includes("copie-essai"));
    assert.deepEqual(ecritures,[]);
    await page.goto("http://localhost/essai");
    const retour=page.locator(".c3-dossier").last();
    const importer=buffer=>retour.locator("input").setInputFiles({name:"avis.json",mimeType:"application/json",buffer});
    await importer(Buffer.from(JSON.stringify({...JSON.parse(data),revision:"autre"})));
    await retour.locator('[role="alert"]').waitFor();
    assert.equal(await retour.locator("button").count(),0);
    await importer(data);
    await retour.locator("button").click();
    await retour.locator("article").waitFor();
    assert.match(await retour.innerText(),/Essai MO/);
    assert.deepEqual(ecritures,[]);
    // Visite du client : aucun compte, aucune écriture, rien gardé sur l'appareil.
    copie=await page.evaluate(()=>window.copieAvecVisite());
    await page.goto("http://localhost/public");
    const visiter=page.locator("[data-consultation-visiter]"), lieu=page.locator("[data-consultation-visite-lieu]");
    await visiter.waitFor();
    assert.equal(await page.locator("[data-consultation-mode=mesurer]").count(),0,"Mesure non permise : absente");
    assert.equal(await page.locator(".c3-public").count(),0,"Une visite seule n'ouvre pas de dossier vide");
    await visiter.click();
    const bulle=page.locator("[data-consultation-visite-bulle]");
    await bulle.waitFor();
    assert.equal(await page.locator(".consultation-tete").isVisible(),false,"La vue occupe l'écran");
    await bulle.locator("button").click();
    assert.equal(await lieu.innerText(),"Rez / Salle");
    const oeil=()=>page.evaluate(()=>window.fadiConsultation.oeil());
    const tenir=async()=>{
      const b=await page.locator("[data-consultation-visite-avancer]").boundingBox();
      await page.mouse.move(b.x+b.width/2,b.y+b.height/2);
      await page.mouse.down();
    };
    // La porte est dans l'axe du plus long dégagement : le client entre dans l'autre pièce en gardant le doigt posé.
    const avant=await oeil();
    await tenir();
    await page.waitForFunction(()=>document.querySelector("[data-consultation-visite-lieu]")?.textContent==="Rez / Bureau",null,{timeout:30000});
    await page.mouse.up();
    await page.waitForTimeout(300);
    const arret=await oeil();
    await page.waitForTimeout(400);
    assert.deepEqual(await oeil(),arret,"Le doigt levé, la marche s'arrête");
    assert.ok(Math.hypot(arret.x-avant.x,arret.y-avant.y)>1 && Math.abs(arret.z-avant.z)<1e-6);
    // Contre le mur du fond, la marche ne sort pas de la pièce.
    await tenir();
    await page.waitForTimeout(5000);
    await page.mouse.up();
    const fond=await oeil();
    assert.ok(fond.x>4.2 && fond.x<8.2 && fond.y>0 && fond.y<4,"Reste dans la pièce : "+JSON.stringify(fond));
    await page.locator("[data-consultation-visite-aide]").click();
    await bulle.waitFor();
    await page.keyboard.press("Escape");
    await bulle.waitFor({state:"detached"});
    await page.keyboard.press("Escape");
    await visiter.waitFor();
    assert.ok(await page.locator(".consultation-tete").isVisible());
    await page.keyboard.press("v");
    await lieu.waitFor();
    assert.equal(await bulle.count(),0,"L'aide ne s'ouvre qu'à la première entrée");
    // Plan de l'étage : la pièce voisine se rejoint à pied, puis la première directement ; Échap réduit d'abord le plan.
    const plan=page.locator("[data-visite-plan]"), piece=(nom)=>page.locator(`path[data-visite-plan-piece][aria-label="${nom}"]`);
    assert.equal(await lieu.innerText(),"Rez / Salle");
    await page.locator("[data-visite-plan=reduit] [data-visite-plan-foyer]").click();
    await piece("Bureau").focus();
    await page.keyboard.press("Enter");
    await page.locator("[data-visite-plan-aller=aPied]").click();
    await page.waitForFunction(()=>document.querySelector("[data-consultation-visite=libre] [data-consultation-visite-lieu]")?.textContent==="Rez / Bureau",null,{timeout:30000});
    await page.keyboard.press("p");
    await plan.and(page.locator("[data-visite-plan=ouvert]")).waitFor();
    assert.ok(await plan.evaluate((e)=>{const r=e.getBoundingClientRect();return r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight}),"Plan entier à l'écran");
    // Téléphone couché : la page ne dépasse pas l'écran, le dessin du plan non plus.
    await page.setViewportSize({width:844,height:390});
    await page.waitForFunction(()=>{const r=document.querySelector("[data-visite-plan=ouvert] > svg")?.getBoundingClientRect();return r&&r.top>=0&&r.height>200&&r.bottom<=innerHeight});
    await page.setViewportSize({width,height:844});
    await page.keyboard.press("Escape");
    await page.locator("[data-visite-plan=reduit]").waitFor();
    await page.keyboard.press("p");
    await piece("Salle").focus();
    await page.keyboard.press("Enter");
    await page.locator("[data-visite-plan-aller=direct]").click();
    await page.waitForFunction(()=>document.querySelector("[data-consultation-visite-lieu]")?.textContent==="Rez / Salle");
    await page.keyboard.down("ArrowDown");
    await page.waitForTimeout(400);
    await page.keyboard.up("ArrowDown");
    await page.locator("[data-consultation-visite-quitter]").click();
    await visiter.waitFor();
    assert.deepEqual(ecritures,[]);
    assert.deepEqual(erreurs,[]);
    console.log(width,langue,"OK");
    await page.close();
  }
} finally { await browser.close(); }
