/**
 * Studio 05 · Globe-Map (ASP-L16, QA-04, 05, 07, 08, 09, 30 et 31 ; O55) : gestes, choix par la recherche et par la carte,
 * mémoire du globe dans l'étude, contour jamais rempli, écran sans Canvas, vingt ouvertures. Territoires et catalogue
 * fictifs : le vrai serveur est joué ailleurs (L16-6). 1 280 px à la souris en français, 390 px au doigt en anglais.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { parametresLus } from "./lib-lecture-position.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT ?? "";
const EN = JSON.parse(await readFile(new URL("../src/lib/i18n/en.json", import.meta.url), "utf8"));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });

/** Au centre de la vue d'ouverture ; `ilot` est à 15° à l'est, large de deux centièmes de degré. */
const pays = [{ code: "XX", nom: "Contrée d’essai" }, { code: "YY", nom: "Autre contrée" }];
const unites = [
  { code: "X-1", nom: "Province centrale", rang: 1, emprise: [-60, 17, -50, 27] },
  { code: "X-2", nom: "Îlot d’essai", rang: 1, emprise: [-40.01, 21.99, -39.99, 22.01] },
  { code: "X-3", nom: "Province sans contour", rang: 1, emprise: [-75, 20, -73, 22] },
];
const carre = ([o, s, e, n]) => [[o, s], [e, s], [e, n], [o, n], [o, s]];
const contours = {
  // Deux anneaux de sens opposés : aucun sens de parcours ne doit remplir le reste du globe.
  "X-1": { type: "MultiPolygon", coordinates: [[carre([-60, 17, -50, 27])], [[...carre([-58, 28, -52, 30])].reverse()]] },
  "X-2": { type: "Polygon", coordinates: [carre([-40.01, 21.99, -39.99, 22.01])] },
};
const catalogue = {
  reference: { format: "studio.globe-catalogue-reference/1", catalogue: { id: "catalogue-essai", revision: "1" }, geometrieAffichage: null, dateInstantane: "2026-01-02", attribution: "Attribution d’essai" },
  pays: [{ id: "XX", nom: "Contrée d’essai" }], fournisseurs: [{ id: "f1", nom: "Producteur d’essai" }],
  notices: [{ id: "n1", paysId: "XX", fournisseurId: "f1", categories: ["geo"], anneeDeclaree: 2024, derive: false, licenceDeclaree: null, lien: null }],
};

const catalogueArchive = { ...catalogue, sha256Archive: "a".repeat(64) };
/** Notices telles que GeoData les déclare : titre et thème, sans catégorie ; ce que la fiche ne dit pas reste absent. */
const declare = {
  paysId: "XX", fournisseurId: "f1", categories: [], derive: null, anneeDeclaree: null, periodeDeclaree: null, licenceDeclaree: null, lien: null,
};
const catalogueDeclare = {
  ...catalogue,
  notices: [
    { ...declare, id: "s1", titre: "Relief d’essai", theme: "relief", periodeDeclaree: "2011 à 2015", licenceDeclaree: "Licence d’essai", lien: "https://example.invalid/relief" },
    { ...declare, id: "s2", titre: "Musées d’essai", theme: "patrimoine" },
    { ...declare, id: "s3", titre: "Plages d’essai", theme: "tourisme", anneeDeclaree: 2020, periodeDeclaree: "2020" },
  ],
};
const rangement = { categories: [{ id: "r", libelle: "Altitude et relief", themes: ["relief"] }, { id: "t", libelle: "Tourisme et patrimoine", themes: ["tourisme", "patrimoine"] }], affectations: {} };

