/** Exécute les seules assertions F07.4 avec données synthétiques servies par l’API locale. */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { ajouterCourbeControlee, ajouterNiveau, modifierSolFini, modeleVide, poserDalle, v3 } from "@parcours/sandbox-planche-model";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { avecPaquetLivré } from "./planche-escaliers-v2-raccord.mjs";
import { verifierFormesEscalierNatif } from "./planche-escaliers-f074.mjs";
import { teteExtension } from "./lib-extensions-liste.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const base=(process.env.BASE_URL??"http://127.0.0.1:3001").replace(/\/$/,"");
assert(new Set(["localhost","127.0.0.1","[::1]"]).has(new URL(base).hostname));
const ok=r=>{assert(r.ok,JSON.stringify(r));return r;};
const bas=ok(ajouterNiveau(modeleVide(),{nom:"RDC",altitude:0,hauteur:2.85}));
const haut=ok(ajouterNiveau(bas.modele,{nom:"R+1",altitude:2.85,hauteur:3}));
const fini=ok(modifierSolFini(ok(modifierSolFini(haut.modele,bas.id,.08)).modele,haut.id,.08)).modele;
const dalle=ok(poserDalle(fini,[v3(0,0,0),v3(6,0,0),v3(6,4,0),v3(0,4,0)],[],{epaisseur:.22,usage:"plancher",decalage:0},fini.annotations.niveaux[haut.id]));
const trace=ajouterCourbeControlee(dalle.modele,{type:"bezier",fermee:false,ancres:[{point:v3(.55,1.25,.08)},{point:v3(2.4,1.4,.08)},{point:v3(3.5,2.2,.08)}]},48);
const courbe=Object.keys(trace.modele.racine.courbes)[0];
assert(courbe);
const browser=interceptionStable(await chromium.launch({executablePath:process.env.CHROMIUM_PATH??undefined, args:["--renderer-process-limit=1"]}));
try{
  const ctx=await browser.newContext({viewport:{width:1160,height:790},locale:"fr-CH",acceptDownloads:true});
  const page=await ctx.newPage(), erreurs=[];
  page.on("pageerror",e=>{erreurs.push(e.message);console.log("PAGEERROR",e.message);});
  page.on("requestfailed",r=>console.log("REQ_FAILED",new URL(r.url()).pathname,r.failure()?.errorText));
  page.setDefaultTimeout(18000);
  await inscrireDansLaPage(page,`f074-${Date.now()}@example.com`,"planche-f074-ci-123",base);
  await page.waitForURL(/\/(accueil|projets)$/);
  const ecrit=await ctx.request.put(`${base}/sandbox/planches/recette-f074`,{data:{nom:"Escaliers F07.4 (fixture)",modele:trace.modele,versionBase:0,operations:[]}});
  assert(ecrit.ok(),`fixture rejetée : ${ecrit.status()}`);
  console.log("Fixture synthétique chargée par l’API.");
  await page.goto(`${base}/sandbox`);
  await page.waitForFunction(()=>Boolean(window.fadiPlanche),null,{timeout:45000}).catch(async e=>{
    console.log("DEBUT SANDBOX",JSON.stringify(await page.evaluate(()=>({route:location.pathname,texte:document.body.innerText.slice(0,650),canvas:document.querySelectorAll("canvas").length}))));
    throw e;
  });
  console.log("Planche affichée.");
  await page.locator("[data-planche-menu-ouvrir]").click();
  await page.locator("[data-planche-menu-item='ouvrir']").click();
  await page.locator("[data-planche-ouvrir-compte='recette-f074']").click();
  await page.waitForFunction(id=>Boolean(window.fadiPlanche?.modele().racine.courbes[id]),courbe,{timeout:30000});
  console.log("Dalle et tracé relus sur la Planche.");
  await avecPaquetLivré(base,page,async()=>{
    console.log("Paquet officiel vérifié par l’API.");
    await page.reload();
    await page.locator("[data-planche-vue] canvas").first().waitFor({timeout:60000});
    await page.locator("[data-planche-recherche]").first().click();
    const tete=await teteExtension(page,"escaliers");
    if((await tete.getAttribute("aria-expanded"))!=="true")await tete.click();
    await page.locator('[data-outils-commande="extension:escaliers:ouvrir-panneau"]').click();
    console.log("Carte Escaliers ouverte.");
    await verifierFormesEscalierNatif({page,traceFixture:courbe});
  });
  assert.deepEqual(erreurs,[]);
  console.log("✓ F07.4 : vraie API, panneau natif, aucune erreur de page.");
}finally{await browser.close();}
