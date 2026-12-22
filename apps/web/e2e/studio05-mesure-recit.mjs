// Recette ASP-L15d : une mesure de ratio spatial enregistrée dans l'étude, puis citée par le Récit.
// Véritable enveloppe React, services HTTP de recette isolés. Deux passages : FR 1280 (souris et clavier)
// puis EN 390 (tactile). Couverture : ouvrir une étude enregistrée, calculer l'emprise, enregistrer la mesure
// (seules les entrées partent, le serveur recalcule), ajouter au récit, vue courante qui cite la mesure
// (doublon refusé), relecture de la carte dans son étude (éditeur puis lecteur, sans recalcul),
// puis mesure divergente au rejeu. Aucune requête de projet.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });

// Témoins synthétiques : identifiants et valeurs de recette, aucune donnée réelle.
const empreinte = (c) => c.repeat(64);
const ETUDE = { id: "41", revision: 3 };
const ZONE = { id: "z-recette", revision: 2 };
const SOURCE = { id: "v-recette", revision: empreinte("c") };
const COUCHE = {
  id: "c-recette", titre: "Bâti de recette", typeGeometrie: "polygone",
  version: {
    id: SOURCE.id, empreinte: SOURCE.revision, libelle: "Version de recette", etat: "publiee", droits: null,
    source: { titre: "Source de recette" }, qualification: { etat: "qualifiee" },
  },
};
// 48 m2 d'emprise sur 96 m2 de périmètre : 50 %.
const MESURE = { etat: "mesure", numerateurM2: 48, denominateurM2: 96, nonClasseM2: 48, pourcentage: 50 };
const RESULTAT_ID = "0b8f6a0e-6d0c-4c1e-9b7a-2f3c1d4e5a6b";
const REPRESENTATION_ID = "5e2a7c1b-3d4f-4a6b-8c9d-0e1f2a3b4c5d";
const resultatEnregistre = (executionId) => ({
  format: "studio.analysis-result/1",
  resultat: { id: RESULTAT_ID, revision: "1" },
  definition: { id: ETUDE.id, revision: String(ETUDE.revision) },
  executionId, empreinteEntrees: empreinte("d"),
  methode: { id: "emprise-couche-sur-perimetre", revision: "1" },
  sources: [SOURCE],
  valeurs: [
    { grandeur: "pourcentage", valeur: MESURE.pourcentage, unite: "%" },
    { grandeur: "numerateur", valeur: MESURE.numerateurM2, unite: "m2" },
    { grandeur: "denominateur", valeur: MESURE.denominateurM2, unite: "m2" },
    { grandeur: "non-classe", valeur: MESURE.nonClasseM2, unite: "m2" },
  ],
  geometries: [{ geometrie: { id: ZONE.id, revision: String(ZONE.revision) }, repere: { type: "geographic", crs: "OGC:CRS84" } }],
  couverture: null, qualite: "mesure", limites: [],
});
const representation = (vue, mode) => ({
  format: "studio.representation/1", representation: { id: REPRESENTATION_ID, revision: "1" },
  resultats: [{ id: RESULTAT_ID, revision: "1" }], vue, mode, camera: {}, style: null, legendes: [], annotations: [], narration: null,
});

const nouveauJournal = () => ({ projets: [], calculs: [], enregistrements: [], relectures: [], divergente: false, etude: null, resultat: null });

