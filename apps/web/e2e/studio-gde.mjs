// Recette GDE-L12b (partie 1) : un diagramme GeoData publié choisi dans Studio 05, Présenter › Vues, puis cité
// par le Récit. Véritable enveloppe React, services HTTP de recette isolés, sans base ni compte.
// Deux passages : FR 1280 (souris) puis EN 390 (tactile). Couverture : étude enregistrée avec sa zone d'étude ;
// liste des révisions publiées de la zone (une autre révision de zone n'est pas proposée) ; rendu en lecture seule
// par l'entrée publique GeoData (D6) après relecture ; provenance et préférences pliées par défaut ; retrait, puis
// brouillon identique octet pour octet à celui d'avant le choix ; vue courante du Récit qui cite le diagramme ;
// diagramme indisponible avec son motif et sans image. Aucune requête de projet, aucun calcul.
// La partie 2 (remise K5 au Portfolio) relève de GDE-L12c.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { ouvrirSection } from "./lib-sections-pliees.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });

// Témoins synthétiques : une zone carrée construite par une fonction, aucune coordonnée réelle.
const anneau = (x0, y0, d) => [[x0, y0], [x0 + d, y0], [x0 + d, y0 + d], [x0, y0 + d], [x0, y0]];
const empreinte = (c) => c.repeat(64);
const ETUDE = { id: "42", revision: 4 };
const ZONE = {
  id: "z-recette", nature: "zone", etat: "active", crs: "EPSG:4326", nom: "Zone de recette", texte: "", provenance: "dessin", revision: 2,
  geometrieReparee: false, geometrie: { type: "Polygon", coordinates: [anneau(0.1, 0.1, 0.01)] },
  aireM2: 1234567, avertissement: "", creeLe: "2026-12-18T09:00:00.000Z",
};
const refDiagramme = (id, revision, e, zoneRevision = ZONE.revision) =>
  ({ format: "geospatial-diagram/1", id, revision, zone: { id: ZONE.id, revision: zoneRevision }, empreinte: e });
const DIAG_OK = refDiagramme("d-recette", 3, empreinte("a"));
const DIAG_KO = refDiagramme("d-actualiser", 2, empreinte("b"));
const DIAG_AUTRE_ZONE = refDiagramme("d-ancienne-zone", 1, empreinte("c"), 1);
const PUBLIES = [
  { nom: "Superposition (recette)", creeLe: "2026-12-18T09:00:00.000Z", reference: DIAG_OK },
  { nom: "Usages à actualiser (recette)", creeLe: "2026-12-17T09:00:00.000Z", reference: DIAG_KO },
  { nom: "Zone précédente (recette)", creeLe: "2026-12-10T09:00:00.000Z", reference: DIAG_AUTRE_ZONE },
];

const nouveauJournal = () => ({ projets: [], calculs: [], ecritures: [], publies: [], relectures: [], etude: null });

