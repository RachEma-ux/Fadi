// Parcours J3 (ASP-L08) dans le shell Studio 05 : trajet vers un équipement et offre de services, réponses HTTP de recette.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { changerModeEtVue } from "./lib-studio05-presentation.mjs";
import { listeFamilles } from "./lib-sections-pliees.mjs";

const OUT = process.env.OUT;
if (OUT) mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const largeur of [1280, 390]) {
    const page = await browser.newPage({ serviceWorkers: "block", viewport: { width: largeur, height: largeur === 390 ? 844 : 900 } });
    const requetes = [];
    page.on("request", req => requetes.push({ chemin: new URL(req.url()).pathname, methode: req.method() }));
    await page.route("**/auth/me", r => r.fulfill({
      json: { id: "recette-j3", email: "j3@example.invalid", displayName: "Studio", emailVerified: true },
    }));
    await page.route("**/notifications", r => r.fulfill({ json: { seenAt: null, items: [] } }));

    const version = (periode, etat = "qualifiee", synthetique = false) => ({ periode, synthetique, qualification: { etat }, source: { producteur: "Producteur de recette" } });
    const couche = (id, titre, typeGeometrie, proprietesExposees, v = version("2025")) => ({ id, titre, typeGeometrie, proprietesExposees, version: v });
    // Deux pages de catalogue : la seconde n'est lue que si la première annonce une suite.
    await page.route(u => u.pathname === "/geodata/api/catalogue", r => {
      const debut = new URL(r.request().url()).searchParams.get("debut");
      return r.fulfill({ json: debut === "0" ? { couches: [
        couche("equip", "Équipements scolaires", "point", ["categorie", "portee_service", "horaires", "accessibilite", "noeud_acces", "couche_reseau"]),
        couche("equip-provisoire", "Équipements provisoires", "point", ["categorie", "portee_service"], version("2025", "provisoire")),
        couche("equip-synthetique", "Équipements synthétiques", "point", ["categorie", "portee_service"], version("2025", "qualifiee", true)),
        couche("reseau-temps", "Réseau piéton horaire", "ligne", ["noeud_depart", "noeud_arrivee", "mode", "duree_s"]),
      ], suivant: 200 } : { couches: [
        couche("reseau-longueur", "Réseau piéton", "ligne", ["noeud_depart", "noeud_arrivee", "mode"]),
      ], suivant: null } });
    });
    const sources = [{ source: "Offre scolaire", producteur: "Producteur de recette", version: "v-equip-1", periode: "2025", empreinte: "abc123" }];
    const offre = { nom: "École de recette", categorie: "école", portee: "primaire", horaires: null, accessibilite: "Rampe d’accès" };
    const vides = { ...offre, horaires: "", accessibilite: "   " };
    let params;
    await page.route("**/geodata/api/studio05/mobilite", r => {
      params = r.request().postDataJSON();
      if (params.code === "refuse") return r.fulfill({ status: 403, json: { motif: "usage-refuse" } });
      if (params.code === "vides") return r.fulfill({ json: { methode: "offre", versionMethode: 1, offre: vides, sources } });
      if (params.methode === "offre") return r.fulfill({ json: { methode: "offre", versionMethode: 1, offre, sources } });
      if (params.methode === "directe") return r.fulfill({ json: { methode: "directe", versionMethode: 1, offre, sources, valeur: 155.4, unite: "m" } });
      if (params.depart === "B") return r.fulfill({ json: { methode: params.methode, versionMethode: 1, offre, sources, mode: params.mode, motif: "depart-non-autorise" } });
      if (params.mode === "pmr") return r.fulfill({ json: { methode: params.methode, versionMethode: 1, offre, sources, mode: "pmr", motif: "sans-chemin" } });
      return r.fulfill({ json: { methode: params.methode, versionMethode: 1, offre, mode: params.mode, valeur: 750, unite: "s",
        sources: [...sources, { source: "Réseau piéton", producteur: "Producteur de recette", version: "v-reseau-2", periode: "2024", empreinte: "def456" }] } });
    });
    const site = {
      id: "site-mobilite", revision: 3, liens: [], fiche: { nom: "Site de recette", lieu: "Lieu de recette" },
      parcelle: { vertices: [[1_000_000, 2_000_000], [1_000_020, 2_000_000], [1_000_000, 2_000_020]], vertexIds: [], crs: "EPSG:26191", units: "m",
        officialArea: 180, parcelNumber: "P-RECETTE", commune: "Commune de recette", sourceFile: "plan-fixture" },
      position: { longitude: 6.6323, latitude: 46.5197, source: "Conversion de recette", hypothese: false },
      observations: { source: "Carnet de recette", observedAt: "2026-01-02", note: "", nord: null },
    };
    await page.route("**/sites/api/sites", r => r.fulfill({ json: { sites: [{ id: site.id, nom: "Site de recette", revision: 3 }] } }));
    await page.route("**/sites/api/sites/*", r => r.fulfill({ json: site }));
    await page.route("**/geodata/api/zones", r => r.fulfill({ json: { zones: [] } }));

    await page.goto((process.env.BASE_URL ?? "http://localhost:3001") + "/studio/analyse-sites?onglet=analyser");
    const studio = page.locator(".analyse-sites");
    const ouvrir = async nom => {
      await (await listeFamilles(studio)).getByRole("button", { name: nom }).click();
    };
    const capture = async nom => {
      if (!OUT) return;
      await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
      await page.screenshot({ path: `${OUT}/${nom}-${largeur}.png`, fullPage: true });
    };
    await studio.getByRole("heading", { name: "Trajectoires solaires", level: 1 }).waitFor();
    // Motif plié (maquette validée) : sections pliées par défaut, ouvertes à la demande.
    const section = (racine, titre) => racine.locator("details.as-section-pliee").filter({ has: page.locator("summary .as-section-titre", { hasText: new RegExp("^" + titre + "$") }) });
    const deplier = async (racine, titre) => {
      const d = section(racine, titre);
      if (await d.getAttribute("open") === null) await d.locator("summary").click();
    };
    const resume = (racine, titre) => section(racine, titre).locator("summary .as-section-ligne");
    const resultat = (racine, nom) => racine.locator("dt").filter({ hasText: new RegExp("^" + nom + "$") }).locator("xpath=following-sibling::dd[1]");

    // Famille 07, saisie libre : seules les couches qualifiées, datées et réelles sont proposées.
    await ouvrir(/Mobilité et accès/);
    const trajet = studio.locator('article[aria-label="Trajet vers un équipement"]');
    await resume(trajet, "Paramètres du calcul").filter({ hasText: /^Distance directe · Couches d’équipements disponibles : 1$/ }).waitFor();
    assert.equal(await trajet.locator("details.as-section-pliee").count(), 3);
    assert.equal(await trajet.locator("details.as-section-pliee[open]").count(), 0);
    assert.equal(await resume(trajet, "Résultat").textContent(), "Aucun calcul pour l’instant.");
    assert.equal(await resume(trajet, "Isochrones").textContent(), "Non évalué");
    await capture("mobilite-pliee");
    await deplier(trajet, "Paramètres du calcul");
    assert.equal(await trajet.getByRole("button", { name: "Calculer le trajet", exact: true }).locator('svg[data-tabler-icon="route"]').count(), 1);
    await deplier(trajet, "Résultat");
    await deplier(trajet, "Isochrones");
    const couches = trajet.getByLabel("Couche d’équipements");
    await couches.waitFor();
    assert.deepEqual(await couches.locator("option").allTextContents(), ["Équipements scolaires · 2025"]);
    await trajet.getByText("Non évalué : aucune méthode surfacique qualifiée.", { exact: true }).waitFor();
    await trajet.getByLabel("Code de l’équipement").fill("001");
    // Virgule ou point ; illisible ou hors du globe, le seul champ en cause le dit et rien ne part.
    const longitude = trajet.locator('input[name="lon"]'), latitude = trajet.locator('input[name="lat"]');
    await longitude.fill("6,6,3");
    await trajet.getByLabel("Latitude WGS 84 (°)").fill("46.52");
    await trajet.getByRole("button", { name: "Calculer le trajet" }).click();
    await trajet.getByRole("alert").filter({ hasText: /^Écrivez un nombre\.$/ }).waitFor();
    // Le motif décrit le champ ; il n'entre pas dans son nom, il ne se lit donc qu'une fois.
    assert.equal(await trajet.getByRole("textbox", { name: "Longitude WGS 84 (°)", exact: true }).count(), 1);
    assert.deepEqual([await longitude.getAttribute("aria-invalid"), await latitude.getAttribute("aria-invalid")], ["true", null]);
    await capture("mobilite-illisible");
    await longitude.fill("186,63");
    assert.equal(await trajet.getByRole("alert").count(), 0);
    await trajet.getByRole("button", { name: "Calculer le trajet" }).click();
    await trajet.getByRole("alert").filter({ hasText: /^Longitude entre -180 et 180\.$/ }).waitFor();
    assert.equal(params, undefined);
    await longitude.fill("6,63");
    await trajet.getByRole("button", { name: "Calculer le trajet" }).click();
    await trajet.locator("output").filter({ hasText: /^155[.,]4 m$/ }).waitFor();
    assert.match(await resume(trajet, "Résultat").textContent(), /^155[.,]4 m$/);
    assert.deepEqual(params, { equipements: "equip", code: "001", methode: "directe", lon: 6.63, lat: 46.52 });
    await trajet.getByText("abc123", { exact: true }).waitFor();
    await capture("mobilite-directe");
    // L16-5.2 : changer le mode ou la vue ne lance aucun calcul et garde le résultat affiché.
    const calculsMobilite = () => requetes.filter(({ chemin, methode }) => chemin === "/geodata/api/studio05/mobilite" && methode === "POST").length;
    const calculsAvantPresentation = calculsMobilite();
    await changerModeEtVue(studio);
    await trajet.locator("output").filter({ hasText: /^155[.,]4 m$/ }).waitFor();
    assert.equal(calculsMobilite(), calculsAvantPresentation, "changer le mode ou la vue ne relance aucun calcul de mobilité");

    // Sur réseau sans site du contexte : départ non évalué, calcul impossible (le serveur contrôle le nœud contre le site).
    await trajet.getByLabel("Méthode de déplacement").selectOption("temps-reseau");
    await trajet.getByText("Départ sur réseau : site du contexte de l’étude requis (nœud contrôlé par le serveur). Non évalué.", { exact: true }).waitFor();
    assert.equal(await trajet.getByRole("button", { name: "Calculer le trajet" }).isDisabled(), true);
    // Distance sur réseau : la seconde page du catalogue est lue.
    await trajet.getByLabel("Méthode de déplacement").selectOption("distance-reseau");
    assert.deepEqual(await trajet.getByLabel("Réseau orienté").locator("option").allTextContents(),
      ["Choisir un réseau", "Réseau piéton horaire · 2025", "Réseau piéton · 2025"]);
    await trajet.getByLabel("Méthode de déplacement").selectOption("directe");

    // Site retenu dans le contexte de l'étude : départ de la distance directe lu sur le site, révision exacte.
    await ouvrir(/Parcelles et repères/);
    await studio.getByRole("combobox", { name: "Site", exact: true }).selectOption({ label: "Site de recette / 3" });
    await studio.getByRole("button", { name: "Retenir la référence", exact: true }).click();
    await ouvrir(/Mobilité et accès/);
    await resume(trajet, "Paramètres du calcul").waitFor();
    await deplier(trajet, "Paramètres du calcul");
    await deplier(trajet, "Résultat");
    await trajet.getByText("Point de départ : site du contexte de l’étude", { exact: true }).waitFor();
    assert.equal(await trajet.getByLabel("Longitude WGS 84 (°)").count(), 0);
    await trajet.getByText("46,5197 ; 6,6323", { exact: true }).waitFor();
    await trajet.getByLabel("Code de l’équipement").fill("001");
    await trajet.getByRole("button", { name: "Calculer le trajet" }).click();
    await trajet.locator("output").filter({ hasText: /^155[.,]4 m$/ }).waitFor();
    assert.deepEqual(params, { equipements: "equip", code: "001", methode: "directe", lon: 6.6323, lat: 46.5197 });
    await capture("mobilite-site");

    // Temps sur réseau : seul le réseau à durée publiée est proposé ; mode PMR explicite ; résultat obsolète retiré.
    await trajet.getByLabel("Méthode de déplacement").selectOption("temps-reseau");
    assert.equal(await trajet.locator("output").count(), 0);
    assert.deepEqual(await trajet.getByLabel("Réseau orienté").locator("option").allTextContents(), ["Choisir un réseau", "Réseau piéton horaire · 2025"]);
    await trajet.getByLabel("Réseau orienté").selectOption("reseau-temps");
    await trajet.getByLabel("Nœud de départ du site").fill("A");
    await trajet.getByLabel("Mode de déplacement").selectOption("pmr");
    await trajet.getByRole("button", { name: "Calculer le trajet" }).click();
    await trajet.getByText("Aucun chemin dans le réseau documenté pour ce mode.", { exact: true }).waitFor();
    assert.deepEqual(params, { equipements: "equip", code: "001", methode: "temps-reseau", reseau: "reseau-temps", depart: "A", mode: "pmr", site: { id: "site-mobilite", revision: 3 } });
    await trajet.getByLabel("Mode de déplacement").selectOption("marche");
    assert.equal(await trajet.getByText("Aucun chemin dans le réseau documenté pour ce mode.").count(), 0);
    await trajet.getByRole("button", { name: "Calculer le trajet" }).click();
    await trajet.locator("output").filter({ hasText: /^12 min 30 s$/ }).waitFor();
    await trajet.getByText("def456", { exact: true }).waitFor();
    await capture("mobilite-reseau");
    // Nœud de départ refusé par le serveur : motif affiché, aucune valeur.
    await trajet.getByLabel("Nœud de départ du site").fill("B");
    await trajet.getByRole("button", { name: "Calculer le trajet" }).click();
    await trajet.getByText("Le nœud de départ n’est pas le nœud du réseau le plus proche du site.", { exact: true }).waitFor();
    assert.equal(await trajet.locator("output").count(), 0);
    await trajet.getByLabel("Méthode de déplacement").selectOption("directe");


    // Famille 08 : offre documentée, champ absent « Non documenté », capacité non évaluée ; droit de calcul refusé.
    await ouvrir(/Équipements et services/);
    const offreArticle = studio.locator('article[aria-label="Offre de services"]');
    await resume(offreArticle, "Paramètres du calcul").filter({ hasText: /^Couches d’équipements disponibles : 1$/ }).waitFor();
    assert.equal(await offreArticle.locator("details.as-section-pliee[open]").count(), 0);
    await deplier(offreArticle, "Paramètres du calcul");
    await deplier(offreArticle, "Résultat");
    await offreArticle.getByLabel("Code de l’équipement").fill("001");
    await offreArticle.getByRole("button", { name: "Consulter l’offre" }).click();
    assert.equal(await resultat(offreArticle, "Portée du service").textContent(), "primaire");
    assert.equal(await resultat(offreArticle, "Horaires").textContent(), "Non documenté");
    assert.equal(await resultat(offreArticle, "Accessibilité déclarée").textContent(), "Rampe d’accès");
    assert.equal(await resultat(offreArticle, "Capacité d’accueil").textContent(), "Non évalué : la proximité ne mesure pas la capacité d’accueil.");
    assert.deepEqual(params, { equipements: "equip", code: "001", methode: "offre" });
    assert.equal(await resume(offreArticle, "Résultat").textContent(), "École de recette");
    await capture("mobilite-offre");
    assert.equal(await offreArticle.getByRole("button", { name: "Consulter l’offre", exact: true }).locator('svg[data-tabler-icon="list-details"]').count(), 1);
    // Champs vides ou faits d'espaces : « Non documenté », jamais une case blanche.
    await offreArticle.getByLabel("Code de l’équipement").fill("vides");
    await offreArticle.getByRole("button", { name: "Consulter l’offre" }).click();
    await resultat(offreArticle, "Accessibilité déclarée").filter({ hasText: /^Non documenté$/ }).waitFor();
    assert.equal(await resultat(offreArticle, "Horaires").textContent(), "Non documenté");
    await offreArticle.getByLabel("Code de l’équipement").fill("refuse");
    await offreArticle.getByRole("button", { name: "Consulter l’offre" }).click();
    await offreArticle.getByText("Les droits de calcul de la source sont insuffisants.", { exact: true }).waitFor();
    assert.equal(await resultat(offreArticle, "Portée du service").count(), 0);

    const largeurPage = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(largeurPage <= largeur, `débordement horizontal ${largeurPage} > ${largeur}`);
    assert.ok(!requetes.some(({ chemin }) => /^\/projects(?:\/|$)|^\/studio05\/api\/studies(?:\/|$)/.test(chemin)));
    const ecritures = requetes.filter(({ chemin, methode }) => /^\/(?:sites|geodata|studio05)\/api\//.test(chemin) && methode !== "GET" && methode !== "HEAD");
    assert.ok(ecritures.length > 0 && ecritures.every(({ chemin, methode }) => chemin === "/geodata/api/studio05/mobilite" && methode === "POST"));
    await page.close();
  }
  console.log("Studio 05 L08 : trajet direct et sur réseau, mode PMR, site retenu, offre documentée, droits refusés, 1 280 et 390 px.");
} finally {
  await browser.close();
}
