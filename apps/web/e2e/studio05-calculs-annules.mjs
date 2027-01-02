// Recette ASP-L16-5 : annuler un calcul de Studio 05 (ratios spatiaux, mobilité, contraintes, profil du terrain).
// Véritable enveloppe React, services HTTP de recette isolés, données synthétiques. FR et EN, 1 280 et 390 px.
// La page ignore l'interruption des requêtes : la réponse de la demande annulée ARRIVE, après celle de la nouvelle, et ne
// doit rien changer à l'écran. Couvre aussi la réponse illisible (motif affiché, jamais un calcul sans fin), le focus
// rendu au clavier après l'annulation, et la palette d'une étude rouverte à une autre révision.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { listeFamilles } from "./lib-sections-pliees.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT;
if (OUT) mkdirSync(OUT, { recursive: true });
const EN = JSON.parse(readFileSync(new URL("../src/lib/i18n/en.json", import.meta.url), "utf8"));

const ZONE = { id: "z-recette", revision: "7" };
const SOURCE = { id: "v-bati", revision: "c".repeat(64) };
const couche = (id, titre, plus = {}) => ({
  id, titre, typeGeometrie: "polygone", proprietesExposees: ["nom"], ...plus,
  version: { id: "v-" + id, empreinte: SOURCE.revision, libelle: "Version de recette", etat: "publiee", droits: null, periode: "2025", synthetique: false,
    source: { titre: "Source de recette", producteur: "Producteur de recette" }, qualification: { etat: "qualifiee" } },
});
const COUCHES = [
  couche("doc", "Documents de recette", { proprietesExposees: ["studio05_nature", "document"] }), couche("bati", "Bâti de recette"),
  couche("equip", "Équipements de recette", { typeGeometrie: "point", proprietesExposees: ["categorie", "portee_service"] }),
];
const SITE = {
  id: "s-recette", revision: 1, liens: [], fiche: { nom: "Site de recette", lieu: "Lieu de recette" },
  parcelle: { vertices: [[1_000_000, 2_000_000], [1_000_020, 2_000_000], [1_000_000, 2_000_020]], vertexIds: [], crs: "EPSG:26191", units: "m",
    officialArea: 180, parcelNumber: "P-RECETTE", commune: "Commune de recette", sourceFile: "plan-fixture" },
  position: { longitude: 1, latitude: 1, source: "Conversion de recette", hypothese: false },
  observations: { source: "Carnet de recette", observedAt: "2026-01-02", note: "", nord: null },
};
const CALCULS = {
  "/geodata/api/ratios-spatiaux": (r, n) => ({
    resultat: { etat: "mesure", numerateurM2: 96 * n / 100, denominateurM2: 96, nonClasseM2: 96 - 96 * n / 100, pourcentage: n },
    definition: { id: "ratio-emprise", version: 1, repere: "EPSG:6933", methode: "emprise-couche-sur-perimetre/1", arrondiAffichage: 2, toleranceM2: 0.01 },
    provenance: { ...r.postDataJSON(), sourceId: "src-recette", periode: null, attribution: null },
  }),
  "/geodata/api/studio05/mobilite": (r, n) => ({
    methode: "directe", versionMethode: 1, offre: { nom: "École de recette", categorie: "école", portee: "primaire", horaires: null, accessibilite: null },
    sources: [{ source: "Offre", producteur: "Producteur de recette", version: "v-equip", periode: "2025", empreinte: "abc123" }], valeur: n, unite: "m",
  }),
  "/geodata/api/contraintes-site": (r, n) => {
    const q = Object.fromEntries(new URL(r.url()).searchParams);
    return { zone: q.zone, revision: Number(q.revision), couche: q.couche, version: q.version, source: "source-recette", licence: "Licence de recette",
      attribution: "Attribution de recette", date: q.date, ecartes: 0, constats: [{ code: "A", nature: "clause", document: "Document de recette",
        repere: `Article ${n}`, constat: `Extrait ${n} de recette.`, juridiction: "Secteur de recette", debut: "2025-01-01", fin: null, scenario: null, nonCompensable: true }] };
  },
  "/geodata/api/terrain/profil": (r, n) => ({
    points: [0, 10].map((chainage) => ({ chainage, lon: 1, lat: 1, altitude: n, source: "mnt", interpolee: false })),
    sources: [{ versionId: "mnt", titre: "MNT de recette", produit: "MNT", attribution: "Attribution de recette", pas: { metres: 10 },
      referenceVerticale: { statut: "declaree", code: "D1", libelle: "Datum de recette", origine: "documentation", source: "Recette" } }],
    transitions: [], lacunes: [], referencesEcartees: [], chainage: `Profil ${n} de recette`,
  }),
};

