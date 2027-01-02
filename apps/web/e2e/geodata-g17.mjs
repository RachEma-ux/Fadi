// Depuis apps/web : CHROMIUM_PATH=/usr/bin/chromium node e2e/geodata-g17.mjs
// Zone de l'exemple du dépôt et deux couches de test, sans compte ni base réelle.
import { chromium } from "playwright";
import { createServer } from "vite";
import { readFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { deplierSection } from "./lib-gde-sections.mjs";

const exemple = JSON.parse(readFileSync(new URL("../../api/src/data/examples/p118-parcel.json", import.meta.url), "utf8"));
const points = exemple.vertexOrder.map(id => {
  const {lon, lat} = exemple.bornesWgs84FromSource.find(b => b.id === id).wgs84;
  return [lon,lat];
});
const zone = { id: "zone-test", revision: 3, nature: "zone", nom: exemple.commune, provenance: "import",
  provenanceDetail: exemple.sourceBlock, geometrie: {type:"Polygon",coordinates:[[...points,points[0]]]} };
const couches = ["alpha","beta"].map((coucheId,i) => ({ coucheId, versionId: coucheId + "-v1",
  opacite: 1, visible: true, filtre: null, style:{mode:"simple", couleur: i ? "#666699" : "#cc7711"} }));
const serveur = await createServer({ appType: "custom", root:fileURLToPath(new URL("../",import.meta.url)), configFile:false,
  esbuild:{jsx:"automatic"}, server:{host:"127.0.0.1",port:0,hmr:false}, optimizeDeps:{force:true,entries:["e2e/geodata-g17-hote.tsx"]} });
await serveur.listen();
const origine = serveur.resolvedUrls.local[0];
const navigateur = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--enable-unsafe-swiftshader"]});
try {
  for (const [lang,width] of [["fr",1280],["en",390],["fr",390],["en",1280]]) {
    const page = await navigateur.newPage({viewport:{width,height:width===390 ? 664 : 900}});
    const erreurs = [];
    page.on("pageerror",e => erreurs.push(e.message));
    const fr = lang === "fr";
    let refus = false, absente = false, refusTuile = false;
    await page.route(origine+"g17",r=>r.fulfill({contentType:"text/html",body:
      `<!doctype html><html lang="${lang}"><meta name="viewport" content="width=device-width,initial-scale=1"><body><script type="module" src="/e2e/geodata-g17-hote.tsx"></script></body></html>`}));
    await page.route("**/geodata/api/**",r=>{
      const chemin = new URL(r.request().url()).pathname.slice("/geodata/api/".length);
      if (chemin === "zones") return r.fulfill({json:{zones:[zone]}});
      if (chemin === "cartes/temoin") return r.fulfill({json:{composition:{couches}}});
      if (chemin.startsWith("tuiles/")) return r.fulfill({status:refusTuile ? 403 : 204});
      const k = couches.find(c=>chemin==="couches/"+c.coucheId);
      if (!k) return r.fulfill({status:404,json:{}});
      if (refus && k===couches[1]) return r.fulfill({status:403,json:{}});
      return r.fulfill({json:{id:k.coucheId,titre:k.coucheId,raster:null,version:{
        id:absente?"autre":k.versionId,libelle:exemple.sourceVersion,etat:"publiee",source:{titre:"Source test"},attribution:"Test",licence:"Test",
        droits:{consultation:"autorise",tuiles:"autorise"}}}});
    });
    await page.goto(origine+"g17");
    await page.locator("[data-gd-diagramme]").click();
    const d = page.getByRole("dialog");
    const dessin = d.locator(".gd-diagramme-plan");
    const controles = d.locator('[data-gd-reglage="carte"]');
    const legende = d.locator("[data-gd-legende-couche]");
    const ordre = async (ids) => {
      // La légende est pliée à l’ouverture (GDE-L13) : son ordre se lit sans la déplier.
      await legende.first().waitFor({state:"attached"});
      assert.deepEqual(await legende.evaluateAll(ls=>ls.map(l=>l.dataset.gdLegendeCouche)),ids);
    };
    await d.getByText(fr?"Irradiation non évaluée":"Irradiation not assessed",{exact:true}).waitFor();
    await dessin.locator("canvas").waitFor();
    await deplierSection(d, "legende");
    await ordre(["beta","alpha"]);
    assert.equal(await controles.getByText(exemple.sourceVersion,{exact:false}).count(),2);
    assert.equal(await d.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
    assert.equal(await dessin.locator("[data-gd-trace]").count(),2);
    if (process.env.OUT) {
      mkdirSync(process.env.OUT,{recursive:true});
      await page.screenshot({path:process.env.OUT+"/g17-"+lang+width+".png"});
    }
    const bouton = (ligne,nom)=>ligne.getByRole("button",{name:nom,exact:true});
    const basculer = bouton(controles.first(),fr?"Afficher la couche":"Show layer");
    const annuler = bouton(d,fr?"Annuler":"Undo");
    const traces = d.locator('[data-gd-reglage="zone"]');
    const opacite = traces.first().getByRole("slider");
    await opacite.press("ArrowLeft");
    assert.equal(await dessin.locator('[data-gd-trace="sommets"]').getAttribute("opacity"), "0.99");
    await annuler.click();
    assert.equal(await dessin.locator('[data-gd-trace="sommets"]').getAttribute("opacity"), "1");
    await bouton(traces.first(),fr?"Descendre la couche":"Move layer down").click();
    assert.equal(await dessin.locator("[data-gd-trace]").last().getAttribute("data-gd-trace"), "contour");
    await annuler.click();
    await bouton(controles.first(),fr?"Descendre la couche":"Move layer down").focus();
    await page.keyboard.press("Enter");
    await ordre(["alpha","beta"]);
    assert(await controles.last().evaluate(ligne=>{
      const actif = document.activeElement;
      const r = actif.getBoundingClientRect(), cadre = ligne.closest("dialog").getBoundingClientRect();
      return ligne.contains(actif) && r.top >= cadre.top && r.bottom <= cadre.bottom;
    }), "Focus visible après déplacement");
    await annuler.click();
    await ordre(["beta","alpha"]);
    await basculer.focus();
    await page.keyboard.press("Enter");
    await ordre(["alpha"]);
    assert.equal(await controles.count(),2);
    refus=true;
    await annuler.click();
    await d.getByRole("alert").filter({hasText:fr?"Lecture refusée":"Read access denied"}).waitFor();
    assert.equal(await dessin.count(),0);
    assert.equal(await legende.count(),0);
    assert.equal(await controles.getByText("Visible",{exact:true}).count(),0);
    assert.equal(await controles.getByText(fr?"Indisponible":"Unavailable",{exact:true}).count(),2);
    assert.equal(await controles.getByText(fr?"Lecture refusée":"Read access denied",{exact:false}).count(),2);
    assert.equal(await controles.getByText(/-v1/).count(),0);
    assert.equal(await controles.getByText(exemple.sourceVersion,{exact:false}).count(),0);
    assert.equal(await controles.getByText(fr?"Version figée":"Pinned version",{exact:true}).count(),0);
    refus=false;absente=true;
    await bouton(d,fr?"Réessayer":"Retry").click();
    await d.getByRole("alert").filter({hasText:fr?"Référence absente":"Missing reference"}).waitFor();
    assert.equal(await dessin.count(),0);
    assert.equal(await controles.getByText(fr?"Référence absente":"Missing reference",{exact:false}).count(),2);
    assert.equal(await controles.getByText(fr?"Indisponible":"Unavailable",{exact:true}).count(),2);
    absente=false;
    await bouton(d,fr?"Réessayer":"Retry").click();
    await ordre(["beta","alpha"]);
    await dessin.locator("canvas").waitFor();
    await page.keyboard.press("Escape");
    await d.waitFor({state:"detached"});
    refusTuile=true;
    await page.locator("[data-gd-diagramme]").click();
    await d.getByRole("alert").filter({hasText:fr?"Lecture refusée":"Read access denied"}).waitFor();
    assert.equal(await dessin.count(),0);
    assert.equal(await legende.count(),0);
    await page.keyboard.press("Escape");
    await d.waitFor({state:"detached"});
    assert.deepEqual(erreurs,[]);
    console.log(lang,width,"OK");
    await page.close();
  }
} finally {
  await navigateur.close();
  await serveur.close();
}
