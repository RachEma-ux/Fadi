// T07 : témoin synthétique uniquement, aucune requête vers une source réelle.
import { createHash } from "node:crypto";
import { fromGeojsonVt } from "@maplibre/vt-pbf";
import { GeoJSONVT } from "@maplibre/geojson-vt";
import { PNG } from "pngjs";
import { chromium } from "playwright";
import { createServer } from "vite";

import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { deplierSection } from "./lib-gde-sections.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

function triangle(cote) {
  const origine=[0,0];
  return [origine,[0,cote],[cote,cote],origine];
}
function section(cote) {
  const milieu=cote/2;
  return [[0,milieu],[milieu,milieu]];
}
const cote=0.01;
const zone={id:"t07",revision:1,nature:"zone",nom:"Témoin synthétique T07",provenance:"dessin",
  geometrieReparee:false,geometrie:{type:"Polygon",coordinates:[triangle(cote)]}};
const relief={produit:"MNT",niveau:"leve-local",etiquette:"Données synthétiques — test seulement",versionId:"t07-mnt",titre:"T07",attribution:"T07",licence:{nom:"Test"},
  pas:{metres:2},referenceVerticale:{statut:"declaree",libelle:"Datum T07"},equidistance:5};
// Tuiles locales de recette. La ligne traverse le triangle synthétique.
const courbes=new GeoJSONVT({type:"Feature",properties:{altitude:5,maitresse:false},
  geometry:{type:"LineString",coordinates:section(cote)}},{maxZoom:16});
const raster=new PNG({width:256,height:256});
for(let i=0;i<raster.data.length;i+=4) raster.data.set([120,168,144,255],i);
const png=PNG.sync.write(raster);
const couches = ["alpha","beta"].map((coucheId,i) => ({ coucheId, versionId: coucheId + "-v1",
  opacite: 1, visible: true, filtre: null, style:{mode:"simple", couleur: i ? "#666699" : "#cc7711"} }));
const objets = new GeoJSONVT({type:"Feature",properties:{code:"T07"},
  geometry:{type:"Point",coordinates:section(cote)[1]}},{maxZoom:16});
const serveur = await createServer({ appType: "custom", root:fileURLToPath(new URL("../",import.meta.url)), configFile:false,
  esbuild:{jsx:"automatic"}, server:{host:"127.0.0.1",port:0,hmr:false}, optimizeDeps:{force:true,entries:["e2e/geodata-g17-hote.tsx"]} });
