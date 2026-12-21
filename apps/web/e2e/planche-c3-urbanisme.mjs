import { readFileSync } from "node:fs";
// Recette autonome, sans compte ni réseau. La vraie Planche est montée dans une page éphémère.
// CHROMIUM_PATH=/usr/bin/chromium node apps/web/e2e/planche-c3-urbanisme.mjs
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
    import { empreintePlanche, modeleVide, lireUrbanisme } from "@parcours/sandbox-planche-model";
    import { UrbanismeC3 } from "./modules/sandbox/planche/planche-c3-urbanisme";
    function Essai(){
      const [m,set]=useState(modeleVide);
      window.base=empreintePlanche(m);
      window.bilan=lireUrbanisme(m);
      return <UrbanismeC3 plancheId="essai" modele={m} lecture={false} appliquer={set}/>;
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
    const envois=[];
    await page.route("**/*", async route => {
      const path = new URL(route.request().url()).pathname;
      if (path==="/sandbox/agents/propositions/essai"){
        envois.push(route.request().method());
        const base=await page.evaluate(()=>window.base);
        return route.fulfill({json:{propositions:[{id:"essai",base,expiration:Date.now()+120000,perimee:false,
          demande:{proposition:{hypotheses:[{texte:"Essai A",motif:"Article A"},{texte:"Essai B",motif:"Article B"}]}}}]}});
      }
      if (path === "/" || path === "/essai") return route.fulfill({contentType:"text/html",body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>*{box-sizing:border-box}body{margin:0;font:14px Arial}</style><link rel="stylesheet" href="/recette.css"><div id="root"></div><script type="module" src="/recette.js"></script>'});
      const fichier = outputFiles.find(f=>f.path.endsWith(path));
      if (fichier) return route.fulfill({body:fichier.text,contentType:path.endsWith(".css")?"text/css":"application/javascript"});
      return route.fulfill({status:404,body:"{}"});
    });
    await page.goto("http://localhost/");
    await page.waitForFunction(()=>!!window.fadiPlanche);
    for (const touche of ["Control+Shift+Space","Shift+B","Shift+S"]) await page.keyboard.press(touche);
    await page.locator(".c3-urbanisme summary").click();
    await page.goto("http://localhost/essai");
    const u=page.locator(".c3-urbanisme");
    await u.locator("summary").click();
    const onglet=i=>u.locator("nav button").nth(i).click();
    const form=u.locator("form").first();
    const remplir=async obj=>{
      for(const [k,v] of Object.entries(obj)) await form.locator('[name="'+k+'"]').fill(v);
    };
    const envoyer=()=>form.locator("button").first().click();
    await onglet(2);
    await u.locator(":scope > button").click();
    await form.waitFor();
    assert.equal(await u.locator("form").count(),2);
    assert.equal(await page.evaluate(()=>window.bilan.regles.size),0);
    await remplir({grandeur:"Hauteur",unite:"m",valeur:"5"});
    await form.locator("select").selectOption("maximum");
    await envoyer();
    assert.equal(await page.evaluate(()=>window.bilan.regles.size),0);
    await remplir({source:"Essai, article A"});
    await envoyer();
    await page.waitForFunction(()=>window.bilan.regles.size===1);
    assert.equal(await u.locator("form").count(),1);
    await remplir({grandeur:"Largeur",unite:"m",valeur:"3",source:"Essai, article B"});
    await form.locator("select").selectOption("minimum");
    await envoyer();
    await page.waitForFunction(()=>window.bilan.regles.size===2);
    assert.deepEqual(envois,["GET"]);
    await onglet(0);
    await form.locator("select").selectOption({index:1});
    await remplir({nom:"A",mesure:"6",source:"Relevé"});
    await envoyer();
    await page.waitForFunction(()=>window.bilan.variantes[0]?.etat==="ecart");
    await onglet(3);
    const permis=async conversion=>{
      await remplir({permis:"Permis A",point:"X",creference:"Base",cunite:"m",autorise:"2",oreference:"Cadastre",
        ounite:"m",realise:"100",source:"Relevé",tolerance:"0",justification:"Pièce A",...conversion});
      await form.locator("[name=crepere]").selectOption("local");
      await form.locator("[name=orepere]").selectOption("cadastral");
      await envoyer();
    };
    await permis({});
    await page.waitForFunction(()=>window.bilan.permis[0]?.etat==="non-evalue");
    await permis({conversion:"2",methode:"Relevé converti"});
    await page.waitForFunction(()=>window.bilan.permis[1]?.etat==="satisfait");
    assert.deepEqual(erreurs,[]);
    console.log(width,langue,"OK");
    await page.close();
  }
} finally { await browser.close(); }