async function ouvrir({ largeur, langue, tactile = false, sansCanvas = false, actif = { catalogue }, paysEnEchec = false }) {
  const contexte = await browser.newContext({ viewport: { width: largeur, height: 900 }, hasTouch: tactile, serviceWorkers: "block", acceptDownloads: true });
  await contexte.addInitScript(({ langue: l, sansCanvas: sans }) => {
    localStorage.setItem("fadi.langue", l);
    window.remplissages = 0;
    for (const nom of ["fill", "fillRect"]) {
      const origine = CanvasRenderingContext2D.prototype[nom];
      CanvasRenderingContext2D.prototype[nom] = function (...a) { window.remplissages++; return origine.apply(this, a); };
    }
    if (sans) HTMLCanvasElement.prototype.getContext = () => null;
  }, { langue, sansCanvas });
  const page = await contexte.newPage();
  page.setDefaultTimeout(15_000);
  const erreurs = [], ecritures = [], lectures = [];
  page.on("pageerror", e => erreurs.push(e.message));
  page.on("request", r => {
    if (r.resourceType() !== "fetch" && r.resourceType() !== "xhr") return;
    const chemin = new URL(r.url()).pathname;
    // Une lecture à une position part en POST, pour que la position ne soit pas dans l’adresse.
    (r.method() === "GET" || /\/territoires\/\w+\/point$/.test(chemin) ? lectures : ecritures).push(chemin);
  });
  const servir = (chemin, json, status = 200) => page.route(u => u.pathname === chemin, r => r.fulfill({ status, json }));
  await servir("/auth/me", { id: "essai-globe", email: "studio@example.invalid", displayName: "Studio", emailVerified: true });
  await servir("/notifications", { seenAt: null, items: [] });
  await servir("/geodata/api/territoires", paysEnEchec ? { error: "indisponible" } : { pays }, paysEnEchec ? 503 : 200);
  await page.route(u => u.pathname === "/geodata/api/territoires/recherche", r => {
    const q = new URL(r.request().url()).searchParams.get("q");
    return r.fulfill(q === "trop long" ? { status: 503, json: { error: "delai", message: "" } } : { json: trouver(q) });
  // Contours fictifs : le centre du globe est dans l'emprise d'une unité, ou nulle part.
  });
  for (const code of ["XX", "YY"]) await page.route(u => u.pathname === `/geodata/api/territoires/${code}/point`, r => {
    const q = parametresLus(r.request()), lon = Number(q.get("lon")), lat = Number(q.get("lat"));
    return r.fulfill({ json: { unites: code === "XX" ? unites.filter(({ emprise: [o, b, e, h] }) => lon >= o && lon <= e && lat >= b && lat <= h) : [] } });
  });
  await servir("/geodata/api/territoires/XX/unites", { unites });
  await servir("/geodata/api/territoires/YY/unites", { unites: [] });
  for (const u of unites) await servir(`/geodata/api/territoires/XX/unites/${u.code}`,
    contours[u.code] ? { attribution: "Contour d’essai", contour: contours[u.code] } : { error: "not_found" }, contours[u.code] ? 200 : 404);
  await servir("/studio05/api/catalogues/actif", actif);
  await servir("/geodata/api/categories", rangement);
  await servir("/studio05/api/catalogues/catalogue-essai/versions/1", catalogueArchive);
  await servir("/studio05/api/studies", { studies: [] });
  await page.goto(BASE + "/studio/analyse-sites");
  const studio = page.locator(".analyse-sites");
  const t = fr => langue === "en" ? EN[fr] ?? assert.fail("Sans traduction : " + fr) : fr;
  const onglet = nom => studio.locator("nav a").filter({ hasText: nom }).click();
  const vers = { globe: () => onglet(/Globe-Map/), cadrer: () => onglet(new RegExp(t("Cadrer" + (langue === "en" ? " [étape]" : "")))), livrer: () => onglet(new RegExp(t("Livrer"))) };
  const bouton = (nom, traduit = true) => studio.getByRole("button", { name: traduit ? t(nom) : nom, exact: true });
  const canvas = studio.locator("canvas");
  /** Globe tel que l'étude le porte : lu dans le brouillon exporté, donc après un changement d'onglet, puis de retour. */
  async function globe() {
    await vers.livrer();
    const [fichier] = await Promise.all([page.waitForEvent("download"), bouton("Exporter le brouillon JSON").click()]);
    const document = JSON.parse(await readFile(await fichier.path(), "utf8"));
    await vers.globe();
    await canvas.waitFor({ state: sansCanvas ? "attached" : "visible" });
    return document.globe;
  }
  const centre = async () => {
    await canvas.scrollIntoViewIfNeeded();
    const b = await canvas.boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, r: Math.min(b.width, b.height) * 0.42 };
  };
  return { contexte, page, studio, t, vers, bouton, canvas, globe, centre, erreurs, ecritures, lectures };
}
/** Réponses de la recherche : une ville et son homonyme, un lieu ; rien pour le reste. */
function trouver(q) {
  const ville = (code, region, emprise) => ({ pays: "XX", nomPays: "Contrée d’essai", code, nom: "Bourg-Témoin", rang: 3, niveau: "Commune", autreNom: null, ancetres: [region], emprise });
  if (/^bourg/i.test(q)) return { unites: [ville("V1", "Province du Levant", [10, 20, 12, 22]), ville("V2", "Province du Couchant", [-32, 20, -30, 22])], lieux: [], suite: false };
  if (/^gare/i.test(q)) return { unites: [], lieux: [{ nom: "Gare témoin", autreNom: null, source: "essai-ports", couche: "Gares d’essai", attribution: "Source d’essai", point: [11.5, 21.5], unite: ville("V1", "Province du Levant", [10, 20, 12, 22]) }], suite: false };
  return { unites: [], lieux: [], suite: false };
}
const presse = async b => (await b.getAttribute("aria-pressed")) === "true";
const proche = (a, b, ecart, quoi) => assert.ok(Math.abs(a - b) <= ecart, `${quoi} : ${a}, attendu ${b}`);

