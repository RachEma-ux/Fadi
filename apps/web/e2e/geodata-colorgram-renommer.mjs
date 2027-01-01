// GWS-533 · Colorgram : renommer une palette privée (visa du coordinateur, 25.12.2026). Panneau réel monté seul, palettes
// SYNTHÉTIQUES de la recette. Contrôlé FR/EN à 1 280 et 390 px : « Supprimer » en tête de la carte, jamais sous un bouton
// du renommage ; double appui sur « Enregistrer le nom » puis sur « Annuler » : la palette reste ; le focus revient sur
// « Renommer » ; Échap referme ; cibles de 44 px. GWS-534 : étoile de favori sur une palette privée.
//   CHROMIUM_PATH=/opt/pw-browsers/chromium OUT=/tmp/gws533 node apps/web/e2e/geodata-colorgram-renommer.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright";

const WEB = fileURLToPath(new URL("../", import.meta.url));
const OUT = process.env.OUT ?? "atelier-captures/geodata-colorgram-renommer";
mkdirSync(OUT, { recursive: true });
const { outputFiles } = await build({
  absWorkingDir: WEB,
  stdin: { resolveDir: `${WEB}src/`, loader: "tsx", contents: `
    import { createRoot } from "react-dom/client";
    import { useState } from "react";
    import { ColorgramPanel } from "./modules/geodata/panneaux/colorgram/Colorgram";
    import "./modules/geodata/geodata.css";
    import { LANGUE } from "./lib/i18n";
    import { Traducteur } from "./lib/i18n/traduire";
    import { demarrerTraductionDom } from "./lib/i18n/dom";
    import en from "./lib/i18n/en.json";
    if (LANGUE === "en") demarrerTraductionDom(new Traducteur(en));
    const defaults = { ground: "#F3F4F1", vegetation: "#D4DACE", roads: "#FFFFFF", buildings: "#E6E6E6", studyBoundary: "#3A3F45", water: "#B5D3D6" };
    const pal = (a, b) => ({ schemaVersion: 1, colors: [{ id: "a", hex: a, locked: false }, { id: "b", hex: b, locked: false }], bindings: { ground: "a", vegetation: null, roads: "b", buildings: null, studyBoundary: null, water: null }, mood: "Auto" });
    window.suppressions = [];
    window.favoris = [];
    function App() {
      const [fav, setFav] = useState([]);
      const [perso, setPerso] = useState([{ id: "p1", name: "Quartier ocre", palette: pal("#C9A46B", "#5B6B4E") }, { id: "p2", name: "Front de mer", palette: pal("#3F7FA6", "#E8E2D0") }]);
      return <div className="geodata-page"><div className="gd-corps"><ColorgramPanel id="cg" session={{ draft: pal("#112233", "#445566"), applied: pal("#112233", "#445566"), history: [], cursor: 0 }}
        moods={["Auto"]} moodParameters={() => undefined} random={Math.random} catalog={[]} personal={perso} favorites={[]} personalFavorites={fav} defaults={defaults}
        shades={() => []} onEdit={() => {}} onHistory={() => {}} onApply={() => {}} onSavePalette={() => {}} onFavorite={(id, on, prive) => { window.favoris.push([id, on, prive]); setFav((l) => on ? [...l, id] : l.filter((x) => x !== id)); }} onClose={() => {}}
        onDeletePalette={(id) => { window.suppressions.push(id); setPerso((l) => l.filter((p) => p.id !== id)); }}
        onRenamePalette={async (id, name) => { await new Promise((r) => setTimeout(r, 150)); setPerso((l) => l.map((p) => p.id === id ? { ...p, name } : p)); }} /></div></div>;
    }
    createRoot(document.querySelector("#root")).render(<App />);
  ` },
  loader: { ".svg": "dataurl", ".png": "dataurl", ".woff2": "dataurl" }, jsx: "automatic", outfile: "r.js", format: "esm", bundle: true, write: false, define: { "process.env.NODE_ENV": '"production"' },
});
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  for (const [w, l] of [[1280, "fr"], [390, "fr"], [1280, "en"], [390, "en"]]) {
    const page = await browser.newPage({ viewport: { width: w, height: 800 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(String(e)));
    await page.addInitScript((x) => localStorage.setItem("fadi.langue", x), l);
    await page.route("**/*", (r) => {
      const p = new URL(r.request().url()).pathname;
      if (p === "/") return r.fulfill({ contentType: "text/html", body: '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{margin:0;font:14px Arial}.gd-corps{display:flex;height:800px}</style><link rel="stylesheet" href="/r.css"><div id="root"></div><script type="module" src="/r.js"></script>' });
      const f = outputFiles.find((o) => o.path.endsWith(p));
      return f ? r.fulfill({ body: f.text, contentType: p.endsWith(".css") ? "text/css" : "application/javascript" }) : r.fulfill({ status: 404, body: "" });
    });
    await page.goto("http://localhost/");
    await page.getByRole("tab", { name: l === "en" ? "My palettes" : "Mes palettes" }).click();
    const panneau = page.locator(".gd-colorgram").first();
    const noms = () => page.locator(".gd-colorgram-cards strong").allInnerTexts();
    const ouvrir = page.locator("[data-gd-colorgram-renommer-ouvrir='p1']");
    for (const b of [ouvrir, page.getByRole("button", { name: l === "en" ? "Delete · Quartier ocre" : "Supprimer · Quartier ocre" })]) assert.ok((await b.boundingBox()).height >= 44, "cible 44 px");
    await panneau.screenshot({ path: `${OUT}/GWS-533-${l}-${w}-1-liste.png` });
    // Double appui sur « Enregistrer le nom » : le second appui ne tombe sur aucun « Supprimer ».
    await ouvrir.click();
    const form = page.locator("[data-gd-colorgram-renommer='p1']");
    await form.locator("input").fill("Quartier ocre, variante");
    await panneau.screenshot({ path: `${OUT}/GWS-533-${l}-${w}-2-saisie.png` });
    const enregistrer = (await form.locator("button:not([type=button])").boundingBox());
    await page.mouse.click(enregistrer.x + enregistrer.width / 2, enregistrer.y + enregistrer.height / 2);
    await form.waitFor({ state: "detached" });
    await page.waitForFunction(() => document.activeElement?.getAttribute("data-gd-colorgram-renommer-ouvrir") === "p1", null, { timeout: 3000 });
    await page.mouse.click(enregistrer.x + enregistrer.width / 2, enregistrer.y + enregistrer.height / 2);
    await page.waitForTimeout(300);
    assert.deepEqual(await noms(), ["Quartier ocre, variante", "Front de mer"], "double appui sur Enregistrer : la palette reste");
    assert.deepEqual(await page.evaluate(() => window.suppressions), []);
    assert.equal(await ouvrir.count(), 1, "double appui sur Enregistrer : aucune palette chargée, « Mes palettes » reste ouvert");
    await panneau.screenshot({ path: `${OUT}/GWS-533-${l}-${w}-3-renommee.png` });
    // « Annuler » rend le focus à « Renommer » ; un double appui sur « Annuler » ne supprime rien.
    await page.locator("[data-gd-colorgram-renommer-ouvrir='p1']").click();
    await form.locator("button[type=button]").click();
    await page.waitForFunction(() => document.activeElement?.getAttribute("data-gd-colorgram-renommer-ouvrir") === "p1", null, { timeout: 3000 });
    await page.locator("[data-gd-colorgram-renommer-ouvrir='p1']").click();
    const annuler = await form.locator("button[type=button]").boundingBox();
    await page.mouse.dblclick(annuler.x + annuler.width / 2, annuler.y + annuler.height / 2);
    await page.waitForTimeout(300);
    assert.equal(await form.count(), 0);
    assert.deepEqual(await noms(), ["Quartier ocre, variante", "Front de mer"], "double appui sur Annuler : la palette reste");
    assert.deepEqual(await page.evaluate(() => window.suppressions), []);
    await page.waitForTimeout(500); // la garde contre le double appui (0,5 s) est passée
    // GWS-534 : l'étoile d'une palette privée la met en favori et en tête de « Mes palettes ».
    const etoile = page.locator("[data-gd-colorgram-favori='p2']");
    const boite = await etoile.boundingBox();
    assert.ok(boite.height >= 44 && boite.width >= 44, "étoile de 44 px");
    assert.equal(await etoile.getAttribute("aria-pressed"), "false");
    await etoile.click();
    await page.locator("[data-gd-colorgram-favori='p2'][aria-pressed=true]").waitFor();
    assert.deepEqual(await page.evaluate(() => window.favoris), [["p2", true, true]]);
    assert.deepEqual(await noms(), ["Front de mer", "Quartier ocre, variante"], "favori en tête");
    const rangee = await page.locator(".gd-colorgram-actions-privees").first().locator(":scope > button").evaluateAll((bs) => bs.map((b) => { const r = b.getBoundingClientRect(); return r.y + r.height / 2; }));
    assert.equal(rangee.length, 3);
    assert.ok(Math.max(...rangee) - Math.min(...rangee) < 1, "Supprimer, étoile et Renommer sur une seule ligne");
    await panneau.screenshot({ path: `${OUT}/GWS-534-${l}-${w}-favori.png` });
    await etoile.click();
    assert.deepEqual(await page.evaluate(() => window.favoris.at(-1)), ["p2", false, true]);
    // Échap referme sans renommer.
    await page.locator("[data-gd-colorgram-renommer-ouvrir='p1']").click();
    await form.locator("input").press("Escape");
    assert.equal(await form.count(), 0);
    assert.deepEqual(erreurs, []);
    console.log(w, l, "GWS-533 · renommer, double appui sans suppression, focus et Échap OK");
    await page.close();
  }
} finally {
  await browser.close();
}
