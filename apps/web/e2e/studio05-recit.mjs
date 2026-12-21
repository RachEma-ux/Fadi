// Recette ASP-L13 (QA-23, GS-12) : Récit de Studio 05, éditeur et lecteur C2.
// Véritable enveloppe React, services HTTP de recette isolés. Deux passages :
// FR 1280 (souris et clavier, horloge pilotée) puis EN 390 (tactile, mouvement réduit).
// Couverture : récit vide ; récit de trois cartes citables et d'une carte importée ;
// ajouter, modifier, déplacer (aller-retour), retirer ; lecteur en dialogue, table C2,
// accès direct, Précédent et Suivant, lecture automatique de 5 s, relecture de chaque
// référence à l'affichage, motif d'indisponibilité, restauration à la fermeture.
// Aucune requête de projet, aucun calcul relancé par la présentation.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });

// Témoin synthétique : une zone carrée construite par une fonction, aucune coordonnée réelle.
const anneau = (x0, y0, d) => [[x0, y0], [x0 + d, y0], [x0 + d, y0 + d], [x0, y0 + d], [x0, y0]];
const ZONE = {
  id: "z-recette", nature: "zone", etat: "active", crs: "EPSG:4326", nom: "Zone de recette", texte: "", provenance: "dessin", revision: 2,
  geometrieReparee: false, geometrie: { type: "Polygon", coordinates: [anneau(0.1, 0.1, 0.01)] },
  aireM2: 1234567, avertissement: "", creeLe: "2026-12-18T09:00:00.000Z",
};
const empreinte = (c) => c.repeat(64);
const refDiagramme = (id, revision, e) => ({ format: "geospatial-diagram/1", id, revision, zone: { id: ZONE.id, revision: ZONE.revision }, empreinte: e });
const DIAG_OK = refDiagramme("d-recette", 3, empreinte("a"));
const DIAG_KO = refDiagramme("d-ancien", 1, empreinte("b"));
const carte = (id, titre, legende, mode, vue, reference) => ({ format: "studio05-recit/2", id, titre, legende, mode, vue, reference });
const CARTES = [
  carte("c-situation", "Situation de la zone (recette)", "Texte de recette pour la situation.", "Territorial / SIG", "Plan 2D",
    { genre: "situation", zone: { id: ZONE.id, revision: ZONE.revision } }),
  carte("c-usages", "Usages au sol (recette)", "Texte de recette pour le diagramme.", "Territorial / SIG", "Plan 2D",
    { genre: "diagramme", diagramme: DIAG_OK }),
  carte("c-ancien", "Diagramme ancien (recette)", "Texte de recette pour une référence périmée.", "Comparatif", "Plan 2D",
    { genre: "diagramme", diagramme: DIAG_KO }),
];
const IMPORTEE = { titre: "Morphologie bâtie", mode: "Volumétrique", vue: "Axonométrie" };

async function servicesDeRecette(page, journal) {
  page.on("request", (r) => {
    const chemin = new URL(r.url()).pathname;
    if (r.resourceType() === "fetch" && /^\/projects(?:\/|$)/.test(chemin)) journal.projets.push(chemin);
    if (r.method() === "POST" && (/^\/geodata\/api\/(?:analyses|ratios-spatiaux|terrain\/profil)$/.test(chemin) || /\/compute(?:\/|$)/.test(chemin)))
      journal.calculs.push(chemin);
  });
  await page.route("**/auth/me", (r) => r.fulfill({ json: { id: "recette-05", email: "studio@example.invalid", displayName: "Studio", emailVerified: true } }));
  await page.route("**/notifications", (r) => r.fulfill({ json: { seenAt: null, items: [] } }));
  await page.route("**/projects", (r) => r.fulfill({ json: [] }));
  await page.route("**/geodata/api/territoires", (r) => r.fulfill({ json: { pays: [{ code: "XX", nom: "Territoire de recette" }] } }));
  await page.route("**/geodata/api/territoires/XX/unites", (r) => r.fulfill({ json: { unites: [] } }));
  await page.route("**/geodata/api/registre-sources", (r) => r.fulfill({ json: { registre: null } }));
  await page.route((url) => url.pathname === "/geodata/api/catalogue", (r) => r.fulfill({ json: { couches: [], suivant: null } }));
  await page.route("**/studio05/api/catalogues/actif", (r) => r.fulfill({ json: { catalogue: null } }));
  await page.route((url) => url.pathname === "/studio05/api/studies", (r) => r.fulfill({ json: { studies: [] } }));
  await page.route((url) => url.pathname === "/sites/api/sites", (r) => r.fulfill({ json: { sites: [] } }));
  await page.route((url) => url.pathname === "/geodata/api/zones", (r) => { journal.zones++; return r.fulfill({ json: { zones: [ZONE] } }); });
  await page.route((url) => url.pathname === "/geodata/api/colorgram/palettes", (r) => r.fulfill({ json: { palettes: [], limite: 200 } }));
  // Relecture GDE-L12b-0 : la révision 3 est disponible, la révision 1 a vu sa zone changer.
  await page.route((url) => url.pathname === "/geodata/api/diagrammes/relecture", (r) => {
    const ref = r.request().postDataJSON();
    journal.relectures.push(`${ref.id}@${ref.revision}`);
    if (ref.id === DIAG_OK.id && ref.revision === DIAG_OK.revision) return r.fulfill({ json: { etat: "disponible", reference: DIAG_OK, diagramme: {
      id: DIAG_OK.id, revision: 3, etat: "publie", nom: "Usages au sol", zoneId: ZONE.id, revisionZone: ZONE.revision,
      carte: { format: "geodata-composition/1", camera: { lon: 0, lat: 0, zoom: 4, cap: 0 }, fond: "neutre", couches: [] },
      traces: [{ type: "contour", visible: true, opacite: 1 }, { type: "sommets", visible: false, opacite: 1 }],
      mode: "rectangle", creeLe: "2026-12-18T09:00:00.000Z",
    } } });
    return r.fulfill({ json: { etat: "indisponible", motif: "zone_divergente" } });
  });
}

