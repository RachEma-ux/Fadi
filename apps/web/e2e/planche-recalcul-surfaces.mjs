/**
 * Recette cas 4, C3.4e — page « Recalcul des surfaces », sans compte, sur le vrai serveur : une fois la page chargée, aucune
 * requête ne part, que le fichier soit lu ou refusé ; un texte du fichier n'est jamais exécuté ; un écart nomme le local.
 *   BASE_URL=http://localhost:3001 CHROMIUM_PATH=… OUT=… NODE_OPTIONS=--import=tsx node apps/web/e2e/planche-recalcul-surfaces.mjs
 *   QUATRE_VUES=1 : 390 et 1280 px, en français et en anglais.
 */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { FORMAT_RECALCUL, LIMITES_RECALCUL } from "../../../packages/sandbox-planche-model/src/planche-c3-recalcul.ts";

const BASE = process.env.BASE_URL ?? "http://localhost:3001", OUT = process.env.OUT ?? "atelier-captures/planche-recalcul-surfaces";
mkdirSync(OUT, { recursive: true });
const rectangle = (x, l, p) => ({ exterieur: [[x, 0], [x + l, 0], [x + l, p], [x, p]], trous: [] });
const local = (numero, nom, contour, surface) => ({ numero, nom, contour, surface, motif: contour ? null : "contour-ouvert" });
const piege = '<img src=x onerror="window.__piege=1">';
const fichier = {
  format: FORMAT_RECALCUL, emisLe: "2026-12-25T13:05:00.000Z", uniteLongueur: "m", uniteSurface: "m²",
  // La surface de la cuisine a été changée après l'écriture : 12,00 au lieu de 12,40 m².
  locaux: [local("101", "Séjour", rectangle(0, 5, 4), 20), local("102", "Cuisine", rectangle(6, 4, 3.1), 12), local("103", "Chambre", rectangle(11, 4, 3.65), 14.6), local("104", "Bains", rectangle(16, 4, 2.1), 8.4), local("105", piege, null, null)],
  parts: [...[100, 100, 100, 50].map((pourcentage, i) => ({ categorie: "Surface d'essai", source: "Texte d'essai, art. 2", local: i, pourcentage })), { categorie: "Stationnement d'essai", source: "Texte d'essai, art. 5", local: 4, pourcentage: 100 }],
  totaux: [{ categorie: "Surface d'essai", surface: 50.8 }, { categorie: "Stationnement d'essai", surface: null }],
  citees: [{ categorie: "Surface d'essai", document: "notice", source: "=1+1", surface: 51.6 }],
};
const depot = (name, v) => ({ name, mimeType: "application/json", buffer: Buffer.from(typeof v === "string" ? v : JSON.stringify(v)) });

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  for (const [largeur, langue] of [[1280, "fr"], [390, "en"], ...(process.env.QUATRE_VUES ? [[1280, "en"], [390, "fr"]] : [])]) {
    const contexte = await navigateur.newContext({ serviceWorkers: "block", viewport: { width: largeur, height: 844 }, deviceScaleFactor: 2, acceptDownloads: true, locale: langue === "fr" ? "fr-CH" : "en-GB", timezoneId: "Europe/Zurich" });
    await contexte.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
    const page = await contexte.newPage(), erreurs = [], requetes = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    const suffixe = `${largeur}-${langue}`, dit = (fr, en) => (langue === "fr" ? fr : en);
    const photo = async (nom) => {
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `débordement ${nom} ${suffixe}`);
      await page.screenshot({ path: `${OUT}/${nom}-${suffixe}.png`, fullPage: true });
    };
    const etat = (e) => page.locator(`[data-recalcul="${e}"]`).waitFor();
    const reponse = await page.goto(`${BASE}/recalcul-surfaces`, { waitUntil: "networkidle" });
    await etat("vide");
    // Même politique de contenu que le reste du site : en-tête et balise de la page.
    const politiques = async (r) => [r.headers()["content-security-policy"] ?? null, (await r.text()).match(/http-equiv="Content-Security-Policy" content="([^"]*)"/)?.[1]];
    const ici = await politiques(reponse);
    assert.ok(ici[1], "politique de contenu absente");
    assert.deepEqual(ici, await politiques(await contexte.request.get(`${BASE}/connexion`, { headers: { accept: "text/html" } })));
    await photo("vide");
    page.on("request", (r) => { if (!r.url().startsWith("blob:")) requetes.push(r.url()); });

    const champ = page.locator("input[type=file]"), refus = page.locator("[role=alert]");
    for (const [contenu, attendu] of [
      ["{", /JSON/], [{ ...fichier, format: "autre" }, /fadi-recalcul-surfaces\/1/], [{ ...fichier, projet: "x" }, dit(/Rien n'est montré/, /Nothing is shown/)],
      [{ ...fichier, locaux: [local("1", "Trop", { exterieur: Array.from({ length: LIMITES_RECALCUL.sommetsParLocal + 1 }, (_, i) => [i, 0]), trous: [] }, 1)] }, dit(/trop de sommets/, /too many vertices/)],
      [" ".repeat(LIMITES_RECALCUL.octets + 1), dit(/dépasse 5 Mo/, /larger than 5 MB/)],
    ]) {
      await champ.setInputFiles(depot(`${piege.replace(/["/<>]/g, "")}.json`, contenu));
      await refus.filter({ hasText: attendu }).waitFor();
      assert.equal(await page.locator("table").count(), 0);
    }
    await photo("refus");

    await champ.setInputFiles(depot("maison-essai-surfaces.json", fichier));
    await etat("lu");
    const categories = page.locator('[data-section-pliable="recalcul-categories"]'), locaux = page.locator('[data-section-pliable="recalcul-locaux"]');
    // Pliées à l'arrivée ; l'écart et le local non évalué se lisent quand même.
    assert.equal(await page.locator("details[open]").count(), 0);
    assert.match(await categories.locator("summary").innerText(), dit(/102 · Cuisine : 0,40 m² d'écart/, /102 · Cuisine: 0\.40 m² difference/));
    assert.match(await locaux.locator("summary").innerText(), dit(/3 sur 5, 1 non évalué/, /3 out of 5, 1 not evaluated/));
    // La page le dit près du nom du fichier : rien n'est signé.
    await page.locator(".recalcul-fichier").getByText(dit("Fichier non signé : cette page ne prouve pas qui l'a écrit.", "Unsigned file: this page does not prove who wrote it."), { exact: true }).waitFor();
    // Un résumé passe à la ligne au téléphone, il n'est jamais coupé.
    assert.deepEqual(await page.locator(".planche-section-resume").evaluateAll((r) => r.filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent)), []);
    await photo("plie");
    for (const s of [categories, locaux]) await s.locator("summary").click();
    const cases = (l) => l.locator("td").evaluateAll((c) => c.map((x) => x.textContent));
    const n = (x) => `${dit(x, x.replace(",", "."))} m²`, absente = dit("Non évaluée", "Not evaluated");
    const plat = (v) => v.map((x) => x.replace(/[\u00a0\u202f]/g, " ").replace("\u2212", "-"));
    assert.deepEqual(plat(await cases(categories.locator("tbody tr").first())), [n("51,20"), n("50,80"), n("51,60"), n("-0,40")]);
    assert.deepEqual(plat(await cases(categories.locator("tbody tr").nth(1))), [absente, absente, "—", "—"]);
    assert.deepEqual(plat(await cases(locaux.locator("tbody tr").nth(1))), [n("12,40"), n("12,00"), n("0,40"), "100 %", n("12,40")]);
    assert.deepEqual(plat(await cases(locaux.locator("tbody tr").nth(3))), [n("8,40"), n("8,40"), n("0,00"), "50 %", n("4,20")]);
    assert.ok((await locaux.locator("tbody th").nth(4).innerText()).includes(piege));
    await photo("ouvert");

    // Un total vidé n'en cache pas un autre : le résumé, seul lu quand tout est plié, le dit en alerte.
    const juste = { ...fichier, locaux: [{ ...fichier.locaux[0] }, { ...fichier.locaux[2] }], citees: [],
      parts: [0, 1].map((i) => ({ categorie: `Essai ${i + 1}`, source: "Texte d'essai", local: i, pourcentage: 100 })) };
    const totaux = (a, b) => ({ ...juste, totaux: [{ categorie: "Essai 1", surface: a }, { categorie: "Essai 2", surface: b }] });
    for (const [nom, contenu, attendu, alerte] of [
      ["total-falsifie", totaux(null, 99), dit(/Essai 2 : .84,40 m² d'écart avec le total/, /Essai 2: .84\.40 m² difference with the total/), true],
      ["total-absent", totaux(null, 14.6), dit(/Essai 1 : total absent du fichier/, /Essai 1: total missing from the file/), true],
      ["identique", totaux(20, 14.6), dit(/Recalcul identique au fichier/, /Same as the file/), false],
    ]) {
      await champ.setInputFiles(depot(`${nom}.json`, contenu));
      await page.locator(".recalcul-fichier h1").filter({ hasText: nom }).waitFor();
      assert.match(await categories.locator("summary").innerText(), attendu);
      assert.equal(await categories.locator("summary .est-alerte").count(), alerte ? 1 : 0, nom);
      await photo(nom);
    }
    await champ.setInputFiles(depot("maison-essai-surfaces.json", fichier));
    await page.getByText("maison-essai-surfaces.json").waitFor();

    const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /CSV/ }).click()]);
    const csv = readFileSync(await d.path(), "utf8");
    assert.doesNotMatch(csv, /(^|;)"[=+@]/m);
    assert.ok(csv.includes(`"'=1+1"`) && csv.includes('"-0,4"'), csv);

    // Un fichier refusé après un fichier lu ne laisse rien du premier.
    await champ.setInputFiles(depot("autre.json", "{"));
    await etat("refus");
    assert.equal(await page.getByText("Cuisine").count(), 0);
    await page.waitForTimeout(500);
    assert.deepEqual(requetes, [], "requête partie après le chargement");
    assert.equal(await page.evaluate(() => window.__piege), undefined);
    assert.equal(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }).includes("Cuisine")), false);
    assert.deepEqual(erreurs, []);
    console.log(suffixe, "OK");
    await contexte.close();
  }
} finally { await navigateur.close(); }
