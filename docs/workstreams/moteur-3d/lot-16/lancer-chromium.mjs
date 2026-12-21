/** Lot 16 : collecte opt-in sur Chromium et une instance Fadi locale jetable. */
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { arch, cpus, platform, release, totalmem } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { installerCapteurs } from "./capteurs-navigateur.mjs";
import { resumeSerie } from "./statistiques.mjs";
import { corpusParDefaut, creerCompte, importerAtelier, ouvrirAtelier, ouvrirPlanche, peuplerPlanche, viserAtelier, viserPlanche } from "./parcours-navigateurs.mjs";

const base = new URL(process.env.BASE_URL ?? "http://127.0.0.1:3001");
assert.ok(["127.0.0.1","localhost","[::1]"].includes(base.hostname),"Instance locale jetable uniquement");
assert.ok(["http:","https:"].includes(base.protocol) && !base.username && !base.password && base.pathname === "/");
assert.equal(process.env.CE16_INSTANCE_JETABLE,"oui","Ce scénario crée des comptes et projets synthétiques");
const sha="185fcbd8f464d3888b594a711d4ffdcaf51511da";
const echantillons=Number(process.env.CE16_REPETITIONS??3);
assert.ok(Number.isInteger(echantillons)&&echantillons>=2&&echantillons<=12);
const hoteFiltre=process.env.CE16_HOTE;
assert.ok(!hoteFiltre||["atelier","planche"].includes(hoteFiltre));
const racine = resolve(process.env.FADI_SOURCE??process.cwd());
const git = spawnSync("git",["rev-parse","HEAD"],{cwd:racine,encoding:"utf8"});
const tete = git.status===0 ? git.stdout.trim() : null;
assert.ok(!tete||tete===sha,"Le lot 16 se mesure d'abord sur la base convenue, sans le lot 03");
assert.ok(tete===sha||process.env.CE16_SHA_DECLARE===sha,"Fournir le SHA explicite si l'archive est dépourvue de Git");
if(tete){
 const delta=spawnSync("git",["diff","--quiet","HEAD","--","apps","packages"],{cwd:racine});
 assert.equal(delta.status,0,"Conserver le code des produits à la base ; seuls des outils documentaires sont ajoutés");
}
const sourceP118=await readFile(resolve(racine,"apps/api/src/data/examples/p118-exemple-complet.json"));
const shaP118=createHash("sha256").update(sourceP118).digest("hex");
assert.equal(shaP118,"86c5b8859bf30a5a3bee0b0b1e0c21d553ea0841b4c15cb370a60138eb211cc5","La fixture P.118 doit correspondre à la base");
const gpu = process.env.CE16_GPU==="oui";
const webgpu = process.env.CE16_WEBGPU==="oui";
const req = createRequire(resolve(racine,"apps/web/package.json"));
const {chromium} = req("playwright");
const {inscrireDansLaPage} = await import(pathToFileURL(resolve(racine,"apps/web/e2e/lib-inscription.mjs")).href);
const dest = resolve(process.env.CE16_OUT??"captures-ce16");
await mkdir(dest,{recursive:true});
const fichier=resolve(dest,`navigation-${gpu?"gpu":"sans-gpu"}-${webgpu?"essai-webgpu":"defaut"}.json`);
const profils = {
 "bureau":{viewport:{width:1440,height:900},deviceScaleFactor:1},
 "mobile-emule":{viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true},
};
let versionApp={statut:"non prouvée",sha:null};
try {
 const reponse=await fetch(new URL("/version",base),{signal:AbortSignal.timeout(5000)});
 const donnees=await reponse.json();
 const candidat=[donnees.commit,donnees.sha,donnees.version].find(x=>typeof x==="string"&&/^[a-f0-9]{7,40}$/.test(x));
 if(reponse.ok && candidat)versionApp={statut:sha.startsWith(candidat)?"correspondance /version":"différent",sha:candidat};
} catch {}
assert.ok(versionApp.statut!=="différent","La version de l'application ne correspond pas à la base");
const rapport={
 schema:"fadi-baseline-16/1", date:new Date().toISOString(),sha,tete,versionApp,shaP118,collecteGpu:gpu,essaiWebGpu:webgpu,
 materiel:{cpu:cpus()[0]?.model??null,logiques:cpus().length,ramMachine:totalmem(),arch:arch()},
 os:{nom:platform(),version:release()},navigateur:null,
 notes:[
  "Mobile émulé, pas un téléphone physique.",
  "Froid = premier montage du module dans une session; chaud = remontage dans la même page après une ouverture.",
  "Le routage Playwright du banc bloque les ressources distantes et désactive le cache HTTP ; chaud désigne le contexte, pas un cache HTTP chaud.",
  "Chrono end-to-end de geste via Playwright, trames/longtask en page et timer GPU sont des mesures différentes.",
  "Les données locales ne démontrent aucune économie ni budget.",
 ],
 mesures:[], limites:[], erreurs:[],
};
const ecrire= async()=> {
 await writeFile(fichier,JSON.stringify(rapport,null,2)+"\n");
};
let browser;
try { browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined}); }
catch (e) {
 rapport.limites.push({phase:"Chromium",etat:"non mesuré",raison:String(e.message).split("\n")[0]});
 await ecrire();
 throw e;
}
try{
 rapport.navigateur=browser.version();
 for(let tour=0;tour<echantillons;tour++){
  const ordreProfils=tour%2?["mobile-emule","bureau"]:["bureau","mobile-emule"];
  const ordreHotes=tour%2?["planche","atelier"]:["atelier","planche"];
  for(const profil of ordreProfils)for(const hote of ordreHotes){
   if(hoteFiltre&&hoteFiltre!==hote)continue;
   const contexte=await browser.newContext({baseURL:base.origin,locale:"fr-CH",timezoneId:"Europe/Zurich",...profils[profil]});
   // Hors instance locale, le banc ne demande ni tuile réseau ni autre contenu.
   await contexte.route("**/*",route=>new URL(route.request().url()).origin===base.origin?route.continue():route.abort());
   // P.118 et rectangle sont synthétiques et chargés sur des comptes jetables uniquement.
   const page=await contexte.newPage();
   page.setDefaultTimeout(15000);
   page.on("pageerror",e=>rapport.erreurs.push({tour,profil,hote,type:"pageerror",nom:e.name}));
   const categorie={tour,profil,hote,corpus:corpusParDefaut[hote],ecran:profils[profil].viewport,dpr:profils[profil].deviceScaleFactor};
   const constater=async(label,action,{niveau="geste"}={})=>{
    await page.evaluate(label=>{const c=window.fadiRecette16;c.effacer();c.debut(label);},label);
    const t=performance.now();
    let erreur=null, valeur;
    try {valeur=await action();} catch(e){erreur={nom:e.name,message:String(e.message).split("\n")[0].slice(0,160)};}
    const msAutomatisation=performance.now()-t;
    const inPage=await page.evaluate(()=>window.fadiRecette16.fin()).catch(()=>null);
    // Laisser le timer répondre après fin du chrono, sans élargir artificiellement cette durée.
    await page.waitForFunction(()=>!window.fadiRecette16?.pending(),null,{timeout:1000}).catch(()=>{});
    const brut=await page.evaluate(()=>window.fadiRecette16.relever()).catch(()=>null);
    const frames=brut?.frames?.map(r=>r.ms)??[];
    const longtask=inPage ? brut?.longtask?.filter(l=>l.t>=inPage.t0&&l.t<inPage.t1)??[] : [];
    const timers=brut?.gpu?.map(g=>g.ms)??[];
    rapport.mesures.push({...categorie,label,niveau,etat:erreur?"échec":"ok",erreur,msAutomatisation,inPage,brut,
       resume:{raf:resumeSerie(frames),longtask:resumeSerie(longtask.map(x=>x.ms)),gpu:resumeSerie(timers)}});
    if(erreur)throw new Error(`${label}: ${erreur.nom}: ${erreur.message}`);
    return valeur;
   };
   try{
    await contexte.addInitScript(installerCapteurs,{gpu,capacite:400});
    await creerCompte(page,base.origin,inscrireDansLaPage,`${profil}-${hote}-${randomUUID()}`);
    const url=hote==="atelier"?await importerAtelier(page):"/sandbox";
    const ouvrir=()=>hote==="atelier"?ouvrirAtelier(page,url):ouvrirPlanche(page);
    // Une navigation remplace le document et ses capteurs. Mesure E2E + NavigationTiming, pas de chrono de l'ancien document.
    const nav=async label=>{
     const t=performance.now();
     await ouvrir();
     const brut=await page.evaluate(()=>window.fadiRecette16.relever());
     rapport.mesures.push({...categorie,label,niveau:"navigation",etat:"ok",inPage:null,msAutomatisation:performance.now()-t,brut});
    };
    await nav("ouverture-froide");
    await page.goto("/projets");
    assert.equal(await page.evaluate(()=>!!window.fadiMesures3D || !!window.fadiPlanche),false,"démontage de l'hôte attendu");
    await nav("ouverture-chaude");
    if(hote==="planche")await peuplerPlanche(page);
    await constater("designation",()=>hote==="atelier"?viserAtelier(page,profil):viserPlanche(page,profil));
    if(hote==="atelier") await constater("niveau-coupe",async()=>{
      const vue=page.locator('select[aria-label="Vue"]');
      if(await vue.count()){
       const choix=(await vue.locator("option").evaluateAll(options=>options.map(o=>o.value))).find(v=>v==="coupe-ns");
       if(!choix)throw new Error("coupe nord–sud absente");
       const n=await page.evaluate(()=>window.fadiMesures3D.rendus.length);
       await vue.selectOption(choix);
       await page.waitForFunction(n=>window.fadiMesures3D.triangles>0&&window.fadiMesures3D.rendus.length>n,n);
      } else throw new Error("sélecteur Vue Atelier non trouvé");
    });
    else if(profil==="bureau") await constater("navigation-planche",async()=>{
      const toile=page.locator("[data-planche-vue] canvas").first();
      await toile.hover();await page.mouse.wheel(0,-180);
      await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))));
    });
    else rapport.limites.push({...categorie,phase:"navigation tactile multi-contact",etat:"non mesuré",raison:"émulation et tap uniquement"});
    if(hote==="atelier"){
      await constater(profil==="mobile-emule"?"tap-atelier-temoin":"orbite-atelier",async()=>{
        if(profil==="mobile-emule"){
          const toile=page.locator(".vue3d-canevas");
          await toile.tap({position:{x:20,y:20}});
          await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))));
          rapport.limites.push({...categorie,phase:"orbite tactile",etat:"non mesuré",raison:"tap témoin seulement"});
        } else {
          const rect=await page.locator(".vue3d-canevas").boundingBox();
          const x=rect.x+rect.width*.55,y=rect.y+rect.height*.52;
          await page.mouse.move(x,y);await page.mouse.down();
          try{
            for(let i=1;i<=30;i++){
              await page.mouse.move(x+i*Math.min(3,rect.width/120),y+Math.sin(i/8)*8);
              await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(ok)));
            }
          }finally{await page.mouse.up();}
        }
      });
      if(webgpu){
        const option=page.getByRole("checkbox",{name:"WebGPU"});
        if(!await option.count()||!await option.isEnabled())rapport.limites.push({...categorie,phase:"WebGPU",etat:"non mesuré",raison:"option absente ou désactivée"});
        else {
          await constater("essai-webgpu",async()=>{
            await option.check();
            await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))));
          });
          const mode=await page.evaluate(()=>window.fadiMesures3D?.moteur??null);
          if(mode!=="webgpu")rapport.limites.push({...categorie,phase:"WebGPU",etat:"non mesuré",raison:"rendu non attesté en WebGPU",mode});
          await option.uncheck();
        }
      }
    }
    for(let cycle=0;cycle<2;cycle++){
      const vivant=await page.evaluate(()=>window.fadiRecette16.relever());
      const t=performance.now();await page.goto("/projets");
      const dehors=await page.evaluate(()=>({crochet:Boolean(window.fadiPlanche||window.fadiMesures3D),heap:performance.memory?.usedJSHeapSize??null}));
      assert.equal(dehors.crochet,false);
      rapport.mesures.push({...categorie,label:"demonte",cycle,niveau:"navigation",etat:"ok",msAutomatisation:performance.now()-t,avant:vivant,apres:dehors});
      await nav(`remonte-${cycle+1}`);
    }
   }catch(e){
    rapport.erreurs.push({...categorie,type:"parcours",message:String(e.message).split("\n")[0].slice(0,180)});
   } finally {await contexte.close();await ecrire();}
  }
 }
} finally {await browser.close();await ecrire();}
if(rapport.erreurs.length)process.exitCode=1;
