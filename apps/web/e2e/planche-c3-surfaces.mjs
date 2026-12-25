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
    import { SurfacesC3 } from "./modules/sandbox/planche/planche-c3-surfaces";
    function Essai() {
      const [m,set] = useState(()=>{
        const sol = ajouterRectangle(modeleVide(), v3(0,0,0), v3(5,0,0), v3(0,4,0)).modele;
        return creerLocal(sol,Object.keys(sol.racine.faces)[0],{numero:"1",nom:"Essai"}).modele;
      });
      const [onglet,ouvrir] = useState(0);
      return <SurfacesC3 onglet={onglet} ouvrir={ouvrir} modele={m} lecture={false} appliquer={set}/>;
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
    const panneau = page.locator(".c3-surfaces");
    for (const [lettre,index] of [["S",1],["D",0],["K",2],["I",3]]) {
      await page.locator("[data-planche-vue]").focus();
      for (const touche of ["Control+Shift+Space","Shift+B","Shift+"+lettre]) await page.keyboard.press(touche);
      await panneau.locator(':scope > nav button[aria-pressed="true"]').filter({hasText:/./}).waitFor();
      assert.equal(await panneau.locator(":scope > nav button").nth(index).getAttribute("aria-pressed"),"true");
      assert.equal(await panneau.locator("h3").first().innerText(),langue==="fr"?"Contrôler les surfaces":"Check areas");
      assert.ok(await panneau.locator("section button").first().isDisabled());
    }
    await page.goto("http://localhost/essai");
    const onglet = i=>panneau.locator(":scope > nav button").nth(i).click();
    const section = panneau.locator("section");
    const champ = i=>section.locator("input").nth(i);
    const action = i=>section.locator("button").nth(i);
    await onglet(1);
    await champ(0).fill("SU");
    await section.locator("select").selectOption({index:1});
    await champ(2).fill("75");
    assert.ok(await action(0).isDisabled());
    await champ(1).fill("Convention <essai>");
    await action(0).click();
    await section.locator("article").waitFor();
    await onglet(0);
    await champ(0).fill("Notice p. 1");
    await champ(1).fill("16");
    await action(0).click();
    assert.equal(await section.locator("strong").first().textContent(),"15");
    assert.equal(await section.locator("strong").nth(1).textContent(),"-1");
    const telecharger = async i=>{
      const [d] = await Promise.all([page.waitForEvent("download"),action(i).click()]);
      return readFileSync(await d.path(),"utf8");
    };
    await onglet(2);
    assert.ok((await telecharger(0)).includes('fill-rule="evenodd"'));
    await onglet(3);
    await champ(0).fill("Essai <script>");
    await champ(1).fill("2026-01-01");
    assert.ok((await telecharger(1)).includes("Essai &lt;script&gt;"));
    // Fichier de recalcul : le nom ne dit rien de la Planche, la page publique sait le relire.
    const recalcul = section.locator('[data-section-pliable="recalcul-tiers"]');
    assert.equal(await recalcul.locator("a").isVisible(),false);
    await recalcul.locator("summary").click();
    assert.equal(await recalcul.locator("a").getAttribute("href"),"/recalcul-surfaces");
    const [fichier] = await Promise.all([page.waitForEvent("download"),recalcul.locator("button").click()]);
    assert.match(fichier.suggestedFilename(),/^surfaces-\d{4}-\d\d-\d\d\.json$/);
    const contenu = JSON.parse(readFileSync(await fichier.path(),"utf8"));
    assert.equal(contenu.format,"fadi-recalcul-surfaces/1");
    assert.equal(contenu.locaux[0].contour.exterieur.length,4);
    assert.deepEqual(contenu.citees[0],{categorie:"SU",document:"notice",source:"Notice p. 1",surface:16});
    assert.deepEqual(erreurs,[]);
    console.log(width,langue,"OK");
    await page.close();
  }
} finally { await browser.close(); }
