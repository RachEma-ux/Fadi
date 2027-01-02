// Lot E38 : dossier d'une collection avec ses sources (GWS-481), précision de position de chaque objet (GWS-480), feuille
// glissante de la fiche (GWS-477), légende repliée (GWS-472) et globe dégagé (X-223) à 390 px, ordre au clavier (GWS-474).
// Données fictives au large (0°, 0°) ; base jetable seulement (imports, cartes et collection créés).
// CI : FADI_RECETTE_JETABLE=oui NODE_OPTIONS=--import=tsx node apps/web/e2e/geodata-collection-telephone.mjs
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { COMPOSITION_INITIALE } from "@parcours/geodata-model";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { cameraGeoData, LIRE_CAMERA } from "./lib-camera-geodata.mjs";

const base = process.env.BASE_URL ?? "http://127.0.0.1:3001";
assert.ok(process.env.FADI_RECETTE_JETABLE === "oui" && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base));
const captures = process.env.CAPTURES;
if (captures) await mkdir(captures, { recursive: true });
const TEXTES = {
  fr: { exacte: "Position exacte · écart déclaré de 2,50 m", inconnue: "Non évaluée (non déclarée par la source)", refus: "Export refusé par une source", deux: "2 sources", moitie: "Hauteur de la fiche : moitié" },
  en: { exacte: "Exact position · declared deviation of 2.50 m", inconnue: "Not assessed (not declared by the source)", refus: "Export refused by a source", deux: "2 sources", moitie: "Record height: half" },
};
const lisible = (t) => t.replace(/\s+/g, " ").trim();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const passe = async (langue, largeur, session) => {
    const t = TEXTES[langue], telephone = largeur <= 700;
    const contexte = await browser.newContext({ viewport: { width: largeur, height: telephone ? 844 : 900 }, deviceScaleFactor: captures ? 2 : 1, serviceWorkers: "block", hasTouch: telephone, acceptDownloads: true, ...(session && { storageState: session }) });
    await contexte.addInitScript((l) => { localStorage.setItem("fadi.langue", l); window.print = () => undefined; }, langue);
    const page = await contexte.newPage();
    const photo = async (nom) => { if (captures) await page.screenshot({ path: `${captures}/${nom}-${langue}-${largeur}.png` }); };
    const compteur = `${langue} ${largeur}`;
    const etape = (nom) => console.log(`OK · ${compteur} · ${nom}`);
    return { contexte, page, photo, etape, t, telephone };
  };

  // Un compte, trois cartes : deux couches (dont une précision déclarée), un fond qui interdit l'export, une carte archivée.
  const preparation = await passe("fr", 1280);
  const { page: p0 } = preparation;
  const compte = { email: `e38-${randomUUID()}@example.com`, password: "gde-e38-" + randomUUID() };
  assert.equal((await inscrireAvecContexte(p0.request, base, compte)).status, 201);
  assert.equal((await p0.goto(base + "/geodata/api/espace")).status(), 200);
  const envoyer = async (chemin, data, attendu = 201) => {
    const { statut, corps } = await p0.evaluate(async ({ chemin, data }) => {
      const r = await fetch("/geodata/api/" + chemin, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      return { statut: r.status, corps: await r.json() };
    }, { chemin, data });
    assert.equal(statut, attendu, chemin + " " + JSON.stringify(corps).slice(0, 300));
    return corps;
  };
  const xy = (x, y) => [x * 180 / (Math.PI * 6378137), y * 180 / (Math.PI * 6335439.32729282)];
  const carre = (x, y, c) => ({ type: "Polygon", coordinates: [[xy(x, y), xy(x + c, y), xy(x + c, y + c), xy(x, y + c), xy(x, y)]] });
  const importer = async (titre, objets) => {
    const features = objets.map(([code, geometry, autres]) => ({ type: "Feature", properties: { code, nom: `Objet ${code}`, ...autres }, geometry }));
    const fichier = await envoyer("imports", { requestId: randomUUID(), nomFichier: `${titre}.geojson`, contenu: JSON.stringify({ type: "FeatureCollection", features }) });
    return envoyer("imports/" + fichier.id + "/confirmer", { titre });
  };
  const ilots = await importer("Îlots d’exemple", [["i1", carre(0, 0, 300), { precision_position: "exacte", precision_position_m: 2.5 }], ["i2", carre(400, 0, 500), {}]]);
  const reperes = await importer("Repères d’exemple", [["r1", { type: "Point", coordinates: xy(-200, 100) }, { precision_position: "commune" }]]);
  const couche = ({ coucheId, versionId }) => ({ coucheId, versionId, visible: true, opacite: 1, filtre: null, style: { mode: "simple", couleur: "#2b8cbe" } });
  const composition = { ...COMPOSITION_INITIALE, camera: { ...COMPOSITION_INITIALE.camera, lon: 0.003, lat: 0.001, zoom: 14 }, couches: [couche(ilots), couche(reperes)] };
  const carte = await envoyer("cartes", { nom: "Vue d’ensemble", composition });
  const bloquee = await envoyer("cartes", { nom: "Fond réservé", composition: { ...composition, fond: "navigateur:exemple" } });
  const archivee = await envoyer("cartes", { nom: "Ancienne version", composition });
  const collection = await envoyer("collections", { nom: "Atlas d’exemple", description: "Trois cartes fictives", cartes: [carte.id, bloquee.id, archivee.id] });
  await envoyer(`cartes/${archivee.id}/archiver`, {}, 200);
  await p0.evaluate((id) => localStorage.setItem("geodata.derniere-carte", id), carte.id);
  // Même sujet à plat puis incliné, pour la prise d'images.
  const camera = { ...composition.camera, zoom: 15 };
  const vues = [];
  for (const [nom, c] of [["Vue à plat", camera], ["Vue inclinée", { ...camera, inclinaison: 50 }]]) vues.push(await envoyer("cartes", { nom, composition: { ...composition, camera: c, couches: [couche(ilots)] } }));
  const atlas = await envoyer("collections", { nom: "Atlas incliné", description: "", cartes: vues.map((v) => v.id) });
  const session = await preparation.contexte.storageState();
  await preparation.contexte.close();

  const parcourir = async (langue, largeur) => {
    const { contexte, page, photo, etape, t, telephone } = await passe(langue, largeur, session);
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    const menu = async (cle) => {
      await page.locator("[data-gd-menu]").click();
      const entree = page.locator(`[data-gd-menu-entree='${cle}']`);
      if (!(await entree.isVisible())) await page.locator("[data-gd-menu-cartes]").click();
      return entree;
    };
    await page.goto(base + "/geodata");
    await page.locator("[data-gd-etat-moteur='pret']").waitFor({ timeout: 45_000 });
    await page.waitForFunction((id) => (document.querySelector("[data-geodata-page]")?.getAttribute("data-gd-etats-couches") ?? "").includes(`${id}:ok`), ilots.coucheId, { timeout: 30_000 });

    // Clavier : recherche, puis thèmes, puis la colonne d'outils ; dans la colonne, l'ordre de l'écran.
    const ordre = await page.evaluate(() => [...document.querySelectorAll("main.gd-carte button")].filter((b) => b.offsetParent && !b.disabled)
      .map((b) => (b.closest("[data-gd-barre-outils]") ? "outils" : b.closest("[data-gd-barre-recherche]") ? "recherche" : b.closest("[data-gd-pastilles]") ? "themes" : b.matches("[data-gd-donnees]") ? "donnees" : null)).filter((x, i, tous) => x && x !== tous[i - 1]));
    assert.deepEqual(ordre, ["donnees", "recherche", "themes", "outils"]);
    const hauts = await page.locator("[data-gd-barre-outils] button").evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect().top));
    assert.deepEqual(hauts, [...hauts].sort((a, b) => a - b));
    etape("ordre au clavier : données, recherche, thèmes, outils de haut en bas");

    // Dossier de la collection : ordre, sources, motifs, impression, fichier.
    await (await menu("collection:ouvrir")).click();
    await page.locator(`[data-gd-collection-ouvrir='${collection.id}']`).click();
    await page.locator("[data-gd-collection-ouverte]").waitFor();
    assert.equal(await page.locator("[data-gd-dossier]").evaluate((d) => d.open), false);
    await (await menu("collection:dossier")).click();
    const dossier = page.locator("[data-gd-dossier]");
    await page.waitForFunction(() => document.querySelector("[data-gd-dossier]")?.open);
    await dossier.locator("[data-gd-dossier-preparer]").click();
    const pret = page.locator("[data-gd-dossier-pret]");
    await pret.waitFor();
    assert.deepEqual(await pret.locator("[data-gd-dossier-carte]").evaluateAll((ls) => ls.map((l) => l.getAttribute("data-gd-dossier-etat"))), ["autorisee", "refusee", "archivee"]);
    assert.equal(await pret.locator("li > details[open]").count(), 0);
    assert.match(lisible(await pret.locator(`[data-gd-dossier-carte='${carte.id}'] summary`).innerText()), new RegExp(t.deux));
    assert.match(lisible(await pret.locator(`[data-gd-dossier-carte='${bloquee.id}'] summary`).innerText()), new RegExp(t.refus));
    await dossier.scrollIntoViewIfNeeded();
    await photo("dossier-plie");
    await pret.locator(`[data-gd-dossier-carte='${carte.id}'] summary`).click();
    await pret.locator(`[data-gd-dossier-carte='${bloquee.id}'] summary`).click();
    await pret.locator(`[data-gd-dossier-carte='${carte.id}']`).scrollIntoViewIfNeeded();
    await photo("dossier-ouvert");
    const [fichier] = await Promise.all([page.waitForEvent("download"), dossier.locator("[data-gd-dossier-telecharger]").click()]);
    assert.equal(fichier.suggestedFilename(), "geodata-collection-Atlas-d-exemple.html");
    const html = await readFile(await fichier.path(), "utf8");
    for (const attendu of ["Atlas d’exemple", "Îlots d’exemple", "Repères d’exemple", "Fond réservé", "Ancienne version", `lang="${langue}"`]) assert.ok(html.includes(attendu), attendu);
    assert.ok(!/<(script|button)\b/i.test(html) && (html.match(/<details(?=[^>]*\bopen\b)/g) ?? []).length === 3);
    // Image de chaque carte autorisée (X-427) : même image que l'export, dans la page et dans le fichier ; la carte d'avant revient.
    assert.ok(!html.includes("<img"));
    // La carte ouverte n'est pas celle dont on prend l'image : elle revient à la fin, comme après un arrêt.
    await page.locator(`[data-gd-collection-ouvrir-carte='${bloquee.id}']`).click();
    const ouverte = page.locator(`[data-gd-collection-ouvrir-carte='${bloquee.id}'][aria-current='true']`);
    await ouverte.waitFor();
    const taille = () => page.locator("[data-gd-moteur] canvas.maplibregl-canvas").evaluate((c) => [c.clientWidth, c.clientHeight]);
    const tailleAvant = await taille();
    const rendue = async () => { await ouverte.waitFor(); await page.locator("[data-gd-dossier-images]:not([disabled])").waitFor({ timeout: 60_000 }); assert.deepEqual(await taille(), tailleAvant); };
    await dossier.locator("[data-gd-dossier-images]").click();
    await page.locator(`[data-gd-collection-ouvrir-carte='${carte.id}'][aria-current='true']`).waitFor();
    await dossier.locator("[data-gd-dossier-images-arreter]").click();
    await rendue();
    await dossier.locator("[data-gd-dossier-images]").click();
    await page.waitForFunction(() => document.querySelector("[data-gd-dossier-image], [data-gd-dossier-image-absente]") && document.querySelector("[data-gd-dossier-images]"), null, { timeout: 60_000 });
    assert.deepEqual(await pret.locator("[data-gd-dossier-image-absente]").allInnerTexts(), []);
    // 1 200 px de carte et 300 px de légende, au téléphone comme au bureau.
    const ratio = await page.evaluate(() => devicePixelRatio);
    const vue = await pret.locator(`[data-gd-dossier-carte='${carte.id}'] [data-gd-dossier-image]`).evaluate((i) => {
      const c = document.createElement("canvas"); c.width = i.naturalWidth; c.height = i.naturalHeight;
      const g = c.getContext("2d"); g.drawImage(i, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data; let bleus = 0;
      for (let k = 0; k < d.length; k += 4) if (Math.abs(d[k] - 0x2b) < 30 && Math.abs(d[k + 1] - 0x8c) < 30 && Math.abs(d[k + 2] - 0xbe) < 30) bleus++;
      return { l: c.width, h: c.height, bleus, data: i.src.startsWith("data:image/png") };
    });
    assert.ok(vue.data && vue.l > 1.5 * vue.h && Math.abs(vue.l / ratio - 1500) <= 2 && vue.bleus > 1000, `couche absente de l'image : ${JSON.stringify(vue)}`);
    assert.equal(await pret.locator("[data-gd-dossier-image]").count(), 1, "une carte refusée ou archivée n'a pas d'image");
    await rendue();
    await pret.locator(`[data-gd-dossier-carte='${carte.id}']`).scrollIntoViewIfNeeded();
    await photo("dossier-image");
    const [avecImages] = await Promise.all([page.waitForEvent("download"), dossier.locator("[data-gd-dossier-telecharger]").click()]);
    assert.equal(((await readFile(await avecImages.path(), "utf8")).match(/<img [^>]*src="data:image\/png/g) ?? []).length, 1);
    await page.locator(`[data-gd-collection-ouvrir-carte='${carte.id}']`).click();
    await page.locator(`[data-gd-collection-ouvrir-carte='${carte.id}'][aria-current='true']`).waitFor();
    const [fenetre] = await Promise.all([page.waitForEvent("popup"), page.keyboard.press("Alt+p")]);
    assert.ok(fenetre);
    etape("images : une par carte autorisée, dans la page et dans le fichier, la carte d'avant revient");
    etape("dossier : ordre, deux sources, refus et archive dits, fichier et impression Alt+P");

    // Une collection modifiée n'a plus de dossier.
    await page.locator("[data-gd-collection-description]").fill("Modifiée");
    await pret.waitFor({ state: "detached" });
    assert.equal(await dossier.locator("[data-gd-dossier-preparer]").count(), 0);
    etape("collection modifiée : dossier retiré, enregistrement demandé");

    // Fiche de chaque objet : précision déclarée, ou dite inconnue.
    if (telephone) await page.locator("[data-gd-barre-bas='carte']").click();
    else await page.locator("[data-gd-volet-ouvert] > .gd-ligne-titre button").click();
    const chercher = async (nom) => {
      if (!(await page.locator(".gd-recherche-flottante input").count())) await page.keyboard.press("Alt+r");
      const champ = page.locator(".gd-recherche-flottante input");
      await champ.fill(nom); await champ.press("Enter");
      await page.locator(".gd-resultats button", { hasText: nom }).first().click();
      await page.locator("[data-gd-volet-ouvert='fiche'] [data-gd-fiche]").waitFor();
    };
    await chercher("Objet i1");
    const precision = page.locator("[data-gd-precision-position]");
    await page.locator("[data-gd-precision-position]:not([data-gd-precision-position='non-evaluee'])").waitFor();
    assert.equal(lisible(await precision.innerText()), t.exacte);
    if (telephone) {
      const feuille = page.locator("[data-gd-volet-ouvert='fiche']"), poignee = page.locator("[data-gd-poignee-feuille]");
      const hauteur = async () => { await page.waitForTimeout(260); return Math.round((await feuille.boundingBox()).height); };
      assert.equal(lisible(await poignee.getAttribute("aria-label")), t.moitie);
      const moitie = await hauteur();
      await photo("feuille-moitie");
      const boite = await poignee.boundingBox();
      const glisser = async (dy) => {
        const b = await poignee.boundingBox(); const x = b.x + b.width / 2, y = b.y + 20;
        await page.mouse.move(x, y); await page.mouse.down();
        for (let i = 1; i <= 8; i++) { await page.mouse.move(x, y + dy * i / 8); await page.waitForTimeout(30); }
        await page.waitForTimeout(150); await page.mouse.up();
      };
      await glisser(-boite.y);
      assert.equal(await poignee.getAttribute("data-gd-poignee-feuille"), "pleine");
      const pleine = await hauteur();
      await photo("feuille-pleine");
      await glisser(700);
      assert.equal(await poignee.getAttribute("data-gd-poignee-feuille"), "apercu");
      const apercu = await hauteur();
      await photo("feuille-apercu");
      assert.ok(apercu < moitie && moitie < pleine, `${apercu} ${moitie} ${pleine}`);
      const barre = await page.locator("[data-gd-barre-bas-nav]").boundingBox(), f = await feuille.boundingBox();
      assert.ok(Math.abs(f.y + f.height - barre.y) <= 1.5, "la feuille s'arrête à la barre du bas");
      await poignee.click();
      assert.equal(await poignee.getAttribute("data-gd-poignee-feuille"), "moitie");
      await poignee.press("ArrowUp");
      assert.equal(await poignee.getAttribute("data-gd-poignee-feuille"), "pleine");
      await poignee.press("ArrowDown");
      etape("feuille glissante : trois hauteurs, au doigt, au toucher et aux flèches");
    } else {
      assert.equal(await page.locator("[data-gd-poignee-feuille]").isVisible(), false);
      await page.locator("[data-gd-rubrique='precision-position']").scrollIntoViewIfNeeded();
      await photo("precision-declaree");
    }
    await chercher("Objet i2");
    await page.locator("[data-gd-precision-position='non-evaluee']").waitFor();
    assert.equal(lisible(await precision.innerText()), t.inconnue);
    await page.locator("[data-gd-rubrique='precision-position']").scrollIntoViewIfNeeded();
    await photo("precision-inconnue");
    etape("précision de position : déclarée pour un objet, dite inconnue pour l'autre");

    if (telephone) {
      // Légende du contexte OpenStreetMap : une ligne au téléphone, dépliée au toucher ; aucune lecture n'est lancée.
      await page.locator("[data-gd-barre-bas='carte']").click();
      await page.locator("[data-gd-donnees]").click();
      const pliage = page.locator("[data-gd-osm='voirie']");
      if (!(await pliage.isVisible())) await page.getByRole("button", { name: /OpenStreetMap/ }).first().click();
      await pliage.focus(); await pliage.press("a");
      await page.locator("[data-gd-barre-bas='carte']").click();
      const legende = page.locator("[data-gd-legende-osm]");
      await legende.waitFor();
      assert.equal(await legende.locator("ul").isVisible(), false);
      const bords = await page.evaluate(() => [document.querySelector("[data-gd-legende-osm]").getBoundingClientRect().right, document.querySelector("[data-gd-barre-recherche]").getBoundingClientRect().left]);
      assert.ok(bords[0] <= bords[1], `légende sous la mini-barre : ${bords}`);
      const credits = await page.locator(".maplibregl-ctrl-bottom-right .maplibregl-ctrl-attrib").boundingBox(), cadre = await legende.boundingBox();
      assert.ok(credits.height > 0 && cadre.y + cadre.height <= credits.y + 1, `légende sur les crédits de la carte : ${JSON.stringify({ credits, cadre })}`);
      const bascule = await legende.locator("[data-gd-legende-plier]").boundingBox();
      assert.ok(bascule.height >= 44, `légende repliée : ${bascule.height} px à toucher`);
      await photo("legende-pliee");
      await legende.locator("[data-gd-legende-plier]").click();
      // Hors ligne, la voirie est dite « non lue » : la liste s'ouvre, avec son avis ou ses signes.
      assert.ok(await legende.locator("ul").isVisible() && await legende.locator("li").count() > 0);
      assert.equal(await legende.locator("[data-gd-legende-plier]").getAttribute("aria-expanded"), "true");
      await photo("legende-depliee");
      etape("légende repliée, dépliée au toucher");

      // Globe de Source : aucune commande sous la mini-barre ni la colonne d'outils.
      await page.goto(base + "/geodata/source");
      await page.locator(".gd-commandes-globe").waitFor({ timeout: 45_000 });
      const chevauchement = await page.evaluate(() => {
        const cadres = (s) => [...document.querySelectorAll(s)].map((e) => e.getBoundingClientRect()).filter((r) => r.width);
        const barres = cadres("[data-gd-barre-outils], [data-gd-barre-recherche]");
        return { barres: barres.length, sous: cadres(".gd-commandes-globe button").filter((b) => barres.some((x) => b.right > x.left && b.left < x.right && b.bottom > x.top && b.top < x.bottom)).length };
      });
      assert.ok(chevauchement.barres >= 1 && chevauchement.sous === 0, JSON.stringify(chevauchement));
      // Crédits de la carte : lisibles en largeur, sans rien couvrir (jamais une colonne d'un mot).
      await page.waitForTimeout(500);
      const placement = await page.evaluate(() => {
        const cadre = (s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r && r.width ? { g: r.left, h: r.top, d: r.right, b: r.bottom } : null; };
        const credits = cadre(".maplibregl-ctrl-bottom-right .maplibregl-ctrl-attrib");
        const voisins = [".gd-commandes-globe", ".gd-zoom-affiche", ".gd-attribution-source", "[data-gd-barre-recherche]", "[data-gd-pastilles]", "[data-gd-barre-outils]"].filter((s) => { const v = cadre(s); return credits && v && credits.d > v.g && credits.g < v.d && credits.b > v.h && credits.h < v.b; });
        return { credits, voisins };
      });
      assert.ok(placement.credits && placement.credits.d - placement.credits.g >= 120 && !placement.voisins.length, JSON.stringify(placement));
      await photo("globe");
      etape("globe : commandes entières, à côté des barres d'outils");
    }

    assert.deepEqual(erreurs, []);
    await contexte.close();
  };
  for (const [langue, largeur] of [["fr", 390], ["en", 390], ["fr", 1280], ["en", 1280]].filter(([l, w]) => !process.env.PASSE || process.env.PASSE === `${l}-${w}`)) await parcourir(langue, largeur);

  // Carte enregistrée inclinée : son image l'est aussi, et la carte ouverte retrouve sa vue entière après la prise.
  const { contexte: c2, page: p2 } = await passe("fr", 1280, session);
  await p2.goto(`${base}/geodata#carte=${vues[1].id}`);
  await p2.locator("[data-gd-etat-moteur='pret']").waitFor({ timeout: 45_000 });
  await p2.waitForFunction((id) => (document.querySelector("[data-geodata-page]")?.getAttribute("data-gd-etats-couches") ?? "").includes(`${id}:ok`), ilots.coucheId, { timeout: 30_000 });
  const entree = async (cle) => {
    await p2.locator("[data-gd-menu]").click();
    const e = p2.locator(`[data-gd-menu-entree='${cle}']`);
    if (!(await e.isVisible())) await p2.locator("[data-gd-menu-cartes]").click();
    await e.click();
  };
  await entree("collection:ouvrir");
  await p2.locator(`[data-gd-collection-ouvrir='${atlas.id}']`).click();
  await p2.locator("[data-gd-collection-ouverte]").waitFor();
  await entree("collection:dossier");
  await p2.locator("[data-gd-dossier-preparer]").click();
  await p2.locator("[data-gd-dossier-pret]").waitFor();
  await p2.locator("[data-gd-dossier-images]").click();
  await p2.waitForFunction(() => document.querySelectorAll("[data-gd-dossier-image], [data-gd-dossier-image-absente]").length === 2 && !document.querySelector("[data-gd-dossier-images-arreter]"), null, { timeout: 60_000 });
  assert.deepEqual(await p2.locator("[data-gd-dossier-image-absente]").allTextContents(), []);
  // Hauteur des îlots dans la partie carte de l'image (1 200 px, sans la légende).
  const hauteurs = [];
  for (const v of vues) hauteurs.push(await p2.locator(`[data-gd-dossier-carte='${v.id}'] [data-gd-dossier-image]`).evaluate((i) => {
    const c = document.createElement("canvas"); c.width = i.naturalWidth; c.height = i.naturalHeight;
    const g = c.getContext("2d"); g.drawImage(i, 0, 0);
    const l = Math.floor(1200 * devicePixelRatio), d = g.getImageData(0, 0, l, c.height).data, lignes = new Set();
    for (let k = 0; k < d.length; k += 4) if (Math.abs(d[k] - 0x2b) < 30 && Math.abs(d[k + 1] - 0x8c) < 30 && Math.abs(d[k + 2] - 0xbe) < 30) lignes.add(Math.floor(k / 4 / l));
    return lignes.size;
  }));
  const toile = p2.locator("[data-gd-moteur] canvas.maplibregl-canvas");
  await p2.locator(`[data-gd-collection-ouvrir-carte='${vues[1].id}'][aria-current='true']`).waitFor();
  await p2.waitForTimeout(500);
  const inchangee = await p2.locator("[data-gd-dossier-images]").isEnabled();
  await toile.focus();
  const depart = await cameraGeoData(p2);
  await p2.keyboard.press("ArrowRight");
  await p2.waitForFunction(`${LIRE_CAMERA} !== ${JSON.stringify(depart)}`);
  const apres = await cameraGeoData(p2);
  console.log(`hauteurs ${hauteurs}, vue ${apres}, carte inchangée ${inchangee}`);
  assert.ok(hauteurs[0] > 100 && hauteurs[1] > 20 && hauteurs[1] < 0.85 * hauteurs[0], `image de la carte inclinée prise à plat : ${hauteurs}`);
  assert.match(apres, /,15,0,50/, "carte ouverte remise à plat après la prise d'images");
  assert.ok(inchangee, "carte ouverte dite modifiée après la prise d'images");
  await c2.close();
  console.log("OK · images : vue inclinée gardée dans l'image et dans la carte ouverte");
} finally { await browser.close(); }
