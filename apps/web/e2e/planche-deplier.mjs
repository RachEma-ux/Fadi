import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE=(process.env.BASE_URL??"http://localhost:3001").replace(/\/$/,"");
const OUT=process.env.OUT??"atelier-captures/planche-deplier";
mkdirSync(OUT,{recursive:true});
const f=JSON.parse(readFileSync(new URL("./fixtures/planche-deplier.json",import.meta.url),"utf8"));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??undefined});
try{
  const ctx=await browser.newContext({viewport:{width:1440,height:1000},locale:"fr-CH",acceptDownloads:true});
  const p=await ctx.newPage(), erreurs=[];
  p.on("pageerror",e=>erreurs.push(e.message));
  await inscrireDansLaPage(p, `patron-${Date.now()}@example.com`, randomBytes(18).toString("hex") + "A9!", BASE);
  await p.waitForURL(/\/(accueil|projets)$/);
  const id="recette-deplier";
  const r=await ctx.request.put(`${BASE}/sandbox/planches/${id}`,{data:{nom:"Patron facetté",modele:f.modele,versionBase:0,operations:[]}});
  assert(r.ok(),`Fixture : ${r.status()} ${await r.text()}`);
  await p.goto(`${BASE}/sandbox`);
  await p.waitForFunction(()=>!!window.fadiPlanche);
  await p.locator("[data-planche-menu-ouvrir]").click();
  await p.locator("[data-planche-menu-item='ouvrir']").click();
  await p.locator(`[data-planche-ouvrir-compte='${id}']`).click();
  await p.waitForFunction((s)=>!!window.fadiPlanche?.modele().racine.occurrences[s],f.source);
  await p.locator("[data-planche-menu-ouvrir]").click();
  await p.locator('[data-planche-menu-item="extensions"]').click();
  const activer=p.locator('[data-planche-extensions] [data-planche-extension-interrupteur="fabrication"]');
  await activer.click();
  await p.keyboard.press("Escape");await p.keyboard.press("Escape");
  const vue=p.locator("[data-planche-vue]");
  const choisir=ids=>p.evaluate(ids=>window.fadiPlanche.choisir(ids),ids);
  const modele=()=>p.evaluate(()=>window.fadiPlanche.modele());
  const commande=async (t)=>{
    await vue.focus();
    await p.keyboard.press("Control+Shift+Space");await p.keyboard.press("Shift+I");
    await p.locator(`[data-planche-deux-temps-commande='${t==="d"?"deplier":"exporter-gabarit"}']`).waitFor();
    await p.keyboard.press(t);
  };
  const initial=await modele();
  await choisir([f.faceNue]);await commande("d");
  const erreur=p.getByText("Sélectionnez un seul groupe ou composant composé de faces.",{exact:true});
  await erreur.first().waitFor();
  assert.deepEqual(await modele(),initial);
  await choisir([f.source]);await commande("d");
  const palette=p.locator("[data-planche-deplier]"), bouton=palette.locator("[data-planche-deplier-poser]");
  await palette.waitFor();
  assert(await bouton.isDisabled(),"Aucune pose sans face de départ");
  await palette.locator("[data-planche-deplier-depart]").selectOption(f.depart);
  const a=palette.locator("[data-planche-deplier-apercu]");await a.waitFor();
  assert.equal(await a.getAttribute("data-ilots"),"2");
  assert.equal(await a.getAttribute("data-plis"),"5");
  await p.waitForFunction(()=> (window.fadiPlanche?.apercuConge()?.bleu??0)>0 && (window.fadiPlanche?.apercuConge()?.rouge??0)>0);
  assert.deepEqual(await modele(),initial);
  await p.screenshot({path:`${OUT}/1-apercu.png`});
  await bouton.click();
  await p.waitForFunction(()=>window.fadiPlanche.pas()===1);
  const pose=await modele();
  const patron=Object.values(pose.racine.occurrences).find(o=>pose.definitions[o.definition]?.donnees?.fabrication?.patron===true);
  assert(patron,"Patron natif absent");
  const source=initial.racine.occurrences[f.source];
  assert.deepEqual(pose.racine.occurrences[f.source],source);
  assert.deepEqual(pose.definitions[source.definition],initial.definitions[source.definition]);
  assert.equal(pose.definitions[patron.definition].donnees.fabrication.plis.length,5);
  for(const format of ["svg","dxf"]){
    await choisir([patron.id]);await commande("Shift+g");
    const dlg=p.locator("[data-planche-exporter-gabarit]");
    await dlg.locator(`[data-planche-gabarit-format='${format}']`).click();
    if(format==="svg")assert(await dlg.locator("[data-planche-gabarit-defonceuse]").isDisabled());
    const [d]=await Promise.all([p.waitForEvent("download"),dlg.locator("[data-planche-gabarit-exporter]").click()]);
    await d.saveAs(`${OUT}/patron.${format}`);
    const texte=readFileSync(`${OUT}/patron.${format}`,"utf8");
    if(format==="svg"){
      const plis=texte.match(/data-classe="pli"[\s\S]*?<\/g>/)?.[0];
      assert(plis?.includes("stroke-dasharray"));
      assert.equal([...plis.matchAll(/<path /g)].length,5);
      assert(!plis.includes(" Z"));
      assert(texte.includes('data-classe="exterieure"'));
    }else{
      // Lecture par paires code / valeur : un découpage sur « \n0\n » se trompe quand une valeur vaut 0 (cote z).
      const l=texte.replace(/\r/g,"").split("\n").map((x)=>x.trim());
      const entites=[];
      for(let i=0;i+1<l.length;i+=2){if(l[i]==="0")entites.push([l[i+1]]);else entites.at(-1)?.push(`${l[i]}=${l[i+1]}`);}
      const plis=entites.filter(e=>e[0]==="LINE"&&e.includes("8=PLI")).map(e=>e.join("\n"));
      assert.equal(plis.length,5);
      assert(plis.every(e=>e.includes("6=FADI_TIRETS")));
    }
  }
  await vue.focus();await p.keyboard.press("Control+z");
  await p.waitForFunction(()=>window.fadiPlanche.pas()===0);
  assert.deepEqual(await modele(),initial);
  assert.deepEqual(erreurs,[]);
  console.log("Déplier : refus d’une face nue, 7 facettes / 2 îlots, 5 plis SVG et DXF distincts, source intacte, un seul Annuler.");
}finally{await browser.close();}
