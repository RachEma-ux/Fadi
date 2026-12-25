// Recette de l’interface Studio construite, avec lectures HTTP synthétiques uniquement.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { ouvrirSectionsStudio06 } from "./lib-studio06-sections.mjs";

const base = new URL(process.env.BASE_URL ?? "http://localhost:3001");
const urlS02 = "/studio/analyse-economique";
const urlS01 = "/studio/analyse-sites?onglet=analyser";
const projetA = "recette-s03-a";
const projetB = "recette-s03-b";
const captures = process.env.STUDIO_S02_S03_CAPTURES;
const labels = {
  fr: {
    economie: "Analyse Économique", session: "Session temporaire : rien n’est enregistré", analyser: "Analyser", sources: "Territoire et sources",
    sourceAbsente: "Aucun indicateur déclaré dans le diagnostic territorial.", groupe: "Scénario local et rentabilité",
    devise: "Devise (code à trois lettres)", periode: "Période des flux et des taux", taux: "Taux d’actualisation par période (%)",
    flux: "Flux de la période", effacer: "Effacer le scénario", nonEvaluee: "Non évaluée",
    outils: "Outils d’analyse", ouvrirEconomique: "Voir dans Analyse économique",
    aller: "Voir les contraintes du site", retour: "Revenir à Analyse économique",
    scenario: "Scénario", comparer: "Comparer", titreTableau: "Comparaison exploratoire : écart B moins A",
    cadre: "Cadres financiers différents ou incomplets.", ajouter: "Ajouter une période", retirer: "Retirer la dernière période",
    limiteAbsente: "Aucune limite approuvée pour ce projet.",
    cadrer: "Cadrer", pas: "Pas temporel (facultatif)", horizon: "Horizon en périodes (facultatif)", ajouterScenario: "Ajouter un scénario",
    ajouterPoste: "Ajouter un poste", libelle: "Libellé", categorie: "Catégorie", mode: "Mode de valorisation", montant: "Montant",
    valeur: "Valeur", justification: "Justification", appliquer: "Appliquer au poste", periodeFlux: "Période", part: "Part (%)",
    ajouterEcheance: "Ajouter une échéance", justifTaux: "Justification du taux", retirerScenario: "Retirer le scénario",
    vide: "Aucun scénario. Ajoutez-en un pour estimer l’étude.", tauxAbsent: "Déclarez le taux d’actualisation et sa justification.",
    siteVide: "Aucun site de projet enregistré pour ce projet.", refusProgramme: "Programme indisponible ou accès refusé.",
  },
  en: {
    economie: "Economic Analysis", session: "Temporary session: nothing is saved", analyser: "Analyse", sources: "Territory and sources",
    sourceAbsente: "No indicator declared in the territorial diagnosis.", groupe: "Local scenario and profitability",
    devise: "Currency (three-letter code)", periode: "Cash-flow and rate period", taux: "Discount rate per period (%)",
    flux: "Cash flow for period", effacer: "Clear scenario", nonEvaluee: "Not evaluated",
    outils: "Analysis tools", ouvrirEconomique: "View in Economic Analysis",
    aller: "View site constraints", retour: "Return to Economic Analysis",
    scenario: "Scenario", comparer: "Compare", titreTableau: "Exploratory comparison: difference B minus A", limiteAbsente: "No approved limit for this project.",
    cadrer: "Scope", pas: "Time step (optional)", horizon: "Horizon in periods (optional)", ajouterScenario: "Add a scenario",
    ajouterPoste: "Add an item", libelle: "Label", categorie: "Category", mode: "Valuation mode", montant: "Amount",
    valeur: "Value", justification: "Justification", appliquer: "Apply to item", periodeFlux: "Period", part: "Share (%)",
    ajouterEcheance: "Add a payment", justifTaux: "Justification of the rate", retirerScenario: "Remove the scenario",
    vide: "No scenario. Add one to estimate the study.", tauxAbsent: "Declare the discount rate and its justification.",
  },
};

