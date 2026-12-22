import { readFileSync } from "node:fs";
// Recette autonome, sans compte ni réseau. La vraie Planche est montée dans une page éphémère.
// CHROMIUM_PATH=/usr/bin/chromium node apps/web/e2e/planche-c3-site.mjs
import { build } from "esbuild";
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";

const OUT = process.env.OUT ?? "/tmp/planche-c3-site";
mkdirSync(OUT, { recursive: true });

const { outputFiles } = await build({
  absWorkingDir: fileURLToPath(new URL("../", import.meta.url)),
  stdin: { resolveDir: fileURLToPath(new URL("../src/", import.meta.url)), loader: "tsx", contents: `
    import { createRoot } from "react-dom/client";
    import SandboxPlanche from "./modules/sandbox/SandboxPlanche";
    import "./style.css";
    import "./modules/sandbox/sandbox.css";
    import { LANGUE } from "./lib/i18n";
    import { Traducteur } from "./lib/i18n/traduire";
    import { demarrerTraductionDom } from "./lib/i18n/dom";
    import en from "./lib/i18n/en.json";
    if (LANGUE === "en") demarrerTraductionDom(new Traducteur(en));
    import { PanneauC3 } from "./modules/sandbox/planche/planche-c3-site";
    import { modeleVide } from "@parcours/sandbox-planche-model";
    const crs=new URLSearchParams(location.search).get("crs");
    const modele=modeleVide();
    const m={...modele,annotations:{...modele.annotations,reglages:{pointDeBase:{systeme:crs,e:0,n:0,rotation:0}}}};
    const site={id:"essai",revision:1,parcelle:{crs,units:"m",officialArea:24,vertices:[[0,0],[8,0],[8,3],[0,3]]}};
    createRoot(document.querySelector("#root")).render(crs
      ? <PanneauC3 commande="limite-coordonnees" modele={m} site={site} lecture={false} choisir={()=>{}}/>
      : <SandboxPlanche/>);
  ` },
  external: ["node:module"],
  plugins: [{name:"assets", setup(b) { b.onLoad({filter:/.*/}, args => args.suffix === "?url" ? { contents:readFileSync(args.path), loader:"file" } : undefined); }}],
  jsx: "automatic", outfile: "recette.js", format: "esm", bundle: true, write: false,
  define: { "process.env.NODE_ENV": '"production"' },
});
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args:["--enable-unsafe-swiftshader"] });
try {
  for (const [width, langue] of [[1280,"fr"], [390,"en"], ...(process.env.QUATRE_VUES ? [[1280,"en"], [390,"fr"]] : [])]) for(const sansSite of [true,false]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, deviceScaleFactor: 2 });
    const erreurs = [];
    page.on("pageerror", e => { console.error(e.message); erreurs.push(e.message); });
    await page.addInitScript(l => localStorage.setItem("fadi.langue",l),langue);
    const site = {
      id: "site-test", fiche: { nom:"Site test", lieu:"Essai" }, revision:1, liens:[],
      parcelle:{ parcelNumber:"Essai-01", units:"m", crs:"EPSG:26191", officialArea:23,
        vertices:[[500000,300000],[500008,300000],[500008,300003],[500000,300003]] },
      observations:{ nord:{valeur:0,source:"Essai"}, altitudeReference:null },
      position:{latitude:46.52,longitude:6.63,source:"Essai",hypothese:false},
    };
    let sourcePlanche;
    const fiche = { id:"source-test", nom:"Mur", version:1, modifieLe:"2026-12-01T12:00:00Z" };
    let archives = 0;
    let exportAccorde = false;
    await page.route("**/*", route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/") return route.fulfill({contentType:"text/html",body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>*{box-sizing:border-box}body{margin:0;font:14px Arial}</style><link rel="stylesheet" href="/recette.css"><div id="root"></div><script type="module" src="/recette.js"></script>'});
      const fichier = outputFiles.find(f=>f.path.endsWith(path));
      if (fichier) return route.fulfill({body:fichier.text,contentType:path.endsWith(".css")?"text/css":"application/javascript"});
      if (exportAccorde && path.startsWith("/sandbox/consultations/position/")) return route.fulfill({json:{accordee:true}});
      if (path === "/sites/api/sites") return route.fulfill({json:{sites:sansSite?[]:[{id:site.id}]}});
      if (path === "/sites/api/sites/site-test") return route.fulfill({json:site});
      if (sourcePlanche && path === "/sandbox/planches") return route.fulfill({json:{planches:[fiche,{...fiche,id:"source-autre",nom:"Wall"}]}});
      if (sourcePlanche && path === "/sandbox/planches/source-test") return route.fulfill({json:{...fiche,modele:sourcePlanche}});
      if (path === "/sandbox/planches/source-test/versions") return route.fulfill({json:{
        infos:{altitudeRef:413},registre:{format:"fadi-planche-versions/1",jalons:[],emissions:[]},jalons:[]
      }});
      if (path === "/sandbox/references" && route.request().method() === "POST") {
        archives++;
        return route.fulfill({json:{fichier:{id:"sbxref_00000000-0000-0000-0000-000000000000",empreinte:"a".repeat(64),taille:route.request().postDataBuffer().length}}});
      }
      const source = {versionId:"test",titre:"Essai",produit:"MNT",referenceVerticale:{statut:"declaree",code:"EPSG:5720",libelle:"NGF-IGN69"}};
      if (path === "/geodata/api/terrain/point") return route.fulfill({json:{altitude:412,source,motif:null}});
      if (path === "/geodata/api/terrain/profil") {
        const {ligne:[a,b]} = route.request().postDataJSON();
        const points = Array.from({length:61},(_,i)=>({lon:a[0]+(b[0]-a[0])*i/60,lat:a[1]+(b[1]-a[1])*i/60,altitude:412,source:"test",interpolee:false}));
        // Témoin synthétique F09.R, profil dont le dernier échantillon est doublé.
        points.push({...points.at(-1)});
        return route.fulfill({json:{points,sources:[source]}});
      }
      return route.fulfill({status:404, body:""});
    });
    await page.goto("http://localhost/");
    await page.waitForFunction(()=>!!window.fadiPlanche);
    const racine = page.locator("[data-sandbox-planche]");
    const vue = page.locator("[data-planche-vue]");
    const accord = async (lettre) => {
      await vue.focus();
      await page.keyboard.press("Control+Shift+Space");
      await page.keyboard.press("Shift+T");
      await page.keyboard.press(lettre);
    };
    const icone = id => racine.locator(`[data-planche-panneau-icone="${id}"]`).click();
    await racine.locator("[data-planche-menu-ouvrir]").click();
    await racine.locator('[data-planche-menu-item="extensions"]').click();
    await page.locator('[data-planche-extension-interrupteur="emplacement"]').click();
    await page.locator('[data-planche-extension-interrupteur="emplacement"][aria-checked="true"]').waitFor({state:"attached"});
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await icone("emplacement");
    const lieu = racine.locator("[data-planche-lieu]");
    for (const [champ, valeur] of [["lieu", "Site d'essai"], ["latitude", "46,5191"], ["longitude", "6,6323"], ["nord", "0"]]) await lieu.locator(`[data-planche-lieu-champ="${champ}"]`).fill(valeur);
    await lieu.locator("[data-planche-lieu-enregistrer]").click();
    await page.waitForFunction(()=>window.fadiPlanche.modele().annotations?.reglages?.emplacement?.latitude===46.5191);
    const zero = racine.locator("[data-planche-zero]");
    // Section pliée par défaut : on l'ouvre pour saisir.
    await zero.locator("summary").click();
    await zero.locator("[data-planche-zero-valeur]").click();
    await zero.locator("[data-planche-zero-saisie]").fill("410,00");
    await zero.locator("[data-planche-zero-saisie]").press("Enter");
    await racine.locator('[data-planche-zero="410"] [data-planche-zero-valeur]').waitFor();
    await zero.locator("[data-planche-zero-systeme]").fill("NGF-IGN69");
    await zero.locator("[data-planche-zero-systeme]").press("Enter");
    const enregistrerBase = async systeme => {
      for (const [champ, valeur] of [["e", "500000"], ["n", "300000"], ["systeme", systeme], ["rotation", "0"]]) await racine.locator(`[data-planche-point-de-base-champ="${champ}"]`).fill(valeur);
      await racine.locator("[data-planche-point-de-base-enregistrer]").click();
      await page.waitForFunction(systeme=>window.fadiPlanche.modele().annotations?.reglages?.pointDeBase?.systeme===systeme,systeme);
    };
    if(sansSite){
      await enregistrerBase("EPSG:2154");
      await enregistrerBase("EPSG:26191");
      await accord("Shift+B");
      const manuel=page.locator('[data-planche-c3="limite-coordonnees"]');
      const ajouter=manuel.getByRole("button",{name:langue==="fr"?"Ajouter un sommet":"Add vertex"});
      for(let i=1;i<4;i++) await ajouter.click();
      const champs=manuel.locator("tbody input");
      const valeurs=site.parcelle.vertices.flat().map(String);
      for(const [i,v] of valeurs.entries()) await champs.nth(i).fill(v);
      const tracer=manuel.locator(".est-principal");
      // Coller un tableau : refus avec le numéro de ligne sans rien changer, puis remplacement et export relisible.
      await manuel.locator("[data-section-pliable='limite-coller'] > summary").click();
      const zone=manuel.locator("[data-c3-coller]");
      await zone.fill("S1;500000;300000\nS2;500008\nS3;500008;300003");
      await manuel.locator("[data-c3-coller-valider]").click();
      assert.match(await manuel.getByRole("alert").innerText(),langue==="fr"?/Ligne 2 : coordonnée illisible/:/Line 2: unreadable coordinate/);
      assert.deepEqual(await champs.evaluateAll(elements=>elements.map(e=>e.value)),valeurs);
      await zone.fill("Point\tE\tN\nS1\t500 000,00\t300 000,00\nS2\t500008\t300000\nS3\t500008\t300003\nS4\t500000\t300003");
      await manuel.locator("[data-c3-coller-valider]").click();
      await manuel.getByRole("status").waitFor();
      assert.deepEqual(await manuel.locator("tbody td:first-child").allTextContents(),["S1","S2","S3","S4"]);
      assert.ok(await tracer.isEnabled());
      await manuel.locator("[data-c3-coller]").scrollIntoViewIfNeeded();
      await page.screenshot({path:`${OUT}/coller-${width}-${langue}.png`});
      // Un seul geste rend les anciens sommets.
      await manuel.locator("[data-c3-coller-annuler]").click();
      assert.deepEqual(await champs.evaluateAll(elements=>elements.map(e=>e.value)),valeurs);
      assert.deepEqual(await manuel.locator("tbody td:first-child").allTextContents(),["1","2","3","4"]);
      // Est et Nord échangés : averti, jamais corrigé.
      assert.equal(await manuel.locator("[data-c3-loin]").count(),0);
      await zone.fill("S1;300000;500000\nS2;300000;500008\nS3;300003;500008\nS4;300003;500000");
      await manuel.locator("[data-c3-coller-valider]").click();
      assert.match(await manuel.locator("[data-c3-loin]").innerText(),langue==="fr"?/Est et Nord semblent échangés/:/East and North seem to be swapped/);
      assert.equal(await champs.first().inputValue(),"300000");
      await zone.fill("S1;500000,00;300000,00\nS2;500008;300000\nS3;500008;300003\nS4;500000;300003");
      await manuel.locator("[data-c3-coller-valider]").click();
      assert.equal(await manuel.locator("[data-c3-loin]").count(),0);
      assert.match(await manuel.locator("[data-c3-systeme]").innerText(),/EPSG:26191/);
      // Sans droit d'export dit par le serveur : aucun fichier.
      const csvBouton=manuel.locator("[data-c3-sommets-csv]");
      let fichiers=0; page.on("download",()=>{ fichiers++; });
      await csvBouton.click();
      assert.match(await manuel.getByRole("alert").innerText(),langue==="fr"?/droit d’export/:/export right/);
      assert.equal(fichiers,0);
      exportAccorde=true;
      const [csv]=await Promise.all([page.waitForEvent("download"),csvBouton.click()]);
      assert.match(readFileSync(await csv.path(),"utf8"),/Matricule;E \(EPSG:26191\);N \(EPSG:26191\)\r\nS1;500000,00;300000,00\r\n/);
      await manuel.locator("[data-section-pliable='limite-coller'] > summary").click();
      await tracer.click();
      await page.waitForFunction(()=>Object.values(window.fadiPlanche.modele().racine.occurrences).some(o=>o.donnees?.["limite-cadastrale"]?.aire===24));
      await csvBouton.scrollIntoViewIfNeeded();
      await page.screenshot({path:`${OUT}/limite-${width}-${langue}.png`});
      await vue.focus();
      await page.keyboard.press("Control+z");
      await page.waitForFunction(()=>Object.keys(window.fadiPlanche.modele().racine.occurrences).length===0);
      for(const [i,v] of valeurs.entries()) await champs.nth(i).fill(v);
      assert.ok(await tracer.isEnabled());
      await vue.focus();
      await page.keyboard.press("Control+z");
      await page.waitForFunction(()=>window.fadiPlanche.modele().annotations?.reglages?.pointDeBase?.systeme==="EPSG:2154");
      assert.deepEqual(await champs.evaluateAll(elements=>elements.map(e=>e.value)),valeurs);
      assert.ok(await tracer.isDisabled());
      const alerte=manuel.getByRole("alert");
      assert.equal(await alerte.innerText(),langue==="fr"
        ?"La base a changé. Le brouillon reste en EPSG:26191. Rétablissez ce repère ou effacez la saisie."
        :"The base has changed. The draft remains in EPSG:26191. Restore this system or clear the entries.");
      const reprise=manuel.getByRole("button",{name:langue==="fr"?"Effacer et ressaisir en EPSG:2154":"Clear and re-enter in EPSG:2154"});
      assert.equal(await reprise.locator("svg[data-picto]").count(),1);
      assert.ok(await manuel.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
      await vue.focus();
      await page.keyboard.press("Control+y");
      await page.waitForFunction(()=>window.fadiPlanche.modele().annotations.reglages.pointDeBase.systeme==="EPSG:26191");
      assert.deepEqual(await champs.evaluateAll(elements=>elements.map(e=>e.value)),valeurs);
      assert.ok(await tracer.isEnabled());
      assert.equal(await alerte.count(),0);
      await vue.focus();
      await page.keyboard.press("Control+z");
      await reprise.click();
      assert.deepEqual(await champs.evaluateAll(elements=>elements.map(e=>e.value)),["",""]);
      assert.equal(await manuel.locator("section > div span").first().innerText(),"EPSG:2154");
      assert.ok(await tracer.isDisabled());
      assert.equal(await alerte.count(),0);
      assert.deepEqual(erreurs,[]);
      console.log(width,langue,"Ctrl+Z, restauration et reprise vide OK");
      await page.close();
      continue;
    }
    await enregistrerBase("EPSG:26191");
    await accord("g");
    await page.locator("[data-planche-terrain-charger]").click();
    await page.waitForFunction(()=>Object.values(window.fadiPlanche.modele().racine.occurrences).some(o=>o.donnees?.["terrain-site"]));
    const pas = () => page.evaluate(()=>window.fadiPlanche.pas());
    // Les doublons de bord ne doivent créer ni maille ni lacune (#671).
    const bilanTerrain = () => page.evaluate(() => {
      const m = window.fadiPlanche.modele();
      const o = Object.values(m.racine.occurrences).find(o => o.donnees?.["terrain-site"]);
      const t = o.donnees["terrain-site"];
      const cotes = Object.values(m.annotations.cotes);
      return [o.verrouille, t.points, t.triangles, t.lacunes, cotes.length,
        cotes.every(c => c.altitudeZero === t.zero && c.systeme === t.systemeVertical && c.point.z === 2)];
    });
    const terrain = page.locator("[data-planche-terrain]");
    for (const [intervalle, nombre] of [[20,35],[40,12]]) {
      await terrain.locator('[data-planche-terrain-saisie="pasCotes"]').fill(String(intervalle));
      await terrain.locator("[data-planche-terrain-grille]").click();
      await page.waitForFunction(p => Object.values(window.fadiPlanche.modele().racine.occurrences)
        .some(o => o.donnees?.["terrain-site"]?.pasCotes === p), intervalle);
      assert.deepEqual(await bilanTerrain(), [true,2501,4800,0,nombre,true]);
    }
    for (const n of [35,0]) {
      await vue.focus();
      await page.keyboard.press("Control+z");
      await page.waitForFunction(n => Object.keys(window.fadiPlanche.modele().annotations.cotes).length === n, n);
    }
    const avant = await pas();
    await accord("y");
    const panneau = page.locator('[data-planche-c3="fusionner-leve"]');
    await panneau.waitFor();
    assert.equal(await panneau.locator("kbd").first().innerText(),"Y");
    const charger = data => panneau.locator("input[type=file]").setInputFiles({name:"leve.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(data))});
    const leve = {repere:"local",source:"Essai",systemeVertical:"NGF-IGN69",contour:[[0,0],[6,0],[0,6]].map(([x,y])=>({x,y,altitude:414})),interieurs:[]};
    await charger({...leve,systemeVertical:"autre"});
    await panneau.locator("[role=alert]").waitFor();
    assert(await panneau.locator("button.est-principal").isDisabled());
    await charger(leve);
    await panneau.locator("tbody tr").nth(2).waitFor();
    assert.equal(await panneau.locator("tbody td").nth(3).innerText(),"2");
    assert.equal(await pas(),avant);
    assert.ok(await panneau.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    assert.equal(await panneau.locator("h4").innerText(),langue==="en"?"Merge survey":"Fusionner le levé");
    await panneau.locator("button.est-principal").click();
    await page.waitForFunction(n=>window.fadiPlanche.pas()===n+1,avant);
    assert.ok(await page.evaluate(()=>Object.values(window.fadiPlanche.modele().racine.occurrences).some(o=>o.verrouille && o.donnees?.["terrain-site"]?.leve?.source==="Essai")));
    await vue.focus();
    await page.keyboard.press("Control+z");
    await page.waitForFunction(n=>window.fadiPlanche.pas()===n,avant);
    sourcePlanche = await page.evaluate(()=>window.fadiPlanche.modele());
    await accord("Shift+K");
    const parcelle = page.locator('[data-planche-c3="parcelle-fadi"]');
    await parcelle.getByText("Essai-01").waitFor();
    await parcelle.locator(".est-principal").click();
    await page.waitForFunction(()=>window.fadiPlanche.modele().annotations.reglages.emplacement.latitude===46.52);
    await accord("Shift+B");
    const limite = page.locator('[data-planche-c3="limite-coordonnees"]');
    await limite.waitFor();
    assert.equal(await limite.locator("[data-c3-ecart]").getAttribute("data-c3-ecart"),"1");
    await limite.locator(".est-principal").click();
    await page.waitForFunction(()=>Object.values(window.fadiPlanche.modele().racine.occurrences).some(o=>o.donnees?.["limite-cadastrale"]?.aire===24));
    await accord("Shift+U");
    const insertion = page.locator('[data-planche-c3="inserer-position"]');
    await insertion.locator("button[data-c3-choix]").click();
    const sources=insertion.locator("button[data-c3-source]");
    await sources.nth(1).waitFor();
    assert.deepEqual((await sources.allTextContents()).sort(),["Mur","Wall"]);
    await sources.filter({hasText:/^Mur$/}).click();
    await insertion.locator("button.est-principal").click();
    await page.waitForFunction(()=>Object.values(window.fadiPlanche.modele().annotations.references??{}).some(r=>r.source?.planche==="source-test" && r.placement.z===3));
    assert.equal(archives,1);
    assert.ok(await insertion.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    console.log(width,langue,"Maj+K/B/U · parcelle, limite et insertion OK");
    assert.deepEqual(erreurs,[]);
    console.log(width,langue,"Y · référence, écarts, fusion, annulation OK");
    for(const crs of ["projection d’essai","EPSG:4261","urn:ogc:def:crs:EPSG::4261","+proj=lonlat +datum=WGS84"]){
      await page.goto("http://localhost/?crs="+encodeURIComponent(crs));
      const refus=page.locator('[data-planche-c3="limite-coordonnees"]');
      assert.equal(await refus.getByRole("alert").innerText(),langue==="fr"?"Repère non vérifiable":"Coordinate system cannot be verified");
      assert.ok(await refus.locator(".est-principal").isDisabled());
      assert.equal(await refus.locator("[data-c3-ecart]").count(),0);
    }
    assert.deepEqual(erreurs,[]);
    await page.close();
  }
} finally { await browser.close(); }
