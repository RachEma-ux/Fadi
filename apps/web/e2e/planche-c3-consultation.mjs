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
    import { ajouterRectangle, creerLocal, modeleVide, v3, figerDossierConsultation, saisirSurface } from "@parcours/sandbox-planche-model";
    import { MemoryRouter,Routes,Route } from "react-router-dom";
    import { PageConsultation } from "./modules/sandbox/consultation/PageConsultation";
    import { ChoisirDossier, RetourDossier } from "./modules/sandbox/planche/planche-c3-consultation";
    const sol = ajouterRectangle(modeleVide(),v3(0,0,0),v3(5,0,0),v3(0,4,0)).modele;
    const local = creerLocal(sol,Object.keys(sol.racine.faces)[0],{numero:"1",nom:"Essai"});
    const m = saisirSurface(local.modele,"p",{genre:"part",local:local.id,categorie:"SU",source:"Convention",pourcentage:75});
    const lien = {jeton:"copie-essai",creeLe:"2026-01-02T12:00:00Z",nom:"Test",mesure:false,echeance:null,revoqueLe:null};
    function Essai(){
      const [modele,appliquer] = useState(m);
      const [choix,changer] = useState({nom:"",rubriques:[]});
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
  for (const [width, langue] of [[1280,"fr"], [390,"en"]]) {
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
    await page.goto("http://localhost/essai");
    for (const c of await page.locator("input[type=checkbox]").all()) await c.check();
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
    assert.deepEqual(erreurs,[]);
    console.log(width,langue,"OK");
    await page.close();
  }
} finally { await browser.close(); }