const fixtureProjet = (id) => ({ id, name: `Dossier de recette ${id === projetA ? "A" : "B"}`, code: id, role: "proprietaire" });
const siteA = { id: "site-temoin-a", nom: "Site témoin A", lieu: "Lieu de recette", nature: null, revision: 7, modifieLe: "2026-12-01T00:00:00Z" };
const programmeA = { resolvedExample: false, programmeCase: null, repartition: { stored: false } };

function adresse(page, chemin) {
  return page.waitForURL(url => url.origin === base.origin && url.pathname + url.search === chemin);
}

const texteNormalise = (texte) => texte?.replace(/\s+/gu, " ").trim();
const exact = (texte) => new RegExp(`^${texte.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+")}$`, "u");
const attendreTexte = (element, texte) => element.filter({ hasText: exact(texte) }).waitFor();

async function capturer(page, nom, ancre) {
  if (!captures) return;
  await mkdir(captures, { recursive: true });
  if (ancre) await ancre.scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(captures, `${nom}.png`), fullPage: !ancre });
}

async function ouvrirBloc(details) {
  await details.waitFor();
  if (!await details.evaluate(element => element.open)) await details.locator("summary").press("Enter");
  await details.and(details.page().locator("details[open]")).waitFor();
}

function temoinsAppels(page) {
  const appels = [], incidents = [];
  page.on("pageerror", error => incidents.push(error.message));
  page.on("requestfailed", req => {
    const pathname = new URL(req.url()).pathname;
    if (/\.(?:js|css)$/.test(pathname)) incidents.push(`${req.method()} ${pathname} (${req.failure()?.errorText})`);
  });
  page.on("response", res => {
    const pathname = new URL(res.url()).pathname;
    if (res.status() >= 400 && /\.(?:js|css)$/.test(pathname)) incidents.push(`${res.status()} ${pathname}`);
  });
  return { appels, incidents };
}

