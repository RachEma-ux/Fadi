/** F05.3 : geste tactile natif, décision partagée explicite, spécialisation et annulation en un pas. */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendreSynchroAuRepos } from "./lib-synchro-planche.mjs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const c = () => ({ sommets:{},aretes:{},faces:{},courbes:{},occurrences:{} });
const transform = (x) => [1,0,0,x, 0,1,0,0, 0,0,1,0, 0,0,0,1];
const modele = { prochainId:10, racine:{...c(), occurrences:{
  o1:{id:"o1",definition:"d1",nom:"À ranger",transformation:transform(2)},
  o2:{id:"o2",definition:"d2",nom:"Témoin",transformation:transform(10)},
  o3:{id:"o3",definition:"d2",nom:"Arrivée",transformation:transform(20)},
}},definitions:{d1:{id:"d1",nom:"Pièce",genre:"groupe",contenu:c()},d2:{id:"d2",nom:"Composant",genre:"composant",contenu:c()}} };

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  const contexte=await browser.newContext({ viewport:{width:414,height:860}, locale:"fr-CH",hasTouch:true,isMobile:true });
  const page=await contexte.newPage();
  const erreurs=[];
  page.on("pageerror", (e)=>erreurs.push(e.message));
  await inscrireDansLaPage(page,`f05-rangement-${Date.now()}@example.com`,`f05-${randomBytes(12).toString("hex")}`,base);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${base}/sandbox`);
  await page.waitForFunction(()=>!!window.fadiPlanche);
  // Planche au repos avant de semer : sinon son propre enregistrement (dessin vide) écrase la graine (E-16, 22.12).
  await attendreSynchroAuRepos(page, { envoiAccepte: true });
  await page.evaluate((g)=>new Promise((reussir,refuser)=>{
    const r=indexedDB.open("fadi-local");
    r.onerror=()=>refuser(r.error);
    r.onsuccess=()=>{
      const tx=r.result.transaction("keyValue","readwrite");
      tx.objectStore("keyValue").put({key:"sandbox-planche-brouillon",value:JSON.stringify({format:"sandbox-planche-brouillon/1",modele:g}),updatedAt:new Date().toISOString()});
      tx.oncomplete=()=>{r.result.close();reussir(null);}; tx.onerror=()=>refuser(tx.error);
    };
  }),modele);
  await page.reload();
  await page.waitForFunction(()=>!!window.fadiPlanche?.modele().racine.occurrences.o3);
  await page.locator("[data-planche-panneau-icone='navigateur']").click();
  const source=page.locator("[data-planche-navigateur-objet='o1'] [data-planche-rangement-tactile]");
  const cible=page.locator("[data-planche-navigateur-objet='o3']");
  await source.waitFor();
  const placer=async (l)=>{ const b=await l.boundingBox();assert.ok(b);return {x:b.x+b.width*.5,y:b.y+b.height*.5,id:1}; };
  const debut=await placer(source);
  const cdp=await contexte.newCDPSession(page);
  const touch=(type, touchPoints=[])=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints});
  const avant=await page.evaluate(()=>window.fadiPlanche.pas());
  await touch("touchStart",[debut]);
  await touch("touchMove",[{...debut,x:debut.x+17}]);
  await touch("touchEnd");
  assert.equal(await page.locator("[data-planche-rangement-partage]").count(),0);
  assert.equal(await page.evaluate(()=>window.fadiPlanche.pas()),avant);
  await touch("touchStart",[debut]);
  await page.locator("[data-planche-rangement-tactile-actif]").waitFor();
  // L'état actif peut décaler la liste : viser la cible là où elle est maintenant.
  const finActive=await placer(cible);
  await touch("touchMove",[finActive]); await touch("touchEnd");
  const choix=page.locator("[data-planche-rangement-partage]");
  await choix.waitFor();
  assert.equal(await page.evaluate(()=>window.fadiPlanche.pas()),avant);
  await choix.locator("[data-planche-rangement-mode='unique']").click();
  await page.waitForFunction(()=>{
    const m=window.fadiPlanche.modele(), targ=m.racine.occurrences.o3;
    return !m.racine.occurrences.o1 && !!m.definitions[targ.definition].contenu.occurrences.o1;
  });
  const p=await page.evaluate(()=>{const m=window.fadiPlanche.modele();return {pas:window.fadiPlanche.pas(),m};});
  assert.equal(p.pas,avant+1);
  assert.deepEqual(p.m.definitions[p.m.racine.occurrences.o2.definition].contenu.occurrences,{});
  assert.equal(p.m.definitions[p.m.racine.occurrences.o3.definition].contenu.occurrences.o1.transformation[3],-18);
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction(()=>!!window.fadiPlanche.modele().racine.occurrences.o1);
  assert.deepEqual(erreurs,[]);
  console.log("F05.3 : appui long, refus du mouvement prématuré, choix privé et annulation vérifiés.");
} finally { await browser.close(); }
