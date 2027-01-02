// Depuis apps/web : CHROMIUM_PATH=/usr/bin/chromium node e2e/geodata-gde11.mjs
import { chromium } from "playwright";
import { createServer } from "vite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const exemple = JSON.parse(readFileSync(new URL("../../api/src/data/examples/p118-parcel.json", import.meta.url), "utf8"));
const points = exemple.vertexOrder.map(id => {
  const {lon, lat} = exemple.bornesWgs84FromSource.find(b => b.id === id).wgs84;
  return [lon,lat];
});
const zone = { id:"zone-test", nature:"zone", revision:3, nom:exemple.commune,
  geometrie:{type:"Polygon",coordinates:[[...points,points[0]]]} };
const source = {titre:"Couche de recette",version:exemple.sourceVersion,licence:"Licence de recette",attribution:"Test & Co",periode:null};
const couche = {id:"couche-test",titre:source.titre,raster:null,version:{...source,id:"version-test",libelle:source.version,
  droits:{export:"autorise"},crsSource:exemple.crs}};
const calque = {coucheId:couche.id,versionId:couche.version.id,visible:true,filtre:null,opacite:1,style:{mode:"simple"}};
const carte = {id:"temoin",nom:zone.nom,revision:2,etat:"active",composition:{fond:"neutre",couches:[calque]},
  disponibilite:{[couche.id]:{etat:"disponible"}}};
const objet = {code:"objet-recueilli",nom:zone.nom};
const serveur = await createServer({appType:"custom",root:fileURLToPath(new URL("../",import.meta.url)),configFile:false,
  esbuild:{jsx:"automatic"},server:{host:"127.0.0.1",port:0,hmr:false},optimizeDeps:{force:true,entries:["e2e/geodata-gde11-hote.tsx"]}});
