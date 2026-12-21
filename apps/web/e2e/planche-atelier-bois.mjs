/** F08.7/8 : perçage hors trame refusé, cercle SVG, quatre vues à la même échelle et PDF A4. Base jetable uniquement. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import pg from "pg";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE=(process.env.BASE_URL??"http://localhost:3001").replace(/\/$/,"");
const local=x=>["localhost","127.0.0.1","[::1]"].includes(new URL(x).hostname);
if(!process.env.DATABASE_URL||!local(BASE)||!local(process.env.DATABASE_URL)||process.env.FADI_BOIS_BASE_JETABLE!=="1")throw new Error("Base jetable locale requise.");
const prefix=`recette-atelier-bois-${randomUUID().slice(0,12)}`, nom=prefix+".csv", email=prefix+"@example.com";
const mat=prefix+"-mat", ref=prefix+"-taq";
const sql=new pg.Client({connectionString:process.env.DATABASE_URL});
let browser;
try{
  await sql.connect();
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  console.log("Chromium",browser.version());
  const c=await browser.newContext({locale:"fr-CH",viewport:{width:1600,height:1000}});
  const p=await c.newPage(); p.setDefaultTimeout(25000);
  await inscrireDansLaPage(p,email,randomUUID(),BASE);
  await p.waitForURL(/\/(accueil|projets)$/);
  await sql.query("UPDATE users SET platform_role = 'admin', totp_enabled_at = now() WHERE email = $1",[email]);
  await sql.query("UPDATE sessions SET mfa_verified_at = now() + interval '1 second' WHERE user_id = (SELECT id FROM users WHERE email = $1)",[email]);
  const csv=["identifiant;version;nom;source;genre;reference;epaisseur",
    `${mat};1;Panneau de recette;Archive synthétique;matiere-panneau;M-01;0,019`,
    `${ref};1;Taquet de recette;Archive synthétique;quincaillerie;Q-01;`].join("\n");
  assert.equal((await c.request.post(BASE+"/admin/addons/bibliotheque/bois/catalogue",{data:{nom,contenu:Buffer.from(csv).toString("base64")}})).status(),201);
  await p.goto(BASE+"/sandbox");
  await p.locator("[data-planche-vue] canvas").waitFor({timeout:60000});
  await p.waitForFunction(()=>!!window.fadiPlanche);
  const vue=p.locator("[data-planche-vue]");
  const porte=async (famille,id,touche)=>{
    await vue.focus();
    await p.keyboard.press("Control+Shift+Space");
    await p.keyboard.press(famille);
    await p.locator(`[data-planche-deux-temps-commande='${id}']`).waitFor();
    await p.keyboard.press(touche);
  };
  const cliquer=async x=>{const e=await pointVisiblePlanche(p,x);await p.mouse.click(e.x,e.y);};
  await porte("Shift+B","outil:panneau","1");
  await p.waitForFunction(()=>window.fadiPlanche.outil()==="panneau");
  await p.keyboard.type("0,019");
  await p.keyboard.press("Enter");
  await p.waitForFunction(()=>window.fadiPlanche.etatOutil()?.epaisseur===0.019);
  await cliquer({x:0,y:0,z:0});await cliquer({x:0.8,y:0,z:0});await cliquer({x:0.8,y:0.6,z:0});
  await p.waitForFunction(()=>Object.values(window.fadiPlanche.modele().definitions).some(d=>d.panneau));
  await porte("Shift+B","outil:quincaillerie-percages","7");
  await p.waitForFunction(()=>window.fadiPlanche.outil()==="quincaillerie-percages");
  const barre=p.locator("[data-planche-percages-bois]");
  await barre.locator("[data-planche-percages-reference]").selectOption(`${ref}@1`);
  await barre.locator("[data-planche-percages-champ='pas']").fill("48 mm");
  await barre.locator("[data-planche-percages-champ='origineX']").fill("0,07 m");
  await barre.locator("[data-planche-percages-champ='origineY']").fill("0,08 m");
  await barre.locator("[data-planche-percages-lignes]").fill("0,09; 0,08; 4 mm; 10 mm");
  const b=await p.evaluate(()=>window.fadiPlanche.emprise());
  assert.ok(b);
  await cliquer({x:(b.min.x+b.max.x)/2,y:(b.min.y+b.max.y)/2,z:b.max.z});
  await p.waitForFunction(()=>!!window.fadiPlanche.etatOutil()?.cible);
  const pas=await p.evaluate(()=>window.fadiPlanche.pas());
  await barre.locator("[data-planche-percages-confirmer]").click();
  assert.equal(await p.evaluate(()=>window.fadiPlanche.pas()),pas);
  await barre.locator("[data-planche-percages-lignes]").fill("0,07; 0,08; 4 mm; 10 mm\n0,118; 0,08; 4 mm; 10 mm");
  await barre.locator("[data-planche-percages-confirmer]").click();
  await p.waitForFunction(()=>!!window.fadiPlanche.etatOutil()?.dernier);
  assert.equal(await p.evaluate(()=>window.fadiPlanche.pas()),pas+1);
  const [svg]=await Promise.all([p.waitForEvent("download"),barre.locator("[data-planche-percages-svg]").click()]);
  const contenu=await readFile(await svg.path(),"utf8");
  assert.equal((contenu.match(/<circle /g)??[]).length,2);
  assert.match(contenu,/r="2"/);
  const materiaux=p.locator("[data-planche-panneau='materiaux']");
  await p.locator("[data-planche-panneau-icone='materiaux']").click();
  await materiaux.locator("[data-planche-materiau-nom]").fill("Matière atelier de recette");
  await materiaux.locator("[data-planche-materiau-creer]").click();
  const materiau=await(await p.waitForFunction(()=>Object.values(window.fadiPlanche.modele().annotations?.materiaux??{}).find(x=>x.nom==="Matière atelier de recette")?.id)).jsonValue();
  await p.locator("[data-planche-panneau-icone='materiaux']").click();
  await porte("Shift+B","outil:caisson","3");
  const caisson=p.locator("[data-planche-caisson-barre]");
  // Le champ d'épaisseur du fond n'apparaît qu'une fois le fond choisi (barre du caisson, F08.3).
  await caisson.locator("[data-planche-caisson-fond]").selectOption("rapporte");
  for(const [k,v] of Object.entries({largeur:"0.8 m",hauteur:"0.8 m",profondeur:"0.6 m",epaisseur:"19 mm",fondEpaisseur:"6 mm",colonnes:"1",rangees:"1"}))await caisson.locator(`[data-planche-caisson-champ="${k}"]`).fill(v);
  await caisson.locator("[data-planche-caisson-matiere]").selectOption(materiau);
  await caisson.locator("[data-planche-caisson-catalogue]").selectOption(`${mat}@1`);
  await cliquer({x:1.1,y:0,z:0});
  await p.waitForFunction(()=>!!window.fadiPlanche.etatOutil()?.origine);
  await caisson.locator("[data-planche-caisson-confirmer]").click();
  await p.waitForFunction(()=>Object.values(window.fadiPlanche.modele().definitions).some(d=>d.donnees?.bois?.format==="caisson/1"));
  await porte("Shift+S","plan-atelier-bois","j");
  const feuille=await(await p.waitForFunction(()=>{
    const x=Object.values(window.fadiPlanche.modele().annotations?.feuilles??{}).find(f=>f.fenetres.some(v=>v.atelierBois));
    return x?.fenetres.map(v=>({vue:v.atelierBois?.vue,echelle:v.echelle}));
  })).jsonValue();
  assert.deepEqual(feuille.map(x=>x.vue),["face","cote","dessus","coupe"]);
  assert.equal(new Set(feuille.map(x=>x.echelle)).size,1);
  await p.evaluate(()=>window.fadiPlanche.choisir([]));
  const [pdf]=await Promise.all([p.waitForEvent("download"),porte("Shift+S","liste-commande-bois","Shift+J")]);
  assert.equal(pdf.suggestedFilename(),"liste-commande-bois.pdf");
  const octets=await readFile(await pdf.path());
  assert.match(octets.subarray(0,12).toString("ascii"),/^%PDF/);
  console.log("F08.7/8 : trame refusée puis trous natifs, SVG analytique, feuille quatre vues et commande PDF.");
}finally{
  if(browser)await browser.close();
  await sql.query("DELETE FROM sandbox_catalogue_bois WHERE id = ANY($1::text[])",[[mat,ref]]).catch(()=>{});
  await sql.query("DELETE FROM sandbox_bibliotheque_fichiers WHERE nom = $1",[nom]).catch(()=>{});
  await sql.end();
}
