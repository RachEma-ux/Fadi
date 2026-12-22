/** Recette du panneau réel. Compte, stockage et projet témoins interceptés ; aucune écriture réseau, pas de DB-3. */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, statSync } from "node:fs";
import { resolve, sep } from "node:path";
import { chromium } from "playwright";
import { sectionsOuvertes } from "./lib-sections.mjs";

const DIST = process.env.FADI_METRE_CLASSE_DIST ? resolve(process.env.FADI_METRE_CLASSE_DIST) : null;
const BASE = DIST ? "http://localhost:31996" : (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-metre-classe";
const GRAINE = JSON.parse(readFileSync(new URL("./donnees/planche-metres-modele.json", import.meta.url), "utf8"));
mkdirSync(OUT, { recursive: true });
const args = (process.env.FADI_CHROMIUM_ARGS ?? "").split(/\s+/).filter(Boolean);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args });
try {
  for (const langue of ["fr", "en"]) for (const largeur of [1280, 390]) {
    if ((process.env.FADI_METRE_LANG && langue !== process.env.FADI_METRE_LANG) ||
        (process.env.FADI_METRE_LARGEUR && largeur !== Number(process.env.FADI_METRE_LARGEUR))) continue;
    const en = langue === "en";
    const lib = (fr, anglais) => en ? anglais : fr;
    const context = await sectionsOuvertes(browser.newContext({ viewport: { width: largeur, height: 860 }, hasTouch: largeur === 390,
      isMobile: largeur === 390, locale: en ? "en-GB" : "fr-FR", serviceWorkers: "block", acceptDownloads: true }));
    await context.addInitScript(l => localStorage.setItem("fadi.langue", l), langue);
    const page = await context.newPage();
    const erreurs = [];
    page.on("pageerror", e => erreurs.push(e.message));
    const resume = { id: "f114-temoin", nom: "Dessin F11.4", version: 1, modifieLe: "2026-12-20T00:00:00Z",
      incarnation: "d451f366-2024-4b2a-833a-4eab11ebb754", taille: 100 };
    let dessin = structuredClone(GRAINE), version = 1;
    await page.route("**/*", route => route.abort("blockedbyclient"));
    await page.route(BASE + "/**", async route => {
      const req = route.request(), path = new URL(req.url()).pathname;
      const json = (v, status = 200) => route.fulfill({ status, json: v });
      if (path === "/auth/me") return json({ id: "f114", email: "f114@example.invalid", displayName: "F11", emailVerified: true });
      if (path === "/notifications") return json({ seenAt: null, items: [] });
      if (path === "/projects") return json([]);
      if (path === "/sandbox/planches") return json({ planches: [{ ...resume, version }] });
      if (path === "/sandbox/planches/" + resume.id) {
        if (req.method() === "GET") return json({ ...resume, version, modele: dessin });
        if (req.method() === "PUT") {
          const v = req.postDataJSON();
          if (v.modele?.racine) { dessin = structuredClone(v.modele); version++; }
          return json({ ...resume, version });
        }
      }
      if (!path.startsWith("/assets/") && ["fetch", "xhr"].includes(req.resourceType())) return json({});
      if (!DIST) return route.continue();
      const f = req.resourceType() === "document" ? resolve(DIST, "index.html") : resolve(DIST, "." + path);
      if (!f.startsWith(DIST + sep) || !statSync(f, { throwIfNoEntry: false })?.isFile()) return route.fulfill({ status: 404 });
      return route.fulfill({ path: f });
    });

    await page.goto(BASE + "/sandbox", { waitUntil: "domcontentloaded" });
    const vue = page.locator("[data-planche-vue]");
    await vue.locator("canvas").first().waitFor({ timeout: 60000 });
    await page.locator("[data-planche-menu-ouvrir]").click();
    await page.locator("[data-planche-menu-item='ouvrir']").click();
    await page.locator("[data-planche-ouvrir-compte='f114-temoin']").click();
    await page.waitForFunction(() => Boolean(window.fadiPlanche?.modele?.().racine.occurrences.o67));
    if (largeur === 1280) {
      await vue.focus();
      await page.keyboard.press("Control+Shift+Space");
      await page.keyboard.press("Shift+B");
      await page.locator("[data-planche-deux-temps-commande='metre-classe']").waitFor();
      await page.keyboard.press("Shift+Digit5");
    } else {
      await page.locator("[data-planche-panneau-icone='metre-classe']").tap();
    }
    // Un nom saisi reste tel quel dans le fil d'Ariane, en anglais aussi.
    assert.equal(await page.locator("[data-sandbox-fil-planche]").getAttribute("translate"), "no");
    const panneau = page.locator("[data-planche-metre-classe]");
    await panneau.waitFor();
    const categories = panneau.getByRole("button", { name: lib("Catégories", "Categories"), exact: true });
    await categories.click();
    const dialog = page.getByRole("dialog", { name: lib("Catégories", "Categories") });
    for (const [c, v] of Object.entries({ lot: "Mobilier", code: "M1", libelle: "Tables", couleur: "#226655" })) await dialog.locator(`input[name=${c}]`).fill(v);
    await dialog.locator("select[name=unite]").selectOption("m²");
    await dialog.getByRole("button", { name: lib("Enregistrer", "Save"), exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await categories.evaluate(x => x === document.activeElement), true);
    await categories.click();
    for (const [c, v] of Object.entries({ lot: "Bois", code: "Mur", libelle: "Tables" })) await dialog.locator(`input[name=${c}]`).fill(v);
    await dialog.locator("select[name=unite]").selectOption("m²");
    await dialog.getByRole("button", { name: lib("Enregistrer", "Save"), exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    const options = panneau.locator("option[translate=no]");
    await options.getByText("Bois / Mur / Tables", { exact: true }).waitFor({ state: "attached" });
    assert.deepEqual((await options.allTextContents()).sort(), ["Bois / Mur / Tables", "Mobilier / M1 / Tables"]);
    await panneau.getByRole("button", { name: lib("Règles", "Rules"), exact: true }).click();
    const regles = page.getByRole("dialog", { name: lib("Règles", "Rules") });
    assert.deepEqual((await regles.locator("select[name=categorie] option[translate=no]").allTextContents()).sort(),
      ["Bois / Mur / Tables", "Mobilier / M1 / Tables"]);
    await regles.locator("select[name=categorie]").selectOption({ label: "Mobilier / M1 / Tables" });
    await regles.locator("input[name=valeur]").fill("Table");
    await regles.getByRole("button", { name: lib("Enregistrer", "Save"), exact: true }).click();
    await regles.getByRole("button", { name: lib("Prévisualiser les règles actives", "Preview active rules"), exact: true }).click();
    await regles.locator("[data-metre-classe-apercu]").getByText(lib(/2 correspondances, 0 conflits/, /2 matches, 0 conflicts/)).waitFor();
    const avant = await page.evaluate(() => window.fadiPlanche.modele().annotations.classementMetre.affectations.length);
    assert.equal(avant, 0);
    await regles.getByRole("button", { name: lib("Confirmer", "Confirm"), exact: true }).click();
    await regles.waitFor({ state: "hidden" });
    assert.deepEqual(await page.evaluate(() => window.fadiPlanche.modele().annotations.classementMetre.affectations.map(a => a.chemin).sort()), [["o67"], ["o68"]]);
    assert.equal(await panneau.locator("[data-metre-classe-ligne='M1']").getByText(lib("2 objets", "2 objects")).count(), 1);
    assert.equal(await panneau.getByText(lib("Non classés", "Unclassified"), { exact: true }).count(), 1);
    const ligne = panneau.locator("[data-metre-classe-ligne='M1']");
    await ligne.focus(); await page.keyboard.press("Enter");
    assert.equal(await ligne.getAttribute("aria-pressed"), "true");
    const couleurs = panneau.getByRole("button", { name: lib("Couleurs", "Colours"), exact: true });
    await couleurs.click(); assert.equal(await couleurs.getAttribute("aria-pressed"), "true");
    assert.equal(await panneau.evaluate(n => n.scrollWidth <= n.clientWidth + 1), true);
    const [fichier] = await Promise.all([page.waitForEvent("download"), panneau.getByRole("button", { name: lib("Exporter le CSV", "Export CSV") }).click()]);
    const csv = readFileSync(await fichier.path(), "utf8");
    // Une table n'a pas de surface définie : aucune quantité ; la somme de ses faces reste lisible, sans prix, sous son nom.
    assert.match(csv, /"Catégorie";"Mobilier";"M1";"Tables";"m²";"";"2";"0";"Non évaluée";"Surface non évaluée : aucune surface définie pour cet objet \(genre sans surface, ou copie dont l'original a été refait\)";"[0-9]+,[0-9]+"/);
    assert.match(csv, /"Surface de toutes les faces \(m², sans prix\)"/);
    assert.match(csv, /"Non classés"/);
    await panneau.locator("[data-metre-classe-faces]").getByText(lib(/^Surface de toutes les faces : .* m² \(sans prix\)$/, /^Area of all faces: .* m² \(never priced\)$/)).waitFor();
    // Les objets non classés disent leur motif et leur nombre, au résumé comme dans le fichier.
    const provenance = panneau.locator("[data-metre-classe-provenance='1']");
    await provenance.waitFor();
    assert.match(await provenance.textContent() ?? "", lib(/Surface non évaluée : provenance non prouvée.*Éclater le groupe/s, /Area not assessed: unproven provenance.*Explode the group/s));
    await panneau.locator("[data-metre-classe-motif='definition-absente']").getByText(lib(/aucune surface définie/, /no area is defined/)).waitFor();
    assert.equal(await panneau.getByText(lib(/2 sans surface/, /2 without area/)).count(), 2);
    assert.match(csv, /"Quantité non classée";"";"";"";"m²";"";"1";"0";"Non évaluée";"Surface non évaluée : provenance non prouvée"/);
    await page.screenshot({ path: resolve(OUT, `${langue}-${largeur}.png`) });
    // L'esquisse reste au même état quand on ne fait que surligner ou changer la couleur de vue.
    assert.equal(await page.evaluate(() => window.fadiPlanche.modele().annotations.classementMetre.affectations.length), 2);
    assert.deepEqual(erreurs, []);
    console.log(`OK ${langue} ${largeur} : commande, catégories, règle, confirmation, surbrillance, couleurs, CSV français`);
    await context.close();
  }
} finally { await browser.close(); }
