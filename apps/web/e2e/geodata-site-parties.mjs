// X-181 · Site de projet lu depuis un KML : les parties d'un même repère (MultiGeometry) sont numérotées, et celle qui a le
// focus se voit sur la carte avant d'être choisie. Coordonnées SYNTHÉTIQUES ; compte jetable ; 1 280 px FR et 390 px EN.
//   API lancée avec son journal : API_LOG (ou MAILPIT_URL) ; BASE_URL=http://localhost:3001 node apps/web/e2e/geodata-site-parties.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT ?? "atelier-captures/geodata-site-parties";
mkdirSync(OUT, { recursive: true });
const surface = (x, y) => `<Polygon><outerBoundaryIs><LinearRing><coordinates>${x},${y} ${x + 0.001},${y} ${x + 0.001},${y + 0.001} ${x},${y + 0.001} ${x},${y}</coordinates></LinearRing></outerBoundaryIs></Polygon>`;
const KML = `<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>
<Placemark><name>Terrain d’essai</name><MultiGeometry>${surface(0.1, 0.1)}${surface(0.102, 0.1)}${surface(0.1, 0.102)}</MultiGeometry></Placemark></Document></kml>`;

// Rendu logiciel nommé, comme dans les autres recettes qui lisent les pixels de la carte : avec celui que le Chromium de la CI
// (141) choisit seul, le navigateur n'affiche plus la carte au téléphone derrière le volet, alors qu'elle est bien dessinée.
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  for (const [largeur, hauteur, en] of [[1280, 900, false], [390, 844, true]]) {
    const contexte = await navigateur.newContext({ viewport: { width: largeur, height: hauteur }, deviceScaleFactor: 2, serviceWorkers: "block" });
    await contexte.addInitScript((l) => localStorage.setItem("fadi.langue", l), en ? "en" : "fr");
    const page = await contexte.newPage();
    page.setDefaultTimeout(20_000);
    const erreurs = [], envois = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    page.on("request", (r) => { if (new URL(r.url()).pathname.startsWith("/geodata/api/sites") && r.method() !== "GET") envois.push(r.url()); });
    await inscrireDansLaPage(page, `parties-${largeur}-${Date.now()}@example.test`, "recette-parties-123", BASE);
    await page.waitForURL(/\/(projets|accueil)/);
    await page.goto(`${BASE}/geodata`);
    const carte = page.locator("[data-gd-moteur]");
    await page.locator("[data-gd-etat-moteur=pret]").waitFor({ timeout: 30_000 });
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press("Alt+b");
    await page.locator("[data-gd-site-fichier]").setInputFiles({ name: "essai.kml", mimeType: "application/vnd.google-earth.kml+xml", buffer: Buffer.from(KML) });
    const parties = page.locator("[data-gd-site-partie]");
    await parties.nth(2).waitFor();
    assert.equal(await parties.count(), 3);
    for (const [i, texte] of (en ? ["part 1 of 3", "part 2 of 3", "part 3 of 3"] : ["partie 1 sur 3", "partie 2 sur 3", "partie 3 sur 3"]).entries()) await parties.nth(i).getByText(texte, { exact: true }).waitFor();
    // Rien n'est choisi : le focus suffit à montrer la partie, sans l'enregistrer ni la cocher.
    const cases = page.locator("[data-gd-site-polygone]");
    assert.equal(await cases.nth(1).isChecked(), false);
    await cases.nth(1).focus();
    await page.locator("[data-gd-site-prive-visee]").waitFor({ state: "attached" });
    assert.equal(await parties.nth(1).getAttribute("data-vise"), "true");
    assert.equal(await cases.nth(1).isChecked(), false);
    const large = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(large <= 1, `la page déborde de ${large} px`);
    await parties.nth(1).scrollIntoViewIfNeeded();
    // Sans carte graphique, le navigateur de recette peint l'ombre du volet comme un aplat sur toute la carte au téléphone.
    await page.addStyleTag({ content: ".gd-volet{box-shadow:none!important}" });
    // La partie visée se voit vraiment : son trait est au-dessus du volet, qui couvre le bas de la carte au téléphone.
    const violet = () => page.screenshot().then((b) => page.evaluate(async (src) => {
      const image = new Image(); image.src = src; await image.decode();
      const c = document.createElement("canvas"); c.width = image.width; c.height = image.height;
      const x = c.getContext("2d"); x.drawImage(image, 0, 0);
      const p = x.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - 0x7b) < 6 && Math.abs(p[i + 1] - 0x3f) < 6 && Math.abs(p[i + 2] - 0xa0) < 6) n++;
      return n;
    }, `data:image/png;base64,${b.toString("base64")}`));
    const limite = Date.now() + 30_000;
    while (await violet() <= 800) assert.ok(Date.now() < limite, "partie visée invisible sur la carte");
    await page.screenshot({ path: `${OUT}/${en ? "en" : "fr"}-${largeur}-partie-visee.png` });
    // Choisir la partie visée ne retient qu'elle.
    await page.keyboard.press("Space");
    assert.equal(await page.locator("[data-gd-site-geometrie]").getAttribute("data-gd-site-geometrie"), "Polygon");
    await page.locator("[data-gd-site-nom]").focus();
    await page.waitForFunction(() => !document.querySelector("[data-gd-site-prive-visee]"));
    assert.equal(await carte.getAttribute("data-gd-site-prive-carte") ?? await page.locator("[data-gd-site-prive-carte]").getAttribute("data-gd-site-prive-carte"), "1");
    assert.deepEqual(envois, [], "aucun envoi avant l'enregistrement");
    assert.deepEqual(erreurs, []);
    await contexte.close();
    console.log(`OK ${largeur} px, ${en ? "anglais" : "français"}`);
  }
} finally {
  await navigateur.close();
}