async function servicesDeRecette(page, journal) {
  page.on("request", (r) => {
    const url = new URL(r.url());
    const chemin = url.pathname;
    if (r.resourceType() === "fetch" && /^\/projects(?:\/|$)/.test(chemin)) journal.projets.push(chemin);
    if (r.method() === "POST" && (/^\/geodata\/api\/(?:analyses|ratios-spatiaux|terrain\/profil)$/.test(chemin) || /\/compute(?:\/|$)|\/resultats$/.test(chemin)))
      journal.calculs.push(chemin);
    // Présenter ne publie, ne modifie ni ne supprime rien dans GeoData.
    if (chemin.startsWith("/geodata/api/diagrammes") && r.method() !== "GET" && !chemin.endsWith("/relecture")) journal.ecritures.push(chemin);
  });
  await page.route("**/auth/me", (r) => r.fulfill({ json: { id: "recette-05", email: "studio@example.invalid", displayName: "Studio", emailVerified: true } }));
  await page.route("**/notifications", (r) => r.fulfill({ json: { seenAt: null, items: [] } }));
  await page.route("**/projects", (r) => r.fulfill({ json: [] }));
  await page.route("**/geodata/api/territoires", (r) => r.fulfill({ json: { pays: [{ code: "XX", nom: "Territoire de recette" }] } }));
  await page.route("**/geodata/api/territoires/XX/unites", (r) => r.fulfill({ json: { unites: [] } }));
  await page.route("**/geodata/api/registre-sources", (r) => r.fulfill({ json: { registre: null } }));
  await page.route((url) => url.pathname === "/geodata/api/catalogue", (r) => r.fulfill({ json: { couches: [], suivant: null } }));
  await page.route("**/studio05/api/catalogues/actif", (r) => r.fulfill({ json: { catalogue: null } }));
  await page.route((url) => url.pathname === "/sites/api/sites", (r) => r.fulfill({ json: { sites: [] } }));
  await page.route((url) => url.pathname === "/geodata/api/zones", (r) => r.fulfill({ json: { zones: [ZONE] } }));
  await page.route((url) => url.pathname === "/geodata/api/colorgram/palettes", (r) => r.fulfill({ json: { palettes: [], limite: 200 } }));
  // L12b-0 : révisions publiées de la zone, la plus récente d'abord.
  await page.route((url) => url.pathname === "/geodata/api/diagrammes/publies", (r) => {
    journal.publies.push(new URL(r.request().url()).searchParams.get("zoneId"));
    return r.fulfill({ json: { publies: PUBLIES, suite: false, indisponibles: null } });
  });
  // Relecture : la révision 3 est disponible, la révision 2 demande une actualisation de la zone.
  await page.route((url) => url.pathname === "/geodata/api/diagrammes/relecture", (r) => {
    const ref = r.request().postDataJSON();
    journal.relectures.push(`${ref.id}@${ref.revision}`);
    if (ref.id === DIAG_OK.id && ref.revision === DIAG_OK.revision) return r.fulfill({ json: { etat: "disponible", reference: DIAG_OK, diagramme: {
      id: DIAG_OK.id, revision: 3, etat: "publie", nom: "Superposition (recette)", zoneId: ZONE.id, revisionZone: ZONE.revision,
      carte: { format: "geodata-composition/1", camera: { lon: 0, lat: 0, zoom: 4, cap: 0 }, fond: "neutre", couches: [] },
      traces: [{ type: "contour", visible: true, opacite: 1 }, { type: "sommets", visible: false, opacite: 1 }],
      mode: "rectangle", creeLe: "2026-12-18T09:00:00.000Z",
    } } });
    return r.fulfill({ json: { etat: "indisponible", motif: "actualisation_requise" } });
  });
  await page.route((url) => url.pathname === "/studio05/api/studies" || url.pathname.startsWith("/studio05/api/studies/"), (r) => {
    const req = r.request();
    const chemin = new URL(req.url()).pathname;
    if (req.method() === "GET" && chemin === "/studio05/api/studies") {
      return r.fulfill({ json: { studies: journal.etude ? [{ ...ETUDE, nom: journal.etude.configuration.cadre.nom }] : [] } });
    }
    if (req.method() === "GET" && chemin === `/studio05/api/studies/${ETUDE.id}` && journal.etude) return r.fulfill({ json: journal.etude });
    return r.fulfill({ status: 404, json: { error: "not_found" } });
  });
  // ASP-L11 : le panneau Études lit les sources et les reçus de scénarios ; aucun ici (`studio05-scenarios.mjs` les couvre).
  await page.route((url) => url.pathname.startsWith("/studio05/api/scenarios/sources/"), (r) => r.fulfill({ json: { sources: [] } }));
  await page.route((url) => /^\/studio05\/api\/studies\/[^/]+\/scenarios$/.test(url.pathname), (r) => r.fulfill({ json: { scenarios: [] } }));
}