/** Recherche d'une ville ou d'un lieu, à la souris et au clavier ; un nom absent de la base est dit, jamais deviné. */
async function recherche(langue, largeur) {
  const s = await ouvrir({ largeur, langue });
  const { page, studio, t, globe } = s;
  const champ = studio.getByLabel(t("Rechercher un pays, une ville ou un lieu"));
  const resultats = studio.locator('[data-globe-recherche="resultats"]'), vide = studio.locator('[data-globe-recherche="vide"]');
  const laMain = () => page.evaluate(() => document.activeElement?.textContent ?? "");
  for (const code of ["V1", "V2"]) await page.route(u => u.pathname === `/geodata/api/territoires/XX/unites/${code}`,
    r => r.fulfill({ json: { nom: "Bourg-Témoin", emprise: code === "V1" ? [10, 20, 12, 22] : [-32, 20, -30, 22], ancetres: [{ nom: code === "V1" ? "Province du Levant" : "Province du Couchant" }], attribution: "Contour d’essai", contour: null } }));
  await champ.fill("bourg");
  await resultats.waitFor();
  assert.deepEqual(await resultats.getByRole("button").evaluateAll(b => b.map(x => x.textContent.includes("Levant") ? "Levant" : x.textContent.includes("Couchant") ? "Couchant" : "?")), ["Levant", "Couchant"], "homonymes distingués par leur territoire");
  if (OUT) await page.screenshot({ path: `${OUT}/globe-recherche-${largeur}-${langue}.png` });
  // Flèches dans les résultats, retour au champ, Entrée sur le second.
  await champ.press("ArrowDown");
  assert.match(await laMain(), /Levant/);
  await page.keyboard.press("ArrowDown");
  assert.match(await laMain(), /Couchant/);
  await page.keyboard.press("ArrowDown");
  assert.match(await laMain(), /Couchant/, "la dernière ligne garde la main");
  await page.keyboard.press("Enter");
  await studio.locator("[data-globe-choix]").filter({ hasText: "Bourg-Témoin, Province du Couchant" }).waitFor();
  let g = await globe();
  assert.deepEqual([g.code, g.marqueur, g.camera.lon, g.camera.lat], ["XX", "V2", -31, 21]);
  // Entrée dans le champ prend le premier ; Échap vide la recherche et rend la main au champ.
  await champ.fill("gare");
  await resultats.waitFor();
  assert.match(await resultats.innerText(), /Gare témoin\s+Port · Bourg-Témoin, Province du Levant, Contrée d’essai · Gares d’essai/);
  await champ.press("Enter");
  await studio.locator("[data-globe-choix]").filter({ hasText: "Province du Levant" }).waitFor();
  g = await globe();
  assert.deepEqual([g.marqueur, g.camera.lon, g.camera.lat], ["V1", 11.5, 21.5], "la vue va au lieu, le territoire est l'unité qui le contient");
  await champ.fill("bourg");
  await resultats.waitFor();
  await champ.press("ArrowDown");
  await page.keyboard.press("Escape");
  assert.equal(await champ.inputValue(), "");
  assert.ok(await champ.evaluate(e => e === document.activeElement), "le champ reprend la main");
  assert.equal(await resultats.count(), 0);
  for (const nom of ["Suisse", "Rio de Janeiro", "Australie", "Chicago"]) {
    await champ.fill(nom);
    await vide.filter({ hasText: langue === "en" ? `named “${nom}”` : `nommé «\u00a0${nom}\u00a0»` }).waitFor();
    assert.match(await vide.innerText(), /Contrée d’essai/, "les pays chargés sont nommés");
  }
  // Une recherche qui n'aboutit pas le dit, avec quoi faire ; un nom plus précis repart.
  await champ.fill("trop long");
  const echec = studio.locator('[data-globe-recherche="echec"]');
  await echec.getByText(t("La recherche n’a pas abouti. Précisez le nom ou réessayez."), { exact: true }).waitFor();
  assert.equal(await echec.getByRole("button", { name: t("Réessayer le chargement"), exact: true }).count(), 1);
  if (OUT) await page.screenshot({ path: `${OUT}/globe-recherche-echec-${largeur}-${langue}.png` });
  await champ.fill("bourg");
  await resultats.waitFor();
  assert.equal(await echec.count(), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "aucun débordement");
  assert.deepEqual(s.ecritures, [], "chercher n'écrit rien");
  assert.deepEqual(s.erreurs, []);
  await s.contexte.close();
}

/** Entrée, puis un autre geste avant la réponse : la réponse tardive ne choisit rien. Liste des pays en échec : c'est dit. */
async function viseeInterrompue() {
  const s = await ouvrir({ largeur: 1280, langue: "fr", actif: { catalogue: catalogueDeclare, chargement: null } });
  const { page, studio, canvas, bouton, globe, t } = s;
  let demande;
  await page.route(u => u.pathname === "/geodata/api/territoires/XX/point", async r => {
    await new Promise(relacher => demande.resolve(relacher));
    await r.fulfill({ json: { unites: [unites[0]] } }).catch(() => {});
  });
  /** Entrée ; rend de quoi relâcher la réponse du serveur, retenue jusque-là. */
  const viser = async () => {
    demande = Promise.withResolvers();
    await canvas.focus();
    await page.keyboard.press("Enter");
    await studio.getByText(t("Recherche du territoire au centre du globe…"), { exact: true }).waitFor();
    return demande.promise;
  };
  await bouton("Autre contrée", false).waitFor();
  let relacher = await viser();
  await bouton("Autre contrée", false).click();
  assert.equal(await studio.getByText(t("Recherche du territoire au centre du globe…"), { exact: true }).count(), 0, "la recherche s'arrête au choix");
  relacher();
  assert.equal((await globe()).code, "YY", "le choix fait entre-temps reste");
  await bouton("Toutes les sources").click();
  relacher = await viser();
  for (let i = 0; i < 4; i++) await page.keyboard.press("Shift+ArrowUp");
  relacher();
  assert.equal((await globe()).code, "", "un territoire qui n'est plus au centre n'est pas choisi");
  assert.deepEqual(s.erreurs, []);
  await s.contexte.close();

  const sans = await ouvrir({ largeur: 390, langue: "en", actif: { catalogue: catalogueDeclare, chargement: null }, paysEnEchec: true });
  await sans.canvas.focus();
  await sans.page.keyboard.press("Enter");
  await sans.studio.getByText(sans.t("Le territoire au centre du globe n’a pas pu être lu."), { exact: true }).waitFor();
  assert.deepEqual(sans.erreurs, []);
  await sans.contexte.close();
}