const nouveauJournal = () => ({ projets: [], calculs: [], relectures: [], zones: 0 });

// Brouillon courant, tel que Livrer l'exporte.
async function configurationExportee(page, module, t) {
  await module.locator('nav a[href*="onglet=livrer"]').click();
  const [telechargement] = await Promise.all([
    page.waitForEvent("download"),
    module.getByRole("button", { name: t.exporter, exact: true }).click(),
  ]);
  let json = "";
  for await (const morceau of await telechargement.createReadStream()) json += morceau.toString();
  return JSON.parse(json);
}

// Brouillon exporté (Livrer) puis réimporté (Cadrer) avec le récit voulu : chemin réel de l'interface.
async function remplacerRecit(page, module, t, recit) {
  // Onglets de l'étude atteints par leur adresse (?onglet=), identique dans les deux langues.
  const onglet = (id) => module.locator(`nav a[href*="onglet=${id}"]`);
  const configuration = await configurationExportee(page, module, t);
  configuration.recit = recit;
  await onglet("cadrer").click();
  await module.locator('input[type="file"]').setInputFiles({ name: "studio05-recit.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(configuration)) });
  await module.getByRole("button", { name: t.remplacer, exact: true }).click();
  await onglet("presenter").click();
  await module.getByRole("tablist", { name: t.presenterOnglets, exact: true }).getByRole("tab", { name: t.recit, exact: true }).click();
  return module.getByRole("tabpanel", { name: t.recit, exact: true });
}

const titres = (panneau) => panneau.locator("[data-recit-carte] [data-recit-titre]").allTextContents();
const lecteurDe = (page, t) => page.getByRole("dialog", { name: new RegExp(t.lecteurPrefixe) });
async function carteAffichee(lecteur, t, n, total) {
  await lecteur.getByRole("heading", { level: 2, name: t.lecteurTitre(n, total), exact: true }).waitFor();
  assert.equal(await lecteur.getByRole("button", { name: String(n), exact: true }).getAttribute("aria-current"), "step");
}

const FR = {
  presenterOnglets: "Présenter", recit: "Récit",
  exporter: "Exporter le brouillon JSON", remplacer: "Remplacer le brouillon",
  vide: "Commencez par une vue.", compte: (n) => `${n} ${n > 1 ? "cartes" : "carte"} sur 24`,
  ajouter: "Ajouter la vue au récit", lire: "Lire le récit", importee: "Carte importée, sans référence enregistrée",
  texteAuteur: "Texte de l’auteur", modifier: "Modifier", monter: "Monter", descendre: "Descendre", retirer: "Retirer",
  titre: "Titre", enregistrer: "Enregistrer", fermer: "Fermer", precedent: "Précédent", suivant: "Suivant",
  lecteurPrefixe: "^Récit, carte ", lecteurTitre: (n, total) => `Récit, carte ${n} sur ${total}`,
  auto: "Lecture automatique, 5 s par carte", indispo: "Carte indisponible", titreDiagramme: "Diagramme GeoData publié",
};
const EN = {
  presenterOnglets: "Present", recit: "Story",
  exporter: "Export draft as JSON", remplacer: "Replace draft",
  vide: "Start with a view.", compte: (n) => `${n} ${n === 1 ? "card" : "cards"} of 24`,
  ajouter: "Add view to story", lire: "Play story", importee: "Imported card, no saved reference",
  texteAuteur: "Author’s text", modifier: "Modify", monter: "Move up", descendre: "Move down", retirer: "Remove",
  titre: "Title", enregistrer: "Save", fermer: "Close", precedent: "Previous", suivant: "Next",
  lecteurPrefixe: "^Story, card ", lecteurTitre: (n, total) => `Story, card ${n} of ${total}`,
  auto: "Autoplay, 5 s per card", autoCoupee: "Autoplay off: your system asks to reduce motion.", indispo: "Card unavailable",
  titreDiagramme: "Published GeoData diagram",
};

try {
  // ---- Passage 1 : FR 1280, souris et clavier, horloge pilotée ----
  {
    const t = FR, journal = nouveauJournal();
    const contexte = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "no-preference" });
    const page = await contexte.newPage();
    await page.clock.install({ time: new Date("2026-12-21T10:00:00Z") });
    await servicesDeRecette(page, journal);
    await page.goto(BASE + "/studio/analyse-sites?onglet=presenter");
    const module = page.locator(".analyse-sites");
    const presenter = module.getByRole("tablist", { name: t.presenterOnglets, exact: true });
    await presenter.getByRole("tab", { name: t.recit, exact: true }).click();
    let panneau = module.getByRole("tabpanel", { name: t.recit, exact: true });

    // GS-12, récit vide : rien à lire, aucune vue adossée à une référence.
    await panneau.getByText(t.vide, { exact: true }).waitFor();
    await panneau.getByText(t.compte(0), { exact: true }).waitFor();
    assert.equal(await panneau.getByRole("button", { name: t.lire, exact: true }).isDisabled(), true);
    assert.equal(await panneau.getByRole("button", { name: t.ajouter, exact: true }).isDisabled(), true);

    // Récit de trois cartes citables et d'une carte importée du prototype.
    panneau = await remplacerRecit(page, module, t, [...CARTES, IMPORTEE]);
    await panneau.getByText(t.compte(4), { exact: true }).waitFor();
    assert.deepEqual(await titres(panneau), [...CARTES.map((c) => c.titre), IMPORTEE.titre]);
    const cartes = panneau.locator("[data-recit-carte]");
    const importee = cartes.nth(3);
    await importee.getByText(t.importee, { exact: true }).waitFor();
    assert.equal(await importee.getByRole("button", { name: t.modifier }).count(), 0);
    assert.equal(await cartes.nth(0).getByText(t.texteAuteur, { exact: true }).isVisible(), true);
    assert.equal(await cartes.nth(0).getByRole("button", { name: t.monter }).isDisabled(), true);

    // Déplacer, aller-retour : l'ordre revient à l'identique.
    await cartes.nth(0).getByRole("button", { name: t.descendre }).click();
    assert.deepEqual((await titres(panneau)).slice(0, 2), [CARTES[1].titre, CARTES[0].titre]);
    await cartes.nth(1).getByRole("button", { name: t.monter }).click();
    assert.deepEqual((await titres(panneau)).slice(0, 3), CARTES.map((c) => c.titre));

    // Modifier : seul le texte change, le focus revient sur Modifier.
    await cartes.nth(1).getByRole("button", { name: t.modifier }).click();
    const edition = page.getByRole("dialog");
    const champTitre = edition.getByLabel(t.titre, { exact: true });
    // Titre vide permis : rien n'est enregistré à sa place, l'interface affiche le libellé par défaut traduit.
    await champTitre.fill("");
    assert.equal(await champTitre.getAttribute("placeholder"), t.titreDiagramme);
    await edition.getByRole("button", { name: t.enregistrer }).click();
    await edition.waitFor({ state: "detached" });
    assert.equal((await titres(panneau))[1], t.titreDiagramme);
    assert.equal(await cartes.nth(1).locator("[data-recit-titre-defaut]").count(), 1);
    await cartes.nth(1).getByRole("button", { name: t.modifier }).click();
    await champTitre.fill("Usages au sol, relus (recette)");
    await edition.getByRole("button", { name: t.enregistrer }).click();
    await edition.waitFor({ state: "detached" });
    assert.equal((await titres(panneau))[1], "Usages au sol, relus (recette)");
    assert.ok(await cartes.nth(1).getByRole("button", { name: t.modifier }).evaluate((el) => document.activeElement === el));

    // Retirer la carte importée : trois cartes restent, toutes citables.
    await importee.getByRole("button", { name: t.retirer }).click();
    await panneau.getByText(t.compte(3), { exact: true }).waitFor();

    // Lecteur : dialogue modal, première carte, relecture de la référence à l'affichage.
    const avant = { relectures: journal.relectures.length, zones: journal.zones };
    const lire = panneau.getByRole("button", { name: t.lire, exact: true });
    await lire.click();
    const lecteur = lecteurDe(page, t);
    await carteAffichee(lecteur, t, 1, 3);
    assert.ok(journal.zones > avant.zones, "la situation de zone est relue à l'affichage");
    assert.equal(await lecteur.getByRole("button", { name: t.precedent }).isDisabled(), true);

    // Table C2 commune : flèches, Page, Espace, Début, Fin.
    await page.keyboard.press("ArrowRight");
    await carteAffichee(lecteur, t, 2, 3);
    await lecteur.locator('[data-gd-diagramme-public="disponible"]').waitFor();
    assert.deepEqual(journal.relectures.slice(avant.relectures), [`${DIAG_OK.id}@${DIAG_OK.revision}`]);
    await page.keyboard.press("End");
    await carteAffichee(lecteur, t, 3, 3);
    await lecteur.getByText(t.indispo, { exact: true }).waitFor();
    assert.equal(await lecteur.locator("[data-gd-diagramme-public] svg").count(), 0, "aucune image pour une référence indisponible");
    assert.equal(await lecteur.getByRole("button", { name: t.suivant }).isDisabled(), true);
    await page.keyboard.press("Home");
    await carteAffichee(lecteur, t, 1, 3);
    await page.keyboard.press("PageDown");
    await carteAffichee(lecteur, t, 2, 3);
    await page.keyboard.press("ArrowUp");
    await carteAffichee(lecteur, t, 1, 3);
    await page.keyboard.press(" ");
    await carteAffichee(lecteur, t, 2, 3);
    await page.keyboard.press("PageUp");
    await carteAffichee(lecteur, t, 1, 3);
    // Chaque affichage relit sa référence : retour sur la carte 2, nouvelle relecture.
    const relecturesAvant = journal.relectures.length;
    await lecteur.getByRole("button", { name: "2", exact: true }).click();
    await carteAffichee(lecteur, t, 2, 3);
    await lecteur.locator('[data-gd-diagramme-public="disponible"]').waitFor();
    assert.equal(journal.relectures.length, relecturesAvant + 1);
    await lecteur.getByRole("button", { name: t.precedent }).click();
    await carteAffichee(lecteur, t, 1, 3);
    await lecteur.getByRole("button", { name: t.suivant }).click();
    await carteAffichee(lecteur, t, 2, 3);

    // Lecture automatique de 5 s, horloge pilotée : jamais avant 5 s, arrêt à la dernière carte.
    await lecteur.getByRole("button", { name: "1", exact: true }).click();
    await carteAffichee(lecteur, t, 1, 3);
    const auto = lecteur.getByRole("switch", { name: t.auto });
    assert.equal(await auto.isChecked(), false, "lecture automatique désactivée à l'ouverture");
    await auto.click();
    await page.clock.runFor(4900);
    await carteAffichee(lecteur, t, 1, 3);
    await page.clock.runFor(200);
    await carteAffichee(lecteur, t, 2, 3);
    await page.clock.runFor(5000);
    await carteAffichee(lecteur, t, 3, 3);
    await page.clock.runFor(15000);
    await carteAffichee(lecteur, t, 3, 3);
    assert.equal(await auto.isChecked(), false, "la lecture s'arrête à la dernière carte");
    // Une action de l'utilisateur coupe la lecture automatique.
    await page.keyboard.press("Home");
    await auto.click();
    await page.keyboard.press("ArrowRight");
    assert.equal(await auto.isChecked(), false);
    await page.clock.runFor(10000);
    await carteAffichee(lecteur, t, 2, 3);

    // Fermeture : Échap, onglet Récit et liste inchangés, focus rendu à Lire le récit.
    await page.keyboard.press("Escape");
    await lecteur.waitFor({ state: "detached" });
    assert.ok(await lire.evaluate((el) => document.activeElement === el));
    assert.equal(await presenter.getByRole("tab", { name: t.recit, exact: true }).getAttribute("aria-selected"), "true");
    assert.deepEqual(await titres(panneau), [CARTES[0].titre, "Usages au sol, relus (recette)", CARTES[2].titre]);

    // Un retour du navigateur pendant la lecture rétablit aussi le mode et la vue de l'étude (revue, P2-1).
    const etude = await configurationExportee(page, module, t);
    assert.notDeepEqual([etude.mode, etude.vue], [CARTES[2].mode, CARTES[2].vue]);
    await module.locator('nav a[href*="onglet=presenter"]').click();
    await presenter.getByRole("tab", { name: t.recit, exact: true }).click();
    await lire.click();
    await page.keyboard.press("End");
    await carteAffichee(lecteur, t, 3, 3);
    await page.goBack();
    await lecteur.waitFor({ state: "detached" });
    const apres = await configurationExportee(page, module, t);
    assert.deepEqual([apres.mode, apres.vue], [etude.mode, etude.vue], "la vue de la dernière carte ne reste pas dans l'étude");

    assert.deepEqual(journal.projets, [], "le récit reste indépendant des projets");
    assert.deepEqual(journal.calculs, [], "présenter ne relance aucun calcul");
    await contexte.close();
    console.log("Récit FR 1280 : récit vide, trois cartes, édition, C2, accès direct, lecture de 5 s et fermeture vérifiés.");
  }

  // ---- Passage 2 : EN 390, tactile, mouvement réduit ----
  {
    const t = EN, journal = nouveauJournal();
    const contexte = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
    await contexte.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
    const page = await contexte.newPage();
    await servicesDeRecette(page, journal);
    await page.goto(BASE + "/studio/analyse-sites?onglet=presenter");
    await page.waitForFunction(() => document.documentElement.lang === "en");
    const module = page.locator(".analyse-sites");
    const presenter = module.getByRole("tablist", { name: t.presenterOnglets, exact: true });
    await presenter.getByRole("tab", { name: t.recit, exact: true }).click();
    let panneau = module.getByRole("tabpanel", { name: t.recit, exact: true });
    await panneau.getByText(t.vide, { exact: true }).waitFor();

    panneau = await remplacerRecit(page, module, t, CARTES);
    await panneau.getByText(t.compte(3), { exact: true }).waitFor();
    await panneau.getByRole("button", { name: t.lire, exact: true }).click();
    const lecteur = lecteurDe(page, t);
    await carteAffichee(lecteur, t, 1, 3);

    // Mouvement réduit : la bascule est inactive et dit pourquoi.
    const auto = lecteur.getByRole("switch");
    assert.equal(await auto.isDisabled(), true);
    await lecteur.getByText(t.autoCoupee, { exact: true }).waitFor();

    // Glissement tactile : vers la gauche = suivante, vers la droite = précédente.
    const cdp = await contexte.newCDPSession(page);
    const zone = await lecteur.locator("[data-recit-lecteur-scene]").boundingBox();
    const glisser = async (de, a) => {
      const y = zone.y + zone.height / 2;
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: de, y }] });
      for (let i = 1; i <= 5; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: de + (a - de) * i / 5, y }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    await glisser(zone.x + zone.width * 0.8, zone.x + zone.width * 0.2);
    await carteAffichee(lecteur, t, 2, 3);
    await glisser(zone.x + zone.width * 0.8, zone.x + zone.width * 0.2);
    await carteAffichee(lecteur, t, 3, 3);
    await lecteur.getByText(t.indispo, { exact: true }).waitFor();
    await glisser(zone.x + zone.width * 0.2, zone.x + zone.width * 0.8);
    await carteAffichee(lecteur, t, 2, 3);
    // Un appui bref n'est pas un glissement.
    await glisser(zone.x + zone.width * 0.5, zone.x + zone.width * 0.5 + 8);
    await carteAffichee(lecteur, t, 2, 3);

    // Sans transition en mouvement réduit.
    const transition = await lecteur.locator("[data-recit-lecteur-scene]").evaluate((el) => getComputedStyle(el).transitionDuration);
    assert.ok(transition.split(",").every((d) => parseFloat(d) === 0), `transition ${transition}`);

    await lecteur.getByRole("button", { name: t.fermer }).tap();
    await lecteur.waitFor({ state: "detached" });
    assert.equal(await presenter.getByRole("tab", { name: t.recit, exact: true }).getAttribute("aria-selected"), "true");
    assert.deepEqual(journal.projets, []);
    assert.deepEqual(journal.calculs, []);
    await contexte.close();
    console.log("Story EN 390: touch swipe, reduced motion, unavailable reason and close verified.");
  }
} finally {
  await browser.close();
}
