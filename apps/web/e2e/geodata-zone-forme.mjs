/**
 * E65 : zone d'étude en cercle ou en rectangle centré (« Zone par coordonnées »), et place d'un site par rapport aux zones (données synthétiques, compte neuf).
 * 1. Aucune dimension proposée ; le contour se montre sur la carte avant « Créer la zone », rien n'est enregistré avant.
 * 2. La zone créée garde son rayon ou ses côtés, dans la liste et après rechargement.
 * 3. Sites dedans, en partie dehors et hors de la zone : la phrase est une information, jamais une alerte ; un site hors
 *    zone s'enregistre et s'active.
 * 4. Place non lue : « non évaluée », avec « Réessayer ».
 * Français et anglais, 1 280 et 390 px. OUT=<dossier> enregistre les vues.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const base = new URL(process.env.BASE_URL ?? "http://localhost:3001").origin;
const out = process.env.OUT ?? "atelier-captures/geodata-zone-forme";
mkdirSync(out, { recursive: true });
const espaces = (t) => t.replace(/[\s\u202f\u00a0]+/gu, " ").trim();
// Centre synthétique, en mer : aucun lieu réel. À cette latitude, 0,001° de latitude vaut environ 111 m.
const LON = -30, LAT = 40;
const carre = (lon, lat, cote) => ({ repere: "geographic", type: "Polygon", coordinates: [[[lon, lat], [lon + cote, lat], [lon + cote, lat + cote], [lon, lat + cote], [lon, lat]]] });

async function volet(page, nom) {
  await page.locator("[data-gd-mini-site-prive]").waitFor();
  if (await page.locator(`[data-gd-volet-ouvert='${nom}']`).count()) return;
  if (nom === "site-prive") await page.locator("body").press("Alt+b");
  else {
    if (!await page.locator("#gd-menu-liste").count()) await page.locator("[data-gd-menu]").click();
    await page.locator(`[data-gd-volet='${nom}']`).click();
  }
  await page.locator(`[data-gd-volet-ouvert='${nom}']`).waitFor();
}

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const langue of ["fr", "en"]) for (const width of [1280, 390]) {
    const en = langue === "en", cas = `${langue}-${width}`;
    const page = await navigateur.newPage({ viewport: { width, height: 900 }, hasTouch: width < 500, isMobile: width < 500, serviceWorkers: "block" });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    const capture = (nom) => page.screenshot({ path: `${out}/${nom}-${cas}.png` });
    try {
      await page.goto(base + "/inscription");
      if (en) await page.locator("[data-choix-langue]").selectOption("en");
      await page.waitForFunction((l) => document.documentElement.lang === l, langue);
      await inscrireDansLaPage(page, `zone-${randomUUID()}@example.test`, randomUUID() + "Aa1!", base, { dejaSurLaPage: true });
      await page.waitForURL(/\/(accueil|projets)$/);
      await page.goto(base + "/geodata");
      await page.locator("[data-gd-moteur]").first().waitFor();

      // 1. Saisie en cercle : champs vides, pas d'aperçu, rien de créé sans dimension.
      await volet(page, "etudes");
      const forme = page.locator("[data-gd-zone-par-coordonnees]"), champ = (c) => forme.locator(`[data-gd-cercle='${c}'], [data-gd-cote='${c}']`);
      const nom = forme.getByLabel(en ? "Name" : "Nom", { exact: true }), creer = forme.locator("button[type=submit]");
      const carteMontre = (v) => page.waitForFunction((x) => (document.querySelector("[data-gd-moteur]")?.getAttribute("data-gd-tampon-mesure") ?? "") === x, v);
      assert.equal(await forme.evaluate((d) => d.open), false, "Section pliée par défaut.");
      await forme.locator("summary").click();
      await forme.locator("[data-gd-forme-zone=cercle]").click();
      for (const c of ["lon", "lat", "rayon", "ecart"]) assert.equal(await champ(c).inputValue(), "", `${c} : aucune valeur proposée.`);
      assert.ok(await forme.locator("[data-gd-forme-voir]").isDisabled());
      await champ("lon").fill(String(LON));
      await champ("lat").fill(String(LAT));
      assert.equal(await forme.locator("[data-gd-forme-apercu]").count(), 0, "Pas d'aperçu sans rayon.");
      await champ("rayon").fill(en ? "250.5" : "250,5");
      await forme.locator("[data-gd-forme-apercu]").waitFor();
      assert.match(espaces(await forme.locator("[data-gd-forme-apercu]").innerText()), en ? /^Preview on the map, not saved\. Indicative area: / : /^Aperçu sur la carte, non enregistré\. Surface indicative : /);
      await carteMontre("1");
      const zones = async () => (await (await page.request.get(base + "/geodata/api/zones")).json()).zones;
      assert.equal((await zones()).length, 0, "Un aperçu n'enregistre rien.");
      await forme.locator("[data-gd-forme-voir]").click();
      // La carte se cadre sur le contour : le cercle occupe l'écran au lieu d'un point.
      await page.waitForFunction(() => Number(document.querySelector("[data-gd-zoom]")?.getAttribute("data-gd-zoom")) > 12);
      await capture("cercle-apercu");

      // 2. Création : dimension gardée, aperçu retiré, saisie vidée.
      await champ("rayon").scrollIntoViewIfNeeded();
      await champ("ecart").fill(en ? "0.1" : "0,1");
      await nom.fill("Zone ronde");
      await creer.click();
      const ronde = page.locator("[data-gd-zone]").filter({ hasText: "Zone ronde" });
      await ronde.waitFor();
      assert.match(espaces(await ronde.innerText()), en ? /circle, 250[.,]5\S* m radius/ : /cercle de 250,5/);
      await forme.locator("[data-gd-forme-zone=centre]").click();
      await carteMontre("");
      await champ("lon").fill(String(LON + 1));
      await champ("lat").fill(String(LAT));
      await champ("estOuest").fill("180");
      await champ("nordSud").fill("0");
      await creer.click();
      const alerte = page.locator("[data-gd-etudes] > [role=alert]");
      await alerte.waitFor();
      assert.match(espaces(await alerte.innerText()), en ? /^Sides: / : /^Côtés : /);
      await champ("nordSud").fill("120");
      await carteMontre("1");
      await capture("rectangle-centre-apercu");
      await nom.fill("Zone droite");
      await creer.click();
      const droite = page.locator("[data-gd-zone]").filter({ hasText: "Zone droite" });
      await droite.waitFor();
      await page.waitForFunction(() => document.querySelector("[data-gd-cote='estOuest']")?.value === "");
      await carteMontre("");
      const texteDroite = en ? /rectangle, 180 m east-west by 120 m north-south/ : /rectangle, 180 m est-ouest par 120 m nord-sud/;
      assert.match(espaces(await droite.innerText()), texteDroite);
      const lues = await zones();
      assert.match(lues.find((z) => z.nom === "Zone ronde").provenanceDetail, /^gde-cercle\/1:.*"rayonM":250\.5/);
      assert.deepEqual(lues.find((z) => z.nom === "Zone droite").forme, { type: "rectangle", centre: { lon: LON + 1, lat: LAT }, estOuestM: 180, nordSudM: 120 });
      await page.reload();
      await volet(page, "etudes");
      await page.locator("[data-gd-section-etudes=zones] > summary").click();
      await droite.waitFor();
      assert.match(espaces(await droite.innerText()), texteDroite, "Les côtés restent après rechargement.");
      await droite.scrollIntoViewIfNeeded();
      await capture("zones-creees");

      // 3. Trois sites : au centre du cercle, à cheval sur son bord est (250,5 m, soit 0,00294° de longitude), à 0,02°.
      const site = async (nom, geometrie) => {
        const r = await page.request.post(base + "/geodata/api/sites", { headers: { origin: base }, data: { nom, origine: "dessin", geometrie } });
        assert.equal(r.status(), 201, await r.text());
        return (await r.json()).id;
      };
      const dedans = await site("Site dedans", carre(LON, LAT, 0.0005));
      const partiel = await site("Site à cheval", carre(LON + 0.00269, LAT, 0.0005));
      const hors = await site("Site dehors", carre(LON + 0.02, LAT, 0.0005));
      await volet(page, "site-prive");
      const place = (id) => page.locator(`[data-gd-site='${id}'] [data-gd-site-place]`);
      await place(hors).waitFor();
      assert.equal(await place(dedans).getAttribute("data-gd-site-place"), "dedans");
      assert.equal(espaces(await place(dedans).innerText()), en ? "Inside the zone “Zone ronde”." : "Dans la zone « Zone ronde ».");
      assert.equal(await place(partiel).getAttribute("data-gd-site-place"), "partiel");
      assert.match(espaces(await place(partiel).innerText()), en ? /^Partly outside the zone “Zone ronde”: \d+% of its area outside\.$/ : /^En partie hors de la zone « Zone ronde » : \d+ % de sa surface en dehors\.$/);
      assert.equal(await place(hors).getAttribute("data-gd-site-place"), "hors");
      assert.match(espaces(await place(hors).innerText()), en ? /^Outside your study zones; the nearest is “Zone ronde”, 1[.,]\d+ km away\.$/ : /^Hors de vos zones d'étude ; la plus proche est « Zone ronde », à 1,\d+ km\.$/);
      for (const id of [dedans, partiel, hors]) {
        assert.equal(await place(id).getAttribute("role"), null, "Une place n'est pas une alerte.");
        assert.equal(await place(id).evaluate((n) => n.classList.contains("gd-alerte") || !!n.closest(".gd-alerte")), false);
      }
      await page.locator(`[data-gd-site-activer='${hors}']`).click();
      await page.locator(`[data-gd-site='${hors}'][data-gd-site-actif='oui']`).waitFor();
      await place(hors).waitFor();
      await place(hors).scrollIntoViewIfNeeded();
      await capture("sites-places");

      // Une seconde zone couvre le reste du site à cheval : la phrase le dit.
      const voisine = await page.request.post(base + "/geodata/api/zones", { headers: { origin: base }, data: { nature: "zone", nom: "Zone voisine", geometrie: carre(LON + 0.0028, LAT - 0.0005, 0.0011) } });
      assert.equal(voisine.status(), 201, await voisine.text());
      await page.reload();
      await volet(page, "site-prive");
      await place(partiel).filter({ hasText: en ? "outside, but in your other zones." : "en dehors, mais dans vos autres zones." }).waitFor();

      // 4. Lecture impossible : non évaluée, puis relue sur demande.
      let couper = true;
      await page.route("**/geodata/api/sites-zones", (route) => couper ? route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ error: "calcul_en_cours", message: "Un autre calcul est en cours." }) }) : route.continue());
      await page.reload();
      await volet(page, "site-prive");
      const echec = page.locator("[data-gd-site-place='echec']");
      await echec.waitFor();
      assert.match(espaces(await echec.innerText()), en ? /^Position of the sites relative to your study zones: not assessed\./ : /^Place des sites par rapport à vos zones d'étude : non évaluée\./);
      assert.equal(await place(dedans).count(), 0, "Aucune place périmée à côté de « non évaluée ».");
      couper = false;
      await echec.getByRole("button").click();
      await place(dedans).waitFor();

      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Aucun débordement horizontal.");
      assert.deepEqual(erreurs, []);
      console.log(`Zone par forme et place des sites vérifiées (${cas}).`);
    } catch (e) {
      console.error(cas, erreurs);
      await page.screenshot({ path: `${out}/${cas}-echec.png` });
      throw e;
    } finally { await page.close(); }
  }
} finally { await navigateur.close(); }
