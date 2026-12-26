import { readFileSync } from "node:fs";
// F09.9 · Charger le contexte depuis l'emplacement (voirie, puis bâti d'une couche qualifiée). Recette autonome, sans compte ni réseau : la vraie
// Planche est montée dans une page éphémère, GeoData est simulé par routes interceptées (catalogue et objets exacts).
// CHROMIUM_PATH=/usr/bin/chromium node apps/web/e2e/planche-contexte-emplacement.mjs
import { build } from "esbuild";
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const { outputFiles } = await build({
  absWorkingDir: fileURLToPath(new URL("../", import.meta.url)),
  stdin: { resolveDir: fileURLToPath(new URL("../src/", import.meta.url)), loader: "tsx", contents: `
    import { createRoot } from "react-dom/client";
    import SandboxPlanche from "./modules/sandbox/SandboxPlanche";
    import "./modules/sandbox/sandbox.css";
    import { LANGUE } from "./lib/i18n";
    import { Traducteur } from "./lib/i18n/traduire";
    import { demarrerTraductionDom } from "./lib/i18n/dom";
    import en from "./lib/i18n/en.json";
    if (LANGUE === "en") demarrerTraductionDom(new Traducteur(en));
    createRoot(document.querySelector("#root")).render(<SandboxPlanche/>);
  ` },
  external: ["node:module"],
  plugins: [{name:"assets", setup(b) { b.onLoad({filter:/.*/}, args => args.suffix === "?url" ? { contents:readFileSync(args.path), loader:"file" } : undefined); }}],
  jsx: "automatic", outfile: "recette.js", format: "esm", bundle: true, write: false,
  define: { "process.env.NODE_ENV": '"production"' },
});

// Catalogue simulé : une couche de voirie qualifiée (highway), « Canaux d'eau » qualifiée mais non voirie (écartée et
// comptée), une couche de polygones sans qualification, une couche de polygones
// provisoire, une couche de communes qualifiée mais non bâtie et une couche linéaire sans droit d'export (écartées), et
// une couche bâtie qualifiée qui expose `building`, autour du site d'essai.
const empriseCouche = JSON.stringify({ type: "Polygon", coordinates: [[[6.62, 46.51], [6.64, 46.51], [6.64, 46.53], [6.62, 46.53], [6.62, 46.51]]] });
const droits = { consultation: "autorise", export: "autorise", tuiles: "autorise" };
const version = (id, x = {}) => ({ id, libelle: "Base d'essai", licence: "ODbL 1.0", attribution: "© contributeurs d'essai", droits, source: { titre: "Voirie d'essai" }, ...x });
const CATALOGUE = { suivant: null, couches: [
  { id: "c-voirie", titre: "Voirie d'essai", typeGeometrie: "ligne", raster: null, emprise: empriseCouche, proprietesExposees: ["code", "highway"],
    version: version("v-voirie", { qualification: { etat: "qualifiee" } }) },
  { id: "osm-mar-canaux", titre: "Canaux d'eau", typeGeometrie: "ligne", raster: null, emprise: empriseCouche, proprietesExposees: ["code", "waterway"],
    version: version("v-canaux", { qualification: { etat: "qualifiee" } }) },
  { id: "c-bati", titre: "Polygones d'essai", typeGeometrie: "polygone", raster: null, emprise: empriseCouche, version: version("v-bati") },
  { id: "c-bati-p", titre: "Bâti provisoire", typeGeometrie: "polygone", raster: null, emprise: empriseCouche,
    version: version("v-bati-p", { qualification: { etat: "provisoire", motif: "Relevé partiel d'essai", decision: "D-GD-1" } }) },
  { id: "c-communes", titre: "Communes qualifiées", typeGeometrie: "polygone", raster: null, emprise: empriseCouche, proprietesExposees: ["code", "population"],
    version: version("v-communes", { qualification: { etat: "qualifiee" } }) },
  { id: "c-bati-q", titre: "Bâti d'essai", typeGeometrie: "polygone", raster: null, emprise: empriseCouche, proprietesExposees: ["code", "building", "height", "building:levels"],
    version: version("v-bati-q", { licence: "ODbL 1.0", attribution: "© bâti d'essai", qualification: { etat: "qualifiee" } }) },
  { id: "c-sans-export", titre: "Sans export", typeGeometrie: "ligne", raster: null, emprise: empriseCouche, version: version("v-se", { droits: { ...droits, export: "refuse" } }) },
] };
const L = (pts) => ({ type: "LineString", coordinates: pts });
// Deux axes qui se croisent (dont un brisé) et un point, à quelques dizaines de mètres de l'emplacement.
const OBJETS = [
  { code: "way/1", nom: "Rue A", geometrie: L([[6.6318, 46.5191], [6.6323, 46.5192], [6.6328, 46.5191]]), proprietes: { highway: "residential" } },
  { code: "way/2", nom: null, geometrie: L([[6.6323, 46.5187], [6.6323, 46.5195]]), proprietes: { highway: "service" } },
  { code: "node/3", nom: null, geometrie: { type: "Point", coordinates: [6.6323, 46.5191] }, proprietes: { highway: "crossing" } },
];

