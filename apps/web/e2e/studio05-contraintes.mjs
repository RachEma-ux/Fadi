import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await browser.newPage();
  await page.route("**/auth/me", r => r.fulfill({ json: { id: "recette", email: "recette@example.invalid", emailVerified: true } }));
  await page.route("**/sites/api/sites", r => r.fulfill({ json: { sites: [] } }));
  await page.route("**/geodata/api/zones", r => r.fulfill({ json: { zones: [{
    id: "p1", nom: "Zone de recette", nature: "zone", crs: "EPSG:4326", revision: 7, provenance: "dessin",
    geometrie: { type: "Polygon", coordinates: [[[0,0],[0,1],[1,1],[0,0]]] }, aireM2: 4,
  }] } }));
  await page.route("**/geodata/api/catalogue", r => r.fulfill({ json: { couches: [
    { id: "c1", titre: "Document de recette", proprietesExposees: ["studio05_nature"] },
  ] } }));
  await page.route("**/geodata/api/contraintes-site?**", r => {
    const q = new URL(r.request().url()).searchParams;
    assert.equal(q.get("zone"), "p1"); assert.equal(q.get("revision"), "7"); assert.equal(q.get("couche"), "c1");
    if (q.get("date") === "2025-02-02") return r.fulfill({ status: 409, json: {} });
    return r.fulfill({ json: { source: "fixture", version: "v1", attribution: "Recette", licence: "test", ecartes: 0,
      constats: q.get("famille") === "regles" ? [{ code: "C", document: "Test", repere: "Article X", constat: "Extrait de recette",
        juridiction: "Secteur test", debut: "2025-01-01", fin: null, scenario: null, nonCompensable: true }] : [] } });
  });
  await page.goto((process.env.BASE_URL || "http://localhost:3001") + "/studio/analyse-sites?onglet=analyser");
  const studio = page.locator(".analyse-sites");
  await studio.getByRole("button", { name: /Parcelles et repères/ }).click();
  await studio.locator("select").filter({ has: page.getByRole("option", { name: "Zone de recette" }) }).selectOption("p1");
  await studio.getByRole("button", { name: "Retenir cette révision" }).click();
  await studio.getByRole("button", { name: /Règles et contraintes/ }).click();
  await studio.getByLabel("Couche documentaire").selectOption("c1");
  await studio.getByLabel("Date d’examen").fill("2025-02-01");
  await studio.getByText("Contrainte non compensable déclarée par la source").waitFor();
  await studio.getByRole("button", { name: /Eau et risques/ }).click();
  await studio.getByText("Aucun constat qualifié pour ce périmètre et cette date.").waitFor();
  await studio.getByLabel("Date d’examen").fill("2025-02-02");
  await studio.getByText("Lecture indisponible pour cette révision et ces droits.").waitFor();
  assert.equal(await studio.getByText("Extrait de recette").count(), 0);
  console.log("L10 : lecture documentaire, absence de constat, révision rejetée vérifiées.");
} finally { await browser.close(); }