/** Clavier au centre du globe, « Toutes les sources », fiche par volet, import en cours, versions gardées et export. */
async function choixEtCatalogue(langue, largeur) {
  const attributs = { batiments: { usage: "declare", hauteur: "derive" } };
  const inconnu = { ...catalogueDeclare, notices: [
    { ...catalogueDeclare.notices[0], attributs }, ...catalogueDeclare.notices.slice(1), { ...declare, id: "s4", titre: "Thème absent du rangement", theme: "cle-technique" },
  ] };
  const s = await ouvrir({ largeur, langue, actif: { catalogue: inconnu, chargement: { chargees: 4, total: 64 } } });
  const { page, studio, canvas, bouton, globe, t } = s;
  const attendre = texte => studio.getByText(texte, { exact: true }).waitFor();
  await bouton("Contrée d’essai", false).waitFor();
  // STU-139 : le pays sous le centre, puis son unité ; la vue ne bouge pas. Hors de tout contour, c'est dit.
  await canvas.focus();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await bouton("Province centrale", false).waitFor();
  assert.ok(await presse(bouton("Contrée d’essai", false)));
  assert.equal(await presse(bouton("Province centrale", false)), false, "le pays d'abord");
  await page.keyboard.press("Space");
  await studio.getByText("Contour d’essai").waitFor();
  assert.ok(await presse(bouton("Province centrale", false)));
  if (OUT) await page.screenshot({ path: `${OUT}/globe-clavier-${largeur}-${langue}.png` });
  let g = await globe();
  assert.deepEqual([g.code, g.marqueur, g.camera], ["XX", "X-1", { lon: -55, lat: 22, zoom: 1 }]);
  await canvas.focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("Shift+ArrowUp");
  await page.keyboard.press("Enter");
  await attendre(t("Aucun territoire chargé au centre du globe."));
  assert.equal((await globe()).marqueur, "X-1", "un centre vide ne change pas le choix");

  // STU-141 : tout choix vidé, vue gardée, recherche prête.
  const theme = studio.getByRole("combobox", { name: new RegExp("^" + t("Thème du catalogue")) });
  await theme.selectOption({ label: t("Tourisme et patrimoine") });
  const vue = (await globe()).camera;
  assert.equal(vue.lat, 67);
  await bouton("Toutes les sources").click();
  assert.ok(await studio.getByLabel(t("Rechercher un pays, une ville ou un lieu")).evaluate(e => e === document.activeElement), "la recherche a la main");
  assert.equal(await studio.locator("[data-globe-choix]").count(), 0);
  g = await globe();
  assert.deepEqual(g, { camera: vue, code: "", marqueur: "", pays: "", notice: "", catalogue: null });

  // LIV-008 : liste partielle annoncée ; un thème absent du rangement ne montre pas sa clé.
  await attendre(langue === "en" ? "Loading: 4 of 64 sources are here so far. The list fills in on its own." : "Chargement en cours : 4 sources sur 64 sont déjà là. La liste se complète d’elle-même.");
  assert.equal((await studio.innerText()).includes("cle-technique"), false);
  assert.deepEqual((await theme.locator("option").allInnerTexts()).slice(1).toSorted(), [t("Altitude et relief"), t("Tourisme et patrimoine")].toSorted());

  // STU-143 : ce que la source écrit, calcule ou n'écrit pas ; les volets vides le disent.
  await page.route(u => u.pathname === "/studio05/api/catalogues/catalogue-essai/versions/1", r => r.fulfill({ json: { ...inconnu, sha256Archive: "a".repeat(64), retirees: [] } }));
  await studio.getByText("Relief d’essai").click();
  const fiche = studio.locator("aside details[open]").filter({ hasText: "Relief d’essai" });
  await fiche.getByRole("group", { name: t("Attributs déclarés par la source") }).waitFor();
  const valeur = nom => fiche.locator("dt", { hasText: new RegExp("^" + t(nom) + "$") }).locator("+ dd").innerText();
  assert.deepEqual([await valeur("Usage"), await valeur("Hauteur")], [t("Déclaré"), t("Dérivé")]);
  assert.ok((await fiche.locator("dt", { hasText: new RegExp("^" + t("Non déclaré") + "$") }).locator("+ dd").innerText()).startsWith([t("Étages"), t("Année de construction")].join(", ")), "les absents sont nommés une seule fois");
  await fiche.getByRole("group").scrollIntoViewIfNeeded();
  if (OUT) await page.screenshot({ path: `${OUT}/globe-fiche-${largeur}-${langue}.png` });
  await fiche.getByRole("button", { name: t("Voirie"), exact: true }).click();
  await fiche.getByText(t("Aucun attribut déclaré par cette source dans ce volet.")).waitFor();
  await studio.getByText("Musées d’essai").click();
  await studio.locator("aside details[open]").filter({ hasText: "Musées d’essai" }).getByText(t("Aucun attribut de bâtiment, de parcelle ou de voirie déclaré par cette source.")).waitFor();

  // STU-142 et F5-007 : versions gardées ; l'ancienne se relit, la version affichée s'exporte entière avec sa provenance.
  const ancien = { ...catalogueArchive, reference: { ...catalogue.reference, catalogue: { id: "catalogue-essai", revision: "0" }, dateInstantane: "2025-11-30", geometrieAffichage: { id: "fond-essai", revision: "3" } }, retirees: ["n1"] };
  await page.route(u => u.pathname === "/studio05/api/catalogues/catalogue-essai/versions/0", r => r.fulfill({ json: ancien }));
  await page.route(u => u.pathname === "/studio05/api/catalogues", r => r.fulfill({ json: { versions: [
    { id: "catalogue-essai", revision: "1", instantaneDu: "2026-01-02", sources: 4 }, { id: "catalogue-essai", revision: "0", instantaneDu: "2025-11-30", sources: 1 },
  ] } }));
  const version = studio.locator("[data-globe-version]");
  await version.locator("summary").click();
  const liste = version.getByRole("combobox");
  await liste.selectOption({ index: 1 });
  await version.filter({ hasText: "30.11.2025" }).waitFor();
  await studio.getByText(langue === "en" ? "1 source withdrawn from the catalogue since this choice" : "1 source retirée du catalogue depuis ce choix", { exact: true }).waitFor();
  assert.deepEqual((await globe()).catalogue, { id: "catalogue-essai", revision: "0" });
  await version.locator("summary").click();
  await version.getByText("fond-essai 3").waitFor();
  await version.scrollIntoViewIfNeeded();
  if (OUT) await page.screenshot({ path: `${OUT}/globe-version-${largeur}-${langue}.png` });
  const [fichier] = await Promise.all([page.waitForEvent("download"), bouton("Exporter ce catalogue (JSON)").click()]);
  assert.equal(fichier.suggestedFilename(), "catalogue-globe-0.json");
  const { exporteLe, ...exporte } = JSON.parse(await readFile(await fichier.path(), "utf8"));
  assert.ok(!Number.isNaN(Date.parse(exporteLe)));
  assert.deepEqual(exporte, {
    format: "studio05.catalogue-globe-export/1",
    provenance: { catalogue: { id: "catalogue-essai", revision: "0" }, instantaneDu: "2025-11-30", attribution: "Attribution d’essai", geometrieAffichage: { id: "fond-essai", revision: "3" }, sha256Archive: "a".repeat(64) },
    pays: catalogue.pays, fournisseurs: catalogue.fournisseurs, notices: catalogue.notices, retirees: ["n1"],
  });
  await liste.selectOption({ index: 0 });
  await version.filter({ hasText: "02.01.2026" }).waitFor();
  assert.equal((await globe()).catalogue, null, "la version actuelle n'est pas épinglée");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  assert.deepEqual(s.ecritures, []);
  assert.deepEqual(s.erreurs, []);
  await s.contexte.close();
  console.log(`✓ ${largeur} ${langue} · clavier au centre, toutes les sources, fiche, import en cours, versions et export`);
}