async function servicesDeRecette(page, journal) {
  page.on("request", (r) => {
    const chemin = new URL(r.url()).pathname;
    if (r.resourceType() === "fetch" && /^\/projects(?:\/|$)/.test(chemin)) journal.projets.push(chemin);
  });
  await page.route("**/auth/me", (r) => r.fulfill({ json: { id: "recette-05", email: "studio@example.invalid", displayName: "Studio", emailVerified: true } }));
  await page.route("**/notifications", (r) => r.fulfill({ json: { seenAt: null, items: [] } }));
  await page.route("**/projects", (r) => r.fulfill({ json: [] }));
  await page.route("**/geodata/api/territoires", (r) => r.fulfill({ json: { pays: [{ code: "XX", nom: "Territoire de recette" }] } }));
  await page.route("**/geodata/api/territoires/XX/unites", (r) => r.fulfill({ json: { unites: [] } }));
  await page.route("**/geodata/api/registre-sources", (r) => r.fulfill({ json: { registre: null } }));
  await page.route("**/studio05/api/catalogues/actif", (r) => r.fulfill({ json: { catalogue: null } }));
  await page.route((url) => url.pathname === "/sites/api/sites", (r) => r.fulfill({ json: { sites: [] } }));
  // Scénarios de site (L11), lus à l'ouverture d'une étude : servis vides, sinon le 401 du vrai serveur ferme la session.
  await page.route((url) => /^\/studio05\/api\/scenarios\/sources\/0[01]$/.test(url.pathname), (r) => r.fulfill({ json: { sources: [] } }));
  await page.route((url) => url.pathname === "/geodata/api/zones", (r) => r.fulfill({ json: { zones: [{ id: ZONE.id, nom: "Zone de recette" }] } }));
  await page.route((url) => url.pathname === "/geodata/api/colorgram/palettes", (r) => r.fulfill({ json: { palettes: [], limite: 200 } }));
  await page.route((url) => url.pathname === "/geodata/api/catalogue", (r) => {
    const version = new URL(r.request().url()).searchParams.get("version");
    return r.fulfill({ json: { couches: version === SOURCE.id ? [COUCHE] : [], suivant: null } });
  });
  // Calcul en mémoire L05 : la mesure affichée avant tout enregistrement.
  await page.route((url) => url.pathname === "/geodata/api/ratios-spatiaux", (r) => {
    const choix = r.request().postDataJSON();
    journal.calculs.push(choix);
    return r.fulfill({ json: {
      resultat: MESURE,
      definition: { id: "ratio-emprise", version: 1, repere: "EPSG:6933", methode: "emprise-couche-sur-perimetre/1", arrondiAffichage: 2, toleranceM2: 0.01 },
      provenance: { ...choix, sourceId: "src-recette", periode: null, attribution: null },
    } });
  });
  // Études Studio 05 : une étude enregistrée, l'enregistrement de la mesure (L15b) et la relecture (L15c).
  await page.route((url) => url.pathname === "/studio05/api/studies" || url.pathname.startsWith("/studio05/api/studies/"), (r) => {
    const req = r.request();
    const chemin = new URL(req.url()).pathname;
    if (req.method() === "GET" && chemin === "/studio05/api/studies") {
      return r.fulfill({ json: { studies: journal.etude ? [{ ...ETUDE, nom: journal.etude.configuration.cadre.nom }] : [] } });
    }
    if (req.method() === "GET" && chemin === `/studio05/api/studies/${ETUDE.id}` && journal.etude) {
      return r.fulfill({ json: journal.etude });
    }
    if (req.method() === "POST" && chemin === `/studio05/api/studies/${ETUDE.id}/versions/${ETUDE.revision}/resultats`) {
      const corps = req.postDataJSON();
      journal.enregistrements.push(corps);
      journal.resultat = { resultat: resultatEnregistre(corps.requeteId), representation: representation(corps.vue, corps.mode) };
      return r.fulfill({ status: 201, json: journal.resultat });
    }
    if (req.method() === "POST" && chemin === `/studio05/api/studies/${ETUDE.id}/resultats/relecture`) {
      const { cartes } = req.postDataJSON();
      journal.relectures.push(cartes);
      return r.fulfill({ json: { lectures: cartes.map((carte) => {
        if (!journal.resultat || carte.resultat.id !== RESULTAT_ID) return { etat: "indisponible", motif: "absent" };
        if (journal.divergente) return { etat: "indisponible", motif: "empreinte_divergente" };
        return {
          etat: "disponible", ...journal.resultat, enregistreLe: "2026-12-21T15:00:00.000Z",
          provenance: { zone: ZONE, couche: { id: COUCHE.id, version: SOURCE.id, empreinte: SOURCE.revision }, sourceId: "src-recette" },
        };
      }) } });
    }
    return r.fulfill({ status: 404, json: { error: "not_found" } });
  });
  // ASP-L11 : le panneau Études lit les sources et les reçus de scénarios ; aucun ici (`studio05-scenarios.mjs` les couvre).
  await page.route((url) => url.pathname.startsWith("/studio05/api/scenarios/sources/"), (r) => r.fulfill({ json: { sources: [] } }));
  await page.route((url) => /^\/studio05\/api\/studies\/[^/]+\/scenarios$/.test(url.pathname), (r) => r.fulfill({ json: { scenarios: [] } }));
}

