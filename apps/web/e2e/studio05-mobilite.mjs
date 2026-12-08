// Chromium dans le vrai shell. Les services HTTP fournissent des réponses de recette.
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await browser.newPage();
  await page.route("**/auth/me", r => r.fulfill({ json: { id: "test", email: "recette@example.invalid", displayName: "Test", emailVerified: true } }));
  const version = { periode: "2025", qualification: { etat: "qualifiee" } };
  await page.route("**/geodata/api/catalogue", r => r.fulfill({ json: { couches: [
    { id: "e", titre: "Équipements", typeGeometrie: "point", version, proprietesExposees: ["categorie", "portee_service"] },
    { id: "r", titre: "Réseau", typeGeometrie: "ligne", version, proprietesExposees: ["noeud_depart", "noeud_arrivee", "mode", "duree_s"] },
  ] } }));
  let params;
  await page.route("**/geodata/api/studio05/mobilite", r => {
    params = r.request().postDataJSON();
    return r.fulfill({ json: params.methode === "offre" ? { offre: { nom: "Test", categorie: "école", portee: "primaire", horaires: null, accessibilite: null } }
      : params.methode === "directe" ? { valeur: 60, unite: "m" } : { motif: "sans-chemin" } });
  });
  await page.goto((process.env.BASE_URL ?? "http://localhost:3001") + "/studio/analyse-sites?onglet=analyser");
  const shell = page.locator(".analyse-sites");
  await shell.getByRole("button", { name: /Mobilité et accès/ }).click();
  await shell.getByLabel("Code de l’équipement").fill("001");
  await shell.getByLabel("Longitude").fill("3");
  await shell.getByLabel("Latitude").fill("40");
  await shell.getByRole("button", { name: "Calculer le trajet" }).click();
  await shell.getByText("60 m", { exact: true }).waitFor();
  assert.equal(params.methode, "directe");
  await shell.getByLabel("Méthode de déplacement").selectOption("temps-reseau");
  assert.equal(await shell.getByText("60 m", { exact: true }).count(), 0);
  await shell.getByLabel("Réseau orienté").selectOption("r");
  await shell.getByLabel("Nœud de départ du site").fill("A");
  await shell.getByLabel("Mode de déplacement").selectOption("pmr");
  await shell.getByRole("button", { name: "Calculer le trajet" }).click();
  await shell.getByText("Aucun chemin dans le réseau documenté pour ce mode.").waitFor();
  assert.equal(params.mode, "pmr");
  await shell.getByRole("button", { name: /Équipements et services/ }).click();
  await shell.getByLabel("Code de l’équipement").fill("001");
  await shell.getByRole("button", { name: "Consulter l’offre" }).click();
  await shell.getByText("primaire").waitFor();
  assert.equal(params.methode, "offre");
  assert.equal(await shell.getByText("Non documenté", { exact: true }).count(), 2);
  console.log("Chromium", browser.version(), "familles 07/08 et services HTTP de recette : OK");
} finally { await browser.close(); }