await serveur.listen();
const origine = serveur.resolvedUrls.local[0];
const navigateur = interceptionStable(await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--enable-unsafe-swiftshader"]}));
try {
  for (const [lang,width,existant,analytique] of [["fr",1280,true,true],["en",390,true,true],["fr",1280,true],["en",390,true],["fr",1280],["en",390],["fr",390],["en",1280]]) {
    const page = await navigateur.newPage({viewport:{width,height:width===390 ? 664 : 900}});
    const erreurs = [];
    page.on("pageerror",e => erreurs.push(e.message));
    const fr = lang === "fr";
    const revision={id:"t07-plan",revision:1,revisionZone:zone.revision,nom:zone.nom,etat:"brouillon",creeLe:new Date().toISOString()};
    const peintes=new Set();
    let saisie, correction, premier;
    // Doublure de lecture ciblée. La preuve réelle est couverte dans T07 PostGIS.
    const preuve={gabarit:{id:"superposition",version:"1"},resultats:[{empreinte:"a".repeat(64)}]};
    const envois=[];
    let refus=false, terrain=false, altitudeLue=false, courbesLues=false;
    page.setDefaultTimeout(30000);
    await page.route(origine+"g17",r=>r.fulfill({contentType:"text/html",body:
      `<!doctype html><html lang="${lang}"><meta name="viewport" content="width=device-width,initial-scale=1"><body><script type="module" src="/e2e/geodata-g17-hote.tsx"></script></body></html>`}));
    await page.route("**/geodata/api/**",r=>{
      const chemin = new URL(r.request().url()).pathname.slice("/geodata/api/".length);
      if (chemin === "zones") return r.fulfill({json:{zones:[zone]}});
      if (chemin === "cartes/temoin") return r.fulfill({json:{composition:{couches}}});
      if (chemin.startsWith("tuiles/")) {
        const [,id,z,x,y]=chemin.split("/");
        const tuile=objets.getTile(+z,+x,+y);
        if (!tuile) return r.fulfill({status:204});
        peintes.add(id);
        return r.fulfill({body:Buffer.from(fromGeojsonVt({objets:tuile})),contentType:"application/vnd.mapbox-vector-tile"});
      }
      if (chemin==="diagrammes" && r.request().method()==="GET") return r.fulfill({json:{revisions:[revision]}});
      if(chemin==="diagrammes" && r.request().method()==="POST") {
        const v=r.request().postDataJSON();
        if(analytique){
          envois.push(v);
          return r.fulfill({json:{...v,id:"t07",revision:envois.length,etat:"brouillon",definition:preuve}});
        }
        if(existant && !premier){
          premier=v;
          return r.fulfill({json:{...v,id:"t07",revision:1,etat:"brouillon"}});
        }
        if(!saisie){
          saisie=v;
          terrain=false;
          return r.fulfill({status:422,json:{error:"feuille_indisponible",motif:"terrain"}});
        }
        correction=v;
        return r.fulfill({json:{...v,id:"t07",revision:existant?2:1,etat:"brouillon"}});
      }
      if (chemin==="diagrammes/terrains") return r.fulfill({json:{jeux:terrain?[relief]:[]}});
      if (chemin.startsWith("terrain/tuiles/t07-mnt/altitude/")) {
        altitudeLue=true;
        return r.fulfill({body:png,contentType:"image/png"});
      }
      if (chemin.startsWith("terrain/courbes/t07-mnt/") && new URL(r.request().url()).searchParams.get("equidistance")==="5") {
        const [z,x,y]=chemin.split("/").slice(-3).map(Number);
        const tuile=courbes.getTile(z,x,y);
        if (!tuile) return r.fulfill({status:204});
        courbesLues=true;
        return r.fulfill({body:Buffer.from(fromGeojsonVt({courbes:tuile})),contentType:"application/vnd.mapbox-vector-tile"});
      }
      const k = couches.find(c=>chemin==="couches/"+c.coucheId);
      if (!k) return r.fulfill({status:404,json:{}});
      if (refus && k===couches[1]) return r.fulfill({status:403,json:{}});
      return r.fulfill({json:{id:k.coucheId,titre:k.coucheId,raster:null,version:{
        id:k.versionId,libelle:"Édition "+k.versionId,qualification:{etat:"qualifiee"},empreinte:"a".repeat(64),crsSource:"CRS84",etat:"publiee",source:{titre:"Source test"},attribution:"Test",licence:"Test",
        droits:{consultation:"autorise",tuiles:"autorise"}}}});
    });
    await page.goto(origine+"g17");
    await page.locator("[data-gd-diagramme]").click();
    const d = page.getByRole("dialog");
    const dessin = d.locator(".gd-diagramme-plan");
    const bouton=(a,b)=>d.getByRole("button",{name:fr?a:b,exact:true});
    async function couleur(mode) {
      const limite=Date.now()+20000;
      do {
        const {data}=PNG.sync.read(await dessin.screenshot({style:".gd-diagramme-plan svg {visibility:hidden!important}"}));
        for(let i=0;i<data.length;i+=4) {
          const [r,g,b]=[data[i],data[i+1],data[i+2]];
          if(mode==="alpha"?r===204&&g===119&&b===17:r===102&&g===102&&b===153){console.log(mode,r,g,b);return [r,g,b];}
        }
      } while(Date.now()<limite);
      throw new Error("Calque non peint : "+mode);
    }
    const ouvrir=()=>bouton("Mise en page","Page layout").click();
    const appliquer=()=>bouton("Appliquer le gabarit","Apply template").click();
    const feuille=d.locator(".gd-feuille[data-orientation]");
    const cartes=d.locator(".gd-gabarit button");
    await dessin.locator("canvas").waitFor();
    await ouvrir();
    await d.getByText(fr?"Terrain publié et courbes qualifiées requis.":"Published terrain and qualified contours are required.",{exact:true}).waitFor();
    assert.equal(await cartes.nth(1).isDisabled(),true);
    assert.equal(await cartes.count(),3);
    await bouton("Situation","Location").click();
    await d.locator("aside summary").click();
    await d.locator("aside details select").first().selectOption("portrait");
    await d.locator("aside details select").last().selectOption("dessous");
    await appliquer();
    await feuille.waitFor();
    assert.equal(await feuille.getAttribute("data-orientation"),"portrait");
    assert.equal(await feuille.getAttribute("data-position"),"dessous");
    assert.match(await feuille.innerText(),/OGC:CRS84/);
    assert.match(await feuille.innerText(),/beta-v1/);
    assert.match(await feuille.locator("figcaption").innerText(),fr?/Nord en haut/:/North at the top|North up|North at top/);
    for(const mode of ["cercle","polygone","rectangle"]) {
      await feuille.locator("select").first().selectOption(mode);
      assert.equal(await feuille.locator("select").first().inputValue(),mode);
    }
    await bouton("Calques","Layers").click();
    await bouton("Annuler","Undo").click();
    assert.equal(await feuille.locator("select").first().inputValue(),"polygone");
    // L05-R4 : chaque refus conserve la feuille locale éditée et indique sa seule cause.
    const avis={
      zone:fr?"La zone a changé depuis la saisie.":"The zone has changed since this entry.",
      couche:fr?"Une nouvelle édition de la source est disponible.":"A new edition of the source is available.",
      composition:fr?"La carte d'origine a changé : relancez le calcul":"The original map has changed: rerun the calculation",
    };
    const libelleRevision=fr?"Révision courante de la zone":"Current zone revision";
    const alertes=d.locator("[data-gd-zone-perimee],[data-gd-couche-perimee],[data-gd-composition-perimee]");
    async function verifierDerive(chemin,cause,declencher) {
      const url=new URL("geodata/api/diagrammes/"+chemin,origine);
      const cible=u=>u.pathname===url.pathname;
      const revisionZone=cause==="zone"?zone.revision+1:zone.revision;
      await page.route(cible,r=>r.fulfill({status:409,json:{error:"actualisation_requise",cause,revisionZone}}),{times:1});
      const [reponse]=await Promise.all([page.waitForResponse(r=>cible(new URL(r.url()))),declencher()]);
      assert.equal(reponse.request().method(),"GET");
      assert.equal(reponse.status(),409);
      if (chemin==="terrains") {
        const params=new URL(reponse.url()).searchParams;
        assert.equal(params.get("zoneId"),zone.id);
        assert.equal(params.get("revisionZone"),String(zone.revision));
      }
      const alerte=d.locator(`[role=alert][data-gd-${cause}-perimee]`);
      await alerte.filter({hasText:avis[cause]}).waitFor();
      assert.equal(await alertes.count(),1);
      for (const autre of Object.keys(avis)) {
        if (autre!==cause) assert.equal(await d.getByText(avis[autre],{exact:true}).count(),0);
      }
      if (cause==="zone") await alerte.filter({hasText:libelleRevision+" : "+revisionZone+"."}).waitFor();
      else {
        assert.equal((await alerte.innerText()).trim(),avis[cause]);
        assert.equal(await d.getByText(libelleRevision,{exact:true}).count(),0);
        assert.equal(await d.getByText(/Rouvrez la zone|Reopen the zone/).count(),0);
      }
      await feuille.waitFor();
      assert.equal(await feuille.getAttribute("data-orientation"),"portrait");
      assert.equal(await feuille.getAttribute("data-position"),"dessous");
      assert.equal(await feuille.locator("select").first().inputValue(),"polygone");
      assert.match(await feuille.locator(".gd-credits").innerText(),/beta-v1[\s\S]*alpha-v1/);
    }
    await bouton("Révisions","Revisions").click();await deplierSection(d,"revisions");
    await bouton("Rouvrir","Reopen").click();
    const relire=async()=>{
      await d.locator(".gd-choix-revision").click();
      await bouton("Confirmer le rechargement","Confirm reload").click();
    };
    for (const cause of Object.keys(avis)) await verifierDerive(revision.id+"/"+revision.revision,cause,relire);
    await bouton("Rouvrir","Reopen").click();
    await alertes.waitFor({state:"detached"});
    await dessin.locator("canvas").waitFor();
    // Même lecture des trois réponses simulées par Mise en page.
    for (const cause of Object.keys(avis)) {
      await verifierDerive("terrains",cause,ouvrir);
      assert.equal(await bouton("Situation","Location").getAttribute("aria-pressed"),"true");
      await bouton("Calques","Layers").click();
      await alertes.waitFor({state:"detached"});
    }
    await ouvrir();
    await d.getByText(fr?"Terrain publié et courbes qualifiées requis.":"Published terrain and qualified contours are required.",{exact:true}).waitFor();
    assert.equal(await alertes.count(),0);
    await bouton("Retour à la couche","Back to layer").first().click();
    const cartesActives=d.locator('[data-gd-reglage="carte"]');
    await cartesActives.first().waitFor();
    assert.equal(await cartesActives.first().evaluate(e=>e.contains(document.activeElement)),true);
    const basculer=()=>cartesActives.first().locator(".gd-diagramme-actions button").first().click();
    await basculer();
    await feuille.locator(".gd-credits").waitFor();
    assert.doesNotMatch(await feuille.locator(".gd-credits").innerText(),/beta-v1/);
    const situation=await couleur("alpha");
    await basculer();
    await feuille.locator(".gd-credits").filter({hasText:"beta-v1"}).waitFor();
    await ouvrir();
    await bouton("Superposition","Overlay").click();
    await appliquer();
    if(analytique){
      const sauver=bouton("Enregistrer le brouillon","Save draft");
      const enregistrer=async()=>{
        await Promise.all([page.waitForResponse(r=>r.url().endsWith("/diagrammes")&&r.request().method()==="POST"),sauver.click()]);
        await d.getByText(fr?"Brouillon enregistré":"Draft saved",{exact:true}).waitFor();
        await dessin.locator("canvas").waitFor();
      };
      terrain=true;
      await enregistrer();
      await ouvrir();
      await d.locator(".gd-gabarit select option").last().waitFor({state:"attached"});
      assert.ok(await bouton("Situation","Location").isDisabled());
      assert.ok(await bouton("Topographie et courbes","Topography and contours").isDisabled());
      assert.ok(await bouton("Superposition","Overlay").isEnabled());
      await d.locator("aside summary").click();
      await d.locator("aside details select").first().selectOption("paysage");
      await appliquer();
      await d.locator('.gd-feuille[data-orientation="paysage"]').waitFor();
      await bouton("Calques","Layers").click();
      await bouton("Annuler","Undo").click();
      await d.locator('.gd-feuille[data-orientation="portrait"]').waitFor();
      assert.equal(envois.length,1);
      await enregistrer();
      assert.equal(envois.length,2);
      assert.deepEqual(envois[1].feuille,envois[0].feuille);
      assert.equal(envois[1].feuille.gabarit,"superposition");
      assert.deepEqual(envois[1].definition,preuve);
      assert.deepEqual(envois[1].precedent,{id:"t07",revision:1});
      assert.deepEqual(erreurs,[]);
      console.log("R5",lang,width,"preuve conservée après Annuler et réenregistrement");
      await page.close();
      continue;
    }
    assert.notDeepEqual(await couleur("beta"),situation);
    assert.deepEqual([...peintes].sort(),["alpha","beta"]);
    await bouton("Calques","Layers").click();
    await cartesActives.first().getByRole("button",{name:fr?"Descendre la couche":"Move layer down"}).click();
    assert.match(await feuille.locator(".gd-credits").innerText(),/ Édition alpha-v1 [\s\S]* Édition beta-v1 /);
    assert.deepEqual(await couleur("alpha"),situation);
    terrain=true;
    await ouvrir();
    await bouton("Superposition","Overlay").click();
    await appliquer();
    await feuille.waitFor();
    const option=d.locator(".gd-gabarit select option").last();
    await option.waitFor({state:"attached"});
    for(const champ of [relief.etiquette,relief.produit,relief.niveau])assert.ok((await option.textContent()).includes(champ));
    await bouton("Topographie et courbes","Topography and contours").click();
    await appliquer();
    await feuille.getByText(/Datum T07/).waitFor();
    const credits=await feuille.locator(".gd-credits").innerText();
    for(const champ of [relief.etiquette,relief.produit,relief.niveau])assert.ok(credits.includes(champ));
    assert.equal(await feuille.locator("[data-gd-relief] i").count(),3);
    await dessin.locator("canvas").waitFor();
    assert.equal(await d.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
    await new Promise((resolve,reject)=>{
      const limite=Date.now()+15000;
      function verifier(){
        if(altitudeLue && courbesLues) resolve();
        else if(Date.now()>limite) reject(new Error(JSON.stringify({altitudeLue,courbesLues})));
        else setTimeout(verifier,100);
      }
      verifier();
    });
    const sauver=bouton("Enregistrer le brouillon","Save draft");
    await sauver.click();
    if(existant){
      await d.getByText(fr?"Brouillon enregistré":"Draft saved",{exact:true}).waitFor();
      await dessin.locator("canvas").waitFor();
      assert.equal(premier.feuille.gabarit,"topographie");
      await sauver.click();
    }
    const retry=bouton("Réessayer","Retry");
    await retry.waitFor();
    assert.equal(await dessin.count(),0);
    assert.equal(saisie.feuille.gabarit,"topographie");
    await retry.click();
    await ouvrir();
    await bouton("Situation","Location").click();
    await appliquer();
    await Promise.all([page.waitForResponse(r=>r.url().endsWith("/diagrammes")&&r.request().method()==="POST"),sauver.click()]);
    assert.equal(correction.feuille.gabarit,"situation");
    if(existant)assert.deepEqual(correction.precedent,{id:"t07",revision:1});
    for(const champ of ["nom","carte","traces","mode"])assert.deepEqual(correction[champ],saisie[champ]);
    await d.getByText(fr?"Brouillon enregistré":"Draft saved",{exact:true}).waitFor();
    await dessin.locator("canvas").waitFor();
    refus=true;
    await bouton("Calques","Layers").click();
    await d.locator('[data-gd-reglage="carte"]').first().locator(".gd-diagramme-actions button").first().click();
    await d.locator("[role=alert]").waitFor();
    assert.equal(await dessin.count(),0);
    if(existant){
      refus=false;
      await verifierRelance(page,correction,fr,avis.composition);
    }
    assert.deepEqual(erreurs,[]);
    console.log("T07",lang,width,existant?"R1 → R2":"initial","OK");
    await page.close();
  }
} finally {
  await navigateur.close();
  await serveur.close();
}

// L05-R5 : le calcul est externe au panneau. Les deux révisions de carte ont
// les mêmes entrées géographiques, mais deux références de résultat distinctes.
async function verifierRelance(page,{carte,traces,mode,feuille},fr,avis) {
  const {FORMAT_DIAGRAMME,entreesCanoniquesDiagramme,lireDefinitionDiagramme}=await serveur.ssrLoadModule(
    fileURLToPath(new URL("../../../packages/geodata-model/src/contrats-diagramme.ts",import.meta.url)));
  const sha=texte=>createHash("sha256").update(texte).digest("hex");
  function lecture(revision,revisionCarte) {
    const id="t07-calcul";
    const composition={carteId:"t07-carte",revision:revisionCarte};
    const base={
      format:FORMAT_DIAGRAMME,id,revision,gabarit:{id:"superposition",version:"1"},
      demande:{format:"geospatial-diagram-reference/1",composition,methode:{id:"gde-intersection-laea",version:"2"},
        zone:{zoneId:zone.id,revision:zone.revision,crsSource:"OGC:CRS84"}},
      sources:carte.couches.map(({coucheId,versionId})=>({coucheId,versionId,empreinte:"a".repeat(64),analytique:true,
        spatial:{crsSource:"OGC:CRS84",unite:"deg",vertical:{etat:"sans objet"},
          repereLocal:{id:"laea-zone",origine:[0,0,0],axes:["E","N","Z"],unite:"m",
            transformation:{id:"laea-wgs84-zone",version:"1"}}}})),
      decoupage:{mode:"zone",tolerance:0,unite:"m"},disponibilite:{etat:"disponible"},resultats:[],
      presentation:{carte,legende:[],masque:mode,projection:"mercator",espacementM:0,annotations:[]},
    };
    const empreinteEntrees=sha(entreesCanoniquesDiagramme(base));
    const empreinte=sha(JSON.stringify({composition,empreinteEntrees}));
    const reference={id:sha(JSON.stringify(["t07-espace","t07-auteur",empreinteEntrees,empreinte])),
      version:String(zone.revision),empreinteEntrees,empreinte,artefacts:[]};
    const definition=lireDefinitionDiagramme({...base,resultats:[reference]});
    assert.ok(definition);
    return {id,revision,zoneId:zone.id,revisionZone:zone.revision,nom:zone.nom,etat:"brouillon",creeLe:new Date().toISOString(),
      carte,traces,mode,feuille:{...feuille,gabarit:"superposition"},definition};
  }
  const initiale=lecture(1,1), enregistree=lecture(2,1), renouvelee=lecture(3,2);
  assert.deepEqual(initiale.definition.resultats,enregistree.definition.resultats);
  assert.equal(initiale.definition.resultats[0].empreinteEntrees,renouvelee.definition.resultats[0].empreinteEntrees);
  assert.notEqual(initiale.definition.resultats[0].id,renouvelee.definition.resultats[0].id);
  const posts=[];
  await page.route(/\/geodata\/api\/diagrammes(?:\?.*|\/t07-calcul\/\d+)?$/,r=>{
    const requete=r.request();
    if(requete.method()==="POST"){
      posts.push(requete.postDataJSON());
      if(posts.length>1 && posts.at(-1).definition?.resultats[0]?.id===initiale.definition.resultats[0].id){
        return r.fulfill({status:409,json:{error:"actualisation_requise",cause:"composition",revisionZone:zone.revision}});
      }
      return r.fulfill({json:posts.length===1?enregistree:lecture(4,2)});
    }
    const courante=posts.length<2?initiale:renouvelee;
    const chemin=new URL(requete.url()).pathname;
    if(chemin.endsWith("/diagrammes"))return r.fulfill({json:{revisions:[courante]}});
    if(chemin.endsWith("/"+courante.id+"/"+courante.revision))return r.fulfill({json:courante});
    return r.fulfill({status:404,json:{error:"indisponible"}});
  });
  await page.reload();
  await page.locator("[data-gd-diagramme]").click();
  const d=page.getByRole("dialog");
  const bouton=(a,b)=>d.getByRole("button",{name:fr?a:b,exact:true});
  const sauver=bouton("Enregistrer le brouillon","Save draft"), publier=bouton("Publier","Publish");
  const exporter=d.locator("[data-gd-exporter-diagramme]");
  const alerte=d.locator("[data-gd-composition-perimee]");
  const dessin=d.locator(".gd-diagramme-plan canvas");
  const choix=d.locator(".gd-choix-revision");
  const lister=()=>bouton("Rouvrir","Reopen").click();
  async function enregistrer(statut,reference) {
    const [r]=await Promise.all([page.waitForResponse(r=>r.url().endsWith("/diagrammes")&&r.request().method()==="POST"),sauver.click()]);
    assert.equal(r.status(),statut);
    assert.deepEqual(posts.at(-1).precedent,{id:reference.id,revision:reference.revision});
    assert.deepEqual(posts.at(-1).definition,reference.definition);
    if(statut===200)await d.getByText(fr?"Brouillon enregistré":"Draft saved",{exact:true}).waitFor();
    else await alerte.filter({hasText:avis}).waitFor();
    await dessin.waitFor();
  }
  async function verifierBlocage() {
    await dessin.waitFor();
    assert.equal(await sauver.isDisabled(),true,"Même calcul proposé après un refus de composition");
    assert.equal(await publier.isDisabled(),true);
    assert.equal(await exporter.isDisabled(),true);
    assert.equal((await alerte.innerText()).trim(),avis);
    assert.equal(await d.locator("[data-gd-export-avis]").count(),0,"Ne pas proposer un enregistrement bloqué");
    assert.equal(posts.length,2);
  }
  await bouton("Révisions","Revisions").click();await deplierSection(d,"revisions");
  await lister();
  await choix.click();
  await enregistrer(200,initiale);
  assert.equal(await publier.isEnabled(),true);
  assert.equal(await exporter.isEnabled(),true);
  await enregistrer(409,enregistree);
  await verifierBlocage();
  await d.getByRole("textbox",{name:fr?"Nom du diagramme":"Diagram name"}).fill("T07");
  await verifierBlocage();
  await lister();
  await choix.waitFor();
  await verifierBlocage();
  await bouton("Nouveau brouillon","New draft").click();
  await verifierBlocage();
  await choix.click();
  await bouton("Confirmer le rechargement","Confirm reload").click();
  await d.getByText(fr?"Révision ouverte":"Revision opened",{exact:true}).waitFor();
  await alerte.waitFor({state:"detached"});
  await enregistrer(200,renouvelee);
  assert.equal(await publier.isEnabled(),true);
  assert.equal(await exporter.isEnabled(),true);
  assert.equal(posts.length,3);
  console.log("L05-R5",fr?"fr":"en",page.viewportSize().width,"POST 200, 409 composition, nouvelle preuve 200");
}
