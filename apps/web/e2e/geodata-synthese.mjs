/**
 * E21 — Synthèse d'une zone : critères, contraintes, opportunités et demande, montés dans DiagrammeEtude.
 *
 *   FADI_RECETTE_JETABLE=oui BASE_URL=http://localhost:3001 OUT=atelier-captures/geodata-synthese node --import tsx apps/web/e2e/geodata-synthese.mjs
 *
 * Attend la base jetable migrée, la référence du catalogue archivée (geodata-gde-catalogue.ts) et l'API. Crée des comptes.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createServer } from "vite";
import { COMPOSITION_INITIALE, syntheseVide } from "@parcours/geodata-model";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const base = process.env.BASE_URL ?? "http://127.0.0.1:3001";
assert.ok(process.env.FADI_RECETTE_JETABLE === "oui" && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base));
const OUT = process.env.OUT ?? "atelier-captures/geodata-synthese";
await mkdir(OUT, { recursive: true });
const serveur = await createServer({ appType: "custom", root: fileURLToPath(new URL("../", import.meta.url)), configFile: false, esbuild: { jsx: "automatic" },
  server: { host: "127.0.0.1", port: 0, hmr: false }, optimizeDeps: { force: true, entries: ["e2e/geodata-gde-catalogue-hote.tsx"] } });
serveur.httpServer.keepAliveTimeout = 0;
const navigateur = interceptionStable(await chromium.launch({ args: ["--enable-unsafe-swiftshader"], executablePath: process.env.CHROMIUM_PATH || undefined }));
const lisible = (t) => t.replace(/[\u00a0\u202f]/g, " ");

async function compte() {
  const page = await navigateur.newPage({ deviceScaleFactor: 2 });
  assert.equal((await inscrireAvecContexte(page.request, base, { email: `synthese-${randomUUID()}@example.com`, password: "synthese-" + randomUUID() })).status, 201);
  const appel = async (chemin, data, cle) => {
    const r = await page.request.post(`${base}/geodata/api/${chemin}`, { data, headers: { origin: base, ...(cle && { "Idempotency-Key": cle }) } });
    return { statut: r.status(), corps: await r.json() };
  };
  assert.equal((await page.request.get(base + "/geodata/api/espace")).status(), 200);
  const z = (await appel("decoupages/zones", { nom: "Zone d’essai", forme: { type: "Polygon", coordinates: [[[0, 0], [0.001, 0], [0.001, 0.001], [0, 0.001], [0, 0]]] } })).corps;
  return { page, appel, zone: { zoneId: z.zoneId, revision: z.revision } };
}

try {
  const { page, appel, zone } = await compte();
  const lire = async (plus = {}, p = page) => p.request.get(`${base}/geodata/api/syntheses?` + new URLSearchParams({ ...zone, ...plus }));

  // ——— Serveur : versions figées, demande renvoyée, isolement ———
  const contenu = (periode) => { const s = syntheseVide({ a: "A", b: "B", c: "C" }); return { ...s, demande: { ...s.demande, periode } }; };
  const autre = await compte();
  assert.equal((await lire({}, autre.page)).status(), 404, "synthèse d’un autre compte");
  assert.equal((await autre.appel("syntheses", { ...zone, base: null, contenu: contenu("x") })).statut, 404);
  const zone2 = autre.zone, cle = randomUUID();
  const envois = await Promise.all(Array.from({ length: 8 }, () => autre.appel("syntheses", { ...zone2, base: null, contenu: contenu("un") }, cle)));
  assert.deepEqual(envois.map((r) => r.statut).sort(), [...Array(7).fill(200), 201], "même demande, même version");
  for (const e of envois) assert.deepEqual(e.corps, envois[0].corps);
  assert.equal((await autre.appel("syntheses", { ...zone2, base: null, contenu: contenu("autre") }, cle)).corps.error, "cle_reutilisee");
  assert.equal((await autre.appel("syntheses", { ...zone2, base: null, contenu: contenu("deux") })).corps.error, "conflit");
  assert.equal((await autre.appel("syntheses", { ...zone2, revision: zone2.revision + 1, base: 1, contenu: contenu("deux") })).corps.error, "zone_changee");
  assert.equal((await autre.appel("syntheses", { ...zone2, base: 1, contenu: { ...contenu("deux"), note: 1 } })).statut, 400);
  await autre.page.close();
  console.log("Serveur : versions, demande renvoyée, conflit et isolement vérifiés.");

  // ——— Écran ———
  const carte = (await appel("cartes", { nom: "Essai", composition: COMPOSITION_INITIALE })).corps;
  await serveur.listen();
  const origine = serveur.resolvedUrls.local[0];
  await page.route(base + "/**", async (route) => {
    const chemin = route.request().url().slice(base.length);
    if (chemin.startsWith("/geodata/api/")) return route.continue();
    if (chemin.startsWith("/synthese-essai?")) return route.fulfill({ contentType: "text/html",
      body: '<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0"><script type="module" src="/e2e/geodata-gde-catalogue-hote.tsx"></script></body></html>' });
    await route.fulfill({ response: await page.request.get(origine + chemin.slice(1)) });
  });
  const ecran = page.locator(".gd-multicritere"), dialogue = page.getByRole("dialog"), resultat = ecran.locator(".gd-multicritere-resultat");
  const ouvrir = async (lang) => {
    await page.goto(base + "/synthese-essai?" + new URLSearchParams({ zoneId: zone.zoneId, carteId: carte.id }));
    if (await page.evaluate(() => localStorage.getItem("fadi.langue")) !== lang) {
      await page.evaluate((l) => localStorage.setItem("fadi.langue", l), lang);
      await page.reload();
    }
    await page.locator("[data-gd-diagramme]").click();
    await dialogue.getByRole("button", { name: lang === "en" ? "Thematic catalogue" : "Catalogue thématique", exact: true }).click();
    await page.locator(".gd-thematique").getByRole("searchbox").fill(lang === "en" ? "multi-criteria" : "multicritère");
    await page.locator("[data-gd-ouvrir-synthese]:visible").click();
    await ecran.locator("[data-gd-section=criteres]").waitFor();
  };
  const deplier = async (nom) => { const d = ecran.locator(`[data-gd-section="${nom}"]`); if (!await d.evaluate((e) => e.open)) await d.locator(":scope > summary").click(); return d; };
  const champ = (racine, nom) => racine.locator(`[data-gd-champ="${nom}"]`);
  const contient = async (lieu, ...textes) => { const t = lisible(await lieu.innerText()); for (const x of textes) assert.ok(t.includes(x), `« ${x} » attendu dans :\n${t}`); };
  const sansDebord = async () => assert.ok(await dialogue.evaluate((e) => e.scrollWidth <= e.clientWidth), "débordement horizontal");
  const sauver = ecran.locator("[data-gd-enregistrer-synthese]");

  await page.setViewportSize({ width: 1280, height: 900 });
  await ouvrir("fr");
  assert.equal(await ecran.locator("details[open]").count(), 0, "sections pliées au départ");
  assert.ok(await ecran.locator("h2").evaluate((e) => e === document.activeElement), "titre annoncé à l’ouverture");
  await contient(resultat, "Aucun critère.");
  assert.ok(await sauver.isDisabled(), "rien à enregistrer");

  const criteres = await deplier("criteres");
  const ajouter = async (valeurs) => {
    await ecran.locator("[data-gd-ajouter=critere]").click();
    const c = ecran.locator("[data-gd-critere]").last();
    assert.deepEqual(await c.locator("input").evaluateAll((l) => l.map((i) => i.value)), Array(8).fill(""), "aucune valeur proposée");
    for (const [nom, v] of Object.entries(valeurs)) await champ(c, nom).fill(v);
    return c;
  };
  await ajouter({ nom: "Surface", valeur: "50", origine: "plan d’essai", zero: "0", cent: "100", poids: "60", seuil: "50" });
  await contient(criteres, "Les poids font 60 %", "Aucun total n’est donné");
  await contient(resultat, "Les poids ne font pas 100 %");
  const vue = await ajouter({ nom: "Vue", zero: "0", cent: "10", poids: "40" });
  await contient(resultat, "Total partiel", "30 points acquis sur 60", "30 – 70", "1 / 2");
  assert.equal(await criteres.locator("[data-gd-somme]").count(), 0);
  await deplier("stabilite");
  await champ(resultat, "deplacement").fill("10");
  await contient(resultat, "Il faut au moins deux critères évalués");
  await champ(vue, "valeur").fill("7,5");
  await contient(vue.locator("xpath=.."), "Dites d’où vient cette valeur.");
  await champ(vue, "origine").fill("relevé d’essai");
  await contient(resultat, "60 points acquis sur 100", "Points les plus bas", "57,5", "62,5", "Surface");
  assert.equal(await resultat.locator("[data-gd-verdict]").count(), 0, "total complet");

  // Une contrainte non respectée l’emporte ; sans valeur, elle reste à vérifier.
  await deplier("contraintes");
  await ecran.locator("[data-gd-ajouter=contrainte]").click();
  const contrainte = ecran.locator("[data-gd-contrainte]");
  await champ(contrainte, "nom").fill("Pente");
  await champ(contrainte, "sens").selectOption("maximum");
  await champ(contrainte, "seuil").fill("10");
  await contient(resultat, "Contraintes à vérifier");
  await champ(contrainte, "valeur").fill("11");
  await champ(contrainte, "origine").fill("relevé d’essai");
  await contient(resultat, "Écartée par vos contraintes", "ne compense pas");
  await page.screenshot({ path: OUT + "/ecartee-1280-fr.png" });

  // Un nombre refusé reste écrit, signalé, et bloque l’enregistrement.
  await champ(vue, "poids").fill("140");
  await contient(vue, "Un nombre de 0 à 100.");
  assert.ok(await sauver.isDisabled());
  await champ(vue, "poids").fill("40");

  const opportunites = await deplier("opportunites");
  await ecran.locator("[data-gd-ajouter=opportunite]").click();
  await champ(ecran.locator("[data-gd-opportunite]"), "nom").fill("Angle de rues");
  await contient(opportunites, "1 saisie par vous", "1 calculée", "Seuil atteint");

  const demande = await deplier("demande");
  const ligne = (nom) => demande.locator(`[data-gd-ligne="${nom}"]`);
  for (const [nom, valeurs] of Object.entries({ variationMenages: ["400", "600"], aRemplacer: ["50", "50"], disponibles: ["200", "150"], partSegment: ["30", "30"], partSolvable: ["40", ""], partCaptee: ["10", "10"] }))
    for (const [i, v] of valeurs.entries()) await ligne(nom).locator("input").nth(i).fill(v);
  await contient(ligne("besoin"), "Dites d’où viennent ces hypothèses.");
  await champ(demande, "origine-demande").fill("étude d’essai");
  await contient(ligne("besoin"), "250", "500", "Une hypothèse manque.");
  await contient(ligne("solvable"), "30", "Non évalué");
  await contient(demande, "Écart du besoin entre vos scénarios évalués : 250 – 500 logements (2 / 3)", "n’est pas un intervalle de confiance");
  await champ(demande, "scenario-a").fill("Bas");
  await sansDebord();

  // Saisie gardée : d’un écran à l’autre, puis avant la fermeture.
  await ecran.locator("[data-gd-retour-catalogue]").click();
  await page.locator("[data-gd-ouvrir-synthese]:visible").click();
  await ecran.locator("[data-gd-non-enregistre]").waitFor();
  await contient(ecran, "Modifications non enregistrées.", "Écartée par vos contraintes");
  await dialogue.getByRole("button", { name: "Fermer", exact: true }).click();
  await contient(dialogue, "Abandonner les modifications locales ?");
  await dialogue.getByRole("button", { name: "Continuer à modifier" }).click();

  // Réponse perdue après l’écriture : la même demande renvoyée rend la version déjà écrite.
  await page.route(base + "/geodata/api/syntheses", async (route) => { await route.fetch(); await route.abort(); }, { times: 1 });
  await sauver.click();
  await ecran.getByRole("alert").first().waitFor();
  await sauver.click();
  await ecran.getByText("Version enregistrée.").waitFor();
  assert.ok(await sauver.isDisabled());
  const lu = await (await lire()).json();
  assert.deepEqual([lu.versions.length, lu.courante.version, lu.courante.contenu.criteres[1].valeur.valeur, lu.courante.contenu.demande.scenarios.a.nom], [1, 1, 7.5, "Bas"]);

  // Une autre version enregistrée ailleurs : rien n’est écrasé.
  assert.equal((await appel("syntheses", { ...zone, base: 1, contenu: { ...lu.courante.contenu, contraintes: [] } })).statut, 201);
  await deplier("opportunites");
  await champ(ecran.locator("[data-gd-opportunite]"), "nom").fill("Angle");
  await sauver.click();
  const conflit = ecran.locator("[data-gd-conflit]");
  await conflit.waitFor();
  await contient(conflit, "Une autre version a été enregistrée pendant votre saisie : 2", "Votre saisie est gardée");
  await contient(ecran, "Modifications non enregistrées.", "Écartée par vos contraintes");
  assert.ok(await sauver.isDisabled(), "un seul choix à la fois");
  assert.ok(await conflit.evaluate((e) => e === document.activeElement), "focus sur le choix");
  await page.screenshot({ path: OUT + "/conflit-1280-fr.png" });
  // Abandon explicite : la dernière version s'ouvre, sans la contrainte ni la saisie.
  await conflit.locator("[data-gd-abandonner]").click();
  await conflit.waitFor({ state: "detached" });
  assert.equal(await ecran.locator("[data-gd-non-enregistre]").count(), 0);
  assert.equal(await resultat.locator("[data-gd-verdict=ecartee]").count(), 0);
  assert.equal((await (await lire()).json()).versions.length, 2, "abandon : rien d’écrit");

  // Reprise d’une ancienne version, en anglais et sur téléphone.
  await page.setViewportSize({ width: 390, height: 844 });
  await ouvrir("en");
  await contient(resultat, "60 points earned out of 100");
  assert.equal(await resultat.locator("[data-gd-verdict]").count(), 0);
  await page.screenshot({ path: OUT + "/resultat-390-en.png" });
  await deplier("versions");
  await ecran.locator('[data-gd-version="1"]').click();
  await resultat.locator("[data-gd-verdict=ecartee]").waitFor();
  await contient(resultat, "Ruled out by your constraints");
  await contient(ecran, "Version reopened: 1");
  await sauver.click();
  await ecran.getByText("Version saved.").waitFor();
  assert.equal((await (await lire()).json()).courante.version, 3);
  // Saisie gardée après un conflit : enregistrée après la dernière version, celle-ci reste dans la liste.
  const { courante } = await (await lire()).json();
  assert.equal((await appel("syntheses", { ...zone, base: 3, contenu: { ...courante.contenu, contraintes: [] } })).statut, 201);
  await deplier("opportunites");
  await champ(ecran.locator("[data-gd-opportunite]"), "nom").fill("Corner plot");
  await sauver.click();
  await contient(conflit, "Another version was saved while you were editing: 4", "Your entries are kept");
  await sansDebord();
  await page.screenshot({ path: OUT + "/conflit-390-en.png" });
  await conflit.locator("[data-gd-enregistrer-apres]").click();
  await ecran.getByText("Version saved.").waitFor();
  assert.equal(await conflit.count(), 0);
  const apres = (await (await lire()).json());
  assert.deepEqual([apres.versions.map((v) => v.version), apres.courante.contenu.opportunites[0].nom, apres.courante.contenu.contraintes.length], [[5, 4, 3, 2, 1], "Corner plot", 1]);
  for (const nom of ["criteres", "contraintes", "opportunites", "demande", "stabilite"]) await deplier(nom);
  await sansDebord();
  const francais = lisible(await ecran.innerText()).match(/\b(critère|poids|contrainte|évalué|hypothèse|besoin|seuil|enregistr)\w*/gi);
  assert.equal(francais, null, "français resté à l’écran anglais : " + francais);
  // Le résultat suit la page sur téléphone : il ne recouvre jamais les champs.
  const demandeEn = ecran.locator('[data-gd-ligne="partSolvable"] input').first();
  await demandeEn.evaluate((e) => e.scrollIntoView({ block: "center" }));
  assert.ok(await demandeEn.evaluate((e) => { const r = e.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === e; }), "champ recouvert");
  await page.screenshot({ path: OUT + "/demande-390-en.png" });

  // Valeur du catalogue : jamais gardée ; source remplacée puis retirée, le critère revient « à relire ».
  const lecture = (version) => ({ analyse: "pentes", rubrique: "pente-moyenne", valeur: version === "v1" ? 5 : 8, unite: "°",
    lecture: { version, empreinte: "a".repeat(64), methode: "terrain-pente-horn-zone 1", revisionZone: zone.revision } });
  let catalogue = [lecture("v1")];
  await page.route(base + "/geodata/api/syntheses?**", async (route) => { const response = await route.fetch(); await route.fulfill({ response, json: { ...await response.json(), catalogue, plusieursSources: [{ analyse: "densité", rubrique: "densite-population" }] } }); });
  await page.setViewportSize({ width: 1280, height: 900 });
  await ouvrir("fr");
  await deplier("criteres");
  const premier = ecran.locator('[data-gd-section^="critere"]:not([data-gd-section=criteres])').first();
  await premier.locator(":scope > summary").click();
  await contient(criteres, "Non proposées, car chacune vient de plusieurs sources à la fois : Densité de population (densité)");
  assert.equal(await champ(premier, "mode").locator('option[value="densité/densite-population"]').count(), 0);
  await champ(premier, "mode").selectOption("pentes/pente-moyenne");
  await champ(premier, "zero").fill("10");
  await champ(premier, "cent").fill("0");
  await contient(premier, "5°", "Note sur 100 : 50");
  await sauver.click();
  await ecran.getByText("Version enregistrée.").waitFor();
  assert.ok(!JSON.stringify((await (await lire()).json()).courante.contenu.criteres[0].valeur).includes('"valeur"'), "aucune valeur du catalogue enregistrée");
  const reprendre = ecran.locator("[data-gd-relire]");
  for (const [suite, motif, boutons] of [[[lecture("v2")], "À relire : la source, la méthode ou la zone a changé.", 1], [[], "À relire : la source a été retirée", 0]]) {
    catalogue = suite;
    await ouvrir("fr");
    await contient(resultat, "Total partiel");
    await deplier("criteres");
    await premier.locator(":scope > summary").click();
    await contient(premier, motif);
    assert.equal(await reprendre.count(), boutons);
    if (boutons) { await page.screenshot({ path: OUT + "/a-relire-1280-fr.png" }); await reprendre.click(); await contient(premier, "8°", "Note sur 100 : 20"); }
  }

  // Zone enregistrée de nouveau, même sous un autre nom : la dernière version se confirme sans autre changement.
  const renommee = await page.request.put(`${base}/geodata/api/zones/${zone.zoneId}`, { data: { revisionAttendue: zone.revision, nom: "Zone renommée" }, headers: { origin: base } });
  assert.equal(renommee.status(), 200);
  zone.revision = (await renommee.json()).revision;
  await ouvrir("fr");
  await ecran.locator("[data-gd-a-relire]").waitFor();
  await sauver.click();
  await ecran.getByText("Version enregistrée.").waitFor();
  assert.equal(await ecran.locator("[data-gd-a-relire]").count(), 0);
  assert.ok(await sauver.isDisabled());

  // Fiche du catalogue une fois la famille raccordée : résultat témoin, textes de l’auteur traduits, retour à la synthèse.
  const source = { nom: "Synthèse enregistrée par l’auteur", edition: "4", publieeLe: "2026-12-25T12:00:00Z", version: "temoin", empreinte: "a".repeat(64), periode: null, licence: "Usage privé", attribution: "Saisies de l’auteur" };
  const analyse = { forme: "geodata.analyse/1", analyse: "synthèse multicritère", mention: null, methode: { id: "synthese-ponderee-zone", version: "1" }, portee: { genre: "zone", id: zone.zoneId, revision: zone.revision },
    rubriques: [["points-acquis", 30, null], ["poids-evalue", 60, "%"]].map(([id, valeur, unite]) => ({ id, etat: "évalué", valeur, unite, motif: null, manques: [], sources: [source] })) };
  await page.route(base + "/geodata/api/catalogue-thematique", async (route) => {
    const response = await route.fetch(), corps = await response.json();
    corps.familles = corps.familles.map((f) => f.famille === "synthèse multicritère" ? { ...f, disponible: true, analyse } : f);
    await route.fulfill({ response, json: corps });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await ouvrir("en");
  await ecran.locator("[data-gd-retour-catalogue]").click();
  const fiche = page.locator('aside[data-gd-analyse="synthèse multicritère"]:visible');
  await fiche.waitFor();
  assert.ok(await fiche.locator("[data-gd-ouvrir-synthese]").evaluate((e) => e === document.activeElement), "focus rendu au bouton");
  await contient(fiche, "Points earned", "60 %", "Assessment saved by the author, 4", "Author’s entries (Private use)", "Open the area assessment");
  await sansDebord();
  console.log("Écran : saisie vide, total partiel, contrainte prioritaire, stabilité, demande, versions, reprise et relecture vérifiés, FR 1 280 et EN 390.");
} finally { await navigateur.close(); await serveur.close(); }
