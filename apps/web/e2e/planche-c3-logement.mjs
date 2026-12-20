import { readFileSync } from "node:fs";
// Recette autonome, sans compte ni réseau. La vraie Planche est montée dans une page éphémère.
// CHROMIUM_PATH=/usr/bin/chromium node apps/web/e2e/planche-c3-site.mjs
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
    import { ajouterRectangle, creerLocal, modeleVide, v3 } from "@parcours/sandbox-planche-model";
    import { LogementC3 } from "./modules/sandbox/planche/planche-c3-logement";
    function Essai() {
      const [m,set] = useState(()=>{
        let m = modeleVide();
        for (let i=0;i<3;i++) {
          const sol = ajouterRectangle(m,v3(i*10,0,0),v3(5,0,0),v3(0,4,0)).modele;
          const face = Object.keys(sol.racine.faces).find(id=>!m.racine.faces[id]);
          m = creerLocal(sol,face,{numero:String(i+1),nom:"Essai"}).modele;
        }
        return m;
      });
      const [commande,ouvrir] = useState("unite-de-vie");
      return <LogementC3 commande={commande} ouvrir={ouvrir} modele={m} lecture={false} appliquer={set}/>;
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
    const panneau = page.locator(".c3-logement");
    for (const [lettre,index] of [["0",0],["Shift+0",1]]) {
      await page.locator("[data-planche-vue]").focus();
      for (const touche of ["Control+Shift+Space","Shift+B",lettre]) await page.keyboard.press(touche);
      await panneau.waitFor();
      assert.equal(await panneau.locator("nav button").nth(index).getAttribute("aria-pressed"),"true");
      assert.ok(await panneau.locator("section button").first().isDisabled());
    }
    await page.goto("http://localhost/essai");
    const section = panneau.locator("section");
    const choisir = (i,valeur)=>section.locator("select").nth(i).selectOption(valeur);
    const saisir = (i,valeur)=>section.locator("input").nth(i).fill(valeur);
    const onglet = i=>panneau.locator("nav button").nth(i).click();
    await onglet(1);
    await saisir(0,"Trajet A");
    await choisir(0,{index:1});
    await choisir(1,{index:3});
    await choisir(3,{index:2});
    await saisir(1,"P1");
    await saisir(2,"Largeur");
    await saisir(3,"m");
    await saisir(4,"2");
    await saisir(5,"Mesure p. 2");
    await choisir(4,"minimum");
    await saisir(6,"1");
    await saisir(7,"Essai p. 1");
    await section.locator("button").first().click();
    await choisir(3,{index:3});
    await saisir(1,"P2");
    await saisir(4,"0");
    await saisir(5,"Mesure p. 3");
    await section.locator("button").first().click();
    assert.equal(await section.locator(":scope > div span").innerText(),"P2");
    await section.locator(":scope > button").last().click();
    await section.locator("article").waitFor();
    await onglet(0);
    await saisir(0,"A");
    await choisir(0,{index:1});
    await saisir(1,"Essai");
    await choisir(1,{index:3});
    await saisir(2,"Programme p. 1");
    await choisir(2,{index:1});
    await section.locator("button").first().click();
    await section.locator("article").waitFor();
    assert.match(await section.locator("article h4").innerText(),/Critère non satisfait|Criterion not met/);
    await onglet(1);
    await section.locator("article button").last().click();
    await onglet(0);
    assert.match(await section.locator("article h4").innerText(),/Non évalué|Not assessed|Not evaluated/i);
    assert.deepEqual(erreurs,[]);
    console.log(width,langue,"OK");
    await page.close();
  }
} finally { await browser.close(); }