async function intercepter(context, appels, verdicts) {
  await context.route("**/*", async (route) => {
    const requete = route.request();
    const url = new URL(requete.url());
    if (url.origin !== base.origin) return route.abort();
    const { pathname } = url;
    const methode = requete.method();
    if (methode === "GET" && ((requete.isNavigationRequest() && /^\/studio(?:\/|$)/.test(pathname)) ||
      (/^(?:script|stylesheet|font|image|media|manifest)$/.test(requete.resourceType()) &&
        (/^\/(?:assets|polices|images|icons)\//.test(pathname) || /^\/[^/]+\.(?:ico|svg|png|webmanifest)$/.test(pathname))))) {
      return route.continue();
    }

    appels.push({ methode, pathname });
    if (methode !== "GET") return route.fulfill({ status: 405, json: { error: "recette_lecture_seule" } });
    const json = (valeur) => route.fulfill({ json: valeur });
    const refuser = (status) => route.fulfill({ status, json: { error: status === 403 ? "forbidden" : "not_found" } });
    if (pathname === "/auth/me") return json({ id: "compte-recette-s02-s03", email: "studio@example.invalid", displayName: "Studio", emailVerified: true });
    if (pathname === "/notifications") return json({ seenAt: null, items: [] });
    if (pathname === "/notifications/invitations") return json({ invitations: [], emailVerified: true });
    if (pathname === "/health") return json({ ok: true });
    // La liste des dossiers lue par l'en-tête de la page projet : une réponse 404 déclenchait des relances
    // différées de React Query qui pouvaient partir après la navigation vers Studio 05 (recette intermittente).
    if (pathname === "/projects") return json([fixtureProjet(projetA), fixtureProjet(projetB)]);

    for (const projet of [projetA, projetB]) {
      const racine = `/projects/${projet}`;
      if (pathname === racine) return json(fixtureProjet(projet));
      if (pathname === `${racine}/studio/studies`) return json({ studies: [] });
      if (pathname === `${racine}/programme`) return projet === projetA && !verdicts.programmeARefuse ? json(programmeA) : refuser(403);
      if (pathname === `${racine}/limite-emprise`) return json({ etat: "aucune", limite: null });
      if (pathname === `${racine}/steps/1/site/site-projet`) return json({ site: projet === projetA ? siteA : null });
    }
    if (pathname === "/studio05/api/studies") return json({ studies: [] });
    if (pathname === "/studio06/api/etudes") return json({ etudes: [] });
    if (pathname === "/studio05/api/catalogues/actif") return json({ catalogue: null });
    if (pathname === "/geodata/api/territoires") return json({ pays: [] });
    if (pathname === "/geodata/api/registre-sources") return json({ registre: null });
    if (pathname === "/geodata/api/catalogue") return json({ couches: [], suivant: null });
    if (pathname === "/sites/api/sites") return json({ sites: [] });
    if (pathname === "/geodata/api/zones") return json({ zones: [] });
    return refuser(404);
  });
}

async function verifierS02(page, appels, langue) {
  const L = labels[langue];
  await page.goto(new URL("/studio/console", base).href);
  const cartes = page.locator("[data-studio-console-carte]");
  const economique = page.getByRole("link", { name: new RegExp(L.economie, "u") }).and(cartes);
  await economique.waitFor();
  assert.deepEqual(await cartes.locator(".studio-console-numero").allTextContents(), ["00", "01", "02", "03", "04", "05", "06"]);
  assert.equal(await cartes.filter({ has: page.getByText("Sandbox", { exact: true }) }).getAttribute("href"), "/sandbox");
  assert.equal(await cartes.filter({ has: page.getByText("05", { exact: true }) }).getAttribute("href"), "/studio/analyse-sites");
  assert.equal(await economique.getAttribute("href"), urlS02);
  await economique.click();
  await adresse(page, urlS02);
  await page.getByRole("heading", { level: 1, name: L.economie, exact: true }).waitFor();
  await page.getByText(L.session, { exact: true }).waitFor();
  // ECO-L01 : la page s'ouvre sur Cadrer ; le scénario VAN/TRI reste dans l'onglet Analyser.
  await page.getByRole("tab", { name: L.analyser, exact: true }).click();

  const sources = page.locator("details").filter({ has: page.getByText(L.sources, { exact: true }) });
  await ouvrirBloc(sources);
  // ECO-L05 : sans diagnostic déclaré, la Démographie reste non évaluée avec son motif.
  await sources.getByText(L.sourceAbsente, { exact: true }).first().waitFor();

  // ECO-L07 : le bloc de session est remplacé par les flux de l'étude ; même cas chiffré (-100 puis 110, taux 0).
  assert.equal(await page.locator("[data-studio-scenario-economique]").count(), 0);
  await page.getByRole("tab", { name: L.cadrer, exact: true }).click();
  const cadrer = page.locator("#studio-economie-panneau-cadrer");
  assert.equal(await cadrer.getByLabel(L.devise, { exact: true }).inputValue(), "");
  await cadrer.getByLabel(L.devise, { exact: true }).fill("MAD");
  await cadrer.getByLabel(L.pas, { exact: true }).selectOption("annee");
  await cadrer.getByLabel(L.horizon, { exact: true }).fill("1");
  await page.getByRole("tab", { name: L.analyser, exact: true }).click();
  const analyser = page.locator("#studio-economie-panneau-analyser");
  await analyser.getByRole("button", { name: L.ajouterScenario, exact: true }).click();
  const poste = async (libelle, categorie, montant, periode) => {
    await analyser.getByRole("button", { name: L.ajouterPoste, exact: true }).click();
    const formulaire = analyser.locator("[data-studio-poste-formulaire]");
    await formulaire.getByLabel(L.libelle, { exact: true }).fill(libelle);
    await formulaire.getByLabel(L.categorie, { exact: true }).selectOption(categorie);
    await formulaire.getByLabel(L.mode, { exact: true }).selectOption("forfait");
    const groupeMontant = formulaire.getByRole("group", { name: L.montant, exact: true });
    await groupeMontant.getByLabel(L.valeur, { exact: true }).fill(montant);
    await groupeMontant.getByLabel(L.devise, { exact: true }).fill("MAD");
    await groupeMontant.getByLabel(L.justification, { exact: true }).fill("Flux de recette");
    const echeancier = formulaire.locator("[data-studio-poste-echeancier]");
    await echeancier.getByRole("button", { name: L.ajouterEcheance, exact: true }).click();
    await echeancier.getByLabel(L.periodeFlux, { exact: true }).fill(periode);
    await echeancier.getByLabel(L.part, { exact: true }).fill("100");
    await formulaire.getByRole("button", { name: L.appliquer, exact: true }).click();
    await formulaire.waitFor({ state: "detached" });
  };
  const flux = analyser.locator("[data-studio-flux]");
  const van = flux.locator("[data-studio-flux-van]");
  const tri = flux.locator("[data-studio-flux-tri]");
  const attendreEtat = (etat) => page.locator(`[data-studio-flux][data-etat="${etat}"]`).waitFor();
  await attendreEtat("vide");
  await attendreTexte(van, L.nonEvaluee);
  await attendreTexte(tri, L.nonEvaluee);
  await poste("Flux initial", "investissement", "100", "0");
  await attendreEtat("saisi");
  await flux.getByText(L.tauxAbsent, { exact: true }).first().waitFor();
  await flux.getByLabel(L.taux, { exact: true }).fill("0");
  await flux.getByLabel(L.justifTaux, { exact: true }).fill("Taux de recette");
  await attendreTexte(van, "-100 MAD");
  await attendreTexte(tri, L.nonEvaluee);
  await poste("Flux de la période 1", "recette", "110", "1");
  await attendreEtat("evalue");
  await attendreTexte(van, "10 MAD");
  await attendreTexte(tri, "10 %");
  await capturer(page, `s02-evalue-${langue}-${page.viewportSize().width}`);
  await flux.getByLabel(L.taux, { exact: true }).clear();
  await attendreTexte(van, L.nonEvaluee);
  await attendreTexte(tri, "10 %");
  await analyser.getByRole("button", { name: L.retirerScenario, exact: true }).click();
  await analyser.getByText(L.vide, { exact: true }).waitFor();
  assert.equal(await flux.count(), 0);
  assert.deepEqual(appels.filter(({ pathname }) => /^\/projects(?:\/|$)/.test(pathname)), [], "Console et S02 lisent uniquement la session temporaire.");
}

async function verifierS03(page, appels, langue, verdicts) {
  const L = labels[langue];
  const cheminProjet = `/studio/projets/${projetA}`;
  await page.goto(new URL(cheminProjet, base).href);
  const outils = page.getByRole("region", { name: L.outils, exact: true });
  const site = outils.locator("[data-studio-analyse-site]");
  const economie = outils.locator("[data-studio-analyse-economique]");
  const titre = economie.locator("[data-studio-analyse-economique-titre]");
  await ouvrirBloc(site);
  await site.locator('[data-studio-analyse-site-revision="7"]').getByText(siteA.nom, { exact: true }).waitFor();
  await site.getByText(L.limiteAbsente, { exact: true }).waitFor();
  await site.locator('[data-studio-programme-provenance="referentiel"]').waitFor();
  await site.getByRole("button", { name: L.ouvrirEconomique, exact: true }).press("Enter");
  await titre.and(page.locator(":focus")).waitFor();
  const scenario = (id) => economie.getByRole("group", { name: `${L.scenario} ${id}`, exact: true });
  const champ = (id, nom) => scenario(id).locator(`[data-studio-comparaison-champ="${nom}"]`);
  const flux = (id, i) => scenario(id).locator(`[data-studio-comparaison-flux="${i}"]`);
  const tableau = economie.getByRole("table", { name: L.titreTableau, exact: true });
  const comparer = async () => {
    await economie.getByRole("button", { name: L.comparer, exact: true }).click();
    await tableau.waitFor();
  };
  const cellules = (ligne) => tableau.locator(`[data-studio-comparaison-ligne="${ligne}"]`).getByRole("cell");
  const valeur = async (ligne, colonne, attendu) => attendreTexte(cellules(ligne).nth(colonne), attendu);

  for (const [id, retour, emprise] of [["A", "110", "300"], ["B", "120", "340"]]) {
    await champ(id, "nom").fill(`Variante ${id}`);
    await champ(id, "emprise").fill(emprise);
    await champ(id, "devise").fill("MAD");
    await champ(id, "periode").selectOption("annee");
    await champ(id, "taux").fill("0");
    await flux(id, 0).fill("-100");
    await flux(id, 1).fill(retour);
  }
  assert.equal(await tableau.count(), 0, "La comparaison attend le geste explicite.");
  await comparer();
  await valeur("van", 0, "10 MAD");
  await valeur("van", 1, "20 MAD");
  await valeur("van", 2, "+10 MAD");
  await valeur("tri", 0, "10 %");
  await valeur("tri", 1, "20 %");
  assert.match(texteNormalise(await cellules("tri").nth(2).innerText()), /^\+10 (?:pts|points)$/u);
  for (const n of [0, 1]) {
    await cellules("site").nth(n).getByText(L.nonEvaluee, { exact: true }).waitFor();
    await cellules("site").nth(n).getByText(L.limiteAbsente, { exact: true }).waitFor();
  }

  if (langue === "fr") {
    for (const [nom, refuser, restaurer] of [["devise", "CHF", "MAD"], ["periode", "mois", "annee"], ["taux", "1", "0"]]) {
      const regler = (val) => nom === "periode" ? champ("B", nom).selectOption(val) : champ("B", nom).fill(val);
      await regler(refuser);
      await tableau.waitFor({ state: "hidden" });
      await comparer();
      await valeur("van", 2, L.cadre);
      await valeur("tri", 2, L.cadre);
      await regler(restaurer);
    }
    await scenario("B").getByRole("button", { name: L.ajouter, exact: true }).click();
    await flux("B", 2).fill("0");
    await comparer();
    await valeur("van", 2, L.cadre);
    await scenario("B").getByRole("button", { name: L.retirer, exact: true }).click();
    await flux("B", 1).clear();
    await comparer();
    await valeur("van", 1, L.nonEvaluee);
    await flux("B", 1).fill("0");
    await comparer();
    await valeur("van", 1, "-100 MAD");
    await flux("B", 1).fill("120");
    await comparer();
  }

  await page.setViewportSize({ width: 390, height: 720 });
  const regionTableau = tableau.locator("..");
  const titreLisible = () => regionTableau.evaluate(region => {
    const legende = region.querySelector("caption");
    const texte = document.createRange();
    texte.selectNodeContents(legende);
    const limites = region.getBoundingClientRect();
    return Array.from(texte.getClientRects()).every(rect =>
      rect.left >= limites.left - 1 && rect.right <= limites.right + 1);
  });
  assert.ok(await titreLisible(), "La légende tient dans la largeur du tableau sur téléphone.");
  await regionTableau.focus();
  if (langue === "fr") await capturer(page, "s03-tableau-fr-390", regionTableau);
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(() => {
    const region = document.activeElement;
    return region && region.scrollLeft > 0 && region.scrollWidth > region.clientWidth &&
      document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1;
  });
  assert.ok(await titreLisible(), "La légende reste lisible quand le tableau défile.");

  const aller = outils.getByRole("link", { name: L.aller, exact: true });
  assert.equal(await aller.getAttribute("href"), urlS01);
  const avant = appels.length;
  await aller.press("Enter");
  await adresse(page, urlS01);
  const retour = page.getByRole("button", { name: L.retour, exact: true });
  await retour.waitFor();
  assert.equal(await page.getByText(siteA.nom, { exact: true }).count(), 0, "Le site du dossier ne passe pas dans S01.");
  assert.deepEqual(appels.slice(avant).filter(({ pathname }) => /^\/projects(?:\/|$)/.test(pathname)), [], "S01 reste autonome pendant le lien.");
  await retour.press("Enter");
  await adresse(page, cheminProjet);
  await titre.and(page.locator(":focus")).waitFor();
  assert.equal(await champ("A", "nom").inputValue(), "Variante A");
  assert.equal(await flux("B", 1).inputValue(), "120");
  if (langue === "fr") await capturer(page, "s03-retour-focus-fr-390", titre);

  if (langue === "fr") {
    await ouvrirBloc(site);
    await site.locator('[data-studio-programme-provenance="referentiel"]').waitFor();
    await comparer();
    verdicts.programmeARefuse = true;
    await Promise.all([
      page.waitForResponse(res => new URL(res.url()).pathname === `/projects/${projetA}/programme` && res.status() === 403),
      page.evaluate(() => window.dispatchEvent(new Event("online"))),
    ]);
    await site.getByRole("alert").filter({ hasText: exact(L.refusProgramme) }).waitFor();
    await tableau.waitFor({ state: "hidden" });
    assert.equal(await site.locator("[data-studio-programme-provenance]").count(), 0);
    assert.equal(await champ("A", "nom").inputValue(), "Variante A");

    // Changer de dossier sans recharger le document, comme la navigation cliente de Studio.
    await page.evaluate((chemin) => {
      window.history.pushState(window.history.state, "", chemin);
      window.dispatchEvent(new PopStateEvent("popstate", { state: window.history.state }));
    }, `/studio/projets/${projetB}`);
    await adresse(page, `/studio/projets/${projetB}`);
    await ouvrirBloc(site);
    await site.getByText(L.siteVide, { exact: true }).waitFor();
    assert.equal(await site.getByText(siteA.nom, { exact: true }).count(), 0);
    await site.getByRole("alert").filter({ hasText: exact(L.refusProgramme) }).waitFor();
    await ouvrirBloc(economie);
    assert.equal(await champ("A", "nom").inputValue(), "");
    assert.equal(await tableau.count(), 0);
  }
}

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const [langue, width] of [["fr", 1280], ["en", 390]]) {
    // Seule la préférence d’interface est initialisée par le banc, dans un contexte neuf par langue.
    const contexte = await navigateur.newContext({
      viewport: { width, height: 850 }, locale: langue === "fr" ? "fr-FR" : "en-GB", serviceWorkers: "block",
      storageState: { cookies: [], origins: [{ origin: base.origin, localStorage: [{ name: "fadi.langue", value: langue }] }] },
    });
    // Sections pliables : ouvertes avant d'agir (lib-studio06-sections.mjs).
    await ouvrirSectionsStudio06(contexte);
    const page = await contexte.newPage();
    const { appels, incidents } = temoinsAppels(page);
    const verdicts = { programmeARefuse: false };
    try {
      await intercepter(contexte, appels, verdicts);
      await verifierS02(page, appels, langue);
      await verifierS03(page, appels, langue, verdicts);
      assert.deepEqual(appels.filter(({ methode }) => methode !== "GET"), [], "Aucune mutation attendue dans cette recette.");
      assert.deepEqual(incidents, [], "Aucune erreur de navigateur ni de chargement de code attendue.");
      console.log(`Studio 06, scénarios et lien Studio 05 vérifiés (${langue}, ${width} px).`);
    } catch (cause) {
      if (incidents.length > 0) console.error("Erreurs de navigateur ou de chargement de code :", incidents);
      throw cause;
    } finally {
      await contexte.close();
    }
  }
} finally {
  await navigateur.close();
}
