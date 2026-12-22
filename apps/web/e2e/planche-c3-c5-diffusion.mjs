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
  `},jsx:"automatic",bundle:true,write:false,format:"esm",external:["node:module"],define:{"process.env.NODE_ENV":'"production"'},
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
    const comptes=[{id:"b",nom:"B"},{id:"c",nom:"C"}],acces=[];
    await page.route("**/*",route=>{
      const req=route.request(),path=new URL(req.url()).pathname;
      if(path==="/")return route.fulfill({contentType:"text/html",body:'<main></main><script type="module" src="/test.js"></script>'});
      if(path==="/test.js")return route.fulfill({contentType:"application/javascript",body:outputFiles[0].text});
      if(path==="/projects")return route.fulfill({json:[{id:"projet",code:"A",name:"Essai",role:"proprietaire"}]});
      if(path===projet)return route.fulfill({json:{pieces:[piece]}});
      if(path!==projet+"/piece/diffusion")return route.fulfill({status:404,json:{}});
      const {operation:o,manifeste,sha256}=req.postDataJSON();
      assert.equal(manifeste,piece.manifeste);assert.equal(sha256,piece.sha256);
      if(o.action==="suivi")return route.fulfill({json:{gerer:!mien,publicationValide:publie,comptes,
        acces:mien?acces.filter(x=>x.destinataire==="c").map(x=>({...x,mien:true})):acces}});
      assert(publie);
      if(o.action==="verifier")return route.fulfill({json:{comptes:comptes.filter(x=>o.comptes.includes(x.id))}});
      if(o.action==="diffuser")for(const id of o.comptes)acces.push({id,destinataire:id,date:new Date().toISOString(),lectures:0});
      if(o.action==="revoquer")acces.find(x=>x.id===o.acces).revoque=new Date().toISOString();
      if(o.action==="lire"){
        assert.equal(o.acces,"c");
        return route.fulfill({contentType:"application/zip",body:corrompu?Buffer.from("autre"):archive});
      }
      return route.fulfill({json:{}});
    });
    await page.goto("http://localhost/");
    await page.addStyleTag({path:fileURLToPath(new URL("../src/modules/sandbox/planche/planche-c3-consultation.css",import.meta.url))});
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
    publie=true;
    await actualiser.click();
    await select.nth(2).selectOption(["b","c"]);
    const verifier=bouton("Vérifier les accès","Check access");
    await verifier.click();
    await panel.getByText(langue==="fr"?"Lecture et téléchargement":"Reading and downloading").waitFor();
    assert.equal(acces.length,0);
    await select.nth(2).selectOption(["b"]);
    assert(await envoyer.isDisabled());
    await select.nth(2).selectOption(["b","c"]);
    await verifier.click();await envoyer.click();
    const retirer=bouton("Révoquer cet accès","Revoke this access");
    await retirer.nth(1).waitFor();await retirer.first().click();
    await panel.getByText(langue==="fr"?"Accès révoqué le":"Access revoked on").waitFor();
    assert.equal(await retirer.count(),1);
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
