// E44 (STU-151, 153, 156, 163, 165 à 168, 170, 171) · Studio 05 : rôles des données, schémas des familles, aide, cahier des
// planches, raccourcis guidés, état de l'étude et sections du dossier. Services HTTP de recette isolés, données SYNTHÉTIQUES ;
// 1 280 px en français, 390 px en anglais.
//   BASE_URL=http://localhost:3001 node apps/web/e2e/studio05-aide-dossier.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT ?? "atelier-captures/studio05-aide-dossier";
mkdirSync(OUT, { recursive: true });
const h = (c) => c.repeat(64);
const cadre = { nom: "Étude d’exemple", question: "Où placer l’entrée ?", territoire: "Territoire d’exemple", phase: "Faisabilité", scenario: "A" };
const references = [
  { id: "v-relief", titre: "Relief d’exemple", empreinte: h("1"), role: "terrain" },
  { id: "v-rues", titre: "Rues d’exemple", empreinte: h("2"), role: "mobilite" },
  { id: "v-sans-role", titre: "Source sans rôle", empreinte: h("3") },
];
const configuration = {
  schema: "studio05-brouillon/1", cadre, revision: 1, references, poids: [35, 30, 20, 15], contraintes: true, mode: "Environnemental", vue: "Perspective",
  couleurs: { Bâti: "#c8c0b4", Végétation: "#a1b59a", Eau: "#b5d3d6", Voirie: "#e4e5dc" }, recit: [],
};
const sources = references.map(({ id, empreinte }) => ({ id, revision: empreinte }));

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  for (const [largeur, hauteur, en] of [[1280, 900, false], [390, 844, true]]) {
    const t = (fr, anglais) => (en ? anglais : fr);
    const contexte = await browser.newContext({ viewport: { width: largeur, height: hauteur }, deviceScaleFactor: 2, serviceWorkers: "block", acceptDownloads: true });
    await contexte.addInitScript((l) => localStorage.setItem("fadi.langue", l), en ? "en" : "fr");
    const page = await contexte.newPage();
    page.setDefaultTimeout(15_000);
    const erreurs = [], ecritures = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    const servir = (chemin, json) => page.route((u) => (typeof chemin === "string" ? u.pathname === chemin : chemin.test(u.pathname)), (r) => {
      if (r.request().resourceType() === "document") return r.fallback();
      if (r.request().method() !== "GET") ecritures.push(r.request().postDataJSON());
      return r.fulfill({ json: typeof json === "function" ? json(r.request()) : json });
    });
    // Toute lecture sans réponse de recette rend « introuvable », jamais « déconnecté ».
    await page.route((u) => u.origin === new URL(BASE).origin, (r) => (["fetch", "xhr"].includes(r.request().resourceType()) ? (r.fulfill({ status: 404, json: { error: "introuvable" } })) : r.fallback()));
    await servir("/auth/me", { id: "recette-e44", email: "studio@example.invalid", displayName: "Studio", emailVerified: true });
    await servir("/notifications", { seenAt: null, items: [] });
    await servir("/projects", []);
    await servir("/geodata/api/territoires", { pays: [] });
    await servir("/geodata/api/registre-sources", { registre: null });
    await servir("/geodata/api/catalogue", { couches: [], suivant: null });
    await servir("/geodata/api/zones", { zones: [] });
    await servir("/geodata/api/contexte/jeux", { jeux: [] });
    await servir("/sites/api/sites", { sites: [] });
    await servir("/studio05/api/methodes-comparaison", { methodes: [] });
    await servir("/studio05/api/catalogues/actif", { catalogue: null });
    await servir(/^\/studio05\/api\/scenarios\/sources\//, { sources: [] });
    await servir("/studio05/api/studies", { studies: [{ id: "7", revision: 1, nom: cadre.nom }] });
    await servir("/studio05/api/studies/7", { id: "7", revision: 1, configuration, sources });
    await servir(/^\/studio05\/api\/studies\/7\/(?:scenarios|publications)$/, { scenarios: [], revisionCourante: 1, publications: [] });
    await servir("/studio05/api/studies/7/rattachement", { rattachee: false, projet: null, lecture: false, ecriture: true, diffusion: false });

    const module = page.locator(".analyse-sites");
    const fenetre = module.locator("dialog[open]");
    const outil = (nom) => module.locator(`[data-outil-etude='${nom}']`);
    const aller = (o) => module.locator(`nav a[href$='onglet=${o}']`).click();
    const photo = async (nom, entiere = false) => {
      const large = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(large <= 1, `${nom} : la page déborde de ${large} px`);
      await page.screenshot({ path: `${OUT}/${en ? "en" : "fr"}-${largeur}-${nom}.png`, fullPage: entiere });
    };
    const fermer = async () => { await page.keyboard.press("Escape"); await fenetre.waitFor({ state: "detached" }); };

    await page.goto(`${BASE}/studio/analyse-sites?onglet=analyser`);
    // STU-156 et STU-168 : un schéma par famille, jamais présenté comme un résultat ; image entière puis taille native.
    const scene = module.locator(".as-scene");
    await scene.locator("svg").first().waitFor();
    await scene.getByText(t("Schéma dessiné pour Fadi : il explique l’analyse. Ce n’est ni votre site, ni un résultat.", "Diagram drawn for Fadi: it explains the analysis. It is neither your site nor a result."), { exact: true }).waitFor();
    await photo("01-analyser");
    await scene.getByRole("button", { name: t("Agrandir", "Enlarge") }).click();
    const image = fenetre.locator(".as-image-agrandie > svg");
    // L'image s'ouvre entière : au téléphone, la taille native couperait le dessin.
    assert.equal(await fenetre.getByRole("button", { name: t("Image entière", "Whole image") }).getAttribute("aria-pressed"), "true");
    const entiere = (await image.boundingBox()).width;
    await photo("02-agrandir");
    await fenetre.getByRole("button", { name: t("Taille native", "Native size") }).click();
    await page.waitForFunction(() => document.querySelector(".as-image-agrandie[data-native] > svg")?.getBoundingClientRect().width === 1280);
    assert.ok(entiere < 1280);
    await fermer();
    // Le schéma plié le reste quand on change de famille.
    await module.locator("[data-section='schema-famille'] > summary").click();
    await module.locator("[data-raccourcis-guides]").click();
    // STU-170 : prochaine étape réelle et questions préparées.
    await fenetre.getByText(t("Nommez l’étude, posez sa question et enregistrez le cadrage.", "Name the study, set its question and save the framing."), { exact: true }).waitFor();
    await photo("03-raccourcis");
    await fenetre.getByRole("button", { name: t(/Quand le site est-il à l’ombre/, /When is the site in shadow/) }).click();
    await module.getByRole("heading", { level: 1, name: t("Ombres et exposition", "Shadows and exposure") }).waitFor();
    assert.equal(await module.locator("[data-section='schema-famille']").getAttribute("open"), null);
    await module.locator("[data-section='schema-famille'] > summary").click();

    // STU-171 puis reprise de l'étude enregistrée par le menu d'état.
    await outil("etat").click();
    await fenetre.getByText(t("Brouillon, jamais enregistré", "Draft, never saved"), { exact: true }).waitFor();
    await fenetre.getByRole("button", { name: t("Enregistrer ou ouvrir une étude", "Save or open a study") }).click();
    const etudes = module.locator("[data-etudes-section]");
    await page.waitForFunction(() => document.activeElement?.closest("[data-etudes-section][open]"));
    await etudes.locator("select").first().selectOption("7");
    await etudes.getByRole("button", { name: t("Ouvrir", "Open"), exact: true }).first().click();
    await module.locator("header").getByText(cadre.nom, { exact: true }).waitFor();
    await module.locator("[data-etat-etude]").filter({ hasText: t(/^Révision \d+ enregistrée$/, /^Revision \d+ saved$/) }).waitFor();

    // STU-151 : le compte vient des références liées et de leur rôle ; une référence sans rôle ne compte pas.
    await aller("donnees");
    const compte = module.locator("[data-roles-retenus]");
    assert.equal(await compte.getAttribute("data-roles-retenus"), "2");
    await photo("04-roles", true);
    await module.locator(".as-role-reference select").nth(2).selectOption("climat");
    await page.waitForFunction(() => document.querySelector("[data-roles-retenus]")?.getAttribute("data-roles-retenus") === "3");
    // STU-153
    await module.getByRole("button", { name: t("Voir les échanges", "View exchanges") }).click();
    await fenetre.getByText(t("Rien ne part sans un geste de votre part.", "Nothing is sent without an action from you."), { exact: true }).waitFor();
    await fenetre.getByText(t("Les mesures d’une publication, envoyées depuis Livrer.", "The measurements of a publication, sent from Deliver.")).waitFor();
    await photo("05-echanges");
    await fermer();

    // STU-165 : aide, séquence d'après l'étude ouverte.
    await outil("aide").click();
    assert.equal(await fenetre.locator(".as-sequence > li").count(), 6);
    assert.equal(await fenetre.locator(".as-sequence > li[data-faite]").count(), 2);
    await photo("06-aide");
    await fermer();
    assert.ok(await outil("aide").evaluate((b) => b === document.activeElement), "focus rendu au bouton d'aide");

    // STU-166 : 34 planches, recherche sans accents, renvoi vers l'écran.
    await outil("cahier").click();
    assert.equal(await fenetre.locator("[data-planche-ui]").count(), 34);
    await photo("07-cahier");
    await fenetre.getByRole("searchbox").fill(t("evenement introuvable", "nothing like this"));
    await fenetre.getByText(t("Aucune planche ne correspond.", "No board matches."), { exact: true }).waitFor();
    await fenetre.getByRole("searchbox").fill("P27");
    await fenetre.locator("[data-planche-ui='P27']").click();
    await page.waitForFunction(() => document.querySelector(".as-presenter [role=tab][aria-selected=true]")?.textContent?.includes("Colorgram"));

    // STU-167 : seize illustrations attribuées.
    await outil("illustrations").click();
    assert.equal(await fenetre.locator(".as-illustrations > li svg[viewBox]").count(), 16);
    await photo("08-illustrations");
    await fermer();

    // STU-163 : une section retirée est dite dans le dossier ; les limites restent.
    await aller("livrer");
    const papier = module.locator(".as-paper");
    await papier.locator("li").getByText("Relief d’exemple", { exact: true }).waitFor();
    assert.equal(await module.locator("[data-section-dossier='limites']").isDisabled(), true);
    await module.locator("[data-section-dossier='sources']").uncheck();
    assert.equal(await papier.locator("li").getByText("Relief d’exemple", { exact: true }).count(), 0);
    await papier.locator("[data-sections-retirees]").getByText(t("Sources retenues", "Retained sources"), { exact: true }).waitFor();
    await papier.getByRole("heading", { name: t("Limites", "Limitations"), exact: true }).waitFor();
    await photo("10-dossier", true);

    await module.locator("[data-etat-etude]").filter({ hasText: t("modifications non enregistrées", "unsaved changes") }).waitFor();
    // STU-171 : la remise à zéro demande confirmation, propose l'export et n'écrit rien.
    await outil("etat").click();
    await fenetre.getByText(t("Modifiée depuis l’enregistrement", "Changed since last saved"), { exact: true }).waitFor();
    await fenetre.locator("[data-reinitialiser]").click();
    await photo("11-etat");
    const fichier = page.waitForEvent("download");
    await fenetre.getByRole("button", { name: t("Exporter d’abord", "Export first") }).click();
    assert.equal((await fichier).suggestedFilename(), "studio-05-brouillon.json");
    await fenetre.locator("[data-confirmer-reinitialiser]").click();
    await fenetre.waitFor({ state: "detached" });
    await page.waitForFunction(() => document.querySelector(".analyse-sites .as-page")?.getAttribute("data-onglet") === "cadrer");
    assert.equal(await module.locator("header").getByText(cadre.nom).count(), 0);
    await aller("donnees");
    assert.equal(await compte.getAttribute("data-roles-retenus"), "0");
    assert.deepEqual(ecritures, [], "aucune écriture vers le serveur");
    assert.deepEqual(erreurs, []);
    await contexte.close();
    console.log(`OK ${largeur} px, ${en ? "anglais" : "français"}`);
  }
} finally {
  await browser.close();
}
