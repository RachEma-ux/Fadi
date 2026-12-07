/** F08.5/6 : pose d’une façade sur l’objet caisson, puis linéaire et coupe de niche sur données jetables. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import pg from "pg";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE=(process.env.BASE_URL??"http://localhost:3001").replace(/\/$/,"");
const local=x=>["localhost","127.0.0.1","[::1]"].includes(new URL(x).hostname);
if(!process.env.DATABASE_URL||!local(BASE)||!local(process.env.DATABASE_URL)||process.env.FADI_BOIS_BASE_JETABLE!=="1"){
  throw new Error("Cette recette exige l’application et une base jetable sur loopback.");
}
const cle=`recette-agencement-${randomUUID().slice(0,10)}`, nom=cle+".csv", email=cle+"@example.com";
const refs=["mat","largeur","profil"].map(s=>cle+"-"+s);
const sql=new pg.Client({connectionString:process.env.DATABASE_URL});
let browser;
try{
  await sql.connect();
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  console.log("Chromium",browser.version());
  const ctx=await browser.newContext({locale:"fr-CH",viewport:{width:1620,height:1050}});
  const page=await ctx.newPage(); page.setDefaultTimeout(25000);
  const erreurs=[];page.on("pageerror",e=>erreurs.push(e.message));
  await inscrireDansLaPage(page,email,randomUUID(),BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await sql.query("UPDATE users SET platform_role = 'admin', totp_enabled_at = now() WHERE email = $1",[email]);
  await sql.query("UPDATE sessions SET mfa_verified_at = now() + interval '1 second' WHERE user_id = (SELECT id FROM users WHERE email = $1)",[email]);
  const csv=["identifiant;version;nom;source;genre;reference;largeur;profondeur;epaisseur",
    `${refs[0]};1;Panneau de recette;Archive de vérification;matiere-panneau;M-01;;;0,019`,
    `${refs[1]};1;Largeur de recette;Archive de vérification;largeur-caisson;L-01;0,48;;`,
    `${refs[2]};1;Profil de recette;Archive de vérification;profil-facade;P-01;0,04;0,02;`].join("\n");
  const importation=await ctx.request.post(BASE+"/admin/addons/bibliotheque/bois/catalogue",{data:{nom,contenu:Buffer.from(csv).toString("base64")}});
  assert.equal(importation.status(),201,await importation.text());
  await page.goto(BASE+"/sandbox");
  await page.locator("[data-planche-vue] canvas").waitFor({timeout:60000});
  await page.waitForFunction(()=>!!window.fadiPlanche);
  const vue=page.locator("[data-planche-vue]");
  await page.locator("[data-planche-panneau-icone='materiaux']").click();
  const panel=page.locator("[data-planche-panneau='materiaux']");
  await panel.locator("[data-planche-materiau-nom]").fill("Panneau d’agencement de recette");
  await panel.locator("[data-planche-materiau-creer]").click();
  const mat=await (await page.waitForFunction(()=>Object.values(window.fadiPlanche.modele().annotations?.materiaux??{}).find(x=>x.nom==="Panneau d’agencement de recette")?.id)).jsonValue();
  await page.locator("[data-planche-panneau-icone='materiaux']").click();
  const basculer=async(id,touche)=>{
    await vue.focus();
    await page.keyboard.press("Control+Shift+Space");
    await page.keyboard.press("Shift+B");
    await page.locator(`[data-planche-deux-temps-commande='outil:${id}']`).waitFor();
    await page.keyboard.press(touche);
    await page.waitForFunction(id=>window.fadiPlanche.outil()===id,id);
  };
  const cliquer=async p=>{const q=await pointVisiblePlanche(page,p); await page.mouse.click(q.x,q.y);};
  const remplir=async(barre, prefixe, valeurs)=>{
    for(const [k,v] of Object.entries(valeurs))await barre.locator(`[data-planche-${prefixe}-champ="${k}"]`).fill(v);
  };
  const edition=async(id)=>{
    const tool=page.locator(`[data-planche-agencement-barre="${id}"]`);
    await tool.locator("select").filter({has:page.locator(`option[value="${mat}"]`)}).selectOption(mat);
    await tool.locator("[data-planche-agencement-choix='profil']").selectOption(`${id==="lineaire-niche"?refs[0]:refs[2]}@1`);
    return tool;
  };
  await basculer("caisson","3");
  const caisse=page.locator("[data-planche-caisson-barre]");
  // Le champ d'épaisseur du fond n'apparaît qu'une fois le fond choisi (barre du caisson, F08.3).
  await caisse.locator("[data-planche-caisson-fond]").selectOption("rapporte");
  await remplir(caisse,"caisson",{largeur:"0.8 m",hauteur:"0.8 m",profondeur:"0.6 m",epaisseur:"19 mm",fondEpaisseur:"6 mm",colonnes:"1",rangees:"1"});
  await caisse.locator("[data-planche-caisson-matiere]").selectOption(mat);
  await caisse.locator("[data-planche-caisson-catalogue]").selectOption(`${refs[0]}@1`);
  await cliquer({x:0,y:0,z:0});
  await page.waitForFunction(()=>!!window.fadiPlanche.etatOutil()?.origine);
  await caisse.locator("[data-planche-caisson-confirmer]").click();
  const origine=await (await page.waitForFunction(()=>{
    const m=window.fadiPlanche.modele();
    const o=Object.values(m.racine.occurrences).find(o=>m.definitions[o.definition]?.donnees?.bois?.format==="caisson/1");
    return o?{id:o.id,M:o.transformation}:null;
  })).jsonValue();
  await basculer("facades-tiroirs","5");
  const face=await edition("facades-tiroirs");
  await remplir(face,"agencement",{epaisseur:"19 mm",rows:"1",cols:"1;1",gauche:"3 mm",droite:"3 mm",bas:"4 mm",haut:"4 mm",horizontal:"2 mm",vertical:"2 mm"});
  const T=origine.M;
  for(const [x,z] of [[0.009,0.36],[0.79,0.36],[0.42,0.79],[0.42,0.009]]){
    await cliquer({x:T[0]*x+T[2]*z+T[3],y:T[4]*x+T[6]*z+T[7],z:T[8]*x+T[10]*z+T[11]});
    if(await page.evaluate(()=>!!window.fadiPlanche.etatOutil()?.facade))break;
  }
  await page.waitForFunction(()=>!!window.fadiPlanche.etatOutil()?.facade);
  const avant=await page.evaluate(()=>window.fadiPlanche.pas());
  await face.locator("[data-planche-agencement-confirmer]").click();
  await page.waitForFunction(()=>Object.values(window.fadiPlanche.modele().definitions).some(d=>d.donnees?.bois?.format==="facades/1"));
  assert.equal(await page.evaluate(()=>window.fadiPlanche.pas()),avant+1);
  await basculer("lineaire-niche","6");
  const ligne=await edition("lineaire-niche");
  await remplir(ligne,"agencement",{epaisseur:"19 mm",hauteur:"0.8 m",profondeur:"0.6 m",fond:"6 mm",rows:"1",cols:"1",jeu:"2 cm",seuilFileur:"1 cm",epaisseurFileur:"2 cm"});
  await ligne.locator("[data-planche-agencement-option='niche']").check();
  await remplir(ligne,"agencement",{largeurArriere:"1.06 m",deport:"0.07 m",profondeurNiche:"0.6 m"});
  await ligne.locator("[data-planche-agencement-option='plateau']").check();
  await remplir(ligne,"agencement",{profondeurPlateau:"0.65 m",epaisseurPlateau:"3 cm"});
  await ligne.locator("textarea").fill("0.2; 0.13; 0.4; 0.35");
  await cliquer({x:0,y:-1.3,z:0});
  await cliquer({x:1.2,y:-1.3,z:0});
  await page.waitForFunction(()=>!!window.fadiPlanche.etatOutil()?.b);
  const avantL=await page.evaluate(()=>window.fadiPlanche.pas());
  await ligne.locator("[data-planche-agencement-confirmer]").click();
  await page.waitForFunction(()=>Object.values(window.fadiPlanche.modele().definitions).some(d=>d.donnees?.bois?.format==="lineaire/1"));
  const pose=await page.evaluate(()=>{
    const m=window.fadiPlanche.modele();
    const d=Object.values(m.definitions).find(x=>x.donnees?.bois?.format==="lineaire/1");
    const plateau=Object.values(d.contenu.occurrences).map(o=>m.definitions[o.definition]).find(d=>d.nom==="Plan de travail");
    return { pas:window.fadiPlanche.pas(), modules:d.donnees.bois.modules.length, trous:Object.values(plateau.contenu.faces).reduce((n,f)=>n+f.trous.length,0) };
  });
  assert.deepEqual(pose,{pas:avantL+1,modules:2,trous:2});
  assert.deepEqual(erreurs,[]);
  console.log("F08.5/6 : façade confirmée en un pas, deux modules natifs, réservations sur les deux faces du plateau.");
}finally{
  if(browser)await browser.close();
  await sql.query("DELETE FROM sandbox_catalogue_bois WHERE id = ANY($1::text[])",[refs]).catch(()=>{});
  await sql.query("DELETE FROM sandbox_bibliotheque_fichiers WHERE nom = $1",[nom]).catch(()=>{});
  await sql.end();
}