async function souris() {
  const s = await ouvrir({ largeur: 1280, langue: "fr" });
  const { page, studio, bouton, globe, centre, vers } = s;
  await bouton("Contrée d’essai").waitFor();

  // QA-08 : regarder le globe sans y toucher ne change pas l'étude.
  assert.equal(await globe(), undefined, "globe absent sans geste");

  // QA-04 : glisser, molette, boutons, clavier.
  let c = await centre();
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(c.x + 60, c.y + 20, { steps: 6 });
  await page.mouse.up();
  let g = await globe();
  proche(g.camera.lon, -55 - 60 * 0.35, 0.01, "longitude après glissement");
  proche(g.camera.lat, 22 + 20 * 0.35, 0.01, "latitude après glissement");
  assert.equal(g.camera.zoom, 1);
  assert.deepEqual([g.code, g.marqueur, g.catalogue], ["", "", null]);
  c = await centre();
  await page.mouse.move(c.x, c.y);
  await page.mouse.wheel(0, -100);
  proche((await globe()).camera.zoom, 1.2, 1e-9, "zoom à la molette");
  await bouton("Zoom avant").click();
  await bouton("Zoom arrière").click();
  await bouton("Zoom arrière").click();
  proche((await globe()).camera.zoom, 1, 1e-9, "zoom aux boutons");
  await s.canvas.focus();
  for (let i = 0; i < 40; i++) await page.keyboard.press("ArrowRight");
  g = await globe();
  assert.ok(g.camera.lon >= -180 && g.camera.lon <= 180, "longitude enregistrable après un tour");
  await bouton("Recentrer").click();
  assert.deepEqual((await globe()).camera, { lon: -55, lat: 22, zoom: 1 });

  // QA-05 : le pays par la recherche, sans accent ni majuscule ; le lieu par la carte.
  await studio.getByLabel("Rechercher un pays, une ville ou un lieu").fill("contree d");
  assert.equal(await bouton("Autre contrée").count(), 0);
  await bouton("Contrée d’essai").click();
  await bouton("Province centrale").waitFor();
  assert.ok(await presse(bouton("Contrée d’essai")));
  c = await centre();
  // Un geste parti d'un lieu n'est pas un clic, même s'il y revient.
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(c.x + 30, c.y, { steps: 3 });
  await page.mouse.move(c.x, c.y, { steps: 3 });
  await page.mouse.up();
  assert.equal(await presse(bouton("Province centrale")), false, "un glissement ne choisit rien");
  await bouton("Recentrer").click();
  await page.mouse.click(c.x, c.y);
  await page.waitForFunction(() => document.querySelector(".analyse-sites")?.textContent.includes("Contour d’essai"));
  assert.ok(await presse(bouton("Province centrale")), "le lieu se choisit sur la carte");
  proche((await globe()).camera.zoom, 2.2, 1e-9, "vue portée sur le lieu");

  // QA-09 : contour tracé en lignes, jamais rempli ; un seul disque et les points des lieux sont remplis.
  await studio.getByText("Contour d’essai").waitFor();
  c = await centre();
  if (OUT) await page.screenshot({ path: `${OUT}/globe-1280-fr.png` });
  const couleurs = await s.canvas.evaluate(el => {
    const k = el.width / el.clientWidth, x = el.width / 2, y = el.height / 2;
    const ctx = el.getContext("2d"), lire = (dx, dy) => [...ctx.getImageData(Math.round(x + dx * k), Math.round(y + dy * k), 1, 1).data].slice(0, 3);
    const r = Math.min(el.clientWidth, el.clientHeight) * 0.42 * 2.2;
    const orange = ([a, b, d]) => a > 150 && b < 170 && d < 90;
    let traits = 0;
    const image = ctx.getImageData(0, 0, el.width, el.height).data;
    for (let i = 0; i < image.length; i += 4) if (orange([image[i], image[i + 1], image[i + 2]])) traits++;
    // À 2,5° du centre, dans la province et loin du quadrillage ; à 9°, hors de la province.
    const pas = r * Math.sin(2.5 * Math.PI / 180), loin = r * Math.sin(9 * Math.PI / 180);
    return { dedans: lire(pas, pas), dehors: lire(loin, pas), part: traits / (el.width * el.height) };
  });
  assert.ok(couleurs.part > 0.0005 && couleurs.part < 0.02, "contour présent, en traits seulement : " + couleurs.part);
  for (const [ou, teinte] of Object.entries({ dedans: couleurs.dedans, dehors: couleurs.dehors })) assert.ok(Math.max(...teinte) < 60, `${ou} non rempli : ${teinte}`);
  const avant = await page.evaluate(() => (window.remplissages = 0));
  await bouton("Zoom arrière").click();
  await page.waitForTimeout(300);
  assert.equal(avant, 0);
  assert.ok(await page.evaluate(() => window.remplissages) % 4 === 0, "remplis : le disque et les trois lieux, rien d'autre");
  // Un très petit territoire et un lieu sans contour restent des choix.
  await bouton("Îlot d’essai").click();
  await studio.getByText("Contour d’essai").waitFor();
  proche((await globe()).camera.lon, -40, 1e-6, "îlot centré");
  await bouton("Province sans contour").click();
  await studio.getByText("Contour indisponible.").waitFor();
  await bouton("Province centrale").click();
  await studio.getByText("Contour d’essai").waitFor();

  // QA-08 : recentrer garde la sélection ; catalogue, pays, catégorie et notice reviennent après un changement d'onglet.
  await bouton("Recentrer").click();
  assert.ok(await presse(bouton("Province centrale")));
  await studio.getByLabel("Pays du catalogue").selectOption("XX");
  await bouton("Géographie").click();
  await studio.locator("summary", { hasText: "Producteur d’essai" }).click();
  await studio.getByText("Année déclarée").waitFor();
  await bouton("Zoom avant").click();
  const attendu = { camera: { lon: -55, lat: 22, zoom: 1.2 }, code: "XX", marqueur: "X-1", categorie: "geo", pays: "XX", notice: "n1", catalogue: { id: "catalogue-essai", revision: "1" } };
  assert.deepEqual(await globe(), attendu);
  await studio.getByText("Année déclarée").waitFor();
  assert.ok(await presse(bouton("Contrée d’essai")) && await presse(bouton("Province centrale")) && await presse(bouton("Géographie")));
  assert.equal(await studio.getByLabel("Pays du catalogue").inputValue(), "XX");
  // Quitter l'onglet aussitôt après un geste ne le perd pas.
  await bouton("Zoom avant").click();
  await vers.cadrer();
  await vers.globe();
  proche((await globe()).camera.zoom, 1.44, 1e-9, "geste juste avant de quitter");

  // QA-07 : « Reprendre dans Cadrer » apporte le nom du lieu, et rien d'autre ; changer d'onglet n'écrit rien.
  await vers.cadrer();
  assert.equal(await studio.getByLabel("Territoire", { exact: true }).inputValue(), "");
  await vers.globe();
  await studio.getByRole("button", { name: "Reprendre dans Cadrer", exact: true }).click();
  assert.equal(await studio.getByLabel("Territoire", { exact: true }).inputValue(), "Province centrale");
  assert.equal(await studio.getByText("Géométrie à référencer").count(), 4, "aucune géométrie reprise du globe");
  assert.deepEqual(s.ecritures, [], "aucune écriture, donc ni parcelle ni import créés");
  assert.deepEqual(s.lectures.filter(p => /^\/projects/.test(p)), []);

  // QA-31 : vingt ouvertures ne laissent ni écouteur ni nœud derrière elles.
  const cdp = await s.contexte.newCDPSession(page);
  await cdp.send("Performance.enable");
  // Ce qui vient d'être fermé n'est libéré qu'après le ramassage : la plus basse de plusieurs lectures fait foi.
  const mesurer = async () => {
    const bas = { JSEventListeners: Infinity, Nodes: Infinity };
    for (let i = 0; i < 8; i++) {
      await page.waitForTimeout(150);
      await cdp.send("HeapProfiler.collectGarbage");
      const { metrics } = await cdp.send("Performance.getMetrics");
      for (const { name, value } of metrics) if (name in bas) bas[name] = Math.min(bas[name], value);
    }
    return bas;
  };
  const cycle = async () => { await vers.globe(); await s.canvas.waitFor(); await studio.getByText("Année déclarée").waitFor(); await vers.cadrer(); };
  for (let i = 0; i < 3; i++) await cycle();
  assert.ok(s.lectures.includes("/studio05/api/catalogues/catalogue-essai/versions/1"), "la version épinglée est relue");
  const debut = await mesurer();
  for (let i = 0; i < 20; i++) await cycle();
  const fin = await mesurer();
  assert.ok(fin.JSEventListeners - debut.JSEventListeners < 20, `écouteurs : ${debut.JSEventListeners} puis ${fin.JSEventListeners}`);
  assert.ok(fin.Nodes - debut.Nodes < 400, `nœuds : ${debut.Nodes} puis ${fin.Nodes}`);
  assert.deepEqual(s.erreurs, []);
  await s.contexte.close();
  console.log("✓ 1280 fr · gestes, choix, contour, mémoire, passage vers Cadrer et vingt ouvertures", JSON.stringify({ debut, fin }));
}

