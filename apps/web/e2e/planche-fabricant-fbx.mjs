/** F15.7 : vrai panneau, vrai Worker d’import et vrai ufbx WASM ; jeu de données synthétique. */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const base=(process.env.BASE_URL??"http://localhost:3001").replace(/\/$/,"");
const id="recette-fabricant-fbx";
const temoin=fileURLToPath(new URL("./fixtures/planche-fbx-synthetique.fbx",import.meta.url));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??undefined});
try{
  const contexte=await browser.newContext({viewport:{width:1440,height:920},locale:"fr-CH"});
  const page=await contexte.newPage(), erreurs=[], wasm=[];
  page.on("pageerror",e=>erreurs.push(e.message));
  contexte.on("request",r=>{if(/fadi-fbx[^/]*\.wasm(?:\?|$)/.test(r.url()))wasm.push(r.url());});
  await inscrireDansLaPage(page,`fabricant-fbx-${Date.now()}@example.com`,randomBytes(14).toString("hex")+"Z1!",base);
  await page.waitForURL(/\/(accueil|projets)$/);
  const modele={racine:{sommets:{},aretes:{},faces:{},courbes:{},occurrences:{}},definitions:{},prochainId:1};
  const put=await contexte.request.put(`${base}/sandbox/planches/${id}`,{data:{nom:"FBX témoin",modele,versionBase:0,operations:[]}});
  assert.equal(put.status(),200,await put.text());
  await page.goto(`${base}/sandbox`);
  await page.waitForFunction(()=>!!window.fadiPlanche);
  await page.locator("[data-planche-menu-ouvrir]").click();await page.locator("[data-planche-menu-item='ouvrir']").click();
  await page.locator(`[data-planche-ouvrir-compte='${id}']`).or(page.locator(`[data-planche-ouvrir='${id}']`)).first().click();
  // La Planche ouverte doit être la courante avant le choix du fichier : un changement de Planche annule la lecture.
  await page.waitForFunction(()=>document.querySelector("[data-planche-menu-ouvrir]")?.getAttribute("data-planche-nom")==="FBX témoin");
  assert.equal(wasm.length,0,"Aucune compilation ni requête FBX à l’ouverture");
  const entree=page.locator("[data-planche-import-fabricant-entree]");
  const panneau=page.locator("[data-planche-fabricant]");
  const pas=await page.evaluate(()=>window.fadiPlanche.pas());
  await entree.setInputFiles(temoin);
  await panneau.locator('[data-planche-fabricant-lu]').filter({hasText:/FBX/}).waitFor();
  assert.equal(await panneau.getAttribute("data-planche-fabricant"),"3");
  assert.equal(await panneau.locator("[data-planche-fabricant-unite]").inputValue(),"0.01");
  assert.ok(await panneau.locator('[data-planche-fabricant-axe="y"]').isChecked());
  assert.equal(await panneau.locator("[data-planche-fabricant-matieres]").textContent(),"1");
  await panneau.getByText(/Les textures ne sont pas importées/).waitFor();
  assert.ok(wasm.length>=1,"Le lecteur WASM est chargé seulement sur choix du FBX");
  assert.equal(await page.evaluate(()=>window.fadiPlanche.pas()),pas);
  await panneau.locator('[data-planche-commande="importer-fabricant"]').click();
  await page.waitForFunction(n=>window.fadiPlanche.pas()===n+1,pas);
  const quantites=await page.evaluate(()=>{
    const m=window.fadiPlanche.modele(), o=Object.values(m.racine.occurrences);
    return {occ:o.length,defs:new Set(o.map(x=>x.definition)).size,format:Object.values(m.annotations?.correspondances??{})[0]?.format};
  });
  assert.deepEqual(quantites,{occ:3,defs:2,format:"fbx"});
  await entree.setInputFiles({name:"invalide.fbx",mimeType:"application/octet-stream",buffer:Buffer.from("FBX non conforme")});
  await panneau.getByText(/FBX illisible|Aucun maillage triangulable/).waitFor();
  assert.equal(await page.evaluate(()=>window.fadiPlanche.pas()),pas+1);
  assert.deepEqual(erreurs,[]);
  console.log("F15.7 : module à la demande, fiche sans pose, deux occurrences rigides et un groupe, fichier invalide refusé.");
}finally{await browser.close();}
