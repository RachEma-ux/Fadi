// Parcours J1 dans le shell Studio 05, avec les lectures HTTP de recette.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { listeFamilles } from "./lib-sections-pliees.mjs";

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await browser.newPage({ serviceWorkers: "block" });
  const requetes = [];
  page.on("request", req => requetes.push({ chemin: new URL(req.url()).pathname, methode: req.method() }));

  await page.route("**/auth/me", r => r.fulfill({
    json: { id: "recette-j1", email: "j1@example.invalid", displayName: "Studio", emailVerified: true },
  }));
  await page.route("**/notifications", r => r.fulfill({ json: { seenAt: null, items: [] } }));

  const parcelle = {
    vertices: [[1_000_000, 2_000_000], [1_000_020, 2_000_000], [1_000_000, 2_000_020]],
    vertexIds: [], crs: "EPSG:26191", units: "m", officialArea: 180,
    parcelNumber: "P-RECETTE", commune: "Commune de recette", sourceFile: "plan-fixture",
  };
  const position = { longitude: 1, latitude: 2, source: "Conversion de recette", hypothese: false };
  const observations = {
    frontContext: "enclosed", backContext: "vegetation", source: "Carnet de recette",
    observedAt: "2026-01-02", note: "Talus observé depuis le chemin.",
  };
  const natifs = new Map([
    ["site-qualifie", { id: "site-qualifie", revision: 4, parcelle, position, observations }],
    ["site-crs-inconnu", {
      id: "site-crs-inconnu", revision: 7, parcelle: { ...parcelle, crs: "EPSG:999999" },
      position: { ...position, source: "Point déclaré de recette", hypothese: true },
      observations: { ...observations, source: "Carnet sans date", observedAt: null, note: "" },
    }],
    ["site-modifie", { id: "site-modifie", revision: 5, parcelle, position, observations }],
  ]);
  await page.route("**/sites/api/sites", r => r.fulfill({ json: { sites: [
    { id: "site-qualifie", nom: "Site mesurable", revision: 4 },
    { id: "site-crs-inconnu", nom: "Site au CRS inconnu", revision: 7 },
    { id: "site-refuse", nom: "Site révoqué", revision: 1 },
    { id: "site-modifie", nom: "Site modifié", revision: 4 },
  ] } }));
  await page.route("**/sites/api/sites/*", r => {
    const courant = natifs.get(new URL(r.request().url()).pathname.split("/").at(-1));
    return r.fulfill(courant ? { json: courant } : { status: 404, json: { error: "not_found" } });
  });

  const ext = [[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]];
  const trou = [[1, 1], [1, 2], [2, 2], [2, 1], [1, 1]];
  const ile = [[6, 0], [7, 0], [7, 1], [6, 1], [6, 0]];
  const zone = {
    id: "zone-recette", nom: "Zone à deux polygones", revision: 8, nature: "zone", etat: "active",
    crs: "EPSG:4326", provenance: "dessin", provenanceDetail: "Zone dessinée pour la recette",
    geometrie: { type: "MultiPolygon", coordinates: [[ext, trou], [ile]] }, aireM2: 123,
    avertissement: "Zone indicative de recette.",
  };
  await page.route("**/geodata/api/zones", r => r.fulfill({ json: { zones: [zone] } }));

  const version = { versionId: "mnt-v1", empreinte: "a".repeat(64) };
  await page.route("**/geodata/api/terrain/jeux", r => r.fulfill({ json: { jeux: [{ ...version, pas: { metres: 10 } }] } }));
  let refuserProfil = false;
  await page.route("**/geodata/api/terrain/profil", r => {
    assert.equal(r.request().method(), "POST");
    assert.deepEqual(r.request().postDataJSON(), { ligne: [[2, 45], [2.001, 45]], pas: 10, produit: "MNT", ...version });
    if (refuserProfil) return r.fulfill({ status: 403, json: { error: "usage_refuse" } });
    const points = [
        { chainage: 0, lon: 2, lat: 45, altitude: 0, source: "mnt-v1", interpolee: false },
        { chainage: 10, lon: 2.0003, lat: 45, altitude: 1, source: "mnt-v1", interpolee: true },
        { chainage: 20, lon: 2.0006, lat: 45, altitude: null, source: null, interpolee: false },
        { chainage: 30, lon: 2.001, lat: 45, altitude: 3, source: "mnt-v1", interpolee: false },
      ];
    return r.fulfill({ json: {
      points, recu: { ...version, droits: { consultation: "autorise", calcul: "autorise" },
        echantillons: points.filter(p => p.altitude !== null) },
      sources: [{ versionId: "mnt-v1", titre: "MNT synthétique", produit: "MNT", attribution: "Source de recette", pas: { metres: 10 },
        referenceVerticale: { statut: "declaree", code: "D1", libelle: "Datum de recette", origine: "documentation", source: "Recette" } }],
      transitions: [{ chainage: 20, de: "mnt-v1", vers: null }, { chainage: 30, de: null, vers: "mnt-v1" }],
      lacunes: [{ debut: 20, fin: 20 }],
      referencesEcartees: ["Autre datum de recette"],
      chainage: "mètres, projection transverse de Mercator locale (WGS 84) centrée sur le premier sommet",
    } });
  });

  await page.goto((process.env.BASE_URL ?? "http://localhost:3001") + "/studio/analyse-sites?onglet=analyser");
  const studio = page.locator(".analyse-sites");
  const ouvrir = async (nom) => (await listeFamilles(studio)).getByRole("button", { name: nom }).click();
  const valeur = (racine, nom) => racine.locator("dt").filter({ hasText: new RegExp("^" + nom + "$") })
    .locator("xpath=following-sibling::dd[1]");
  const siteSelecteur = studio.getByRole("combobox", { name: "Site", exact: true });
  const choisirSite = (nom) => siteSelecteur.selectOption({ label: nom });

  await ouvrir(/Parcelles et repères/);
  const sortieParcelle = studio.locator('article[aria-label="Parcelle juridique"]');
  await choisirSite("Site mesurable / 4");
  await sortieParcelle.getByText("Site mesurable", { exact: true }).waitFor();
  assert.equal(await valeur(sortieParcelle, "Surface de référence \\(m²\\)").textContent(), "180");
  assert.equal(await valeur(sortieParcelle, "Surface plane mesurée \\(m²\\)").textContent(), "200");
  await choisirSite("Site au CRS inconnu / 7");
  await sortieParcelle.getByText("EPSG:999999", { exact: true }).waitFor();
  assert.equal(await valeur(sortieParcelle, "Surface de référence \\(m²\\)").textContent(), "180");
  assert.equal(await valeur(sortieParcelle, "Surface plane mesurée \\(m²\\)").textContent(), "Non évalué");
  await sortieParcelle.getByText("Repère non qualifié.", { exact: true }).waitFor();

  for (const role of ["Zone d’étude", "Contexte", "Zone de comparaison"]) {
    const sortie = studio.locator(`article[aria-label="${role}"]`);
    await studio.getByRole("combobox", { name: role, exact: true }).selectOption({ label: "Zone à deux polygones / 8" });
    assert.equal(await valeur(sortie, "Surface ellipsoïdale \\(m²\\)").textContent(), "123");
    await sortie.locator("summary").click();
    assert.equal(await valeur(sortie, "Polygones").textContent(), "2");
    assert.equal(await valeur(sortie, "Trous").textContent(), "1");
    assert.deepEqual(JSON.parse(await sortie.locator("pre").textContent()), zone.geometrie.coordinates);
  }
  for (const cible of ["Site révoqué / 1", "Site modifié / 4"]) {
    await choisirSite(cible);
    await sortieParcelle.getByRole("alert").filter({ hasText: /^Site indisponible\.$/ }).waitFor();
    assert.equal(await valeur(sortieParcelle, "Surface plane mesurée \\(m²\\)").count(), 0);
  }

  await ouvrir(/Morphologie bâtie/);
  await choisirSite("Site mesurable / 4");
  await studio.getByText("Talus observé depuis le chemin.", { exact: true }).waitFor();
  await studio.getByText("Carnet de recette", { exact: true }).waitFor();
  await studio.getByText("2026-01-02", { exact: true }).waitFor();
  assert.equal(await valeur(studio, "Hauteurs").textContent(), "Non évalué");
  assert.equal(await valeur(studio, "Volumes").textContent(), "Non évalué");
  await ouvrir(/Usages et paysage/);
  await studio.getByText("Carnet de recette", { exact: true }).waitFor();
  assert.equal(await valeur(studio, "Répartition des usages").textContent(), "Non évalué");
  await choisirSite("Site au CRS inconnu / 7");
  await studio.getByText("Site au CRS inconnu", { exact: true }).waitFor();
  assert.equal(await studio.getByText("Carnet de recette", { exact: true }).count(), 0);
  await studio.getByText("Carnet sans date", { exact: true }).waitFor();
  assert.equal(await valeur(studio, "Date").textContent(), "Non renseignée");

  await ouvrir(/Terrain et coupes/);
  await studio.getByLabel("Longitude de départ", { exact: true }).fill("2");
  await studio.getByLabel("Latitude de départ", { exact: true }).fill("45");
  await studio.getByLabel("Longitude d’arrivée", { exact: true }).fill("2.001");
  await studio.getByLabel("Latitude d’arrivée", { exact: true }).fill("45");
  await studio.getByLabel("Pas du profil (m)", { exact: true }).fill("10");
  await studio.getByRole("button", { name: "Lire le profil", exact: true }).click();
  const lignes = studio.getByRole("table").locator("tbody tr");
  await lignes.nth(3).waitFor();
  assert.equal((await lignes.nth(0).locator("td").nth(1).textContent()).trim(), "0");
  assert.equal(await lignes.nth(1).locator("td").nth(2).textContent(), "10.00");
  await lignes.nth(1).getByText("Interpolée", { exact: true }).waitFor();
  assert.equal((await lignes.nth(2).locator("td").nth(1).textContent()).trim(), "NoData");
  assert.equal(await lignes.nth(3).locator("td").nth(2).textContent(), "Non évalué");
  await studio.getByText("Autre datum de recette", { exact: true }).waitFor();
  await studio.getByText("Source de recette", { exact: true }).waitFor();
  assert.ok((await lignes.nth(0).locator("td").nth(3).textContent()).includes("Datum de recette"));
  assert.equal(await lignes.nth(0).locator("td").nth(4).textContent(), "mnt-v1");
  // Une coordonnée changée retire le profil ; un tracé refusé n'en laisse aucun, et rien ne part.
  const profils = () => requetes.filter(({ chemin }) => chemin === "/geodata/api/terrain/profil").length;
  const lus = profils();
  await studio.getByLabel("Longitude d’arrivée", { exact: true }).fill("2");
  await studio.getByRole("table").waitFor({ state: "detached" });
  await studio.getByRole("button", { name: "Lire le profil", exact: true }).click();
  await studio.getByRole("alert").filter({ hasText: /^Transect ou pas invalide\.$/ }).waitFor();
  assert.equal(await studio.getByRole("table").count(), 0);
  assert.equal(profils(), lus);
  await studio.getByLabel("Longitude d’arrivée", { exact: true }).fill("2.001");
  refuserProfil = true;
  await studio.getByRole("button", { name: "Lire le profil", exact: true }).click();
  await studio.getByRole("alert").filter({ hasText: /^Profil indisponible\.$/ }).waitFor();
  assert.equal(await studio.getByLabel("Longitude d’arrivée", { exact: true }).inputValue(), "2.001");
  assert.equal(await studio.getByRole("table").count(), 0);

  // Les familles 14 à 16 conduisent à l'onglet qui fait leur travail, sans rien calculer ici.
  const renvoi = studio.locator("[data-analyser-renvoi]");
  for (const [famille, liens] of [
    [/Implantation et Harmonie/, { "Ouvrir Comparer": "comparer" }],
    [/Scénarios et comparaison/, { "Ouvrir Comparer": "comparer" }],
    [/Synthèse et rapport/, { "Ouvrir Présenter": "presenter", "Ouvrir Livrer": "livrer" }],
  ]) {
    await ouvrir(famille);
    for (const [nom, onglet] of Object.entries(liens)) {
      assert.equal(await renvoi.getByRole("link", { name: nom, exact: true }).getAttribute("href"), "/studio/analyse-sites?onglet=" + onglet);
    }
    assert.equal(await renvoi.getByRole("link").count(), Object.keys(liens).length);
  }
  assert.ok(!requetes.some(({ chemin }) => /^\/projects(?:\/|$)|^\/studio05\/api\/studies(?:\/|$)/.test(chemin)));
  assert.deepEqual(requetes.filter(({ chemin, methode }) =>
    /^\/(?:sites|geodata|studio05)\/api\//.test(chemin) && methode !== "GET" && methode !== "HEAD"
  ), [
    // La zone du profil part dans le corps d'un POST, jamais dans l'adresse.
    { chemin: "/geodata/api/terrain/jeux", methode: "POST" },
    { chemin: "/geodata/api/terrain/profil", methode: "POST" },
    { chemin: "/geodata/api/terrain/jeux", methode: "POST" },
    { chemin: "/geodata/api/terrain/profil", methode: "POST" },
  ]);
  console.log("Studio 05 L04a : lectures Sites et Zones, surfaces, provenance et profil natif vérifiés dans Chromium.");
} finally {
  await browser.close();
}
