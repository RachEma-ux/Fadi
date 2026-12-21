/** F22.4 — recettes du vrai patron de Planche et de ses deux exports. */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const base=(process.env.BASE_URL??"http://localhost:3001").replace(/\/$/,"");
const out=process.env.OUT??"atelier-captures/planche-patron-complet";
const f=JSON.parse(readFileSync(new URL("./fixtures/planche-patron-complet.json",import.meta.url),"utf8"));
mkdirSync(out,{recursive:true});
const navigateur=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??undefined});
try{
  const contexte=await navigateur.newContext({viewport:{width:1440,height:1000},locale:"fr-CH",acceptDownloads:true});
  const page=await contexte.newPage(), erreurs=[];
  page.on("pageerror",e=>erreurs.push(e.message));
  await inscrireDansLaPage(page,`patron-complet-${Date.now()}@example.com`,randomBytes(18).toString("hex")+"A9!",base);
  await page.waitForURL(/\/(accueil|projets)$/);
  const id="recette-patron-complet";
  const r=await contexte.request.put(`${base}/sandbox/planches/${id}`,{data:{nom:"Patron de collage",modele:f.modele,versionBase:0,operations:[]}});
  assert(r.ok(),`${r.status()}: ${await r.text()}`);
  await page.goto(`${base}/sandbox`);
  await page.waitForFunction(()=>!!window.fadiPlanche);
  await page.locator("[data-planche-menu-ouvrir]").click();
  await page.locator("[data-planche-menu-item='ouvrir']").click();
  await page.locator(`[data-planche-ouvrir-compte='${id}']`).click();
  await page.waitForFunction(s=>!!window.fadiPlanche?.modele().racine.occurrences[s],f.source);
  await page.locator("[data-planche-menu-ouvrir]").click();
  await page.locator('[data-planche-menu-item="extensions"]').click();
  await page.locator('[data-planche-extensions] [data-planche-extension-interrupteur="fabrication"]').click();
  await page.keyboard.press("Escape");await page.keyboard.press("Escape");
  const vue=page.locator("[data-planche-vue]");
  const choisir=ids=>page.evaluate(ids=>window.fadiPlanche.choisir(ids),ids);
  const modele=()=>page.evaluate(()=>window.fadiPlanche.modele());
  const pas=n=>page.waitForFunction(n=>window.fadiPlanche.pas()===n,n);
  const commande=async (t,id)=>{
    await vue.focus(); await page.keyboard.press("Control+Shift+Space"); await page.keyboard.press("Shift+I");
    await page.locator(`[data-planche-deux-temps-commande='${id}']`).waitFor();
    await page.keyboard.press(t);
  };
  await choisir([f.source]);await commande("d","deplier");
  const palette=page.locator("[data-planche-deplier]");
  await palette.locator("[data-planche-deplier-depart]").selectOption(f.depart);
  await palette.locator("[data-planche-deplier-poser]").click();await pas(1);
  const pose=await modele();
  const natif=Object.values(pose.racine.occurrences).find(o=>pose.definitions[o.definition]?.donnees?.fabrication?.edition?.format===1);
  assert(natif,"Patron éditable absent");
  const panneau=page.locator("[data-patron-complet]");
  await panneau.waitFor();
  const separer = panneau.locator('[data-patron-commande="separer-patron"]');
  assert.equal(await separer.locator('svg[data-picto="tabler:page-break"]').count(), 1);
  await separer.click();await pas(2);
  assert.equal(await panneau.locator("[data-patron-repere='1']").count(),2);
  await page.locator("[data-planche-loupe-bouton]").click();
  const listeOutils = page.locator("[data-planche-outils-liste]");
  await listeOutils.waitFor();
  const groupeObjets = listeOutils.locator('[data-outils-groupe="groupe"]');
  const boutonGroupe = groupeObjets.locator('[data-outils-famille="groupe"]');
  if (await boutonGroupe.getAttribute("aria-expanded") !== "true") await boutonGroupe.click();
  const editer = groupeObjets.locator('[data-outils-commande="editer-languette"]');
  await editer.waitFor();
  assert.equal(await listeOutils.locator('[data-outils-commande="editer-languette"]').count(), 1);
  assert.equal(await editer.locator('svg[data-picto="tabler:sticker-2"]').count(), 1);
  assert.match(await editer.locator("kbd").innerText(), /Maj\+I/);
  await editer.click();
  await page.waitForFunction(() => document.activeElement?.hasAttribute("data-patron-forme"));
  await pas(2);
  await panneau.locator("[data-patron-forme]").selectOption("triangle");
  await panneau.locator("[data-patron-largeur]").fill("0");
  assert(await panneau.locator("[data-patron-appliquer]").isDisabled(),"Une largeur nulle ne doit pas s'appliquer.");
  await pas(2);
  await panneau.locator("[data-patron-largeur]").fill("10");
  await panneau.locator("[data-patron-appliquer]").click();await pas(3);
  assert.equal(await panneau.locator("[data-patron-languette]").count(),1);
  await page.screenshot({path:`${out}/patron-colle.png`});
  const avec=await modele();
  const donnees=avec.definitions[natif.definition].donnees.fabrication;
  assert.equal(donnees.plis.length,1);assert.equal(donnees.edition.languettes[0].largeur,.01);
  assert.deepEqual(avec.definitions[pose.racine.occurrences[f.source].definition],pose.definitions[pose.racine.occurrences[f.source].definition]);
  for(const format of ["svg","dxf"]){
    await choisir([natif.id]);await commande("Shift+g","exporter-gabarit");
    const d=page.locator("[data-planche-exporter-gabarit]");
    await d.locator(`[data-planche-gabarit-format='${format}']`).click();
    const [telechargement]=await Promise.all([page.waitForEvent("download"),d.locator("[data-planche-gabarit-exporter]").click()]);
    await telechargement.saveAs(`${out}/collage.${format}`);
    const texte=readFileSync(`${out}/collage.${format}`,"utf8");
    if(format==="svg"){
      assert.match(texte,/data-classe="pli"[^>]+stroke-dasharray/);
      assert.equal((texte.match(/<text[^>]+>1<\/text>/g)??[]).length,2);
    }else{
      const lignes=texte.replace(/\r/g,"").split("\n");
      const paires=lignes.flatMap((code,i)=>i%2===0?[[code,lignes[i+1]]]:[]);
      assert.equal(paires.filter(([c,v])=>c==="8"&&v==="REPERE_COLLAGE").length,2);
      assert.equal(paires.filter(([c,v])=>c==="8"&&v==="PLI").length,1);
    }
  }
  await vue.focus();await page.keyboard.press("Control+z");await pas(2);
  const sans=await modele();
  assert.equal(sans.definitions[natif.definition].donnees.fabrication.edition.languettes.length,0);
  await choisir([natif.id]);
  const reunir = panneau.locator('[data-patron-commande="reunir-patron"]');
  // E-16 : le bouton contextuel se rend après la sélection ; attendre son picto avant de le compter (intermittent 19.12, 20.12).
  await reunir.locator('svg[data-picto="tabler:arrows-join-2"]').first().waitFor({ state: "attached", timeout: 15000 });
  assert.equal(await reunir.locator('svg[data-picto="tabler:arrows-join-2"]').count(), 1);
  const raccourci = (await reunir.getAttribute("title"))?.match(/Maj\+I, (Maj\+)?([A-Z])\)$/);
  assert(raccourci, "Le raccourci par familles de Réunir doit figurer sur le bouton contextuel.");
  await commande(raccourci[1] ? `Shift+${raccourci[2]}` : raccourci[2].toLowerCase(), "reunir-patron");
  await pas(3);
  assert.equal(await panneau.locator("[data-patron-repere]").count(),0);
  assert.deepEqual(erreurs,[]);
  console.log("Patron complet : numéro double, languette mesurée, refus du zéro, SVG/DXF, annulation en un pas et réunion.");
}finally{await navigateur.close();}
