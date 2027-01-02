// Parcours dans la véritable enveloppe React, avec services HTTP de recette isolés.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { interceptionStable } from "./lib-interception-stable.mjs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright";
import { changerModeEtVue, changerPalette } from "./lib-studio05-presentation.mjs";
import { listeFamilles, ouvrirAuPassage, ouvrirSection } from "./lib-sections-pliees.mjs";
const OUT = process.env.OUT ?? "";
/** Modèle Studio 05 du dépôt : les comparaisons simulées sont évaluées par lui, sans copie de ses règles. */
const chargerModele = async () => {
  const { outputFiles: [sortie] } = await build({
    entryPoints: [fileURLToPath(new URL("../../../packages/domain-model/src/index.ts", import.meta.url))],
    bundle: true, format: "esm", platform: "node", target: "es2022", write: false, logLevel: "silent",
  });
  return import("data:text/javascript;base64," + Buffer.from(sortie.text).toString("base64"));
};
const browser = interceptionStable(await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
}));
try {
  const page = await browser.newPage({ hasTouch: true });
  const projets = [];
  const calculsPresentation = [];
  // PRJ-286 : morceaux de l'application réellement demandés, par nom de partie.
  const parties = [];
  const partieLue = (nom) => parties.some((chemin) => chemin.includes("/" + nom));
  page.on("request", (r) => {
    const chemin = new URL(r.url()).pathname;
    if (/\.(?:js|css|tsx)$/.test(chemin)) parties.push(chemin);
    if (
      r.resourceType() === "fetch" &&
      /^\/projects\//.test(chemin)
    )
      projets.push(r.url());
    if (r.method() === "POST" && (/^\/geodata\/api\/(?:analyses|ratios-spatiaux|terrain\/profil)$/.test(chemin) ||
      /\/compute(?:\/|$)/.test(chemin))) calculsPresentation.push(chemin);
  });
  // Services de recette communs : toute requête d'API non servie ici recevrait un 401 du serveur réel,
  // qui met fin à la session (retour à la connexion). Les notifications de la barre sont donc servies vides.
  // ASP-L11 : le panneau Études lit les reçus de scénarios de l'étude enregistrée. Aucun ici ; `studio05-scenarios.mjs` les couvre.
  const sansScenario = async (route) => {
    const requete = route.request();
    // STU-674 : l'impression relit d'abord les références du récit ; aucune ici.
    if (requete.method() === "POST" && /\/relecture-impression\/\d+$/.test(new URL(requete.url()).pathname)) {
      await route.fulfill({ json: { relueLe: "2026-12-25T10:00:00.000Z", cartes: 0, perimees: [] } });
      return true;
    }
    if (requete.method() !== "GET" || !/^\/studio05\/api\/studies\/[^/]+\/scenarios$/.test(new URL(requete.url()).pathname)) return false;
    await route.fulfill({ json: { scenarios: [] } });
    return true;
  };
  const servicesDeRecette = async (p) => {
    // Sections pliées de Cadrer et Données (règle du 22.12.2026) : la recette y agit, elle les ouvre à leur apparition.
    await ouvrirAuPassage(p, "details[data-cadrer-section], details[data-donnees-section]");
    // ASP-L11 : le panneau Études liste aussi les sources de scénarios (Sandbox, Dessin) ; aucune ici.
    await p.route((url) => url.pathname.startsWith("/studio05/api/scenarios/sources/"), (r) => r.fulfill({ json: { sources: [] } }));
    await p.route("**/auth/me", (r) =>
      r.fulfill({
        json: {
          id: "recette-05",
          email: "studio@example.invalid",
          displayName: "Studio",
          emailVerified: true,
        },
      }),
    );
    await p.route("**/geodata/api/territoires", (r) =>
      r.fulfill({
        json: { pays: [{ code: "XX", nom: "Territoire de recette" }] },
      }),
    );
    await p.route("**/geodata/api/territoires/XX/unites", (r) =>
      r.fulfill({ json: { unites: [] } }),
    );
    await p.route("**/geodata/api/registre-sources", (r) =>
      r.fulfill({ json: { registre: null } }),
    );
    await p.route((url) => url.pathname === "/geodata/api/catalogue", (r) =>
      r.fulfill({ json: { couches: [], suivant: null } }),
    );
    const catalogueRecette = {
      reference: { catalogue: { id: "recette", revision: "1" }, dateInstantane: "2024-01-01", geometrieAffichage: null, attribution: "Attribution de recette" },
      pays: [{ id: "XX", nom: "Pays de recette" }],
      fournisseurs: [{ id: "f1", nom: "Producteur de recette" }],
      notices: [{ id: "n1", paysId: "XX", fournisseurId: "f1", categories: ["bld", "geo"],
        anneeDeclaree: 2024, derive: true, licenceDeclaree: null, lien: "https://example.invalid/recette" }],
    };
    await p.route("**/studio05/api/catalogues/actif", r => r.fulfill({ json: { catalogue: catalogueRecette } }));
    // Un choix dans le catalogue l'épingle dans l'étude, qui relit ensuite cette version.
    await p.route("**/studio05/api/catalogues/recette/versions/1", r => r.fulfill({ json: catalogueRecette }));
    await p.route((url) => url.pathname === "/studio05/api/studies", (r) => {
      if (r.request().method() !== "GET") return r.fulfill({ status: 405, json: { error: "method_not_allowed" } });
      return r.fulfill({ json: { studies: [] } });
    });
    await p.route("**/notifications", (r) => r.fulfill({ json: { seenAt: null, items: [] } }));
    // Familles 01 à 04 (L04a) : lectures Sites et Zones servies vides, sinon le 401 du vrai serveur ferme la session.
    await p.route((url) => url.pathname === "/sites/api/sites", (r) => r.fulfill({ json: { sites: [] } }));
    await p.route((url) => url.pathname === "/geodata/api/zones", (r) => r.fulfill({ json: { zones: [] } }));
    // T12-5 : Données lit les jeux de contexte GeoData ; servis vides pour la même raison.
    await p.route((url) => url.pathname === "/geodata/api/contexte/jeux", (r) => r.fulfill({ json: { jeux: [] } }));
    // Aucune méthode de mesure n'est admise tant qu'une décision écrite ne l'ajoute pas au serveur.
    await p.route((url) => url.pathname === "/studio05/api/methodes-comparaison", (r) => r.fulfill({ json: { methodes: [] } }));
    await p.route((url) => /^\/studio05\/api\/scenarios\/sources\/0[01]$/.test(url.pathname), (r) => r.fulfill({ json: { sources: [] } }));
  };
  await servicesDeRecette(page);
  await page.route("**/projects", (r) => r.fulfill({ json: [] }));
  const palettesRecette = [];
  const actionsPalettes = [];
  await page.route((url) => url.pathname === "/geodata/api/colorgram/palettes", async r => {
    const methode = r.request().method();
    actionsPalettes.push(methode);
    if (methode === "GET") return r.fulfill({ json: { palettes: palettesRecette, limite: 200 } });
    assert.equal(methode, "POST");
    const creee = { id: "palette-recette", revision: 1, ...r.request().postDataJSON() };
    palettesRecette.push(creee);
    return r.fulfill({ status: 201, json: creee });
  });
  const direct = await browser.newPage();
  const lecturesProjet = [];
  await servicesDeRecette(direct);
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
  await module.getByRole("button", { name: "Géographie" }).click();
  await module.getByText("Producteur de recette · Pays de recette").click();
  await module.getByRole("link", { name: "Consulter la source" }).waitFor();
  assert.equal(await module.getByText("Dérivé", { exact: true }).isVisible(), true);
  await module.getByRole("button", { name: "Environnement" }).click();
  await module.getByText("Aucune notice pour cette sélection.").waitFor();
  await module.getByRole("button", { name: "Bâtiments", exact: true }).click();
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
  // Choisir sur le globe n'écrit rien dans Cadrer : seul « Reprendre dans Cadrer » y porte le territoire.
  await tabs.getByRole("link", { name: /Cadrer/ }).click();
  const territoire = module.getByLabel("Territoire", { exact: true });
  assert.equal(await territoire.inputValue(), "");
  await territoire.fill("Territoire écrit");
  await tabLinks.nth(0).click();
  await module.locator("[data-globe-choix]").getByText("Territoire écrit", { exact: true }).waitFor();
  await module.getByRole("button", { name: "Reprendre dans Cadrer", exact: true }).click();
  await module.getByRole("status").filter({ hasText: /^Territoire repris du globe\. Enregistrez le cadrage pour le garder\.$/ }).waitFor();
  assert.equal(await territoire.inputValue(), "Territoire de recette");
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
  // PRJ-286 : chaque onglet se charge à son ouverture ; le dessin de diagramme attend une vue.
  for (const nom of ["ComparerEtude", "PresenterEtude", "DiagrammeEtude"]) assert.equal(partieLue(nom), false, nom);
  await tabs.getByRole("link", { name: /Comparer/ }).click();
  const comparer = module.getByTestId("studio05-comparer");
  await comparer.getByRole("region", { name: "Les preuves avant le classement", exact: true }).waitFor();
  await comparer.locator("summary").filter({ hasText: /^Les preuves avant le classement/ }).click();
  await comparer.locator("#preuves-comparaison").getByText("Aucun critère de comparaison déclaré.", { exact: true }).first().waitFor();
  assert.equal(await comparer.locator("input, select, textarea").count(), 0);
  await tabs.getByRole("link", { name: /Présenter/ }).click();
  const presenter = module.getByRole("tablist", { name: "Présenter", exact: true });
  await presenter.waitFor();
  assert.equal(partieLue("PresenterEtude"), true);
  assert.equal(partieLue("DiagrammeEtude"), false);
  const panneauModes = module.getByRole("tabpanel", { name: "Modes", exact: true });
  // Représentation est pliée par défaut ; son résumé dit l'état (règle du 22.12.2026), le corps se lit une fois ouvert.
  const representationModes = panneauModes.locator('details[data-presenter-section="representation"]');
  assert.equal(await representationModes.locator(":scope > summary .as-section-ligne").innerText(), "Aucun résultat disponible pour cette étude.");
  assert.equal(await representationModes.evaluate((d) => d.open), false);
  await ouvrirSection(representationModes);
  await representationModes.locator(".as-section-corps").getByText("Aucun résultat disponible pour cette étude.", { exact: true }).waitFor();
  const texteLegendeNonQualifiee = "Légende analytique non qualifiée";
  await panneauModes.getByText(texteLegendeNonQualifiee, { exact: true }).waitFor();
  assert.equal(await panneauModes.locator("li").count(), 10);
  assert.equal(await panneauModes.getByRole("button").first().isDisabled(), true);
  assert.deepEqual(actionsPalettes, []);
  const modes = presenter.getByRole("tab", { name: "Modes", exact: true });
  await modes.focus();
  await page.keyboard.press("ArrowRight");
  const panneauVues = module.getByRole("tabpanel", { name: "Vues", exact: true });
  // GDE-L12b : sans zone d'étude retenue, Vues renvoie à Cadrer ; aucune vue ni diagramme n'est proposé, et la
  // légende analytique n'est pas annoncée sans diagramme (maquette v2 visée le 22.12.2026).
  const representationVues = panneauVues.locator('details[data-presenter-section="representation"]');
  await representationVues.locator(":scope > summary .as-section-ligne").getByText("Retenez une zone dans Cadrer pour choisir un diagramme.", { exact: true }).waitFor();
  assert.equal(await representationVues.evaluate((d) => d.open), false);
  await representationVues.evaluate((d) => { d.open = true; });
  await representationVues.locator(".as-section-corps").getByText("Retenez une zone dans Cadrer pour choisir un diagramme.", { exact: true }).waitFor();
  assert.equal(await panneauVues.getByRole("link", { name: "Aller à Cadrer", exact: true }).getAttribute("href"), "/studio/analyse-sites?onglet=cadrer");
  assert.equal(await panneauVues.getByText(texteLegendeNonQualifiee, { exact: true }).count(), 0);
  assert.equal(await panneauVues.locator("select").count(), 0);
  assert.equal(await panneauVues.locator("ul.as-presenter-options > li").count(), 9);
  assert.equal(await panneauVues.locator("ul.as-presenter-options button:not([disabled])").count(), 0);
  // Mode et vue souhaités : section pliée par défaut, valeurs en résumé.
  const preferencesVues = panneauVues.locator('details[data-presenter-pli="preferences"]');
  assert.equal(await preferencesVues.getAttribute("open"), null);
  await preferencesVues.locator("summary").getByText("Mode et vue souhaités", { exact: true }).waitFor();
  assert.equal(await presenter.getByRole("tab", { name: "Vues", exact: true }).evaluate(el => document.activeElement === el), true);

  await presenter.getByRole("tab", { name: "Colorgram", exact: true }).click();
  const colorgram = module.getByRole("tabpanel", { name: "Colorgram", exact: true });
  await colorgram.getByLabel("Légende de présentation", { exact: true }).waitFor();
  assert.equal(await colorgram.getByText(texteLegendeNonQualifiee, { exact: true }).count(), 0);
  const champsCouleur = colorgram.locator('input[type="color"]');
  const bati = champsCouleur.and(colorgram.getByLabel("Bâti", { exact: true }));
  const eau = champsCouleur.and(colorgram.getByLabel("Eau", { exact: true }));
  const voirie = champsCouleur.and(colorgram.getByLabel("Voirie", { exact: true }));
  assert.equal(await bati.inputValue(), "#c8c0b4");
  assert.equal(await eau.isDisabled(), false);
  assert.equal(await eau.inputValue(), "#b5d3d6");
  await eau.fill("#2255aa");
  await colorgram.getByRole("button", { name: "Annuler", exact: true }).click();
  assert.equal(await eau.inputValue(), "#b5d3d6");
  await bati.fill("#445566");
  const verrouBati = colorgram.getByRole("checkbox", { name: "Verrouiller Bâti", exact: true });
  await verrouBati.check();
  assert.equal(await bati.isDisabled(), true);
  await colorgram.getByLabel("Nom de la palette", { exact: true }).fill("Palette de recette");
  await colorgram.getByRole("button", { name: "Enregistrer la palette", exact: true }).click();
  await colorgram.getByText("Palette enregistrée.", { exact: true }).waitFor();
  assert.equal(palettesRecette.length, 1);
  const paletteRecette = palettesRecette[0].palette;
  assert.equal(paletteRecette.colors.find(entry => entry.id === paletteRecette.bindings.buildings)?.hex, "#445566");
  await voirie.fill("#aabbcc");
  await colorgram.getByRole("button", { name: "Réinitialiser", exact: true }).click();
  assert.equal(await bati.inputValue(), "#445566");
  assert.equal(await voirie.inputValue(), "#e5e2db");
  await colorgram.getByRole("button", { name: "Annuler", exact: true }).click();
  assert.equal(await voirie.inputValue(), "#aabbcc");
  await colorgram.getByRole("button", { name: "Rétablir", exact: true }).click();
  assert.equal(await voirie.inputValue(), "#e5e2db");
  await colorgram.getByRole("button", { name: "Appliquer à l’étude", exact: true }).click();
  await verrouBati.uncheck();
  await bati.fill("#778899");

  await presenter.getByRole("tab", { name: "Récit", exact: true }).click();
  const panneauRecit = module.getByRole("tabpanel", { name: "Récit", exact: true });
  await panneauRecit.getByText("Commencez par une vue.", { exact: true }).waitFor();
  assert.equal(await panneauRecit.getByRole("button", { name: "Ajouter la vue au récit", exact: true }).isDisabled(), true);

  // Une configuration historique peut encore contenir une carte de récit, avec ses vues et couleurs.
  await tabs.getByRole("link", { name: /Livrer/ }).click();
  const [brouillonPresenter] = await Promise.all([
    page.waitForEvent("download"),
    module.getByRole("button", { name: "Exporter le brouillon JSON", exact: true }).click(),
  ]);
  let jsonPresenter = "";
  for await (const morceau of await brouillonPresenter.createReadStream()) jsonPresenter += morceau.toString();
  const configurationPresenter = JSON.parse(jsonPresenter);
  assert.equal(configurationPresenter.couleurs.Bâti, "#445566");
  assert.equal(configurationPresenter.couleurs.Eau, "#b5d3d6");
  configurationPresenter.recit = [{ titre: "Trajectoires solaires", mode: "Environnemental", vue: "Perspective" }];
  await tabs.getByRole("link", { name: /Cadrer/ }).click();
  await module.locator('input[type="file"]').setInputFiles({
    name: "studio05-recette.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(configurationPresenter)),
  });
  await module.getByRole("button", { name: "Remplacer le brouillon", exact: true }).click();
  assert.equal(await tabs.getByRole("link", { name: /Cadrer/ }).getAttribute("aria-current"), "page");
  await tabs.getByRole("link", { name: /Présenter/ }).click();
  await presenter.getByRole("tab", { name: "Récit", exact: true }).click();
  await panneauRecit.getByText(/Trajectoires solaires/).waitFor();
  await presenter.getByRole("tab", { name: "Colorgram", exact: true }).click();
  assert.equal(await bati.inputValue(), "#445566");
  assert.equal(await eau.inputValue(), "#b5d3d6");
  assert.equal(await verrouBati.isChecked(), false);
  assert.deepEqual(calculsPresentation, []);

  await tabs.getByRole("link", { name: /Livrer/ }).click();
  await module
    .locator(".as-paper")
    .getByRole("heading", { name: "Projet de recette" })
    .waitFor();
  // Dossier imprimé (maquette Livrer visée) : la carte importée, sans référence, n'y figure pas ; une ligne la compte.
  const dossierPapier = await module.locator(".as-paper").innerText();
  assert.doesNotMatch(dossierPapier, /Trajectoires solaires/);
  assert.match(dossierPapier, /Aucune carte dans le récit\./);
  assert.match(dossierPapier, /1 carte importée, sans référence enregistrée, ne figure pas au dossier\./);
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
    // Repères CSS de la maquette gelée (coordonnées du document), remontés de 21 px : la ligne technique du titre est retirée (ASP-L16-4), puis descendus par les outils de l'étude (E44).
    const reference = { 1920: [277, 474.8, 801.3], 390: [17, 517.4, 356], 360: [17, 549.9, 326] }[width];
    if (reference) {
      const y = canvas.y + await page.evaluate(() => window.scrollY);
      for (const [i, value] of [canvas.x, y, canvas.width].entries()) {
        assert.ok(Math.abs(value - reference[i]) <= 1, `Globe ${width}px : ${value} attendu à 1px de ${reference[i]}`);
      }
    }
    await tabs.getByRole("link", { name: /Analyser/ }).click();
    await module.locator(".as-analysis h1").waitFor();
    // Règle du 22.12.2026 : la liste des familles est une section pliée par défaut, son résumé dit la famille courante.
    const section = module.locator('details[data-analyser-section="familles"]');
    const toggle = section.locator(":scope > summary");
    const resumeFamille = toggle.locator(".as-section-ligne");
    const list = module.locator("#as-liste-familles");
    const ouverte = () => section.evaluate((d) => d.open);
    assert.equal(await ouverte(), false);
    assert.equal(await list.isVisible(), false);
    assert.match(await resumeFamille.innerText(), /^\d\d · \S/);
    if (width > 850) {
      await toggle.click();
      await list.waitFor();
      assert.equal(await list.getByRole("button").count(), 16);
      // Sur écran large, un choix laisse la liste ouverte ; le résumé suit la famille choisie.
      await list.getByRole("button").last().click();
      assert.equal(await module.locator("h1").innerText(), "Synthèse et rapport");
      assert.equal(await ouverte(), true);
      assert.equal(await resumeFamille.innerText(), "16 · Synthèse et rapport");
      continue;
    }
    if (width <= 390) {
      for (const target of [
        module.locator("h1"),
        // E44 : la scène de la famille est son schéma ; l'analyse suit dans la page.
        module.locator(".as-scene svg[viewBox]").first(),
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
    // Sur écran étroit, un choix replie la liste (la scène redevient visible) et rend le focus au résumé.
    assert.equal(await ouverte(), false);
    assert.equal(await resumeFamille.innerText(), "16 · Synthèse et rapport");
    assert.ok(await toggle.evaluate((el) => el === document.activeElement));
    await page.keyboard.press("Space");
    assert.equal(await ouverte(), true);
    await page.keyboard.press("Tab");
    assert.ok(
      await list
        .getByRole("button")
        .first()
        .evaluate((el) => el === document.activeElement),
    );
    await page.keyboard.press("Enter");
    assert.equal(await module.locator("h1").innerText(), "Sources et qualité");
    assert.equal(await ouverte(), false);
    await toggle.press("Enter");
    assert.equal(await ouverte(), true);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Escape");
    assert.equal(await list.isVisible(), false);
    assert.ok(await toggle.evaluate((el) => el === document.activeElement));
  }
  assert.deepEqual(projets, []);

  const baseComparaison = new URL(process.env.BASE_URL ?? "http://localhost:3001");
  const photo = async (cible, nom, langue, largeur) => {
    if (!OUT) return;
    // Page haute le temps de la capture : la barre mobile fixe ne recouvre pas le panneau.
    await cible.setViewportSize({ width: largeur, height: 4000 });
    await cible.getByTestId("studio05-comparer").screenshot({ path: `${OUT}/${nom}-${langue}-${largeur}.png` });
    await cible.setViewportSize({ width: largeur, height: 850 });
  };
  const textesComparaison = {
    fr: {
      titre: "Des variantes. Les mêmes questions.",
      lirePreuves: "Consulter les preuves",
      preuves: "Les preuves avant le classement",
      base: "Détails de la base commune",
      variantesVides: "Aucune variante définie.",
      criteresVides: "Aucun critère de comparaison déclaré.",
      criteresAbsents: "Aucun critère déclaré",
      zoneAbsente: "Zone d’étude non choisie",
      baseAbsente: "Base commune non établie",
    },
    en: {
      titre: "Different variants. The same questions.",
      lirePreuves: "Review the evidence",
      preuves: "Evidence before ranking",
      base: "Common basis details",
      variantesVides: "No variant defined.",
      criteresVides: "No comparison criterion declared.",
      criteresAbsents: "No criterion declared",
      zoneAbsente: "Study area not chosen",
      baseAbsente: "Common basis not established",
    },
  };
  for (const langue of ["fr", "en"]) {
    for (const width of [1280, 390]) {
      const contexte = await browser.newContext({
        viewport: { width, height: 850 },
        deviceScaleFactor: OUT ? 2 : 1,
        locale: langue === "fr" ? "fr-FR" : "en-GB",
        hasTouch: width === 390,
        serviceWorkers: "block",
        // Seule la préférence d’interface est renseignée par la recette.
        storageState: {
          cookies: [],
          origins: [{ origin: baseComparaison.origin, localStorage: [{ name: "fadi.langue", value: langue }] }],
        },
      });
      try {
        const onglet = await contexte.newPage();
        await servicesDeRecette(onglet);
        const horsPerimetre = [];
        await onglet.route(url => /^\/projects(?:\/|$)/.test(url.pathname), route => {
          horsPerimetre.push(route.request().url());
          return route.abort();
        });
        onglet.on("request", request => {
          const path = new URL(request.url()).pathname;
          if (["fetch", "xhr"].includes(request.resourceType())
              && (!["GET", "HEAD", "OPTIONS"].includes(request.method()) || /\/ratios-spatiaux(?:\/|$)/.test(path))) {
            horsPerimetre.push(`${request.method()} ${path}`);
          }
        });
        await onglet.goto(new URL("/studio/analyse-sites?onglet=comparer", baseComparaison).href);
        const textes = textesComparaison[langue];
        const panneau = onglet.getByTestId("studio05-comparer");
        const preuve = panneau.getByRole("region", { name: textes.preuves, exact: true });
        await preuve.waitFor();
        await panneau.getByRole("heading", { name: textes.titre, level: 1, exact: true }).waitFor();
        await panneau.getByText(textes.variantesVides, { exact: true }).waitFor();
        const sections = panneau.locator("details.as-section-pliee");
        assert.equal(await sections.count(), 7);
        assert.equal(await panneau.locator("details[open]").count(), 0, "Toutes les sections sont pliées par défaut.");
        const ligne = i => sections.nth(i).locator(".as-section-ligne");
        assert.equal(await ligne(0).textContent(), textes.zoneAbsente);
        assert.equal(await ligne(1).textContent(), textes.criteresAbsents);
        assert.equal(await ligne(2).textContent(), textes.baseAbsente);
        assert.equal(await sections.locator(".as-section-ligne").evaluateAll(lignes =>
          lignes.filter(ligne => ligne.scrollWidth > ligne.clientWidth).length), 0, "Aucun résumé coupé.");
        await photo(onglet, "1-vide-plie", langue, width);
        assert.equal(await panneau.locator("input, select, textarea").count(), 0);
        assert.equal(await panneau.getByText(/^Total\s*:?\s*\d+\s+points?\.?$/i).count(), 0);
        assert.equal(await panneau.getByTestId("studio05-comparer-scores").count(), 0);
        assert.equal(await panneau.getByText(/^(Volume compact|Barre orientée|Programme mixte|Compact volume|Oriented slab|Mixed programme)$/).count(), 0);
        assert.deepEqual(await onglet.evaluate(() => {
          const { clientWidth, scrollWidth } = document.documentElement;
          return [clientWidth, scrollWidth];
        }), [width, width], "Le document ne déborde pas horizontalement.");

        const lien = panneau.getByRole("link", { name: textes.lirePreuves, exact: true });
        await lien.focus();
        await onglet.keyboard.press("Enter");
        assert.equal(await preuve.evaluate(element => element === document.activeElement), true);
        assert.equal(await sections.nth(2).evaluate(element => element.open), true, "Le lien déplie les preuves.");
        await preuve.getByText(textes.criteresVides, { exact: true }).waitFor();
        const resume = preuve.locator("summary").filter({ hasText: textes.base });
        const chevron = resume.locator('svg[aria-hidden="true"][focusable="false"] path[d="m9 6 6 6-6 6"]');
        assert.equal(await chevron.count(), 1, "Le détail utilise le tracé du chevron Tabler.");
        const affichage = await resume.evaluate(element => {
          const style = getComputedStyle(element);
          return { display: style.display, listStyleType: style.listStyleType };
        });
        assert.ok(affichage.display !== "list-item" || affichage.listStyleType === "none", "Le marqueur natif est masqué.");
        const details = resume.locator("xpath=..");
        await resume.focus();
        await onglet.keyboard.press("Enter");
        assert.equal(await details.evaluate(element => element.open), true);
        await onglet.keyboard.press("Space");
        assert.equal(await details.evaluate(element => element.open), false);
        assert.equal(await resume.evaluate(element => element === document.activeElement), true);
        assert.deepEqual(horsPerimetre, []);
      } finally {
        await contexte.close();
      }
    }
  }

  const lectureComparaisonPage = await browser.newPage({
    viewport: { width: 390, height: 850 }, serviceWorkers: "block", deviceScaleFactor: OUT ? 2 : 1,
  });
  try {
    const racineEtudes = "/studio05/api/studies";
    const id = "76";
    const chemin = `${racineEtudes}/${id}`;
    const version = revision => `${chemin}/versions/${revision}`;
    const ref = id => ({ id, revision: "r1" });
    const titres = ["Variante Alpha synthétique L12", "Variante Bêta synthétique L12"];
    const choix = ["alpha", "beta"].map(id => ({ scenario: ref(`scenario-${id}`), definition: ref(`definition-${id}`) }));
    const critere = { id: "distance-recette-l12", definition: ref("definition-distance"), repere: {
      bas: 0, haut: 10, unite: "m", sens: "maximiser",
    } };
    const profil = { id: "jeu-recette", poids: [{ critereId: critere.id, points: 60 }] };
    const sources = [ref("source-privee-synthetique-l12")];
    const basePreuve = {
      perimetre: ref("perimetre-commun-synthetique-l12"), repere: ref("repere-synthetique"),
      periode: null, methode: ref("methode-synthetique"), parametres: {}, resolution: null,
      couverture: { emprise: ref("emprise-synthetique"), proportion: 1 }, sources, nature: "observed",
    };
    const preuves = choix.map((variante, i) => ({
      ...variante, etat: "qualifiee", titre: titres[i], contraintes: [],
      criteres: [{
        critereId: critere.id, definition: critere.definition, etat: "qualifiee", valeur: [7, 3][i], unite: "m",
        preuve: { resultat: ref(`resultat-synthetique-${i}`), sources, qualite: ref("qualite-synthetique"), droits: [ref("droit-synthetique")] },
        base: basePreuve,
      }],
    }));
    const notes = [0.7, 0.3];
    // Projection HTTP synthétique d'un sceau déjà écrit. Aucun service de mesure ou de définition n'est simulé.
    const sceau = {
      format: "studio.comparison-seal/1",
      intention: { format: "studio.comparison-intent/1", variantes: choix, criteres: [critere], contraintes: [], profils: [profil] },
      preuves,
      evaluation: {
        variantes: preuves.map(variante => ({
          ...variante, etat: "admissible",
          criteres: variante.criteres.map(critere => ({ ...critere, etat: "evaluee", normalisee: critere.valeur / 10 })),
        })),
        profils: [{
          id: profil.id, total: 60, etat: "evaluee",
          scores: choix.map(({ scenario }, i) => ({
            scenario, etat: "evaluee", score: notes[i], contributions: [{ critereId: critere.id, valeur: notes[i] }],
          })),
          classement: choix.map(({ scenario }, i) => ({ rang: i + 1, scenarios: [scenario] })),
        }],
        sensibilite: { etat: "non_evaluee", motif: "profils_insuffisants" },
      },
    };
    const etude = (revision, nom, comparaison) => {
      const cadre = { nom, territoire: "", question: "", scenario: "A", phase: "Opportunité" };
      return {
        id, revision, sources: [],
        configuration: {
          schema: "studio05-brouillon/1", cadre, revision, references: [], poids: [35, 30, 20, 15],
          contraintes: true, mode: "Environnemental", vue: "Perspective", recit: [],
          couleurs: { Bâti: "#c8c0b4", Végétation: "#a1b59a", Eau: "#b5d3d6", Voirie: "#e5e2db" },
        },
        ...(comparaison === undefined ? {} : { comparaison }),
      };
    };
    const historiqueL03 = etude(1, "Étude L03 synthétique avant comparaison");
    const courante = etude(2, "Étude L12 synthétique avec comparaison", sceau);
    const occultee = { etat: "non_evaluee", motif: "droit_indisponible" };
    let occultation = false;
    const lectures = [];
    const inattendus = [];
    const ecritures = [];

    await servicesDeRecette(lectureComparaisonPage);
    lectureComparaisonPage.on("request", requete => {
      const path = new URL(requete.url()).pathname;
      if (["fetch", "xhr"].includes(requete.resourceType()) && !["GET", "HEAD", "OPTIONS"].includes(requete.method())) {
        ecritures.push({ methode: requete.method(), path });
      }
    });
    await lectureComparaisonPage.route(url => /^\/projects(?:\/|$)/.test(url.pathname), route => {
      inattendus.push(route.request().url());
      return route.abort();
    });
    await lectureComparaisonPage.route(url => url.pathname === racineEtudes || url.pathname.startsWith(`${racineEtudes}/`), async route => {
      if (await sansScenario(route)) return;
      const requete = route.request();
      const path = new URL(requete.url()).pathname;
      if (requete.method() === "GET") {
        lectures.push(path);
        if (path === racineEtudes) {
          return route.fulfill({ json: { studies: [{ id, revision: 2, nom: courante.configuration.cadre.nom }] } });
        }
        if (path === chemin) return route.fulfill({ json: courante });
        if (path === version(1)) return route.fulfill({ json: historiqueL03 });
        if (path === version(2)) {
          return route.fulfill({ json: occultation ? { ...courante, comparaison: occultee } : courante });
        }
      }
      if (requete.method() === "PUT" && path === chemin) return route.fulfill({ json: { id, revision: 3 } });
      // Étude sans zone d'étude : le serveur n'a aucun contour à rendre.
      if (requete.method() === "GET" && path === version(2) + "/apercu-variantes") return route.fulfill({ json: { etat: "indisponible" } });
      inattendus.push(`${requete.method()} ${path}`);
      return route.fulfill({ status: 404, json: { error: "not_found", message: "Ressource introuvable." } });
    });

    await lectureComparaisonPage.goto(new URL("/studio/analyse-sites?onglet=cadrer", baseComparaison).href);
    const studio = lectureComparaisonPage.locator(".analyse-sites");
    const onglet = nom => studio.getByRole("link", { name: new RegExp(nom) });
    const etudes = studio.locator("summary").filter({ hasText: /^Études/ });
    const persistance = etudes.locator("xpath=..");
    const saisirRevision = persistance.getByRole("group", { name: "Historique des révisions", exact: true });
    const panneau = studio.getByTestId("studio05-comparer");
    const preuve = panneau.getByRole("region", { name: "Les preuves avant le classement", exact: true });
    const scores = panneau.getByTestId("studio05-comparer-scores");
    const nom = studio.getByLabel("Nom de l’étude", { exact: true });
    const action = async (path, declencher) => {
      const [reponse] = await Promise.all([
        lectureComparaisonPage.waitForResponse(reponse => reponse.request().method() === "GET" && new URL(reponse.url()).pathname === path),
        declencher(),
      ]);
      assert.equal(reponse.status(), 200);
      return reponse;
    };
    const attendreNom = async attendu => {
      const champ = await nom.elementHandle();
      try {
        await lectureComparaisonPage.waitForFunction(({ champ, attendu }) => champ.value === attendu, { champ, attendu });
      } finally {
        await champ.dispose();
      }
    };
    const ouvrirCourante = async () => {
      await action(chemin, () => persistance.locator(":scope > fieldset > button").filter({ hasText: /^Ouvrir$/ }).click());
      await attendreNom(courante.configuration.cadre.nom);
    };
    const comparerRevision = async revision => {
      const debut = lectures.length;
      const reponse = await action(version(revision), () => onglet("Comparer").click());
      assert.deepEqual(lectures.slice(debut), [version(revision)], "Comparer relit seulement la révision liée.");
      return reponse.json();
    };
    const verifierOccultation = async () => {
      for (const titre of titres) assert.equal(await panneau.getByText(titre, { exact: true }).count(), 0);
      assert.equal(await preuve.getByText(/^\s*(?:7|3)\s*m\s*$/).count(), 0);
      assert.equal(await panneau.getByText(/^Score\s*:\s*(?:70|30)\s*%\s*$/).count(), 0);
      assert.equal(await panneau.getByText(/perimetre-commun-synthetique-l12|source-privee-synthetique-l12/).count(), 0);
    };

    await etudes.click();
    await persistance.getByLabel("Choisir une étude", { exact: true }).selectOption(id);
    await ouvrirCourante();
    assert.deepEqual(await comparerRevision(2), courante);
    for (const titre of titres) await scores.getByText(titre, { exact: true }).waitFor();
    // Une révision scellée garde ses sections pliées ; les résumés portent l'essentiel.
    // Celles du panneau, sans les critères que la deuxième contient.
    const sections = panneau.locator("details.as-section-pliee:not(details.as-section-pliee details)");
    assert.equal(await panneau.locator("details[open]").count(), 0);
    // Les variantes synthétiques ne désignent aucune zone du compte : la lecture des zones le signale.
    await sections.first().locator(".as-section-ligne").filter({ hasText: "À corriger" }).waitFor();
    assert.deepEqual(await sections.locator(":scope > summary .as-section-ligne").allTextContents(), [
      "À corriger : 2", "Évalués : 1 · Total 60 points", "Évalués : 2", "Résultats qualifiés : 2",
      "Aucune contrainte saisie", "Sensibilité non évaluée", "Classement, pas conformité",
    ]);
    assert.deepEqual(await sections.locator(".as-section-ligne").evaluateAll(lignes =>
      lignes.filter(ligne => ligne.scrollWidth > ligne.clientWidth).map(ligne => ligne.textContent)), [],
    "Aucun résumé coupé à 390 px.");
    assert.equal(await scores.getByText("Contraintes dures : aucune saisie", { exact: true }).count(), 2);
    assert.equal(await panneau.getByText(/^(?:Variante admissible|Contraintes dures : (?!aucune saisie$))/).count(), 0,
      "Aucune admissibilité affirmée sans contrainte vérifiée.");
    const photos = async nom => {
      if (!OUT) return;
      for (const width of [1280, 390]) await photo(lectureComparaisonPage, nom, "fr", width);
    };
    await photos("2-scellee-plie");
    await sections.nth(2).locator("summary").click();
    await preuve.getByText(/^\s*7\s*m\s*$/).waitFor();
    await scores.getByText(/^Score\s*:\s*70\s*%\s*$/).waitFor();
    const matrice = preuve.locator(".as-comparaison-table-scroll");
    // Au téléphone, chaque critère est une fiche : chaque valeur sous le nom de sa variante, sans défilement de côté.
    const fiche = matrice.locator("tbody tr");
    assert.equal(await fiche.count(), 1);
    assert.deepEqual(await fiche.locator("td .as-comparaison-etiquette").allTextContents(), titres);
    assert.deepEqual(await matrice.evaluate(element => {
      const cadre = element.getBoundingClientRect();
      const cellules = [...element.querySelectorAll("tbody td")].filter(td => td.checkVisibility()).map(td => td.getBoundingClientRect());
      return {
        deborde: element.scrollWidth > element.clientWidth,
        dehors: cellules.filter(c => c.left < cadre.left || c.right > cadre.right + 1).length,
        superposees: cellules.every((c, i) => i === 0 || c.top >= cellules[i - 1].bottom - 1),
      };
    }), { deborde: false, dehors: 0, superposees: true }, "La fiche tient entière à 390 px.");
    if (OUT) await matrice.screenshot({ path: `${OUT}/4-fiche-critere-fr-390.png` });
    const baseCommune = preuve.locator("summary").filter({ hasText: /^Détails de la base commune/ });
    await baseCommune.click();
    // Des références qu'aucun nom ne traduit ne montrent pas leur identifiant : il reste dans l'export.
    await preuve.getByText("Nom indisponible", { exact: true }).first().waitFor();
    assert.doesNotMatch(await preuve.innerText(), /synthetique/);
    assert.deepEqual(await lectureComparaisonPage.evaluate(() => {
      const { clientWidth, scrollWidth } = document.documentElement;
      return [clientWidth, scrollWidth];
    }), [390, 390]);
    for (const i of [1, 4, 5, 6]) await sections.nth(i).locator(":scope > summary").click();
    // Un critère scellé en /1 n'a pas d'intitulé : il est numéroté, et rien n'est à enregistrer tant qu'on n'y touche pas.
    const criteresLus = panneau.getByTestId("studio05-criteres");
    await criteresLus.locator("summary").filter({ hasText: "Critère sans intitulé (1)" }).click();
    await criteresLus.getByText("60 points sur 60, soit 100 %", { exact: false }).waitFor();
    assert.equal(await criteresLus.getByLabel("Intitulé", { exact: true }).inputValue(), "");
    assert.equal(await criteresLus.getByLabel("Repère haut", { exact: true }).inputValue(), "10");
    assert.equal(await criteresLus.getByRole("button", { name: "Enregistrer", exact: true }).isDisabled(), true);
    await photos("3-scellee-deplie");

    await onglet("Cadrer").click();
    if (!(await persistance.evaluate(element => element.open))) await etudes.click();
    await saisirRevision.getByLabel("Révision", { exact: true }).fill("1");
    await action(version(1), () => saisirRevision.getByRole("button", { name: "Ouvrir", exact: true }).click());
    await attendreNom(historiqueL03.configuration.cadre.nom);
    assert.deepEqual(await comparerRevision(1), historiqueL03);
    assert.equal(await panneau.getByTestId("studio05-comparer-revision").count(), 0);
    await preuve.getByText("Base commune non établie", { exact: true }).waitFor();
    await verifierOccultation();

    await onglet("Cadrer").click();
    if (!(await persistance.evaluate(element => element.open))) await etudes.click();
    await ouvrirCourante();
    occultation = true;
    assert.deepEqual(await comparerRevision(2), { ...courante, comparaison: occultee });
    await panneau.getByText("Comparaison non évaluée : droits indisponibles.", { exact: true }).waitFor();
    await verifierOccultation();
    assert.deepEqual(ecritures, []);
    await onglet("Cadrer").click();
    if (!(await persistance.evaluate(element => element.open))) await etudes.click();
    // Une copie qui perdrait les critères illisibles est refusée avec son motif, sans écriture.
    await saisirRevision.getByLabel("Révision", { exact: true }).fill("2");
    await action(version(2), () => saisirRevision.getByRole("button", { name: "Ouvrir", exact: true }).click());
    await action(version(2), () => persistance.getByRole("button", { name: "Dupliquer", exact: true }).click());
    await persistance.getByRole("status")
      .filter({ hasText: /^Duplication impossible : les critères de cette étude ne sont pas lisibles avec vos droits\.$/ }).waitFor();
    assert.deepEqual(ecritures, []);
    await ouvrirCourante();
    await nom.fill("Cadrage modifié sans écriture de comparaison");
    await studio.getByRole("button", { name: "Enregistrer le cadrage", exact: true }).click();
    const [maj] = await Promise.all([
      lectureComparaisonPage.waitForResponse(reponse => reponse.request().method() === "PUT"
        && new URL(reponse.url()).pathname === chemin),
      persistance.getByRole("button", { name: "Enregistrer", exact: true }).click(),
    ]);
    assert.equal(maj.status(), 200);
    const corps = maj.request().postDataJSON();
    assert.equal(corps.expectedRevision, 2);
    assert.equal(corps.configuration.cadre.nom, "Cadrage modifié sans écriture de comparaison");
    assert.ok(!Object.hasOwn(corps, "comparaison"), "Le PUT L03 laisse le serveur hériter de l’intention scellée.");
    assert.ok(!Object.hasOwn(corps.configuration, "comparaison"), "La projection n’est jamais republiée dans la configuration.");
    assert.deepEqual(corps.configuration.poids, courante.configuration.poids);
    assert.equal(corps.configuration.contraintes, courante.configuration.contraintes);
    assert.deepEqual(ecritures, [{ methode: "PUT", path: chemin }]);
    assert.deepEqual(inattendus, []);
    console.log("Studio 05 L12 : révision exacte, projection scellée, historique, occultation et écriture L03 sans comparaison vérifiés.");
  } finally {
    await lectureComparaisonPage.close();
  }

  // Critères et poids : saisie, correction, retrait annulé, enregistrement en /2 et relecture de la révision créée.
  const criteresPage = await browser.newPage({
    viewport: { width: 390, height: 850 }, serviceWorkers: "block", deviceScaleFactor: OUT ? 2 : 1,
  });
  try {
    const id = "77";
    const chemin = `/studio05/api/studies/${id}`;
    const configuration = {
      schema: "studio05-brouillon/1", cadre: { nom: "Étude des critères", territoire: "", question: "", scenario: "A", phase: "Opportunité" },
      revision: 1, references: [], poids: [35, 30, 20, 15], contraintes: true, mode: "Environnemental", vue: "Perspective", recit: [],
      couleurs: { Bâti: "#c8c0b4", Végétation: "#a1b59a", Eau: "#b5d3d6", Voirie: "#e5e2db" },
    };
    const versions = new Map([[1, { id, revision: 1, sources: [], configuration }]]);
    const envois = [];
    // Sceau tel que le serveur le rend sans variante déclarée : rien n'est évalué.
    const sceller = intention => ({
      format: "studio.comparison-seal/1", intention, preuves: [],
      evaluation: {
        variantes: [],
        profils: intention.profils.map(profil => ({
          id: profil.id, total: profil.poids.reduce((somme, { points }) => somme + points, 0),
          etat: "non_evaluee", motif: "variantes_insuffisantes", scores: [], classement: [],
        })),
        sensibilite: { etat: "non_evaluee", motif: "classement_indisponible" },
      },
    });
    await servicesDeRecette(criteresPage);
    await criteresPage.route(url => url.pathname === "/studio05/api/studies" || url.pathname.startsWith(chemin), async route => {
      if (await sansScenario(route)) return;
      const requete = route.request();
      const path = new URL(requete.url()).pathname;
      const tete = Math.max(...versions.keys());
      if (requete.method() === "PUT" && path === chemin) {
        const { configuration: recue, comparaison } = requete.postDataJSON();
        envois.push(requete.postDataJSON());
        const suivante = comparaison === undefined ? versions.get(tete).comparaison : comparaison && sceller(comparaison);
        versions.set(tete + 1, { id, revision: tete + 1, sources: [], configuration: recue, ...(suivante ? { comparaison: suivante } : {}) });
        return route.fulfill({ json: { id, revision: tete + 1 } });
      }
      if (path === "/studio05/api/studies") return route.fulfill({ json: { studies: [{ id, revision: tete, nom: configuration.cadre.nom }] } });
      if (path === chemin) return route.fulfill({ json: versions.get(tete) });
      return route.fulfill({ json: versions.get(Number(path.split("/").at(-1))) });
    });
    await criteresPage.goto(new URL("/studio/analyse-sites?onglet=cadrer", baseComparaison).href);
    const studio = criteresPage.locator(".analyse-sites");
    const onglet = nom => studio.getByRole("link", { name: new RegExp(nom) });
    await studio.locator("summary").filter({ hasText: /^Études/ }).click();
    await studio.getByLabel("Choisir une étude", { exact: true }).selectOption(id);
    await studio.locator("fieldset > button").filter({ hasText: /^Ouvrir$/ }).first().click();
    await studio.getByLabel("Nom de l’étude", { exact: true }).and(criteresPage.locator('[value="Étude des critères"]')).waitFor();
    await onglet("Comparer").click();

    const panneau = studio.getByTestId("studio05-comparer");
    const section = panneau.locator("details.as-section-pliee").filter({ has: criteresPage.getByTestId("studio05-criteres") }).first();
    const resume = section.locator(":scope > summary .as-section-ligne");
    const editeur = panneau.getByTestId("studio05-criteres");
    const critere = i => editeur.locator("details.as-section-pliee").nth(i);
    const resumeDe = i => critere(i).locator(":scope > summary .as-section-ligne");
    // Texte entier : « Modifications non enregistrées » contient aussi « Enregistré ».
    const attendreTexte = (cible, texte) => cible
      .filter({ hasText: new RegExp(`^${texte.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s")}$`) }).waitFor();
    const champ = (i, nom) => critere(i).getByLabel(nom, { exact: true });
    const enregistrer = editeur.getByRole("button", { name: "Enregistrer", exact: true });
    const statut = editeur.getByRole("status");
    const ajouter = editeur.getByRole("button", { name: "Ajouter un critère", exact: true });
    const photos = async nom => { if (OUT) for (const width of [1280, 390]) await photo(criteresPage, nom, "fr", width); };

    await attendreTexte(resume, "Aucun critère déclaré");
    await section.locator(":scope > summary").click();
    await ajouter.click();
    assert.equal(await champ(0, "Intitulé").evaluate(e => e === document.activeElement), true, "Le nouveau critère est prêt à saisir.");
    await critere(0).getByText("Donnez un intitulé à ce critère.", { exact: true }).waitFor();
    assert.equal(await enregistrer.isDisabled(), true, "Un critère sans intitulé ne s'enregistre pas.");
    await champ(0, "Intitulé").fill("Ensoleillement de la cour");
    // Un poids vide n'est ni zéro ni une part.
    await attendreTexte(resumeDe(0), "Non évalué · Poids non saisi");
    await critere(0).getByText("Facultatif, sert à tester la sensibilité du classement.", { exact: true }).waitFor();
    await critere(0).locator(":scope > summary").click();
    await ajouter.click();
    await champ(1, "Intitulé").fill("Bruit de la rue");
    await champ(1, "Poids, premier jeu (0 à 100)").fill("140");
    await critere(1).getByText("Saisissez un nombre entier de 0 à 100, ou laissez vide.", { exact: true }).waitFor();
    await attendreTexte(statut, "Corrigez les critères signalés avant d’enregistrer.");
    await champ(1, "Poids, premier jeu (0 à 100)").fill("60");
    await attendreTexte(resumeDe(1), "Non évalué · 60 points");
    await editeur.getByText("Total 60 points.", { exact: true }).waitFor();
    await editeur.getByText("Poids non saisis, non comptés : 1", { exact: true }).waitFor();
    assert.doesNotMatch(await editeur.innerText(), /%/, "Aucune part tant qu'un poids manque.");
    await attendreTexte(resume, "Non évalués : 2 · Poids non saisis : 1");
    await photos("5-criteres-poids-non-saisi");

    await critere(0).locator(":scope > summary").click();
    await champ(0, "Poids, premier jeu (0 à 100)").fill("40");
    await champ(0, "Poids, second jeu (0 à 100)").fill("80");
    await champ(1, "Poids, second jeu (0 à 100)").fill("20");
    await critere(1).getByRole("combobox", { name: "Sens", exact: true }).selectOption("minimiser");
    await critere(1).getByText("Complétez les quatre champs du repère, ou videz-les tous.", { exact: true }).first().waitFor();
    await champ(1, "Unité").fill("dB");
    await champ(1, "Repère bas").fill("45,5");
    await champ(1, "Repère haut").fill("70");
    await attendreTexte(resumeDe(0), "Non évalué · 40 points sur 100, soit 40 %");

    // Retirer se rattrape avant l'enregistrement.
    await critere(1).getByRole("button", { name: "Retirer ce critère", exact: true }).click();
    await attendreTexte(resumeDe(1), "Retiré au prochain enregistrement");
    await attendreTexte(resume, "Non évalués : 1 · Total 40 points");
    await photos("6-critere-retire");
    await critere(1).getByRole("button", { name: "Rétablir ce critère", exact: true }).click();
    assert.equal(await champ(1, "Repère bas").inputValue(), "45,5", "La saisie retirée revient entière.");
    await attendreTexte(resume, "Non évalués : 2 · Total 100 points");
    await photos("7-criteres-saisis");
    assert.deepEqual(envois, [], "Rien ne part avant « Enregistrer ».");

    await enregistrer.click();
    // La révision créée est relue et la section reste ouverte pour le confirmer.
    await attendreTexte(statut, "Enregistré");
    await panneau.getByText("Révision lue 2", { exact: true }).waitFor();
    assert.equal(envois.length, 1);
    const { comparaison: envoyee, expectedRevision } = envois[0];
    assert.equal(expectedRevision, 1);
    const [soleil, bruit] = envoyee.criteres.map(({ id }) => id);
    assert.deepEqual(envoyee, {
      format: "studio.comparison-intent/2", variantes: [], contraintes: [],
      criteres: [
        { id: soleil, intitule: "Ensoleillement de la cour" },
        { id: bruit, intitule: "Bruit de la rue", repere: { bas: 45.5, haut: 70, unite: "dB", sens: "minimiser" } },
      ],
      profils: [
        { id: "jeu-1", poids: [{ critereId: soleil, points: 40 }, { critereId: bruit, points: 60 }] },
        { id: "jeu-2", poids: [{ critereId: soleil, points: 80 }, { critereId: bruit, points: 20 }] },
      ],
    });

    // Révision relue : mêmes critères. Une modification abandonnée rend la révision telle quelle.
    await critere(1).locator("summary").filter({ hasText: "Bruit de la rue" }).waitFor();
    await critere(0).locator(":scope > summary").click();
    await critere(0).getByRole("button", { name: "Retirer ce critère", exact: true }).click();
    await attendreTexte(resumeDe(0), "Retiré au prochain enregistrement");
    await editeur.getByRole("button", { name: "Revenir à la dernière révision", exact: true }).click();
    await attendreTexte(resume, "Non évalués : 2 · Total 100 points");
    assert.equal(await enregistrer.isDisabled(), true);
    assert.deepEqual(await criteresPage.evaluate(() => {
      const { clientWidth, scrollWidth } = document.documentElement;
      return [clientWidth, scrollWidth];
    }), [390, 390]);
    assert.equal(envois.length, 1);
    console.log("Studio 05 critères et poids : saisie, contrôle, retrait annulé, enregistrement /2 et relecture vérifiés.");
  } finally {
    await criteresPage.close();
  }

  // Variantes et mesures : l'écran d'abord sans méthode admise, comme le serveur, puis avec une méthode admise simulée.
  const { choixDeVariante, evaluerComparaison } = await chargerModele();
  const variantesPage = await browser.newPage({
    viewport: { width: 390, height: 850 }, serviceWorkers: "block", deviceScaleFactor: OUT ? 2 : 1,
  });
  try {
    const METHODE = "emprise-couche-sur-variante/1";
    const zoneGeoData = (id, revision, nom) => ({
      id, revision, nom, nature: "zone", etat: "active", crs: "EPSG:4326", provenance: "dessin", provenanceDetail: null,
      avertissement: "", aireM2: 100, geometrie: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] },
    });
    const zones = [
      zoneGeoData("z-etude", 2, "Zone d’exemple"), zoneGeoData("z-ouest", 1, "Implantation d’exemple ouest"),
      zoneGeoData("z-est", 3, "Implantation d’exemple est"), zoneGeoData("z-nord", 1, "Implantation d’exemple nord"),
    ];
    const couche = (id, titre, empriseCouverte) => ({
      id, titre, typeGeometrie: "polygone",
      version: {
        id: `v-${id}`, libelle: "v2, 2025", etat: "publiee", empreinte: id.at(-1).repeat(64), droits: {}, source: { titre: `Source de la ${titre.toLowerCase()}` }, licence: id === "couche-a" ? "Licence d’exemple" : null,
        qualification: { etat: "qualifiee" }, empriseCouverte,
      },
    });
    const couches = [couche("couche-a", "Couche d’exemple", { base: "metadonnee_source" }), couche("couche-b", "Couche sans emprise", null)];
    let methodes = [];
    const valeurs = new Map([["z-ouest", 25], ["z-est", 75]]);
    const PRECISION = 0.0316;
    let periodeSource = "2025";
    const configuration = (nom, contexteSite) => ({
      schema: contexteSite ? "studio05-brouillon/2" : "studio05-brouillon/1", ...(contexteSite ? { contexteSite } : {}),
      cadre: { nom, territoire: "", question: "", scenario: "A", phase: "Opportunité" },
      revision: 1, references: [], poids: [35, 30, 20, 15], contraintes: true, mode: "Environnemental", vue: "Perspective", recit: [],
      couleurs: { Bâti: "#c8c0b4", Végétation: "#a1b59a", Eau: "#b5d3d6", Voirie: "#e5e2db" },
    });
    const contexteSite = {
      format: "fadi.site-context/1", site: { id: "s-recette", revision: "1" },
      perimetres: [{ role: "zone-etude", geometrie: { id: "z-etude", revision: "2" },
        repere: { type: "geographic", crs: "OGC:CRS84" }, surfaceDeclaree: null, surfaceMesuree: null }],
      transformations: [],
    };
    const etudes = new Map([
      ["78", [{ id: "78", revision: 1, sources: [], configuration: configuration("Étude sans zone") }]],
      ["79", [{ id: "79", revision: 1, sources: [], configuration: configuration("Étude des variantes", contexteSite) }]],
    ]);
    const envois = [];
    const mesurees = new Map();
    // Seules les preuves sont simulées ; l'évaluation est celle du modèle, comme au serveur.
    const ref = (id, revision = "1") => ({ id, revision });
    const sceller = intention => {
      const preuves = intention.variantes.map(choix => ({
        ...choix, etat: "qualifiee", titre: zones.find(z => z.id === choix.scenario.id).nom,
        contraintes: intention.contraintes.map(({ id: contrainteId, definition }) => ({
          contrainteId, definition, etat: "mesuree", valeur: mesurees.get(choix.scenario.id), unite: "%", precision: PRECISION,
          preuve: { resultat: ref(`mesure-${choix.scenario.id}`), sources: [ref("source")], qualite: ref("qualite"), droits: [ref("droits")] },
          portee: ref("z-etude", "2"),
        })),
        criteres: intention.criteres.filter(c => c.definition).map(({ id: critereId, definition }) => {
          const valeur = mesurees.get(choix.scenario.id);
          return valeur === undefined ? { critereId, definition, etat: "non_evaluee", motif: "resultat_introuvable" } : {
            critereId, definition, etat: "qualifiee", valeur, unite: "%", precision: PRECISION,
            preuve: { resultat: ref(`mesure-${choix.scenario.id}`), sources: [ref("source")], qualite: ref("qualite"), droits: [ref("droits")] },
            base: { perimetre: ref("z-etude", "2"), repere: ref("EPSG:6933", METHODE), periode: ref("v-couche-a/periode", periodeSource), methode: ref("emprise-couche-sur-variante"),
              parametres: { couche: "couche-a" }, resolution: null, couverture: { emprise: ref("emprise"), proportion: 1 }, sources: [ref("source")], nature: "derived" },
          };
        }),
      }));
      return { format: "studio.comparison-seal/1", intention, preuves, evaluation: evaluerComparaison(intention, preuves) };
    };
    // Aperçu : géométries fictives, en mètres relatifs au centre du cadre, comme au serveur. La couche couvre de chaque
    // variante la part que la révision a mesurée : le dessin et les pourcentages disent la même chose.
    const rectangle = (x, y, l, h) => [[x, y], [x + l, y], [x + l, y + h], [x, y + h], [x, y]];
    const contours = new Map([
      ["z-ouest", rectangle(-140, -50, 100, 80)], ["z-est", rectangle(40, -40, 90, 80)],
      ["z-sud", rectangle(-30, -86, 70, 40)], ["z-nord", rectangle(-20, 60, 40, 40)],
    ]);
    const couvrir = new Map([
      ["z-ouest", part => rectangle(-40 - 100 * part, -60, 100 * part + 8, 100)], ["z-est", part => rectangle(34, 40 - 80 * part, 102, 80 * part + 12)],
      ["z-sud", part => rectangle(-30, -89, 70 * part, 46)],
    ]);
    let secondeCouche = [];
    const dessinerApercu = ({ comparaison }) => ({
      etat: "dessine", largeurM: 400, resserre: false, etude: [rectangle(-150, -90, 300, 180)], couchesDisparues: 0, couchesIllisibles: 0,
      couches: comparaison.intention.criteres.some(c => c.definition) ? [{
        etat: "dessinee", titre: "Couche d’exemple", libelle: "v2, 2025", emprise: "entiere",
        traces: comparaison.preuves.flatMap(({ scenario, criteres: [critere] }) =>
          critere?.valeur === undefined ? [] : [couvrir.get(scenario.id)(critere.valeur / 100)]),
      }, ...secondeCouche] : [],
      variantes: comparaison.intention.variantes.map(({ scenario }) => {
        const conservee = zones.some(z => z.id === scenario.id && String(z.revision) === scenario.revision);
        return conservee ? { scenario, etat: "dessinee", traces: [contours.get(scenario.id)] } : { scenario, etat: "non_conservee" };
      }),
    });
    await servicesDeRecette(variantesPage);
    const repondre = (chemin, corps) => variantesPage.route(url => url.pathname === chemin, route => route.fulfill({ json: corps() }));
    await repondre("/geodata/api/zones", () => ({ zones }));
    await repondre("/geodata/api/catalogue", () => ({ couches, suivant: null }));
    await repondre("/studio05/api/methodes-comparaison", () => ({ methodes }));
    await variantesPage.route(url => /^\/studio05\/api\/studies(?:\/|$)/.test(url.pathname), async route => {
      if (await sansScenario(route)) return;
      const requete = route.request();
      const [id, , revision, action] = new URL(requete.url()).pathname.split("/").slice(4);
      const tete = cle => etudes.get(cle).at(-1);
      if (!id) return route.fulfill({ json: { studies: [...etudes.keys()].map(cle => ({ id: cle, revision: tete(cle).revision, nom: tete(cle).configuration.cadre.nom })) } });
      if (action === "apercu-variantes") return route.fulfill({ json: dessinerApercu(etudes.get(id)[Number(revision) - 1]) });
      if (action === "mesures-variantes") {
        const { entrees } = requete.postDataJSON();
        envois.push({ mesure: entrees, revision: Number(revision) });
        const { variante } = entrees;
        if (!valeurs.has(variante.id)) {
          return route.fulfill({ status: 409, json: { error: "variant_outside_study", message: "La variante sort de la zone d’étude." } });
        }
        mesurees.set(variante.id, valeurs.get(variante.id));
        return route.fulfill({ status: 201, json: { resultat: {} } });
      }
      if (requete.method() === "PUT") {
        const { configuration: _recue, comparaison = tete(id).comparaison?.intention } = requete.postDataJSON();
        envois.push({ comparaison });
        etudes.get(id).push({ ...tete(id), revision: tete(id).revision + 1, ...(comparaison ? { comparaison: sceller(comparaison) } : {}) });
        return route.fulfill({ json: { id, revision: tete(id).revision } });
      }
      return route.fulfill({ json: revision ? etudes.get(id)[Number(revision) - 1] : tete(id) });
    });
    await variantesPage.goto(new URL("/studio/analyse-sites?onglet=cadrer", baseComparaison).href);
    const studio = variantesPage.locator(".analyse-sites");
    const onglet = nom => studio.locator("nav").getByRole("link", { name: new RegExp(nom) });
    const panneauEtudes = studio.locator("details").filter({ has: variantesPage.locator("summary", { hasText: /^Études/ }) }).first();
    const ouvrir = async (id, nom) => {
      await onglet("Cadrer").click();
      if (!(await panneauEtudes.evaluate(e => e.open))) await panneauEtudes.locator(":scope > summary").click();
      await studio.getByLabel("Choisir une étude", { exact: true }).selectOption(id);
      await studio.locator("fieldset > button").filter({ hasText: /^Ouvrir$/ }).first().click();
      await studio.getByLabel("Nom de l’étude", { exact: true }).and(variantesPage.locator(`[value="${nom}"]`)).waitFor();
      await onglet("Comparer").click();
    };
    const panneau = studio.getByTestId("studio05-comparer");
    const variantes = panneau.getByTestId("studio05-variantes");
    const criteres = panneau.getByTestId("studio05-criteres");
    const cartes = panneau.getByTestId("studio05-comparer-scores");
    const preuves = panneau.getByRole("region", { name: "Les preuves avant le classement", exact: true });
    const sectionDe = editeur => editeur.locator("xpath=ancestor::details[1]");
    const resumeDe = editeur => sectionDe(editeur).locator(":scope > summary .as-section-ligne");
    const exact = (cible, texte) => cible.filter({ hasText: new RegExp(`^${texte.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s")}$`) }).first().waitFor();
    const deplier = async editeur => {
      if (!(await sectionDe(editeur).evaluate(e => e.open))) await sectionDe(editeur).locator(":scope > summary").click();
    };
    // Part couverte relue sur les tracés affichés, point par point : elle doit être celle que l'écran écrit.
    const partsDessinees = () => cartes.locator(".as-apercu > svg").evaluateAll(dessins => dessins.map(svg => {
      const [variante, couche] = ["variante", "couche"].map(nom => svg.querySelector(`.as-apercu-${nom}`));
      const { x, y, width, height } = variante.getBBox();
      const PAS = 200;
      let dedans = 0, couverts = 0;
      for (let i = 0; i < PAS * PAS; i++) {
        const point = new DOMPoint(x + (i % PAS + 0.5) * width / PAS, y + (Math.floor(i / PAS) + 0.5) * height / PAS);
        if (!variante.isPointInFill(point)) continue;
        dedans++;
        if (couche.isPointInFill(point)) couverts++;
      }
      return 100 * couverts / dedans;
    }));
    const memesParts = async attendues => {
      const lues = await partsDessinees();
      assert.equal(lues.length, attendues.length);
      lues.forEach((part, i) => assert.ok(Math.abs(part - attendues[i]) < 1, `Carte ${i + 1} : ${part} % dessinés, ${attendues[i]} % mesurés.`));
    };
    const choisir = (lettre, id) => variantes.getByRole("combobox", { name: `Variante ${lettre}`, exact: true }).selectOption(id);
    const enregistrer = editeur => editeur.getByRole("button", { name: "Enregistrer", exact: true });
    const photos = async nom => { if (OUT) for (const width of [1280, 390]) await photo(variantesPage, nom, "fr", width); };
    const sansDebord = async () => assert.deepEqual(await variantesPage.evaluate(() => [
      document.documentElement.scrollWidth - document.documentElement.clientWidth,
      [...document.querySelectorAll(".as-section-ligne")].filter(e => e.checkVisibility() && e.scrollWidth > e.clientWidth).map(e => e.textContent),
      [...document.querySelectorAll(".as-comparer-etude :is(button, select, input)")].filter(e => e.checkVisibility() && e.offsetHeight < 44).map(e => `${e.tagName} ${e.textContent.slice(0, 30)} ${e.offsetHeight}`),
    ]), [0, [], []], "Rien ne déborde, aucun résumé coupé, cibles de 44 px à 390 px.");

    // Sans zone d'étude enregistrée, aucune variante ne se choisit.
    await ouvrir("78", "Étude sans zone");
    await exact(resumeDe(variantes), "Zone d’étude non choisie");
    await deplier(variantes);
    await variantes.getByRole("link", { name: "Ouvrir Cadrer", exact: true }).waitFor();
    assert.equal(await variantes.getByRole("button", { name: "Ajouter une variante", exact: true }).count(), 0);
    await photos("8-sans-zone-etude");

    await ouvrir("79", "Étude des variantes");
    await exact(resumeDe(variantes), "Aucune variante choisie");
    await deplier(variantes);
    await variantes.getByText("Zone d’exemple", { exact: true }).waitFor();
    const ajouter = variantes.getByRole("button", { name: "Ajouter une variante", exact: true });
    await ajouter.click();
    await variantes.getByText("Choisissez une zone, ou retirez cette variante.", { exact: true }).waitFor();
    assert.equal(await enregistrer(variantes).isDisabled(), true, "Une variante sans zone ne s'enregistre pas.");
    await choisir("A", "z-ouest");
    await panneau.getByText("1 variante choisie, non enregistrée", { exact: true }).waitFor();
    await ajouter.click();
    await choisir("B", "z-ouest");
    await variantes.getByText("Cette zone est déjà choisie.", { exact: true }).waitFor();
    await choisir("B", "z-est");
    await exact(resumeDe(variantes), "2 choisies, 3 au plus");
    await panneau.getByText("2 variantes choisies, non enregistrées", { exact: true }).waitFor();
    assert.equal(await panneau.getByText("Aucune variante définie.", { exact: true }).count(), 0);
    await photos("9-variantes-choisies");

    // Méthode non admise : l'écran le dit, et rien ne se mesure.
    await deplier(criteres);
    await criteres.getByRole("button", { name: "Ajouter un critère", exact: true }).click();
    await criteres.getByLabel("Intitulé", { exact: true }).fill("Critère d’exemple");
    const methode = criteres.getByRole("combobox", { name: "Méthode", exact: true });
    assert.deepEqual([await methode.isDisabled(), await methode.locator("option").allTextContents()], [true, ["Méthode indisponible"]]);
    await sansDebord();
    await photos("10-methode-non-admise");
    await enregistrer(criteres).click();
    await panneau.getByText("Révision lue 2", { exact: true }).waitFor();
    assert.deepEqual(envois.map(e => Object.keys(e)[0]), ["comparaison"], "Aucune mesure sans méthode admise.");
    assert.deepEqual(envois[0].comparaison.variantes, [choixDeVariante({ id: "z-ouest", revision: 1 }), choixDeVariante({ id: "z-est", revision: 3 })]);

    // Méthode admise : une couche se relie au critère, et l'enregistrement lance les mesures avant de créer la révision.
    methodes = [METHODE];
    const relire = async () => { await onglet("Cadrer").click(); await onglet("Comparer").click(); };
    await relire();
    await deplier(criteres);
    await criteres.locator("summary").filter({ hasText: "Critère d’exemple" }).click();
    await methode.and(variantesPage.locator(":enabled")).selectOption(METHODE);
    await criteres.getByText("Choisissez une couche, ou retirez la mesure.", { exact: true }).waitFor();
    const choixCouche = criteres.getByRole("combobox", { name: "Couche et version", exact: true });
    await choixCouche.selectOption("couche-b");
    await criteres.getByText("Emprise couverte non déclarée : ce critère restera « Non évalué ».", { exact: true }).waitFor();
    await choixCouche.selectOption("couche-a");
    await criteres.getByText("Emprise couverte déclarée. Elle est comparée à la zone d’étude à l’enregistrement.", { exact: true }).waitFor();
    await criteres.getByLabel("Poids, premier jeu (0 à 100)", { exact: true }).fill("40");
    await criteres.getByRole("combobox", { name: "Sens", exact: true }).selectOption("maximiser");
    assert.deepEqual([await criteres.getByLabel("Unité", { exact: true }).inputValue(), await criteres.getByLabel("Unité", { exact: true }).getAttribute("readonly")], ["%", ""]);
    await criteres.getByLabel("Repère bas", { exact: true }).fill("0");
    await criteres.getByLabel("Repère haut", { exact: true }).fill("100");
    await sansDebord();
    await photos("11-critere-mesure");
    envois.length = 0;
    await enregistrer(criteres).click();
    await cartes.getByText("Rang sur les critères : 1", { exact: true }).waitFor();
    assert.deepEqual(envois.map(e => e.mesure ? [e.revision, e.mesure.variante.id] : "révision"), [[2, "z-ouest"], [2, "z-est"], "révision"]);
    assert.deepEqual(envois[0].mesure, {
      perimetre: { id: "z-etude", revision: 2 }, variante: { id: "z-ouest", revision: 1 },
      couche: { id: "couche-a", version: "v-couche-a", empreinte: "a".repeat(64) },
    });
    // L'admissibilité reste au-dessus du rang, et n'est jamais affirmée par lui.
    const carteEst = cartes.locator("article").filter({ hasText: "Implantation d’exemple est" });
    assert.deepEqual((await carteEst.locator("p").allTextContents()).map(t => t.replace(/\s/g, " ")), ["Contraintes dures : aucune saisie", "Score : 75 %", "Rang sur les critères : 1"]);
    await preuves.locator("summary").first().click();
    await preuves.getByText("± 0,04 point, précision de la mesure", { exact: true }).first().waitFor();
    assert.equal(await preuves.locator(".as-comparaison-table-scroll").evaluate(e => e.scrollWidth > e.clientWidth), false);
    await sansDebord();
    await memesParts([25, 75]);
    await photos("12-mesures-classees");
    // L16-5.2 : changer le mode, la vue ou la palette ne lance aucune mesure de variante ni aucune révision.
    const envoisAvantPresentation = envois.length;
    await variantesPage.route(url => url.pathname === "/geodata/api/colorgram/palettes", r => r.fulfill({ json: { palettes: [], limite: 200 } }));
    await onglet("Analyser").click();
    await changerModeEtVue(studio);
    await onglet("Présenter").click();
    await studio.getByRole("tablist", { name: "Présenter", exact: true }).getByRole("tab", { name: "Colorgram", exact: true }).click();
    await changerPalette(studio.getByRole("tabpanel", { name: "Colorgram", exact: true }));
    await onglet("Comparer").click();
    await cartes.getByText("Rang sur les critères : 1", { exact: true }).waitFor();
    assert.equal(envois.length, envoisAvantPresentation, "changer le mode, la vue ou la palette ne lance aucune mesure de variante");
    // La base commune se lit par ses noms ; ce qui manque est dit, et aucun identifiant n'est montré.
    const base = preuves.locator("details").filter({ has: variantesPage.locator("summary", { hasText: "Détails de la base commune" }) });
    await base.locator("summary").click();
    const lignesBase = async () => (await base.locator("dl").first().locator("dd").allTextContents()).map(t => t.replace(/\s/g, " "));
    assert.deepEqual(await lignesBase(), [
      "Zone d’exemple, révision 2", "Part couverte par une couche, révision 1", "Projection à surfaces égales (EPSG:6933)",
      "Couche d’exemple · v2, 2025", "Source de la couche d’exemple", "Licence d’exemple", "2025", "Non déclaré", "100 %",
    ]);
    assert.doesNotMatch(await base.innerText(), /z-etude|mesure-z|qualite|droits|emprise-|v-couche/);
    await sansDebord();
    await photos("20-base-commune");
    await base.locator("summary").click();

    // Un écart plus petit que la précision des deux mesures ne départage pas.
    valeurs.set("z-est", 25.06);
    await deplier(criteres);
    await criteres.locator("summary").filter({ hasText: "Critère d’exemple" }).click();
    await criteres.getByLabel("Poids, premier jeu (0 à 100)", { exact: true }).fill("50");
    await enregistrer(criteres).click();
    await cartes.getByText("Rang sur les critères : 1, à égalité", { exact: true }).nth(1).waitFor();
    await photos("13-egalite");

    // Une variante hors de la zone d'étude : son motif reste affiché, et la révision est créée avec les autres mesures.
    await deplier(variantes);
    await ajouter.click();
    await choisir("C", "z-nord");
    envois.length = 0;
    await enregistrer(variantes).click();
    await variantes.getByText("Cette zone sort de la zone d’étude.", { exact: true }).waitFor();
    await panneau.getByText("Révision lue 5", { exact: true }).waitFor();
    assert.equal(envois.length, 4);
    await exact(resumeDe(variantes), "À corriger : 1");

    // Une zone révisée se signale ; sa nouvelle révision n'est prise que sur demande.
    zones[1] = zoneGeoData("z-ouest", 2, "Implantation d’exemple ouest");
    await relire();
    await exact(resumeDe(variantes), "À corriger : 1");
    // La comparaison scellée reste telle quelle, et dit la révision qui a servi.
    const carteOuest = cartes.locator("article").filter({ hasText: "Implantation d’exemple ouest" });
    await carteOuest.getByText("Zone révisée depuis. Comparaison enregistrée avec sa révision 1.", { exact: true }).waitFor();
    await carteOuest.getByText("Rang sur les critères : 1, à égalité", { exact: true }).waitFor();
    assert.equal(await cartes.getByText(/^Zone révisée depuis/).count(), 1);
    await deplier(variantes);
    await variantes.getByText("Cette zone est maintenant à la révision 2.", { exact: true }).waitFor();
    await sansDebord();
    await photos("14-refus");
    await variantes.getByRole("button", { name: "Prendre la révision 2", exact: true }).click();
    await exact(resumeDe(variantes), "À corriger : 1");
    await variantes.getByRole("button", { name: "Retirer", exact: true }).nth(2).click();
    await exact(resumeDe(variantes), "2 choisies, 3 au plus");
    assert.equal(await enregistrer(variantes).isEnabled(), true);
    await enregistrer(variantes).click();
    await panneau.getByText("Révision lue 6", { exact: true }).waitFor();

    // « Comparer avec la zone actuelle » crée une nouvelle comparaison ; l'ancienne révision ne change pas.
    const actuelle = panneau.getByRole("button", { name: "Comparer avec la zone actuelle", exact: true });
    assert.equal(await actuelle.count(), 0);
    const avant = JSON.stringify(etudes.get("79").at(-1));
    zones[1] = zoneGeoData("z-ouest", 3, "Implantation d’exemple ouest");
    await relire();
    await actuelle.waitFor();
    await exact(resumeDe(variantes), "Zone révisée : 1");
    await sansDebord();
    await photos("16-zone-actuelle");
    envois.length = 0;
    await actuelle.click();
    await panneau.getByText("Révision lue 7", { exact: true }).waitFor();
    await actuelle.waitFor({ state: "detached" });
    assert.deepEqual(envois.map(e => e.mesure ? [e.mesure.variante.id, e.mesure.variante.revision] : "révision"), [["z-ouest", 3], ["z-est", 3], "révision"]);
    assert.equal(JSON.stringify(etudes.get("79").at(-2)), avant);
    assert.equal(await cartes.getByText(/^Zone révisée depuis/).count(), 0);

    // Contraintes dures : un contrôle admis à part, un seuil saisi par la personne, jamais proposé.
    const contraintes = panneau.getByTestId("studio05-contraintes-dures");
    const ajouterContrainte = contraintes.getByRole("button", { name: "Ajouter une contrainte", exact: true });
    await exact(resumeDe(contraintes), "Aucune contrainte saisie");
    await deplier(contraintes);
    await contraintes.getByText("Le contrôle des contraintes dures n’est pas encore admis.", { exact: true }).waitFor();
    assert.equal(await ajouterContrainte.isDisabled(), true);
    methodes = [...methodes, "seuil-emprise-couche-sur-variante/1"];
    zones.push(zoneGeoData("z-sud", 1, "Implantation d’exemple sud"));
    for (const [id, valeur] of [["z-ouest", 62.4], ["z-est", 12.5], ["z-sud", 21.07]]) valeurs.set(id, valeur);
    await relire();
    await deplier(contraintes);
    await ajouterContrainte.click();
    await exact(resumeDe(contraintes), "À corriger : 1");
    await exact(resumeDe(criteres), "Évalués : 1 · Total 50 points");
    const plis = contraintes.locator("details");
    const deplierContrainte = async () => {
      await deplier(contraintes);
      if (!(await plis.first().evaluate(e => e.open))) await plis.first().locator(":scope > summary").click();
    };
    const seuil = contraintes.getByLabel("Seuil en %", { exact: true });
    const condition = contraintes.getByRole("combobox", { name: "Condition", exact: true });
    assert.deepEqual([await condition.inputValue(), await seuil.inputValue()], ["", ""], "Aucune condition ni aucun seuil proposé.");
    for (const motif of ["Choisissez une couche, ou retirez cette contrainte.", "Choisissez « Au plus » ou « Au moins ».", "Saisissez un nombre de 0 à 100."]) {
      await contraintes.getByText(motif, { exact: true }).waitFor();
    }
    assert.equal(await enregistrer(contraintes).isDisabled(), true);
    await sansDebord();
    await photos("17-contrainte-a-corriger");
    await contraintes.getByRole("combobox", { name: "Couche et version", exact: true }).selectOption("couche-a");
    await condition.selectOption("<=");
    await seuil.fill("0");
    await contraintes.getByText("Une variante qui ne fait que toucher la couche reste « Non évaluée ».", { exact: true }).waitFor();
    await seuil.fill("30");
    await exact(resumeDe(contraintes), "Non évaluées : 1");
    await deplier(variantes);
    await ajouter.click();
    await choisir("C", "z-sud");
    envois.length = 0;
    await enregistrer(contraintes).click();
    await panneau.getByText("Révision lue 8", { exact: true }).waitFor();
    // Le critère et la contrainte lisent la même couche : trois mesures, pas six.
    assert.equal(envois.filter(e => e.mesure).length, 3);
    assert.deepEqual(envois.at(-1).comparaison.contraintes.map(c => c.controle), [{ type: "seuil", comparateur: "<=", seuil: 30, unite: "%" }]);
    await exact(resumeDe(contraintes), "Non respectées : 1 · Respectées : 2");
    const carte = nom => cartes.locator("article").filter({ hasText: nom });
    const lignesDe = async nom => (await carte(nom).locator("p").allTextContents()).map(t => t.replace(/\s/g, " "));
    assert.deepEqual(await lignesDe("Implantation d’exemple ouest"), ["Écartée par une contrainte", "Couche d’exemple : 62,40 %, au plus 30 %"]);
    assert.deepEqual(await lignesDe("Implantation d’exemple est"), ["Contraintes dures : respectées", "Score : 12,5 %", "Rang sur les critères : 2"]);
    await deplierContrainte();
    await contraintes.getByText("Non respectée. Cette variante est écartée.", { exact: true }).waitFor();
    await contraintes.getByText("La source renseigne toute la zone d’étude.", { exact: true }).waitFor();
    await sectionDe(variantes).evaluate(e => { e.open = false; });
    await sansDebord();
    await memesParts([62.4, 12.5, 21.07]);
    await photos("18-variante-ecartee");

    // Aperçu : même cadre pour toutes les cartes, et une description pour qui ne voit pas le dessin.
    const legende = cartes.locator("xpath=..").getByRole("list", { name: "Légende des aperçus", exact: true });
    assert.equal(await cartes.getByRole("img").count(), 3);
    assert.deepEqual(await cartes.locator(".as-apercu > svg").evaluateAll(e => [...new Set(e.map(x => x.getAttribute("viewBox")))]), ["0 0 400 210"]);
    assert.deepEqual(await legende.locator("li").allTextContents(), ["Variante", "Zone d’étude", "Couche d’exemple · v2, 2025"]);
    // La barre d'échelle est à l'échelle du dessin : 100 m valent le quart du cadre de 400 m.
    const parts = await cartes.locator(".as-apercu").evaluateAll(figures => figures.map(f =>
      Math.round(1000 * f.querySelector(".as-apercu-echelle i").getBoundingClientRect().width / f.querySelector("svg").getBoundingClientRect().width)));
    assert.deepEqual(parts, [250, 250, 250]);
    const image = carte("Implantation d’exemple ouest").getByRole("img", { name: "Aperçu de Implantation d’exemple ouest, nord en haut.", exact: true });
    const description = await image.evaluate(e => document.getElementById(e.getAttribute("aria-describedby")).textContent.replace(/\s/g, " "));
    assert.equal(description, "La variante mesure environ 100 m d’ouest en est et 80 m du sud au nord. Elle est à l’ouest du cadre.");
    secondeCouche = [{ etat: "trop_detaillee", titre: "Seconde couche d’exemple", libelle: "v1, 2024" }];

    // Trop proche du seuil : ni écartée ni validée, et son classement reste suspendu.
    const reprendre = async (nouveau, revision, ...lues) => {
      for (const [id, valeur] of lues) valeurs.set(id, valeur);
      await deplierContrainte();
      await seuil.fill(nouveau);
      await enregistrer(contraintes).click();
      await panneau.getByText(`Révision lue ${revision}`, { exact: true }).waitFor();
    };
    periodeSource = "non-declaree";
    couches[0].version.licence = null;
    await reprendre("30,5", 9, ["z-ouest", 25], ["z-est", 30.52], ["z-sud", 60]);
    await exact(resumeDe(contraintes), "Non respectées : 1 · Non évaluées : 1");
    assert.deepEqual(await lignesDe("Implantation d’exemple est"),
      ["Admissibilité : Non évaluée", "Une contrainte dure reste non évaluée.", "Couche d’exemple : 30,52 %, au plus 30,5 %"]);
    await deplierContrainte();
    await panneau.getByText("Trop détaillée pour l’aperçu : couche non dessinée.", { exact: true }).waitFor();
    await contraintes.getByText("La mesure est trop proche du seuil pour trancher.", { exact: true }).waitFor();
    await sansDebord();
    await memesParts([25, 30.52, 60]);
    await photos("19-trop-proche-du-seuil");
    await relire();
    await base.locator("dl").first().waitFor({ state: "attached" });
    assert.deepEqual((await lignesBase()).slice(4, 7), ["Source de la couche d’exemple", "Non déclaré", "Non déclaré"]);
    await reprendre("30", 10, ["z-est", 25.06]);
    // À la relecture, la section et chacune de ses contraintes sont pliées, avec leur résumé.
    await ouvrir("79", "Étude des variantes");
    await exact(resumeDe(contraintes), "Non respectées : 1 · Respectées : 2");
    assert.equal(await contraintes.locator("details[open]").count(), 0);
    await deplier(contraintes);
    await exact(contraintes.locator("details .as-section-ligne"), "Au plus 30 % · Non respectées : 1");
    // Un retrait s'annule jusqu'à l'enregistrement.
    await deplierContrainte();
    await contraintes.getByRole("button", { name: "Retirer cette contrainte", exact: true }).click();
    await exact(resumeDe(contraintes), "Aucune contrainte saisie");
    await contraintes.getByRole("button", { name: "Rétablir cette contrainte", exact: true }).click();
    await exact(resumeDe(contraintes), "Non respectées : 1 · Respectées : 2");
    zones[1] = zoneGeoData("z-ouest", 4, "Implantation d’exemple ouest");
    console.log("Studio 05 variantes : choix, méthode non admise puis admise, mesures, égalité, refus, zone révisée, contraintes dures et aperçu vérifiés.");

    // Même écran en anglais, sans texte d'interface resté en français.
    await variantesPage.evaluate(() => localStorage.setItem("fadi.langue", "en"));
    await variantesPage.goto(new URL("/studio/analyse-sites?onglet=cadrer", baseComparaison).href);
    await studio.locator("summary").filter({ hasText: /^Studies/ }).click();
    await studio.getByLabel("Choose a study", { exact: true }).selectOption("79");
    await studio.locator("fieldset > button").filter({ hasText: /^Open$/ }).first().click();
    await onglet("Compare").click();
    await panneau.getByText("Rank on the criteria: 1, tied", { exact: true }).first().waitFor();
    await panneau.locator("details").evaluateAll(sections => { for (const section of sections) section.open = true; });
    await variantes.getByText("This area is now at revision 4.", { exact: true }).waitFor();
    await panneau.getByRole("button", { name: "Compare with the current area", exact: true }).waitFor();
    await criteres.getByText("Measurement, optional", { exact: true }).waitFor();
    await panneau.getByText("Ruled out by a constraint", { exact: true }).waitFor();
    // La zone « ouest » est passée à la révision 4 : son ancien contour n'est plus dessiné, les autres restent.
    await panneau.getByText("The outline of revision 3 is not kept.", { exact: true }).waitFor();
    await cartes.getByRole("img", { name: "Preview of Implantation d’exemple est, north at the top.", exact: true }).waitFor();
    assert.equal(await cartes.getByRole("img").count(), 2);
    await deplierContrainte();
    await contraintes.getByText("Not met. This variant is ruled out.", { exact: true }).waitFor();
    await exact(cartes.locator("p"), "Couche d’exemple : 60.00%, at most 30%");
    const interfaceAnglaise = await panneau.evaluate(element => {
      const copie = element.cloneNode(true);
      for (const donnee of copie.querySelectorAll('[translate="no"]')) donnee.remove();
      return copie.textContent;
    });
    assert.doesNotMatch(interfaceAnglaise, /variantes? |mesures? |précision|égalité|révision|repère|poids|contrainte|seuil|au plus|au moins/i);
    assert.doesNotMatch(await panneau.evaluate(element => element.textContent), /\d\s%/, "Un seul format de pourcentage en anglais.");
    if (OUT) for (const width of [1280, 390]) await photo(variantesPage, "15-anglais", "en", width);
  } finally {
    await variantesPage.close();
  }

  const etudesPage = await browser.newPage({ serviceWorkers: "block" });
  try {
    await servicesDeRecette(etudesPage);
    await etudesPage.addInitScript(() => {
      window.impressionsStudio05 = [];
      window.referencesImprimeesStudio05 = [];
      window.print = () => {
        window.impressionsStudio05.push(document.querySelector("[data-impression-revision]")?.textContent ?? null);
        // Contre-revue du 22.12.2026 (P2) : ce que la feuille montre vraiment, un <details> plié ne s'imprimant pas.
        const codes = [...document.querySelectorAll("[data-impression-revision] details code")];
        window.referencesImprimeesStudio05.push({ total: codes.length, visibles: codes.filter(code => code.checkVisibility()).length });
        window.dispatchEvent(new Event("afterprint"));
      };
    });
    const racineEtudes = "/studio05/api/studies";
    const id = "41";
    const chemin = racineEtudes + "/" + id;
    const idLiee = "51";
    const cheminLiee = racineEtudes + "/" + idLiee;
    const versions = new Map();
    const versionsLiees = new Map();
    const sourcesLiees = [
      { id: "version-liee-b", revision: "b".repeat(64) },
      { id: "version-liee-a", revision: "a".repeat(64) },
    ];
    let retrait = false;
    let tete = 0;
    const copies = new Map();
    let attendreLecture = null;
    const lectures = [];
    const exportations = [];
    const telechargements = [];
    const appelsInattendus = [];
    const rattachements = [];
    const apercus = [];
    // Geste « Rattacher à un projet » joué sur l'étude liée : rattachement servi après le PUT, corps du PUT relevé.
    const PROJET_LIVRER = { id: "p-livrer", code: "P.905", name: "Projet de recette Livrer", role: "proprietaire" };
    let rattacheeLiee = false;
    const rattachementsPoses = [];
    etudesPage.on("download", (fichier) => telechargements.push(fichier.suggestedFilename()));
    const projetsEtudes = [];
    etudesPage.on("request", (req) => {
      const path = new URL(req.url()).pathname;
      if (req.resourceType() === "fetch" && /^\/projects(?:\/|$)/.test(path)) projetsEtudes.push(path);
    });
    await etudesPage.route((url) => url.pathname === racineEtudes || url.pathname.startsWith(racineEtudes + "/"), async (r) => {
      if (await sansScenario(r)) return;
      const req = r.request();
      const path = new URL(req.url()).pathname;
      const method = req.method();
      if (method === "GET" && path === racineEtudes) {
        const studies = tete === 0 ? [] : [{ id, revision: tete, nom: versions.get(tete).configuration.cadre.nom }];
        if (versionsLiees.size) {
          const revision = versionsLiees.size;
          studies.push({ id: idLiee, revision, nom: versionsLiees.get(revision).configuration.cadre.nom });
        }
        for (const copie of copies.values()) {
          studies.push({ id: copie.id, revision: 1, nom: copie.configuration.cadre.nom });
        }
        await r.fulfill({ json: { studies } });
        return;
      }
      if (method === "POST" && path === racineEtudes) {
        const { configuration, sources, creationId } = req.postDataJSON();
        if (tete === 0) {
          tete = 1;
          versions.set(1, { id, revision: 1, configuration, sources });
          const liee = structuredClone(configuration);
          liee.references = [{ id: sourcesLiees[1].id, titre: "Source qualifiée", empreinte: sourcesLiees[1].revision }];
          for (const revision of [1, 2]) {
            const variante = {
              ...liee,
              cadre: { ...liee.cadre, nom: "Étude avec sources, cadrage " + revision },
              formulaire: { ...liee.formulaire, nom: "Étude avec sources, formulaire " + revision },
            };
            versionsLiees.set(revision, { id: idLiee, revision, configuration: variante, sources: sourcesLiees });
          }
          await r.fulfill({ status: 201, json: { id, revision: 1 } });
          return;
        }
        const precedente = copies.get(creationId);
        if (precedente) {
          await r.fulfill({ json: { id: precedente.id, revision: 1 } });
          return;
        }
        const copie = { id: String(42 + copies.size), revision: 1, configuration, sources };
        copies.set(creationId, copie);
        if (copies.size === 1) {
          // L'écriture est engagée, mais la réponse reçue invite à retenter le même geste.
          await r.fulfill({ status: 500, json: { error: "internal_error" } });
          return;
        }
        await r.fulfill({ status: 201, json: { id: copie.id, revision: 1 } });
        return;
      }
      if (method === "PUT" && path === chemin) {
        const { expectedRevision, configuration, sources } = req.postDataJSON();
        if (expectedRevision !== tete) {
          await r.fulfill({ status: 409, json: { error: "revision_conflict", revision: tete } });
          return;
        }
        tete += 1;
        versions.set(tete, {
          id, revision: tete, configuration: { ...configuration, extension: { conservee: true } }, sources,
        });
        await r.fulfill({ json: { id, revision: tete } });
        return;
      }
      if (path === cheminLiee && method === "PUT") {
        if (retrait) {
          await r.fulfill({ status: 422, json: { error: "source_reference_unavailable" } });
          return;
        }
        const { expectedRevision, configuration, sources } = req.postDataJSON();
        if (expectedRevision !== versionsLiees.size) {
          await r.fulfill({ status: 409, json: { error: "revision_conflict", revision: versionsLiees.size } });
          return;
        }
        const revision = versionsLiees.size + 1;
        versionsLiees.set(revision, { id: idLiee, revision, configuration, sources });
        await r.fulfill({ json: { id: idLiee, revision } });
        return;
      }
      if (method === "GET" && path.endsWith("/export")) {
        exportations.push(path);
        const match = path.match(/\/studies\/(\d+)\/versions\/(\d+)\/export$/);
        if (match?.[1] === idLiee) {
          await r.fulfill({ status: 422, json: { error: "source_reference_unavailable" } });
          return;
        }
        if (match?.[1] === id && versions.has(Number(match[2]))) {
          await r.fulfill({ json: versions.get(Number(match[2])) });
          return;
        }
      }
      if (method === "GET" && (path === cheminLiee || path.startsWith(cheminLiee + "/versions/"))) {
        if (retrait) {
          await r.fulfill({ status: 422, json: { error: "source_reference_unavailable" } });
          return;
        }
        const revision = path === cheminLiee ? versionsLiees.size : Number(path.slice((cheminLiee + "/versions/").length));
        const stockee = versionsLiees.get(revision);
        await r.fulfill(stockee ? { json: stockee } : { status: 404, json: { error: "not_found" } });
        return;
      }
      const version = path.startsWith(chemin + "/versions/") ? Number(path.slice((chemin + "/versions/").length)) : null;
      if (method === "GET" && (path === chemin || versions.has(version))) {
        lectures.push(path);
        if (attendreLecture && !(await attendreLecture)) return;
        await r.fulfill({ json: versions.get(version ?? tete) });
        return;
      }
      if (method === "PUT" && path === cheminLiee + "/rattachement") {
        rattachementsPoses.push(req.postDataJSON());
        rattacheeLiee = true;
        await r.fulfill({ json: { projet: PROJET_LIVRER.id } });
        return;
      }
      if (method === "GET" && path === cheminLiee + "/rattachement" && rattacheeLiee) {
        rattachements.push(path);
        await r.fulfill({ json: { projet: PROJET_LIVRER.id, projetCode: PROJET_LIVRER.code, projetNom: PROJET_LIVRER.name,
          rattachee: true, lecture: true, ecriture: true, diffusion: false } });
        return;
      }
      if (method === "GET" && path === cheminLiee + "/publications" && rattacheeLiee) {
        await r.fulfill({ json: { revisionCourante: null, publications: [] } });
        return;
      }
      // ASP-L14a : Livrer lit le rattachement de l'étude enregistrée (autonome ici). La liste des projets n'est lue que sur
      // le geste « Rattacher à un projet » (joué plus bas sur l'étude liée) : l'invariant « aucune requête de projet » tient.
      if (method === "GET" && (path === chemin + "/rattachement" || path === cheminLiee + "/rattachement")) {
        rattachements.push(path);
        await r.fulfill({ json: { projet: null, projetCode: null, projetNom: null, rattachee: false, lecture: false, ecriture: false, diffusion: false } });
        return;
      }
      // Zone d'étude (22.12.2026) : Livrer lit l'aperçu de la publication de la révision ouverte ; ces études n'ont pas
      // de zone d'étude GeoData, l'aperçu les dit publiables sans zone.
      if (method === "GET" && /^\/apercu-publication\/[1-9]\d*$/.test(path.startsWith(cheminLiee + "/") ? path.slice(cheminLiee.length) : path.startsWith(chemin + "/") ? path.slice(chemin.length) : "")) {
        apercus.push(path);
        await r.fulfill({ json: { publiable: true } });
        return;
      }
      appelsInattendus.push({ method, path });
      await r.fulfill({ status: 404, json: { error: "not_found" } });
    });

    const cadrer = etudesPage.locator(".analyse-sites");
    const nom = cadrer.getByLabel("Nom de l’étude", { exact: true });
    const sommaire = cadrer.locator("summary").filter({ hasText: /^Études/ });
    const panneau = sommaire.locator("xpath=..");
    const choisir = panneau.getByLabel("Choisir une étude", { exact: true });
    const enregistrer = panneau.getByRole("button", { name: "Enregistrer", exact: true });
    const rouvrir = panneau.getByRole("button", { name: "Ouvrir", exact: true }).first();
    const historique = panneau.getByRole("group", { name: "Historique des révisions", exact: true });
    const etat = panneau.getByRole("status");
    const apercu = panneau.locator('article[aria-label="Lecture seule"]');
    const action = async (method, path, clic) => {
      const [response] = await Promise.all([
        etudesPage.waitForResponse((r) => r.request().method() === method && new URL(r.url()).pathname === path),
        clic(),
      ]);
      return response;
    };
    const lireTelechargement = async (fichier) => {
      let texte = "";
      const flux = await fichier.createReadStream();
      flux.setEncoding("utf8");
      for await (const morceau of flux) texte += morceau;
      return JSON.parse(texte);
    };
    const saisir = async (valeur) => {
      await nom.fill(valeur);
      await cadrer.getByRole("button", { name: "Enregistrer le cadrage", exact: true }).click();
    };
    const attendreNom = async (attendu) => {
      const champ = await nom.elementHandle();
      try {
        await etudesPage.waitForFunction(({ champ, attendu }) => champ.value === attendu, { champ, attendu });
      } finally {
        await champ.dispose();
      }
    };

    await etudesPage.goto((process.env.BASE_URL ?? "http://localhost:3001") + "/studio/analyse-sites?onglet=cadrer");
    await sommaire.click();
    const premierNom = "Étude de recette, première révision";
    const premierBrouillon = "Saisie non confirmée, première révision";
    const secondNom = "Étude de recette, deuxième révision";
    await saisir(premierNom);
    await nom.fill(premierBrouillon);
    const creation = await action("POST", racineEtudes, () => enregistrer.click());
    assert.equal(creation.status(), 201);
    const corpsCreation = creation.request().postDataJSON();
    assert.deepEqual(Object.keys(corpsCreation).sort(), ["configuration", "creationId", "sources"]);
    assert.equal(typeof corpsCreation.creationId, "string");
    assert.ok(corpsCreation.creationId.length);
    assert.equal(corpsCreation.configuration.cadre.nom, premierNom);
    assert.equal(corpsCreation.configuration.formulaire.nom, premierBrouillon);
    assert.deepEqual(corpsCreation.sources, []);
    await choisir.selectOption(id);

    await saisir(secondNom);
    const update = await action("PUT", chemin, () => enregistrer.click());
    assert.equal(update.status(), 200);
    const corpsUpdate = update.request().postDataJSON();
    assert.deepEqual(Object.keys(corpsUpdate).sort(), ["configuration", "expectedRevision", "requestId", "sources"]);
    assert.equal(corpsUpdate.expectedRevision, 1);
    assert.equal(typeof corpsUpdate.requestId, "string");
    assert.ok(corpsUpdate.requestId.length);
    assert.equal(corpsUpdate.configuration.cadre.nom, secondNom);
    assert.equal(corpsUpdate.configuration.formulaire.nom, secondNom);
    assert.deepEqual(corpsUpdate.sources, []);

    await etudesPage.reload();
    await nom.waitFor();
    assert.notEqual(await nom.inputValue(), secondNom, "L’ouverture d’une étude doit rester explicite après rechargement.");
    await sommaire.click();
    await choisir.selectOption(id);
    assert.deepEqual(lectures, []);
    const lecture = await action("GET", chemin, () => rouvrir.click());
    assert.equal(lecture.status(), 200);
    await attendreNom(secondNom);
    await etat.filter({ hasText: /^Enregistré$/ }).waitFor();

    await historique.getByLabel("Révision", { exact: true }).fill("1");
    const lectureHistorique = await action("GET", chemin + "/versions/1", () =>
      historique.getByRole("button", { name: "Ouvrir", exact: true }).click(),
    );
    assert.equal(lectureHistorique.status(), 200);
    await attendreNom(premierBrouillon);
    assert.equal((await action("GET", chemin, () => rouvrir.click())).status(), 200);
    await attendreNom(secondNom);

    // Une lecture entamée avant une saisie ne remplace pas cette dernière.
    let libererLecture;
    attendreLecture = new Promise((resolve) => { libererLecture = resolve; });
    const envoiLecture = etudesPage.waitForRequest((r) => r.method() === "GET" && new URL(r.url()).pathname === chemin);
    await rouvrir.click();
    await envoiLecture;
    await nom.fill("Saisie pendant la lecture");
    libererLecture(true);
    attendreLecture = null;
    await etat.filter({ hasText: /^Lecture impossible\.$/ }).waitFor();
    assert.equal(await nom.inputValue(), "Saisie pendant la lecture");

    const navigation = cadrer.getByRole("navigation");
    await navigation.getByRole("link", { name: /Livrer/ }).click();
    // Étude non rattachée : le geste est proposé, la liste des projets n'est pas lue tant qu'il n'est pas fait. La
    // section Projet est pliée par défaut (règle du 22.12.2026) : son résumé dit l'état, on l'ouvre pour agir.
    const sectionProjet = cadrer.locator('details[data-livrer-section="projet"]');
    await sectionProjet.locator("summary").filter({ hasText: "Non rattachée" }).waitFor();
    assert.equal(await sectionProjet.evaluate((d) => d.open), false, "Section Projet pliée par défaut.");
    await ouvrirSection(sectionProjet);
    await cadrer.getByRole("button", { name: "Rattacher à un projet", exact: true }).waitFor();
    assert.ok(rattachements.includes(chemin + "/rattachement"));
    assert.ok(apercus.length > 0, "Livrer lit l'aperçu de la publication de la révision ouverte.");
    assert.deepEqual(projetsEtudes, []);
    const imprimer = cadrer.getByRole("button", { name: "Imprimer le dossier", exact: true });
    const exporterRevision = cadrer.getByRole("button", { name: "Exporter la révision JSON", exact: true });
    const exporterBrouillon = cadrer.getByRole("button", { name: "Exporter le brouillon JSON", exact: true });
    const cheminExport = chemin + "/versions/2/export";
    assert.equal((await action("GET", cheminExport, () => imprimer.click())).status(), 200);
    await etudesPage.waitForFunction(() => window.impressionsStudio05.length === 1);
    const impressions = await etudesPage.evaluate(() => window.impressionsStudio05);
    assert.match(impressions[0], /Étude de recette, deuxième révision/);
    assert.doesNotMatch(impressions[0], /Saisie pendant la lecture/);
    const [referencesImprimees] = await etudesPage.evaluate(() => window.referencesImprimeesStudio05);
    assert.equal(referencesImprimees.visibles, referencesImprimees.total, "Aucune référence pliée sur la feuille imprimée.");
    const [fichierRevision, exportRevision] = await Promise.all([
      etudesPage.waitForEvent("download"),
      action("GET", cheminExport, () => exporterRevision.click()),
    ]);
    assert.equal(exportRevision.status(), 200);
    assert.equal(fichierRevision.suggestedFilename(), "studio-05-revision-2.json");
    assert.deepEqual(await lireTelechargement(fichierRevision), versions.get(2));

    await navigation.getByRole("link", { name: /Cadrer/ }).click();
    await choisir.selectOption(id);
    const interrompreLecture = async (abandonner, revenir) => {
      let liberer;
      attendreLecture = new Promise((resolve) => { liberer = resolve; });
      const ouverte = etudesPage.waitForRequest((r) => r.method() === "GET" && new URL(r.url()).pathname === chemin);
      await rouvrir.click();
      await ouverte;
      const annulation = etudesPage.waitForEvent("requestfailed", {
        predicate: (r) => r.method() === "GET" && new URL(r.url()).pathname === chemin,
      });
      await abandonner();
      await annulation;
      liberer(false);
      attendreLecture = null;
      await revenir();
      await choisir.selectOption(id);
      assert.equal(await nom.inputValue(), "Saisie pendant la lecture");
    };
    await interrompreLecture(() => sommaire.click(), () => sommaire.click());
    await interrompreLecture(
      () => navigation.getByRole("link", { name: /Analyser/ }).click(),
      () => navigation.getByRole("link", { name: /Cadrer/ }).click(),
    );

    const nomLocal = "Cadrage à conserver après le conflit";
    const formulaireLocal = "Saisie à conserver après le conflit";
    await saisir(nomLocal);
    await nom.fill(formulaireLocal);
    const autreVersion = structuredClone(versions.get(2));
    autreVersion.revision = 3;
    autreVersion.configuration.cadre.nom = "Révision d’une autre session";
    autreVersion.configuration.formulaire.nom = autreVersion.configuration.cadre.nom;
    versions.set(3, autreVersion);
    tete = 3;
    const refus = await action("PUT", chemin, () => enregistrer.click());
    assert.equal(refus.status(), 409);
    const corpsRefus = refus.request().postDataJSON();
    assert.equal(corpsRefus.expectedRevision, 2);
    assert.ok(corpsRefus.requestId && corpsRefus.requestId !== corpsUpdate.requestId);
    assert.equal(corpsRefus.configuration.cadre.nom, nomLocal);
    assert.equal(corpsRefus.configuration.formulaire.nom, formulaireLocal);
    assert.deepEqual(corpsRefus.configuration.extension, { conservee: true });
    await etat.filter({ hasText: /^Conflit de révision\. Le brouillon est conservé\.$/ }).waitFor();
    assert.equal(await nom.inputValue(), formulaireLocal);
    const saisiePoursuivie = "Saisie poursuivie après le conflit";
    await nom.fill(saisiePoursuivie);
    const revision = historique.getByLabel("Révision", { exact: true });
    assert.equal(await revision.getAttribute("max"), "3");

    // Le GET de tête annonce une nouvelle version même lorsque la liste est encore à r3.
    const nouvelleTete = structuredClone(autreVersion);
    nouvelleTete.revision = 4;
    nouvelleTete.configuration.cadre.nom = "Révision suivante d’une autre session";
    nouvelleTete.configuration.formulaire.nom = nouvelleTete.configuration.cadre.nom;
    versions.set(4, nouvelleTete);
    tete = 4;
    const lectureConcurrente = await action("GET", chemin, () => rouvrir.click());
    assert.equal(lectureConcurrente.status(), 200);
    await apercu.getByRole("heading", { name: "Lecture seule / Révision 4" }).waitFor();
    assert.match(await apercu.innerText(), /Révision suivante d’une autre session/);
    assert.equal(await revision.getAttribute("max"), "4");
    assert.equal(await nom.inputValue(), saisiePoursuivie);
    assert.equal(await cadrer.locator("header").getByRole("link", { name: nomLocal }).count(), 1);

    await revision.fill("1");
    const lectureAncienne = await action("GET", chemin + "/versions/1", () =>
      historique.getByRole("button", { name: "Ouvrir", exact: true }).click(),
    );
    assert.equal(lectureAncienne.status(), 200);
    await apercu.getByRole("heading", { name: "Lecture seule / Révision 1" }).waitFor();
    assert.match(await apercu.innerText(), /Saisie non confirmée, première révision/);
    assert.equal(await nom.inputValue(), saisiePoursuivie);
    await apercu.getByRole("button", { name: "Annuler", exact: true }).click();
    await apercu.waitFor({ state: "hidden" });
    assert.equal(await nom.inputValue(), saisiePoursuivie);

    const dupliquer = panneau.getByRole("button", { name: "Dupliquer", exact: true });
    const premiereCopie = await action("POST", racineEtudes, () => dupliquer.click());
    assert.equal(premiereCopie.status(), 500);
    await etat.filter({ hasText: /^Enregistrement impossible\.$/ }).waitFor();
    const repriseCopie = await action("POST", racineEtudes, () => dupliquer.click());
    assert.equal(repriseCopie.status(), 200);
    assert.equal(repriseCopie.request().postDataJSON().creationId, premiereCopie.request().postDataJSON().creationId);
    assert.equal(repriseCopie.request().postDataJSON().configuration.cadre.nom, nomLocal);
    assert.equal(repriseCopie.request().postDataJSON().configuration.formulaire.nom, saisiePoursuivie);
    assert.deepEqual(repriseCopie.request().postDataJSON().configuration.extension, { conservee: true });
    assert.equal(await nom.inputValue(), saisiePoursuivie);

    const copiesHistoriques = [];
    for (const indice of [0, 1]) {
      await navigation.getByRole("link", { name: /Analyser/ }).click();
      await (await listeFamilles(cadrer)).getByRole("button").nth(indice).click();
      await navigation.getByRole("link", { name: /Cadrer/ }).click();
      await choisir.selectOption(id);
      await revision.fill("1");
      const lecture = await action("GET", chemin + "/versions/1", () =>
        historique.getByRole("button", { name: "Ouvrir", exact: true }).click(),
      );
      assert.equal(lecture.status(), 200);
      await attendreNom(premierBrouillon);
      const duplication = await action("POST", racineEtudes, () => dupliquer.click());
      assert.equal(duplication.status(), 201);
      await etat.filter({ hasText: /^Enregistré$/ }).waitFor();
      copiesHistoriques.push(duplication.request().postDataJSON().configuration);
    }
    assert.equal(Object.hasOwn(copiesHistoriques[0], "famille"), false);
    assert.deepEqual(copiesHistoriques[0], copiesHistoriques[1]);

    await choisir.selectOption(idLiee);
    await revision.fill("1");
    const histoireLiee = await action("GET", cheminLiee + "/versions/1", () =>
      historique.getByRole("button", { name: "Ouvrir", exact: true }).click(),
    );
    assert.equal(histoireLiee.status(), 200);
    await attendreNom("Étude avec sources, formulaire 1");
    const copieLiee = await action("POST", racineEtudes, () => dupliquer.click());
    assert.equal(copieLiee.status(), 201);
    assert.deepEqual(copieLiee.request().postDataJSON().sources, sourcesLiees);
    assert.deepEqual(copieLiee.request().postDataJSON().configuration.references,
      versionsLiees.get(1).configuration.references);
    await etat.filter({ hasText: /^Enregistré$/ }).waitFor();

    await choisir.selectOption(idLiee);
    assert.equal((await action("GET", cheminLiee, () => rouvrir.click())).status(), 200);
    await attendreNom("Étude avec sources, formulaire 2");
    await saisir("Cadrage avec sources enregistré");
    const miseAJourLiee = await action("PUT", cheminLiee, () => enregistrer.click());
    assert.equal(miseAJourLiee.status(), 200);
    assert.equal(miseAJourLiee.request().postDataJSON().expectedRevision, 2);
    assert.deepEqual(miseAJourLiee.request().postDataJSON().sources, sourcesLiees);
    await etat.filter({ hasText: /^Enregistré$/ }).waitFor();
    const nomBrouillonExporte = "Formulaire pour l’aller-retour local";
    await nom.fill(nomBrouillonExporte);

    await navigation.getByRole("link", { name: /Livrer/ }).click();
    await etudesPage.emulateMedia({ media: "print" });
    assert.equal(await cadrer.locator(".as-paper").evaluate(el => getComputedStyle(el).visibility), "hidden");
    await etudesPage.emulateMedia({ media: null });
    const interdit = cheminLiee + "/versions/3/export";
    const nbTelechargements = telechargements.length;
    for (const bouton of [exporterRevision, imprimer]) {
      const refusExport = await action("GET", interdit, () => bouton.click());
      assert.equal(refusExport.status(), 422);
      await cadrer.getByRole("alert").filter({ hasText: /^Export impossible\.$/ }).waitFor();
    }
    assert.equal(telechargements.length, nbTelechargements);
    assert.deepEqual(await etudesPage.evaluate(() => window.impressionsStudio05), impressions);
    const nbExportations = exportations.length;
    const [fichierBrouillon] = await Promise.all([etudesPage.waitForEvent("download"), exporterBrouillon.click()]);
    assert.equal(fichierBrouillon.suggestedFilename(), "studio-05-brouillon.json");
    const documentBrouillon = await lireTelechargement(fichierBrouillon);
    assert.equal(documentBrouillon.statut, "Brouillon, non exporté");
    assert.equal(documentBrouillon.cadre.nom, "Cadrage avec sources enregistré");
    assert.equal(documentBrouillon.formulaire.nom, nomBrouillonExporte);
    assert.deepEqual(documentBrouillon.references, []);
    assert.equal(exportations.length, nbExportations);

    // Geste « Rattacher à un projet » : la liste des projets n'est lue qu'au clic, une fois par clic. Premier essai en
    // échec (alerte, bouton conservé), nouvel essai réussi (seuls les projets modifiables), puis PUT du projet choisi.
    assert.deepEqual(projetsEtudes, []);
    const reponsesProjets = [
      { status: 500, json: { error: "internal_error" } },
      { json: [PROJET_LIVRER, { id: "p-lecteur", code: "P.906", name: "Projet en lecture", role: "lecteur" }] },
    ];
    await etudesPage.route((url) => url.pathname === "/projects", (r) => r.fulfill(reponsesProjets.shift() ?? { status: 500, json: {} }));
    await ouvrirSection(cadrer.locator('details[data-livrer-section="projet"]'));
    const gesteRattacher = cadrer.getByRole("button", { name: "Rattacher à un projet", exact: true });
    await gesteRattacher.click();
    await cadrer.getByRole("alert").filter({ hasText: /^Lecture des projets impossible\. Réessayez\.$/ }).waitFor();
    assert.deepEqual(projetsEtudes, ["/projects"]);
    await gesteRattacher.click();
    const choixProjet = cadrer.getByRole("combobox", { name: "Projet de rattachement", exact: true });
    await choixProjet.waitFor();
    assert.deepEqual(projetsEtudes, ["/projects", "/projects"]);
    assert.equal(await cadrer.getByRole("alert").filter({ hasText: /^Lecture des projets impossible/ }).count(), 0);
    assert.deepEqual(await choixProjet.locator("option").evaluateAll((os) => os.map((o) => o.value)), ["", PROJET_LIVRER.id]);
    await choixProjet.selectOption(PROJET_LIVRER.id);
    // Le rattachement est définitif : la confirmation le dit et nomme le projet ; renoncer n'envoie rien.
    const rattacher = cadrer.getByRole("button", { name: "Rattacher au projet", exact: true });
    const confirmation = etudesPage.getByRole("dialog", { name: "Rattacher définitivement l’étude ?", exact: true });
    await rattacher.click();
    await confirmation.getByText("Ce rattachement est définitif : l’étude ne pourra plus être détachée ni changer de projet.", { exact: true }).waitFor();
    await confirmation.getByText("Projet de recette Livrer (P.905)", { exact: true }).waitFor();
    await confirmation.locator("[data-annuler]").click();
    await confirmation.waitFor({ state: "detached" });
    assert.deepEqual(rattachementsPoses, []);
    assert.equal(await choixProjet.inputValue(), PROJET_LIVRER.id);
    await rattacher.click();
    const pose = await action("PUT", cheminLiee + "/rattachement", () => confirmation.locator("[data-confirm]").click());
    assert.equal(pose.status(), 200);
    assert.deepEqual(rattachementsPoses, [{ projectId: PROJET_LIVRER.id }]);
    // Résumé de la section Projet : le nom, puis le code (consigne du 22.12.2026).
    await cadrer.locator('details[data-livrer-section="projet"] > summary').getByText("Projet de recette Livrer (P.905)", { exact: true }).waitFor();
    // Le projet rattaché est nommé par le rattachement relu, sans nouvelle lecture de la liste des projets.
    assert.deepEqual(projetsEtudes, ["/projects", "/projects"]);
    assert.equal(reponsesProjets.length, 0);

    await navigation.getByRole("link", { name: /Cadrer/ }).click();
    await choisir.selectOption(idLiee);
    retrait = true;
    await saisir("Cadrage local après retrait");
    await nom.fill("Formulaire local après retrait");
    const lieeRetiree = await action("PUT", cheminLiee, () => enregistrer.click());
    assert.equal(lieeRetiree.status(), 422);
    assert.equal(lieeRetiree.request().postDataJSON().expectedRevision, 3);
    await etat.filter({ hasText: /^Enregistrement refusé\. Le brouillon reste non enregistré\.$/ }).waitFor();
    assert.equal(await nom.inputValue(), "Formulaire local après retrait");
    assert.equal((await action("GET", cheminLiee, () => rouvrir.click())).status(), 422);
    await etat.filter({ hasText: /^Étude indisponible\.$/ }).waitFor();
    assert.equal(await nom.inputValue(), "Formulaire local après retrait");
    assert.equal(await cadrer.locator("header").getByRole("link", { name: "Cadrage local après retrait" }).count(), 1);

    await cadrer.getByLabel("Importer une configuration").setInputFiles({
      name: "studio-05-brouillon.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(documentBrouillon)),
    });
    await cadrer.getByRole("button", { name: "Remplacer le brouillon", exact: true }).click();
    await attendreNom(nomBrouillonExporte);
    assert.equal(await cadrer.locator("header").getByRole("link", { name: "Cadrage avec sources enregistré" }).count(), 1);
    assert.equal(await panneau.evaluate(el => el.open), false);

    assert.deepEqual(appelsInattendus, []);
    // Les deux seules lectures de /projects sont celles du geste joué plus haut.
    assert.deepEqual(projetsEtudes, ["/projects", "/projects"]);
    console.log("Studio 05 L03A : sauvegarde, réouverture, historique et conservation de la saisie après conflit vérifiés.");
  } finally {
    await etudesPage.close();
  }

  const referencesPage = await browser.newPage({ serviceWorkers: "block" });
  try {
    await servicesDeRecette(referencesPage);
    await referencesPage.addInitScript(() => {
      window.appelsImpressionStudio05 = 0;
      window.print = () => {
        window.appelsImpressionStudio05++;
        window.dispatchEvent(new Event("afterprint"));
      };
    });
    const racineGeo = "/geodata/api";
    const etudes = "/studio05/api/studies";
    const id = "61";
    const etude = etudes + "/" + id;
    const sansDeclaration = { id: "lien-sans-declaration", revision: "1".repeat(64) };
    const sourceSite = { id: "source-du-site-v1", revision: "2".repeat(64) };
    const v1 = { id: "source-choisie-v1", revision: "3".repeat(64) };
    const v2 = { id: "source-choisie-v2", revision: "4".repeat(64) };
    const reg = { id: "document-ancien", titre: "Fiche documentaire importée", empreinte: "5".repeat(64) };
    const epingle = {
      camera: { lon: -55, lat: 22, zoom: 1 },
      code: "XX", marqueur: "", categorie: "geo", pays: "XX", notice: "",
      catalogue: { id: "catalogue-epingle", revision: "1" },
    };
    const canonique = (valeur) => JSON.stringify(valeur, (_cle, champ) =>
      champ && typeof champ === "object" && !Array.isArray(champ)
        ? Object.fromEntries(Object.keys(champ).sort().map(cle => [cle, champ[cle]]))
        : champ);
    const documentLecture = {
      format: "geodata.reference-site/1", constitueeLe: "2026-01-01T10:00:00.000Z",
      entree: {
        nature: "point", repere: "geographic", crs: "EPSG:4326",
        point: { lon: 1, lat: 2 }, geometrie: { type: "Point", coordinates: [1, 2] },
      },
      lectures: [], exclusions: [],
    };
    const lectureAuthentique = document => ({
      ...document, empreinte: createHash("sha256").update(canonique(document)).digest("hex"),
    });
    const lecture = lectureAuthentique({
      ...documentLecture, entree: {
        ...documentLecture.entree, nature: "unite",
        unite: { coucheId: "unite-couche-recette", code: "unite-code-recette" }, rayonM: 150,
      },
    });
    const exterieur = [[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]];
    const trou = [[1, 1], [1, 2], [2, 2], [2, 1], [1, 1]];
    const autre = [[6, 0], [7, 0], [7, 1], [6, 1], [6, 0]];
    const referenceSite = {
      format: "geodata.reference-site/2",
      lecture: lectureAuthentique({
        ...documentLecture, entree: {
          ...documentLecture.entree, nature: "zone", zoneId: "zone-reprise-recette", rayonM: 0,
        },
      }),
      perimetres: [
        { id: "p1", revision: "r1", role: "zone-etude", qualification: "Déclaration de recette", source: sourceSite,
          geometrie: { repere: "geographic", type: "Polygon", coordinates: [exterieur, trou] } },
        { id: "p2", revision: "r2", role: "zone-etude", qualification: "Déclaration de recette", source: sourceSite,
          geometrie: { repere: "geographic", type: "MultiPolygon", coordinates: [[exterieur, trou], [autre]] } },
      ],
    };
    const initial = (numero, site) => ({
      schema: "studio05-brouillon/1",
      cadre: { nom: "Cadrage n" + numero, question: "", territoire: "", phase: "Opportunité", scenario: "A" },
      formulaire: { nom: "Formulaire n" + numero, question: "", territoire: "", phase: "Opportunité", scenario: "A" },
      revision: 20 + numero,
      references: [{ id: sourceSite.id, titre: "Source de site", empreinte: sourceSite.revision }],
      poids: [35, 30, 20, 15], contraintes: true, mode: "Environnemental", vue: "Perspective",
      couleurs: { Bâti: "#c8c0b4", Végétation: "#a1b59a", Eau: "#b5d3d6", Voirie: "#e5e2db" },
      recit: [], referenceSite: site,
      extension: { transformations: [{ methode: "Déclarée dans la fixture" }] },
      ...(numero === 2 ? { globe: epingle } : {}),
    });
    const r1 = initial(1, lecture);
    const r2 = initial(2, referenceSite);
    const revisions = new Map([
      [1, { id, revision: 1, configuration: r1, sources: [sansDeclaration, sourceSite] }],
      [2, { id, revision: 2, configuration: r2, sources: [sansDeclaration, sourceSite] }],
    ]);
    let tete = 2;
    let active = v1;
    let escamotee = false;
    const couche = (source) => ({
      id: "couche-" + source.id,
      titre: "Couche de recette", version: {
        id: source.id, libelle: source.id, empreinte: source.revision, etat: "publiee",
        droits: { consultation: "autorise", stockage: "autorise", export: "refuse" },
        source: { titre: "Ressource GeoData de recette" },
        ...(source.id === v1.id ? {
          qualification: { etat: "provisoire", motif: "Qualification de recette", decision: "D-GD-54" },
        } : {}),
      },
    });
    const requetes = [];
    referencesPage.on("request", req => requetes.push(new URL(req.url()).pathname));
    await referencesPage.route(url => url.pathname === racineGeo + "/registre-sources", r => r.fulfill({
      json: { registre: { sources: [{
        id: reg.id, producteur: "Producteur", jeu_ou_service: "Fiche documentaire du registre",
        niveau_preuve: "Notice", licence_indicative: "Licence",
      }] } },
    }));
    await referencesPage.route(url => url.pathname === racineGeo + "/catalogue", r => {
      const url = new URL(r.request().url());
      const version = url.searchParams.get("version");
      const couches = version === null ? [couche(active)] : version === sourceSite.id ? [couche(sourceSite)] : [];
      return r.fulfill({ json: { couches, suivant: null } });
    });
    await referencesPage.route(url => url.pathname.startsWith("/studio05/api/catalogues/catalogue-epingle/"), r =>
      r.fulfill({ status: 404, json: { error: "not_found" } }));
    await referencesPage.route(url => url.pathname.startsWith(racineGeo + "/couches/"), r => {
      const path = new URL(r.request().url()).pathname;
      if (path.endsWith("couche-" + v1.id) && !escamotee) return r.fulfill({ json: couche(v1) });
      return r.fulfill({ status: 404, json: { error: "not_found" } });
    });
    await referencesPage.route(url => url.pathname === etudes || url.pathname.startsWith(etudes + "/"), async r => {
      if (await sansScenario(r)) return;
      const req = r.request(), path = new URL(req.url()).pathname;
      if (req.method() === "GET" && path === etudes) {
        return r.fulfill({ json: { studies: [{ id, revision: tete, nom: revisions.get(tete).configuration.cadre.nom }] } });
      }
      if (req.method() === "GET" && path === etude) return r.fulfill({ json: revisions.get(tete) });
      if (req.method() === "GET" && path === etude + "/versions/2/export") {
        return r.fulfill({ status: 422, json: { error: "source_reference_unavailable" } });
      }
      const historique = path.match(/\/versions\/(\d+)$/);
      if (req.method() === "GET" && historique && revisions.has(Number(historique[1]))) {
        return r.fulfill({ json: revisions.get(Number(historique[1])) });
      }
      if (req.method() === "PUT" && path === etude) {
        if ((req.postDataBuffer()?.length ?? 0) > 256 * 1024) {
          return r.fulfill({ status: 413, json: { error: "payload_too_large" } });
        }
        const { configuration, sources, expectedRevision } = req.postDataJSON();
        if (expectedRevision !== tete) return r.fulfill({ status: 409, json: { error: "revision_conflict", revision: tete } });
        if (escamotee && sources.some(source => source.id === v1.id)) {
          return r.fulfill({ status: 422, json: { error: "source_reference_unavailable" } });
        }
        tete++;
        revisions.set(tete, { id, revision: tete, configuration, sources });
        return r.fulfill({ json: { id, revision: tete } });
      }
      return r.fulfill({ status: 404, json: { error: "not_found" } });
    });

    await referencesPage.goto((process.env.BASE_URL ?? "http://localhost:3001") + "/studio/analyse-sites?onglet=cadrer");
    const studio = referencesPage.locator(".analyse-sites");
    const panneau = studio.locator("summary").filter({ hasText: /^Études/ }).locator("xpath=..");
    const onglets = studio.getByRole("navigation");
    const nom = studio.getByLabel("Nom de l’étude", { exact: true });
    await studio.getByLabel("Importer une configuration").setInputFiles({
      name: "ancienne-configuration.json", mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ ...r1, references: [reg] })),
    });
    await studio.getByRole("button", { name: "Remplacer le brouillon", exact: true }).click();
    await onglets.getByRole("link", { name: /Livrer/ }).click();
    const sourcesRetenues = studio.getByRole("list", { name: "Sources retenues" });
    // Aucune source : la rubrique le dit (« Aucune source retenue. »), sans liste vide sous son titre.
    await studio.locator('.as-page[data-onglet="livrer"] .as-paper').getByText("Aucune source retenue.", { exact: true }).waitFor();
    assert.equal(await sourcesRetenues.count(), 0);
    await onglets.getByRole("link", { name: /Données/ }).click();
    const aQualifier = studio.getByRole("listitem").filter({ hasText: reg.titre });
    await aQualifier.getByText("À qualifier", { exact: true }).waitFor();
    await aQualifier.getByRole("button", { name: "Vérifier la version", exact: true }).click();
    await studio.getByRole("alert").filter({ hasText: /^Référence indisponible\.$/ }).waitFor();
    await aQualifier.getByText("À qualifier", { exact: true }).waitFor();
    await onglets.getByRole("link", { name: /Cadrer/ }).click();
    assert.equal(await nom.inputValue(), "Formulaire n1");
    await panneau.locator("summary").click();
    await panneau.getByLabel("Choisir une étude", { exact: true }).selectOption(id);
    const historique = panneau.getByRole("group", { name: "Historique des révisions", exact: true });
    await historique.getByLabel("Révision", { exact: true }).fill("1");
    await historique.getByRole("button", { name: "Ouvrir", exact: true }).click();
    await studio.getByText("geodata.reference-site/1", { exact: true }).waitFor();
    assert.equal(await nom.inputValue(), "Formulaire n1");
    assert.equal(await studio.locator("header").getByRole("link", { name: "Cadrage n1" }).count(), 1);
    await studio.getByText("Périmètres non évalués.", { exact: true }).waitFor();
    const site = studio.locator(".as-site-reference");
    await site.getByText("unite-couche-recette", { exact: true }).waitFor();
    await site.getByText("unite-code-recette", { exact: true }).waitFor();
    await site.getByText("150 m", { exact: true }).waitFor();
    await panneau.getByRole("button", { name: "Ouvrir", exact: true }).first().click();
    await studio.getByText("geodata.reference-site/2", { exact: true }).waitFor();
    assert.equal(await nom.inputValue(), "Formulaire n2");
    assert.equal(await studio.locator("header").getByRole("link", { name: "Cadrage n2" }).count(), 1);
    assert.equal(await site.getByText("Zone d’étude", { exact: true }).count(), 2);
    await site.getByText("zone-reprise-recette", { exact: true }).waitFor();
    await site.getByText("0 m", { exact: true }).waitFor();

    await onglets.getByRole("link", { name: /Livrer/ }).click();
    const paireSite = sourceSite.id + " / " + sourceSite.revision;
    // Visa du 22.12.2026 : la liste ne montre que les titres ; identifiants et révisions sont dans « Références
    // techniques », pliée par défaut.
    await sourcesRetenues.getByRole("listitem").last().waitFor();
    assert.equal(await sourcesRetenues.locator("code").count(), 0, "Aucun identifiant dans la liste des sources.");
    const referencesSources = studio.locator(".as-page[data-onglet=\"livrer\"] details[data-references-sources]");
    assert.equal(await referencesSources.evaluate((d) => d.open), false, "Références techniques pliées par défaut.");
    await referencesSources.locator("summary").click();
    const pairesLivrees = referencesSources.locator("code");
    await pairesLivrees.last().waitFor();
    assert.deepEqual(await pairesLivrees.allTextContents(), [sansDeclaration.id + " / " + sansDeclaration.revision, paireSite]);
    const [refusImpression] = await Promise.all([
      referencesPage.waitForResponse(r => r.request().method() === "GET" &&
        new URL(r.url()).pathname === etude + "/versions/2/export"),
      studio.getByRole("button", { name: "Imprimer le dossier", exact: true }).click(),
    ]);
    assert.equal(refusImpression.status(), 422);
    await studio.getByRole("alert").filter({ hasText: /^Export impossible\.$/ }).waitFor();
    assert.equal(await referencesPage.evaluate(() => window.appelsImpressionStudio05), 0);
    for (const [lien, idOnglet, selecteur, texte] of [
      [/Cadrer/, "cadrer", ".as-site-reference", null],
      [/Données/, "donnees", "fieldset ul li code", paireSite],
      // Visa du 22.12.2026 : l'identifiant d'une source n'est plus lu qu'ouvert dans « Références techniques ».
      [/Livrer/, "livrer", "details[data-references-sources] code", paireSite],
    ]) {
      await onglets.getByRole("link", { name: lien }).click();
      const pageOnglet = studio.locator(`.as-page[data-onglet="${idOnglet}"]`);
      await pageOnglet.getByRole("heading", { level: 1 }).waitFor();
      if (idOnglet === "livrer") {
        const references = pageOnglet.locator("details[data-references-sources]");
        if (!await references.evaluate((d) => d.open)) await references.locator("summary").click();
      }
      const elements = pageOnglet.locator(selecteur);
      const cible = texte === null ? elements : elements.filter({ hasText: texte });
      await cible.waitFor();
      assert.equal(await cible.count(), 1, idOnglet);

      await referencesPage.emulateMedia({ media: "print" });
      await referencesPage.waitForFunction(({ idOnglet, selecteur, texte }) => {
        const pageOnglet = document.querySelector(`.analyse-sites .as-page[data-onglet="${idOnglet}"]`);
        const titre = pageOnglet?.querySelector("h1");
        if (!titre || getComputedStyle(titre).visibility !== "hidden") return false;
        const cibles = Array.from(pageOnglet.querySelectorAll(selecteur))
          .filter(element => texte === null || element.textContent.trim() === texte);
        return cibles.length === 1 && getComputedStyle(cibles[0]).visibility === "hidden";
      }, { idOnglet, selecteur, texte });
      await referencesPage.emulateMedia({ media: null });
    }

    await onglets.getByRole("link", { name: /Globe/ }).click();
    // L16-2 : une étude qui a épinglé un catalogue rouvre son globe ; la version perdue est dite, sans toucher à l'étude.
    await studio.getByText("La version du catalogue retenue par l’étude n’est plus disponible.", { exact: true }).waitFor();
    assert.equal(await studio.locator("canvas").count(), 1);
    assert.equal(await studio.getByRole("button", { name: "Territoire de recette", exact: true }).getAttribute("aria-pressed"), "true");
    assert.ok(requetes.includes("/studio05/api/catalogues/catalogue-epingle/versions/1"));
    assert.ok(!requetes.includes("/studio05/api/catalogues/actif"));

    await onglets.getByRole("link", { name: /Données/ }).click();
    await studio.getByText("Fiche documentaire du registre", { exact: true }).waitFor();
    const ficheSite = studio.getByRole("listitem").filter({ hasText: paireSite });
    await ficheSite.getByText("Source de site", { exact: true }).waitFor();
    await ficheSite.getByRole("button", { name: "Vérifier la version", exact: true }).click();
    await studio.getByRole("status").filter({ hasText: /^Titre actualisé selon GeoData\.$/ }).waitFor();
    await ficheSite.getByText("Ressource GeoData de recette", { exact: true }).waitFor();
    const select = studio.getByLabel("Choisir une version GeoData", { exact: true });
    await select.selectOption("couche-" + v1.id);
    active = v2;
    await studio.getByRole("button", { name: "Retenir la référence", exact: true }).click();
    const ficheRetenue = studio.getByRole("listitem").filter({ hasText: v1.id + " / " + v1.revision });
    await ficheRetenue.getByText("Source provisoire", { exact: true }).waitFor();
    assert.equal(await aQualifier.count(), 0);
    assert.ok(requetes.includes(racineGeo + "/couches/couche-" + v1.id));
    assert.ok(!requetes.includes(racineGeo + "/couches/couche-" + v2.id));

    await onglets.getByRole("link", { name: /Livrer/ }).click();
    await sourcesRetenues.getByText("Source provisoire", { exact: true }).waitFor();
    const referencesV1 = studio.locator(".as-page[data-onglet=\"livrer\"] details[data-references-sources]");
    if (!await referencesV1.evaluate((d) => d.open)) await referencesV1.locator("summary").click();
    await referencesV1.locator("code").filter({ hasText: v1.id + " / " + v1.revision }).waitFor();
    await onglets.getByRole("link", { name: /Cadrer/ }).click();
    assert.equal(await nom.inputValue(), "Formulaire n2");
    const [reponse] = await Promise.all([
      referencesPage.waitForResponse(r => r.request().method() === "PUT" && new URL(r.url()).pathname === etude),
      panneau.getByRole("button", { name: "Enregistrer", exact: true }).click(),
    ]);
    assert.equal(reponse.status(), 200);
    const ecriture = reponse.request().postDataJSON();
    assert.equal(ecriture.expectedRevision, 2);
    assert.deepEqual(ecriture.sources, [sansDeclaration, sourceSite, v1]);
    assert.deepEqual(ecriture.configuration.referenceSite, referenceSite);
    assert.deepEqual(ecriture.configuration.extension, r2.extension);
    assert.deepEqual(ecriture.configuration.globe, epingle);
    assert.equal(ecriture.configuration.cadre.nom, "Cadrage n2");
    assert.equal(ecriture.configuration.formulaire.nom, "Formulaire n2");
    assert.equal(ecriture.configuration.revision, 22);
    assert.ok(!requetes.some(path => /^\/projects(?:\/|$)/.test(path)));

    await onglets.getByRole("link", { name: /Données/ }).click();
    escamotee = true;
    await select.selectOption("couche-" + v2.id);
    await studio.getByRole("button", { name: "Retenir la référence", exact: true }).click();
    await studio.getByRole("alert").filter({ hasText: /^Référence indisponible\.$/ }).waitFor();
    await studio.getByText(v1.id + " / " + v1.revision, { exact: true }).waitFor();
    assert.equal(await studio.getByText(v2.id + " / " + v2.revision, { exact: true }).count(), 0);
    await onglets.getByRole("link", { name: /Cadrer/ }).click();
    await nom.fill("Formulaire préservé après retrait");
    const [retrait] = await Promise.all([
      referencesPage.waitForResponse(r => r.request().method() === "PUT" && new URL(r.url()).pathname === etude),
      panneau.getByRole("button", { name: "Enregistrer", exact: true }).click(),
    ]);
    assert.equal(retrait.status(), 422);
    assert.deepEqual(retrait.request().postDataJSON().sources, [sansDeclaration, sourceSite, v1]);
    assert.equal(await nom.inputValue(), "Formulaire préservé après retrait");

    const entreeReservee = lectureAuthentique({
      ...documentLecture, entree: { ...documentLecture.entree, extension: { projectId: null } },
    });
    const rejetImport = studio.getByRole("alert").filter({ hasText: /^Configuration invalide\. Le brouillon est conservé\.$/ });
    const reprendreSite = studio.getByRole("button", { name: "Reprendre la référence de site", exact: true });
    const importerSite = document => studio.getByLabel("Importer une configuration").setInputFiles({
      name: "reference-de-site.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(document)),
    });
    for (const document of [entreeReservee, { ...referenceSite, lecture: entreeReservee }]) {
      await importerSite(document);
      await rejetImport.waitFor();
      assert.equal(await reprendreSite.count(), 0);
      await site.getByText("zone-reprise-recette", { exact: true }).waitFor();
      assert.equal(await nom.inputValue(), "Formulaire préservé après retrait");
      await importerSite(referenceSite);
      await reprendreSite.click();
      await rejetImport.waitFor({ state: "hidden" });
    }

    await studio.getByLabel("Importer une configuration").setInputFiles({
      name: "site-invalide.json", mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ ...lecture, empreinte: "0".repeat(64) })),
    });
    await studio.getByRole("alert").filter({ hasText: /^Configuration invalide\. Le brouillon est conservé\.$/ }).waitFor();
    assert.equal(await nom.inputValue(), "Formulaire préservé après retrait");
    await studio.getByText("geodata.reference-site/2", { exact: true }).waitFor();
    await studio.getByLabel("Importer une configuration").setInputFiles({
      name: "reference-de-site.json", mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(lecture)),
    });
    await reprendreSite.waitFor();
    await studio.locator(".as-site-reference").getByText("geodata.reference-site/2", { exact: true }).waitFor();
    await reprendreSite.click();
    await studio.locator(".as-site-reference").getByText("geodata.reference-site/1", { exact: true }).waitFor();
    assert.equal(await nom.inputValue(), "Formulaire préservé après retrait");

    const anneauDense = Array.from({ length: 10_000 }, (_valeur, i) => {
      const angle = i * 2 * Math.PI / 10_000;
      return [10 + Math.cos(angle), 10 + Math.sin(angle)];
    });
    anneauDense.push(anneauDense[0]);
    const siteDense = {
      ...referenceSite,
      perimetres: [{
        ...referenceSite.perimetres[0],
        geometrie: { repere: "geographic", type: "Polygon", coordinates: [anneauDense] },
      }],
    };
    const fichierDense = Buffer.from(JSON.stringify(siteDense));
    assert.ok(fichierDense.length > 256 * 1024 && fichierDense.length < 2_000_000);
    await studio.getByLabel("Importer une configuration").setInputFiles({
      name: "reference-de-site-dense.json", mimeType: "application/json", buffer: fichierDense,
    });
    await reprendreSite.click();
    await studio.locator(".as-site-reference").getByText("geodata.reference-site/2", { exact: true }).waitFor();
    const [taille] = await Promise.all([
      referencesPage.waitForResponse(r => r.request().method() === "PUT" && new URL(r.url()).pathname === etude),
      panneau.getByRole("button", { name: "Enregistrer", exact: true }).click(),
    ]);
    assert.equal(taille.status(), 413);
    await panneau.getByRole("status").filter({ hasText: /^Enregistrement refusé\. Le brouillon reste non enregistré\.$/ }).waitFor();
    assert.equal(await nom.inputValue(), "Formulaire préservé après retrait");
    await studio.locator(".as-site-reference").getByText("geodata.reference-site/2", { exact: true }).waitFor();
  } finally {
    await referencesPage.close();
  }

  const contextePage = await browser.newPage({ serviceWorkers: "block" });
  try {
    await servicesDeRecette(contextePage);
    await contextePage.addInitScript(() => {
      window.dossiersStudio05 = [];
      window.referencesDossiersStudio05 = [];
      window.print = () => {
        window.dossiersStudio05.push(document.querySelector("[data-impression-revision]")?.textContent ?? "");
        window.referencesDossiersStudio05.push([...document.querySelectorAll("[data-impression-revision] details code")]
          .filter(code => code.checkVisibility()).map(code => code.textContent));
        window.dispatchEvent(new Event("afterprint"));
      };
    });
    const etudes = "/studio05/api/studies";
    const chemin = etudes + "/71";
    const site = { id: "site-contexte", revision: "4" };
    const zone = { id: "zone-contexte", revision: "8" };
    const zones = [{ role: "zone-etude", zone }];
    let revisionCourante = 0;
    let zoneModifiee = false;
    const revisions = new Map();
    const parcelle = {
      vertices: [[1_000_000, 2_000_000], [1_000_020, 2_000_000], [1_000_000, 2_000_020]],
      vertexIds: [], crs: "EPSG:26191", units: "m", officialArea: 180,
      parcelNumber: "", commune: "", sourceFile: "plan-recette",
    };
    await contextePage.route("**/sites/api/sites", r => r.fulfill({
      json: { sites: [{ id: site.id, revision: 4, nom: "Site du contexte" }] },
    }));
    await contextePage.route("**/sites/api/sites/site-contexte", r => r.fulfill({
      json: { id: site.id, revision: 4, fiche: { nom: "Site du contexte" }, parcelle, position: { longitude: 1, latitude: 2, source: "Recette", hypothese: false } },
    }));
    await contextePage.route("**/geodata/api/zones", r => r.fulfill({
      json: { zones: [{
        id: zone.id, revision: zoneModifiee ? 9 : 8, nom: "Zone du contexte", nature: "zone", etat: "active",
        crs: "EPSG:4326", provenance: "dessin", provenanceDetail: null, avertissement: "Zone indicative de recette",
        geometrie: zoneModifiee
          ? { type: "Polygon", coordinates: [[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]] }
          : { type: "MultiPolygon", coordinates: [
              [[[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]], [[1, 1], [1, 2], [2, 2], [2, 1], [1, 1]]],
              [[[6, 0], [7, 0], [7, 1], [6, 1], [6, 0]]],
            ] },
        aireM2: 320,
      }] },
    }));

    function contexteDe(selection) {
      return {
        format: "fadi.site-context/1", site: selection.site, transformations: [],
        perimetres: [{
          role: "parcelle-juridique", geometrie: selection.site, repere: { type: "cadastral", crs: parcelle.crs, unite: "m" },
          surfaceDeclaree: { m2: 180, source: selection.site }, surfaceMesuree: { m2: 200, source: selection.site },
        }, ...selection.zones.map(lien => ({
          role: lien.role, geometrie: lien.zone, repere: { type: "geographic", crs: "OGC:CRS84" },
          surfaceDeclaree: null, surfaceMesuree: { m2: 320, source: lien.zone },
        }))],
      };
    }

    await contextePage.route(url => url.pathname === etudes || url.pathname.startsWith(etudes + "/"), async r => {
      if (await sansScenario(r)) return;
      const req = r.request(), path = new URL(req.url()).pathname;
      if (req.method() === "GET" && path === etudes) {
        const resultat = revisions.get(revisionCourante);
        return r.fulfill({ json: { studies: resultat ? [{
          id: "71", revision: revisionCourante, nom: resultat.configuration.cadre.nom,
        }] : [] } });
      }
      if ((req.method() === "POST" && path === etudes) || (req.method() === "PUT" && path === chemin)) {
        const entree = req.postDataJSON();
        let contexteSite = revisions.get(revisionCourante)?.configuration.contexteSite;
        if (Object.hasOwn(entree, "selectionContexte")) {
          contexteSite = entree.selectionContexte === null ? undefined : contexteDe(entree.selectionContexte);
        }
        if (zoneModifiee && contexteSite?.perimetres.some(p => p.geometrie.id === zone.id && p.geometrie.revision === "8")) {
          return r.fulfill({ status: 422, json: { error: "source_reference_unavailable" } });
        }
        const configuration = contexteSite
          ? { ...entree.configuration, schema: "studio05-brouillon/2", contexteSite }
          : entree.configuration;
        revisionCourante++;
        revisions.set(revisionCourante, { id: "71", revision: revisionCourante, configuration, sources: [] });
        return r.fulfill({ status: req.method() === "POST" ? 201 : 200, json: { id: "71", revision: revisionCourante } });
      }
      const version = path.match(/\/versions\/(\d+)(\/export)?$/);
      const resultat = revisions.get(version ? Number(version[1]) : revisionCourante);
      if (!resultat) return r.fulfill({ status: 404, json: { error: "not_found" } });
      const zoneRetenue = resultat.configuration.contexteSite?.perimetres.some(p => p.geometrie.id === zone.id);
      if (version?.[2] && zoneRetenue) {
        return r.fulfill({ status: 422, json: { error: "source_reference_unavailable" } });
      }
      if (zoneModifiee && zoneRetenue) {
        const { contexteSite: _prive, ...configuration } = resultat.configuration;
        return r.fulfill({ json: {
          ...resultat, configuration: { ...configuration, schema: "studio05-brouillon/1" }, contexteIndisponible: true,
        } });
      }
      return r.fulfill({ json: resultat });
    });

    await contextePage.goto((process.env.BASE_URL ?? "http://localhost:3001") + "/studio/analyse-sites?onglet=cadrer");
    const studio = contextePage.locator(".analyse-sites");
    const onglets = studio.getByRole("navigation");
    const onglet = (nom) => onglets.getByRole("link", { name: nom }).click();
    const parr = studio.getByRole("article", { name: "Parcelle juridique", exact: true });
    const zoneEtude = studio.getByRole("article", { name: "Zone d’étude", exact: true });
    const retenu = studio.getByRole("region", { name: "Contexte", exact: true });
    const panneau = studio.locator("summary").filter({ hasText: /^Études/ }).locator("xpath=..");
    const sommaire = panneau.locator("summary");
    const nom = studio.getByLabel("Nom de l’étude", { exact: true });
    const etat = panneau.getByRole("status");
    const sauvegarde = (methode) => Promise.all([
      contextePage.waitForResponse(r => r.request().method() === methode &&
        new URL(r.url()).pathname === (methode === "POST" ? etudes : chemin)),
      panneau.getByRole("button", { name: "Enregistrer", exact: true }).click(),
    ]).then(([r]) => r);
    async function parcelles() {
      await onglet(/Analyser/);
      await (await listeFamilles(studio)).getByRole("button", { name: /Parcelles et repères/ }).click();
      await parr.getByRole("combobox", { name: "Site", exact: true }).selectOption({ label: "Site du contexte / 4" });
      await parr.getByRole("button", { name: "Retenir la référence", exact: true }).waitFor();
    }

    await parcelles();
    await zoneEtude.getByRole("combobox").selectOption({ label: "Zone du contexte / 8" });
    assert.equal(await retenu.count(), 0);
    await onglet(/Cadrer/);
    await nom.fill("Saisie de contexte");
    await sommaire.click();
    const initiale = await sauvegarde("POST");
    assert.equal(initiale.status(), 201);
    assert.ok(!Object.hasOwn(initiale.request().postDataJSON(), "selectionContexte"));
    await etat.filter({ hasText: /^Enregistré$/ }).waitFor();

    await parcelles();
    await parr.getByRole("button", { name: "Retenir la référence", exact: true }).click();
    await zoneEtude.getByRole("combobox").selectOption({ label: "Zone du contexte / 8" });
    await zoneEtude.getByRole("button", { name: "Retenir la référence", exact: true }).click();
    await retenu.getByRole("listitem").filter({ hasText: "Zone du contexte, version 8" }).waitFor();
    await onglet(/Cadrer/);
    const enregistree = await sauvegarde("PUT");
    assert.equal(enregistree.status(), 200);
    assert.deepEqual(enregistree.request().postDataJSON().selectionContexte, { site, zones });
    await etat.filter({ hasText: /^Enregistré$/ }).waitFor();

    await onglet(/Livrer/);
    const [local] = await Promise.all([
      contextePage.waitForEvent("download"),
      studio.getByRole("button", { name: "Exporter le brouillon JSON", exact: true }).click(),
    ]);
    let json = "";
    for await (const morceau of await local.createReadStream()) json += morceau.toString();
    const documentLocal = JSON.parse(json);
    assert.equal(documentLocal.schema, "studio05-brouillon/1");
    assert.ok(!Object.hasOwn(documentLocal, "contexteSite"));
    for (const action of ["Exporter la révision JSON", "Imprimer le dossier"]) {
      const [refus] = await Promise.all([
        contextePage.waitForResponse(r => new URL(r.url()).pathname === chemin + "/versions/2/export"),
        studio.getByRole("button", { name: action, exact: true }).click(),
      ]);
      assert.equal(refus.status(), 422);
      await studio.getByRole("alert").filter({ hasText: /^Export impossible\.$/ }).waitFor();
    }
    assert.deepEqual(await contextePage.evaluate(() => window.dossiersStudio05), []);

    await onglet(/Analyser/);
    await retenu.getByRole("listitem").filter({ hasText: "Zone du contexte, version 8" }).waitFor();
    await contextePage.emulateMedia({ media: "print" });
    await contextePage.waitForFunction(() => {
      const contexte = document.querySelector('.as-page[data-onglet="analyser"] section[aria-label="Contexte"]');
      return contexte && getComputedStyle(contexte).visibility === "hidden";
    });
    await contextePage.emulateMedia({ media: null });

    const situation = studio.getByRole("region", { name: "Situation", exact: true });
    const etatSituation = situation.getByRole("status");
    const vueSituation = studio.locator('.as-page[data-onglet="analyser"] .as-controls label')
      .filter({ hasText: /^Vue/ }).getByRole("combobox");
    const imageSituation = situation.getByRole("img", { name: "Zone du contexte", exact: true });
    const contoursSituation = imageSituation.locator("g[data-zone][data-revision]");
    const legendeSituation = situation.getByText(texteLegendeNonQualifiee, { exact: true });
    const tracesSituation = () => contoursSituation.locator("path").evaluateAll(traces =>
      traces.map(trace => trace.getAttribute("d")),
    );
    await (await listeFamilles(studio)).getByRole("button", { name: /^01\b/ }).click();
    await imageSituation.waitFor({ state: "visible" });
    assert.equal(await vueSituation.inputValue(), "Plan 2D");
    assert.equal(await contoursSituation.getAttribute("data-zone"), zone.id);
    assert.equal(await contoursSituation.getAttribute("data-revision"), zone.revision);
    const tracesRetenues = await tracesSituation();
    assert.deepEqual(tracesRetenues.map(trace => (trace?.match(/M/g) ?? []).length), [2, 1]);
    await legendeSituation.waitFor();

    const sommaireCapacites = situation.locator("summary").filter({ hasText: /^Capacités GDE$/ });
    await sommaireCapacites.click();
    const capacites = sommaireCapacites.locator("xpath=..").getByRole("listitem");
    await capacites.first().getByText("Territoire", { exact: true }).waitFor();
    await capacites.first().getByText("situation", { exact: true }).waitFor();
    await capacites.first().getByText("Plan 2D disponible.", { exact: true }).waitFor();
    assert.equal(await capacites.count(), 36);

    // Vue de biais : le même contour, sans barre d'échelle. Une vue qui n'apporterait rien dit pourquoi.
    await vueSituation.selectOption("Axonométrie");
    await imageSituation.waitFor({ state: "visible" });
    assert.deepEqual(await tracesSituation(), tracesRetenues);
    assert.equal(await imageSituation.locator("text").count(), 0);
    await vueSituation.selectOption("Coupe");
    await etatSituation.filter({ hasText: /^Ce contour est plat : cette vue ne montrerait rien de plus\.$/ }).waitFor();
    assert.equal(await imageSituation.count(), 0);
    await vueSituation.selectOption("Plan 2D");
    await imageSituation.waitFor({ state: "visible" });
    await legendeSituation.waitFor();
    assert.deepEqual(await tracesSituation(), tracesRetenues);

    await contextePage.emulateMedia({ media: "print" });
    try {
      await contextePage.waitForFunction(({ id, revision }) => {
        const groupe = [...document.querySelectorAll('.as-page[data-onglet="analyser"] svg g[data-zone][data-revision]')]
          .find(element => element.dataset.zone === id && element.dataset.revision === revision);
        return groupe && getComputedStyle(groupe).visibility === "hidden";
      }, zone);
    } finally {
      await contextePage.emulateMedia({ media: null });
    }
    await imageSituation.waitFor({ state: "visible" });

    zoneModifiee = true;
    const [lectureSituation] = await Promise.all([
      contextePage.waitForResponse(reponse => new URL(reponse.url()).pathname === "/geodata/api/zones" &&
        reponse.request().method() === "GET"),
      situation.getByRole("button", { name: "Actualiser", exact: true }).click(),
    ]);
    assert.equal(lectureSituation.status(), 200);
    const { zones: zonesRelues } = await lectureSituation.json();
    assert.equal(zonesRelues.find(zoneRelue => zoneRelue.id === zone.id)?.revision, 9);
    await etatSituation.filter({ hasText: /^Référence indisponible\.$/ }).waitFor();
    assert.equal(await imageSituation.count(), 0);
    assert.equal(await legendeSituation.count(), 0);
    await (await listeFamilles(studio)).getByRole("button", { name: /Parcelles et repères/ }).click();
    await onglet(/Cadrer/);
    await nom.fill("Saisie locale conservée");
    assert.equal((await sauvegarde("PUT")).status(), 422);
    await etat.filter({ hasText: /^Enregistrement refusé\./ }).waitFor();
    assert.equal(await nom.inputValue(), "Saisie locale conservée");
    await panneau.locator(":scope > fieldset > button").filter({ hasText: /^Ouvrir$/ }).click();
    await etat.filter({ hasText: /^Enregistré$/ }).waitFor();
    await onglet(/Analyser/);
    await retenu.getByText("Référence indisponible.", { exact: true }).waitFor();
    assert.equal(await retenu.locator("code").count(), 0);
    await retenu.getByRole("button", { name: "Retirer le contexte", exact: true }).click();
    await parcelles();
    await parr.getByRole("button", { name: "Retenir la référence", exact: true }).click();
    await onglet(/Cadrer/);
    const siteSeul = await sauvegarde("PUT");
    assert.equal(siteSeul.status(), 200);
    assert.deepEqual(siteSeul.request().postDataJSON().selectionContexte, { site, zones: [] });
    await etat.filter({ hasText: /^Enregistré$/ }).waitFor();

    await onglet(/Livrer/);
    const [print] = await Promise.all([
      contextePage.waitForResponse(r => new URL(r.url()).pathname === chemin + "/versions/3/export"),
      studio.getByRole("button", { name: "Imprimer le dossier", exact: true }).click(),
    ]);
    assert.equal(print.status(), 200);
    await contextePage.waitForFunction(() => window.dossiersStudio05.length === 1);
    const [dossierImprime] = await contextePage.evaluate(() => window.dossiersStudio05);
    assert.ok(dossierImprime.includes(site.id + " / 4"));
    assert.ok(!dossierImprime.includes(zone.id));
    // Contre-revue du 22.12.2026 : le papier dit de quel site il parle (références ouvertes), sans nom (« Nom non
    // imprimé », jamais un libellé seul), et une liste de sources vide se lit « Aucune source retenue. ».
    const [referencesDossier] = await contextePage.evaluate(() => window.referencesDossiersStudio05);
    assert.ok(referencesDossier.includes(site.id + " / 4"), "Référence du site visible sur la feuille imprimée.");
    assert.ok(dossierImprime.includes("Nom non imprimé"));
    assert.ok(dossierImprime.includes("Aucune source retenue."));
  } finally {
    await contextePage.close();
  }

  const ratiosPage = await browser.newPage({ serviceWorkers: "block" });
  let libererAncienneMesure;
  try {
    await servicesDeRecette(ratiosPage);
    const etudes = "/studio05/api/studies";
    const ratioPath = "/geodata/api/ratios-spatiaux";
    const lancements = [];
    ratiosPage.on("request", requete => {
      const chemin = new URL(requete.url()).pathname;
      if (requete.method() === "POST" && (chemin === ratioPath || chemin === "/geodata/api/analyses" ||
          chemin === "/geodata/api/terrain/profil" || /\/compute(?:\/|$)/.test(chemin))) {
        lancements.push(chemin);
      }
    });
    const site = { id: "site-ratios", revision: "4" };
    const zone = { id: "zone-ratios", revision: "2" };
    const comparaison = { id: "zone-ratios-comparaison", revision: "3" };
    const source = { id: "ratios-v1", revision: "7".repeat(64) };
    const couche = "couche-ratios-v1";
    const references = [{ id: source.id, titre: "Source polygonale épinglée", empreinte: source.revision }];
    const cadre = { nom: "Étude des ratios", question: "", territoire: "", phase: "Opportunité", scenario: "A" };
    const revisions = {
      id: "82", revision: 1, sources: [source],
      configuration: {
        schema: "studio05-brouillon/2", cadre, formulaire: cadre, revision: 1, references, famille: 5,
        poids: [35, 30, 20, 15], contraintes: true, mode: "Environnemental", vue: "Perspective",
        couleurs: { Bâti: "#c8c0b4", Végétation: "#a1b59a", Eau: "#b5d3d6", Voirie: "#e5e2db" },
        recit: [],
        contexteSite: {
          format: "fadi.site-context/1", site, transformations: [],
          perimetres: [["zone-etude", zone], ["comparaison", comparaison]].map(([role, geometrie]) => ({
            role, geometrie, repere: { type: "geographic", crs: "OGC:CRS84" }, surfaceDeclaree: null, surfaceMesuree: null,
          })),
        },
      },
    };
    await ratiosPage.route(url => url.pathname === etudes, r => r.fulfill({
      json: { studies: [{ id: "82", revision: 1, nom: cadre.nom }] },
    }));
    await ratiosPage.route(url => url.pathname === etudes + "/82", r => r.fulfill({ json: revisions }));
    await ratiosPage.route(url => url.pathname === etudes + "/82/scenarios", r => r.fulfill({ json: { scenarios: [] } }));

    const lectures = [];
    await ratiosPage.route(url => url.pathname === "/geodata/api/catalogue", r => {
      const version = new URL(r.request().url()).searchParams.get("version");
      lectures.push(version);
      const native = version === source.id
        ? { id: source.id, empreinte: source.revision, couche, titre: "Couche épinglée" }
        : { id: "ratios-v2", empreinte: "8".repeat(64), couche: "couche-ratios-v2", titre: "Couche courante" };
      return r.fulfill({
        json: { couches: [{
          id: native.couche, titre: native.titre, typeGeometrie: "polygone",
          version: { id: native.id, empreinte: native.empreinte, etat: "publiee", qualification: { etat: "qualifiee" } },
        }], suivant: null },
      });
    });

    const demandes = [];
    const reponseRetardee = new Promise(resolve => { libererAncienneMesure = resolve; });
    const mesure = demande => ({
      definition: {
        id: "emprise-couche-sur-perimetre", version: 1, repere: "EPSG:6933", arrondiAffichage: 2,
        methode: "PostGIS, projection puis intersection et union", toleranceM2: 1e-6,
      },
      resultat: { etat: "mesure", numerateurM2: 66, denominateurM2: 96, nonClasseM2: 30, pourcentage: 68.75 },
      provenance: { ...demande, sourceId: "registre-ratios", periode: null, attribution: "Attribution de la recette" },
    });
    await ratiosPage.route(url => url.pathname === ratioPath, async r => {
      const req = r.request();
      assert.equal(req.method(), "POST");
      const demande = req.postDataJSON();
      demandes.push(demande);
      if (demande.zoneId === comparaison.id) {
        return r.fulfill({ status: 409, json: { error: "revision_conflict" } });
      }
      if (demandes.length === 2) await reponseRetardee;
      try {
        await r.fulfill({ json: mesure(demande) });
      } catch (erreur) {
        // La réponse en attente peut être libérée après l'annulation par le client.
        if (!req.failure()) throw erreur;
      }
    });

    await ratiosPage.goto((process.env.BASE_URL ?? "http://localhost:3001") + "/studio/analyse-sites?onglet=cadrer");
    const studio = ratiosPage.locator(".analyse-sites");
    const panneau = studio.locator("summary").filter({ hasText: /^Études/ }).locator("xpath=..");
    await panneau.locator("summary").click();
    await panneau.getByRole("combobox", { name: "Choisir une étude", exact: true }).selectOption("82");
    await panneau.locator(":scope > fieldset > button").filter({ hasText: /^Ouvrir$/ }).click();
    await panneau.getByRole("status").filter({ hasText: /^Enregistré$/ }).waitFor();
    await studio.getByRole("navigation").getByRole("link", { name: /Analyser/ }).click();
    const panneauRatio = studio.locator(".as-page[data-onglet='analyser']");
    await panneauRatio.getByRole("heading", { name: "Emprise d’une couche dans le périmètre" }).waitFor();
    const perimetre = panneauRatio.getByLabel("Périmètre de mesure", { exact: true });
    await perimetre.selectOption({ label: "Zone d’étude" });
    await panneauRatio.getByLabel("Source retenue", { exact: true }).selectOption({
      label: "Source polygonale épinglée",
    });
    await panneauRatio.getByLabel("Couche polygonale qualifiée", { exact: true }).selectOption(couche);
    assert.deepEqual(lectures, [source.id]);
    assert.deepEqual(demandes, []);

    const bouton = panneauRatio.getByRole("button", { name: "Calculer l’emprise", exact: true });
    const estMesure = r => new URL(r.url()).pathname === ratioPath && r.request().method() === "POST";
    const [reponse] = await Promise.all([ratiosPage.waitForResponse(estMesure), bouton.click()]);
    assert.equal(reponse.status(), 200);
    assert.deepEqual(demandes[0], {
      zoneId: zone.id, revisionZone: 2, coucheId: couche, versionId: source.id, empreinte: source.revision,
    });
    const valeur = (nom) => panneauRatio.getByText(nom, { exact: true }).locator("xpath=following-sibling::dd[1]");
    assert.match(await valeur("Part du périmètre").textContent(), /^68[.,]75\s*%$/);
    assert.match(await valeur("Emprise après union").textContent(), /^66\s*m2$/);
    assert.match(await valeur("Surface du périmètre mesuré").textContent(), /^96\s*m2$/);
    assert.match(await valeur("Surface non classée").textContent(), /^30\s*m2$/);
    await panneauRatio.getByText("Origine de cette valeur", { exact: true }).click();
    await panneauRatio.getByText("registre-ratios / " + couche + " / " + source.id, { exact: true }).waitFor();
    await panneauRatio.getByText(source.revision, { exact: true }).waitFor();
    await panneauRatio.getByText("Attribution de la recette", { exact: true }).waitFor();

    const controles = panneauRatio.locator(".as-controls label");
    const mode = controles.filter({ hasText: /^Mode/ }).getByRole("combobox");
    const vue = controles.filter({ hasText: /^Vue/ }).getByRole("combobox");
    const part = await valeur("Part du périmètre").textContent();
    await mode.selectOption("Volumétrique");
    await vue.selectOption("Plan 2D");
    assert.equal(await mode.inputValue(), "Volumétrique");
    assert.equal(await vue.inputValue(), "Plan 2D");
    assert.equal(await valeur("Part du périmètre").textContent(), part);
    await panneauRatio.getByText("registre-ratios / " + couche + " / " + source.id, { exact: true }).waitFor();
    await panneauRatio.getByText(source.revision, { exact: true }).waitFor();
    assert.deepEqual(lancements, [ratioPath]);

    const mesureEnCours = await Promise.all([
      ratiosPage.waitForRequest(req => new URL(req.url()).pathname === ratioPath && req.method() === "POST"),
      bouton.click(),
    ]).then(([req]) => req);
    const abandon = ratiosPage.waitForEvent("requestfailed", req => req === mesureEnCours);
    await perimetre.selectOption({ label: "Zone de comparaison" });
    await abandon;
    libererAncienneMesure();
    assert.equal(await panneauRatio.getByText("Part du périmètre", { exact: true }).count(), 0);
    const [refus] = await Promise.all([ratiosPage.waitForResponse(estMesure), bouton.click()]);
    assert.equal(refus.status(), 409);
    assert.equal(demandes.at(-1).zoneId, comparaison.id);
    await panneauRatio.getByRole("alert").filter({ hasText: /Une référence a changé/ }).waitFor();
    assert.equal(await panneauRatio.getByText("Part du périmètre", { exact: true }).count(), 0);
    assert.deepEqual(lancements, [ratioPath, ratioPath, ratioPath]);
  } finally {
    libererAncienneMesure?.();
    await ratiosPage.close();
  }
  console.log(
    "Studio 05 : Console, sept onglets, cadrage, récit et dossier vérifiés.",
  );
} finally {
  await browser.close();
}
