import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-dispersion-variation";
mkdirSync(OUT,{recursive:true});
const f=JSON.parse(readFileSync(new URL("./fixtures/planche-variation-hasard.json",import.meta.url),"utf8"));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??undefined});
const bits=(poses)=> {
  const a=poses.flatMap((o)=>o.transformation);
  const b=Buffer.alloc(a.length*8);
  a.forEach((v,i)=>b.writeDoubleBE(v,i*8));
  return b.toString("hex");
};
async function jouer(suffixe, complet) {
  const ctx=await browser.newContext({viewport:{width:1440,height:1300},locale:"fr-CH"});
  try {
    const p=await ctx.newPage(), erreurs=[];
    p.on("pageerror",e=>erreurs.push(e.message));
    await inscrireDansLaPage(p,`variation-${Date.now()}-${suffixe}@example.com`,"variation-planche-123",BASE);
    await p.waitForURL(/\/(accueil|projets)$/);
    const r=await ctx.request.put(`${BASE}/sandbox/planches/recette-variation`,{data:{nom:"Recette variation déterministe",modele:f.modele,versionBase:0,operations:[]}});
    assert(r.ok(),`Fixture : ${r.status()} ${await r.text()}`);
    await p.goto(`${BASE}/sandbox`);
    await p.waitForFunction(()=>Boolean(window.fadiPlanche));
    await p.locator("[data-planche-menu-ouvrir]").click();
    await p.locator("[data-planche-menu-item='ouvrir']").click();
    await p.locator("[data-planche-ouvrir-compte='recette-variation']").click();
    await p.waitForFunction((id)=>Boolean(window.fadiPlanche?.modele().racine.occurrences[id]),f.id);
    // Disperser et Varier appartiennent à l'extension « Composants dynamiques », inactive par défaut.
    await p.locator("[data-planche-menu-ouvrir]").click();
    await p.locator('[data-planche-menu-item="extensions"]').click();
    await p.locator('[data-planche-extensions] [data-planche-extension-interrupteur="dynamiques"]').click();
    await p.locator('[data-planche-extensions] [data-planche-extension-interrupteur="dynamiques"][aria-checked="true"]').waitFor();
    await p.keyboard.press("Escape");
    await p.keyboard.press("Escape");
    const modele=()=>p.evaluate(()=>window.fadiPlanche.modele());
    const boite=(k)=>p.locator(`[data-varier-${k}]`);
    const champ=(k)=>p.locator(`[data-varier-champ='${k}']`);
    const choisir=(ids)=>p.evaluate((a)=>window.fadiPlanche.choisir(a),ids);
    const commande=async(k)=> {
      await p.locator("[data-planche-vue]").focus();
      await p.keyboard.press("Control+Shift+Space"); await p.keyboard.press("Shift+Q"); await p.keyboard.press(k);
      await p.locator("[data-planche-variation]").waitFor();
    };
    const avant=await modele();
    await choisir([f.face]);
    await commande("i");
    await boite("graine").fill("témoin stable");
    // Aucun réglage pré-rempli (revue F2 #877) : sans saisie, l'aperçu est refusé ; la transformation neutre est un choix explicite.
    await boite("source").selectOption(f.definition);
    await champ("quantite").fill("4");
    await boite("apercu").click();
    assert.match(await p.getByRole("alert").textContent(),/./);
    assert.equal(await champ("e0").inputValue(),"");
    await boite("neutre").click();
    assert.equal(await champ("e0").inputValue(),"1");
    await boite("source").selectOption(f.definition);
    await champ("quantite").fill("4"); await champ("r0").fill("-25"); await champ("r1").fill("25");
    if(complet) {
      await champ("ecart").fill("100");
      await boite("apercu").click();
      assert.match(await p.getByRole("alert").textContent(),/Écart non réalisable/);
      assert.deepEqual(await modele(),avant);
      await champ("ecart").fill("0");
    }
    await boite("apercu").click();
    await boite("resultat").waitFor();
    assert.deepEqual(await modele(),avant);
    if(complet) {
      await choisir([]);
      await boite("resultat").waitFor({state:"detached"});
      assert(await boite("appliquer").isDisabled());
      await choisir([f.face]);
      await boite("apercu").click();
      await boite("resultat").waitFor();
    }
    await boite("appliquer").click();
    const apres=await modele();
    const poses=Object.values(apres.racine.occurrences).filter((o)=>o.id!==f.id);
    assert.equal(poses.length,4);
    assert(poses.every((x)=>x.definition===f.definition));
    assert.equal(await p.evaluate(()=>window.fadiPlanche.pas()),1);
    if(complet) {
      await choisir(poses.map((o)=>o.id));
      await commande("v");
      await boite("graine").fill("autre graine");
      await boite("neutre").click();
      await champ("dx").fill("1"); await champ("retirer").fill("25");
      await boite("apercu").click();
      assert.match(await boite("resultat").textContent(),/3 objets .*1 à retirer/);
      assert.deepEqual(await modele(),apres);
      await boite("appliquer").click();
      assert.equal(Object.keys((await modele()).racine.occurrences).length,4);
      assert.equal(await p.evaluate(()=>window.fadiPlanche.pas()),2);
      await p.locator("[data-planche-vue]").focus();
      await p.keyboard.press("Control+z");
      await p.waitForFunction(()=>window.fadiPlanche.pas()===1);
      assert.deepEqual(await modele(),apres);
      await p.screenshot({path:`${OUT}/variation.png`});
    }
    assert.deepEqual(erreurs,[]);
    return bits(poses);
  } finally {await ctx.close();}
}
try { assert.equal(await jouer("a",true),await jouer("b",false)); console.log("Disperser et Varier : même graine, mêmes poses bit à bit sur deux comptes ; refus, annulation et aperçu contrôlés."); }
finally {await browser.close();}