// Brouillon courant, tel que Livrer l'exporte (texte brut, pour la comparaison octet pour octet).
async function brouillonExporte(page, module, t) {
  await module.locator('nav a[href*="onglet=livrer"]').click();
  const [telechargement] = await Promise.all([
    page.waitForEvent("download"),
    module.getByRole("button", { name: t.exporter, exact: true }).click(),
  ]);
  let json = "";
  for await (const morceau of await telechargement.createReadStream()) json += morceau.toString();
  return json;
}

// Étude enregistrée avec sa zone d'étude retenue, ouverte depuis Cadrer.
async function ouvrirEtude(page, module, t, journal) {
  const brouillon = JSON.parse(await brouillonExporte(page, module, t));
  journal.etude = {
    ...ETUDE, sources: [],
    configuration: {
      ...brouillon, schema: "studio05-brouillon/2", mode: "Territorial / SIG", vue: "Axonométrie",
      cadre: { ...brouillon.cadre, nom: "Étude de recette L12b" }, references: [],
      contexteSite: {
        format: "fadi.site-context/1", site: { id: "s-recette", revision: "1" },
        perimetres: [{ role: "zone-etude", geometrie: { id: ZONE.id, revision: String(ZONE.revision) },
          repere: { type: "geographic", crs: "OGC:CRS84" }, surfaceDeclaree: null, surfaceMesuree: null }],
        transformations: [],
      },
    },
  };
  delete journal.etude.configuration.statut;
  await module.locator('nav a[href*="onglet=cadrer"]').click();
  const sommaire = module.locator("summary").filter({ hasText: new RegExp(`^${t.etudes}$`) });
  await sommaire.click();
  const panneau = sommaire.locator("xpath=..");
  const choisir = panneau.getByLabel(t.choisirEtude, { exact: true });
  await choisir.locator(`option[value="${ETUDE.id}"]`).waitFor({ state: "attached" });
  await choisir.selectOption(ETUDE.id);
  await Promise.all([
    page.waitForResponse((r) => new URL(r.url()).pathname === `/studio05/api/studies/${ETUDE.id}`),
    panneau.getByRole("button", { name: t.ouvrir, exact: true }).first().click(),
  ]);
}

async function ouvrirPresenter(module, t, onglet) {
  await module.locator('nav a[href*="onglet=presenter"]').click();
  await module.getByRole("tablist", { name: t.presenterOnglets, exact: true }).getByRole("tab", { name: onglet, exact: true }).click();
  const panneau = module.getByRole("tabpanel", { name: onglet, exact: true });
  // Représentation est une section pliée (règle du 22.12.2026) : l'ouvrir avant d'y agir.
  const representation = panneau.locator('details[data-presenter-section="representation"]');
  if (await representation.count()) await ouvrirSection(representation);
  return panneau;
}

const pli = (racine, nom) => racine.locator(`details[data-presenter-pli="${nom}"]`);

const FR = {
  exporter: "Exporter le brouillon JSON", etudes: "Études", choisirEtude: "Choisir une étude", ouvrir: "Ouvrir",
  presenterOnglets: "Présenter", vues: "Vues", recit: "Récit",
  diagrammePublie: "Diagramme GeoData publié", choisirDiagramme: "Choisir un diagramme publié",
  option: (nom, n) => `${nom} · révision ${n}`, autresRevisions: "Les diagrammes publiés pour une autre révision de la zone ne sont pas proposés.",
  provenance: "Révision 3, publié le 18.12.2026", preferences: "Territorial / SIG · Plan 2D",
  lectureSeule: "Lecture seule", verifie: "Vérifié à l’ouverture", ouvrirGeoData: "Ouvrir dans GeoData", retirer: "Retirer de la représentation",
  indisponible: "Diagramme indisponible",
  motifZone: "La zone a changé depuis la publication. Publiez une nouvelle révision dans GeoData, puis choisissez-la ici.",
  vueCourante: "Diagramme GeoData publié, révision 3, zone révision 2", ajouter: "Ajouter la vue au récit",
  compte: (n) => `${n} ${n > 1 ? "cartes" : "carte"} sur 24`,
};
const EN = {
  exporter: "Export draft as JSON", etudes: "Studies", choisirEtude: "Choose a study", ouvrir: "Open",
  presenterOnglets: "Present", vues: "Views", recit: "Story",
  diagrammePublie: "Published GeoData diagram", choisirDiagramme: "Choose a published diagram",
  option: (nom, n) => `${nom} · revision ${n}`, autresRevisions: "Diagrams published for another revision of the zone are not offered.",
  provenance: "Revision 3, published on 18.12.2026", preferences: "Territorial / GIS · 2D plan",
  lectureSeule: "Read-only", verifie: "Checked on opening", ouvrirGeoData: "Open in GeoData", retirer: "Remove from representation",
  indisponible: "Diagram unavailable",
  motifZone: "The zone has changed since publication. Publish a new revision in GeoData, then choose it here.",
  vueCourante: null, ajouter: "Add view to story",
  compte: (n) => `${n} ${n === 1 ? "card" : "cards"} of 24`,
};

