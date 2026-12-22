// Banc autonome. Le scénario de publication valide ne change pas la capacité g4 du serveur.
import assert from "node:assert/strict";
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
    import {DiffusionC5} from "./modules/sandbox/planche/planche-c3-c5-diffusion";
    import {ecrireZip,sha256Hex} from "@parcours/sandbox-planche-model";
    if(LANGUE==="en")demarrerTraductionDom(new Traducteur(en));
    const donnees=new TextEncoder().encode("témoin");
    const zip=ecrireZip([{nom:"manifeste.txt",donnees}],new Date("2026-12-21T00:00:00Z"));
    window.piece={id:"piece",nom:"Dossier.zip",indice:"D",sha256:sha256Hex(zip),manifeste:sha256Hex(donnees)};
    window.zip=[...zip];
    createRoot(document.querySelector("main")).render(<DiffusionC5 demande={1}
      telecharger={async blob=>{window.sortie=sha256Hex(new Uint8Array(await blob.arrayBuffer()));}}/>);
  `},jsx:"automatic",bundle:true,write:false,outfile:"test.js",format:"esm",external:["node:module"],define:{"process.env.NODE_ENV":'"production"'},
});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try{
  for(const [width,langue] of [[1280,"fr"],[390,"en"]]){
    const page=await browser.newPage({viewport:{width,height:844}});
    const erreurs=[];
    page.on("pageerror",e=>erreurs.push(e.message));
    await page.addInitScript(l=>localStorage.setItem("fadi.langue",l),langue);
    let piece,archive,publie=false,mien=false,corrompu=false;
    const projet="/sandbox/planches/emissions/projets/projet";
    const comptes=[{id:"compte-b",nom:"Destinataire"},{id:"compte-c",nom:"Destinataire"}],acces=[];
    await page.route("**/*",route=>{
      const req=route.request(),path=new URL(req.url()).pathname;
      if(path==="/")return route.fulfill({contentType:"text/html",body:'<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/test.css"><main></main><script type="module" src="/test.js"></script>'});
      if(path==="/test.js")return route.fulfill({contentType:"application/javascript",body:outputFiles.find(f=>f.path.endsWith(".js")).text});
      if(path==="/test.css")return route.fulfill({contentType:"text/css",body:outputFiles.find(f=>f.path.endsWith(".css")).text});
      if(path==="/projects")return route.fulfill({json:[{id:"projet",code:"A",name:"Essai",role:"proprietaire"}]});
      if(path===projet)return route.fulfill({json:{pieces:[{decisions:[],...piece}]}});
      if(path!==projet+"/piece/diffusion")return route.fulfill({status:404,json:{}});
      const {operation:o,manifeste,sha256}=req.postDataJSON();
      assert.equal(manifeste,piece.manifeste);assert.equal(sha256,piece.sha256);
      if(o.action==="suivi")return route.fulfill({json:{gerer:!mien,publicationValide:publie,comptes,
        decisions:publie?["verifier","approuver","publier"].map(etape=>({etape,accord:true,auteur:"compte-a",nom:"Essai",deposant:true,date:"2026-12-22T08:00:00.000Z"})):[],
        valides:{verifier:publie,approuver:publie,publier:publie},
        acces:mien?acces.filter(x=>x.destinataire==="compte-c").map(x=>({...x,mien:true})):acces}});
      assert(publie);
      if(o.action==="verifier")return route.fulfill({json:{comptes:comptes.filter(x=>o.comptes.includes(x.id))}});
      if(o.action==="diffuser")for(const id of o.comptes)acces.push({id,destinataire:id,date:new Date().toISOString(),lectures:0});
      if(o.action==="revoquer")acces.find(x=>x.id===o.acces).revoque=new Date().toISOString();
      if(o.action==="lire"){
        assert.equal(o.acces,"compte-c");
        return route.fulfill({contentType:"application/zip",body:corrompu?Buffer.from("autre"):archive});
      }
      return route.fulfill({json:{}});
    });
    await page.goto("http://localhost/");
    piece=await page.evaluate(()=>window.piece);
    archive=Buffer.from(await page.evaluate(()=>window.zip));
    const panel=page.locator("[data-c5-diffusion]"),select=panel.locator("select");
    const bouton=(fr,en)=>panel.getByRole("button",{name:langue==="fr"?fr:en,exact:true});
    await select.nth(0).selectOption("projet");
    await select.nth(1).selectOption("piece");
    const actualiser=bouton("Actualiser les accès","Refresh access");
    const envoyer=bouton("Diffuser ce paquet","Distribute this package");
    await panel.getByText(langue==="fr"?"Aucun accès accordé.":"No access granted.").waitFor();
    assert(await envoyer.isDisabled());
    const cache=/piece\b|compte-[bc]|[a-f0-9]{64}/;
    assert.doesNotMatch(await panel.innerText(),cache,"Aucun identifiant ni empreinte hors des références techniques");
    assert.match(await panel.locator("[data-c5-manque]").innerText(),langue==="fr"?/Il manque la vérification.*approbateur/:/Verification is missing.*approver/);
    publie=true;
    await actualiser.click();
    await panel.locator("[data-c5-verification] [data-verifie-par-deposant]").waitFor();
    assert.equal(await panel.locator("[data-c5-manque]").count(),0);
    await select.nth(2).selectOption(["compte-b","compte-c"]);
    const verifier=bouton("Vérifier les accès","Check access");
    assert.deepEqual((await select.nth(2).locator("option").allInnerTexts()).map(x=>x.trim()),["Destinataire (1)","Destinataire (2)"],"Deux homonymes restent distincts");
    await verifier.click();
    await panel.getByText(langue==="fr"?"Lecture et téléchargement":"Reading and downloading").waitFor();
    assert.equal(acces.length,0);
    await select.nth(2).selectOption(["compte-b"]);
    assert(await envoyer.isDisabled());
    await select.nth(2).selectOption(["compte-b","compte-c"]);
    await verifier.click();await envoyer.click();
    const retirer=bouton("Révoquer cet accès","Revoke this access");
    await retirer.nth(1).waitFor();await retirer.first().click();
    const revoque=panel.locator("article",{has:page.locator(".c5-revoque")});
    await revoque.waitFor();
    assert.match(await revoque.innerText(),langue==="fr"?/Révoqué le/:/Revoked on/);
    assert.equal(await revoque.locator("button").count(),0,"Un accès révoqué n'a plus de bouton");
    assert.equal(await panel.locator('[data-c5-telechargements="0"]').first().innerText(),langue==="fr"?"Aucun téléchargement":"No downloads");
    assert.equal(await retirer.count(),1);
    assert.doesNotMatch(await panel.innerText(),cache);
    const references=panel.locator('[data-section-pliable="references-techniques"]');
    assert(!await references.evaluate(e=>e.open));
    await references.locator("summary").click();
    assert.match(await references.innerText(),/Destinataire \(2\) : compte-c/);
    assert.match(await references.innerText(),/[a-f0-9]{64}/);
    await references.locator("summary").click();
    for(const b of await panel.locator("button:visible,select:visible,summary:visible").all()){
      const h=(await b.boundingBox()).height;
      assert(h>=43.5,"Cible de 44 px : "+await b.innerText()+" "+h);
    }
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    mien=true;await actualiser.click();
    const lire=bouton("Télécharger le paquet","Download the package");
    corrompu=true;await lire.click();await panel.getByRole("alert").waitFor();
    assert.equal(await page.evaluate(()=>window.sortie),undefined);
    corrompu=false;await actualiser.click();await lire.click();
    await page.waitForFunction(()=>window.sortie===window.piece.sha256);
    assert.deepEqual(erreurs,[]);await page.close();
    console.log(width,langue,"Publication, aperçu, changement de sélection, révocation et empreintes OK");
  }
}finally{await browser.close();}
