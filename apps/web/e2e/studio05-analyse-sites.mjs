// Parcours dans la véritable enveloppe React, avec services HTTP de recette isolés.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chromium } from "playwright";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  const page = await browser.newPage({ hasTouch: true });
  const projets = [];
  page.on("request", (r) => {
    if (
      r.resourceType() === "fetch" &&
      /^\/projects\//.test(new URL(r.url()).pathname)
    )
      projets.push(r.url());
  });
  await page.route("**/auth/me", (r) =>
    r.fulfill({
      json: {
        id: "recette-05",
        email: "studio@example.invalid",
        displayName: "Studio",
        emailVerified: true,
      },
    }),
  );
  await page.route("**/projects", (r) => r.fulfill({ json: [] }));
  await page.route("**/geodata/api/territoires", (r) =>
    r.fulfill({
      json: { pays: [{ code: "XX", nom: "Territoire de recette" }] },
    }),
  );
  await page.route("**/geodata/api/territoires/XX/unites", (r) =>
    r.fulfill({ json: { unites: [] } }),
  );
  await page.route("**/geodata/api/registre-sources", (r) =>
    r.fulfill({ json: { registre: null } }),
  );
  const catalogueRecette = {
      reference: { catalogue: { id: "recette", revision: "1" }, attribution: "Attribution de recette" },
      pays: [{ id: "XX", nom: "Pays de recette" }],
      fournisseurs: [{ id: "f1", nom: "Producteur de recette" }],
      notices: [{ id: "n1", paysId: "XX", fournisseurId: "f1", categories: ["bld", "geo"],
        anneeDeclaree: 2024, derive: true, licenceDeclaree: null, lien: "https://example.invalid/recette" }],
  };
  await page.route("**/studio05/api/catalogues/actif", r => r.fulfill({ json: { catalogue: catalogueRecette } }));
  await page.route("**/studio05/api/catalogues/recette/versions/1", r => r.fulfill({ json: catalogueRecette }));
  let scenario = null;
  await page.route("**/studio05/api/scenario-sources/00", r => r.fulfill({json:{sources:[{id:"site-test",nom:"Planche d’essai",revision:"5"}]}}));
  await page.route("**/studio05/api/scenario-sources/00/site-test", r => r.fulfill({json:{revision:"5",objets:["e1"]}}));
  await page.route("**/studio05/api/studies/1/scenarios", r => {
    if (r.request().method() === "GET") return r.fulfill({json:{scenarios:scenario ? [scenario] : []}});
    assert.deepEqual(r.request().postDataJSON(),{revisionEtude:1,producteur:"00",sourceId:"site-test",revisionSource:"5",objetId:"e1"});
    scenario = {id:"1",revision_etude:1,producteur:"00",source_id:"site-test",revision_source:"5",objet_id:"e1"};
    return r.fulfill({status:201,json:{id:"1"}});
  });
  let dossier = null;
  await page.route("**/studio05/api/studies", r => {
    if (r.request().method() === "GET") return r.fulfill({ json: { studies: dossier ? [{ id: "1", revision: 1, nom: dossier.cadre.nom }] : [] } });
    dossier = r.request().postDataJSON().configuration;
    return r.fulfill({ status: 201, json: { id: "1", revision: 1 } });
  });
  await page.route("**/studio05/api/studies/1", r => r.request().method() === "PUT"
    ? r.fulfill({status: 409, json: { error: "revision_conflict", revision: 2 }})
    : r.fulfill({json: { id: "1", revision: 1, configuration: dossier }}));
  const sections = { contexte: true, sources: true, recit: true };
  let rapportRelu;
  await page.route("**/studio05/api/transmissions", route => route.fulfill({ json: { envois: [] } }));
  await page.route("**/studio05/api/rapports/apercu", route => {
    const { etude, revision, options } = route.request().postDataJSON();
    if (!dossier || etude !== "1" || revision !== 1) return route.fulfill({ status: 404, json: {} });
    assert.deepEqual(options, sections);
    const rapport = {
      titre: dossier.cadre.nom, auteur: "recette-05", revision,
      contexte: [dossier.cadre.territoire], sources: [],
      recit: dossier.recit.map(carte => [carte.titre, carte.mode, carte.vue].join(" · ")),
      limites: ["Aucun résultat analytique versionné n’est joint à ce rapport."],
    };
    rapportRelu = { rapport, empreinte: createHash("sha256").update(JSON.stringify(rapport)).digest("hex") };
    return route.fulfill({ json: rapportRelu });
  });
  await page.route("**/studio05/api/publications", route => {
    assert.ok(rapportRelu);
    assert.deepEqual(route.request().postDataJSON(), { etude: "1", revision: 1, options: sections, revue: rapportRelu.empreinte });
    return route.fulfill({ json: { id: "publication-1", empreinte: rapportRelu.empreinte } });
  });
  const direct = await browser.newPage();
  const lecturesProjet = [];
  await direct.route("**/auth/me", (r) => r.fulfill({
    json: { id: "recette-05", email: "studio@example.invalid", displayName: "Studio", emailVerified: true },
  }));
  await direct.route(/\/projects(?:[/?]|$)/, (r) => {
    lecturesProjet.push(new URL(r.request().url()).pathname);
    return r.fulfill({ json: [] });
  });
  await direct.goto((process.env.BASE_URL ?? "http://localhost:3001") + "/studio/analyse-sites?onglet=cadrer");
  await direct.locator(".analyse-sites").getByLabel("Nom de l’étude").waitFor();
  assert.deepEqual(lecturesProjet, [], "Une ouverture directe doit rester indépendante du projet.");
  await direct.close();

  await page.goto(
    (process.env.BASE_URL ?? "http://localhost:3001") + "/studio/console",
  );
  await page.locator('[data-studio-console-carte="analyse-sites"]').click();
  const module = page.locator(".analyse-sites");
  await module.getByRole("button", { name: "Territoire de recette" }).click();
  await module.getByLabel("Pays du catalogue").selectOption("XX");
  await module.getByRole("button", { name: "Geography" }).click();
  await module.getByText("Producteur de recette · Pays de recette").click();
  await module.getByRole("link", { name: "Consulter la source" }).waitFor();
  assert.equal(await module.getByText("Dérivé", { exact: true }).isVisible(), true);
  await module.getByRole("button", { name: "Environment" }).click();
  await module.getByText("Aucune notice pour cette sélection.").waitFor();
  await module.getByRole("button", { name: "Buildings" }).click();
  assert.equal(await module.getByLabel("Pays du catalogue").inputValue(), "XX");
  await module.getByText("Producteur de recette · Pays de recette").waitFor();
  const tabs = module.getByRole("navigation");
  const tabLinks = tabs.getByRole("link");
  await tabLinks.nth(1).focus();
  for (const [key, index] of [["Home", 0], ["ArrowLeft", 6], ["ArrowRight", 0], ["End", 6]]) {
    await page.keyboard.press(key);
    await page.waitForFunction(i => document.querySelectorAll(".analyse-sites nav a")[i]?.getAttribute("aria-current") === "page", index);
    assert.ok(await tabLinks.nth(index).evaluate(el => document.activeElement === el));
  }
  await tabs.getByRole("link", { name: /Cadrer/ }).click();
  assert.equal(
    await module.getByLabel("Territoire", { exact: true }).inputValue(),
    "Territoire de recette",
  );
  await module.getByLabel("Nom de l’étude").fill("Projet de recette");
  await module.getByRole("button", { name: "Enregistrer le cadrage" }).click();
  await tabs.getByRole("link", { name: /Données/ }).click();
  await module
    .getByText("Aucune source disponible dans le registre.")
    .waitFor();
  await tabs.getByRole("link", { name: /Analyser/ }).click();
  await module
    .getByRole("heading", { name: "Trajectoires solaires" })
    .waitFor();
  await tabs.getByRole("link", { name: /Comparer/ }).click();
  await module.getByText("Total : 100 points").waitFor();
  assert.equal(await module.getByLabel("Comparaison des variantes").getByRole("combobox", {name:"Périmètre"}).count(), 3);
  assert.ok(await module.getByRole("button", {name:"Comparer les mesures"}).isDisabled());
  await tabs.getByRole("link", { name: /Présenter/ }).click();
  await module.getByRole("button", { name: "Ajouter la vue au récit" }).click();
  await tabs.getByRole("link", { name: /Livrer/ }).click();
  await module.getByRole("heading", { name: "Publication et transmission" }).waitFor();
  await module.locator(".as-apercu-brouillon").getByRole("heading", {name: "Projet de recette"}).waitFor();
  assert.equal(await module.locator(".as-apercu-publication").count(), 0, "Le rapport exige une révision enregistrée.");
  for (const [width, height, canvasHeight] of [
    [1920, 1080, 600],
    [1440, 1000, 560],
    [1024, 768, 520],
    [768, 1024, 440],
    [390, 844, 365],
    [360, 800, 365],
  ]) {
    await page.setViewportSize({ width, height });
    await tabs.getByRole("link", { name: /Globe-Map/ }).click();
    const canvas = await module.locator("canvas").boundingBox();
    assert.equal(canvas.height, canvasHeight);
    // Repères CSS de la maquette gelée (coordonnées du document).
    const reference = { 1920: [277, 470.3, 801.5], 390: [17, 480.3, 356], 360: [17, 513.2, 326] }[width];
    if (reference) {
      const y = canvas.y + await page.evaluate(() => window.scrollY);
      for (const [i, value] of [canvas.x, y, canvas.width].entries()) {
        assert.ok(Math.abs(value - reference[i]) <= 1, `Globe ${width}px : ${value} attendu à 1px de ${reference[i]}`);
      }
    }
    await tabs.getByRole("link", { name: /Analyser/ }).click();
    await module.locator(".as-analysis h1").waitFor();
    const toggle = module.getByRole("button", { name: "Familles d’analyse" });
    const list = module.locator("#as-liste-familles");
    if (width > 820) {
      assert.equal(await toggle.isVisible(), false);
      assert.equal(await list.getByRole("button").count(), 16);
      continue;
    }
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    assert.equal(await list.isVisible(), false);
    if (width <= 390) {
      for (const target of [
        module.locator("h1"),
        module.locator(".as-analysis article"),
      ]) {
        const box = await target.boundingBox();
        assert.ok(
          box && box.y >= 0 && box.y + box.height <= height,
          "Scène et titre visibles dès l’ouverture",
        );
      }
    }
    await toggle.tap();
    await list.waitFor();
    assert.equal(await list.getByRole("button").count(), 16);
    await list.getByRole("button").last().tap();
    assert.equal(await module.locator("h1").innerText(), "Synthèse et rapport");
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    assert.ok(await toggle.evaluate((el) => el === document.activeElement));
    await page.keyboard.press("Space");
    await page.keyboard.press("Tab");
    assert.ok(
      await list
        .getByRole("button")
        .first()
        .evaluate((el) => el === document.activeElement),
    );
    await page.keyboard.press("Enter");
    assert.equal(await module.locator("h1").innerText(), "Sources et qualité");
    await toggle.press("Enter");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Escape");
    assert.equal(await list.isVisible(), false);
    assert.ok(await toggle.evaluate((el) => el === document.activeElement));
  }
  await module.locator(".as-persistance summary").click();
  await module.getByRole("button", { name: "Enregistrer sur le compte" }).click();
  await module.getByText("Enregistré sur le compte", {exact: true}).waitFor();
  const scenarios = module.getByRole("group",{name:"Scénarios de site"});
  await scenarios.getByRole("combobox",{name:/^Source/}).selectOption("site-test");
  await scenarios.getByLabel("Segment physique").selectOption("e1");
  assert.equal(scenario,null);
  await scenarios.getByRole("button",{name:/Rattacher le segment/}).click();
  await scenarios.getByText("Étude r1 · 00 · site-test · 5 · e1").waitFor();
  assert.equal(dossier.cadre.nom, "Projet de recette");
  assert.equal(dossier.globe.pays, "XX");
  assert.deepEqual(dossier.globe.catalogue, {id:"recette",revision:"1"});
  await tabs.getByRole("link", { name: /Livrer/ }).click();
  await module.getByLabel("Révision à relire").selectOption("1");
  const rapport = module.locator(".as-apercu-publication");
  await rapport.getByRole("heading", { name: "Projet de recette" }).waitFor();
  await rapport.getByText("recette-05 · r1").waitFor();
  await rapport.getByText("Territoire de recette").waitFor();
  await rapport.getByText(/Trajectoires solaires/).waitFor();
  await rapport.getByText("Aucun résultat analytique versionné n’est joint à ce rapport.").waitFor();
  await module.getByRole("button", { name: "Publier la révision relue" }).click();
  const publication = module.getByRole("link", { name: "Télécharger le rapport HTML" });
  await publication.waitFor();
  assert.equal(await publication.getAttribute("href"), "/studio05/api/publications/publication-1/rapport.html");
  await page.reload();
  await module.locator(".as-persistance summary").click();
  await module.getByLabel("Étude enregistrée").selectOption("1");
  await module.getByRole("button", {name:"Remplacer le brouillon par la version enregistrée"}).click();
  await tabs.getByRole("link", { name: /Cadrer/ }).click();
  assert.equal(await module.getByLabel("Nom de l’étude").inputValue(), "Projet de recette");
  await module.getByLabel("Nom de l’étude").fill("Conserver ma saisie");
  await module.getByRole("button", {name:"Enregistrer sur le compte"}).click();
  await module.getByText("Une autre révision existe. Votre saisie est conservée.").waitFor();
  assert.equal(await module.getByLabel("Nom de l’étude").inputValue(), "Conserver ma saisie");
  assert.deepEqual(projets, []);
  console.log(
    "Studio 05 : Console, sept onglets, cadrage, récit et dossier vérifiés.",
  );
} finally {
  await browser.close();
}