async function doigt() {
  const s = await ouvrir({ largeur: 390, langue: "en", tactile: true });
  const { page, studio, bouton, globe, centre } = s;
  await bouton("Contrée d’essai", false).waitFor();
  const cdp = await s.contexte.newCDPSession(page);
  const toucher = (type, points) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  let c = await centre();
  await toucher("touchStart", [[c.x, c.y]]);
  for (let i = 1; i <= 5; i++) await toucher("touchMove", [[c.x + 10 * i, c.y]]);
  await toucher("touchEnd", []);
  let g = await globe();
  assert.ok(g.camera.lon < -55 - 10 && g.camera.zoom === 1, "glisser au doigt tourne le globe : " + JSON.stringify(g.camera));
  await bouton("Recentrer").tap();
  await bouton("Contrée d’essai", false).tap();
  await bouton("Province centrale", false).waitFor();
  // Pincer autour d'un lieu : le globe zoome, rien n'est choisi au lever des doigts.
  c = await centre();
  await toucher("touchStart", [[c.x, c.y - 30]]);
  await toucher("touchStart", [[c.x, c.y - 30], [c.x, c.y + 30]]);
  for (let i = 1; i <= 6; i++) await toucher("touchMove", [[c.x, c.y - 30 - 5 * i], [c.x, c.y + 30 + 5 * i]]);
  await toucher("touchEnd", [[c.x, c.y]]);
  await toucher("touchEnd", []);
  assert.equal(await presse(bouton("Province centrale", false)), false, "un pincement ne choisit rien");
  g = await globe();
  proche(g.camera.zoom, 2, 0.05, "zoom au pincement");
  await bouton("Recentrer").tap();
  c = await centre();
  await page.touchscreen.tap(c.x, c.y);
  await studio.getByText("Contour d’essai").waitFor();
  assert.ok(await presse(bouton("Province centrale", false)), "le lieu se choisit au doigt");

  // La version épinglée a disparu : c'est dit, le globe reste là, et le catalogue actuel se reprend d'un geste.
  await bouton("Géographie").tap();
  await page.route(u => u.pathname === "/studio05/api/catalogues/catalogue-essai/versions/1", r => r.fulfill({ status: 404, json: { error: "not_found" } }));
  await page.waitForTimeout(2100);
  g = await globe();
  assert.deepEqual(g.catalogue, { id: "catalogue-essai", revision: "1" });
  await studio.getByText(s.t("La version du catalogue retenue par l’étude n’est plus disponible.")).waitFor();
  assert.ok(await s.canvas.isVisible());
  await studio.getByText(s.t("La version du catalogue retenue par l’étude n’est plus disponible.")).scrollIntoViewIfNeeded();
  if (OUT) await page.screenshot({ path: `${OUT}/globe-version-perdue-390-en.png` });
  await bouton("Passer au catalogue actuel").tap();
  await studio.getByLabel(s.t("Pays du catalogue")).waitFor();
  assert.equal((await globe()).catalogue, null);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  assert.deepEqual(s.ecritures, []);
  assert.deepEqual(s.erreurs, []);
  await s.contexte.close();
  console.log("✓ 390 en · doigt, pincement, choix, version épinglée perdue");
}

