// T07 : témoin synthétique uniquement, aucune requête vers une source réelle.
import { fromGeojsonVt } from "@maplibre/vt-pbf";
import { GeoJSONVT } from "@maplibre/geojson-vt";
import { PNG } from "pngjs";
import { chromium } from "playwright";
import { createServer } from "vite";

import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const zone={id:"t07",revision:1,nature:"zone",nom:"Témoin synthétique T07",provenance:"dessin",
  geometrieReparee:false,geometrie:{type:"Polygon",coordinates:[[[0,0],[0,0.01],[0.01,0.01],[0,0]]]}};
const relief={versionId:"t07-mnt",titre:"T07",attribution:"T07",licence:{nom:"Test"},
  pas:{metres:2},referenceVerticale:{statut:"declaree",libelle:"Datum T07"},equidistance:5};
// Tuiles locales de recette. La ligne traverse le triangle synthétique.
const courbes=new GeoJSONVT({type:"Feature",properties:{altitude:5,maitresse:false},
  geometry:{type:"LineString",coordinates:[[0,0.005],[0.005,0.005]]}},{maxZoom:16});
const raster=new PNG({width:256,height:256});
for(let i=0;i<raster.data.length;i+=4) raster.data.set([120,168,144,255],i);
const png=PNG.sync.write(raster);
const couches = ["alpha","beta"].map((coucheId,i) => ({ coucheId, versionId: coucheId + "-v1",
  opacite: 1, visible: true, filtre: null, style:{mode:"simple", couleur: i ? "#666699" : "#cc7711"} }));
const serveur = await createServer({ root:fileURLToPath(new URL("../",import.meta.url)), configFile:false,
  esbuild:{jsx:"automatic"}, server:{host:"127.0.0.1",port:0,hmr:false}, optimizeDeps:{entries:["e2e/geodata-g17-hote.tsx"]} });
await serveur.listen();
const origine = serveur.resolvedUrls.local[0];
const navigateur = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--enable-unsafe-swiftshader"]});
try {
  for (const [lang,width] of [["fr",1280],["en",390],["fr",390],["en",1280]]) {
    const page = await navigateur.newPage({viewport:{width,height:width===390 ? 664 : 900}});
    const erreurs = [];
    page.on("pageerror",e => erreurs.push(e.message));
    const fr = lang === "fr";
    let refus=false, terrain=false, altitudeLue=false, courbesLues=false;
    page.setDefaultTimeout(30000);
    await page.route(origine+"g17",r=>r.fulfill({contentType:"text/html",body:
      `<!doctype html><html lang="${lang}"><meta name="viewport" content="width=device-width,initial-scale=1"><body><script type="module" src="/e2e/geodata-g17-hote.tsx"></script></body></html>`}));
    await page.route("**/geodata/api/**",r=>{
      const chemin = new URL(r.request().url()).pathname.slice("/geodata/api/".length);
      if (chemin === "zones") return r.fulfill({json:{zones:[zone]}});
      if (chemin === "cartes/temoin") return r.fulfill({json:{composition:{couches}}});
      if (chemin.startsWith("tuiles/")) return r.fulfill({status:204});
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
        id:k.versionId,libelle:"T07",qualification:{etat:"qualifiee"},empreinte:"a".repeat(64),crsSource:"CRS84",etat:"publiee",source:{titre:"Source test"},attribution:"Test",licence:"Test",
        droits:{consultation:"autorise",tuiles:"autorise"}}}});
    });
    await page.goto(origine+"g17");
    await page.locator("[data-gd-diagramme]").click();
    const d = page.getByRole("dialog");
    const dessin = d.locator(".gd-diagramme-plan");
    const bouton=(a,b)=>d.getByRole("button",{name:fr?a:b,exact:true});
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
    terrain=true;
    await ouvrir();
    await bouton("Superposition","Overlay").click();
    await appliquer();
    await feuille.waitFor();
    await bouton("Topographie et courbes","Topography and contours").click();
    await appliquer();
    await feuille.getByText(/Datum T07/).waitFor();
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
    refus=true;
    await bouton("Calques","Layers").click();
    await d.locator('[data-gd-reglage="carte"]').last().locator(".gd-diagramme-actions button").first().click();
    await d.locator("[role=alert]").waitFor();
    assert.equal(await dessin.count(),0);
    assert.deepEqual(erreurs,[]);
    console.log("T07",lang,width,"OK");
    await page.close();
  }
} finally {
  await navigateur.close();
  await serveur.close();
}
