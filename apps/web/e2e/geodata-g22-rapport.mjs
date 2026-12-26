// Exécuter avec node apps/web/e2e/geodata-g22-rapport.mjs (G22-c, rapport territorial privé).
// Le client, le traducteur et le panneau sont réels. Le réseau et le périphérique d’impression sont simulés.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright";

const racine = fileURLToPath(new URL("../src/modules/geodata/", import.meta.url));
const fiche = {
  code: "T", nom: "Témoin", niveau: "Commune",
  couche: { id: "c", version: { id: "v", libelle: "Édition", empreinte: "abc", licence: "test",
    attribution: "Test", precision: null, periode: "2025", transformations: [],
    droits: { consultation: "autorise", export: "autorise" }, qualification: { etat: "qualifiee" },
    source: { id: "s", titre: "Source témoin" } } },
  indicateurs: [
    { id: "a", titre: "Mesure A", valeur: 0, unite: "m", periode: null, motifAbsence: null },
    { id: "b", titre: "Mesure B", valeur: null, periode: "2021", motifAbsence: "non-publiee" },
    { id: "c", titre: "Mesure C", valeur: 1234.5, unite: "ha", periode: "2021", motifAbsence: null },
  ],
};
const { outputFiles } = await build({
  stdin: { resolveDir: racine, loader: "tsx", contents: `
    import { createRoot } from "react-dom/client";
    import { demarrerLangue } from "../../lib/i18n/demarrer";
    import { RapportTerritorial } from "./panneaux/RapportTerritorial";
    demarrerLangue().then(() => createRoot(document.querySelector("main")).render(
      <RapportTerritorial fiche={window.fiche} lecture="2026-12-20T08:00:00Z" courante />
    ));
  ` },
  bundle: true, jsx: "automatic", write: false,
});
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const [langue, width] of [["fr", 1280], ["en", 1280], ["fr", 390], ["en", 390]]) {
    const page = await navigateur.newPage({ viewport: { width, height: 844 } });
    page.setDefaultTimeout(5000);
    let reponse = 200;
    await page.route("**/*", route => {
      const chemin = new URL(route.request().url()).pathname;
      if (chemin === "/") return route.fulfill({ contentType: "text/html",
        body: '<!doctype html><div class="geodata-page"><aside class="gd-volet"><main></main></aside></div>' });
      if (chemin !== "/geodata/api/couches/c/objets/T") return route.abort();
      if (reponse === 0) return route.abort();
      return route.fulfill({ status: reponse, json: reponse === 200 ? fiche : {} });
    });
    await page.goto("http://localhost/");
    await page.evaluate(({ langue, fiche }) => {
      localStorage.setItem("fadi.langue", langue);
      window.fiche = fiche;
      window.sorties = [];
      window.fermetures = 0;
      window.open = () => {
        const document = window.document.implementation.createHTMLDocument();
        return { document, focus() {}, close() { window.fermetures++; },
          print() { window.sorties.push(document.body.innerHTML); } };
      };
    }, { langue, fiche });
    // Les styles de l'application, police comprise, comme sur la vraie page.
    await page.addStyleTag({ path: racine + "../../style.css" });
    await page.addStyleTag({ path: racine + "geodata.css" });
    // Marges du vrai volet ; seule sa hauteur est libérée, pour capturer le rapport entier.
    await page.addStyleTag({ content: ".geodata-page{display:block;height:auto;overflow:visible}.geodata-page .gd-volet{position:static;max-width:none;max-height:none;overflow:visible}" });
    await page.addScriptTag({ content: outputFiles[0].text });
    const bouton = page.locator("button");
    await page.locator(".gd-rapport > summary").press("Enter");
    await page.getByRole("button", { name: langue === "fr" ? "Imprimer le rapport" : "Print report" }).waitFor();
    const statut = page.locator("[role=status]");
    const id = await statut.getAttribute("id");
    assert.ok(id);
    assert.equal(await bouton.getAttribute("aria-describedby"), id);
    assert.equal(await page.locator("dt").first().innerText(), "Mesure A");
    assert.match(await page.locator("dt").last().innerText(), /2021/);
    assert.match(await page.locator("article").innerText(), /2025/);
    assert.match(await page.locator("article time").innerText(), /^20\.12\.2026 09:00$/);
    assert.match(await page.locator("dd").first().innerText(), /0 m/);
    assert.match(await page.locator("dd").nth(1).innerText(), langue === "fr" ? /Non évaluée/ : /Not evaluated/);
    // Nombre d'interface écrit en français, converti par le traducteur ; l'unité reste celle de la source.
    assert.match(await page.locator("dd").last().innerText(), langue === "fr" ? /^1\s234,5 ha$/ : /^1,234\.5 ha$/);
    // L'identifiant de version reste plié à l'écran.
    assert.equal(await page.locator(".gd-rapport-references").evaluate(d => d.open), false);
    if (process.env.OUT) await page.screenshot({ path: `${process.env.OUT}/g22-rapport-${width}-${langue}.png`, fullPage: true });
    for (const [index, code] of [200, 0, 403].entries()) {
      reponse = code;
      await bouton.click();
      await page.waitForFunction(n => window.fermetures === n, index + 1);
      const impressions = await page.evaluate(() => window.sorties);
      assert.equal(impressions.length, 1);
      assert.match(impressions[0], />Mesure A<\/dt>/);
      assert.match(impressions[0], /2025/);
      assert.match(impressions[0], /<details class="gd-rapport-references" open="">/);
      if (code === 0) {
        await page.locator("[role=alert]").waitFor();
        assert.ok(await bouton.isEnabled());
        assert.ok(await page.locator("article").isVisible());
      }
    }
    await page.locator("article").waitFor({ state: "detached" });
    assert.ok(await bouton.isDisabled());
    assert.match(await statut.innerText(), langue === "fr" ? /droits de consultation/ : /Explicit permission/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    console.log(langue, width, "OK");
    await page.close();
  }
} finally {
  await navigateur.close();
}
