/**
 * Unités du site de projet : menus Sites réels, imports et sauvegarde par l'API.
 * Le site historique est un site témoin dont seule la représentation à la lecture
 * est remplacée. La conservation de l'historique en base est vérifiée côté API.
 * Compte de recette créé par le courriel (MAILPIT_URL ou API_LOG) : hors préproduction.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendreSynchroAuRepos } from "./lib-synchro-planche.mjs";

const BASE = new URL(process.env.BASE_URL ?? "http://localhost:3001").origin;
const SITES = `${BASE}/sites/api`;
const CAS = [
  { nom: "pieds", unite: "ft", motif: "unite_pied" },
  { nom: "degres", unite: "deg", motif: "unite_degre" },
  { nom: "vide", unite: "", motif: "unite_vide" },
  { nom: "blanche", unite: "   ", motif: "unite_blanche" },
  { nom: "absente", motif: "unite_absente" },
];
const MESSAGES = {
  fr: {
    unite_pied: "L'unité en pieds est incompatible avec ce système de coordonnées.",
    unite_degre: "L'unité en degrés est incompatible avec ce système de coordonnées.",
    unite_vide: "Le champ d'unité de la parcelle est vide.",
    unite_blanche: "Le champ d'unité de la parcelle ne contient que des espaces.",
    unite_absente: "L'unité de la parcelle n'est pas déclarée.",
    exigence: "Ce système exige des coordonnées déclarées en mètres (m).",
    historique: "Parcelle non évaluée.",
  },
  en: {
    unite_pied: "The unit in feet is incompatible with this coordinate system.",
    unite_degre: "The unit in degrees is incompatible with this coordinate system.",
    unite_vide: "The parcel unit field is empty.",
    unite_blanche: "The parcel unit field contains only spaces.",
    unite_absente: "The parcel unit is not declared.",
    exigence: "This system requires coordinates declared in metres (m).",
    historique: "Parcel not evaluated.",
  },
};
const MODULES = {
  Planche: {
    chemin: "/sandbox",
    menu: '[data-planche-menu-bandeau="sites"]',
    article: (id) => `[data-planche-menu-bandeau-entree="sites-${id}"]`,
    parcelle: { crs: "EPSG:26191", vertices: [[400000, 300000], [400020, 300000], [400020, 300020], [400000, 300020]] },
  },
  GeoData: {
    chemin: "/geodata",
    menu: "[data-gd-sites]",
    article: (id) => `[data-gd-sites-article="${id}"]`,
    parcelle: { crs: "EPSG:2154", vertices: [[650000, 6860000], [650020, 6860000], [650020, 6860020], [650000, 6860020]] },
  },
};

async function choisir(page, module, action) {
  await page.locator(module.menu).click();
  await page.locator(module.article(action)).click();
}

async function importer(page, module, nom, unite) {
  const parcelle = unite === undefined ? module.parcelle : { ...module.parcelle, units: unite };
  const fichier = { format: "fadi-site-de-projet", version: 1, fiche: { nom }, parcelle };
  const dialogue = page.waitForEvent("filechooser");
  await choisir(page, module, "importer");
  const reponse = page.waitForResponse(r => r.url() === `${SITES}/import` && r.request().method() === "POST");
  await (await dialogue).setFiles({
    name: `${nom}.site.json`,
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(fichier)),
  });
  return reponse;
}

async function ouvrir(page, module, id) {
  await choisir(page, module, "ouvrir");
  const dialogue = page.locator("[data-sites-fenetre]");
  await dialogue.locator(`[data-sites-ligne="${id}"]`).click();
  await dialogue.locator("[data-sites-ouvrir]").click();
  await dialogue.waitFor({ state: "hidden" });
}

async function attendreMotif(page, langue, motif, historique = false) {
  const m = MESSAGES[langue];
  const texte = [historique ? m.historique : null, m[motif], m.exigence].filter(Boolean).join(" ");
  const selecteur = `[data-sites-motif="${motif}"][role="${historique ? "status" : "alert"}"]`;
  await page.locator(selecteur).waitFor({ state: "visible" });
  const motifAffiche = await page.waitForFunction(
    ({ selecteur, texte }) => document.querySelector(selecteur)?.textContent?.trim() === texte,
    { selecteur, texte },
  );
  await motifAffiche.dispose();
  // Posé hors de la page hôte : les barres flottantes de GeoData ne peuvent plus le couvrir.
  assert.equal(await page.locator(selecteur).evaluate(e => e.parentElement === document.body), true, "message au-dessus des barres d'outils");
}

async function lireJson(page, chemin) {
  const r = await page.request.get(`${SITES}${chemin}`);
  assert.equal(r.status(), 200, `GET ${chemin}`);
  return r.json();
}

async function liste(page) {
  return (await lireJson(page, "/sites")).sites.map(({ id, revision }) => ({ id, revision }));
}

async function attendreEmplacement(page, position) {
  await page.locator('[data-planche-lieu="renseigne"]').waitFor();
  await (await page.waitForFunction(({ longitude, latitude }) => {
    const valeur = (c) => Number(document.querySelector(`[data-planche-lieu-champ="${c}"]`)?.value.replace(",", "."));
    return Math.abs(valeur("longitude") - longitude) < 1e-5 && Math.abs(valeur("latitude") - latitude) < 1e-5;
  }, position)).dispose();
}

async function attendreCadrage(page, position) {
  await (await page.waitForFunction(({ longitude, latitude }) => {
    const vue = new URLSearchParams(location.hash.slice(1)).get("v");
    if (!vue) return false;
    const [lon, lat, zoom] = vue.split(",").map(Number);
    return Math.abs(lon - longitude) < 1e-5 && Math.abs(lat - latitude) < 1e-5 && zoom === 17;
  }, position)).dispose();
}

async function lireSituation(page, module) {
  if (module === MODULES.Planche) {
    return Promise.all(["longitude", "latitude", "lieu"].map(c =>
      page.locator(`[data-planche-lieu-champ="${c}"]`).inputValue()));
  }
  const vue = new URLSearchParams(new URL(page.url()).hash.slice(1)).get("v");
  assert.ok(vue, "la caméra GeoData est lisible dans l'adresse");
  return { vue, zoom: await page.locator("main.gd-carte").getAttribute("data-gd-zoom") };
}

async function observerSynchro(page) {
  const enCours = new Set();
  let dernier = performance.now();
  page.on("request", (r) => {
    if (r.method() !== "PUT" || !new URL(r.url()).pathname.startsWith("/sandbox/planches/")) return;
    enCours.add(r);
    dernier = performance.now();
  });
  const termine = (r) => { if (enCours.delete(r)) dernier = performance.now(); };
  page.on("requestfinished", termine);
  page.on("requestfailed", termine);
  await page.exposeFunction("sitesRecetteSynchroAuRepos", () =>
    enCours.size === 0 && performance.now() - dernier >= 1_500);
}

async function preparerHistorique(page, module) {
  const r = await page.request.post(`${SITES}/sites`, {
    headers: { origin: BASE },
    data: { fiche: { nom: "Site historique temoin" }, parcelle: { ...module.parcelle, units: "m" } },
  });
  assert.equal(r.status(), 201);
  const original = await r.json();
  const chemin = `/sites/${original.id}`;
  const rattachements = [];
  const noterRattachement = (r) => {
    if (r.method() === "POST" && r.url() === `${SITES}${chemin}/lien`) rattachements.push(r);
  };
  page.on("request", noterRattachement);
  // Seule la lecture du témoin est contrôlée. Un POST de rattachement éventuel
  // part vers le serveur et rend la recette rouge, sans réponse de succès fabriquée.
  await page.route(`${SITES}${chemin}`, async route => {
    if (route.request().method() !== "GET") return route.continue();
    const reponse = await route.fetch();
    assert.equal(reponse.status(), 200);
    const site = await reponse.json();
    await route.fulfill({ response: reponse, json: {
      ...site,
      parcelle: { ...site.parcelle, units: "ft" },
      position: null,
      qualificationParcelle: { etat: "non évaluée", motif: "unite_pied", uniteRecue: "ft" },
    } });
  });
  return { original, chemin, rattachements };
}

async function verifierLiens(page, lien, metrique, historique, phase) {
  assert.equal(historique.rattachements.length, 0, `${phase} : aucun POST /lien pour le site historique`);
  const relu = await lireJson(page, historique.chemin);
  assert.deepEqual(relu.liens, [], `${phase} : le site historique reste sans lien`);
  if (!lien) return relu;
  const filtre = new URLSearchParams(lien);
  const lies = (await lireJson(page, `/sites?${filtre}`)).sites.map(s => s.id);
  assert.deepEqual(lies, [metrique.id], `${phase} : la Planche conserve le site métrique`);
  return relu;
}

async function verifierPiecesSansLien(page, historique, langue) {
  await ouvrir(page, MODULES.Planche, historique.original.id);
  await verifierLiens(page, null, null, historique, "ouverture sur une Planche sans lien");
  await attendreMotif(page, langue, "unite_pied", true);

  const racine = page.locator("[data-sandbox-planche]");
  await racine.locator("[data-planche-menu-ouvrir]").click();
  await racine.locator('[data-planche-menu-item="extensions"]').click();
  const controle = racine.locator('[data-planche-extension-interrupteur="controle"]');
  if (await controle.getAttribute("aria-checked") === "false") await controle.click();
  await racine.locator('[data-planche-extension-interrupteur="controle"][aria-checked="true"]').waitFor();
  await racine.locator("[data-planche-extensions-fermer]").click();
  await racine.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+Shift+F12");
  const rattache = racine.locator('[data-planche-controle-vue="pieces"] [data-planche-site="rattache"]');
  await rattache.waitFor();
  assert.equal((await rattache.textContent()).trim(), langue === "fr" ? "non" : "no",
    "le contrôle des pièces ne présente pas la consultation comme un rattachement");
}

async function constaterHistorique(page, module, situation, langue, metrique, historique) {
  const { original, chemin } = historique;
  const lien = module === MODULES.Planche ? metrique.liens.find(l => l.genre === "planche") : null;
  if (module === MODULES.Planche) assert.ok(lien?.cible, "l'import métrique a rattaché le site à la Planche");
  await verifierLiens(page, lien, metrique, historique, "avant ouverture");

  await ouvrir(page, module, original.id);
  await verifierLiens(page, lien, metrique, historique, "après ouverture");
  await attendreMotif(page, langue, "unite_pied", true);
  assert.deepEqual(await lireSituation(page, module), situation, "l'ouverture historique conserve l'Emplacement ou le cadrage");

  const reponse = page.waitForResponse(res =>
    res.url() === `${SITES}${chemin}` && res.request().method() === "PUT");
  await choisir(page, module, "sauvegarder");
  const sauvegarde = await reponse;
  const corps = sauvegarde.request().postDataJSON();
  assert.equal(corps.revisionAttendue, original.revision);
  assert.equal(corps.parcelle.units, "ft");
  assert.equal(Object.hasOwn(corps, "lien"), false, "le PUT historique ne demande aucun rattachement");
  assert.deepEqual(corps.observations, original.observations, "aucune observation d'un autre site n'est attribuée à l'historique");
  assert.equal(sauvegarde.status(), 400);
  assert.equal((await sauvegarde.json()).motif, "unite_pied");
  await attendreMotif(page, langue, "unite_pied");
  assert.deepEqual(await lireSituation(page, module), situation);
  const relu = await verifierLiens(page, lien, metrique, historique, "après le PUT refusé");
  assert.equal(relu.revision, original.revision);
  assert.deepEqual(relu.observations, original.observations);
  assert.deepEqual(relu.parcelle, original.parcelle);

  if (lien) {
    // Laisser la version locale enregistrée et attendre la fin de toute écriture serveur depuis 1,5 s.
    await attendreSynchroAuRepos(page);
    await (await page.waitForFunction(() => window.sitesRecetteSynchroAuRepos())).dispose();
    const relecture = page.waitForResponse(r =>
      r.url() === `${SITES}/sites/${metrique.id}` && r.request().method() === "GET" && r.status() === 200);
    await page.reload();
    await relecture;
    await verifierLiens(page, lien, metrique, historique, "après rechargement");
    await page.locator(module.menu).waitFor();
    if (!await page.locator('[data-planche-lieu="renseigne"]').isVisible()) {
      await page.locator('[data-planche-panneau-icone="emplacement"]').click();
    }
    await attendreEmplacement(page, metrique.position);
    assert.deepEqual(await lireSituation(page, module), situation, "la Planche rechargée garde l'Emplacement métrique");
  }
}

async function verifierModule(page, nom, module, langue) {
  await page.goto(`${BASE}${module.chemin}`);
  await page.locator(module.menu).waitFor();
  if (module === MODULES.GeoData) {
    await page.locator('[data-gd-moteur][data-gd-etat-moteur="pret"]').waitFor();
    await (await page.waitForFunction(() => new URLSearchParams(location.hash.slice(1)).has("v"))).dispose();
  }
  const historique = await preparerHistorique(page, module);
  if (module === MODULES.Planche) await verifierPiecesSansLien(page, historique, langue);
  const avant = module === MODULES.GeoData ? await lireSituation(page, module) : null;
  const metre = await importer(page, module, `Site metrique ${nom}`, "m");
  assert.equal(metre.status(), 201);
  const valide = await metre.json();
  assert.equal(valide.parcelle.units, "m");
  assert.equal(valide.position?.hypothese, false);
  if (module === MODULES.Planche) await attendreEmplacement(page, valide.position);
  else await attendreCadrage(page, valide.position);
  const situation = await lireSituation(page, module);
  if (avant) assert.notDeepEqual(situation, avant, "l'import métrique recentre réellement la carte");

  const sites = await liste(page);
  assert.ok(sites.some(s => s.id === valide.id));
  for (const { nom: cas, unite, motif } of CAS) {
    const refus = await importer(page, module, `Refus ${nom} ${cas}`, unite);
    assert.equal(refus.status(), 400, cas);
    const erreur = await refus.json();
    assert.equal(erreur.error, "invalid_input");
    assert.deepEqual(erreur.champs, ["parcelle"]);
    assert.equal(erreur.motif, motif);
    await attendreMotif(page, langue, motif);
    assert.deepEqual(await liste(page), sites, `l'import ${cas} ne crée aucun site`);
    assert.deepEqual(await lireSituation(page, module), situation, `l'import ${cas} ne déplace pas le site ouvert`);
  }

  await constaterHistorique(page, module, situation, langue, valide, historique);
  console.log(`${nom} ${langue} : import métrique, cinq refus motivés et historique sans réattribution`);
}

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH ?? undefined,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
try {
  for (const langue of ["fr", "en"]) {
    // La carte respecte le mouvement réduit. L'adresse indique la fin du cadrage.
    const contexte = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
    try {
      const page = await contexte.newPage();
      const erreurs = [];
      page.on("pageerror", e => erreurs.push(e.message));
      await observerSynchro(page);
      await page.goto(`${BASE}/inscription`);
      const choixLangue = page.locator("[data-choix-langue]");
      if (await choixLangue.inputValue() !== langue) await choixLangue.selectOption(langue);
      await (await page.waitForFunction(l => document.documentElement.lang === l, langue)).dispose();
      await inscrireDansLaPage(page, `sites-unites-${randomUUID()}@example.com`, randomUUID(), BASE, { dejaSurLaPage: true });
      await page.waitForURL(url => /^\/(projets|accueil)\/?$/.test(url.pathname));
      for (const [nom, module] of Object.entries(MODULES)) await verifierModule(page, nom, module, langue);
      assert.deepEqual(erreurs, []);
    } finally {
      await contexte.close();
    }
  }
} finally {
  await browser.close();
}