// QA-30 : sans Canvas, l'écran le dit et la liste suffit pour choisir.
async function repli(largeur, langue) {
  const s = await ouvrir({ largeur, langue, sansCanvas: true });
  const { studio, bouton, globe, vers } = s;
  await studio.getByRole("status").filter({ hasText: s.t("Le globe ne peut pas s’afficher sur cet appareil. Choisissez un territoire dans la liste.") }).waitFor();
  assert.equal(await s.canvas.isVisible(), false);
  assert.equal(await bouton("Zoom avant").count(), 0);
  await bouton("Contrée d’essai", false).click();
  await bouton("Province centrale", false).click();
  if (OUT) await s.page.screenshot({ path: `${OUT}/globe-sans-canvas-${largeur}-${langue}.png` });
  const g = await globe();
  assert.deepEqual([g.code, g.marqueur], ["XX", "X-1"]);
  await studio.getByRole("button", { name: s.t("Reprendre dans Cadrer"), exact: true }).click();
  assert.equal(await studio.getByLabel(s.t("Territoire"), { exact: true }).inputValue(), "Province centrale");
  assert.deepEqual(s.erreurs, []);
  await s.contexte.close();
  console.log(`✓ ${largeur} ${langue} · sans Canvas`);
}

// ASP-L16-1 : sources sans catégorie, filtre par thème, valeurs absentes dites, territoire sans source, serveur sans catalogue.
async function sources(largeur, langue) {
  const s = await ouvrir({ largeur, langue, actif: { catalogue: catalogueDeclare } });
  const { page, studio, bouton, t } = s;
  const titres = () => studio.locator("aside details:not([data-globe-version]) > summary").allInnerTexts();
  await studio.getByText(langue === "en" ? "1 country, 3 sources" : "1 pays, 3 sources", { exact: true }).waitFor();
  assert.equal(await studio.getByRole("group", { name: t("Catégories du catalogue") }).count(), 0, "aucune catégorie proposée quand aucune n'est déclarée");
  const theme = studio.getByRole("combobox", { name: new RegExp("^" + t("Thème du catalogue")) });
  await theme.selectOption({ label: t("Tourisme et patrimoine") });
  assert.deepEqual(await titres(), ["Musées d’essai", "Plages d’essai"]);
  await studio.getByText("Musées d’essai").click();
  for (const absent of ["Caractère dérivé non renseigné", "Lien non renseigné", "Non déclaré"]) await studio.getByText(t(absent), { exact: true }).first().waitFor();
  if (OUT) { await studio.getByText("Musées d’essai").scrollIntoViewIfNeeded(); await page.screenshot({ path: `${OUT}/globe-sources-${largeur}-${langue}.png` }); }
  await theme.selectOption("");
  await studio.getByText("Relief d’essai").click();
  await studio.getByText("2011 à 2015", { exact: true }).waitFor();
  assert.equal(await studio.getByRole("link", { name: t("Consulter la source") }).getAttribute("href"), "https://example.invalid/relief");
  await bouton("Autre contrée", false).click();
  await studio.getByText(t("Aucune source au catalogue pour ce territoire.")).waitFor();
  assert.deepEqual(await titres(), []);
  assert.deepEqual(s.erreurs, []);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  await s.contexte.close();

  // Une source retirée depuis le choix d'une étude reste décrite dans la révision gardée, et l'écran le dit.
  const gardee = await ouvrir({ largeur, langue, actif: { catalogue: { ...catalogueDeclare, notices: catalogueDeclare.notices.slice(1) } } });
  const compte = (n) => gardee.studio.getByText(langue === "en" ? `1 country, ${n} sources` : `1 pays, ${n} sources`, { exact: true });
  await compte(2).waitFor();
  await gardee.page.route(u => u.pathname === "/studio05/api/catalogues/catalogue-essai/versions/1", r => r.fulfill({ json: { ...catalogueDeclare, retirees: ["s1"] } }));
  // La lecture du catalogue reste fraîche deux secondes : le choix fait ensuite relit la révision gardée.
  await gardee.page.waitForTimeout(2100);
  await gardee.studio.getByRole("combobox", { name: new RegExp("^" + t("Pays du catalogue")) }).selectOption("XX");
  await gardee.studio.getByText(langue === "en" ? "1 source withdrawn from the catalogue since this choice" : "1 source retirée du catalogue depuis ce choix", { exact: true }).waitFor();
  await compte(2).waitFor();
  const notices = await gardee.studio.locator("aside details:not([data-globe-version]) > summary").allInnerTexts();
  assert.equal(notices.length, 3);
  assert.deepEqual(notices.filter(x => x.includes(t("Retirée du catalogue"))).map(x => x.split("\n")[0]), ["Relief d’essai"]);
  assert.deepEqual(gardee.erreurs, []);
  await gardee.contexte.close();

  const vide = await ouvrir({ largeur, langue, actif: { catalogue: null, motif: "aucun_import" } });
  await vide.studio.getByText(vide.t("Aucun catalogue du globe disponible.")).waitFor();
  const motif = vide.studio.getByText(vide.t("Aucune source n’a encore été chargée sur ce serveur."));
  await motif.scrollIntoViewIfNeeded();
  assert.equal(await vide.bouton("Réessayer le catalogue").count(), 0, "rien à réessayer sans import");
  if (OUT) await vide.page.screenshot({ path: `${OUT}/globe-sans-catalogue-${largeur}-${langue}.png` });
  await vide.contexte.close();
  console.log(`✓ ${largeur} ${langue} · sources sans catégorie, territoire sans source, serveur sans catalogue`);
}

