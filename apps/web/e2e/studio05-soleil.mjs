// Parcours J2 (ASP-L07) dans le shell Studio 05 : trajectoire solaire en saisie libre et au site retenu, exposition non évaluée.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const OUT = process.env.OUT;
if (OUT) mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const largeur of [1280, 390]) {
    const page = await browser.newPage({ serviceWorkers: "block", viewport: { width: largeur, height: largeur === 390 ? 844 : 900 } });
    const requetes = [];
    page.on("request", req => requetes.push({ chemin: new URL(req.url()).pathname, methode: req.method() }));
    await page.route("**/auth/me", r => r.fulfill({
      json: { id: "recette-j2", email: "j2@example.invalid", displayName: "Studio", emailVerified: true },
    }));
    await page.route("**/notifications", r => r.fulfill({ json: { seenAt: null, items: [] } }));

    const parcelle = {
      vertices: [[1_000_000, 2_000_000], [1_000_020, 2_000_000], [1_000_000, 2_000_020]],
      vertexIds: [], crs: "EPSG:26191", units: "m", officialArea: 180,
      parcelNumber: "P-RECETTE", commune: "Commune de recette", sourceFile: "plan-fixture",
    };
    let revisionLue = 4;
    const site = () => ({
      id: "site-soleil", revision: revisionLue, parcelle, liens: [],
      fiche: { nom: "Site de recette", lieu: "Lieu de recette" },
      position: { longitude: -105.1786, latitude: 39.742476, source: "Conversion de recette", hypothese: false },
      observations: { source: "Carnet de recette", observedAt: "2026-01-02", note: "", nord: null },
    });
    await page.route("**/sites/api/sites", r => r.fulfill({ json: { sites: [{ id: "site-soleil", nom: "Site de recette", revision: 4 }] } }));
    await page.route("**/sites/api/sites/*", r => r.fulfill({ json: site() }));
    await page.route("**/geodata/api/zones", r => r.fulfill({ json: { zones: [] } }));

    await page.goto((process.env.BASE_URL ?? "http://localhost:3001") + "/studio/analyse-sites?onglet=analyser");
    const studio = page.locator(".analyse-sites");
    const ouvrir = async nom => {
      const bascule = studio.locator(".as-familles-bascule");
      if (await bascule.isVisible() && await bascule.getAttribute("aria-expanded") === "false") await bascule.click();
      await studio.locator("#as-liste-familles").getByRole("button", { name: nom }).click();
    };
    const soleil = studio.locator('article[aria-label="Emplacement de calcul"]');
    const capture = async nom => { if (OUT) await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur()); if (OUT) await page.screenshot({ path: `${OUT}/${nom}-${largeur}.png`, fullPage: true }); };

    // Saisie libre : instant UTC du cas de référence SPA, six échantillons de dix minutes.
    await soleil.getByText("Coordonnées saisies, sans site de l’étude.", { exact: true }).waitFor();
    await soleil.getByLabel("Latitude WGS 84 (°)").fill("39.742476");
    await soleil.getByLabel("Longitude WGS 84 (°)").fill("-105.1786");
    await soleil.getByLabel("Date et heure civiles").fill("2003-10-17T19:30");
    assert.equal(await soleil.getByLabel("Fuseau horaire IANA").inputValue(), "UTC");
    await soleil.getByRole("button", { name: "Calculer la trajectoire sur une heure" }).click();
    const lignes = soleil.getByRole("table").locator("tbody tr");
    await lignes.nth(5).waitFor();
    assert.equal(await lignes.count(), 6);
    assert.equal(await lignes.nth(0).locator("td").nth(0).textContent(), "19:35");
    await soleil.getByText("f17-noaa/1", { exact: true }).waitFor();
    await capture("soleil-saisie");

    // Heure répétée au retour à l'heure d'hiver : refus explicite, résultat retiré.
    await soleil.getByLabel("Fuseau horaire IANA").fill("Europe/Paris");
    assert.equal(await soleil.getByRole("table").count(), 0);
    await soleil.getByLabel("Date et heure civiles").fill("2024-10-27T02:30");
    await soleil.getByRole("button", { name: "Calculer la trajectoire sur une heure" }).click();
    await soleil.getByRole("alert").filter({ hasText: /^Date, heure ou fuseau invalide ou ambigu\./ }).waitFor();
    assert.equal(await soleil.getByRole("table").count(), 0);

    // Site retenu dans le contexte de l'étude : coordonnées en lecture seule, provenance citée.
    await ouvrir(/Parcelles et repères/);
    await studio.getByRole("combobox", { name: "Site", exact: true }).selectOption({ label: "Site de recette / 4" });
    await studio.getByRole("button", { name: "Retenir la référence", exact: true }).click();
    await ouvrir(/Trajectoires solaires/);
    await soleil.getByText("Site du contexte de l’étude", { exact: true }).waitFor();
    assert.equal(await soleil.getByLabel("Latitude WGS 84 (°)").getAttribute("readonly"), "");
    assert.equal(await soleil.getByLabel("Latitude WGS 84 (°)").inputValue(), "39.742476");
    await soleil.getByText("Nord du modèle non renseigné : orientation dans le modèle non évaluée.", { exact: true }).waitFor();
    assert.equal(await soleil.getByLabel("Nord du modèle (°)").count(), 0);
    await soleil.getByLabel("Date et heure civiles").fill("2026-06-21T12:00");
    await soleil.getByLabel("Fuseau horaire IANA").fill("America/Denver");
    await soleil.getByRole("button", { name: "Calculer la trajectoire sur une heure" }).click();
    await lignes.nth(5).waitFor();
    assert.equal(await lignes.nth(0).locator("td").nth(0).textContent(), "18:05");
    await capture("soleil-site");

    // Exposition : durée et irradiation non évaluées.
    await ouvrir(/Ombres et exposition/);
    await soleil.getByText("Non évalué : aucun obstacle ni récepteur référencé.", { exact: true }).waitFor();
    await soleil.getByText("Non évalué : aucune méthode énergétique.", { exact: true }).waitFor();
    await capture("soleil-exposition");

    // Révision du site modifiée depuis la sélection : aucun calcul.
    revisionLue = 5;
    await ouvrir(/Trajectoires solaires/);
    await soleil.getByRole("alert").filter({ hasText: /^Révision du site modifiée : non évalué\./ }).waitFor();
    assert.equal(await soleil.getByRole("button", { name: "Calculer la trajectoire sur une heure" }).count(), 0);

    const largeurPage = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(largeurPage <= largeur, `débordement horizontal ${largeurPage} > ${largeur}`);
    assert.ok(!requetes.some(({ chemin }) => /^\/projects(?:\/|$)|^\/studio05\/api\/studies(?:\/|$)/.test(chemin)));
    assert.deepEqual(requetes.filter(({ chemin, methode }) => /^\/(?:sites|geodata|studio05)\/api\//.test(chemin) && methode !== "GET" && methode !== "HEAD"), []);
    await page.close();
  }
  console.log("Studio 05 L07 : trajectoire solaire saisie et au site retenu, heure ambiguë refusée, exposition non évaluée, 1 280 et 390 px.");
} finally {
  await browser.close();
}
