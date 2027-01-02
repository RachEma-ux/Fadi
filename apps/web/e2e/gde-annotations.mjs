import { chromium } from "playwright";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { deplierSection } from "./lib-gde-sections.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";
// T08, valeurs et géométrie synthétiques réservées à cette recette.
function triangle(cote){const o=[0,0];return [o,[0,cote],[cote,cote],o];}
const zone={id:"t08",revision:1,nature:"zone",nom:"Témoin synthétique T08",geometrieReparee:false,
  provenance:"dessin",geometrie:{type:"Polygon",coordinates:[triangle(0.01)]}};
const coucheId="c",versionId="v",source="T08";
const couche={coucheId,versionId,opacite:1,visible:true,filtre:null,style:{mode:"simple",couleur:"#146464"}};
const ancre=[0.004,0.006];
const options=["illustratif","estime","mesure","calcule"].map((statut,i)=>({coucheId,versionId,
  preuve:!i?{statut,source}:{statut,source,methode:"T08",versionMethode:"v1",titre:"T08",indicateurId:"i"+i,
    code:"t08",unite:"m",valeur:i===2?0:i,position:ancre}}));
// Preuves de remplacement, une par essai : jamais vues avant, donc absentes de l'historique relu.
for(const i of [4,5])options.push({...options[3],preuve:{...options[3].preuve,indicateurId:"i"+i,valeur:i}});
const serveur=await createServer({appType:"custom",root:fileURLToPath(new URL("../",import.meta.url)),configFile:false,
  esbuild:{jsx:"automatic"},server:{host:"127.0.0.1",port:0,hmr:false},optimizeDeps:{force:true,entries:["e2e/geodata-g17-hote.tsx"]}});
