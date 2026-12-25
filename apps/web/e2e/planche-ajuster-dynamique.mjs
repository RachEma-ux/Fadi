/** F18.4 : visée native des deux faces, refus géométrique et curseur de la vue, dans une Planche sauvegardée. */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { mkdirSync,readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendreDansLaPage } from "./lib-attente.mjs";
const base=(process.env.BASE_URL??"http://localhost:3001").replace(/\/$/,"");
const out=process.env.OUT??"atelier-captures/planche-ajuster-dynamique";
const f=JSON.parse(readFileSync(new URL("./fixtures/planche-ajuster-dynamique.json",import.meta.url),"utf8"));
mkdirSync(out,{recursive:true});
const navigateur=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??undefined});
try{
  const ctx=await navigateur.newContext({viewport:{width:1920,height:960},locale:"fr-CH"});
  const p=await ctx.newPage(), erreurs=[];
  p.on("pageerror",e=>erreurs.push(e.message));
  await inscrireDansLaPage(p,`ajuster-dyn-${Date.now()}@example.com`,randomBytes(18).toString("hex")+"A9!",base);
  await p.waitForURL(/\/(accueil|projets)$/);
  const id="recette-ajuster-dynamique";
  const urlPlanche=`${base}/sandbox/planches/${id}`;
  const requetes=new Set();
  const ecriture=req=>req.method()==="PUT"&&req.url()===urlPlanche;
  let dernierEnvoi=0;
  p.on("request",req=>{if(ecriture(req)){requetes.add(req);dernierEnvoi=Date.now();}});
  p.on("requestfinished",req=>requetes.delete(req));
  p.on("requestfailed",req=>requetes.delete(req));
  const r=await ctx.request.put(urlPlanche,{data:{nom:"Ajuster F18.4",modele:f.modele,versionBase:0,operations:[]}});
  assert(r.ok(),`${r.status()} ${await r.text()}`);
  const initial=await r.json();
  assert.equal(initial.id,id);
  assert.equal(typeof initial.incarnation,"string");
  const garder=mod=>JSON.parse(JSON.stringify(mod));
  // Le corps de l'envoi part en Blob (illisible ici) : après chaque écriture acceptée, la Planche est relue sur le serveur.
  const attendreEnvoi=verifier=>p.waitForResponse(async rep=>{
    if(!ecriture(rep.request())||!rep.ok())return false;
    const lu=await ctx.request.get(urlPlanche);
    return lu.ok()&&verifier((await lu.json()).modele);
  });
  await p.exposeFunction("f18EnvoisPlancheEnVol",()=>requetes.size);
  // Règle des recettes Planche : recharger seulement après 1,5 s sans aucun PUT (aucun envoi en vol ni récent).
  await p.exposeFunction("f18PlancheAuRepos",()=>requetes.size===0&&Date.now()-dernierEnvoi>=1500);
  const accuse=async rep=>{
    assert(rep.ok(),`${rep.status()} ${await rep.text()}`);
    await rep.finished();
    const version=await rep.json();
    assert.equal(version.id,id);
    assert.equal(version.incarnation,initial.incarnation);
    return version;
  };
  await p.goto(`${base}/sandbox`);
  await p.waitForFunction(()=>!!window.fadiPlanche);
  await p.locator("[data-planche-menu-ouvrir]").click();await p.locator("[data-planche-menu-item='ouvrir']").click();
  await p.locator(`[data-planche-ouvrir-compte='${id}']`).click();
  await p.waitForFunction(s=>!!window.fadiPlanche?.modele().racine.occurrences[s],f.source);
  await p.locator("[data-planche-menu-ouvrir]").click();await p.locator('[data-planche-menu-item="extensions"]').click();
  await p.locator('[data-planche-extensions] [data-planche-extension-interrupteur="dynamiques"]').click();
  await p.keyboard.press("Escape");await p.keyboard.press("Escape");
  const vue=p.locator("[data-planche-vue]"), canevas=vue.locator("canvas").first();
  await p.locator('[data-planche-outil="zoom-etendu"]').first().click();
  await p.evaluate(id=>window.fadiPlanche.choisir([id]),f.source);
  const modele=()=>p.evaluate(()=>window.fadiPlanche.modele());
  const pas=n=>p.waitForFunction(n=>window.fadiPlanche.pas()===n,n);
  const viser=async coord=>{
    const bo=await canevas.boundingBox();
    const e=await p.evaluate(c=>window.fadiPlanche.versEcran(c),coord);
    assert(e&&bo&&e.x>=0&&e.y>=0&&e.x<bo.width&&e.y<bo.height,"Cible hors du cadre de la recette");
    const x=bo.x+e.x,y=bo.y+e.y;
    assert(await canevas.evaluate((canvas,{x,y})=>document.elementFromPoint(x,y)===canvas,{x,y}),"Cible interceptée par un panneau");
    await p.mouse.click(x,y);
  };
  await vue.focus();await p.keyboard.press("Control+Shift+Space");await p.keyboard.press("Shift+q");
  await p.locator("[data-planche-deux-temps-commande='ajuster-face-dynamique']").waitFor();
  await p.keyboard.press("a");
  const d=p.locator("[data-planche-ajuster-dynamique]");await d.waitFor();await d.locator("[data-ajustement-mode]").selectOption("entre");
  const avant=await modele();
  const secondeAttendue=d.getByText(/Désignez la face parallèle opposée|Pick the opposite parallel face/i);
  const refus=d.locator("[data-ajustement-refus]");
  await viser(f.premiere);await secondeAttendue.waitFor();
  assert.equal(await refus.count(),0,"La première face doit être acceptée");
  await viser(f.nonParallele);
  await refus.waitFor();
  assert.match(await refus.innerText(),/Les faces ne sont pas parallèles|The faces are not parallel/i);
  await pas(0);
  assert.deepEqual(await modele(),avant);
  console.log("F18.4 visée/refus : première face acceptée, non-parallélisme refusé sans mutation.");
  await d.locator("[data-ajustement-reprendre]").click();
  await viser(f.premiere);await secondeAttendue.waitFor();await viser(f.seconde);
  const cote=d.locator("[data-ajustement-largeur]");await cote.waitFor();
  assert.equal(Number(await cote.getAttribute("data-ajustement-largeur")),2);
  assert.deepEqual(await modele(),avant,"Prévisualisation sans mutation");
  await p.screenshot({path:`${out}/apercu.png`});
  await d.locator("[data-ajustement-valider]").click();await pas(1);
  const pose=await modele();
  const cle=pose.racine.occurrences[f.source].definition;
  assert.notEqual(cle,pose.racine.occurrences[f.temoin].definition);
  assert.deepEqual(pose.racine.occurrences[f.temoin],avant.racine.occurrences[f.temoin]);
  const curseur=p.locator("[data-planche-dynamique-curseurs-vue] [data-planche-dynamique-curseur='LenX']");
  const lenX=m=>Number(m?.definitions[cle]?.dynamique?.parametres.find(p=>p.nom==="LenX")?.valeur);
  await curseur.focus();
  const [repCurseur]=await Promise.all([attendreEnvoi(m=>lenX(m)===2.5),curseur.press("ArrowRight")]);
  await pas(2);
  assert.equal(lenX(await modele()),2.5);
  const sauvegardeCurseur=await accuse(repCurseur);
  // Aide technique : la valeur change sans touche ni pointeur. Elle vaut tout de suite, et quitter le curseur la garde.
  const [repAide]=await Promise.all([attendreEnvoi(m=>lenX(m)===3),curseur.evaluate(e=>{
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,String(Number(e.value)+1));
    e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));
  })]);
  await pas(3);
  await accuse(repAide);
  await vue.focus();
  assert.equal(lenX(await modele()),3,"Quitter le curseur garde la valeur posée");
  // Touche enfoncée puis Échap : l'aperçu est abandonné, sans pas d'historique.
  await curseur.focus();
  await p.keyboard.down("ArrowLeft");await p.keyboard.press("Escape");await p.keyboard.up("ArrowLeft");
  await pas(3);
  assert.equal(lenX(await modele()),3);
  await vue.focus();
  const [repRetour]=await Promise.all([attendreEnvoi(m=>lenX(m)===2.5),p.keyboard.press("Control+z")]);
  await pas(2);
  await accuse(repRetour);
  console.log("F18.4 curseur sans touche ni pointeur : valeur validée aussitôt, Échap abandonne, un seul pas à annuler.");
  await vue.focus();
  const attendu=garder(pose);
  const [repAnnulation]=await Promise.all([attendreEnvoi(m=>isDeepStrictEqual(m,attendu)),p.keyboard.press("Control+z")]);
  await pas(1);
  assert.deepEqual(await modele(),pose);
  const sauvegardeAnnulation=await accuse(repAnnulation);
  assert(sauvegardeAnnulation.version>sauvegardeCurseur.version,"L’annulation est une nouvelle version acquittée");
  console.log("F18.4 curseur/Annuler : 2,5 m puis retour exact à la pose en un pas.");

  // Les deux révisions ont été acquittées par des PUT distincts. Ne pas recharger un brouillon en cours de sauvegarde.
  await p.locator('[data-planche-brouillon][data-sauvegarde="enregistre"][data-serveur="enregistre"]').waitFor({state:"attached"});
  await attendreDansLaPage(p,async()=>await window.f18PlancheAuRepos());
  const lu=await ctx.request.get(urlPlanche);
  assert(lu.ok(),`${lu.status()} ${await lu.text()}`);
  const serveur=await lu.json();
  assert.equal(serveur.version,sauvegardeAnnulation.version);
  assert.equal(serveur.incarnation,initial.incarnation);
  assert.deepEqual(serveur.modele,attendu,"La version serveur acquittée contient précisément la pose restaurée");
  assert.equal(requetes.size,0,"Aucun PUT en vol avant la relecture");
  await p.reload();
  await p.waitForFunction(({occurrence,definition})=>window.fadiPlanche?.modele().racine.occurrences[occurrence]?.definition===definition,
    {occurrence:f.source,definition:cle});
  assert.deepEqual(garder(await modele()),attendu,"La Planche rechargée correspond à la pose acquittée");
  // Écarter aussi un succès qui ne relirait que le brouillon IndexedDB du premier contexte.
  const vierge=await navigateur.newContext({storageState:await ctx.storageState(),viewport:{width:1920,height:960},locale:"fr-CH"});
  try {
    const autre=await vierge.newPage();
    autre.on("pageerror",e=>erreurs.push(e.message));
    await autre.goto(`${base}/sandbox`);
    await autre.waitForFunction(()=>!!window.fadiPlanche);
    await autre.locator("[data-planche-menu-ouvrir]").click();
    await autre.locator("[data-planche-menu-item='ouvrir']").click();
    const [relecture]=await Promise.all([
      autre.waitForResponse(rep=>rep.url()===urlPlanche&&rep.request().method()==="GET"&&rep.ok()),
      autre.locator(`[data-planche-ouvrir-compte='${id}']`).click(),
    ]);
    const compte=await relecture.json();
    assert.equal(compte.incarnation,serveur.incarnation);
    assert.equal(compte.version,serveur.version);
    assert.deepEqual(compte.modele,attendu);
    await autre.waitForFunction(({occurrence,definition})=>window.fadiPlanche?.modele().racine.occurrences[occurrence]?.definition===definition,
      {occurrence:f.source,definition:cle});
    assert.deepEqual(garder(await autre.evaluate(()=>window.fadiPlanche.modele())),attendu,"Relecture réelle dans un autre contexte sans brouillon");
  } finally {await vierge.close();}
  assert.deepEqual(erreurs,[]);
  console.log(`F18.4 relecture : même pose et même occurrence sœur après reload et lecture serveur sans brouillon, version serveur ${serveur.version} acquittée et repos vérifié.`);
}finally{await navigateur.close();}
