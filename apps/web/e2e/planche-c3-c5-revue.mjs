import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
// Recette autonome, sans compte ni réseau. La vraie Planche est montée dans une page éphémère.
// CHROMIUM_PATH=/usr/bin/chromium node apps/web/e2e/planche-c3-c5-revue.mjs
import { build } from "esbuild";
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const { outputFiles } = await build({
  absWorkingDir: fileURLToPath(new URL("../", import.meta.url)),
  stdin: { resolveDir: fileURLToPath(new URL("../src/", import.meta.url)), loader: "tsx", contents: `
    import { createRoot } from "react-dom/client";
    import SandboxPlanche from "./modules/sandbox/SandboxPlanche";
    import "./modules/sandbox/sandbox.css";
    import { LANGUE } from "./lib/i18n";
    import { Traducteur } from "./lib/i18n/traduire";
    import { demarrerTraductionDom } from "./lib/i18n/dom";
    import en from "./lib/i18n/en.json";
    if (LANGUE === "en") demarrerTraductionDom(new Traducteur(en));
    import { useMemo, useState } from "react";
    import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
    import { persistOptions, retryQueryPersistence, QUERY_CACHE_VERSION, queryPersister } from "./lib/query-persister";
    import { installProjectCacheGuard } from "./lib/project-cache-guard";
    import { localStore } from "./lib/local-store";
    import { QueryClient } from "@tanstack/react-query";
    import { RevuesExternes } from "./modules/collaboration/RevuesExternes";
    import { BrowserRouter, useLocation, useNavigate } from "react-router-dom";
    import { useRevueC5 } from "./modules/sandbox/PageSandbox";
    import { RevueC5 } from "./modules/sandbox/planche-c3-c5-hote";
    import { SuiviC5, AvisC5 } from "./modules/sandbox/planche/planche-c3-c5-revue";
    import { ajouterRectangle, modeleVide, v3, creerFeuille, ajouterFenetre, chantierRevueC5, pieceVisaC5,
      ajouterReference, referencesDe } from "@parcours/sandbox-planche-model";
    function Essai(){
      const source=useRevueC5("compte-test");
      const h=useMemo(()=>source&&({...source,async lire(id){
        window.lectures++;
        try{return await source.lire(id);}finally{window.lectures--;}
      }}),[source]);
      const [m,set]=useState(()=>{
        const sol=ajouterRectangle(modeleVide(),v3(0,0,0),v3(1,0,0),v3(0,1,0)).modele;
        const f=creerFeuille(sol,{numero:"D8",nom:"Essai"});
        const w=ajouterFenetre(f.modele,f.id,{scene:null,coupe:"aucune",echelle:100,x:40,y:30});
        const r=chantierRevueC5(w.modele,f.id,{type:"remarque",texte:"Essai",fenetre:w.id,sommet:Object.keys(sol.racine.sommets)[0]});
        return ajouterReference(r.modele,{format:"ifc",nom:"Test",echelle:1,triangles:1,date:"2026-12-20",
          fichier:{id:"sbxref_123e4567-e89b-12d3-a456-426614174000",empreinte:"a".repeat(64),taille:1234}}).modele;
      });
      const props={modele:m,appliquer:set,lecture:false};
      window.dessin=m;
      window.piece=()=>pieceVisaC5(m,referencesDe(m)[0],[0,0,0,1,0,0,0,1,0],0,"Essai");
      return <RevueC5.Provider value={h}>
        <SuiviC5 {...props} feuille={Object.values(m.annotations.feuilles)[0]}/>
        <AvisC5 {...props}/>
      </RevueC5.Provider>;
    }
    const client=new QueryClient({defaultOptions:{queries:{staleTime:2000,retry:1,gcTime:86400000}}});
    installProjectCacheGuard(client);
    window.lectures=0;
    window.enCours=()=>client.isFetching();
    window.details=()=>client.getQueriesData({queryKey:["revue-equipe"]}).filter(([,data])=>data);
    window.cache=async()=>{
      await retryQueryPersistence(client);
      return localStore.getValueChecked(QUERY_CACHE_VERSION);
    };
    window.ancien=async()=>{
      const cache=JSON.parse(await window.cache());
      cache.clientState.queries.push({queryKey:["revue-equipe","projet","paquet"],state:{data:"Secret"}});
      await localStore.setValueChecked(QUERY_CACHE_VERSION,JSON.stringify(cache));
      await queryPersister.restoreClient();
      return localStore.getValueChecked(QUERY_CACHE_VERSION);
    };
    function Route(){
      window.naviguer=useNavigate();
      const {pathname}=useLocation();
      if(pathname==="/")return <SandboxPlanche/>;
      return pathname==="/essai"?<Essai/>:<RevuesExternes projectId="projet"/>;
    }
    createRoot(document.querySelector("#root")).render(<BrowserRouter><PersistQueryClientProvider client={client} persistOptions={persistOptions}><Route/></PersistQueryClientProvider></BrowserRouter>);
  ` },
  external: ["node:module"],
  plugins: [{name:"assets", setup(b) { b.onLoad({filter:/.*/}, args => args.suffix === "?url" ? { contents:readFileSync(args.path), loader:"file" } : undefined); }}],
  jsx: "automatic", outfile: "recette.js", format: "esm", bundle: true, write: false,
  define: { "process.env.NODE_ENV": '"production"' },
});
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args:["--enable-unsafe-swiftshader"] });
try {
  for (const [width, langue] of [[1280,"fr"], [390,"en"]]) {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    const erreurs = [];
    page.on("pageerror", e => { console.error(e.message); erreurs.push(e.message); });
    await page.addInitScript(l => localStorage.setItem("fadi.langue",l),langue);
    page.setDefaultTimeout(45000);
    await page.route("**/*", route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/" || path === "/essai" || path === "/projets/projet") return route.fulfill({contentType:"text/html",body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>*{box-sizing:border-box}body{margin:0;font:14px Arial}</style><link rel="stylesheet" href="/recette.css"><div id="root"></div><script type="module" src="/recette.js"></script>'});
      const fichier = outputFiles.find(f=>f.path.endsWith(path));
      if (fichier) return route.fulfill({body:fichier.text,contentType:path.endsWith(".css")?"text/css":"application/javascript"});
      return route.fulfill({status:404,body:"{}"});
    });
    await page.goto("http://localhost/");
    await page.waitForFunction(()=>!!window.fadiPlanche);
    const vue=page.locator("[data-planche-vue]");
    await vue.focus();
    for(const k of ["Control+Shift+Space","r"])await page.keyboard.press(k);
    const panneau=page.locator(".c5-coordination");
    await panneau.waitFor();
    await page.locator("[data-c5-piece-visa]").waitFor();
    assert.equal(await page.locator(".c5-revue input[type=file]").isVisible(),false,"le bouton natif du navigateur reste caché");
    let statut="ouverte",refus=false,doublon=false;
    let barriere;
    let retenir=false,liberer,demarrer;
    const attente=new Promise(resolve=>{liberer=resolve;});
    const paquet={id:"paquet",version:1,title:"Essai",status:"partage",coordinator:{label:null},correctionsOwner:{label:null},
      followUp:{recipients:1,responses:{constats:1,satisfaisante:0},openFindings:0,overdue:0}};
    await page.route("**/projects/projet/reviews",route=>route.fulfill({json:{canSend:true,packages:[paquet]}}));
    await page.route("**/projects/projet/reviews/paquet",async route=>{
      const f={id:"constat",packageId:"paquet",revisionId:"rev",responsable:"Essai privé",statut,body:"Secret",replies:[]};
      const bloque=refus;
      if(barriere){const attente=barriere;barriere=null;await attente;}
      if(retenir){retenir=false;demarrer();await attente;}
      return route.fulfill({status:bloque?403:200,json:bloque?{}:{package:paquet,versions:[],assignments:[],canSend:false,findings:doublon?[f,f]:[f,{...f,id:"autre"}],internalNotes:[{body:"Secret"}]}});
    });
    await page.goto("http://localhost/essai?projet=projet&paquet=paquet");
    const suivi=page.locator(".c5-revue").first(),avis=page.locator(".c5-revue").last();
    const choix=suivi.locator("select"),ouvrir=suivi.locator("button").last();
    const verifier=async txt=>page.locator("[data-statut-constat]").getByText(txt,{exact:true}).or(page.locator("[data-statut-constat]",{hasText:txt})).first().waitFor();
    const absent=langue==="fr"?"Non évalué":"Not evaluated";
    await choix.nth(0).selectOption("r1");
    await choix.nth(1).selectOption("paquet");
    await choix.nth(2).selectOption({label:"constat"});
    assert.equal(await ouvrir.isDisabled(),true);
    await suivi.locator("button").first().click();
    await verifier(langue==="fr"?"Ouvert":"Open");
    assert.doesNotMatch(await page.evaluate(()=>JSON.stringify(window.dessin)),/Secret|Essai privé/);
    const actualiser=()=>page.evaluate(()=>window.dispatchEvent(new Event("focus")));
    // Le succès tardif d’une lecture plus ancienne ne doit pas rétablir le droit refusé.
    // Le routage doit avoir figé la réponse autorisée avant le passage au refus.
    const debut=new Promise((resolve,reject)=>{
      const delai=setTimeout(()=>reject(Error("La lecture retardée n’a pas démarré")),15000);
      demarrer=()=>{clearTimeout(delai);resolve();};
    });
    retenir=true;
    await Promise.all([actualiser(),debut]);
    refus=true;
    await ouvrir.click();
    await verifier(absent);
    assert.equal(await ouvrir.isDisabled(),true);
    const reponse=page.waitForResponse(r=>r.url().endsWith("/reviews/paquet")&&r.status()===200);
    liberer();
    await (await reponse).finished();
    await page.waitForFunction(()=>window.lectures===0);
    const rendu=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    await rendu();
    await verifier(absent);
    assert(await ouvrir.isDisabled());
    assert.doesNotMatch(await suivi.innerText(),/Essai privé|Secret/);
    refus=false;statut="cloturee";
    await actualiser();
    await verifier(langue==="fr"?"Clôturé":"Closed");
    doublon=true;
    await actualiser();
    await verifier(absent);
    doublon=false;
    await actualiser();
    await verifier(langue==="fr"?"Clôturé":"Closed");
    const champs=avis.locator("input");
    const charger=buffer=>champs.first().setInputFiles({name:"piece.json",mimeType:"application/json",buffer});
    await charger(Buffer.from("{}"));
    await avis.locator("[role=alert]").waitFor();
    const octets=Buffer.from(await page.evaluate(()=>JSON.stringify(window.piece(),null,2)+"\n"));
    const hash=createHash("sha256").update(octets).digest("hex");
    await charger(octets);
    await avis.getByText(hash,{exact:true}).waitFor();
    const sauver=avis.locator("button:not([data-c5-piece-visa])").first();
    assert(await sauver.isDisabled());
    for(const [i,x] of ["A","Essai","2026-12-20","Retour","Source"].entries())await champs.nth(i+1).fill(x);
    await sauver.click();
    const fiche=avis.locator("[data-fiche-visa]");
    await fiche.waitFor();
    await champs.nth(1).fill("B");
    await fiche.getByText(langue==="fr"?"Retour historique":"Previous feedback").waitFor();
    const telechargement=page.waitForEvent("download");
    await fiche.locator("button").click();
    const doc=JSON.parse(readFileSync(await (await telechargement).path(),"utf8"));
    assert.equal(doc.piece.sha256,hash);
    assert.equal(doc.indice,"A");
    assert.equal(doc.avis,"Retour");
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await ouvrir.click();
    await page.waitForURL("**/projets/projet?module=collaboration&paquet=paquet&constat=constat");
    await page.locator('[data-revue-constat="constat"]:focus').waitFor();
    await page.locator("[data-revue-detail] .revue-commande").first().click();
    const saisies=[["#revue-inv-email","essai@example.invalid"],["#revue-note-interne","Note locale"],["#revue-rep-constat","Réponse locale"]];
    for(const [champ,texte] of saisies)await page.locator(champ).fill(texte);
    const envoi=page.locator("[data-revue-constat=constat] button[type=submit]");
    for(const horsLigne of [true,false]){
      await page.context().setOffline(horsLigne);
      await page.locator("[data-revue-constat=constat] button[type=submit]"+(horsLigne?":disabled":":enabled")).waitFor();
      assert.equal(await envoi.isDisabled(),horsLigne);
      for(const [champ,texte] of saisies)assert.equal(await page.locator(champ).inputValue(),texte);
    }
    const cache=await page.evaluate(()=>window.cache());
    assert.match(cache,/revues-equipe/);
    assert.doesNotMatch(cache,/revue-equipe|Secret|Essai privé/);
    assert.equal(await page.evaluate(()=>window.details().length),1);
    const naviguer=async cible=>{
      const url="/projets/projet?module=collaboration"+cible;
      const precedente=await page.locator("[data-revues-externes]").elementHandle();
      await page.evaluate(url=>window.naviguer(url),url);
      await page.waitForFunction(element=>!element.isConnected,precedente);
      await precedente.dispose();
      await page.waitForURL("http://localhost"+url);
    };
    const liste=async()=>{
      await page.locator('[data-navigation-revue="liste"] [data-revue-equipe]').waitFor();
      assert.equal(await page.locator("[data-revue-detail],[role=alert]").count(),0);
      assert.equal(await page.locator("[data-ouvrir-revue]").getAttribute("aria-expanded"),"false");
      assert.doesNotMatch(await page.locator("[data-revues-externes]").innerText(),/Secret/);
    };
    // Même paquet, autre constat déjà présent dans la première réponse. Retenir la seconde lecture.
    const cible="&paquet=paquet&constat=";
    let reprendre;
    barriere=new Promise(resolve=>{reprendre=resolve;});
    const lecture=page.waitForRequest(r=>r.url().endsWith("/reviews/paquet"));
    await naviguer(cible+"autre");
    await lecture;
    await page.locator('[data-navigation-revue="lecture"]').waitFor();
    assert.equal(await page.locator("[data-revue-detail]").count(),0);
    refus=true;
    await naviguer(cible+"constat");
    await liste();
    const tardive=page.waitForResponse(r=>r.url().endsWith("/reviews/paquet")&&r.status()===200);
    reprendre();
    await (await tardive).finished();
    await page.waitForFunction(()=>window.enCours()===0);
    await rendu();
    await liste();
    assert.equal(await page.evaluate(()=>window.details().length),0);
    refus=false;
    await naviguer(cible+"autre");
    await page.locator('[data-revue-constat="autre"]:focus').waitFor();
    await page.locator("[data-ouvrir-revue]").click();
    await liste();
    for(const suffixe of ["","&paquet=inaccessible&constat=constat",cible+"inexistant",cible+"constat"]){
      refus=suffixe===cible+"constat";
      await naviguer(suffixe);
      await liste();
    }
    const nettoye=await page.evaluate(()=>window.ancien());
    assert.match(nettoye,/revues-equipe/);
    assert.doesNotMatch(nettoye,/revue-equipe|Secret/);
    assert.deepEqual(erreurs,[]);
    console.log(width,langue,"029 accès, clôture, refus, doublon et navigation, 101 pièce 056 et fiche vérifiées");
    await page.close();
  }
} finally { await browser.close(); }
