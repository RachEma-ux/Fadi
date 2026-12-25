import { createHash } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
// Recette autonome, sans compte ni réseau. La vraie Planche est montée dans une page éphémère.
// CHROMIUM_PATH=/usr/bin/chromium node apps/web/e2e/planche-c3-site.mjs
import { build } from "esbuild";
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const OUT = process.env.OUT ?? "/tmp/planche-c3-surfaces";
mkdirSync(OUT,{recursive:true});
const { outputFiles } = await build({
  absWorkingDir: fileURLToPath(new URL("../", import.meta.url)),
  stdin: { resolveDir: fileURLToPath(new URL("../src/", import.meta.url)), loader: "tsx", contents: `
    import { createRoot } from "react-dom/client";
    import SandboxPlanche from "./modules/sandbox/SandboxPlanche";
    import "./style.css";
    import "./modules/sandbox/sandbox.css";
    import { LANGUE } from "./lib/i18n";
    import { Traducteur } from "./lib/i18n/traduire";
    import { demarrerTraductionDom } from "./lib/i18n/dom";
    import en from "./lib/i18n/en.json";
    if (LANGUE === "en") demarrerTraductionDom(new Traducteur(en));
    import { useState } from "react";
    import { ajouterNiveau, ajouterRectangle, creerLocal, modeleVide, saisirSurface, v3 } from "@parcours/sandbox-planche-model";
    import { SurfacesC3 } from "./modules/sandbox/planche/planche-c3-surfaces";
    const LIBELLES = { projet:"Projet", phase:"Phase", titre:"Titre", date:"Date", numero:"N°", indice:"Indice", echelles:"Échelles", vueDessus:"Dessus" };
    // Deux niveaux : quatre locaux au RDC, dont un dans deux catégories, un retenu à moitié et un sans règle ; un à l'étage.
    window.etageSurfaces = () => {
      let m = ajouterNiveau(modeleVide(),{nom:"RDC",altitude:0,hauteur:3}).modele;
      m = ajouterNiveau(m,{nom:"R+1",altitude:3,hauteur:3}).modele;
      const locaux = {};
      for (const [numero,nom,x,y,l,p,z] of [["101","Séjour",0,0,5,4,0],["102","Cuisine",5.2,0,3,4,0],["103","Bureau",0,4.2,4,3,0],["104","Local technique",4.2,4.2,4,3,0],["201","Chambre",0,0,5,4,3]]) {
        const avant = new Set(Object.keys(m.racine.faces));
        m = ajouterRectangle(m,v3(x,y,z),v3(l,0,0),v3(0,p,0)).modele;
        const c = creerLocal(m,Object.keys(m.racine.faces).find(f=>!avant.has(f)),{numero,nom});
        m = c.modele; locaux[numero] = c.id;
      }
      const source = "Convention d’essai";
      for (const [cle,local,categorie,pourcentage] of [["a","101","SDP",100],["b","102","SDP",100],["c","103","SDP",50],["d","103","SU tertiaire",100],["e","201","SDP",100]])
        m = saisirSurface(m,"surface-"+cle,{genre:"part",local:locaux[local],categorie,source,pourcentage});
      return JSON.stringify(m);
    };
    function Essai() {
      const [m,set] = useState(()=>{
        const sol = ajouterRectangle(modeleVide(), v3(0,0,0), v3(5,0,0), v3(0,4,0)).modele;
        return creerLocal(sol,Object.keys(sol.racine.faces)[0],{numero:"1",nom:"Essai"}).modele;
      });
      const [onglet,ouvrir] = useState(0);
      return <SurfacesC3 libelles={LIBELLES} onglet={onglet} ouvrir={ouvrir} modele={m} lecture={false} appliquer={set}/>;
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
  for (const [width, langue] of [[1280,"fr"], [390,"en"], ...(process.env.QUATRE_VUES ? [[1280,"en"], [390,"fr"]] : [])]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, deviceScaleFactor: 2 });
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
    // La vraie Planche, avec un dessin importé : plan du niveau, pose sur une feuille neuve, exports.
    const enregistreA = new Date().toISOString();
    const modele = JSON.stringify({ format:"sandbox-planche-brouillon/1", enregistreA, modele:JSON.parse(await page.evaluate(()=>window.etageSurfaces())) });
    await page.locator("[data-planche-vue]").focus();
    await page.keyboard.press("Alt+F1");
    const [choix] = await Promise.all([page.waitForEvent("filechooser"),page.locator("[data-planche-natif-importer]").click()]);
    await choix.setFiles({ name:"surfaces.planche", mimeType:"application/json", buffer:Buffer.from(JSON.stringify({ format:"fadi-planche/1", nom:"Surfaces",
      exporteLe:enregistreA, empreinte:createHash("sha256").update(modele).digest("hex"), modele })) });
    await page.waitForFunction(()=>Object.keys(window.fadiPlanche.modele().annotations?.locaux ?? {}).length===5);
    await page.locator("[data-planche-panneau='natif-image'] .canevas-fermer").first().evaluate(b=>b.click());
    await page.locator("[data-planche-vue]").focus();
    for (const touche of ["Control+Shift+Space","Shift+B","Shift+K"]) await page.keyboard.press(touche);
    const lignes = panneau.locator("[data-c3-plan-table] tbody tr");
    await panneau.locator("[data-c3-plan-niveau]").selectOption({label:"RDC"});
    assert.deepEqual((await lignes.allInnerTexts()).map(l=>l.replace(/\s+/g," ").trim()),langue==="fr"
      ? ["SDP 38,00 m² 101, 102, 103 (50 %)","SU tertiaire 12,00 m² 103","Sans règle saisie 12,00 m² 104"]
      : ["SDP 38.00 m² 101, 102, 103 (50 %)","SU tertiaire 12.00 m² 103","No rule entered 12.00 m² 104"]);
    assert.match(await panneau.locator("[data-c3-plan-partages]").innerText(),langue==="fr"?/ne s’additionnent pas/:/do not add up/);
    // Valeur et unité, numéro et part : jamais coupés entre deux lignes.
    for (const insecable of [/38[.,]00\u00a0m²/,/103\u00a0\(50\u00a0%\)/]) assert.match(await lignes.first().textContent(),insecable);
    assert.ok(await panneau.locator("[data-c3-plan-table]").evaluate(e=>e.scrollWidth<=e.parentElement.clientWidth+1));
    assert.equal(await panneau.locator("[data-c3-plan-concorde]").getAttribute("data-c3-plan-concorde"),"true");
    await panneau.locator("[data-c3-plan-table]").evaluate(e=>e.scrollIntoView({block:"end"}));
    await page.screenshot({ path:`${OUT}/plan-${width}-${langue}.png` });
    await panneau.locator("[data-c3-plan-apercu]").screenshot({ path:`${OUT}/apercu-${width}-${langue}.png` });
    // Échelle trop grande : le motif est dit, la pose est fermée.
    await panneau.locator("[data-c3-plan-echelle]").selectOption("1");
    assert.equal(await panneau.locator("[data-c3-plan-refus]").getAttribute("data-c3-plan-refus"),"format");
    assert.ok(await panneau.locator("[data-c3-plan-poser]").isDisabled());
    await panneau.locator("[data-c3-plan-echelle]").selectOption("50");
    const obtenir = async quoi=>{
      const [d] = await Promise.all([page.waitForEvent("download"),panneau.locator(`[data-c3-plan-${quoi}]`).click()]);
      return readFileSync(await d.path());
    };
    const svg = (await obtenir("svg")).toString("utf8");
    assert.match(svg,/101 Séjour/);
    assert.match(svg,langue==="fr"?/Un local compté dans plusieurs catégories/:/A room counted in several categories/);
    assert.match(svg,langue==="fr"?/SDP · 38,00 m²/:/SDP · 38[.]00 m²/);
    const pdf = await obtenir("pdf");
    assert.equal(pdf.subarray(0,5).toString("latin1"),"%PDF-");
    await panneau.locator("[data-c3-plan-poser]").click();
    await panneau.locator("[data-c3-plan-posee]").waitFor();
    const feuilles = await page.evaluate(()=>Object.values(window.fadiPlanche.modele().annotations.feuilles));
    assert.equal(feuilles.length,1);
    assert.deepEqual([feuilles[0].fenetres[0].nature,feuilles[0].fenetres[0].echelle],["plan-surfaces",50]);
    await panneau.locator("[data-c3-plan-poser]").evaluate(e=>e.scrollIntoView({block:"center"}));
    await page.screenshot({ path:`${OUT}/posee-${width}-${langue}.png` });
    await panneau.locator("[data-c3-plan-ouvrir]").click();
    await panneau.waitFor({state:"detached"});
    const apercu = page.locator("[data-planche-feuille-apercu]");
    assert.match(decodeURIComponent(await apercu.getAttribute("src")),/101 Séjour/);
    await apercu.evaluate(e=>e.scrollIntoView({block:"center"}));
    await page.screenshot({ path:`${OUT}/feuille-${width}-${langue}.png` });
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
