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
    const empreintePropositionPlanche=m=>m,empreinteDessin=async m=>m,appliquerSelectionC5=()=>true;
    const lireSuivi=async()=>({versions:{p:editionAgentsRef.current.version},empreintes:{p:"initial"}});
    const synchro={adopterSi:async(id,v,poser)=>poser()},lireModelePlanche=m=>m;
    const enregistrer=(h,m)=>m,t=k=>k,ecrireSuivi=async()=>{},setEtatsServeur=()=>{};
    const designer=()=>id=>id==="f1"?{type:"groupe",nom:"Essai",rang:1}:id==="f2"?{type:"face",nom:null,rang:2}:null;
    window.pas=0;
    const poserHistorique=m=>{window.pas++;histRef.current.present.modele=m;};
    window.editer=(m,v)=>{histRef.current.present.modele=m;editionAgentsRef.current.version=v;};
    window.dessin=()=>histRef.current.present.modele;
    ${source.slice(debut,fin)}
    ${source.slice(source.indexOf("  const rejouerPropositionAgent="),source.indexOf("  const quitterSessionUi =",source.indexOf("  const rejouerPropositionAgent=")))}
    if(LANGUE==="en")demarrerTraductionDom(new Traducteur(en));
    createRoot(document.querySelector("main")).render(<PanneauPropositionsAgents planche="p"
      verifier={()=>location.search?"perimee":null} surbrillance={p=>{window.couche=p?.id??null;}}
      designer={designer}
      selectionDisponible={p=>p.version===1}
      appliquer={appliquerPropositionAgent} rejouer={rejouerPropositionAgent}/>);
  `},jsx:"automatic",bundle:true,write:false,outfile:"test.js",format:"esm",external:["node:module"],
  define:{"process.env.NODE_ENV":'"production"'},
});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try{
  for(const [width,langue] of [[1280,"fr"],[390,"en"]]){
    for(const [cas,dessin,version] of [["successives-direct","brouillon",1],["successives","initial",1],["successives-local","brouillon",3],["combine-avant","initial",1],["combine-apres","initial",1],["rejeu-avant","initial",1],["rejeu-apres","initial",1],["409","initial",1],["intact","initial",1],["local","brouillon",1],["recharge","applique",2],["avance","initial",3],["journal","initial",1]]){
    const page=await browser.newPage({viewport:{width,height:844}});
    const erreurs=[],ordres=[],lectures=[],chemins=[];
    const successives=cas.startsWith("successives");
    const direct=cas==="successives-direct";
    const conserve=direct||cas==="successives-local";
    const combine=cas.startsWith("combine-");
    const avecJournal=combine||cas.startsWith("rejeu-");
    let rendreRejeu;
    const attenteRejeu=new Promise(resolve=>{rendreRejeu=resolve;});
    let liberer;
    const attente=new Promise(resolve=>{liberer=resolve;});
    let restants=[0,1],disponible=false;
    page.on("pageerror",e=>erreurs.push(e.message));
    await page.addInitScript(l=>localStorage.setItem("fadi.langue",l),langue);
    await page.route("**/*",async route=>{
      const req=route.request(),path=new URL(req.url()).pathname;
      if(path==="/")return route.fulfill({contentType:"text/html",body:'<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/test.css"><main></main><script type="module" src="/test.js"></script>'});
      if(path==="/test.js")return route.fulfill({contentType:"application/javascript",body:outputFiles.find(f=>f.path.endsWith(".js")).text});
      if(path==="/test.css")return route.fulfill({contentType:"text/css",body:outputFiles.find(f=>f.path.endsWith(".css")).text});
      if(req.method()==="POST"){
        if(path==="/sandbox/agents/propositions/p/archive/rejouer"){
          await attenteRejeu;
          return route.fulfill({json:{ok:true}});
        }
        const d=req.postDataJSON();
        if(path.endsWith("/relire-selection")){
          lectures.push(d);
          if(cas==="successives-local"&&d.choix==="accepter"){
            await page.evaluate(([m,v])=>window.editer(m,v),[dessin,version]);
            return route.fulfill({json:{ok:true,id:"p",incarnation:"a",version:2,verdict:"partielle",verdictSeul:true}});
          }
          if(successives)return lectures.length===1?route.abort():route.fulfill({json:{
            ok:true,id:"p",incarnation:"a",version:1,verdict:"attente",restants:[0]}});
          chemins.push(path);
          if((cas==="409"||avecJournal)&&lectures.length===2)await attente;
          if(cas==="409")return route.fulfill({status:409,json:{error:"indisponible"}});
          return lectures.length===1?route.abort():route.fulfill({json:{ok:true,id:"p",incarnation:"a",version:2,...(cas==="journal"||avecJournal?{verdictSeul:true}:{modele:"applique",nom:"Essai"})}});
        }
        ordres.push({path,d});
        if(cas!=="409"||d.choix==="refuser")restants=restants.filter(i=>!d.indices.includes(i));
        // Le serveur a reçu la demande. Une édition locale précède son HTTP 200.
        if(direct&&d.choix==="accepter")await page.evaluate(([m,v])=>window.editer(m,v),[dessin,version]);
        if(successives)return cas==="successives-local"||d.choix==="refuser"?route.abort():route.fulfill({json:{
          ok:true,id:"p",incarnation:"a",version:2,verdict:"partielle",restants:[],modele:"applique",nom:"Essai"}});
        return d.choix==="accepter"?route.abort():route.fulfill({json:{ok:true,id:"p",incarnation:"a",version:1}});
      }
      const p={id:"essai",incarnation:"a",base:"initial",expiration:Date.now()+600000,empreinte:"a".repeat(64),nomJeton:"Essai",version:1,fractionnee:restants.length<2,
        demande:{versionBase:1,portee:{genre:"selection",ids:["f1","f2"]},proposition:{nom:"Déplacer",hypotheses:[]}},
        bilan:{crees:[],modifies:["f1","f2"],effaces:[]},
        preuve:disponible?"separable":"en-cours",...(disponible?{ensembles:restants.map(indice=>({indice,elements:["f"+(indice+1)]}))}:{})};
      const propositions=restants.length?[p]:[];
      if((cas==="409"||combine||successives)&&lectures.length)propositions.push({...p,id:"autre",empreinte:"b".repeat(64),fractionnee:false,
        ensembles:[{indice:0,elements:["f1"]},{indice:1,elements:["f2"]}],demande:{...p.demande,proposition:{...p.demande.proposition,nom:"Autre"}}});
      const journal=avecJournal?["archive","temoin"].map(id=>({...p,id,demande:{...p.demande,proposition:{nom:id}}})):[];
      return route.fulfill({json:{propositions:path.endsWith("/journal")?journal:propositions}});
    });
    const url="http://localhost/";
    const ouvrir=async suffixe=>{await page.goto(url+suffixe);await page.locator("[data-planche-agent-proposition]").click();};
    const couche=page.locator("[data-c5-couche]"),choix=couche.locator("select"),boutons=couche.locator("button");
    await ouvrir("");
    assert(await choix.isDisabled());
    await couche.getByText(langue==="fr"?"Vérification des parties en cours. La proposition entière peut déjà être acceptée.":"Checking whether the parts can be decided separately. The whole proposal can already be accepted.").waitFor();
    await page.waitForFunction(()=>window.couche==="essai");
    await boutons.first().click();
    await page.waitForFunction(()=>window.couche===null);
    const fiche=page.locator("[data-planche-agent-proposition-choisie]"),references=fiche.locator('[data-section-pliable="references-proposition"]');
    assert.match(await fiche.innerText(),langue==="fr"?/Essai \(groupe\), Face 2/:/Essai \(group\), Face 2/,"Nom et type de l'objet, sans traduire le nom saisi");
    assert.doesNotMatch(await fiche.innerText(),/\bf[12]\b|a{64}/,"Aucun identifiant ni empreinte hors des références techniques");
    assert.deepEqual(await fiche.locator("details").evaluateAll(l=>l.map(x=>x.open)),[false,false]);
    await references.locator("summary").click();
    assert.match(await references.innerText(),/f1[\s\S]*f2/);
    disponible=true;
    await ouvrir("?conflit");
    assert(await choix.isDisabled());
    assert.equal(await page.locator("[data-c5-preuve]").count(),0,"Un seul motif : le dessin a changé");
    await ouvrir("");
    assert(await boutons.nth(1).isDisabled());
    assert.equal((await choix.locator("option[value='1']").innerText()).trim(),langue==="fr"?"Ensemble 2 : Face 2":"Set 2: Face 2");
    await choix.selectOption("1");
    await boutons.nth(2).click();
    if(successives){
      await page.locator("[data-planche-agent-proposition-reconcilier]").click();
      await page.locator("[data-c5-couche] select:enabled").waitFor();
      assert.equal(await page.locator('[data-planche-agent-proposition-avis="refusee"]').count(),0,"Un ensemble refusé ne clôt pas la proposition");
      const avis=page.locator('[data-avis-ensemble="essai"]');
      await avis.waitFor({timeout:5000});
      assert.equal(await avis.innerText(),langue==="fr"?"Ensemble refusé. Décision en attente.":"Set declined. Decision pending.");
      await choix.locator("option[value='1']").waitFor({state:"detached"});
      assert.deepEqual(await choix.locator("option").evaluateAll(os=>os.map(o=>o.value).filter(Boolean)),["0"]);
      await choix.selectOption("0");await boutons.nth(1).click();
      await page.locator('[data-planche-agent-proposition="essai"]').waitFor({state:"detached"});
      assert.equal(await page.locator('[data-planche-agent-proposition-avis="perimee"]').count(),0,"Un accord confirmé ne demande pas une nouvelle proposition");
      await page.locator('[data-planche-agent-proposition="autre"]').click();
      const final=page.locator('[data-planche-verdict="essai"]');
      assert.equal(await final.count(),1,"Le verdict confirmé de A reste visible après sélection de B");
      assert.match(await final.innerText(),langue==="fr"?/partiellement appliquée/:/partially applied/);
      assert.equal(await page.locator('[data-planche-agent-proposition-avis="refusee"],[data-avis-ensemble]').count(),0);
      assert.deepEqual(ordres.map(x=>[x.d.choix,x.d.indices]),[["refuser",[1]],["accepter",[0]]]);
      assert.equal(await page.locator('[data-planche-verdict="autre"]').count(),0);
      assert.equal(await page.locator('[data-planche-agent-proposition-choisie="autre"] [role="status"]').count(),0);
      if(conserve)assert.match(await final.innerText(),langue==="fr"?/Votre dessin.*conservé/:/Your drawing.*is kept/);
      assert.equal(await page.locator('[data-planche-agent-proposition-avis="partielle"]').count(),1);
      assert.equal(await final.locator('[data-planche-agent-proposition-avis="conservee"]').count(),conserve?1:0);
      assert.deepEqual(lectures,[ordres[0].d,ordres[0].d,...(cas==="successives-local"?[ordres[1].d]:[])]);
      assert.deepEqual(await page.evaluate(()=>[window.pas,window.dessin()]),conserve?[0,dessin]:[1,"applique"]);
      assert.deepEqual(erreurs,[]);
      console.log(width,langue,cas,"Refus relu puis acceptation, seul verdict partiel conservé");
      await page.close();continue;
    }
    await choix.locator("option[value='1']").waitFor({state:"detached"});
    assert(await page.locator("[data-planche-agent-proposition-accepter]").isDisabled());
    assert.equal(await page.locator("[data-planche-agent-proposition-refuser]").innerText(),langue==="fr"?"Refuser le reste":"Decline the rest");
    await choix.selectOption("0");
    await boutons.nth(1).click();
    const reprendre=page.locator("[data-planche-agent-proposition-reconcilier]");
    await reprendre.waitFor();
    assert.equal(lectures.length,1);
    assert(await choix.isDisabled());
    if(avecJournal){
      const journal=page.locator("[data-planche-agent-proposition-journal]");
      await journal.locator(":scope > details > summary").click();
      const entree=journal.locator("[data-planche-journal-entree]").first();
      await entree.locator(":scope > details > summary").click();
      const lecture=page.waitForRequest(r=>r.url().endsWith("/relire-selection"));
      await reprendre.click();await lecture;
      if(combine){
        await page.locator('[data-planche-agent-proposition="autre"]').click();
        await choix.selectOption("1");
      }
      const rejeu=page.waitForRequest(r=>r.url().endsWith("/archive/rejouer"));
      await entree.getByRole("button").click();await rejeu;
      const verdict=page.locator('[data-planche-agent-proposition-avis="conservee"]');
      const retour=async(fn)=>{
        const liste=page.waitForResponse(r=>r.url().endsWith("/propositions/p"));
        fn();await liste;
        await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
      };
      if(cas.endsWith("-avant")){await retour(rendreRejeu);await retour(liberer);}
      else{await retour(liberer);await verdict.waitFor();await retour(rendreRejeu);}
      assert(await verdict.isVisible(),"Le journal masque le verdict final de A");
      if(combine){
        const a=page.locator('[data-planche-verdict="essai"]');
        assert(await a.locator('[data-planche-agent-proposition-avis="conservee"]').isVisible());
        assert.match(await a.innerText(),/Déplacer/);
        assert.equal(await page.locator('[data-planche-agent-proposition="essai"]').count(),0);
        assert.equal(await page.locator('[data-planche-agent-proposition-choisie="autre"] [role="status"]').count(),0);
        assert.equal(await choix.inputValue(),"1");
        assert(await boutons.nth(1).isEnabled());
        assert.equal(ordres.length,2);
      }
      assert.match(await verdict.innerText(),langue==="fr"?/Votre dessin.*conservé/:/Your drawing.*is kept/);
      const avis=entree.getByRole("status");
      assert.match(await avis.innerText(),langue==="fr"?/Nouvelle proposition préparée/:/New proposal prepared/);
      assert.equal(await journal.locator("[data-planche-journal-entree]").nth(1).locator('[role="status"]').count(),0);
      assert.deepEqual(lectures,[ordres[1].d,ordres[1].d]);
      assert.equal(await page.evaluate(()=>window.pas),0);
      assert.deepEqual(erreurs,[]);
      console.log(width,langue,cas,"Avis de rejeu dans son entrée et verdict de A visibles ensemble");
      await page.close();continue;
    }
    if(cas==="409"){
      const motif=page.locator("[data-planche-agent-proposition-indeterminee]");
      for(let n=2;n<=3;n++){
        const reponse=page.waitForResponse(r=>r.url().endsWith("/relire-selection")&&r.status()===409);
        assert.equal(await reprendre.innerText(),langue==="fr"?"Relire la décision":"Check decision again");
        const requete=page.waitForRequest(r=>r.url().endsWith("/relire-selection"));
        await reprendre.click();
        await requete;
        let disponiblePendant=false;
        const actualisation=page.waitForResponse(r=>r.url().endsWith("/propositions/p"));
        if(n===2){
          await page.locator('[data-planche-agent-proposition="autre"]').click();
          disponiblePendant=await choix.isEnabled();
          if(disponiblePendant){
            await choix.selectOption("1");
            assert(await boutons.nth(1).isEnabled());
          }
          liberer();
        }
        await Promise.all([reponse,actualisation]);
        if(n===2){
          // Attendre le rafraîchissement consécutif au verdict avant de contrôler B.
          assert(disponiblePendant,"B doit être disponible pendant la relecture de A");
          await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
          assert.equal(await choix.inputValue(),"1");
          assert.equal(await page.locator("[data-planche-agent-proposition-avis]").count(),0);
          assert.equal(await motif.count(),0);
          await page.locator('[data-planche-agent-proposition="essai"]').click();
        }
        await page.locator("[data-planche-agent-proposition-reconcilier]:enabled").waitFor();
        assert.equal(lectures.length,n);
      }
      await page.locator('[data-planche-agent-proposition="autre"]').click();
      assert(await choix.isEnabled(),"Une issue en attente ne doit pas bloquer une autre proposition");
      await choix.selectOption("1");
      assert(await boutons.nth(1).isEnabled());
      await page.locator('[data-planche-agent-proposition="essai"]').click();
      await motif.filter({hasText:langue==="fr"?/Issue indéterminée.*indisponible/:/Outcome undetermined.*unavailable/}).waitFor();
      assert(await reprendre.isEnabled());
      assert(await choix.isDisabled());
      assert.deepEqual(ordres.map(x=>x.d.choix),["refuser","accepter"]);
      assert.deepEqual(ordres.map(x=>x.path),Array(2).fill("/sandbox/agents/propositions/decider-selection"));
      assert.deepEqual(chemins,Array(3).fill("/sandbox/agents/propositions/relire-selection"));
      for(const {d} of ordres)assert.match(d.decision,/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i);
      assert.notEqual(ordres[0].d.decision,ordres[1].d.decision);
      assert.deepEqual(lectures,Array(3).fill(ordres[1].d));
      assert.equal(await page.evaluate(()=>window.pas),0);
      assert.deepEqual(erreurs,[]);
      console.log(width,langue,"Trois 409, autre sélection disponible et reprise préservée");
      await page.close();
      continue;
    }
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
