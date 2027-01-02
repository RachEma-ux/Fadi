// T03. Hôte G17 avec témoin synthétique, sans WebGL. Le stockage réel est testé séparément sur PostGIS.
import { chromium } from "playwright";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { deplierSection } from "./lib-gde-sections.mjs";
const zone={id:"t03",revision:1,nature:"zone",nom:"T03",provenance:"dessin",
  geometrie:{type:"Polygon",coordinates:[[[0,0],[0,0.01],[0.01,0.01],[0,0]]]}};
const serveur=await createServer({appType:"custom",root:fileURLToPath(new URL("../",import.meta.url)),configFile:false,
  esbuild:{jsx:"automatic"},server:{host:"127.0.0.1",port:0,hmr:false},optimizeDeps:{force:true,entries:["e2e/geodata-g17-hote.tsx"]}});
await serveur.listen();
const origine=serveur.resolvedUrls.local[0];
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--disable-webgl"]});
try{
  for(const lang of ["fr","en"])for(const width of [1280,390]){
    const page=await browser.newPage({viewport:{width,height:844}});
    const erreurs=[],mesures=[],versions=[];
    page.on("pageerror",e=>erreurs.push(e.message));
    const t=(a,b)=>lang==="fr"?a:b;
    await page.route(origine+"t03",r=>r.fulfill({contentType:"text/html",body:
      `<!doctype html><html lang="${lang}"><meta name="viewport" content="width=device-width,initial-scale=1"><body><script type="module" src="/e2e/geodata-g17-hote.tsx"></script></body></html>`}));
    await page.route("**/geodata/api/**",r=>{
      const path=new URL(r.request().url()).pathname.split("/api/")[1];
      const ok=json=>r.fulfill({json});
      if(path==="zones")return ok({zones:[zone]});
      if(path==="cartes/temoin")return ok({composition:{couches:[]}});
      if(path==="diagrammes"&&r.request().method()==="GET")return ok({revisions:versions});
      if(path==="diagrammes"){
        const input=r.request().postDataJSON();
        if(input.precedent&&input.precedent.revision!==versions.length)
          return r.fulfill({status:409,json:{revisionCourante:versions.length,error:"conflit"}});
        versions.push({...input,id:"essai",revision:versions.length+1,etat:"brouillon",creeLe:new Date().toISOString()});
        return ok(versions.at(-1));
      }
      if(path==="diagrammes/essai/publier"){
        assert.equal(r.request().postDataJSON().attendue,versions.length);
        versions.push({...versions.at(-1),revision:versions.length+1,etat:"publie"});
        return ok(versions.at(-1));
      }
      if(path.startsWith("diagrammes/essai/"))return ok(versions[Number(path.split("/")[2])-1]);
      mesures.push(path);return r.fulfill({status:404});
    });
    await page.goto(origine+"t03");
    await page.locator("[data-gd-diagramme]").click();
    const d=page.getByRole("dialog"),select=d.locator("section select");
    const btn=(fr,en)=>d.getByRole("button",{name:t(fr,en),exact:true});
    const sauver=btn("Enregistrer le brouillon","Save draft"),publication=btn("Publier","Publish");
    await select.waitFor();
    assert(await publication.isVisible()&&await publication.isDisabled());
    await select.selectOption("cercle");
    await btn("Annuler","Undo").click();assert.equal(await select.inputValue(),"rectangle");
    await btn("Rétablir","Redo").click();assert.equal(await select.inputValue(),"cercle");
    await btn("Descendre la couche","Move layer down").first().click();
    await btn("Afficher la couche","Show layer").first().click();
    await sauver.click();
    await d.getByText(t("Brouillon enregistré","Draft saved"),{exact:true}).waitFor();
    assert.equal(versions[0].traces[0].type,"contour");assert.equal(versions[0].traces[0].visible,false);
    versions.push({...versions[0],revision:2,mode:"polygone"});
    await select.selectOption("rectangle");await sauver.click();
    await btn("Comparer","Compare").click();
    await d.getByText(t("Brouillon local","Local draft"),{exact:true}).waitFor();
    assert.equal(await select.inputValue(),"rectangle");
    await btn("Recharger","Reload").click();
    await btn("Confirmer le rechargement","Confirm reload").click();
    await d.getByText(t("Révision ouverte","Revision opened"),{exact:true}).waitFor();
    assert.equal(await select.inputValue(),"polygone");
    await publication.click();await btn("Confirmer la publication","Confirm publication").click();
    await d.locator("section select:disabled").waitFor();
    assert.equal(versions.length,3);
    await btn("Révisions","Revisions").click();await deplierSection(d,"revisions");
    await btn("Actualiser les sources","Refresh sources").click();
    await btn("Confirmer l’actualisation","Confirm refresh").click();
    assert.equal(versions.length,3);
    await btn("Rouvrir","Reopen").click();await d.locator(".gd-choix-revision").first().click();
    await btn("Confirmer le rechargement","Confirm reload").click();
    await d.getByText(t("Révision ouverte","Revision opened"),{exact:true}).waitFor();
    assert.equal(await select.inputValue(),"cercle");
    assert.equal(versions[2].mode,"polygone");
    assert(await d.evaluate(el=>el.scrollWidth<=el.clientWidth));
    assert.deepEqual(mesures,[]);assert.deepEqual(erreurs,[]);
    await page.close();console.log("T03",lang,width,"OK");
  }
}finally{await browser.close();await serveur.close();}
