#!/usr/bin/env node
/**
 * Studio S03, projet réel, compte et PostgreSQL jetables. Le seuil qualifié de
 * 330 m² est seulement testé en unitaire : cette branche n'a pas de source site productrice.
 * BASE_URL=http://localhost:3001 node apps/web/e2e/studio-s03-scenarios.mjs
 */
import { chromium } from "playwright";
import { randomUUID } from "node:crypto";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
let echecs = 0;
function check(nom, ok) {
  console.log(`${ok ? "✓" : "✗"} ${nom}`);
  if (!ok) echecs++;
}
const egal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
try {
  console.log("Chromium", browser.version());
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "fr-FR", serviceWorkers: "block" });
  const page = await context.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  // E-16 : un échec de chargement dynamique (morceau StudioShell après le changement de langue, constat du 7.12) est
  // attribué à sa requête exacte, pour distinguer un défaut de l'application d'un banc dont le build change en cours de route.
  const requetesEchouees = [];
  page.on("requestfailed", (r) => requetesEchouees.push(`${r.method()} ${new URL(r.url()).pathname} : ${r.failure()?.errorText ?? "?"}`));
  page.on("response", (r) => { if (r.status() >= 400 && /\.(?:js|css)$/.test(new URL(r.url()).pathname)) requetesEchouees.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  await inscrireDansLaPage(page, `studio-s03-${Date.now()}@example.com`, "studio-s03-recette-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  const suffixe = randomUUID().slice(0, 6);
  const creerProjet = async (code) => {
    const r = await page.request.post(`${BASE}/projects`, { data: { code: `S03.${code}.${suffixe}`, name: `Projet de recette S03 ${code}` } });
    if (r.status() !== 201) throw new Error(`Projet de recette ${code} HTTP ${r.status()}`);
    return (await r.json()).id;
  };
  const projetA = await creerProjet("A"), projetB = await creerProjet("B");
  const site = (id) => `${BASE}/projects/${id}/steps/1/site/site-projet`;
  const siteA = await page.request.post(site(projetA), { data: {} });
  if (siteA.status() !== 201) throw new Error(`Site A HTTP ${siteA.status()}`);
  const programme = (id) => `${BASE}/projects/${id}/programme`;
  // Le projet B sert de contraste natif : réglage stocké, sans cas ni approbation.
  const referenceB = await (await page.request.get(programme(projetB))).json();
  const { type, mode, custom } = referenceB.repartition;
  const mettreB = await page.request.put(programme(projetB), { data: { type, mode, custom, baseArea: 717 } });
  if (!mettreB.ok()) throw new Error(`Réglage B HTTP ${mettreB.status()}`);
  const appels = [];
  page.on("request", (r) => appels.push({ chemin: new URL(r.url()).pathname, methode: r.method() }));
  const navigateur = page.locator("[data-studio-analyse-site]");
  const economie = page.locator("[data-studio-analyse-economique]");
  const tableau = page.locator("[data-studio-comparaison-resultats]");
  const aller = (id) => page.goto(`${BASE}/studio/projets/${id}`);
  const champs = (id) => page.locator(`[data-studio-comparaison-scenario="${id}"]`);
  const champ = (id, nom) => champs(id).locator(`[data-studio-comparaison-champ="${nom}"]`);
  const flux = (id, i) => champs(id).locator(`[data-studio-comparaison-flux="${i}"]`);
  const comparer = () => page.locator("[data-studio-comparer]").press("Enter");
  const ouvrirSite = () => navigateur.locator("summary").press("Enter");
  const ligne = (nom) => page.locator(`[data-studio-comparaison-ligne="${nom}"] td`).allTextContents();
  const allerEconomie = () => navigateur.getByRole("button", { name: "Voir dans Analyse économique" }).press("Enter");

  await aller(projetA);
  await ouvrirSite();
  await navigateur.locator('[data-studio-programme-provenance="referentiel"]').waitFor();
  await navigateur.locator('[data-studio-analyse-site-revision="1"]').waitFor();
  check("A : identité native et révision du site, sans transposer la parcelle en limite",
    (await navigateur.locator("[data-studio-analyse-site-revision]").textContent()).includes("Projet de recette S03 A") &&
    await navigateur.getByText("Limite d’emprise qualifiée indisponible.").isVisible());
  check("A : programme natif non stocké clairement étiqueté, aucune limite déduite",
    (await navigateur.locator("[data-studio-programme-provenance]").textContent()).includes("Non évaluée") &&
    await navigateur.getByText("Limite d’emprise qualifiée indisponible.").isVisible());
  await allerEconomie();
  check("clavier site → économie : rubrique ouverte et focus au titre",
    await economie.evaluate((n) => n.open && document.activeElement === n.querySelector("[data-studio-analyse-economique-titre]")));
  await economie.getByRole("button", { name: "Voir les contraintes du site" }).press("Enter");
  check("clavier économie → site : focus explicite aux contraintes",
    await navigateur.evaluate((n) => n.open && document.activeElement === n.querySelector("[data-studio-contraintes-site-titre]")));

  for (const [id, retour, emprise] of [["A", "110", "300"], ["B", "120", "340"]]) {
    await champ(id, "nom").fill(`Variante locale ${id}`);
    await champ(id, "usage").fill("Bureaux");
    await champ(id, "objectif").fill("Programme exploratoire");
    await champ(id, "devise").fill("MAD");
    await champ(id, "periode").selectOption("annee");
    await champ(id, "taux").fill("0");
    await champ(id, "emprise").fill(emprise);
    await flux(id, 0).fill("-100");
    await flux(id, 1).fill(retour);
  }
  check("aucun résultat avant le geste explicite Comparer", await tableau.count() === 0);
  await comparer();
  check("VAN 10 / 20 / +10 MAD", egal(await ligne("van"), ["10 MAD", "20 MAD", "+10 MAD"]));
  check("TRI 10 / 20 % ; écart +10 points", egal(await ligne("tri"), ["10 %", "20 %", "+10 pts"]));
  check("emprises 300 / 340 m² localement déclarées ; leurs limites restent non évaluées",
    egal(await ligne("emprise"), ["300 m²", "340 m²", "Hypothèses"]) &&
    (await ligne("site")).slice(0, 2).every((c) => c.includes("Non évaluée") && c.includes("indisponible")));
  await champ("B", "devise").fill("CHF");
  check("modification d’hypothèse : ancienne comparaison retirée", await tableau.count() === 0);
  await comparer();
  check("devises différentes : deux résultats individuels, aucun écart chiffré",
    egal(await ligne("van"), ["10 MAD", "20 CHF", "Cadres financiers différents ou incomplets."]));
  await champ("B", "devise").fill("MAD");
  await champ("B", "periode").selectOption("mois");
  await comparer();
  check("périodicités différentes : aucun écart TRI", (await ligne("tri"))[2] === "Cadres financiers différents ou incomplets.");
  await champ("B", "periode").selectOption("annee");
  await champ("B", "taux").fill("1");
  await comparer();
  check("taux différents : aucun écart VAN", (await ligne("van"))[2] === "Cadres financiers différents ou incomplets.");
  await champ("B", "taux").fill("0");
  await champs("B").getByRole("button", { name: "Ajouter une période" }).click();
  await flux("B", 2).fill("0");
  await comparer();
  check("horizons différents : aucun écart VAN", (await ligne("van"))[2] === "Cadres financiers différents ou incomplets.");
  await champs("B").getByRole("button", { name: "Retirer la dernière période" }).click();
  await flux("B", 1).clear();
  await comparer();
  check("flux effacé non évalué, pas de remplacement zéro", egal(await ligne("van"), ["10 MAD", "Non évaluée", "Non évaluée"]));
  await flux("B", 1).fill("0");
  await comparer();
  check("zéro explicite conserve le calcul", egal(await ligne("van"), ["10 MAD", "-100 MAD", "-110 MAD"]));
  if (process.env.OUT) {
    await tableau.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${process.env.OUT}-desktop.png` });
  }
  await page.setViewportSize({ width: 390, height: 720 });
  await tableau.scrollIntoViewIfNeeded();
  check("mobile : l’indication de défilement accompagne les résultats",
    await economie.getByText("Faites défiler le tableau horizontalement pour voir tous les résultats.").isVisible());
  check("mobile : tableau défile dans son conteneur, hors du document",
    await tableau.evaluate((n) => n.parentElement.scrollWidth > n.parentElement.clientWidth &&
      document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
  check("mobile : scénarios en colonne",
    await champs("A").evaluate((n) => n.nextElementSibling.getBoundingClientRect().top > n.getBoundingClientRect().bottom));
  if (process.env.OUT) await page.screenshot({ path: `${process.env.OUT}-mobile.png` });

  await page.evaluate((chemin) => {
    history.pushState(history.state, "", chemin);
    window.dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
  }, `/studio/projets/${projetB}`);
  await page.locator(`[data-studio-projet="${projetB}"]`).waitFor();
  await ouvrirSite();
  await navigateur.locator('[data-studio-programme-provenance="reglage"]').waitFor();
  await navigateur.getByText("Aucun site de projet enregistré pour ce projet.").waitFor();
  check("B : aucun site enregistré, le site de A n’est pas repris", await navigateur.locator("[data-studio-analyse-site-revision]").count() === 0);
  await allerEconomie();
  check("B : réglage natif distinct sans approbation ; pas d’hypothèse ni résultat hérité de A",
    await champ("A", "nom").inputValue() === "" && await tableau.count() === 0 &&
    await economie.getByText("Approbation non attestée par cette source.").isVisible());
  // Le refus réseau est injecté pour isoler le retrait de l’ancienne réponse 200, non pour simuler une autorité.
  await page.route(programme(projetB), (route) => route.fulfill({ status: 403, json: { error: "forbidden" } }));
  await page.evaluate(() => {
    const descripteur = Object.getOwnPropertyDescriptor(document, "visibilityState");
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
    if (descripteur) Object.defineProperty(document, "visibilityState", descripteur);
    else delete document.visibilityState;
  });
  await economie.getByRole("alert").filter({ hasText: "Programme indisponible ou accès refusé." }).waitFor();
  check("refus en relecture : aucune provenance précédente affichée", await page.locator("[data-studio-programme-provenance]").count() === 0);
  await page.unroute(programme(projetB));
  check("aucune écriture de programme et aucune lecture GeoData par les analyses",
    !appels.some(({ chemin, methode }) => (chemin.endsWith("/programme") && methode !== "GET") || /^\/geodata\/api(?:\/|$)/.test(chemin)));
  const nombreAppels = appels.length;
  await page.goto(`${BASE}/studio/console`);
  await economie.locator("summary").press("Enter");
  check("Console sans projet : cinq cartes, Sandbox et calculateur S02 intacts, pas de requête de site ni programme",
    await page.locator("[data-studio-console-carte]").count() === 5 &&
    await page.locator('[data-studio-console-carte="sandbox"]').getAttribute("href") === "/sandbox" &&
    await economie.locator("[data-studio-scenario-economique]").isVisible() &&
    await economie.locator("[data-studio-comparaison-scenarios]").count() === 0 &&
    !appels.slice(nombreAppels).some(({ chemin }) => /\/programme$|\/steps\/1\/site\/site-projet$/.test(chemin)));
  await page.evaluate(() => localStorage.setItem("fadi.langue", "en"));
  await aller(projetB);
  await ouvrirSite();
  await navigateur.getByRole("button", { name: "View in Economic Analysis" }).press("Enter");
  check("interface EN : libellés et champ d’hypothèse traduits, navigation préservée",
    await economie.getByText("Exploratory scenarios", { exact: true }).isVisible() &&
    await champs("A").getByLabel("Assumption: footprint (m²)").isVisible() &&
    await economie.getByRole("button", { name: "View site constraints" }).isVisible());
  check("aucune erreur JavaScript", erreurs.length === 0);
  if (erreurs.length > 0 || requetesEchouees.length > 0) console.log("Erreurs de page :", erreurs, "\nRequêtes de code en échec :", requetesEchouees);
} finally {
  await browser.close();
}
if (echecs > 0) process.exitCode = 1;