async function services(page, etat) {
  const lectures = {
    "/auth/me": { id: "recette-05", email: "studio@example.invalid", displayName: "Studio", emailVerified: true },
    "/notifications": { seenAt: null, items: [] }, "/projects": [],
    "/geodata/api/territoires": { pays: [] }, "/geodata/api/registre-sources": { registre: null },
    "/studio05/api/catalogues/actif": { catalogue: null }, "/sites/api/sites": { sites: [] }, "/sites/api/sites/s-recette": SITE, "/geodata/api/zones": { zones: [{ id: ZONE.id, nom: "Zone de recette" }] },
    "/geodata/api/terrain/jeux": { jeux: [] }, "/geodata/api/colorgram/palettes": { palettes: [], limite: 200 }, "/geodata/api/catalogue": { couches: COUCHES, suivant: null },
  };
  for (const [p, json] of Object.entries(lectures)) await page.route((u) => u.pathname === p, (r) => r.request().resourceType() === "document" ? r.fallback() : r.fulfill({ json }));
  await page.route((u) => u.pathname.startsWith("/studio05/api/scenarios"), (r) => r.fulfill({ status: 404, json: { error: "not_found" } }));
  await page.route((u) => u.pathname.startsWith("/studio05/api/studies"), (r) => {
    const p = new URL(r.request().url()).pathname, e = etat.etude;
    if (p === "/studio05/api/studies") return r.fulfill({ json: { studies: e ? [{ id: e.id, revision: e.revision, nom: "Étude de recette L16-5" }] : [] } });
    return e && p === `/studio05/api/studies/${e.id}` ? r.fulfill({ json: e }) : r.fulfill({ status: 404, json: { error: "not_found" } });
  });
  for (const [p, reponse] of Object.entries(CALCULS)) await page.route((u) => u.pathname === p, (r) => {
    const rang = etat.demandes.push(p);
    // Les demandes restent en attente : la recette choisit l'ordre des réponses et leur contenu.
    etat.attente.push({ repondre: (n) => r.fulfill({ json: n === null ? { illisible: true } : reponse(r.request(), n) }), rang });
  });
}

