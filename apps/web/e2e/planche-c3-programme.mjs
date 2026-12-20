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
    import { ProgrammeC3 } from "./modules/sandbox/planche/planche-c3-programme";
    function Essai() {
      const [m,set] = useState(()=>{
        const sol = ajouterRectangle(modeleVide(), v3(0,0,0), v3(5,0,0), v3(0,4,0)).modele;
        return creerLocal(sol,Object.keys(sol.racine.faces)[0],{numero:"1",nom:"Essai",hauteur:3}).modele;
      });
      const [commande,ouvrir] = useState("hauteurs-libres");
      return <ProgrammeC3 commande={commande} ouvrir={ouvrir} modele={m} lecture={false} appliquer={set}/>;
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
    const panneau = page.locator(".c3-programme");
    for (const [lettre,index] of [["W",0],["B",1]]) {
      await page.locator("[data-planche-vue]").focus();
      for (const touche of ["Control+Shift+Space","Shift+B","Shift+"+lettre]) await page.keyboard.press(touche);
      await panneau.waitFor();
      assert.equal(await panneau.locator("nav button").nth(index).getAttribute("aria-pressed"),"true");
      assert.ok(await panneau.locator("section button").first().isDisabled());
    }
    await page.goto("http://localhost/essai");
    const section = panneau.locator("section");
    const choisir = (i,valeur)=>section.locator("select").nth(i).selectOption(valeur);
    const saisir = (i,valeur)=>section.locator("input").nth(i).fill(valeur);
    const bouton = section.locator("button").first();
    await choisir(0,{index:1});
    await choisir(1,"hauteur");
    await choisir(2,"minimum");
    await saisir(0,"2,8");
    assert.ok(await bouton.isDisabled());
    await saisir(1,"Essai p. 1");
    await bouton.click();
    await section.locator("article").waitFor();
    assert.match(await section.locator("article").innerText(),langue==="fr"?/3 au moins 2[,.]8/:/3 at least 2[,.]8/);
    await panneau.locator("nav button").nth(1).click();
    await choisir(0,{index:1});
    await saisir(0,"Essai");
    await choisir(1,"volume");
    await choisir(2,"maximum");
    await saisir(1,"0");
    await saisir(2,"Fiche 1");
    await bouton.click();
    await section.locator("article").waitFor();
    assert.match(await section.locator("article").innerText(),langue==="fr"?/60 au plus 0/:/60 at most 0/);
    await section.locator("article button").click();
    assert.equal(await section.locator("article").count(),0);
    await panneau.locator("nav button").first().click();
    assert.equal(await section.locator("article").count(),1);
    assert.deepEqual(erreurs,[]);
    console.log(width,langue,"OK");
    await page.close();
  }
} finally { await browser.close(); }
