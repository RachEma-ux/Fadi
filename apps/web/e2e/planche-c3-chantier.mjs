import { readFileSync } from "node:fs";
// Recette autonome, sans compte ni réseau. La vraie Planche est montée dans une page éphémère.
// CHROMIUM_PATH=/usr/bin/chromium node apps/web/e2e/planche-c3-chantier.mjs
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
    import { EchangesC3 } from "./modules/sandbox/planche/planche-c3-chantier";
    function Essai() {
      const [m,set] = useState(()=>{
        const sol = ajouterRectangle(modeleVide(), v3(0,0,0), v3(5,0,0), v3(0,4,0)).modele;
        return creerLocal(sol,Object.keys(sol.racine.faces)[0],{numero:"1",nom:"Essai",hauteur:3}).modele;
      });
      return <EchangesC3 modele={m} exporter={null}/>;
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
    page.setDefaultTimeout(15000);
    await page.route("**/*", route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/" || path === "/essai") return route.fulfill({contentType:"text/html",body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>*{box-sizing:border-box}body{margin:0;font:14px Arial}</style><link rel="stylesheet" href="/recette.css"><div id="root"></div><script type="module" src="/recette.js"></script>'});
      const fichier = outputFiles.find(f=>f.path.endsWith(path));
      if (fichier) return route.fulfill({body:fichier.text,contentType:path.endsWith(".css")?"text/css":"application/javascript"});
      return route.fulfill({status:404,body:"{}"});
    });
    await page.goto("http://localhost/");
    await page.waitForFunction(()=>!!window.fadiPlanche);
    const panneau=page.locator(".c3-chantier");
    await page.locator("[data-planche-menu-ouvrir]").click();
    await page.locator("[data-planche-menu-item=extensions]").click();
    await page.locator("[data-planche-extension-interrupteur=controle]").click();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.locator("[data-planche-panneau-icone=controle]").click();
    await panneau.waitFor();
    const onglet=i=>panneau.locator("nav button").nth(i).click();
    const section=panneau.locator("section:visible");
    const fichier=(name,mimeType,buffer)=>({name,mimeType,buffer});
    const json=x=>fichier("essai.json","application/json",Buffer.from(JSON.stringify(x)));
    const ouvrir=(i,f)=>section.locator("input[type=file]").nth(i).setInputFiles(f);
    const r=x=>json({repere:"local",reference:"A",source:"B",unite:"mm",lignes:[{ouvrage:"T1",cotes:{x}}]});
    await ouvrir(0,json({lignes:[null]}));
    await section.locator("[role=alert]").waitFor();
    await ouvrir(0,r(0));
    await ouvrir(1,r(3));
    const champs=section.locator("input:not([type=file])");
    await champs.first().fill("2");
    await champs.last().fill("Essai");
    await section.locator("button").first().click();
    await section.getByText(/3 mm/).waitFor();
    assert.match(await section.innerText(),/Hors tolérance|Outside tolerance/);
    await onglet(1);
    const jpeg=await page.evaluate(()=>{
      const c=document.createElement("canvas");
      c.width=320;c.height=240;
      return c.toDataURL("image/jpeg").split(",")[1];
    });
    const fond=fichier("essai.jpg","image/jpeg",Buffer.from(jpeg,"base64"));
    await ouvrir(0,fond);
    assert.ok(await section.locator("button").isDisabled());
    // APP1 TIFF little-endian, focale équivalente seule. Ni position ni date.
    const exif=Buffer.from("ffe1003445786966000049492a0008000000010069870400010000001a00000000000000010005a40300010000003200000000000000","hex");
    const avant=await page.evaluate(()=>window.fadiPlanche.camera());
    await ouvrir(0,fichier("focale.jpg","image/jpeg",Buffer.concat([fond.buffer.subarray(0,2),exif,fond.buffer.subarray(2)])));
    await section.getByText("50 mm").waitFor();
    await section.locator("button").click();
    const apres=await page.evaluate(()=>window.fadiPlanche.camera());
    assert.deepEqual(apres.position,avant.position);
    assert.notEqual(apres.champDeVision,avant.champDeVision);
    await onglet(2);
    await ouvrir(0,fond);
    await champs.first().fill("0,0,0");
    await champs.last().fill("160,120");
    await section.locator("button").first().click();
    await section.locator("canvas").waitFor();
    const residu=await section.locator("li").innerText();
    assert.match(residu,/px/);
    const telecharger=async bouton=>{
      const [d]=await Promise.all([page.waitForEvent("download"),bouton.click()]);
      return readFileSync(await d.path());
    };
    const png=await telecharger(section.locator("button").nth(2));
    assert.equal(png.readUInt32BE(16),320);
    assert.equal(png.readUInt32BE(20),240);
    const doc=JSON.parse(await telecharger(section.locator("button").last()));
    assert.equal(doc.fiche.image.sha256.length,64);
    await ouvrir(1,json({...doc,fiche:{...doc.fiche,repere:"geographic"}}));
    await section.locator("[role=alert]").waitFor();
    await page.setViewportSize({width:width===390?430:1140,height:800});
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    await ouvrir(1,json(doc));
    await section.locator("canvas").waitFor();
    assert.equal(await section.locator("li").innerText(),residu);
    await page.locator("[data-planche-vue]").focus();
    await page.keyboard.press("Control+Shift+Space");
    await page.keyboard.press("u");
    const echanges=page.locator(".c3-echanges");
    await echanges.waitFor();
    assert.match(await echanges.innerText(),langue==="fr" ? /Non évalué : le programme de surfaces n’est pas encore relié à la Planche/ : /Not assessed: the area schedule is not linked to the Planche yet/);
    assert.doesNotMatch(await echanges.innerText(),/K2/);
    assert.ok(await echanges.locator("button").first().isDisabled());
    await page.setViewportSize({width,height:844});
    await page.goto("http://localhost/essai");
    const xml=(await telecharger(echanges.locator("button").last())).toString();
    assert.match(xml,/IfcSpace/);
    assert.match(xml,/Essai/);
    assert.ok(await page.evaluate(s=>!new DOMParser().parseFromString(s,"application/xml").querySelector("parsererror"),xml));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(erreurs,[]);
    console.log(width,langue,"OK");
    await page.close();
  }
} finally { await browser.close(); }