async function passage(t, options) {
  const journal = nouveauJournal();
  const contexte = await browser.newContext(options.contexte);
  if (options.anglais) await contexte.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
  const page = await contexte.newPage();
  await servicesDeRecette(page, journal);
  await page.goto(BASE + "/studio/analyse-sites?onglet=cadrer");
  if (options.anglais) await page.waitForFunction(() => document.documentElement.lang === "en");
  const module = page.locator(".analyse-sites");
  const toucher = (locator) => options.tactile ? locator.tap() : locator.click();

  await ouvrirEtude(page, module, t, journal);
  const avant = await brouillonExporte(page, module, t);
  assert.ok(!("diagramme" in JSON.parse(avant)), "aucun diagramme avant le choix");
  // r2 : l'étude est enregistrée en Axonométrie ; le choix la porte sur Plan 2D, le retrait doit la rendre.
  assert.equal(JSON.parse(avant).vue, "Axonométrie");

  // Vues : seules les révisions publiées pour la révision retenue de la zone sont proposées.
  let vues = await ouvrirPresenter(module, t, t.vues);
  const liste = vues.getByLabel(t.diagrammePublie, { exact: true });
  await liste.waitFor();
  await vues.getByText(t.autresRevisions, { exact: true }).waitFor();
  assert.deepEqual(await liste.locator("option").allTextContents(),
    [t.choisirDiagramme, t.option(PUBLIES[0].nom, 3), t.option(PUBLIES[1].nom, 2)]);
  assert.deepEqual([...new Set(journal.publies)], [ZONE.id]);

  // Choix : relecture par GeoData (D6), puis rendu en lecture seule ; les sections restent pliées.
  await liste.selectOption({ label: t.option(PUBLIES[0].nom, 3) });
  const carte = vues.locator("[data-presenter-diagramme]");
  await carte.locator('[data-gd-diagramme-public="disponible"]').waitFor();
  assert.equal(await carte.getAttribute("data-presenter-diagramme"), "disponible");
  assert.ok(journal.relectures.includes(`${DIAG_OK.id}@${DIAG_OK.revision}`));
  await carte.getByText(t.lectureSeule, { exact: true }).waitFor();
  await carte.getByText(t.verifie, { exact: true }).waitFor();
  for (const nom of ["provenance", "preferences"]) {
    assert.equal(await pli(carte, nom).getAttribute("open"), null, `section ${nom} pliée par défaut`);
  }
  await pli(carte, "provenance").locator("summary").getByText(t.provenance, { exact: true }).waitFor();
  await pli(carte, "preferences").locator("summary").getByText(t.preferences, { exact: true }).waitFor();
  // Composition de recette sans couche : la légende n'a aucune entrée et n'est pas proposée.
  assert.equal(await pli(carte, "legende").count(), 0);
  // GDE-L12d : adresse directe du diagramme et de sa révision, retour à l'étude ; aucune position (ni v, ni c, ni carte).
  const adresse = new URLSearchParams({ z: DIAG_OK.zone.id, d: [DIAG_OK.id, DIAG_OK.revision, DIAG_OK.zone.revision].join("~"), retour: "etude" });
  assert.equal(await carte.getByRole("link", { name: t.ouvrirGeoData }).getAttribute("href"), "/geodata#" + adresse);
  const avecDiagramme = JSON.parse(await brouillonExporte(page, module, t));
  assert.deepEqual(avecDiagramme.diagramme, DIAG_OK, "la référence est gardée avec l'étude");
  assert.equal(avecDiagramme.vue, "Plan 2D", "le diagramme porte la vue sur Plan 2D");

  // Retirer : le brouillon redevient celui d'avant le choix, octet pour octet, vue de l'auteur comprise (r2).
  vues = await ouvrirPresenter(module, t, t.vues);
  await toucher(vues.getByRole("button", { name: t.retirer }));
  await vues.locator('[data-presenter-diagramme="aucun"]').waitFor();
  assert.equal(await brouillonExporte(page, module, t), avant, "étude sans diagramme inchangée");

  // Récit : la vue courante cite le diagramme choisi ; une carte est ajoutée.
  vues = await ouvrirPresenter(module, t, t.vues);
  await vues.getByLabel(t.diagrammePublie, { exact: true }).selectOption({ label: t.option(PUBLIES[0].nom, 3) });
  await vues.locator('[data-gd-diagramme-public="disponible"]').waitFor();
  const recit = await ouvrirPresenter(module, t, t.recit);
  // Vue courante : le libellé composé n'est vérifié qu'en français (source des textes), comme ASP-L15d.
  if (t.vueCourante) await recit.locator(".as-recit-courante").getByText(new RegExp(t.vueCourante)).waitFor();
  await toucher(recit.getByRole("button", { name: t.ajouter, exact: true }));
  await recit.getByText(t.compte(1), { exact: true }).waitFor();
  // Sous 600 px la vignette du Récit est masquée (recit-etude.css) : l'état se lit dans le DOM, sans exiger qu'elle soit visible.
  await recit.locator("[data-recit-carte]").first().locator('[data-gd-diagramme-public="disponible"]').waitFor({ state: "attached" });

  // Diagramme indisponible : motif propre à Vues, rien du diagramme n'est dessiné.
  vues = await ouvrirPresenter(module, t, t.vues);
  await vues.getByLabel(t.diagrammePublie, { exact: true }).selectOption({ label: t.option(PUBLIES[1].nom, 2) });
  // Le statut sous « Plan 2D » (liste des vues) dit aussi « Diagramme indisponible » : lire l'avis dans la représentation.
  const representation = vues.locator("[data-presenter-diagramme]");
  await representation.getByText(t.indisponible, { exact: true }).waitFor();
  // Le motif suit le titre dans le même avis (après un saut de ligne) : il se lit dans le texte de l'avis.
  assert.ok((await representation.getByRole("alert").innerText()).includes(t.motifZone), "motif de la zone changée");
  assert.equal(await vues.locator("[data-presenter-diagramme]").getAttribute("data-presenter-diagramme"), "indisponible");
  assert.equal(await vues.locator("[data-gd-diagramme-public] svg, [data-gd-diagramme-public] canvas").count(), 0);
  assert.equal(await vues.getByText(t.verifie, { exact: true }).count(), 0);

  assert.deepEqual(journal.calculs, [], "présenter ne relance aucun calcul");
  assert.deepEqual(journal.ecritures, [], "aucune écriture dans GeoData");
  assert.deepEqual(journal.projets, [], "Studio 05 reste indépendant des projets");
  await contexte.close();
}

try {
  await passage(FR, { contexte: { viewport: { width: 1280, height: 900 } } });
  console.log("GDE-L12b FR 1280 : liste de la zone, rendu D6, sections pliées, retrait octet pour octet, Récit et motif vérifiés.");
  await passage(EN, { anglais: true, tactile: true, contexte: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } });
  console.log("GDE-L12b EN 390: zone list, D6 rendering, folded sections, byte-identical removal, story and reason verified.");
} finally {
  await browser.close();
}