await serveur.listen();
const origine=serveur.resolvedUrls.local[0];
const browser=interceptionStable(await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--enable-unsafe-swiftshader"]}));
const ecarts=[];
try{
  for(const lang of ["fr","en"])for(const width of [1280,390]){
    const page=await browser.newPage({viewport:{width,height:844}});
    page.setDefaultTimeout(20000);
    const erreurs=[],mesures=[],versions=[];
    let catalogue="complet";
    page.on("pageerror",e=>erreurs.push(e.message));
    const t=(a,b)=>lang==="fr"?a:b;
    await page.route(origine+"t03",r=>r.fulfill({contentType:"text/html",body:
      `<!doctype html><html lang="${lang}"><meta name="viewport" content="width=device-width,initial-scale=1"><body><script type="module" src="/e2e/geodata-g17-hote.tsx"></script></body></html>`}));
    await page.route("**/geodata/api/**",r=>{
      const path=new URL(r.request().url()).pathname.split("/api/")[1];
      const ok=json=>r.fulfill({json});
      if(path==="zones")return ok({zones:[zone]});
      if(path==="cartes/temoin")return ok({composition:{couches:[couche]}});
      if(path==="couches/c")return ok({id:coucheId,titre:source,raster:null,version:{
        id:versionId,etat:"publiee",attribution:source,licence:"Test",source:{titre:source},libelle:source,
        qualification:{etat:"qualifiee"},empreinte:"a".repeat(64),crsSource:"CRS84",
        droits:{consultation:"autorise",tuiles:"autorise",stockage:"autorise"}}});
      if(path.startsWith("tuiles/"))return r.fulfill({status:204});
      if(path==="diagrammes/reperes"){
        if(catalogue==="refus")return r.fulfill({status:404,json:{error:"not_found"}});
        return ok({ancre,options:catalogue==="vide"?[]:options});
      }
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
    await btn("Annotations","Annotations").click();
    const onglets=d.locator("nav button");
    assert.equal(await onglets.count(),8); // + Catalogue thématique (GDE-L09), + Exporter en GLB (GDE-L11)
    for(const b of await onglets.all()){
      assert.ok(await b.isVisible());assert.equal(await b.locator("svg, img").count(),1); // GLB : pictogramme du menu (img)
      const rect=await b.boundingBox();assert.ok(rect.x>=0&&rect.x+rect.width<=width);
    }
    await btn("Ajouter","Add").click();
    const marque=d.locator("[data-gd-repere]"), preuve=d.locator(".gd-justification");
    const choix=d.locator(".gd-annotation select").first();
    await marque.waitFor();
    assert.match(await preuve.innerText(),/Non évaluée|Not evaluated/);
    for(const [i,label] of [t("Illustratif","Illustrative"),t("Estimé","Estimated"),t("Mesuré","Measured"),t("Calculé","Calculated")].entries()){
      await choix.selectOption(String(i));
      await preuve.getByText(label,{exact:true}).waitFor();
      assert.ok((await marque.locator(".gd-repere-texte").innerText()).includes(label));
      assert.ok((await d.locator(".gd-reperes").innerText()).includes(label));
    }
    await choix.selectOption("2");
    assert.match(await preuve.innerText(),/0 m/);
    await btn("Déplacer","Move").click();
    await page.keyboard.press("ArrowLeft");
    assert.match(await preuve.innerText(),/Non évaluée|Not evaluated/);
    await btn("Annuler","Undo").click();
    assert.match(await preuve.innerText(),/0 m/);
    const cible=marque.locator('[role="button"]');
    await cible.scrollIntoViewIfNeeded();
    const pos=await cible.boundingBox();
    const x=pos.x+pos.width/2,y=pos.y+pos.height/2;
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-12,y,{steps:4});await page.mouse.up();
    assert.match(await preuve.innerText(),/Non évaluée|Not evaluated/);
    await btn("Annuler","Undo").click();
    await btn("Calque visible","Layer visible").click();
    await marque.waitFor({state:"detached"});
    await btn("Calque masqué","Layer hidden").click();
    await marque.waitFor();
    for(const m of ["cercle","polygone","rectangle"])await select.selectOption(m);
    await d.locator(".gd-repere-style select").selectOption("tirets");
    await sauver.click();await d.getByText(t("Brouillon enregistré","Draft saved"),{exact:true}).waitFor();
    assert.equal(versions[0].annotations[0].repere.preuve.valeur,0);
    assert.equal(versions[0].annotations[0].repere.trait,"tirets");
    await btn("Supprimer","Delete").click();
    await btn("Révisions","Revisions").click();await deplierSection(d,"revisions");
    await btn("Rouvrir","Reopen").click();await d.locator(".gd-choix-revision").first().click();
    await btn("Confirmer le rechargement","Confirm reload").click();
    await marque.waitFor();
    assert.match(await marque.locator(".gd-repere-texte").innerText(),/0 m/);
    for(const etat of ["vide","refus"]){
      catalogue="complet";
      await btn("Calques","Layers").click();
      await btn("Annotations","Annotations").click();
      await choix.selectOption("2");
      await preuve.getByText(t("Mesuré","Measured"),{exact:true}).waitFor();
      assert.match(await preuve.innerText(),/0 m/);
      await btn("Calques","Layers").click();
      catalogue=etat;
      await btn("Annotations","Annotations").click();
      await preuve.getByText(t("Non évaluée","Not evaluated"),{exact:true}).waitFor();
      assert.equal(await choix.inputValue(),"-1");
      for(const surface of [preuve,d.locator(".gd-reperes"),marque.locator(".gd-repere-texte")]){
        const texte=await surface.innerText();
        assert.ok(texte.includes(t("Non évaluée","Not evaluated")),texte);
        assert.ok(texte.includes(t("Sans preuve","No evidence")),texte);
        assert.doesNotMatch(texte,/Mesuré|Measured|0 m/);
      }
      const avant=versions.length;
      await sauver.click();
      await d.getByText(t("Brouillon enregistré","Draft saved"),{exact:true}).waitFor();
      assert.equal(versions.length,avant+1);
      assert.equal(versions.at(-1).annotations[0].repere.preuve,null);
    }
    // L08 : un repère supprimé avant le retrait de sa pièce ne reprend pas sa mesure quand Annuler le ramène.
    catalogue="complet";
    await btn("Calques","Layers").click();
    await btn("Annotations","Annotations").click();
    await choix.selectOption("2");
    await preuve.getByText(t("Mesuré","Measured"),{exact:true}).waitFor();
    await btn("Supprimer","Delete").click();
    await marque.waitFor({state:"detached"});
    await btn("Calques","Layers").click();
    catalogue="vide";
    const relecture=page.waitForResponse("**/diagrammes/reperes");
    await btn("Annotations","Annotations").click();
    assert.ok((await relecture).request().postDataJSON().references.some(x=>x.indicateurId==="i2"));
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await btn("Annuler","Undo").click();
    await marque.waitFor();
    assert.match(await marque.locator(".gd-repere-texte").innerText(),/Non évaluée|Not evaluated/);
    if((lang==="fr"&&width===1280)||(lang==="en"&&width===390)){
      const legende=d.locator(".gd-reperes button");
      let rang=2;
      for(const [status,remplacer,duo] of [
        [404,false,false],[200,false,false],[404,true,false],
        [404,true,true],[200,true,true],[404,false,true],[200,false,true],
      ]){
        catalogue="complet";
        await btn("Calques","Layers").click();
        await btn("Annotations","Annotations").click();
        await choix.selectOption("2");
        await preuve.getByText(t("Mesuré","Measured"),{exact:true}).waitFor();
        if(duo){
          if(await marque.count()===1)await btn("Ajouter","Add").click();
          else await legende.first().click();
          await choix.selectOption("1");
          await preuve.getByText(t("Estimé","Estimated"),{exact:true}).waitFor();
        }
        await btn("Calques","Layers").click();
        const url="**/diagrammes/reperes";
        const attente=Promise.withResolvers();
        await page.route(url,async route=>{
          await attente.promise;
          await route.fulfill({status,json:status===404?{error:"not_found"}:{ancre,options:[]}});
        },{times:1});
        const depart=page.waitForRequest(url);
        await btn("Annotations","Annotations").click();
        const requete=await depart;
        assert.equal(requete.method(),"POST");
        // Les preuves affichées d'abord, puis celles que seuls Annuler et Rétablir remontreraient (L08), chacune une fois.
        const affichees=duo?["i2","i1"]:["i2"],references=requete.postDataJSON().references;
        assert.deepEqual(references.slice(0,affichees.length),affichees.map(indicateurId=>({coucheId,indicateurId,code:"t08"})));
        assert.equal(new Set(references.map(x=>x.indicateurId)).size,references.length);
        if(remplacer)rang++;
        const nouvelle=options[rang].preuve;
        if(remplacer)assert.ok(!references.some(x=>x.indicateurId===nouvelle.indicateurId));
        // Témoin inverse : une nouvelle référence rend le retrait précédent caduc.
        if(remplacer)await choix.selectOption(String(rang));
        if(duo)await legende.last().click(); // La légende présente le dernier repère ajouté en premier.
        await btn("Calques","Layers").click();
        const retour=page.waitForResponse(r=>r.request()===requete);
        attente.resolve();
        await (await retour).finished();
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        const textes=await Promise.all([legende.last(),marque.locator(".gd-repere-texte")].map(el=>el.innerText()));
        const avant=versions.length;
        await sauver.click();
        await d.getByText(t("Brouillon enregistré","Draft saved"),{exact:true}).waitFor();
        assert.equal(versions.length,avant+1);
        const preuves=versions.at(-1).annotations.map(a=>a.repere.preuve);
        const envoyee=preuves[0];
        if(duo){
          assert.equal(preuves.length,2);
          assert.deepEqual(preuves[1],remplacer?nouvelle:null);
          if(remplacer)assert.ok((await legende.first().innerText()).includes(nouvelle.valeur+" m"));
          else assert.ok((await legende.first().innerText()).includes(t("Non évaluée","Not evaluated")));
        }
        if(remplacer&&!duo){
          assert.deepEqual(envoyee,nouvelle);
          for(const texte of textes)assert.ok(texte.includes(nouvelle.valeur+" m"));
        }else if(envoyee!==null||textes.some(texte=>!texte.includes(t("Non évaluée","Not evaluated"))||
          !texte.includes(t("Sans preuve","No evidence"))||/Mesuré|Measured|0 m/.test(texte))){
          ecarts.push({lang,width,status,duo,remplacer,textes,valeurs:preuves.map(p=>p?.valeur??null)});
        }
      }
    }
    assert.ok(await d.evaluate(el=>el.scrollWidth<=el.clientWidth));
    assert.deepEqual(mesures,[]);assert.deepEqual(erreurs,[]);
    await page.close();console.log("T08",lang,width,ecarts.some(e=>e.lang===lang&&e.width===width)?"ÉCHEC":"OK");
  }
  assert.deepEqual(ecarts,[]);
}finally{await browser.close();await serveur.close();}