await serveur.listen();
const origine = serveur.resolvedUrls.local[0];
const navigateur = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try {
  const {svgPlanZone} = await serveur.ssrLoadModule(fileURLToPath(new URL("../../../packages/geodata-model/src/export-zone-svg.ts",import.meta.url)));
  for (const lang of ["fr","en"]) for (const width of [1280,390]) {
    const page = await navigateur.newPage({viewport:{width,height:width===390?844:900}});
    page.setDefaultTimeout(12000);
    const erreurs = [], fichiers = [], demandes = [];
    page.on("pageerror",e=>erreurs.push(e.message));
    page.on("download",d=>fichiers.push(d.suggestedFilename()));
    await page.addInitScript(()=>{
      window.clics = 0;
      document.addEventListener("click",e=>{ if(e.target.closest("a[download]")) window.clics++; },true);
    });
    let cas = "ok", retenir, signaler, revision = zone.revision;
    const motifs = {
      retrait:"Export de composition : refusé par les conditions de la source",
      absence:"Couche indisponible (retirée ou inaccessible) : retirez-la de la carte avant d'exporter.",
      autre:"Le contour source ou la révision demandée ne sont plus disponibles pour cet export.",
    };
    await page.route(origine+"gde11",r=>r.fulfill({contentType:"text/html",body:
      `<!doctype html><html lang="${lang}"><meta name="viewport" content="width=device-width,initial-scale=1"><body><script type="module" src="/e2e/geodata-gde11-hote.tsx"></script></body></html>`}));
    await page.route("**/geodata/api/**",async r=>{
      const url = new URL(r.request().url());
      const chemin = url.pathname.slice("/geodata/api/".length);
      if (chemin==="espace") return r.fulfill({json:{fonds:[{id:"neutre",type:"neutre",libelle:"Fond neutre",export:true}]}});
      if (chemin==="zones") return r.fulfill({json:{zones:[{...zone,revision}]}});
      if (chemin==="cartes/temoin") return r.fulfill({json:carte});
      if (chemin==="couches/"+couche.id) return r.fulfill({json:couche});
      if (chemin==="couches/"+couche.id+"/table" && url.searchParams.get("zone")===zone.id)
        return r.fulfill({json:{lignes:[objet],page:1,taille:100,total:1}});
      if (chemin!=="exports" || r.request().method()!=="POST") return r.fulfill({status:404,json:{}});
      const entree = r.request().postDataJSON();
      demandes.push(entree);
      const id = "gdexp_"+demandes.length;
      const contenu = svgPlanZone(zone,zone.nom,entree.planSvg.cadre,{zoneId:zone.id,revision:zone.revision,
        coucheId:couche.id,versionId:couche.version.id,licence:source.licence,attribution:source.attribution,
        decisionExportId:id,exportAutorise:true});
      const motif = motifs[cas];
      const json = {id,carteId:carte.id,carteRevision:carte.revision,etat:motif?"refuse":"autorise",
        refus:motif?[{titre:source.titre,coucheId:couche.id,motif}]:[],sources:[source],attributions:[source.attribution],
        fiche:"/geodata/api/exports/"+id+"/fiche",expireLe:new Date(Date.now()+(cas==="expiration"?-60000:60000)).toISOString(),
        planSvg:{mediaType:"image/svg+xml",nomFichier:"plan-contour-"+id+".svg",contenu}};
      if (cas==="incomplet") delete json.planSvg.mediaType;
      if (cas==="attente") await new Promise(resolve=>{retenir=resolve; signaler();});
      // Même en présence d'un fichier et d'un statut 201, le refus prévaut.
      return r.fulfill({status:201,json});
    });
    await page.goto(origine+"gde11");
    const bloc = page.locator("[data-gd-contour]");
    const bouton = bloc.locator("[data-gd-svg]");
    const choix = bloc.locator("select");
    const fr = lang==="fr";
    await choix.locator("option").last().waitFor({state:"attached"});
    assert.equal(await choix.inputValue(),"");
    assert(await bouton.isDisabled());
    await choix.selectOption(objet.code);
    await page.getByRole("button",{name:fr?"Télécharger le contour SVG":"Download SVG outline"}).waitFor();
    const [fichier] = await Promise.all([page.waitForEvent("download"),bouton.click()]);
    await bloc.locator(".gd-succes").waitFor();
    assert.equal(fichier.suggestedFilename(),"plan-contour-gdexp_1.svg");
    const xml = readFileSync(await fichier.path(),"utf8");
    const resultat = await page.evaluate(texte=>{
      const doc = new DOMParser().parseFromString(texte,"image/svg+xml");
      const meta = JSON.parse(doc.querySelector("metadata").textContent);
      return [doc.documentElement.localName,doc.querySelector("title").textContent,
        doc.querySelector("#zone").dataset.version,doc.querySelectorAll("#zone path[d]").length,
        meta.zoneId,meta.revision,meta.coucheId,meta.licence,meta.attribution,meta.cadre,
        doc.querySelector("#legende text").textContent,doc.querySelector("desc").textContent];
    },xml);
    assert.deepEqual(resultat.slice(0,10),["svg",zone.nom,couche.version.id,1,zone.id,zone.revision,couche.id,source.licence,source.attribution,"rectangle"]);
    assert.match(resultat[10],/[0-9]+ m/);
    assert(resultat[11].includes(source.attribution));
    const sansFichier = async () => {
      assert.equal(await page.evaluate(()=>window.clics),1);
      assert.equal(fichiers.length,1);
      assert(await bloc.evaluate(e=>e.scrollWidth<=e.clientWidth));
    };
    for (const [test,en,francais] of [["retrait",/prohibited/,/refusé/],["absence",/unavailable/i,/indisponible/],
      ["autre",/source outline/i,/contour source/],["expiration",/expired/,/expiré/],["incomplet",/incomplete/,/incomplète/]]) {
      cas=test;
      await bouton.click();
      await bloc.getByRole("alert").filter({hasText:fr?francais:en}).waitFor();
      await sansFichier();
    }
    for (const changement of ["objet","zone"]) {
      cas="attente";
      const interceptee = new Promise(resolve=>{ signaler = resolve; });
      const requete = page.waitForRequest(r=>r.url().endsWith("/exports"));
      await bouton.click();
      await requete;
      await interceptee;
      await bloc.getByRole("status").waitFor();
      const motif = bloc.getByRole("alert").filter({hasText:fr?/La sélection a changé pendant la vérification/:/The selection changed during verification/});
      if (changement==="objet") {
        await choix.selectOption("");
        await motif.waitFor();
        await choix.selectOption(objet.code);
      } else {
        assert.equal(demandes.at(-1).planSvg.revision,3);
        for (const suivante of [4,5]) {
          revision=suivante;
          await page.locator("#relire").click();
          const libelle = fr ? "Révision de la zone" : "Area revision";
          await motif.filter({hasText:`${libelle} ${suivante}`}).waitFor();
          await bloc.locator("select:enabled").filter({has:page.locator("option:checked[value='']")}).waitFor();
          assert(await bouton.isDisabled());
          await sansFichier();
        }
      }
      const reponse = page.waitForResponse(r=>r.url().endsWith("/exports"));
      retenir();
      await (await reponse).finished();
      await page.locator(`body[data-verdict="gdexp_${demandes.length}"]`).waitFor({state:"attached"});
      await sansFichier();
      if (changement==="zone") {
        assert(await motif.filter({hasText:fr?"Révision de la zone 5":"Area revision 5"}).isVisible());
        assert.equal(await choix.inputValue(),"");
        assert(await bouton.isDisabled());
        await choix.selectOption(objet.code);
        await motif.waitFor({state:"hidden"});
        assert(await bouton.isEnabled());
      }
    }
    assert.equal(demandes.length,8);
    for(const d of demandes) assert.deepEqual(d,{carteId:carte.id,revisionAttendue:carte.revision,analyseIds:[],
      planSvg:{zoneId:zone.id,revision:zone.revision,cadre:"rectangle",coucheId:couche.id,objetCode:objet.code}});
    assert.deepEqual(erreurs,[]);
    console.log(lang,width,"OK",demandes.length,"verdicts",fichiers.length,"SVG");
    await page.close();
  }
} finally { await navigateur.close(); await serveur.close(); }
