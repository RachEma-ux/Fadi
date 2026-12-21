/** F20.4 : affectations dans Scripts et même macro au clavier, recherche, Favoris, barre et Récentes. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { attendreDansLaPage } from "./lib-attente.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
const base = new URL(process.env.BASE_URL ?? "http://localhost:3001");
assert.ok(["localhost","127.0.0.1","[::1]"].includes(base.hostname),"Instance locale jetable requise.");
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
try {
  const page=await browser.newPage({viewport:{width:1440,height:940},locale:"fr-CH"});
  const erreurs=[];page.on("pageerror",e=>erreurs.push(e.message));
  await inscrireDansLaPage(page,`macro-${randomUUID()}@example.com`,"recette-macro-locale-123",base.origin);
  await page.waitForURL(/\/(accueil|projets)$/);
  const prefs=new URL("/sandbox/preferences",base).href;
  const scripts=[{id:"avance",nom:"Avancer",code:"planche.deplacer(planche.selection(), [2,0,0]);"},
    {id:"refus",nom:"Refuser au second geste",code:"planche.deplacer(planche.selection(), [2,0,0]); try { planche.deplacer([], [1,0,0]); } catch {}"}];
  const seed=await page.request.put(prefs,{headers:{origin:base.origin},data:{profil:"standard",barrePersonnelle:[],
    favoris:["commande:macro-1"],regroupements:[{id:"macros-recette",nom:"Macros recette",entrees:["commande:macro-1"]}],extensions:{scripts:true},scripts}});
  assert.ok(seed.ok(),await seed.text());
  await page.goto(new URL("/sandbox",base).href);
  await page.waitForFunction(()=>!!window.fadiPlanche);
  const scriptsPanel=async()=>{
    if(!(await page.locator("[data-planche-scripts]").isVisible()))await page.locator('[data-planche-panneau-icone="scripts"]').click();
    await page.locator("[data-planche-scripts]").waitFor();
  };
  await scriptsPanel();
  const ouvrirMacros=async()=>{
    const details=page.locator("[data-planche-macros]");
    if(!(await details.getAttribute("open"))) {
      if(!(await details.evaluate(el=>el.open)))await details.locator("summary").click();
    }
  };
  await ouvrirMacros();
  await page.locator('[data-planche-macro-script="1"]').selectOption("avance");
  await page.locator('[data-planche-macro-script="2"]').selectOption("refus");
  // E-16 : waitForFunction(async …) n'attend pas (une promesse est toujours vraie) ; attente réelle des préférences.
  await attendreDansLaPage(page, async url=>{
    const r=await fetch(url);if(!r.ok)return false;const p=await r.json();
    return p.scripts.some(s=>s.id==="avance"&&s.macros?.includes(1))&&p.scripts.some(s=>s.id==="refus"&&s.macros?.includes(2));
  },prefs);
  const issue=page.locator("[data-planche-scripts-issue]");
  await page.locator("[data-planche-scripts-code]").fill("planche.grouper(planche.boite([0,0,0],1,1,1),'A'); planche.grouper(planche.boite([9,0,0],1,1,1),'B');");
  await page.locator('[data-planche-commande="executer-script"]').click();
  await page.locator('[data-planche-scripts-issue="modifie"]').waitFor();
  const lire=()=>page.evaluate(()=>({pas:window.fadiPlanche.pas(),modele:window.fadiPlanche.modele()}));
  const choisir=id=>page.evaluate(i=>window.fadiPlanche.choisir([i]),id);
  const init=await lire(), [a,b]=Object.keys(init.modele.racine.occurrences);
  assert.equal(Object.keys(init.modele.racine.occurrences).length,2);
  const vue=page.locator("[data-planche-vue]");
  let mo=init;
  const lancement=async(id,action)=>{
    await choisir(id);
    await action();
    await page.waitForFunction(p=>window.fadiPlanche.pas()===p+1,mo.pas);
    const nouveau=await lire();
    assert.equal(nouveau.modele.racine.occurrences[id].transformation[3],mo.modele.racine.occurrences[id].transformation[3]+2);
    mo=nouveau;
  };
  await lancement(a,async()=>{await vue.focus();await page.keyboard.press("Control+Shift+Space");await page.keyboard.press("Shift+l");await page.keyboard.press("1");});
  await lancement(b,async()=>{
    // La recherche du menu Outils indexe les commandes natives ; la palette Maj+S ne les liste pas.
    await page.locator("[data-planche-recherche]").click();
    await page.locator("[data-outils-recherche]").fill("Avancer");
    const resultat = page.locator('[data-outils-commande="macro-1"]');
    await resultat.waitFor();
    assert.match(await resultat.innerText(), /Avancer/);
    await resultat.click();
  });
  await lancement(a,async()=>{
    await page.locator("[data-planche-plus]").click();
    await page.locator('[data-planche-grille-section="favoris"] [data-planche-commande="macro-1"]').click();
  });
  await lancement(b,async()=>{
    await page.locator("[data-planche-recherche]").click();
    const afficher = page.locator('[data-outils-afficher="groupe:macros-recette"]');
    await afficher.waitFor();
    if ((await afficher.getAttribute("aria-checked")) !== "true") await afficher.click();
    assert.equal(await afficher.getAttribute("aria-checked"), "true");
    await page.keyboard.press("Escape");
    await page.locator('[data-barre-outils="groupe:macros-recette"] [data-barre-outils-entree="commande:macro-1"]').click();
  });
  await lancement(a,async()=>{
    await page.locator("[data-planche-recherche]").click();
    const bouton=page.locator('[data-outils-recente="commande:macro-1"]');
    if(!(await bouton.isVisible()))await page.locator('[data-outils-famille="recentes"]').click();
    await bouton.click();
  });
  await scriptsPanel();
  await ouvrirMacros();
  await page.locator('[data-planche-macro-lancer="2"]').click();
  await page.locator('[data-planche-scripts-issue="erreur"]').waitFor();
  assert.deepEqual(await lire(),mo);
  await vue.focus();await page.keyboard.press("Control+z");
  await page.waitForFunction(p=>window.fadiPlanche.pas()===p-1,mo.pas);
  const annule=await lire();assert.equal(annule.modele.racine.occurrences[a].transformation[3],mo.modele.racine.occurrences[a].transformation[3]-2);
  await page.reload();
  await page.waitForFunction(()=>!!window.fadiPlanche);
  await scriptsPanel();
  await ouvrirMacros();
  assert.equal(await page.locator('[data-planche-macro-script="1"]').inputValue(),"avance");
  assert.equal(await page.locator('[data-planche-macro-script="2"]').inputValue(),"refus");
  assert.equal(await page.locator('[data-planche-macro-lancer="9"]').isDisabled(),true);
  assert.deepEqual(erreurs,[]);
  console.log("✓ F20.4 : même commande native aux cinq accès, deux sélections, rollback étape 2, Annuler et persistance");
}finally{await browser.close();}
