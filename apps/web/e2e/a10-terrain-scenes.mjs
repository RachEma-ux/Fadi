/**
 * A10, recette de la CI (tranche p2) : Affichage dans la Planche, FR/EN, 1 280 et 390 px.
 * L’Atelier ne déclare aucune position : son panneau Affichage n’a pas de section « Terrain du site ». Le reçu numérique GeoData est absent dans ce témoin.
 * Un banc séparé vérifie ensuite le retrait des maillages avec un reçu synthétique.
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const { build } = createRequire(import.meta.url)("esbuild");
const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const captures = process.env.OUT ?? "atelier-captures/a10-terrain-scenes";
mkdirSync(captures, { recursive: true });

const messages = {
  fr: { titre: "Terrain du site", absent: "Site non renseigné", nonAtteste: "Version numérique non attestée", placement: "Positionnement non évalué.", champs: ["Source", "Couverture", "Pas natif", "Précision"] },
  en: { titre: "Site terrain", absent: "Site location missing", nonAtteste: "Numeric terrain version not verified", placement: "Placement not evaluated.", champs: ["Source", "Coverage", "Native spacing", "Accuracy"] },
};

async function verifierPanneau(page, vue, largeur, langue, etat) {
  const texte = messages[langue];
  const terrain = page.locator(`[data-terrain-a10="${etat}"]`);
  const resume = terrain.locator("summary");
  const statut = terrain.getByRole("status");
  await resume.getByText(texte.titre, { exact: true }).waitFor();
  await statut.getByText(etat === "site-non-renseigne" ? texte.absent : texte.nonAtteste, { exact: true }).waitFor();
  if (etat === "version-numerique-non-attestee") {
    for (const libelle of texte.champs) await terrain.getByText(libelle, { exact: true }).waitFor();
    const positionnement = terrain.locator('[data-terrain-a10-positionnement="non-evalue"]');
    await positionnement.filter({ hasText: texte.placement }).waitFor();
  } else {
    assert.equal(await terrain.locator("dl").count(), 0);
  }
  await resume.scrollIntoViewIfNeeded();
  const rectangle = await resume.boundingBox();
  assert.ok(rectangle && rectangle.height >= 44 && rectangle.x >= -1 && rectangle.x + rectangle.width <= largeur + 1);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  // Section repliable comme les autres : son seul pictogramme est le chevron.
  assert.equal(await resume.locator('[data-picto="tabler:chevron-right"]').count(), 1);
  assert.equal(await resume.locator("[data-picto]").count(), 1);
  await resume.click();
  await statut.waitFor({ state: "hidden" });
  await resume.press("Enter");
  await statut.waitFor();
  await page.screenshot({ path: `${captures}/${vue}-${largeur}-${langue}-${etat}.png` });
}

async function verifierPlanche(page, largeur, langue) {
  await page.goto(`${base}/sandbox`);
  await page.locator("[data-planche-vue] canvas").waitFor();
  await page.waitForFunction(() => !!window.fadiPlanche);
  const racine = page.locator("[data-sandbox-planche]");
  const affichage = racine.locator('[data-planche-panneau-icone="affichage"]');
  await affichage.locator('[data-picto="tabler:eye-cog"]').waitFor();
  await affichage.click();
  await verifierPanneau(page, "planche", largeur, langue, "site-non-renseigne");
  await racine.locator('[data-planche-panneau="affichage"] .canevas-fermer').click();
  await page.locator("[data-terrain-a10]").waitFor({ state: "hidden" });
  await page.waitForFunction(() => document.activeElement?.getAttribute("data-planche-panneau-icone") === "affichage");

  await racine.locator("[data-planche-menu-ouvrir]").click();
  await racine.locator('[data-planche-menu-item="extensions"]').click();
  await page.locator('[data-planche-extension-interrupteur="emplacement"]').click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await racine.locator('[data-planche-panneau-icone="emplacement"]').click();
  const lieu = racine.locator("[data-planche-lieu]");
  for (const [cle, valeur] of [["lieu", "Site d’essai C3"], ["latitude", "46,5191"], ["longitude", "6,6323"], ["nord", "0"]]) {
    await lieu.locator(`[data-planche-lieu-champ="${cle}"]`).fill(valeur);
  }
  await lieu.locator("[data-planche-lieu-enregistrer]").click();
  await page.waitForFunction(() => !!window.fadiPlanche?.modele().annotations?.reglages?.emplacement);
  await affichage.click();
  await verifierPanneau(page, "planche", largeur, langue, "version-numerique-non-attestee");
}

async function verifierAtelier(page, largeur, langue) {
  await page.goto(`${base}/projets`);
  await page.locator(".example-card").filter({ hasText: "P.118" }).first().locator("button").first().click();
  await page.waitForURL(/\/projets\/proj_/);
  const projet = page.url().split("?")[0];
  await page.goto(`${projet}?module=atelier`);
  await page.locator(".plan2d .plan-objets [data-objet]").first().waitFor();
  await page.locator(".barre-mode").getByRole("button", { name: "3D", exact: true }).click();
  await page.waitForFunction(() => window.fadiMesures3D?.moteur === "webgl2" && window.fadiMesures3D.triangles > 0);
  const affichage = page.locator('[data-panneau-icone="affichage"]');
  if (!await affichage.isVisible()) {
    const reglages = page.locator("[data-reglages]");
    await reglages.locator("summary").click();
    await reglages.locator("[data-disposition-canevas]").click();
    await affichage.waitFor();
    // Le menu ⚙ reste ouvert après le choix : le refermer par son résumé (Échap ne ferme pas un <details>).
    if (await page.locator("[data-reglages][open]").count()) await reglages.locator("summary").click();
  }
  await affichage.click();
  const panneau = page.locator('[data-panneau-flottant="affichage"]');
  await panneau.locator("[data-affichage-panneau]").waitFor();
  assert.equal(await panneau.locator("[data-terrain-a10]").count(), 0);
  await page.screenshot({ path: `${captures}/atelier-p118-${largeur}-${langue}.png` });
  await page.locator('[data-panneau-flottant="affichage"] .canevas-fermer').click();
  await panneau.waitFor({ state: "hidden" });
  await page.waitForFunction(() => document.activeElement?.getAttribute("data-panneau-icone") === "affichage");
  assert.equal(await page.evaluate(() => window.fadiMesures3D.moteur), "webgl2");
}

async function verifierRetraitCalque(contexte) {
  const compiler = async (chemin) => {
    const { outputFiles } = await build({
      entryPoints: [fileURLToPath(new URL(chemin, import.meta.url))],
      bundle: true, write: false, platform: "browser", format: "esm", target: "chrome141", logLevel: "silent",
      define: { "import.meta.env": JSON.stringify({ DEV: false, PROD: true, MODE: "test", BASE_URL: "/" }) },
    });
    return outputFiles[0].text;
  };
  const [temoin, travailleur] = await Promise.all([
    compiler("./a10-terrain-rendu-temoin.ts"),
    compiler("../src/lib/contrats-projet/tuilage-k1.worker.ts"),
  ]);
  const page = await contexte.newPage();
  try {
    const url = `${base}/__recette-a10-terrain`;
    await page.route(url, (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Témoin A10</title>" }));
    await page.goto(url);
    await page.addScriptTag({ content: temoin, type: "module" });
    await page.waitForFunction(() => typeof window.observerRemplacementA10 === "function");
    const preuve = await page.evaluate((worker) => window.observerRemplacementA10(worker), travailleur);
    assert.deepEqual(preuve, {
      moteurAtelier: "webgl2", installes: [1, 1], indices: [6, 6],
      etat: "version-numerique-non-attestee", geometriesLiberees: 2, restants: [0, 0], retires: true,
    });
    console.log("Planche et Atelier, reçu incompatible après installation : maillages retirés.");
  } finally {
    await page.close();
  }
}

const browser = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }));
try {
  for (const langue of ["fr", "en"]) {
    for (const largeur of [1280, 390]) {
      const mobile = largeur === 390;
      const contexte = await sectionsOuvertes(browser.newContext({
        viewport: { width: largeur, height: mobile ? 844 : 900 },
        deviceScaleFactor: 1,
        isMobile: mobile,
        hasTouch: mobile,
        locale: langue === "fr" ? "fr-CH" : "en-GB",
        timezoneId: "Europe/Zurich",
      }));
      try {
        const page = await contexte.newPage();
        page.setDefaultTimeout(30000);
        const erreurs = [];
        page.on("pageerror", (erreur) => erreurs.push(erreur.message));
        await page.goto(`${base}/inscription`);
        if (langue === "en") await page.locator("[data-choix-langue]").selectOption("en");
        await page.waitForFunction((code) => document.documentElement.lang === code, langue);
        await inscrireDansLaPage(page, `a10-${langue}-${largeur}-${Date.now()}@example.com`, "terrain-a10-ci-123", base, { dejaSurLaPage: true });
        await page.waitForURL(/\/(accueil|projets)$/);
        await verifierPlanche(page, largeur, langue);
        await verifierAtelier(page, largeur, langue);
        assert.deepEqual(erreurs, []);
        console.log(`${largeur} px ${langue.toUpperCase()} : Planche, Atelier P.118 et WebGL2.`);
      } finally {
        await contexte.close();
      }
    }
  }
  const sceneTemoin = await sectionsOuvertes(browser.newContext());
  try {
    await verifierRetraitCalque(sceneTemoin);
  } finally {
    await sceneTemoin.close();
  }
} finally {
  await browser.close();
}
