// CHROMIUM_PATH=/usr/bin/chromium node apps/web/e2e/planche-c3-c5-decisions.mjs
import assert from "node:assert/strict";
import {build} from "esbuild";
import {chromium} from "playwright";
import {fileURLToPath} from "node:url";
import {readFileSync} from "node:fs";
// Exécuter le raccord de Planche, y compris le contrôle local et l'adoption.
// Seuls le dessin témoin, le stockage et les dépendances du canevas sont simulés.
const source=readFileSync(new URL("../src/modules/sandbox/planche/Planche.tsx",import.meta.url),"utf8");
const debut=source.indexOf("  const verifierPropositionAgent=");
const fin=source.indexOf("  const reconcilierPropositionAgent=",debut);
assert(debut>=0&&fin>debut);
const {outputFiles}=await build({
  stdin:{resolveDir:fileURLToPath(new URL("../src/",import.meta.url)),loader:"tsx",contents:`
    import {createRoot} from "react-dom/client";
    import {LANGUE} from "./lib/i18n";
    import {Traducteur} from "./lib/i18n/traduire";
    import {demarrerTraductionDom} from "./lib/i18n/dom";
    import en from "./lib/i18n/en.json";
    import {PanneauPropositionsAgents} from "./modules/sandbox/planche/panneau-propositions-agents";
    import {apiAgentsPlanche,RefusAgents} from "./modules/sandbox/planche/agents-client";
    import {adoptionC5} from "./modules/sandbox/planche/planche-c3-c5-adoption";
    const readOnly=false,dansRef={current:false},sessionUi=null,suiviSessionRef={current:null};
    const indexRef={current:{courante:"p"}},histRef={current:{present:{modele:"initial"}}},panneauRef={current:"agents"};
    const editionAgentsRef={current:{genre:"enregistre",version:1,incarnation:"a"}};
    const nomAffiche=()=>"Essai",plancheDe=()=>null,BORNES_PLANCHE_SERVEUR={nom:80};
    const empreintePropositionPlanche=m=>m,empreinteDessin=async m=>m,simulerSelectionC5=()=>true;
    const lireSuivi=async()=>({versions:{p:editionAgentsRef.current.version},empreintes:{p:"initial"}});
    const synchro={adopterSi:async(id,v,poser)=>poser()},lireModelePlanche=m=>m;
    const enregistrer=(h,m)=>m,t=k=>k,ecrireSuivi=async()=>{},setEtatsServeur=()=>{};
    window.pas=0;
    const poserHistorique=m=>{window.pas++;histRef.current.present.modele=m;};
    window.editer=(m,v)=>{histRef.current.present.modele=m;editionAgentsRef.current.version=v;};
    window.dessin=()=>histRef.current.present.modele;
    ${source.slice(debut,fin)}
    if(LANGUE==="en")demarrerTraductionDom(new Traducteur(en));
    createRoot(document.querySelector("main")).render(<PanneauPropositionsAgents planche="p"
      verifier={()=>location.search?"perimee":null} surbrillance={()=>{}}
      selectionDisponible={p=>p.version===1}
      appliquer={appliquerPropositionAgent}/>);
  `},jsx:"automatic",bundle:true,write:false,format:"esm",external:["node:module"],
  define:{"process.env.NODE_ENV":'"production"'},
});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try{
  for(const [width,langue] of [[1280,"fr"],[390,"en"]]){
    for(const [cas,dessin,version] of [["intact","initial",1],["local","brouillon",1],["recharge","applique",2],["avance","initial",3],["journal","initial",1]]){
    const page=await browser.newPage({viewport:{width,height:844}});
    const erreurs=[],ordres=[],lectures=[];
    let restants=[0,1],disponible=false;
    page.on("pageerror",e=>erreurs.push(e.message));
    await page.addInitScript(l=>localStorage.setItem("fadi.langue",l),langue);
    await page.route("**/*",route=>{
      const req=route.request(),path=new URL(req.url()).pathname;
      if(path==="/")return route.fulfill({contentType:"text/html",body:'<main></main><script type="module" src="/test.js"></script>'});
      if(path==="/test.js")return route.fulfill({contentType:"application/javascript",body:outputFiles[0].text});
      if(req.method()==="POST"){
        const d=req.postDataJSON();
        if(path.endsWith("/relire-selection")){
          lectures.push(d);return lectures.length===1?route.abort():route.fulfill({json:{ok:true,id:"p",incarnation:"a",version:2,...(cas==="journal"?{verdictSeul:true}:{modele:"applique",nom:"Essai"})}});
        }
        ordres.push({path,d});
        restants=restants.filter(i=>!d.indices.includes(i));
        return d.choix==="accepter"?route.abort():route.fulfill({json:{ok:true,id:"p",incarnation:"a",version:1}});
      }
      const p={id:"essai",incarnation:"a",base:"initial",expiration:Date.now()+600000,empreinte:"a".repeat(64),nomJeton:"Essai",version:1,fractionnee:restants.length<2,
        demande:{versionBase:1,portee:{genre:"selection",ids:["f1","f2"]},proposition:{nom:"Déplacer",hypotheses:[]}},
        bilan:{crees:[],modifies:["f1","f2"],effaces:[]},
        ...(disponible?{ensembles:restants.map(indice=>({indice,elements:["f"+(indice+1)]}))}:{})};
      return route.fulfill({json:{propositions:path.endsWith("/journal")||!restants.length?[]:[p]}});
    });
    const url="http://localhost/";
    const ouvrir=async suffixe=>{await page.goto(url+suffixe);await page.locator("[data-planche-agent-proposition]").click();};
    const couche=page.locator("[data-c5-couche]"),choix=couche.locator("select"),boutons=couche.locator("button");
    await ouvrir("");
    assert(await choix.isDisabled());
    disponible=true;
    await ouvrir("?conflit");
    assert(await choix.isDisabled());
    await ouvrir("");
    assert(await boutons.nth(1).isDisabled());
    await choix.selectOption("1");
    await boutons.nth(2).click();
    await choix.locator("option[value='1']").waitFor({state:"detached"});
    assert(await page.locator("[data-planche-agent-proposition-accepter]").isDisabled());
    assert(await page.locator("[data-planche-agent-proposition-refuser]").isDisabled());
    await choix.selectOption("0");
    await boutons.nth(1).click();
    const reprendre=page.locator("[data-planche-agent-proposition-reconcilier]");
    await reprendre.waitFor();
    assert.equal(lectures.length,1);
    assert(await choix.isDisabled());
    await page.evaluate(([m,v])=>window.editer(m,v),[dessin,version]);
    await reprendre.click();
    await page.locator('[data-planche-agent-proposition-avis="'+(cas==="intact"?"appliquee":"conservee")+'"]').waitFor();
    assert.deepEqual(await page.evaluate(()=>[window.pas,window.dessin()]),cas==="intact"?[1,"applique"]:[0,dessin]);
    await couche.waitFor({state:"detached"});
    assert.deepEqual(ordres.map(({path,d})=>[path,d.choix,d.indices]),[
      ["/sandbox/agents/propositions/decider-selection","refuser",[1]],
      ["/sandbox/agents/propositions/decider-selection","accepter",[0]],
    ]);
    assert.deepEqual(lectures,[ordres[1].d,ordres[1].d]);
    assert.deepEqual(erreurs,[]);
    console.log(width,langue,cas,"F23 indisponibilité, conflit, refus, reliquat et relecture sans second ordre vérifiés");
    await page.close();
    }
  }
}finally{await browser.close();}