// Bâti : une emprise avec `height` en mètres, une avec ses seuls niveaux (hauteur non évaluée), un point et un polygone
// sans balise `building` écartés.
const P = (pts) => ({ type: "Polygon", coordinates: [[...pts, pts[0]]] });
const OBJETS_BATI = [
  { code: "way/10", nom: null, geometrie: P([[6.6319, 46.5193], [6.6321, 46.5193], [6.6321, 46.5194], [6.6319, 46.5194]]), proprietes: { building: "yes", height: "9.5", "building:levels": "3" } },
  { code: "way/11", nom: null, geometrie: P([[6.6325, 46.5188], [6.6327, 46.5188], [6.6327, 46.5189]]), proprietes: { building: "house", "building:levels": "3" } },
  { code: "way/13", nom: null, geometrie: P([[6.6315, 46.5186], [6.6316, 46.5186], [6.6316, 46.5187]]), proprietes: { "building:levels": "2" } },
  { code: "node/12", nom: null, geometrie: { type: "Point", coordinates: [6.6324, 46.5190] }, proprietes: {} },
];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args:["--enable-unsafe-swiftshader"] });
try {
  for (const [width, langue] of [[1280,"fr"], [390,"en"]]) {
    const fr = langue === "fr";
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    const erreurs = [];
    page.on("pageerror", e => { console.error(e.message); erreurs.push(e.message); });
    await page.addInitScript(l => localStorage.setItem("fadi.langue",l),langue);
    let refuser = false, rejeter = false, nonLu = null, retenir = false, liberer = () => {};
    const demandes = [];
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      const path = url.pathname;
      if (path === "/") return route.fulfill({contentType:"text/html",body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>*{box-sizing:border-box}body{margin:0;font:14px Arial}</style><link rel="stylesheet" href="/recette.css"><div id="root"></div><script type="module" src="/recette.js"></script>'});
      const fichier = outputFiles.find(f=>f.path.endsWith(path));
      if (fichier) return route.fulfill({body:fichier.text,contentType:path.endsWith(".css")?"text/css":"application/javascript"});
      if (path === "/sites/api/sites") return route.fulfill({json:{sites:[]}});
      if (path === "/geodata/api/catalogue") return route.fulfill({json:CATALOGUE});
      if (path === "/geodata/api/couches/c-voirie/objets-emprise") {
        demandes.push(Object.fromEntries(url.searchParams));
        if (retenir) await new Promise(r => { liberer = r; });
        if (nonLu?.voirie) return route.fulfill({status:409, json:nonLu.voirie});
        if (rejeter) return route.fulfill({status:400, json:{error:"validation", message:"Emprise trop grande."}});
        if (refuser) return route.fulfill({status:404, json:{error:"not_found", message:"Ressource introuvable."}});
        return route.fulfill({json:{coucheId:"c-voirie",versionId:"v-voirie",titre:"Voirie d'essai",source:"Voirie d'essai",libelle:"Base d'essai",
          licence:"ODbL 1.0",attribution:"© contributeurs d'essai",emprise:[0,0,0,0],objets:OBJETS}});
      }
      if (path === "/geodata/api/couches/c-bati-q/objets-emprise") {
        demandes.push(Object.fromEntries(url.searchParams));
        if (nonLu?.bati) return route.fulfill({status:409, json:nonLu.bati});
        return route.fulfill({json:{coucheId:"c-bati-q",versionId:"v-bati-q",titre:"Bâti d'essai",source:"Voirie d'essai",libelle:"Base d'essai",
          licence:"ODbL 1.0",attribution:"© bâti d'essai",emprise:[0,0,0,0],objets:OBJETS_BATI}});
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
    await racine.locator("[data-planche-menu-ouvrir]").click();
    await racine.locator('[data-planche-menu-item="extensions"]').click();
    await page.locator('[data-planche-extension-interrupteur="emplacement"]').click();
    await page.locator('[data-planche-extension-interrupteur="emplacement"][aria-checked="true"]').waitFor({state:"attached"});
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await racine.locator('[data-planche-panneau-icone="emplacement"]').click();
    const lieu = racine.locator("[data-planche-lieu]");
    for (const [champ, valeur] of [["lieu", "Site d'essai"], ["latitude", "46,5191"], ["longitude", "6,6323"], ["nord", "15"]]) await lieu.locator(`[data-planche-lieu-champ="${champ}"]`).fill(valeur);
    await lieu.locator("[data-planche-lieu-enregistrer]").click();
    await page.waitForFunction(()=>window.fadiPlanche.modele().annotations?.reglages?.emplacement?.nord===15);

    // Porte Site, Maj+W : la commande s'ouvre, avec son icône et sa lettre dans la barre du panneau.
    await accord("Shift+W");
    const panneau = page.locator('[data-planche-c3="contexte-emplacement"]');
    await panneau.waitFor();
    const bouton = panneau.locator("nav button[aria-pressed=true]");
    assert.equal(await bouton.count(), 1);
    assert.equal(await bouton.locator("svg").count(), 1);
    assert.match(await bouton.locator("kbd").innerText(), /W$/);
    assert.equal(await panneau.locator("h4").innerText(), fr ? "Charger le contexte depuis l’emplacement" : "Load context from location");
    // Bâti non lu par cette commande, déclaré non évalué ; aucune provenance inventée.
    const BATI = fr ? "Non évalué (non lu par cette commande)" : "Not assessed (not read by this command)";
    assert.equal(await panneau.locator("[data-c3-bati]").innerText(), BATI);
    assert.equal(await panneau.locator("[data-c3-licence]").innerText(), fr ? "Non évaluée" : "Not evaluated");
    assert.ok(await panneau.locator("[data-c3-lire]").isDisabled());
    assert.ok(await panneau.locator("button.est-principal:not([data-axes-terrain] button)").isDisabled());

    // Côté hors borne : refus, rien n'est cherché.
    await panneau.locator("[data-c3-cote]").fill("5000");
    await panneau.getByRole("alert").waitFor();
    assert.ok(await panneau.locator("[data-c3-chercher]").isDisabled());
    await panneau.locator("[data-c3-cote]").fill("200");

    // Catalogue : seule la couche linéaire autorisée est retenue ; sa provenance s'affiche avant la lecture. Bâti : seule
    // la couche surfacique qualifiée est proposée (désignée, car seule) ; on lit d'abord la voirie sans bâti.
    await panneau.locator("[data-c3-chercher]").click();
    await panneau.locator("[data-c3-licence]", { hasText: "ODbL 1.0" }).waitFor();
    assert.equal(await panneau.locator("select").count(), 1);
    const choixBati = panneau.locator("[data-c3-couche-bati]");
    assert.equal(await choixBati.inputValue(), "c-bati-q");
    assert.deepEqual(await choixBati.locator("option").evaluateAll(os => os.map(o => o.value)), ["", "c-bati-q"]);
    assert.equal(await panneau.locator("[data-c3-bati-attribution]").innerText(), "© bâti d'essai");
    await choixBati.selectOption("");
    assert.equal(await panneau.locator("[data-c3-bati-licence]").count(), 0);
    assert.equal(await panneau.locator("[data-c3-attribution]").innerText(), "© contributeurs d'essai");
    // « Canaux d'eau » n'est pas proposée comme voirie : écartée et comptée, jamais supposée.
    assert.equal(await panneau.locator("[data-c3-ecartees]").getAttribute("data-c3-ecartees"), "1");
    assert.equal(await panneau.locator("[data-c3-ecartees]").innerText(), fr ? "1 couche linéaire écartée : non qualifiée comme voirie (balise highway)" : "1 line layer set aside: not qualified as streets (highway tag)");
    assert.equal(await panneau.getByText("Canaux d'eau").count(), 0);
    // Une seule couche : son titre s'affiche quand même, non traduit.
    assert.ok(await panneau.locator("div", { hasText: fr ? "Couche" : "Layer" }).filter({ hasText: "Voirie d'essai" }).count() > 0);

    // Lecture : emprise WGS 84 autour de l'emplacement, version attendue ; deux axes posés, le point écarté.
    await panneau.locator("[data-c3-lire]").click();
    await panneau.locator("[data-c3-axes]").waitFor();
    assert.equal(await panneau.locator("[data-c3-axes]").getAttribute("data-c3-axes"), "2");
    const d = demandes.at(-1);
    assert.equal(d.version, "v-voirie");
    const [o, s, e, n] = d.bbox.split(",").map(Number);
    assert.ok(o < 6.6323 && 6.6323 < e && s < 46.5191 && 46.5191 < n, d.bbox);
    assert.ok(e - o < 0.01 && n - s < 0.01, d.bbox);
    assert.equal(await panneau.locator("[data-c3-apercu] line").count(), 3);
    await panneau.getByText(fr ? "200 par 200 m, repère local" : "200 by 200 m, local frame", { exact: true }).waitFor();
    assert.equal(await panneau.locator("[data-c3-bati]").innerText(), BATI);
    assert.ok(await panneau.evaluate(el=>el.scrollWidth<=el.clientWidth+1));

    // Pose : un seul pas d'annulation, groupe verrouillé d'arêtes sans face, provenance et bâti non évalué gardés.
    const pas = () => page.evaluate(()=>window.fadiPlanche.pas());
    const avant = await pas();
    await panneau.locator("button.est-principal:not([data-axes-terrain] button)").click();
    await page.waitForFunction(n=>window.fadiPlanche.pas()===n+1, avant);
    const pose = await page.evaluate(()=>{
      const m = window.fadiPlanche.modele();
      const o = Object.values(m.racine.occurrences).find(x=>x.donnees?.["contexte-site"]);
      if (!o) return null;
      const c = m.definitions[o.definition].contenu;
      const nb = v => (v instanceof Map ? v.size : Object.keys(v ?? {}).length);
      return { verrouille: !!o.verrouille, faces: nb(c.faces), aretes: nb(c.aretes), info: o.donnees["contexte-site"] };
    });
    assert.ok(pose, "contexte posé");
    assert.equal(pose.verrouille, true);
    assert.equal(pose.faces, 0);
    assert.ok(pose.aretes >= 3);
    assert.deepEqual([pose.info.axes, pose.info.ignores, pose.info.cote, pose.info.licence, pose.info.largeur, pose.info.bati.motif],
      [2, 1, 200, "ODbL 1.0", "non-evaluee", "non-lu"]);
    await vue.focus();
    await page.keyboard.press("Control+z");
    await page.waitForFunction(n=>window.fadiPlanche.pas()===n, avant);
    assert.equal(await page.evaluate(()=>Object.values(window.fadiPlanche.modele().racine.occurrences).some(x=>x.donnees?.["contexte-site"])), false);

    // Bâti qualifié : emprises posées ; hauteur depuis `height` seulement, l'autre reste non évaluée (niveaux non convertis).
    await accord("Shift+W");
    await choixBati.selectOption("c-bati-q");
    await panneau.locator("[data-c3-lire]").click();
    await panneau.locator('[data-c3-bati="evalue"]').waitFor();
    assert.equal(await panneau.locator("[data-c3-bati]").innerText(), fr ? "2 emprises, 1 hauteur évaluée" : "2 footprints, 1 height assessed");
    assert.equal(await panneau.locator("[data-c3-bati-non-evaluees]").innerText(), "1");
    assert.equal(demandes.at(-1).version, "v-bati-q");
    assert.equal(await panneau.locator("[data-c3-apercu] line").count(), 3 + 4 + 3);
    await panneau.locator("button.est-principal:not([data-axes-terrain] button)").click();
    await page.waitForFunction(n=>window.fadiPlanche.pas()===n+1, avant);
    await panneau.getByRole("status").filter({ hasText: fr ? "Voirie et bâti posés." : "Streets and buildings placed." }).waitFor();
    const poseBati = await page.evaluate(()=>{
      const m = window.fadiPlanche.modele();
      const o = Object.values(m.racine.occurrences).find(x=>x.donnees?.["contexte-site"]);
      const c = m.definitions[o.definition].contenu;
      const nb = v => (v instanceof Map ? v.size : Object.keys(v ?? {}).length);
      return { faces: nb(c.faces), aretes: nb(c.aretes), bati: o.donnees["contexte-site"].bati };
    });
    assert.equal(poseBati.faces, 0);
    assert.deepEqual([poseBati.bati.etat, poseBati.bati.coucheId, poseBati.bati.versionId, poseBati.bati.attribution, poseBati.bati.emprises, poseBati.bati.ignores, poseBati.bati.hauteursEvaluees],
      ["evalue", "c-bati-q", "v-bati-q", "© bâti d'essai", 2, 2, 1]);
    assert.deepEqual(poseBati.bati.batiments.map(b => [b.code, b.hauteur.etat, b.hauteur.metres ?? null, b.niveaux.nombre ?? null]),
      [["way/10", "evaluee", 9.5, 3], ["way/11", "non-evaluee", null, 3]]);
    await vue.focus();
    await page.keyboard.press("Control+z");
    await page.waitForFunction(n=>window.fadiPlanche.pas()===n, avant);

    // Réponse tardive (revue E-27, P1) : la lecture part à 200 m, le côté passe à 100 m avant la réponse ; elle est jetée,
    // rien n'est affiché ni posable avec l'ancienne emprise.
    retenir = true;
    await panneau.locator("[data-c3-lire]").click();
    await page.waitForFunction(() => document.querySelector('[data-c3-contexte="lecture"]'));
    await panneau.locator("[data-c3-cote]").fill("100");
    const reponseBati = page.waitForResponse(r => r.url().includes("/couches/c-bati-q/objets-emprise"));
    retenir = false; liberer();
    await reponseBati;
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    assert.equal(await panneau.locator("[data-c3-axes]").count(), 0);
    assert.equal(await panneau.locator('[data-c3-bati="evalue"]').count(), 0);
    assert.ok(await panneau.locator("button.est-principal:not([data-axes-terrain] button)").isDisabled());
    assert.equal(await pas(), avant);
    await panneau.locator("[data-c3-cote]").fill("200");

    // Lecture refusée par GeoData : « non évalué », rien n'est posé.
    refuser = true;
    await accord("Shift+W");
    await panneau.locator("[data-c3-lire]").click();
    await panneau.getByRole("alert").filter({ hasText: fr ? "Non évalué (lecture refusée)" : "Not assessed (read access denied)" }).waitFor();
    assert.ok(await panneau.locator("button.est-principal:not([data-axes-terrain] button)").isDisabled());
    assert.equal(await pas(), avant);

    // Demande rejetée par GeoData (emprise hors borne) : message dédié, pas « GeoData indisponible ».
    refuser = false; rejeter = true;
    await panneau.locator("[data-c3-lire]").click();
    await panneau.getByRole("alert").filter({ hasText: fr ? "Emprise trop grande à cette latitude : réduisez le côté" : "Extent too large at this latitude: reduce the side" }).waitFor();
    assert.equal(await pas(), avant);

    // GEO-OSM : zones OpenStreetMap non lues (409) nommées par leur position, avec le motif du serveur, sans coordonnée ;
    // la couche concernée est dite, rien n'est posable. Un changement de côté efface le message.
    rejeter = false;
    const maille = (o, s, motif) => ({ maille: "x", emprise: [o, s, o + 0.01, s + 0.01], motif });
    const zones = panneau.locator("[data-c3-zones-non-lues]");
    nonLu = { voirie: { error: "osm-non-evalue", message: "x", mailles: [maille(6.63, 46.51, "Zone non lue."), maille(6.62, 46.51, "Quota du jour vers le fournisseur atteint.")] } };
    await panneau.locator("[data-c3-lire]").click();
    await zones.waitFor();
    assert.equal(await zones.getAttribute("role"), "alert");
    assert.deepEqual((await zones.innerText()).split("\n").map(x => x.trim()).filter(Boolean), fr
      ? ["Voirie non évaluée : 2 zones à lire dans GeoData.", "Zone de l’emplacement", "Zone non lue.", "Zone à l’ouest de l’emplacement", "Quota du jour vers le fournisseur atteint."]
      : ["Streets not assessed: 2 zones to read in GeoData.", "Zone of the location", "Zone not read.", "Zone west of the location", "Daily quota towards the provider reached."]);
    assert.equal(await panneau.getByText(fr ? "GeoData indisponible." : "GeoData unavailable.").count(), 0);
    assert.ok(await panneau.locator("button.est-principal:not([data-axes-terrain] button)").isDisabled());
    assert.ok(await panneau.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await zones.scrollIntoViewIfNeeded();
    assert.ok(await zones.evaluate(el => { const r = el.getBoundingClientRect(); const x = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!x && el.contains(x); }), "message visible, non recouvert");
    if (process.env.CAPTURES) await page.screenshot({ path: `${process.env.CAPTURES}/zones-non-lues-${width}-${langue}.png` });
    await panneau.locator("[data-c3-cote]").fill("150");
    assert.equal(await zones.count(), 0);
    nonLu = { bati: { error: "osm-non-evalue", message: "x", mailles: [maille(6.63, 46.51, "Zone non lue.")] } };
    await panneau.locator("[data-c3-cote]").fill("200");
    await choixBati.selectOption("c-bati-q");
    await panneau.locator("[data-c3-lire]").click();
    await zones.getByText(fr ? "Bâti non évalué : 1 zone à lire dans GeoData." : "Buildings not assessed: 1 zone to read in GeoData.").waitFor();
    assert.equal(await panneau.locator("[data-c3-axes]").count(), 0);
    // Voirie et bâti manquent tous les deux : annoncés ensemble, en une seule lecture ; une zone mal formée reste comptée.
    nonLu = { voirie: { error: "osm-non-evalue", mailles: [maille(6.63, 46.51, "Zone non lue."), { motif: "Zone non lue." }] }, bati: { error: "osm-non-evalue", mailles: [maille(6.62, 46.51, "Quota du jour vers le fournisseur atteint.")] } };
    await panneau.locator("[data-c3-lire]").click();
    await zones.getByText(fr ? "Bâti non évalué : 1 zone à lire dans GeoData." : "Buildings not assessed: 1 zone to read in GeoData.").waitFor();
    assert.deepEqual((await zones.innerText()).split("\n").map(x => x.trim()).filter(Boolean), fr
      ? ["Voirie non évaluée : 2 zones à lire dans GeoData.", "Zone de l’emplacement", "Zone non lue.", "Position non évaluée", "Zone non lue.", "Bâti non évalué : 1 zone à lire dans GeoData.", "Zone à l’ouest de l’emplacement", "Quota du jour vers le fournisseur atteint."]
      : ["Streets not assessed: 2 zones to read in GeoData.", "Zone of the location", "Zone not read.", "Position not assessed", "Zone not read.", "Buildings not assessed: 1 zone to read in GeoData.", "Zone west of the location", "Daily quota towards the provider reached."]);
    assert.ok(await panneau.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    if (process.env.CAPTURES) { await zones.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.CAPTURES}/voirie-et-bati-non-lus-${width}-${langue}.png` }); }
    // Refus sans liste de zones : la couche est dite, aucune zone n'est nommée.
    nonLu = { voirie: { error: "osm-non-evalue" } };
    await panneau.locator("[data-c3-lire]").click();
    await zones.getByText(fr ? "Voirie non évaluée : zones à lire dans GeoData." : "Streets not assessed: zones to read in GeoData.").waitFor();
    assert.equal(await zones.locator("li").count(), 0);
    // Autre conflit : rien n'est inventé, message général.
    nonLu = { voirie: { error: "conflit" } };
    await panneau.locator("[data-c3-lire]").click();
    await panneau.getByRole("alert").filter({ hasText: fr ? "GeoData indisponible." : "GeoData unavailable." }).waitFor();
    assert.equal(await zones.count(), 0);
    assert.equal(await pas(), avant);
    assert.deepEqual(erreurs, []);
    console.log(width, langue, "Maj+T, Maj+W · catalogue, provenance, lecture, pose en un pas, annulation, bâti qualifié, refus, emprise rejetée OK");
    await page.close();
  }
} finally { await browser.close(); }