// Brouillon courant, tel que Livrer l'exporte : base de l'étude enregistrée de recette.
async function brouillonExporte(page, module, t) {
  await module.locator('nav a[href*="onglet=livrer"]').click();
  const [telechargement] = await Promise.all([
    page.waitForEvent("download"),
    module.getByRole("button", { name: t.exporter, exact: true }).click(),
  ]);
  let json = "";
  for await (const morceau of await telechargement.createReadStream()) json += morceau.toString();
  return JSON.parse(json);
}

// Étude enregistrée : zone d'étude retenue et version de source liée, puis ouverture depuis Cadrer.
async function ouvrirEtude(page, module, t, journal) {
  const brouillon = await brouillonExporte(page, module, t);
  journal.etude = {
    ...ETUDE, sources: [SOURCE],
    configuration: {
      ...brouillon, schema: "studio05-brouillon/2",
      cadre: { ...brouillon.cadre, nom: "Étude de recette L15d" },
      references: [{ id: SOURCE.id, titre: "Source de recette", empreinte: SOURCE.revision }],
      contexteSite: {
        format: "fadi.site-context/1", site: { id: "s-recette", revision: "1" },
        perimetres: [{ role: "zone-etude", geometrie: { id: ZONE.id, revision: String(ZONE.revision) },
          repere: { type: "geographic", crs: "OGC:CRS84" }, surfaceDeclaree: null, surfaceMesuree: null }],
        transformations: [],
      },
    },
  };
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

// Analyser, famille Ratios spatiaux : zone d'étude, source liée, couche qualifiée, puis calcul en mémoire.
async function calculerRatio(module, t) {
  await module.locator('nav a[href*="onglet=analyser"]').click();
  const rail = module.locator("#as-liste-familles");
  const famille = rail.getByRole("button", { name: new RegExp(t.ratios) });
  // Le rail se rend après la navigation : attendre la famille, ou la bascule quand le rail est replié (mobile).
  await famille.or(module.locator(".as-familles-bascule:visible")).first().waitFor();
  if (!(await famille.isVisible())) await module.locator(".as-familles-bascule").click();
  await famille.click();
  const panneau = module.getByRole("heading", { name: t.titreRatios, exact: true }).locator("xpath=ancestor::article[1]");
  await panneau.getByLabel(t.perimetre, { exact: true }).selectOption(JSON.stringify(["zone-etude", ZONE.id, String(ZONE.revision)]));
  await panneau.getByLabel(t.source, { exact: true }).selectOption(JSON.stringify([SOURCE.id, SOURCE.revision]));
  const couche = panneau.getByLabel(t.couche, { exact: true });
  await couche.locator(`option[value="${COUCHE.id}"]`).waitFor({ state: "attached" });
  await couche.selectOption(COUCHE.id);
  await panneau.getByRole("button", { name: t.calculer, exact: true }).click();
  await panneau.getByText("50 %", { exact: true }).waitFor();
  return panneau;
}

async function ouvrirRecit(module, t) {
  await module.locator('nav a[href*="onglet=presenter"]').click();
  await module.getByRole("tablist", { name: t.presenterOnglets, exact: true }).getByRole("tab", { name: t.recit, exact: true }).click();
  return module.getByRole("tabpanel", { name: t.recit, exact: true });
}

const lecteurDe = (page, t) => page.getByRole("dialog", { name: new RegExp(t.lecteurPrefixe) });
const valeurDe = (racine, nom) => racine.locator("dt").filter({ hasText: new RegExp("^" + nom + "$") }).locator("xpath=following-sibling::dd[1]");

const FR = {
  exporter: "Exporter le brouillon JSON", etudes: "Études", choisirEtude: "Choisir une étude", ouvrir: "Ouvrir",
  ratios: "Ratios spatiaux", titreRatios: "Emprise d’une couche dans le périmètre",
  perimetre: "Périmètre de mesure", source: "Source retenue", couche: "Couche polygonale qualifiée", calculer: "Calculer l’emprise",
  enregistrer: "Enregistrer la mesure", aide: "Le serveur recalcule la mesure et la conserve avec la révision 3 de l’étude.",
  enregistree: "Mesure enregistrée", ajouterRecit: "Ajouter au récit", dansRecit: "Cette mesure figure dans le récit.",
  presenterOnglets: "Présenter", recit: "Récit", compte: (n) => `${n} ${n > 1 ? "cartes" : "carte"} sur 24`,
  ajouterVue: "Ajouter la vue au récit", lire: "Lire le récit", titreDefaut: "Résultat enregistré",
  vueCourante: "Ratio spatial enregistré, résultat révision 1",
  doublon: "Cette vue figure déjà dans le récit avec ce mode et cette vue.",
  faitsEditeur: "Ratio spatial enregistré, résultat révision 1, zone révision 2",
  faitsLecteur: "Ratio spatial enregistré, résultat révision 1, zone révision 2, enregistré le 21.12.2026",
  lecteurPrefixe: "^Récit, carte ", part: "Part du périmètre", emprise: "Emprise après union", origine: "Origine de cette valeur",
  fermer: "Fermer", indispo: "Carte indisponible", divergente: "La mesure ne correspond plus à la version retenue.",
};
const EN = {
  exporter: "Export draft as JSON", etudes: "Studies", choisirEtude: "Choose a study", ouvrir: "Open",
  ratios: "Spatial ratios", titreRatios: "Layer coverage within the perimeter",
  perimetre: "Measurement perimeter", source: "Retained source", couche: "Qualified polygon layer", calculer: "Calculate coverage",
  enregistrer: "Save the measurement", aide: "The server recalculates the measurement and keeps it with revision 3 of the study.",
  enregistree: "Measurement saved", ajouterRecit: "Add to the story", dansRecit: "This measurement is in the story.",
  presenterOnglets: "Present", recit: "Story", compte: (n) => `${n} ${n === 1 ? "card" : "cards"} of 24`,
  ajouterVue: "Add view to story", lire: "Play story", titreDefaut: "Saved result",
  vueCourante: null,
  doublon: "This view is already in the story with this mode and view.",
  faitsEditeur: "Saved spatial ratio, result revision 1, zone revision 2",
  faitsLecteur: "Saved spatial ratio, result revision 1, zone revision 2, saved on 21.12.2026",
  lecteurPrefixe: "^Story, card ", part: "Share of the perimeter", emprise: "Coverage after union", origine: "Origin of this value",
  fermer: "Close", indispo: "Card unavailable", divergente: "The measurement no longer matches the selected version.",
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
  const ratios = await calculerRatio(module, t);
  assert.equal(journal.calculs.length, 1);

  // Enregistrer : seules les entrées partent, avec une requête neuve ; le serveur recalcule.
  await ratios.getByText(t.aide, { exact: true }).waitFor();
  await toucher(ratios.getByRole("button", { name: t.enregistrer, exact: true }));
  await ratios.getByText(t.enregistree, { exact: true }).waitFor();
  assert.equal(journal.enregistrements.length, 1);
  const corps = journal.enregistrements[0];
  assert.deepEqual(Object.keys(corps).sort(), ["couche", "mode", "requeteId", "vue", "zone"]);
  assert.deepEqual(corps.zone, ZONE);
  assert.deepEqual(corps.couche, { id: COUCHE.id, version: SOURCE.id, empreinte: SOURCE.revision });
  assert.match(corps.requeteId, /^[0-9a-f-]{36}$/);
  assert.equal(journal.calculs.length, 1, "enregistrer ne relance pas le calcul en mémoire");

  // Ajouter au récit : une carte à titre vide, puis l'état « dans le récit ».
  await toucher(ratios.getByRole("button", { name: t.ajouterRecit, exact: true }));
  await ratios.getByText(t.dansRecit, { exact: true }).waitFor();
  assert.equal(await ratios.getByRole("button", { name: t.ajouterRecit, exact: true }).count(), 0);

  // Récit : la vue courante cite la mesure, le doublon est refusé, la carte est relue dans son étude.
  const panneau = await ouvrirRecit(module, t);
  await panneau.getByText(t.compte(1), { exact: true }).waitFor();
  // Vue courante : le libellé composé n'est vérifié qu'en français (source des textes).
  if (t.vueCourante) await panneau.locator(".as-recit-courante").getByText(new RegExp(t.vueCourante)).waitFor();
  await toucher(panneau.getByRole("button", { name: t.ajouterVue, exact: true }));
  await panneau.getByText(t.doublon, { exact: true }).waitFor();
  await panneau.getByText(t.compte(1), { exact: true }).waitFor();
  const carte = panneau.locator("[data-recit-carte]").first();
  await carte.locator("[data-recit-titre-defaut]").filter({ hasText: t.titreDefaut }).waitFor();
  // La vignette (valeur principale) est masquée sous 600 px, comme dans la maquette 390 : présente, visible en large.
  const valeur = carte.locator("[data-recit-mesure]").getByText("50 %", { exact: true });
  await valeur.waitFor({ state: options.contexte.viewport.width > 600 ? "visible" : "attached" });
  await carte.getByText(t.faitsEditeur, { exact: true }).waitFor();
  assert.ok(journal.relectures.length >= 1);
  assert.deepEqual(journal.relectures.at(-1), [{ resultat: { id: RESULTAT_ID, revision: "1" }, representation: { id: REPRESENTATION_ID, revision: "1" } }]);

  // Lecteur : quatre valeurs enregistrées et leur origine, sans recalcul.
  const lire = panneau.getByRole("button", { name: t.lire, exact: true });
  await toucher(lire);
  const lecteur = lecteurDe(page, t);
  await lecteur.getByText(t.faitsLecteur, { exact: true }).waitFor();
  const valeurs = lecteur.locator("[data-recit-mesure]");
  assert.equal((await valeurDe(valeurs, t.part).textContent()).trim(), "50 %");
  assert.match(await valeurDe(valeurs, t.emprise).innerHTML(), /48 m<sup>2<\/sup>/);
  await valeurs.locator("summary").filter({ hasText: t.origine }).click();
  await valeurs.getByText(`src-recette / ${COUCHE.id} / ${SOURCE.id}`, { exact: true }).waitFor();
  await toucher(lecteur.getByRole("button", { name: t.fermer }));
  await lecteur.waitFor({ state: "detached" });

  // Mesure divergente au rejeu : la carte est indisponible avec un motif neutre, aucune valeur affichée.
  journal.divergente = true;
  await toucher(lire);
  await lecteur.getByText(t.indispo, { exact: true }).waitFor();
  await lecteur.getByText(t.divergente).waitFor();
  assert.equal(await lecteur.locator("[data-recit-mesure]").count(), 0, "aucune valeur pour une mesure divergente");
  await toucher(lecteur.getByRole("button", { name: t.fermer }));
  await lecteur.waitFor({ state: "detached" });

  assert.equal(journal.calculs.length, 1, "présenter ne relance aucun calcul");
  assert.deepEqual(journal.projets, [], "la mesure reste indépendante des projets");
  await contexte.close();
}

try {
  await passage(FR, { contexte: { viewport: { width: 1280, height: 900 } } });
  console.log("Mesure dans le récit FR 1280 : enregistrer, ajouter, vue courante, relecture, lecteur et mesure divergente vérifiés.");
  await passage(EN, { anglais: true, tactile: true, contexte: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } });
  console.log("Measurement in story EN 390: save, add, current view, re-read, player and diverging measurement verified.");
} finally {
  await browser.close();
}