/**
 * O55 : vitesse du globe. Vingt ouvertures depuis la Console, module déjà chargé, puis un glisser continu : sur 95 % des
 * mesures, le globe et ses commandes sont là en 2 s, et une image tient dans son budget. Trois passes, toutes écrites au
 * journal ; la machine ne peut qu'ajouter du temps, donc la meilleure fait foi. Joué seul, après les autres essais.
 */
const p95 = (valeurs) => valeurs.toSorted((a, b) => a - b)[Math.ceil(valeurs.length * 0.95) - 1];
async function vitesse(largeur, langue, budgetImage) {
  const s = await ouvrir({ largeur, langue, tactile: largeur < 600 });
  const { page, studio, canvas, centre } = s;
  const console05 = studio.locator('header a[href="/studio/console"]');
  const carte = page.locator('[data-studio-console-carte="analyse-sites"]');
  await studio.locator(".as-sphere button").first().waitFor();
  const passes = [];
  for (let passe = 0; passe < 3; passe++) {
    const ouvertures = [];
    for (let i = 0; i < 20; i++) {
      await console05.click();
      await carte.waitFor();
      const debut = performance.now();
      await carte.click();
      await canvas.waitFor();
      await studio.locator(".as-sphere button").first().waitFor();
      ouvertures.push(performance.now() - debut);
    }
    const c = await centre();
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    const avant = await canvas.evaluate((n) => n.toDataURL());
    await page.evaluate(() => {
      window.images = [];
      let precedente;
      const suivre = (instant) => {
        if (precedente !== undefined) window.images?.push(instant - precedente);
        precedente = instant;
        if (window.images) requestAnimationFrame(suivre);
      };
      requestAnimationFrame(suivre);
    });
    for (let i = 1; i <= 90; i++) await page.mouse.move(c.x + 50 * Math.sin(i / 9), c.y + 15 * Math.cos(i / 9));
    const images = await page.evaluate(() => { const lues = window.images; window.images = null; return lues; });
    assert.notEqual(await canvas.evaluate((n) => n.toDataURL()), avant, "le globe tourne pendant la mesure");
    await page.mouse.up();
    assert.ok(images.length >= 30, `mesure trop courte : ${images.length} images`);
    passes.push({ ouvertureMs: Math.round(p95(ouvertures)), imageMs: Math.round(p95(images) * 10) / 10 });
  }
  console.log(`Vitesse ${largeur} ${langue}, 95 % des mesures :`, JSON.stringify(passes));
  const meilleure = (cle) => Math.min(...passes.map((x) => x[cle]));
  assert.ok(meilleure("ouvertureMs") <= 2000, `${largeur} : ouverture en ${meilleure("ouvertureMs")} ms, 2 000 au plus`);
  assert.ok(meilleure("imageMs") <= budgetImage, `${largeur} : ${meilleure("imageMs")} ms par image, ${budgetImage} au plus`);
  assert.deepEqual(s.erreurs, []);
  await s.contexte.close();
}

try {
  await Promise.all([souris(), doigt(), repli(390, "fr"), repli(1280, "en"), sources(1280, "fr"), sources(390, "en")]);
  await Promise.all([recherche("fr", 1280), recherche("en", 390)]);
  await Promise.all([choixEtCatalogue("fr", 1280), choixEtCatalogue("en", 390)]);
  await viseeInterrompue();
  await vitesse(1280, "fr", 33);
  await vitesse(390, "en", 50);
  console.log("Studio 05 L16-2 et L16-3 : globe vérifié.");
} finally {
  await browser.close();
}