async function recette(browser, langue, viewport) {
  const t = (fr) => langue === "fr" ? fr : EN[fr] ?? assert.fail("Sans anglais : " + fr);
  const contexte = await browser.newContext({ viewport, hasTouch: viewport.width === 390, serviceWorkers: "block", acceptDownloads: true, deviceScaleFactor: OUT ? 2 : 1 });
  const page = await contexte.newPage();
  page.setDefaultTimeout(15_000);
  await page.addInitScript(({ code, chemins }) => {
    localStorage.setItem("fadi.langue", code);
    // L'interruption est ignorée pour les quatre calculs : la réponse tardive parvient vraiment à l'écran.
    const appel = window.fetch;
    window.fetch = (cible, options) => chemins.some((c) => String(cible?.url ?? cible).includes(c)) ? appel(cible, { ...options, signal: undefined }) : appel(cible, options);
  }, { code: langue, chemins: Object.keys(CALCULS) });
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  const etat = { etude: null, demandes: [], attente: [] };
  await services(page, etat);
  await page.goto(BASE + "/studio/analyse-sites?onglet=livrer");
  const studio = page.locator(".analyse-sites");
  const onglet = (id) => studio.locator(`nav a[href*="onglet=${id}"]`).click();
  const bouton = (racine, fr) => racine.getByRole("button", { name: t(fr), exact: true });

  const [fichier] = await Promise.all([page.waitForEvent("download"), bouton(studio, "Exporter le brouillon JSON").click()]);
  let texte = "";
  for await (const morceau of await fichier.createReadStream()) texte += morceau;
  const brouillon = JSON.parse(texte);
  const revision = (numero, bati) => ({ id: "41", revision: numero, sources: [SOURCE], configuration: {
    ...brouillon, schema: "studio05-brouillon/2", cadre: { ...brouillon.cadre, nom: "Étude de recette L16-5" }, couleurs: { ...brouillon.couleurs, Bâti: bati },
    references: [{ id: SOURCE.id, titre: "Source de recette", empreinte: SOURCE.revision }],
    contexteSite: { format: "fadi.site-context/1", site: { id: "s-recette", revision: "1" },
      perimetres: [{ role: "zone-etude", geometrie: ZONE, repere: { type: "geographic", crs: "OGC:CRS84" }, surfaceDeclaree: null, surfaceMesuree: null }], transformations: [] },
  } });
  const ouvrirEtude = async (etude) => {
    etat.etude = etude;
    await onglet("cadrer");
    const sommaire = studio.locator("summary").filter({ hasText: new RegExp(`^${t("Études")}`) }), panneau = sommaire.locator("xpath=..");
    if (await panneau.getAttribute("open") === null) await sommaire.click();
    const choisir = panneau.getByLabel(t("Choisir une étude"), { exact: true });
    await choisir.locator('option[value="41"]').waitFor({ state: "attached" });
    await choisir.selectOption("41");
    await Promise.all([page.waitForResponse((r) => new URL(r.url()).pathname === "/studio05/api/studies/41"), bouton(panneau, "Ouvrir").first().click()]);
  };
  const famille = async (numero) => {
    await onglet("analyser");
    await (await listeFamilles(studio)).locator("button").filter({ hasText: numero + " · " }).click();
  };
  const deplier = async (racine) => { for (const s of await racine.locator("details.as-section-pliee:not([open]) > summary").all().then((l) => l.reverse())) await s.click(); };
  const photo = async (racine, nom) => { if (OUT) await racine.screenshot({ path: `${OUT}/${nom}-${langue}-${viewport.width}.png`, style: ".fadi-skip { visibility: hidden !important; }" }); };
  const demande = async (n) => { for (let i = 0; i < 100 && etat.attente.length < n; i++) await page.waitForTimeout(50); assert.equal(etat.attente.length, n); };

  /** Annuler, relancer, puis laisser la réponse annulée arriver APRÈS la nouvelle ; enfin une réponse illisible. */
  async function eprouver({ nom, racine, lancer, valeur, motif, pliee, alerte = true }) {
    const annuler = bouton(racine, "Annuler le calcul"), annule = racine.getByRole("status").filter({ hasText: t("Non évalué : calcul annulé, aucune valeur n’est retenue.") });
    etat.attente.length = 0;
    // Une première valeur est à l'écran : elle ne doit plus se lire pendant la demande suivante ni après son annulation.
    await lancer.click();
    await demande(1);
    await etat.attente[0].repondre(11);
    await racine.getByText(valeur(11)).first().waitFor();
    await lancer.click();
    await annuler.waitFor();
    assert.equal(await racine.getByText(valeur(11)).count(), 0, `${nom} : l'ancienne valeur ne reste pas pendant la demande`);
    await photo(racine, `${nom}-1-en-cours`);
    // Le profil lit d'abord les jeux du terrain, puis envoie son calcul : annulé pendant cette lecture, il ne l'envoie pas.
    // La réponse tardive à éprouver demande un calcul déjà parti.
    await demande(2);
    await annuler.focus();
    await page.keyboard.press("Enter");
    await annule.waitFor();
    assert.equal(await annuler.count(), 0);
    assert.equal(await racine.getByText(valeur(11)).count(), 0, `${nom} : aucune ancienne valeur après l'annulation`);
    assert.equal(await racine.evaluate((e) => e.contains(document.activeElement)), true, `${nom} : le focus reste dans la carte après l'annulation`);
    await photo(racine, `${nom}-2-annule`);
    if (pliee) {
      await pliee.locator("summary").click();
      assert.match(await pliee.locator(".as-section-ligne").textContent(), new RegExp(t("Non évalué : calcul annulé, aucune valeur n’est retenue.").replace(/[.()]/g, "\\$&")));
      await photo(racine, `${nom}-3-annule-plie`);
      await pliee.locator("summary").click();
    }
    await lancer.click();
    await demande(3);
    await etat.attente[2].repondre(33);
    await racine.getByText(valeur(33)).first().waitFor();
    await etat.attente[1].repondre(22);
    await page.waitForTimeout(250);
    assert.equal(await racine.getByText(valeur(22)).count(), 0, `${nom} : la réponse tardive ne s'affiche pas`);
    assert.ok(await racine.getByText(valeur(33)).count(), `${nom} : la nouvelle valeur reste`);
    assert.equal(await annule.count(), 0);
    if (motif) {
      await lancer.click();
      await demande(4);
      await etat.attente[3].repondre(null);
      await (alerte ? racine.getByRole("alert") : racine).getByText(t(motif), { exact: true }).waitFor();
      assert.equal(await annuler.count(), 0, `${nom} : une réponse illisible met fin au calcul`);
    }
  }

  await ouvrirEtude(revision(3, "#112233"));
  await famille("06");
  const ratios = studio.getByRole("heading", { name: t("Emprise d’une couche dans le périmètre"), exact: true }).locator("xpath=ancestor::article[1]");
  await ratios.getByLabel(t("Périmètre de mesure"), { exact: true }).selectOption(JSON.stringify(["zone-etude", ZONE.id, ZONE.revision]));
  await ratios.getByLabel(t("Source retenue"), { exact: true }).selectOption(JSON.stringify([SOURCE.id, SOURCE.revision]));
  const calque = ratios.getByLabel(t("Couche polygonale qualifiée"), { exact: true });
  await calque.locator('option[value="bati"]').waitFor({ state: "attached" });
  await calque.selectOption("bati");
  await eprouver({ nom: "ratios", racine: ratios, lancer: bouton(ratios, "Calculer l’emprise"), valeur: (n) => `${n} %`, motif: "Impossible de calculer la mesure." });

  await famille("07");
  const trajet = studio.locator("article").filter({ has: page.locator('input[name="code"]') }).first();
  await trajet.locator('select[name="equipements"] option[value="equip"]').waitFor({ state: "attached" });
  await deplier(trajet);
  await trajet.locator('input[name="code"]').fill("001");
  await eprouver({ nom: "mobilite", racine: trajet, lancer: bouton(trajet, "Calculer le trajet"), valeur: (n) => new RegExp(`^${n} m$`), motif: "Réponse du calcul illisible.", alerte: false, pliee: trajet.locator("details.as-section-pliee").nth(1) });

  await famille("13");
  const contraintes = studio.getByTestId("studio05-contraintes");
  const documentaire = contraintes.getByLabel(t("Couche documentaire"), { exact: true });
  await contraintes.locator('option[value="doc"]').waitFor({ state: "attached" });
  await deplier(contraintes);
  await documentaire.selectOption("doc");
  await contraintes.locator('input[name="date"]').fill("2025-02-01");
  await eprouver({ nom: "contraintes", racine: contraintes, lancer: bouton(contraintes, "Examiner les sources"), valeur: (n) => `Extrait ${n} de recette.`,
    motif: "Lecture des constats impossible.", pliee: contraintes.locator("details.as-section-pliee").nth(1) });

  await famille("03");
  const lire = bouton(studio, "Lire le profil"), profil = lire.locator("xpath=ancestor::article[1]");
  // L'analyse se charge à sa première ouverture : les cinq champs sont attendus avant d'être lus.
  await profil.locator('input:not([type="hidden"])').nth(4).waitFor();
  const champs = await profil.locator('input:not([type="hidden"])').all();
  for (const [i, v] of ["1", "1", "1.001", "1.001", "10"].entries()) await champs[i].fill(v);
  await eprouver({ nom: "profil", racine: profil, lancer: lire, valeur: (n) => `Profil ${n} de recette`, motif: "Profil indisponible." });

  // La même étude rouverte à une autre révision montre les couleurs de cette révision, pas celles de la précédente.
  const bati = async () => {
    await onglet("presenter");
    await studio.getByRole("tab", { name: "Colorgram", exact: true }).click();
    return (await studio.getByRole("tabpanel", { name: "Colorgram", exact: true }).locator('input[type="color"]').evaluateAll((c) => c.map((x) => x.value))).join(" ");
  };
  assert.match(await bati(), /#112233/i);
  await ouvrirEtude(revision(4, "#445566"));
  const couleurs = await bati();
  assert.match(couleurs, /#445566/i, "la palette suit la révision ouverte");
  assert.doesNotMatch(couleurs, /#112233/i);

  assert.deepEqual(erreurs, []);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await contexte.close();
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const largeurs = [{ width: 1280, height: 900 }, { width: 390, height: 844 }];
  for (const [langue, viewport] of [["fr", largeurs[0]], ["en", largeurs[1]], ["en", largeurs[0]], ["fr", largeurs[1]]]) {
    await recette(browser, langue, viewport);
    console.log(`${langue} ${viewport.width} : annulation, réponse tardive, réponse illisible et palette vérifiées.`);
  }
} finally {
  await browser.close();
}
console.log("Studio 05 L16-5 : quatre calculs annulables, réponses tardives ignorées.");
