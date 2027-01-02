// Parcours J2 (ASP-L07) dans le shell Studio 05 : trajectoire solaire en saisie libre et au site retenu, exposition non évaluée.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { listeFamilles, ouvrirSection } from "./lib-sections-pliees.mjs";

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
      await (await listeFamilles(studio)).getByRole("button", { name: nom }).click();
      // Les familles du soleil remontent la carte, pliée : la rouvrir avant d'y agir.
      if (/Trajectoires|Ombres/.test(String(nom))) await ouvrirSection(carte);
    };
    const soleil = studio.locator('article[aria-label="Emplacement de calcul"]');
    const capture = async nom => { if (OUT) await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur()); if (OUT) await page.screenshot({ path: `${OUT}/${nom}-${largeur}.png`, fullPage: true }); };

    // Motif plié (maquette validée le 22.12.2026) : sections pliées par défaut, résumé d'une ligne toujours visible.
    // La carte elle-même est une section pliée (règle du 22.12.2026) ; ses sections internes sont comptées à part.
    const carte = soleil.locator('details[data-analyser-section="emplacement"]');
    const internes = carte.locator(".as-section-corps details.as-section-pliee");
    const section = titre => internes.filter({ has: page.locator("summary .as-section-titre", { hasText: new RegExp("^" + titre + "$") }) });
    const deplier = async titre => { if (await section(titre).getAttribute("open") === null) await section(titre).locator("summary").click(); };
    const replier = async titre => { if (await section(titre).getAttribute("open") !== null) await section(titre).locator("summary").click(); };
    const resume = titre => section(titre).locator("summary .as-section-ligne");
    const heure = soleil.locator(".as-soleil-curseurs input[type=range]").nth(1);
    const sortieHeure = section("Date et heure").locator("label").filter({ hasText: /^Heure civile/ }).locator("output");
    const lignes = soleil.getByRole("table").locator("tbody tr");

    // Saisie libre sans emplacement : tout est plié, contrôles désactivés et « Non évalué ».
    await carte.locator(":scope > summary .as-section-ligne").filter({ hasText: /^Coordonnées saisies, sans site de l’étude\.$/ }).waitFor();
    assert.equal(await carte.getAttribute("open"), null);
    await ouvrirSection(carte);
    await carte.locator(".as-section-corps > p").filter({ hasText: /^Coordonnées saisies, sans site de l’étude\.$/ }).waitFor();
    assert.equal(await internes.count(), 4);
    assert.equal(await internes.and(page.locator("[open]")).count(), 0);
    assert.equal(await resume("Emplacement").textContent(), "Non évalué");
    assert.equal(await resume("Course du soleil").textContent(), "Non évalué");
    assert.equal(await soleil.getByRole("button", { name: "Calculer la trajectoire sur une heure" }).count(), 0);
    await capture("soleil-pliee-sans-site");
    await deplier("Date et heure");
    assert.equal(await heure.isDisabled(), true);
    assert.equal(await soleil.getByRole("button", { name: "Lecture" }).isDisabled(), true);
    await section("Date et heure").getByText("Non évalué : aucun emplacement renseigné.", { exact: true }).waitFor();
    await capture("soleil-sans-site");

    // Calcul en direct : cas de référence SPA (instant UTC), six échantillons de dix minutes, sans bouton Calculer.
    await deplier("Emplacement");
    await soleil.getByLabel("Latitude WGS 84 (°)").fill("39.742476");
    await soleil.getByLabel("Longitude WGS 84 (°)").fill("-105.1786");
    assert.equal(await heure.isDisabled(), false);
    await soleil.getByLabel("Date", { exact: true }).fill("2003-10-17");
    // Relecture (P2) : aucun fuseau par défaut ; sans fuseau, rien n'est calculé.
    assert.equal(await soleil.getByLabel("Fuseau horaire IANA").inputValue(), "");
    await section("Date et heure").getByText("Fuseau horaire du site non renseigné : non évalué. Saisissez un fuseau IANA.", { exact: true }).waitFor();
    assert.equal(await resume("Course du soleil").textContent(), "Non évalué");
    await soleil.getByLabel("Fuseau horaire IANA").fill("UTC");
    await heure.fill("1170");
    assert.equal(await sortieHeure.textContent(), "19:30");
    assert.equal(await resume("Date et heure").textContent(), "2003-10-17 · 19:30 · UTC");
    await deplier("Tableau sur une heure");
    await lignes.nth(5).waitFor();
    assert.equal(await lignes.count(), 6);
    assert.equal(await lignes.nth(0).locator("td").nth(0).textContent(), "19:35");
    assert.match(await resume("Course du soleil").textContent(), /^hauteur -?\d+[.,]\d\d° · azimut \d+[.,]\d\d°$/);
    await deplier("Course du soleil");
    await section("Course du soleil").getByText("f17-noaa/1", { exact: true }).waitFor();
    await capture("soleil-saisie");

    // Curseur du jour de l'année : la date suit, le calcul aussi.
    await soleil.locator(".as-soleil-curseurs input[type=range]").nth(0).fill("172");
    assert.equal(await soleil.getByLabel("Date", { exact: true }).inputValue(), "2003-06-21");

    // Point à faire glisser sur la course : l'heure suit l'azimut désigné (matin à l'est).
    await soleil.getByLabel("Fuseau horaire IANA").fill("America/Denver");
    await heure.fill("720");
    const svg = section("Course du soleil").getByRole("img", { name: /^Course du soleil/ });
    await svg.scrollIntoViewIfNeeded();
    const boite = await svg.boundingBox();
    // L'axe des azimuts occupe 360 unités sur 400 à partir de 28 : 100° (est) à x = (28 + 100) / 400.
    await page.mouse.move(boite.x + boite.width * (128 / 400), boite.y + boite.height * 0.5);
    await page.mouse.down();
    await page.mouse.up();
    const matin = await sortieHeure.textContent();
    assert.ok(matin < "12:00" && matin > "05:00", `heure désignée ${matin}`);
    await soleil.locator(".as-soleil-diagramme figcaption").filter({ hasText: /^Faites glisser le point le long de la course pour changer l’heure\.$/ }).waitFor();

    // Lecture / Pause : l'heure avance par pas de dix minutes, puis s'arrête.
    await soleil.getByRole("button", { name: "Lecture" }).click();
    assert.equal(await soleil.getByRole("button", { name: "Pause" }).getAttribute("aria-pressed"), "true");
    await page.waitForFunction(([el, avant]) => el.textContent !== avant, [await sortieHeure.elementHandle(), matin]);
    await soleil.getByRole("button", { name: "Pause" }).click();
    const arretee = await sortieHeure.textContent();
    await page.waitForTimeout(600);
    assert.equal(await sortieHeure.textContent(), arretee);

    // Heure répétée au retour à l'heure d'hiver : refus explicite, aucun tableau.
    await soleil.getByLabel("Fuseau horaire IANA").fill("Europe/Paris");
    await soleil.getByLabel("Date", { exact: true }).fill("2024-10-27");
    await heure.fill("150");
    await soleil.getByRole("alert").filter({ hasText: /^Date, heure ou fuseau invalide ou ambigu\./ }).waitFor();
    assert.equal(await soleil.getByRole("table").count(), 0);
    // Le point manque : le motif est écrit juste sous le diagramme, pour qu'un point absent ne ressemble pas à une panne.
    await soleil.locator(".as-soleil-sans-point").filter({ hasText: /^Non évalué : instant invalide ou ambigu\.$/ }).waitFor();
    // Sans point à faire glisser, la consigne du diagramme n'est pas affichée.
    assert.equal(await soleil.locator(".as-soleil-diagramme figcaption").count(), 0);
    // Lien d'évitement et barre du bas (position fixe) masqués le temps de cette capture : ils recouvriraient le motif.
    const masque = OUT ? await page.addStyleTag({ content: ".fadi-skip,.fd-barre-bas{visibility:hidden}" }) : null;
    await capture("soleil-sans-point");
    await masque?.evaluate((el) => el.remove());

    // Fuseau ambigu ou décalage signé : refusé avec son motif, jamais interprété.
    for (const zone of ["CST", "IST", "+05:30"]) {
      await soleil.getByLabel("Fuseau horaire IANA").fill(zone);
      await soleil.getByRole("alert").filter({ hasText: /^Fuseau à préciser\s: saisissez «\sRégion\/Ville\s»\./ }).waitFor();
      assert.equal(await resume("Course du soleil").textContent(), "Non évalué");
      assert.equal(await soleil.getByRole("table").count(), 0);
    }
    await capture("soleil-fuseau-ambigu");
    // À un pôle : hauteur donnée, azimut non évalué, aucun diagramme.
    await soleil.getByLabel("Fuseau horaire IANA").fill("UTC");
    await soleil.getByLabel("Latitude WGS 84 (°)").fill("90");
    await section("Course du soleil").getByText(/^À un pôle, l’azimut du soleil n’est pas défini : non évalué\./).waitFor();
    assert.match(await resume("Course du soleil").textContent(), /^hauteur -?\d+[.,]\d\d° · azimut non évalué$/);
    assert.equal(await soleil.locator(".as-soleil-diagramme").count(), 0);
    assert.equal(await lignes.nth(0).locator("td").nth(2).textContent(), "Non évalué");
    await capture("soleil-pole");

    // Site retenu dans le contexte de l'étude : coordonnées en lecture seule, provenance citée, nord non renseigné.
    await ouvrir(/Parcelles et repères/);
    await studio.getByRole("combobox", { name: "Site", exact: true }).selectOption({ label: "Site de recette / 4" });
    await studio.getByRole("button", { name: "Retenir la référence", exact: true }).click();
    await ouvrir(/Trajectoires solaires/);
    await resume("Emplacement").filter({ hasText: /^Site de recette, version 4 · 39[.,]74 ; -105[.,]18 · nord non renseigné$/ }).waitFor();
    assert.equal(await internes.and(page.locator("[open]")).count(), 0);
    // Le site n'a pas de fuseau connu : non évalué, aucun défaut.
    assert.match(await resume("Date et heure").textContent(), / · fuseau non évalué$/);
    assert.equal(await resume("Course du soleil").textContent(), "Non évalué");
    await deplier("Date et heure");
    await soleil.getByLabel("Date", { exact: true }).fill("2026-06-21");
    await soleil.getByLabel("Fuseau horaire IANA").fill("America/Denver");
    await heure.fill("720");
    await replier("Date et heure");
    await capture("soleil-pliee");
    await deplier("Emplacement");
    await soleil.getByText("Site du contexte de l’étude", { exact: true }).waitFor();
    assert.equal(await soleil.getByLabel("Latitude WGS 84 (°)").getAttribute("readonly"), "");
    assert.equal(await soleil.getByLabel("Latitude WGS 84 (°)").inputValue(), "39.742476");
    await soleil.getByText("Nord du modèle non renseigné : orientation dans le modèle non évaluée.", { exact: true }).waitFor();
    assert.equal(await soleil.getByLabel("Nord du modèle (°)").count(), 0);
    await replier("Emplacement");
    await deplier("Course du soleil");
    // Le bouton du schéma de la famille garde son libellé sur une ligne, à côté de la vue du soleil.
    const agrandir = studio.getByRole("button", { name: "Agrandir", exact: true });
    assert.ok((await agrandir.evaluate((b) => { const r = document.createRange(); r.selectNodeContents(b.lastChild); return r.getClientRects().length; })) === 1, "« Agrandir » tient sur une ligne");
    await capture("soleil-depliee");
    await deplier("Tableau sur une heure");
    await lignes.nth(5).waitFor();
    assert.equal(await lignes.nth(0).locator("td").nth(0).textContent(), "18:05");
    await capture("soleil-site");

    // Exposition : section pliée, durée et irradiation non évaluées.
    await ouvrir(/Ombres et exposition/);
    assert.equal(await resume("Exposition").textContent(), "Non évalué");
    await deplier("Exposition");
    await soleil.getByText("Non évalué : aucun obstacle ni récepteur référencé.", { exact: true }).waitFor();
    await soleil.getByText("Non évalué : aucune méthode énergétique.", { exact: true }).waitFor();
    await capture("soleil-exposition");

    // Révision du site modifiée depuis la sélection : aucun calcul, aucun contrôle.
    // La section s'ouvre d'elle-même sur cette erreur : la recette n'y touche pas, un clic de plus la refermerait.
    revisionLue = 5;
    await (await listeFamilles(studio)).getByRole("button", { name: /Trajectoires solaires/ }).click();
    await soleil.getByRole("alert").filter({ hasText: /^Révision du site modifiée : non évalué\./ }).waitFor();
    assert.equal(await soleil.locator(".as-soleil-curseurs").count(), 0);

    const largeurPage = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(largeurPage <= largeur, `débordement horizontal ${largeurPage} > ${largeur}`);
    assert.ok(!requetes.some(({ chemin }) => /^\/projects(?:\/|$)|^\/studio05\/api\/studies(?:\/|$)/.test(chemin)));
    assert.deepEqual(requetes.filter(({ chemin, methode }) => /^\/(?:sites|geodata|studio05)\/api\//.test(chemin) && methode !== "GET" && methode !== "HEAD"), []);
    await page.close();
  }
  console.log("Studio 05 L07 : sections pliées, curseurs, Lecture/Pause, point glissé, calcul en direct saisi et au site retenu, heure et fuseau ambigus refusés, azimut non évalué à un pôle, exposition non évaluée, 1 280 et 390 px.");
} finally {
  await browser.close();
}
