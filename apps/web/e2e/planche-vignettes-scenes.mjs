/** F14.4 — scénario de la vraie Planche ; environnement local et base jetable. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chromium } from "playwright";
import { tsImport } from "tsx/esm/api";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const base=new URL(process.env.BASE_URL??"http://localhost:3001");
assert.ok(["localhost","127.0.0.1","[::1]"].includes(base.hostname),"Utiliser exclusivement une instance locale de recette.");
const {ajouterRectangle,modeleVide,modifierAnnotations}=await tsImport("../../../packages/sandbox-planche-model/src/index.ts",import.meta.url);
const NOMBRE=30;
/** Une Planche enregistrée avec trente scènes : ses vignettes ne sont pas dans le fichier. */
function fichier(nom) {
  const modele=modifierAnnotations(ajouterRectangle(modeleVide(),{x:0,y:0,z:0},{x:6,y:0,z:0},{x:0,y:4,z:0}).modele,a=>{
    for(let i=0;i<NOMBRE;i++) a.scenes[`${nom}${i}`]={id:`${nom}${i}`,nom:`Vue ${i+1}`,position:{x:12+i,y:-12,z:10},cible:{x:3,y:2,z:0},champDeVision:35,projection:"perspective"};
  }).modele;
  const enregistreA=new Date().toISOString();
  const brouillon=JSON.stringify({format:"sandbox-planche-brouillon/1",enregistreA,modele});
  return {name:`${nom}.planche`,mimeType:"application/json",buffer:Buffer.from(JSON.stringify({format:"fadi-planche/1",nom,exporteLe:enregistreA,
    empreinte:createHash("sha256").update(brouillon).digest("hex"),modele:brouillon}))};
}
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??undefined});
try {
  const page=await browser.newPage({viewport:{width:1300,height:900},locale:"fr-CH"});
  const erreurs=[];
  page.on("pageerror", e=>erreurs.push(e.message));
  await inscrireDansLaPage(page,`f144-${Date.now()}@example.com`,"recette-f144-locale-123",base.origin);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(new URL("/sandbox",base).href);
  await page.locator("[data-planche-vue] canvas").waitFor({ timeout:60000 });
  await page.waitForFunction(()=>!!window.fadiPlanche);
  await page.locator("[data-planche-panneau-icone='scenes']").click();
  const scenes=page.locator("[data-planche-scenes]");
  /** Les sections du panneau sont pliées à son ouverture. */
  const deplier=async nom=>{
    const section=scenes.locator(`[data-section-pliable='${nom}']`);
    await section.waitFor();
    if(!await section.evaluate(d=>d.open)) await section.locator("> summary").click();
  };
  await deplier("mes-scenes");
  await deplier("vues-standard");
  const vues=()=>page.evaluate(()=>Object.keys(window.fadiPlanche.modele().annotations?.scenes??{}));
  const image=id=>scenes.locator(`img[data-planche-scene-vignette='${id}']`);
  /** Une vignette n'est calculée qu'une fois sa ligne à l'écran. */
  const montrer=async id=>{await deplier("mes-scenes");await scenes.locator(`li[data-planche-scene='${id}']`).scrollIntoViewIfNeeded();};
  async function ajouter() {
    const avant=await vues();
    await scenes.locator("[data-planche-scene-ajouter]").click();
    await page.waitForFunction(n=>Object.keys(window.fadiPlanche.modele().annotations?.scenes??{}).length===n+1,avant.length);
    const id=(await vues()).find(x=>!avant.includes(x));
    assert.ok(id);
    await montrer(id);
    await image(id).waitFor();
    await page.waitForFunction(id=>document.querySelector(`img[data-planche-scene-vignette='${id}']`)?.naturalWidth===160,id);
    return id;
  }
  const a=await ajouter();
  await scenes.locator("[data-planche-vue-standard='iso']").last().click();
  const b=await ajouter();
  assert.notEqual(a,b);
  assert.equal(await scenes.locator("[data-planche-scene-vignette]").count(),2);
  await scenes.locator(`[data-planche-scene-choisir='${b}']`).click();
  const ancienneB=await image(b).getAttribute("src");
  await scenes.locator("[data-planche-scene-maj]").click();
  await montrer(b);
  await image(b).waitFor();
  await page.waitForFunction(([id,ancienne])=>{
    const img=document.querySelector(`img[data-planche-scene-vignette='${id}']`);
    return img?.naturalWidth===160&&img.src!==ancienne;
  },[b,ancienneB]);
  const imagesAvant=await Promise.all([a,b].map(id=>image(id).getAttribute("src")));
  const instant=()=>page.evaluate(()=>({
    modele:JSON.stringify(window.fadiPlanche.modele()),camera:window.fadiPlanche.camera(),pas:window.fadiPlanche.pas(),
  }));
  const avant=await instant();
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+M");
  await page.keyboard.press("Shift+V");
  await page.waitForFunction(([a,b,x,y])=>{
    const ra=document.querySelector(`img[data-planche-scene-vignette='${a}']`);
    const rb=document.querySelector(`img[data-planche-scene-vignette='${b}']`);
    return ra?.naturalWidth===160&&rb?.naturalWidth===160&&ra.src!==x&&rb.src!==y;
  },[a,b,...imagesAvant]);
  assert.deepEqual(await instant(),avant,"Recalcul des vignettes : aucun changement de caméra, modèle ou historique.");
  await page.setViewportSize({width:390,height:844});
  await scenes.getByRole("button",{name:"Grille des scènes",exact:true}).click();
  assert.equal(await scenes.locator("[data-planche-liste-scenes]").getAttribute("data-planche-scene-grille"),"oui");
  assert.equal(await scenes.locator("[data-planche-scene-vignette]").count(),2);

  // Trente scènes importées : rien n'est calculé panneau fermé, les seules lignes visibles à son ouverture, les autres au défilement.
  await page.setViewportSize({width:1300,height:900});
  const icone=page.locator("[data-planche-panneau-icone='scenes']");
  const images=()=>page.evaluate(()=>window.__vignettes);
  const calme=()=>page.evaluate(()=>new Promise(r=>{let n=60;const f=()=>--n?requestAnimationFrame(f):r();f();}));
  const importer=async nom=>{
    if(await scenes.isVisible()) await icone.click();
    await page.locator("[data-planche-natif-fichier]").setInputFiles(fichier(nom));
    await page.waitForFunction(([nom,n])=>Object.keys(window.fadiPlanche.modele().annotations?.scenes??{}).filter(x=>x.startsWith(nom)).length===n,[nom,NOMBRE]);
    await page.locator("[data-planche-brouillon][data-sauvegarde='enregistre'][data-serveur='enregistre']").waitFor({state:"attached"});
    await page.evaluate(()=>{window.__vignettes=0;});
  };
  const etat=()=>page.evaluate(()=>{const f=window.fadiPlanche,b=document.querySelector("[data-planche-brouillon]");
    return {modele:JSON.stringify(f.modele()),camera:f.camera(),pas:f.pas(),selection:f.selection(),sauvegarde:b.dataset.sauvegarde,serveur:b.dataset.serveur};});
  await page.evaluate(()=>{window.__vignettes=0;const u=URL.createObjectURL.bind(URL);URL.createObjectURL=o=>{if(o.type==="image/png")window.__vignettes++;return u(o);};});
  const lignes=scenes.locator("li[data-planche-scene]");
  const derniere=lignes.last();
  /** Toutes les lignes à l'écran ont leur vignette. */
  const visiblesPretes=()=>page.waitForFunction(()=>[...document.querySelectorAll("[data-planche-scene-vignette-attente]")].every(e=>{
    const r=e.getBoundingClientRect();
    return !e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  }));
  const parcourir=async()=>{
    for(let i=0;i<NOMBRE;i++) {await lignes.nth(i).scrollIntoViewIfNeeded();await image(await lignes.nth(i).getAttribute("data-planche-scene")).waitFor();}
  };
  await importer("premier");
  await calme();
  assert.equal(await images(),0,"Panneau fermé : aucune vignette calculée à l'import.");
  const repos=await etat();
  await icone.click();
  await scenes.locator("[data-planche-scene-vignette-attente]").first().waitFor({state:"attached"});
  await calme();
  assert.equal(await images(),0,"« Mes scènes » pliée : rien n'est calculé tant qu'on ne l'ouvre pas.");
  await deplier("mes-scenes");
  await montrer("premier0");
  await visiblesPretes();
  await calme();
  const premieres=await images();
  assert.ok(premieres>0&&premieres<NOMBRE,`Liste à l'écran : seules les lignes visibles sont calculées (${premieres} sur ${NOMBRE}).`);
  assert.equal(await scenes.locator("[data-planche-scene-vignette-attente]").count(),NOMBRE-premieres,"Les autres lignes montrent l'attente.");
  // Bouton de la souris tenu sur la vue : le calcul attend, puis reprend.
  const cadre=await page.locator("[data-planche-vue] canvas").first().boundingBox();
  await page.mouse.move(cadre.x+cadre.width/2,cadre.y+cadre.height/2);
  await page.mouse.down({button:"middle"});
  await derniere.scrollIntoViewIfNeeded();
  await calme();
  assert.equal(await images(),premieres,"Vue tenue par la personne : aucune capture.");
  await page.mouse.up({button:"middle"});
  await visiblesPretes();
  assert.ok(await image(`premier${NOMBRE-1}`).count(),"Défilement : la dernière ligne a sa vignette.");
  await parcourir();
  assert.equal(await images(),NOMBRE,"Une capture par scène, liste parcourue.");
  assert.equal(await scenes.locator("[data-planche-scene-vignette-attente]").count(),0);
  assert.deepEqual(await etat(),repos,"Calcul des vignettes : caméra, sélection, modèle, historique et enregistrement inchangés.");
  await icone.click();
  await icone.click();
  await calme();
  assert.equal(await images(),NOMBRE,"Rouvrir le panneau ne recalcule rien.");
  // Dessin modifié : les vignettes périmées sont retirées ; celles à l'écran se refont, les autres au défilement.
  await montrer("premier0");
  await page.evaluate(()=>{const f=window.fadiPlanche;f.choisir([Object.keys(f.modele().racine.faces)[0]]);});
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Delete");
  await page.waitForFunction(()=>Object.keys(window.fadiPlanche.modele().racine.faces).length===0);
  await page.waitForFunction(n=>document.querySelectorAll("[data-planche-scene-vignette-attente]").length===n,NOMBRE);
  await image("premier0").waitFor();
  await visiblesPretes();
  await calme();
  const refaites=await images()-NOMBRE;
  assert.ok(refaites>0&&refaites<NOMBRE,`Dessin modifié : seules les vignettes à l'écran sont refaites (${refaites}).`);
  await montrer(`premier${NOMBRE-1}`);
  await image(`premier${NOMBRE-1}`).waitFor();
  // Modifié panneau fermé : rien ne se calcule, et l'ancienne vignette n'est plus montrée à la réouverture.
  await icone.click();
  const fermees=await images();
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction(()=>Object.keys(window.fadiPlanche.modele().racine.faces).length===1);
  await calme();
  assert.equal(await images(),fermees,"Panneau fermé : un changement du dessin ne calcule rien.");
  await icone.click();
  await page.waitForFunction(n=>document.querySelectorAll("[data-planche-scene-vignette-attente]").length===n,NOMBRE);
  await montrer("premier0");
  await image("premier0").waitFor();
  // Choisir une scène ne change pas le dessin des autres.
  await montrer("premier1");
  await visiblesPretes();
  await calme();
  const gardees=await images();
  await scenes.locator("[data-planche-scene-choisir='premier1']").click();
  await calme();
  assert.equal(await images(),gardees,"Choisir une scène ne refait aucune vignette.");
  await importer("second");
  await icone.click();
  await montrer(`second${NOMBRE/2}`);
  await page.waitForFunction(()=>window.__vignettes>=1);
  await icone.click();
  const arret=await images();
  await calme();
  assert.ok(await images()<=arret+1&&await images()<NOMBRE,"Fermer le panneau arrête le calcul.");
  await icone.click();
  await montrer("second0");
  await visiblesPretes();
  assert.ok(await image("second0").count(),"Panneau rouvert : le calcul reprend.");
  assert.deepEqual(erreurs,[]);
  console.log("F14.4 : captures à la création, deux vignettes natives, raccourci Maj+V sans mutation, grille mobile ; trente scènes importées, seules les lignes visibles calculées, les autres au défilement, rien pendant un geste dans la vue, arrêt à la fermeture ; dessin modifié, vignettes périmées retirées et refaites à l'écran.");
} finally {await browser.close();}
