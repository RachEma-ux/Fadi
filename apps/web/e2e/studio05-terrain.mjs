// Vrai composant Studio 05 et services HTTP simulés, sans données privées.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await browser.newPage();
  await page.route("**/auth/me", r => r.fulfill({ json: { id: "recette-l04", email: "test@example.invalid", emailVerified: true } }));
  await page.route("**/sites/api/sites", r => r.fulfill({ json: { sites: [] } }));
  let revision = 2;
  await page.route("**/geodata/api/zones", r => r.fulfill({ json: { zones: [{
    nature: "zone", id: "zone-a", nom: "Zone de recette", crs: "EPSG:4326", revision, provenance: "dessin",
    geometrie: { type: "Polygon", coordinates: [[[0, 0], [2, 0], [2, 2], [0, 0]]] }, aireM2: 123,
  }] } }));
  await page.route("**/geodata/api/terrain/profil", r => {
    assert.deepEqual(r.request().postDataJSON(), { ligne: [[2, 45], [2.001, 45]], pas: 10, produit: "MNT" });
    return r.fulfill({ json: {
      chainage: "Chaînage de recette", referencesEcartees: [],
      points: [{ chainage: 0, altitude: 10, source: "m1", interpolee: false }, { chainage: 10, altitude: null, source: null, interpolee: false }],
      sources: [{ versionId: "m1", titre: "MNT de recette", attribution: "Fixture", pas: { metres: 10 },
        referenceVerticale: { statut: "declaree", libelle: "Datum de recette", code: "D1" } }],
    } });
  });
  await page.goto((process.env.BASE_URL || "http://localhost:3001") + "/studio/analyse-sites?onglet=analyser");
  const studio = page.locator(".analyse-sites");
  await studio.getByRole("button", { name: /Parcelles et repères/ }).click();
  await studio.getByRole("option", { name: "Zone de recette" }).waitFor({ state: "attached" });
  await studio.locator("select").filter({ has: page.getByRole("option", { name: "Zone de recette" }) }).selectOption("zone-a");
  await studio.getByRole("button", { name: "Retenir cette révision" }).click();
  assert.equal(await studio.getByRole("button", { name: "Retenir cette révision" }).isDisabled(), true);
  await studio.getByRole("button", { name: /Terrain et coupes/ }).click();
  for (const [nom, valeur] of Object.entries({ lon1: "2", lat1: "45", lon2: "2.001", lat2: "45", pas: "10" })) {
    await studio.locator('input[name="' + nom + '"]').fill(valeur);
  }
  await studio.getByRole("button", { name: "Lire le profil" }).click();
  await studio.getByRole("cell", { name: "NoData", exact: true }).waitFor();
  await studio.getByRole("cell", { name: "D1", exact: true }).waitFor();
  revision++;
  await studio.getByRole("button", { name: /Parcelles et repères/ }).click();
  await studio.getByText("La révision retenue est indisponible.").waitFor();
  console.log("ASP-L04 : sélection figée, profil NoData, datum et révision modifiée vérifiés dans Chromium.");
} finally {
  await browser.close();
}
