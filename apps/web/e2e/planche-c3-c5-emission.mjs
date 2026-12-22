// CHROMIUM_PATH=/usr/bin/chromium node apps/web/e2e/planche-c3-c5-emission.mjs
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";
import {chromium} from "playwright";

const {outputFiles}=await build({
  stdin:{resolveDir:fileURLToPath(new URL("../src/",import.meta.url)),loader:"tsx",contents:`
    import {createRoot} from "react-dom/client";
    import {LANGUE} from "./lib/i18n";
    import {Traducteur} from "./lib/i18n/traduire";
    import {demarrerTraductionDom} from "./lib/i18n/dom";
    import en from "./lib/i18n/en.json";
    import {EmissionJalonC5} from "./modules/sandbox/planche/planche-c3-c5-emission";
    import {creerFeuille,modeleVide,poserJalon,poserRevision,registreVide,contenuJalon,lireZip,sha256Hex} from "@parcours/sandbox-planche-model";
    if(LANGUE==="en")demarrerTraductionDom(new Traducteur(en));
    const date="2026-12-20T09:10:00.000Z";
    const f=creerFeuille(modeleVide(),{numero:"A101",nom:"Plan initial"});
    const a=poserRevision(f.modele,{indice:"A",statut:"Partagé"}).modele;
    const {jalon,contenu}=poserJalon(registreVide(),a,{id:"j1",nom:"Premier",date});
    const b=poserRevision(a,{indice:"B",statut:"Brouillon"}).modele;
    const avant=contenuJalon(b);
    window.temoin={contenu,avant,actuel:()=>contenuJalon(b),empreinte:jalon.empreinte};
    const root=createRoot(document.querySelector("main"));
    const telecharger=async(blob,nom)=>{
      const zip=new Uint8Array(await blob.arrayBuffer());
      const fichier=lireZip(zip).find(e=>e.nom==="manifeste.txt");
      window.sortie={nom,sha256:sha256Hex(zip),manifeste:sha256Hex(fichier.donnees),texte:new TextDecoder().decode(fichier.donnees)};
      const lien=document.createElement("a");lien.href=URL.createObjectURL(blob);lien.download=nom;lien.click();
    };
    window.formats=sorties=>root.render(<EmissionJalonC5 planche="p" jalons={[jalon,{...jalon,id:"j2"}]}
      options={{jeu:"Essai",destinataire:"",schema:"IFC4",sorties}} telecharger={telecharger}/>);
    window.formats(["pdf","png"]);
  `},jsx:"automatic",bundle:true,outfile:"test.js",write:false,format:"esm",external:["node:module"],
  define:{"process.env.NODE_ENV":'"production"'},
});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try{
  for(const [width,langue] of [[1280,"fr"],[390,"en"]]){
    const page=await browser.newPage({viewport:{width,height:844}});
    page.setDefaultTimeout(10000);
    const erreurs=[],appels=[];
    page.on("pageerror",e=>{erreurs.push(e.message);console.error(e.message);});
    await page.addInitScript(l=>localStorage.setItem("fadi.langue",l),langue);
    let contenu,piece,archive,droit=true,verifie=false,substitution=false,exporter=true;
    const projet="/sandbox/planches/emissions/projets/projet";
    const droits=()=>({deposer:true,verifier:verifie,approuver:true,publier:droit,exporter});
    const actions=[];
    await page.route("**/*",route=>{
      const req=route.request(),path=new URL(req.url()).pathname;
      if(path==="/")return route.fulfill({contentType:"text/html",body:'<link rel="stylesheet" href="/test.css"><main></main><script type="module" src="/test.js"></script>'});
      if(path==="/test.css")return route.fulfill({contentType:"text/css",body:outputFiles.find(f=>f.path.endsWith(".css")).text});
      if(path==="/test.js")return route.fulfill({contentType:"application/javascript",body:outputFiles.find(f=>f.path.endsWith(".js")).text});
      if(path==="/projects")return route.fulfill({json:[{id:"projet",code:"A",name:"Essai",role:"proprietaire"}]});
      if(path===projet&&req.method()==="GET")return route.fulfill({json:{droits:droits(),pieces:piece?[piece]:[]}});
      if(path===projet&&req.method()==="POST"){
        archive=req.postDataBuffer();
        const d=JSON.parse(decodeURIComponent(req.headers()["x-fadi-emission"]));
        piece={...d,id:"piece",nom:"Emission.zip",decisions:[]};
        return route.fulfill({json:{id:piece.id}});
      }
      if(path===projet+"/piece/decisions"){
        const d=req.postDataJSON();
        actions.push(d);
        if(!droits()[d.etape])return route.fulfill({status:403,json:{error:"droits"}});
        piece.decisions.push({...d,auteur:"auteur",nom:"Essai",deposant:true,date:new Date().toISOString()});
        piece.valides={...piece.valides,[d.etape]:true};
        return route.fulfill({json:{id:"piece"}});
      }
      if(path===projet+"/piece/contenu")return route.fulfill({json:{sha256:piece.sha256,manifeste:piece.manifeste,fichiers:[
        {nom:"Essai-plan.pdf",type:"PDF",contenu:"1 feuille",taille:820000,sha256:"c".repeat(64)},{nom:null,type:"DXF",contenu:null,taille:1400,sha256:"d".repeat(64)}]}});
      if(path===projet+"/piece/archive")return route.fulfill({contentType:"application/zip",body:substitution?Buffer.from("autre"):archive});
      appels.push([req.method(),path]);
      if(path==="/sandbox/planches/p/jalons/j1")return route.fulfill({json:{contenu}});
      return route.fulfill({status:404,json:{}});
    });
    await page.goto("http://localhost/");
    const source=page.locator("[data-jalon-source]"),preparer=page.locator("[data-preparer-jalon]");
    await source.selectOption("j1");
    contenu=await page.evaluate(()=>window.temoin.contenu);
    assert(await preparer.isDisabled());
    // Règle d'or (revue Codex de #838) : commande du registre, pictogramme propre et raccourci en info-bulle.
    assert.equal(await preparer.getAttribute("data-planche-commande"),"preparer-jalon");
    assert.match(await preparer.getAttribute("title"),langue==="fr"?/^Ctrl\+Maj\+Espace, Maj\+I, Y$/:/^Ctrl\+Shift\+Space, Shift\+I, Y$/);
    assert.equal(await preparer.locator("kbd").count(),0);
    assert.equal(await preparer.locator("svg").count(),1);
    await page.getByRole("status").filter({hasText:langue==="fr"?/Sans vue/:/An image requires/}).waitFor();
    await page.evaluate(()=>window.formats(["pdf","dxf"]));
    await source.selectOption("j2");
    await preparer.click();
    await page.getByRole("alert").filter({hasText:langue==="fr"?/contenu du jalon/:/milestone content/}).waitFor();
    await source.selectOption("j1");
    await preparer.click();
    const bouton=page.getByRole("button",{name:langue==="fr"?"Télécharger le jeu préparé":"Download prepared set"});
    const [fichier]=await Promise.all([page.waitForEvent("download"),bouton.click()]);
    const r=await page.evaluate(()=>window.sortie);
    assert.equal(fichier.suggestedFilename(),r.nom);
    assert.equal(createHash("sha256").update(await readFile(await fichier.path())).digest("hex"),r.sha256);
    assert(r.texte.includes("Indice : A")&&r.texte.includes("Premier-Essai-Plan-initial.dxf"));
    assert(await page.evaluate(()=>window.temoin.avant===window.temoin.actuel()&&window.sortie.texte.includes(window.temoin.empreinte)));
    assert.deepEqual(appels,[["GET","/sandbox/planches/p/jalons/j2"],["GET","/sandbox/planches/p/jalons/j1"]]);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    // Aucune empreinte à l'écran hors des références techniques, pliées ; un bouton les copie ensemble.
    const visibles=async()=>/[0-9a-f]{12}/.test(await page.locator("main").innerText());
    assert(!await visibles());
    const references=page.locator('[data-section-pliable="references-techniques"]').first();
    await references.locator("summary").click();
    await references.getByText(r.sha256).waitFor();
    await references.locator("[data-copier-references]").click();
    await references.getByRole("status").waitFor();
    await references.locator("summary").click();
    const publier=page.locator("[data-publier-jalon]");
    assert(await publier.isDisabled());
    await page.locator("[data-projet-emission]").selectOption("projet");
    await page.locator("[data-partager-jalon]").click();
    const commande=(fr,en)=>page.getByRole("button",{name:langue==="fr"?fr:en,exact:true});
    await page.getByRole("status").filter({hasText:langue==="fr"?/réservée au propriétaire du projet et à ses approbateurs/:/reserved for the project owner and/}).waitFor();
    assert.equal(await page.locator('[data-section-pliable="decisions-piece"]').getAttribute("open"),null);
    const verifier=commande("Confirmer la vérification","Confirm verification");
    await verifier.waitFor();
    assert(await verifier.isDisabled());
    assert(await publier.isDisabled());
    assert.equal(piece.georef,false);
    assert.equal(createHash("sha256").update(archive).digest("hex"),r.sha256);
    // Trois gestes distincts, même pour qui a tous les droits ; le déposant qui vérifie est dit en clair.
    verifie=true;
    await commande("Actualiser les pièces","Refresh files").click();
    await page.locator("[data-publier-jalon]:disabled").waitFor();
    for(const [etape,fr,en] of [["verifier","Confirmer la vérification","Confirm verification"],["approuver","Approuver la pièce","Approve file"]]){
      await commande(fr,en).click();
      await page.locator(`[data-etape="${etape}"]`).filter({hasText:langue==="fr"?/Confirmée/:/Confirmed/}).waitFor();
      assert.deepEqual(actions.at(-1),{etape,accord:true,sha256:piece.sha256,manifeste:piece.manifeste});
    }
    const deposant=page.locator("[data-verifie-par-deposant]");
    assert.equal(await deposant.count(),1);
    assert.equal(await deposant.innerText(),langue==="fr"?"Vérifié par la personne qui a déposé le paquet.":"Verified by the person who submitted the package.");
    await publier.click();
    await page.locator('[data-etape="publier"]').filter({hasText:langue==="fr"?/Confirmée/:/Confirmed/}).waitFor();
    assert.deepEqual(actions.map(x=>x.etape),["verifier","approuver","publier"]);
    actions.length=0;verifie=false;
    // Signatures dont les auteurs ont perdu leur droit, vues par qui ne peut pas vérifier.
    piece.decisions=["verifier","approuver"].map(etape=>({etape,accord:true,auteur:etape,date:new Date().toISOString()}));
    piece.valides={verifier:false,approuver:false,publier:false};
    await commande("Actualiser les pièces","Refresh files").click();
    const approbation=page.locator('[data-etape="approuver"]');
    await approbation.filter({hasText:langue==="fr"?/Prérequis non valides/:/Invalid prerequisites/}).waitFor();
    const historique=page.locator('[data-etape="verifier"]');
    assert.match(await historique.innerText(),langue==="fr"?/Non évaluée/:/Not evaluated/);
    assert.doesNotMatch(await historique.innerText(),/Prérequis non valides|Invalid prerequisites/);
    assert.equal(await historique.locator("span[translate=no]").count(),1);
    const motif=await publier.evaluate(b=>document.getElementById(b.getAttribute("aria-describedby"))?.textContent);
    assert.equal(motif,langue==="fr"?"La vérification est réservée au propriétaire du projet et à ses approbateurs.":"Verification is reserved for the project owner and approvers.");
    assert.doesNotMatch(await approbation.innerText(),/Confirmée|Confirmed/);
    assert(await publier.isDisabled());
    piece.decisions[1].accord=false;
    await commande("Actualiser les pièces","Refresh files").click();
    await approbation.filter({hasText:langue==="fr"?/Refusée/:/Refused/}).waitFor();
    assert.match(await approbation.innerText(),langue==="fr"?/Prérequis non valides/:/Invalid prerequisites/);
    assert.deepEqual(actions,[]);
    const figer=commande("Télécharger la pièce figée","Download frozen file");
    const [relue]=await Promise.all([page.waitForEvent("download"),figer.click()]);
    assert.deepEqual(await readFile(await relue.path()),archive);
    // Un signataire sans droit d'export lit la composition ; il ne télécharge pas la pièce.
    exporter=false;
    await commande("Actualiser les pièces","Refresh files").click();
    await page.getByText(langue==="fr"?/avant de signer/:/before signing/).waitFor();
    assert(await figer.isDisabled());
    await page.locator("[data-composition-paquet]").click();
    const composition=page.locator("[data-composition-fichiers]");
    await composition.getByText("Essai-plan.pdf").waitFor();
    assert(!await visibles());
    await composition.getByText(langue==="fr"?/Fichier 2 \(DXF\) · Nom non montré/:/File 2 \(DXF\) · Name not shown/).waitFor();
    if(process.env.CAPTURES)await page.screenshot({path:`${process.env.CAPTURES}/composition-${width}-${langue}.png`,fullPage:true});
    exporter=true;
    await commande("Actualiser les pièces","Refresh files").click();
    assert.equal(await page.locator("[data-preparer-jalon]").getAttribute("aria-keyshortcuts"),null);
    substitution=true;
    await figer.click();
    await page.getByRole("alert").filter({hasText:langue==="fr"?/empreintes/:/hashes/}).waitFor();
    console.log(width,langue,"Trois signatures distinctes, déposant dit en clair, approbation historique invalidée, relecture exacte et substitution refusée");
    await page.evaluate(()=>window.formats(["pdf"]));
    await bouton.waitFor({state:"detached"});
    await page.evaluate(()=>window.formats(["ifc"]));
    const repere=page.locator("[data-repere-jalon]");
    assert.equal(await repere.inputValue(),"");
    assert(await preparer.isDisabled());
    await repere.selectOption("geo");
    await preparer.click();
    await page.getByRole("alert").filter({hasText:langue==="fr"?/aucun point de base/:/no base point/}).waitFor();
    await repere.selectOption({label:langue==="fr"?"Repère local":"Local coordinate system"},{timeout:5000});
    assert.equal(await repere.inputValue(),"local");
    await page.getByRole("alert").waitFor({state:"detached"});
    assert(await preparer.isEnabled());
    await source.selectOption("j2");
    assert.equal(await repere.inputValue(),"");
    assert(await preparer.isDisabled());
    assert.deepEqual(erreurs,[]);
    console.log(width,langue,"PNG sans vue et jalon absent refusés, archive A vérifiée, B intact, changement de jeu pris en compte");
    await page.close();
  }
}finally{await browser.close();}
