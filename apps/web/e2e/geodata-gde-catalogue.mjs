// T07 après archivage L09.0 et raccord L04-R. Base locale jetable uniquement.
// FADI_RECETTE_JETABLE=oui node --import tsx apps/web/e2e/geodata-gde-catalogue.mjs
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { COMPOSITION_INITIALE } from "@parcours/geodata-model";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const base = process.env.BASE_URL ?? "http://127.0.0.1:3001";
assert.ok(process.env.FADI_RECETTE_JETABLE === "oui" && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base));
const serveur = await createServer({
  root:fileURLToPath(new URL("../",import.meta.url)),configFile:false,esbuild:{jsx:"automatic"},
  server:{host:"127.0.0.1",port:0,hmr:false},optimizeDeps:{entries:["e2e/geodata-gde-catalogue-hote.tsx"]},
});
const browser = await chromium.launch({ args:["--enable-unsafe-swiftshader"],executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const page = await browser.newPage();
  const email = process.env.FADI_T07_EMAIL, password = process.env.FADI_T07_PASSWORD;
  if (email && password) {
    const session = await page.request.post(base + "/auth/login", {
      headers: { origin: base }, data: { email, password }, maxRedirects: 0,
    });
    assert.equal(session.status(), 200);
  } else {
    const compte = { email: `t07-${randomUUID()}@example.com`, password: "gde-t07-" + randomUUID() };
    assert.equal((await inscrireAvecContexte(page.request, base, compte)).status, 201, "Inscription du compte jetable T07");
  }
  assert.equal((await page.goto(base + "/geodata/api/espace")).status(), 200);
  // Effectuer les appels dans Chromium, cookie réel et attente des réponses, sans minuterie.
  const post = async (path, data, attendu = 200) => {
    const { statut, corps } = await page.evaluate(async ({ path, data }) => {
      const r = await fetch("/geodata/api/" + path, { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      return { statut: r.status, corps: await r.json() };
    }, { path, data });
    assert.equal(statut, attendu, path + " " + JSON.stringify(corps).slice(0, 300));
    return corps;
  };
  const xy = (x,y) => [x * 180 / (Math.PI * 6378137), y * 180 / (Math.PI * 6335439.32729282)];
  const boite = (a,b,c,d) => [xy(a,b), xy(c,b), xy(c,d), xy(a,d), xy(a,b)];
  const importer = async features => {
    const contenu = JSON.stringify({ type: "FeatureCollection", features });
    const fichier = await post("imports", { requestId: randomUUID(), nomFichier: "t07-synthetique.geojson", contenu }, 201);
    assert.equal(fichier.etat, "valide");
    return post("imports/" + fichier.id + "/confirmer", { titre: "T07 synthétique" }, 201);
  };
  const imports = [];
  for (const largeur of [10, 15]) {
    imports.push(await importer([{ type: "Feature", properties: { code: "test" },
      geometry: { type: "Polygon", coordinates: [boite(-largeur,-largeur,largeur,largeur)] } }]));
  }
  const composition = { ...COMPOSITION_INITIALE, couches: imports.map(({ coucheId,versionId }) =>
    ({ coucheId, versionId, visible: true, opacite: 1, filtre: null, style: { mode: "categories" } })) };
  const carte = await post("cartes", { nom: "T07", composition }, 201);
  const definition = (zone, tolerance = 0) => ({
    format: "geospatial-diagram/1", id: "t07", revision: 1, gabarit: { id: "superposition", version: "1" },
    demande: { format: "geospatial-diagram-reference/1", zone,
      composition: { carteId: carte.id, revision: carte.revision }, methode: { id: "gde-intersection-laea", version: "2" } },
    sources: imports.map(({ coucheId,versionId,empreinte }) => ({ coucheId, versionId, empreinte, analytique: true,
      spatial: { crsSource: "OGC:CRS84", unite: "deg", vertical: { etat: "sans objet" },
        repereLocal: { id: "laea-zone", origine: [0,0,0], axes: ["E","N","Z"], unite: "m",
          transformation: { id: "laea-wgs84-zone", version: "1" } } } })),
    decoupage: { mode: "zone", tolerance, unite: "m" }, disponibilite: { etat: "disponible" }, resultats: [],
    presentation: { carte: composition, legende: [], masque: null, projection: "orthographique", espacementM: 0, annotations: [] },
  });
  const zone = (forme, statut = 201) => post("decoupages/zones", { nom: "T07", forme }, statut);
  const z = await zone({ type: "Polygon", coordinates: [boite(-5,-5,5,5)] });
  const d = definition(z);
  const recu = await post("decoupages", d);
  d.resultats = [recu.reference];
  const lire = definition => post("catalogue-thematique", { definition });
  const vide = await lire(null);
  assert.equal(new Set(vide.familles.map(f => f.famille)).size,36);
  assert.ok(vide.familles.every(f => !f.disponible && f.motif && f.condition));
  const catalogue = await lire(d);
  const disponibles = catalogue.familles.filter(f => f.disponible);
  assert.equal(disponibles.length,1,"Superposition L04-R attendue");
  const [choix] = disponibles;
  assert.equal(choix.famille,"superposition");
  assert.equal(choix.preuve.unite,recu.resultat.uniteAire);
  assert.deepEqual(choix.preuve.resultat,recu.reference);
  assert.deepEqual(choix.preuve.methode,d.demande.methode);
  assert.deepEqual(choix.preuve.sources.map(s => s.versionId),imports.map(i => i.versionId));
  for (const modifier of [
    x => { x.resultats[0].empreinte = "0".repeat(64); },
    x => { x.resultats[0].empreinteEntrees = "0".repeat(64); },
    x => { x.demande.composition.revision++; },
    x => { x.demande.zone.revision++; },
    x => { x.demande.methode.version = "999"; },
    x => { x.gabarit.version = "999"; },
    x => { x.presentation.carte.couches[0].visible = false; },
    x => { x.resultats = []; },
  ]) {
    const faux = structuredClone(d);
    modifier(faux);
    assert.deepEqual(await lire(faux),vide);
  }
  const etranger = await browser.newPage();
  const compte = { email: "t07-" + randomUUID() + "@example.com", password: "gde-t07-" + randomUUID() };
  assert.equal((await inscrireAvecContexte(etranger.request,base,compte)).status,201);
  const refuse = await etranger.request.post(base+"/geodata/api/catalogue-thematique",{
    data:{definition:d},headers:{origin:base} });
  assert.equal(refuse.status(),200);
  assert.deepEqual(await refuse.json(),vide);
  await etranger.close();

  // Styles admis par la carte mais refusés à la mise en page.
  for (const reglage of [
    {style:{mode:"raster"}},
    {style:{mode:"thematique",indicateurId:"absent",methode:"manuel",seuils:[1],couleurs:["#224466","#448866"]}},
    {filtre:{propriete:"absente",operateur:"egal",valeur:"test"}},
  ]) {
    const autre = definition(z);
    autre.presentation.carte = structuredClone(composition);
    Object.assign(autre.presentation.carte.couches[0], reglage);
    const copie = await post("cartes", {nom:"T07 synthétique",composition:autre.presentation.carte},201);
    autre.demande.composition = {carteId:copie.id,revision:copie.revision};
    autre.resultats = [(await post("decoupages",autre)).reference];
    assert.deepEqual(await lire(autre),vide);
  }

  // Le panneau réel retrouve la référence L02 sans la recevoir du banc.
  await serveur.listen();
  const origine = serveur.resolvedUrls.local[0];
  // Garder le même domaine pour la session et les POST. Vite ne sert que les modules de recette.
  await page.route(base+"/**", async route=>{
    const chemin = route.request().url().slice(base.length);
    if(chemin.startsWith("/geodata/api/")) return route.continue();
    if(chemin.startsWith("/t07-catalogue?")) return route.fulfill({contentType:"text/html",
      body:'<!doctype html><html><head><meta charset="UTF-8"></head><body style="margin:0"><script type="module" src="/e2e/geodata-gde-catalogue-hote.tsx"></script></body></html>'});
    const reponse = await page.request.get(origine+chemin.slice(1));
    await route.fulfill({response:reponse});
  });
  const monter = async lang => {
    await page.evaluate(lang => localStorage.setItem("fadi.langue",lang),lang);
    await page.goto(base+"/t07-catalogue?"+new URLSearchParams({zoneId:z.zoneId,carteId:carte.id}));
    await page.locator("[data-gd-diagramme]").click();
    const dialogue=page.getByRole("dialog");
    await dialogue.locator("svg[role=img]").waitFor();
    await dialogue.getByRole("button",{name:lang==="en"?"Thematic catalogue":"Catalogue thématique",exact:true}).click();
    await dialogue.locator(".gd-thematique").waitFor();
  };
  const panneau=page.locator(".gd-thematique");
  for(const [lang,width,height] of [["fr",1280,900],["en",390,844]]) {
    await page.setViewportSize({width,height});
    await monter(lang);
    const en = lang === "en";
    const recherche = panneau.getByRole("searchbox",{name:en?"Find a family":"Rechercher une famille"});
    const filtre = panneau.getByRole("combobox",{name:en?"Domain":"Domaine"});
    const boutons = panneau.locator("button[aria-pressed]:visible");
    const action = panneau.getByRole("button",{name:en?"Use this template":"Utiliser ce gabarit"});
    assert.equal(await boutons.count(),36);
    assert.equal(await action.isDisabled(),true);
    assert.equal(await action.locator("svg[data-tabler]").count(),1);
    if(process.env.T07_CAPTURES) {
      await mkdir(process.env.T07_CAPTURES,{recursive:true});
      await page.screenshot({path:process.env.T07_CAPTURES+"/"+lang+".png"});
    }
    for (let i=0;i<36;i++) {
      await boutons.nth(i).click();
      assert.ok(await page.getByRole("dialog").evaluate(el=>el.scrollWidth<=el.clientWidth));
      const famille=catalogue.familles[i];
      assert.equal(await action.isDisabled(),!famille.disponible);
      if (!famille.disponible) {
        const detail = await panneau.locator("aside:visible").innerText();
        assert.equal(detail.includes(famille.condition),!en,famille.famille);
      }
    }
    await filtre.selectOption("Environnement");
    assert.equal(await boutons.count(),12);
    await filtre.selectOption("");
    await recherche.fill(en?"overlay":"superposition");
    assert.equal(await boutons.count(),1);
    assert((await panneau.locator("aside:visible").innerText()).includes(recu.reference.id));
    // Suspendre la requête réelle jusqu'au contrôle des deux filtres.
    let debloquer;
    const attente = new Promise(resolve=>{debloquer=resolve;});
    const interceptee = page.waitForRequest("**/geodata/api/catalogue-thematique");
    await page.route("**/geodata/api/catalogue-thematique",async route=>{
      await attente;
      await route.continue();
    },{times:1});
    await action.focus();
    await page.keyboard.press("Enter");
    try {
      await interceptee;
      assert(await filtre.isDisabled());
      assert(await recherche.isDisabled());
      assert(await action.isDisabled());
      assert.equal(await boutons.count(),1);
    } finally { debloquer(); }
    await page.locator('.gd-diagramme-grille[data-vue="feuille"]').waitFor();
    await page.locator('.gd-feuille[data-orientation]').waitFor();
    console.log(lang,width,"DiagrammeEtude, 36 familles, filtres verrouillés et superposition vérifiés");
  }
  await monter("en");
  await panneau.getByRole("searchbox").fill("overlay");
  const action = panneau.locator("aside:visible button");
  assert(await action.isEnabled());
  await post("zones/"+z.zoneId+"/archiver",{});
  assert.deepEqual(await lire(d),vide);
  await action.click();
  await panneau.getByRole("alert").waitFor();
  assert(await action.isDisabled());
  console.log("T07 : refus après archivage, styles, isolation et empreinte contrôlés.");
} finally { await browser.close(); await serveur.close(); }
