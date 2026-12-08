// Serveur de recette local avec le shell L01 et son raccord L05. Les deux services GeoData sont simulés.
import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await browser.newPage();
  const erreurs = [];
  page.on("pageerror", error => erreurs.push(error.message));
  await page.route("**/geodata/api/zones", r => r.fulfill({ json: { zones: [{ id: "z", revision: 2, nom: "Site test", nature: "zone" }] } }));
  await page.route("**/geodata/api/catalogue", r => r.fulfill({ json: { couches: [
    { id: "c", titre: "Couche test", typeGeometrie: "polygone", version: { id: "v", qualification: { etat: "qualifiee" } } },
    { id: "a", titre: "Autre couche", typeGeometrie: "polygone", version: { id: "v2", qualification: { etat: "qualifiee" } } },
  ] } }));
  let appels = 0;
  await page.route("**/geodata/api/ratios-spatiaux", r => {
    appels++;
    const choix = r.request().postDataJSON();
    if (choix.coucheId === "a") return r.fulfill({ status: 403, json: { error: "usage_refuse" } });
    assert.deepEqual(choix, { zoneId: "z", revisionZone: 2, coucheId: "c", versionId: "v" });
    return r.fulfill({ json: { definition: { id: "emprise-couche-sur-perimetre", version: 1, repere: "EPSG:6933", arrondiAffichage: 2 },
      resultat: { etat: "mesure", pourcentage: 68.75, numerateurM2: 66, denominateurM2: 96, nonClasseM2: 30 },
      provenance: { ...choix, sourceId: "s", empreinte: "sha-test", periode: "2020" } } });
  });
  await page.goto(process.env.RECETTE_URL ?? "http://127.0.0.1:4545/");
  await page.getByRole("button", { name: /06.*Ratios spatiaux/ }).click();
  const bouton = page.getByRole("button", { name: "Calculer l’emprise" });
  assert.equal(await bouton.isDisabled(), true);
  await page.getByLabel("Périmètre de mesure").selectOption("z");
  await page.getByLabel("Couche polygonale qualifiée").selectOption("c");
  assert.equal(appels, 0);
  await bouton.click();
  await page.getByText("68,75 %").waitFor();
  await page.getByText("30 m²").waitFor();
  await page.getByText("Origine de cette valeur").click();
  await page.getByText("sha-test").waitFor();
  await page.getByLabel("Couche polygonale qualifiée").selectOption("a");
  assert.equal(await page.getByText("68,75 %").count(), 0);
  await bouton.click();
  await page.getByText("Le calcul est refusé pour cette source.").waitFor();
  assert.equal(appels, 2);
  assert.deepEqual(erreurs, []);
  console.log("Chromium " + browser.version() + " : 2 calculs explicites, provenance et refus vérifiés.");
} finally { await browser.close(); }
