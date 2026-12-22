/** F10.C2.3 : perspective native sans échelle et composants en blocs, sans changer la caméra ni les primitives DXF. */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/,"");
const OUT = process.env.OUT ?? "atelier-captures/planche-sorties-vectorielles-f10";
mkdirSync(OUT,{recursive:true});
const f=JSON.parse(readFileSync(new URL("./fixtures/planche-fiches-objets.json",import.meta.url),"utf8"));
const a=f.modele.racine.occurrences[f.banquette];
const b={ ...a,id:f.console,transformation:a.transformation.map((n,i)=>i===3?n+3:n) };
f.modele.racine.occurrences={ [a.id]:a,[b.id]:b };
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??undefined});
try {
  const ctx=await sectionsOuvertes(browser.newContext({viewport:{width:1440,height:900},locale:"fr-CH",acceptDownloads:true}));
  const page=await ctx.newPage();
  page.setDefaultTimeout(30000);
  const erreurs=[];page.on("pageerror",e=>erreurs.push(e.message));
  await inscrireDansLaPage(page,`sorties-f10-${Date.now()}@example.com`,"planche-sorties-f10-123",BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  // La Sandbox ouvre le brouillon de ce navigateur : la fixture est une autre Planche du compte, ouverte par la liste.
  const r=await ctx.request.put(`${BASE}/sandbox/planches/recette-sorties-f10`,{data:{nom:"Recette sorties F10",modele:f.modele,versionBase:0,operations:[]}});
  assert(r.ok(),`fixture : ${r.status()} ${await r.text()}`);
  await page.goto(`${BASE}/sandbox`);
  await page.waitForFunction(()=>Boolean(window.fadiPlanche));
  await page.locator("[data-planche-menu-ouvrir]").click();
  await page.locator("[data-planche-menu-item='ouvrir']").click();
  await page.locator("[data-planche-ouvrir-compte='recette-sorties-f10']").click();
  await page.waitForFunction(id=>Boolean(window.fadiPlanche?.modele().racine.occurrences[id]),a.id);
  const vue=page.locator("[data-planche-vue]");
  const contenu=async(action)=>{
    const [dl]=await Promise.all([page.waitForEvent("download"),action()]);
    return { nom:dl.suggestedFilename(),texte:readFileSync(await dl.path(),"utf8") };
  };
  // Activer le mode réellement utilisé par la caméra du canevas.
  await page.locator("[data-planche-panneau-icone='scenes']").click();
  const scenes=page.locator("[data-planche-panneau='scenes']");
  await scenes.locator("input[name='planche-projection']:not([data-planche-projection-parallele])").check();
  await page.waitForFunction(()=>window.fadiPlanche.projectionRendue()==="PerspectiveCamera");
  await vue.focus();await page.keyboard.press("Control+F7");
  const cible=page.locator("[data-planche-plan]");
  await cible.locator("[data-planche-plan-option='source']").selectOption("perspective");
  assert(await cible.locator("[data-planche-plan-option='echelle']").isDisabled());
  assert(await cible.locator("[data-planche-plan-option='coupe']").isDisabled());
  await cible.locator("[data-planche-plan-apercu='dessin']").waitFor();
  const camera=await page.evaluate(()=>window.fadiPlanche.camera());
  const svg=await contenu(()=>cible.locator("[data-planche-commande='exporter-plan-svg']").click());
  assert.match(svg.nom,/-perspective\.svg$/);
  assert.match(svg.texte,/data-fadi-echelle="aucune"/);
  assert.match(svg.texte,/<line /);
  assert(!svg.texte.includes("<image"));
  assert.deepEqual(await page.evaluate(()=>window.fadiPlanche.camera()),camera);
  await vue.focus();await page.keyboard.press("Control+Alt+Shift+Digit2");
  await page.locator("[data-planche-feuilles]").locator("[data-planche-commande='ajouter-fenetre']").first().click();
  await page.waitForFunction(()=>Object.values(window.fadiPlanche.modele().annotations.feuilles)[0]?.fenetres.length===1);
  await vue.focus();await page.keyboard.press("Control+Shift+Space");await page.keyboard.press("Shift+D");
  const dxf=page.locator("[data-planche-dxf]");
  const option=dxf.locator("[data-planche-dxf-blocs]");
  const lancer=()=>dxf.locator("[data-planche-commande='exporter-dxf']").click();
  assert(!(await option.isChecked()),"export classique par défaut");
  const ancien=await contenu(lancer);
  assert(!/\nINSERT\n/.test(ancien.texte));
  await option.check();
  const blocs=await contenu(lancer);
  assert(blocs.texte.includes("$INSUNITS\n70\n4"));
  assert.equal((blocs.texte.match(/\nINSERT\n/g)??[]).length,2);
  assert.match((await dxf.locator("[data-planche-dxf-rapport-blocs]").textContent())??"",/2/);
  await option.uncheck();
  assert.equal((await contenu(lancer)).texte,ancien.texte);
  assert.deepEqual(erreurs,[]);
  await page.screenshot({path:`${OUT}/sorties.png`});
  console.log("Sorties F10 : perspective SVG sans échelle et deux insertions DXF, export classique inchangé.");
} finally { await browser.close(); }
