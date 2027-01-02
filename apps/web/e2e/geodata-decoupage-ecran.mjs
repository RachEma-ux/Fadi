// STU-012 : découpage analytique d'une zone depuis l'écran d'Études, sur un cercle, un rectangle et un polygone saisis au
// clavier. Données fictives au large (0°, 0°) ; base jetable seulement (imports, cartes et zones créés).
// CI : FADI_RECETTE_JETABLE=oui NODE_OPTIONS=--import=tsx node apps/web/e2e/geodata-decoupage-ecran.mjs
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { COMPOSITION_INITIALE } from "@parcours/geodata-model";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const base = process.env.BASE_URL ?? "http://127.0.0.1:3001";
assert.ok(process.env.FADI_RECETTE_JETABLE === "oui" && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base));
const captures = process.env.CAPTURES;
if (captures) await mkdir(captures, { recursive: true });
const browser = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined }));
const etape = (nom) => console.log(`OK · ${nom}`);
try {
  const contexte = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: captures ? 2 : 1, serviceWorkers: "block" });
  const page = await contexte.newPage();
  const compte = { email: `stu012-${randomUUID()}@example.com`, password: "gde-stu012-" + randomUUID() };
  assert.equal((await inscrireAvecContexte(page.request, base, compte)).status, 201);
  assert.equal((await page.goto(base + "/geodata/api/espace")).status(), 200);
  const post = async (chemin, data, attendu = 201) => {
    const { statut, corps } = await page.evaluate(async ({ chemin, data }) => {
      const r = await fetch("/geodata/api/" + chemin, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      return { statut: r.status, corps: await r.json() };
    }, { chemin, data });
    assert.equal(statut, attendu, chemin + " " + JSON.stringify(corps).slice(0, 300));
    return corps;
  };
  // Mètres autour de (0°, 0°), au premier ordre sur WGS 84.
  const xy = (x, y) => [x * 180 / (Math.PI * 6378137), y * 180 / (Math.PI * 6335439.32729282)];
  const boite = (a, b, c, d) => [xy(a, b), xy(c, b), xy(c, d), xy(a, d), xy(a, b)];
  const objet = (code, geometry) => ({ type: "Feature", properties: { code }, geometry });
  const importer = async (titre, features) => {
    const fichier = await post("imports", { requestId: randomUUID(), nomFichier: "temoin.geojson", contenu: JSON.stringify({ type: "FeatureCollection", features }) });
    return post("imports/" + fichier.id + "/confirmer", { titre });
  };
  // Deux bâtiments superposés de 100 m sur 200 m, un troisième au loin ; une voie qui traverse le tout ; une couche masquée.
  const bati = await importer("Bâti d’exemple", [
    objet("b1", { type: "Polygon", coordinates: [boite(0, 0, 100, 200)] }), objet("b2", { type: "Polygon", coordinates: [boite(0, 0, 100, 200)] }),
    objet("b3", { type: "Polygon", coordinates: [boite(5000, 5000, 5100, 5100)] })]);
  const voies = await importer("Voies d’exemple", [objet("v1", { type: "LineString", coordinates: [xy(-1000, -50), xy(1000, -50)] })]);
  const cachee = await importer("Couche masquée", [objet("m1", { type: "Point", coordinates: xy(1, 1) })]);
  const composition = { ...COMPOSITION_INITIALE, camera: { ...COMPOSITION_INITIALE.camera, lon: 0, lat: 0, zoom: 14 },
    couches: [bati, voies, cachee].map(({ coucheId, versionId }, i) => ({ coucheId, versionId, visible: i < 2, opacite: 1, filtre: null, style: { mode: "categories" } })) };
  const carte = await post("cartes", { nom: "Carte d’exemple", composition });

  // La page rouvre la dernière carte ouverte sur cet appareil.
  await page.goto(base + "/geodata");
  await page.evaluate((id) => localStorage.setItem("geodata.derniere-carte", id), carte.id);
  await page.reload();
  const ouvrirEtudes = async () => {
    if (!(await page.locator("[data-gd-etudes]").count())) {
      if (!(await page.locator("#gd-menu-liste").count())) await page.locator("[data-gd-menu]").click();
      const entree = page.locator("[data-gd-volet='etudes']");
      if (!(await entree.isVisible())) await page.locator("[data-gd-menu-cartes]").click();
      await entree.click();
      await page.locator("[data-gd-etudes]").waitFor();
    }
    // Les sections sont pliées à l'ouverture : les zones se lisent section ouverte.
    const zones = page.locator('[data-gd-section-etudes="zones"]');
    await zones.waitFor();
    if (!(await zones.evaluate((e) => e.open))) await zones.locator("summary").first().click();
  };
  await ouvrirEtudes();
  const saisie = page.locator("[data-gd-zone-par-coordonnees]");
  await saisie.locator("summary").click();
  const nommer = (nom) => saisie.getByLabel("Nom").fill(nom);
  const creer = () => saisie.locator("button[type=submit]").click();
  const fiche = (nom) => page.locator("[data-gd-zone]").filter({ has: page.locator("strong", { hasText: nom }) });

  // Cercle : tous les champs sont vides, un écart impossible est refusé avant l'envoi.
  await saisie.locator("[data-gd-forme-zone=cercle]").click();
  for (const c of ["lon", "lat", "rayon", "ecart"]) assert.equal(await saisie.locator(`[data-gd-cercle=${c}]`).inputValue(), "");
  await saisie.locator("[data-gd-cercle=lon]").fill("0"); await saisie.locator("[data-gd-cercle=lat]").fill("0");
  await saisie.locator("[data-gd-cercle=rayon]").fill("250"); await saisie.locator("[data-gd-cercle=ecart]").fill("300");
  await nommer("Cercle d’exemple"); await creer();
  await page.locator("[data-gd-etudes] > [role=alert]").waitFor();
  assert.equal(await page.locator("[data-gd-zone]").count(), 0);
  await saisie.locator("[data-gd-cercle=ecart]").fill("0,1"); await creer();
  await fiche("Cercle d’exemple").waitFor();
  assert.match(await fiche("Cercle d’exemple").innerText(), /cercle de 250\sm de rayon/);
  etape("cercle créé, centre, rayon et écart saisis, aucune valeur proposée");

  await saisie.locator("[data-gd-forme-zone=rectangle]").click();
  for (const [i, v] of [...xy(-50, -60), ...xy(50, 60)].entries()) await saisie.locator("input").nth(i).fill(v.toFixed(12));
  await nommer("Rectangle d’exemple"); await creer(); await fiche("Rectangle d’exemple").waitFor();
  await saisie.locator("[data-gd-forme-zone=polygone]").click();
  await saisie.locator("[data-gd-polygone-points]").fill([xy(200, 0), xy(400, 0), xy(400, 100)].map(([x, y]) => `${x.toFixed(7)} ${y.toFixed(7)}`).join("\n"));
  await nommer("Polygone d’exemple"); await creer(); await fiche("Polygone d’exemple").waitFor();
  etape("rectangle et polygone créés");

  const decouper = async (nom) => {
    const z = fiche(nom);
    const reponse = page.waitForResponse((r) => r.url().endsWith("/geodata/api/decoupages"));
    await z.locator("[data-gd-decouper]").click();
    const r = await reponse;
    assert.equal(r.status(), 200, await r.text());
    await z.locator("[data-gd-decoupage-resultat=actuel]").waitFor();
    return z;
  };
  const texte = async (l) => (await l.innerText()).replace(/\s+/g, " ").trim();
  const cellules = async (z, coucheId) => Promise.all((await z.locator(`[data-gd-decoupage-ligne="${coucheId}"] td`).all()).map(texte));
  // Contour inscrit de 112 côtés, à 0,1 m au plus du disque de 250 m : 19,62 ha (19,63 ha pour le disque exact). Les deux bâtiments superposés comptent 4 ha dans la colonne, 2 ha couverts.
  let z = await decouper("Cercle d’exemple");
  assert.equal(await texte(z.locator("[data-gd-decoupage-zone]")), "19,62 ha");
  assert.equal(await texte(z.locator("[data-gd-decoupage-couverte]")), "2,00 ha");
  assert.equal(await texte(z.locator("[data-gd-decoupage-part]")), "10,2 %");
  assert.deepEqual(await cellules(z, bati.coucheId), ["2", "4,00 ha", "sans objet"]);
  assert.deepEqual(await cellules(z, voies.coucheId), ["1", "sans objet", "490 m"]);
  assert.match(await texte(z.locator("[data-gd-decoupage-ecartees] summary")), /masquée sur la carte/);
  assert.equal(await z.locator("[data-gd-decoupage] details[open]").count(), 0);
  etape("cercle découpé : surfaces, union, longueur et couche masquée nommée");
  z = await decouper("Rectangle d’exemple");
  assert.equal(await texte(z.locator("[data-gd-decoupage-zone]")), "1,20 ha");
  assert.equal(await texte(z.locator("[data-gd-decoupage-couverte]")), "3 000 m²");
  assert.deepEqual(await cellules(z, voies.coucheId), ["1", "sans objet", "100 m"]);
  z = await decouper("Polygone d’exemple");
  assert.equal(await texte(z.locator("[data-gd-decoupage-couverte]")), "0 m²");
  assert.deepEqual(await cellules(z, bati.coucheId), ["0", "0 m²", "sans objet"]);
  etape("rectangle et polygone découpés, un vrai zéro reste zéro");

  // Refus après un premier calcul : l'ancien résultat reste, marqué comme ancien ; « Réessayer » le remplace.
  z = fiche("Cercle d’exemple");
  await page.route("**/geodata/api/decoupages", (r) => r.fulfill({ status: 503, contentType: "application/json", body: '{"error":"delai","message":"Délai de calcul dépassé."}' }));
  await z.locator("[data-gd-decouper]").click();
  await z.locator("[data-gd-decoupage-avis=delai]").waitFor();
  assert.equal(await texte(z.locator("[data-gd-decoupage-resultat=ancien] [data-gd-decoupage-couverte]")), "2,00 ha");
  if (captures) await z.locator("[data-gd-decoupage]").screenshot({ path: `${captures}/refus.png` });
  await page.unroute("**/geodata/api/decoupages");
  await z.locator("[data-gd-decoupage-avis=delai] button").click();
  await z.locator("[data-gd-decoupage-avis]").first().waitFor({ state: "detached" });
  await z.locator("[data-gd-decoupage-resultat=actuel]").waitFor();
  etape("délai dépassé : motif, ancien résultat marqué, nouvel essai");

  // Carte révisée ailleurs : rien ne part. Relue avec sa couche de surfaces masquée : la surface est « non évaluée ».
  const reviser = async (revisionAttendue, nouvelle) => assert.equal(await page.evaluate(async ({ id, corps }) =>
    (await fetch(`/geodata/api/cartes/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) })).status,
  { id: carte.id, corps: { revisionAttendue, composition: nouvelle } }), 200);
  await reviser(carte.revision, { ...composition, couches: composition.couches.map((c, i) => ({ ...c, visible: i > 0 })) });
  await z.locator("[data-gd-decouper]").click();
  await z.locator("[data-gd-decoupage-avis=conflit]").waitFor();
  etape("carte changée ailleurs : refus dit, rien de calculé");
  await page.reload();
  await ouvrirEtudes();
  await page.evaluate(() => { document.activeElement?.blur(); });
  await page.keyboard.press("Alt+Y");
  z = page.locator("[data-gd-zone]").filter({ has: page.locator("[data-gd-decoupage-resultat=actuel]") });
  await z.waitFor();
  assert.equal(await texte(z.locator("[data-gd-decoupage-couverte]")), "non évaluée");
  assert.equal(await texte(z.locator("[data-gd-decoupage-part]")), "non évaluée");
  etape("Alt+Y découpe la dernière zone ; sans couche de surfaces, « non évaluée »");


  // Réseau lent : une couche dont la fiche n'est pas encore lue n'est jamais dite « indisponible » ; elle est lue, puis découpée.
  const fiches = (url) => /^\/geodata\/api\/(catalogue|couches\/[^/]+)$/.test(url.pathname);
  let repondre; const plusTard = new Promise((ok) => { repondre = ok; });
  await page.route(fiches, async (r) => { await plusTard; await r.continue().catch(() => undefined); });
  await page.reload();
  await ouvrirEtudes();
  z = fiche("Cercle d’exemple");
  await z.locator("[data-gd-decouper]").click();
  await z.locator("[data-gd-decoupage-avis=lecture]").waitFor();
  assert.equal(await z.locator("[data-gd-decoupage-avis]").count(), 1);
  repondre();
  await z.locator("[data-gd-decoupage-resultat=actuel]").waitFor();
  assert.equal(await z.locator("[data-gd-decoupage-avis]").count(), 0);
  await page.unroute(fiches);
  // Lecture en échec : dite comme une panne de réseau, et « Réessayer » suffit.
  await page.route(fiches, (r) => r.abort());
  await page.reload();
  await ouvrirEtudes();
  await z.locator("[data-gd-decouper]").click();
  await z.locator("[data-gd-decoupage-avis=reseau]").waitFor();
  assert.equal(await z.locator("[data-gd-decoupage-avis]").count(), 1);
  await page.unroute(fiches);
  await z.locator("[data-gd-decoupage-avis=reseau] button").click();
  await z.locator("[data-gd-decoupage-resultat=actuel]").waitFor();
  etape("fiches lues en retard ou en échec : jamais « indisponible », découpage après lecture");

  if (captures) await reviser(carte.revision + 1, composition);
  if (captures) for (const [largeur, langue] of [[390, "fr"], [390, "en"], [1280, "fr"], [1280, "en"]]) {
    await page.setViewportSize({ width: largeur, height: 2200 });
    await page.evaluate((l) => localStorage.setItem("fadi.langue", l), langue);
    await page.reload(); await ouvrirEtudes();
    z = fiche("Cercle d’exemple");
    await z.locator("[data-gd-decouper]").click();
    await z.locator("[data-gd-decoupage-resultat=actuel]").waitFor();
    assert.ok(await z.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), `débordement à ${largeur}`);
    await z.locator("[data-gd-decoupage-ecartees] summary").click(); await z.locator("[data-gd-decoupage-methode] summary").click();
    await z.screenshot({ path: `${captures}/resultat-${langue}-${largeur}.png` });
    await saisie.locator("summary").click(); await saisie.locator("[data-gd-forme-zone=cercle]").click();
    await saisie.screenshot({ path: `${captures}/saisie-${langue}-${largeur}.png` });
  }
  console.log("STU-012 OK · cercle, rectangle, polygone, refus, conflit, Alt+Y et « non évaluée »");
} finally { await browser.close(); }
