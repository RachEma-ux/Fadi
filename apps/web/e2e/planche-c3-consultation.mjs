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
    import { ajouterRectangle, creerLocal, modeleVide, v3, figerDossierConsultation, saisirUrbanisme, saisirSurface } from "@parcours/sandbox-planche-model";
    import { MemoryRouter,Routes,Route } from "react-router-dom";
    import { PageConsultation } from "./modules/sandbox/consultation/PageConsultation";
    import { ChoisirDossier, RetourDossier } from "./modules/sandbox/planche/planche-c3-consultation";
    const sol = ajouterRectangle(modeleVide(),v3(0,0,0),v3(5,0,0),v3(0,4,0)).modele;
    const local = creerLocal(sol,Object.keys(sol.racine.faces)[0],{numero:"1",nom:"Essai"});
    const surfaces = saisirSurface(local.modele,"p",{genre:"part",local:local.id,categorie:"SU",source:"Convention",pourcentage:75});
    // F09.R, reprendre les témoins synthétiques de planche-c3-urbanisme.test.ts.
    const regle = saisirUrbanisme(surfaces,"r",{genre:"regle",grandeur:"Hauteur",sens:"maximum",valeur:5,unite:"m",source:"Essai art. A"});
    const m = saisirUrbanisme(regle,"v",{genre:"variante",nom:"Variante témoin",grandeur:"Hauteur",unite:"m",mesure:6,source:"Essai",regle:"r"});
    const lien = {jeton:"copie-essai",creeLe:"2026-01-02T12:00:00Z",nom:"Test",mesure:false,echeance:null,revoqueLe:null};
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
    // Le dossier est une section pliée ; on la déplie à chaque ouverture du panneau.
    const section=page.locator('[data-section-pliable="consultation-dossier"]');
    const deplier=async()=>{await section.waitFor();if(await section.getAttribute("open")===null)await section.locator("summary").first().click();};
    await deplier();
    await page.locator("[data-planche-consultations] .c3-dossier").first().waitFor();
    // Deux dessins dans la même session, aucun lien réel créé.
    const racine=page.locator("[data-planche-consultations] .c3-dossier").first();
    const nom=racine.locator("input:not([type=checkbox]):not([inputmode=decimal])");
    const surfaces=racine.locator("input[type=checkbox]").first();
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
      if(!await section.isVisible())await page.keyboard.press("Control+Alt+7");
    }
    await deplier();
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
    await page.locator("[data-planche-consultation-position]").check();
    for (const c of await page.locator(".c3-case").all()) {
      const [zone,case_,texte]=[await c.boundingBox(),await c.locator("input").boundingBox(),await c.locator("span").boundingBox()];
      assert(zone.height>=44&&texte.x>=case_.x+case_.width&&texte.x-case_.x-case_.width<=16&&
        Math.abs(texte.y+texte.height/2-case_.y-case_.height/2)<=6,"Case à côté de son libellé, cible de 44 px");
      if (!await c.locator("input").isChecked()) await c.click();
      assert(await c.locator("input").isChecked());
    }
    await page.locator("#figer").click();
    copie=await page.evaluate(()=>window.copie);
    ecritures.length=0;
    await page.goto("http://localhost/public");
    await page.locator(".c3-public summary").click();
    const dossier=page.locator(".c3-public");
    // Chaque rubrique du dossier est pliée au départ.
    for(const nom of ["rubrique-surfaces","rubrique-capacite","decision-surfaces"])await dossier.locator(`[data-section-pliable="${nom}"] > summary`).click();
    await dossier.locator("article").first().waitFor();
    assert.doesNotMatch(await dossier.innerText(),/revision1/,"La révision est dans les références techniques");
    assert.match(await dossier.innerText(),/15 m²/);
    const capacite = dossier.locator("article").filter({hasText:"Variante témoin"});
    assert.match(await capacite.innerText(), /6 m · Essai/);
    assert.match(await capacite.innerText(), /5 m · Essai art\. A/);
    assert.equal(await capacite.locator("input,button,select,textarea").count(),0);
    const decision=dossier.locator('[data-section-pliable="decision-surfaces"]');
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
    const importer=buffer=>retour.locator("input[type=file]").setInputFiles({name:"avis.json",mimeType:"application/json",buffer});
    await importer(Buffer.from(JSON.stringify({...JSON.parse(data),revision:"autre"})));
    await retour.locator('[role="alert"]').waitFor();
    assert.equal(await retour.locator("button").count(),1);
    assert.equal(await retour.locator("[data-c3-fichier]").innerText(),langue==="fr"?"Choisir un fichier":"Choose a file");
    await importer(data);
    await retour.locator("button:not([data-c3-fichier])").click();
    await retour.locator("article").waitFor();
    assert.match(await retour.innerText(),/Essai MO · 03[/.]01[/.]2026/);
    assert.deepEqual(ecritures,[]);
    assert.deepEqual(erreurs,[]);
    console.log(width,langue,"OK");
    await page.close();
  }
} finally { await browser.close(); }
