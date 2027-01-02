// Recette ASP-L10 : Eau et risques (P20), Règles et contraintes (P21) dans Studio 05 › Analyser.
// Véritable enveloppe React, services HTTP de recette isolés, données synthétiques. FR et EN, 1 280 et 390 px.
// Couverture : sans zone retenue, sélection incomplète, une lecture par action, clause et contrainte dure déclarée,
// scénario source, références écartées, liste vide non probante, 400, 404, 409, 422, retrait au changement de paramètre,
// réponse tardive ignorée. Aucune requête de projet.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { changerModeEtVue } from "./lib-studio05-presentation.mjs";
import { listeFamilles } from "./lib-sections-pliees.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT;
if (OUT) mkdirSync(OUT, { recursive: true });

const ETUDE = { id: "41", revision: 3 };
const ZONE = { id: "z-recette", revision: "7" };
const couche = (id, titre, plus = {}) => ({
  id, titre, typeGeometrie: "polygone", proprietesExposees: ["studio05_nature", "document"], ...plus,
  version: { id: "v-" + id, empreinte: "c".repeat(64), libelle: "Version de recette", etat: "publiee", droits: null,
    source: { titre: "Source de recette" }, qualification: { etat: "qualifiee" } },
});
const COUCHES = [couche("doc", "Documents de recette"), couche("bati", "Bâti de recette", { proprietesExposees: ["nom"] })];
const CLAUSE = { code: "A", nature: "clause", document: "Document de recette", repere: "Article 1", constat: "Extrait de clause de recette.",
  juridiction: "Secteur de recette", debut: "2025-01-01", fin: null, scenario: null, nonCompensable: true };
const RISQUE = { code: "B", nature: "risque", document: "Étude de recette", repere: "Planche 2", constat: "Extrait de constat de recette.",
  juridiction: "Secteur de recette", debut: "2025-01-01", fin: "2025-12-31", scenario: "Scénario de recette", nonCompensable: null };
// La date choisie désigne le cas de recette.
const MOTIFS = {
  fr: ["Champ documentaire perdu à l'import", "Texte documentaire coupé à l'import", "Intégrité du document non vérifiable"],
  en: ["Document field lost during import", "Document text truncated during import", "Document integrity cannot be verified"],
};
const CAS = { mixte: "2025-02-03", sansPreuve: "2025-02-04", lue: "2025-02-01", vide: "2025-02-02", 400: "2025-03-01", 404: "2025-03-04", 409: "2025-03-09", 422: "2025-03-22", lente: "2025-04-01" };

const TEXTES = {
  fr: {
    exporter: "Exporter le brouillon JSON", etudes: "Études", choisirEtude: "Choisir une étude", ouvrir: "Ouvrir",
    regles: "Règles et contraintes", eau: "Eau et risques", couche: "Couche documentaire", date: "Date d’examen", examiner: "Examiner les sources",
    resumeClause: "Non compensables : 1 · Constats lus : 1 · Références écartées : 2",
    sansZone: "Retenez une zone d’étude dans Parcelles et repères.", incomplet: "Choisissez une couche et une date d’examen.",
    dure: "Contrainte non compensable déclarée par la source", sansFin: "Sans fin déclarée", ecartes: "Références écartées", masquees: "Fin de validité non consultable",
    vide: "Aucun constat qualifié pour ce périmètre et cette date.", preuve: "Une liste vide ne prouve pas l’absence de contrainte.",
    nonEvalue: "Non évalué", refus: "Lecture indisponible pour cette révision et ces droits.",
    large: "Le périmètre recoupe trop de références pour une lecture complète. Retenez un périmètre plus petit.",
    hydro: "Lecture des documents de risque. La simulation hydrologique est indisponible.", chargement: "Chargement des constats", provenance: "Source des constats",
  },
  en: {
    exporter: "Export draft as JSON", etudes: "Studies", choisirEtude: "Choose a study", ouvrir: "Open",
    regles: null, eau: null, couche: "Document layer", date: "Review date", examiner: "Examine sources",
    resumeClause: "Non-compensable: 1 · Findings read: 1 · References set aside: 2",
    sansZone: "Retain a study area in Parcels and reference frames.", incomplet: "Choose a layer and a review date.",
    dure: "Non-compensable constraint declared by the source", sansFin: "No declared end", ecartes: "References set aside", masquees: "End of validity not viewable",
    vide: "No qualified finding for this perimeter and date.", preuve: "An empty list does not prove that there is no constraint.",
    nonEvalue: "Not evaluated", refus: "Reading unavailable for this revision and these rights.",
    large: "The perimeter overlaps too many references for a complete reading. Keep a smaller perimeter.",
    hydro: "Reading of risk documents. Hydrological simulation is unavailable.", chargement: "Loading findings", provenance: "Source of the findings",
  },
};

async function services(page, journal) {
  const chemin = (p) => (url) => url.pathname === p;
  const lectures = {
    "/auth/me": { id: "recette-05", email: "studio@example.invalid", displayName: "Studio", emailVerified: true },
    "/notifications": { seenAt: null, items: [] },
    "/geodata/api/territoires": { pays: [{ code: "XX", nom: "Territoire de recette" }] },
    "/geodata/api/territoires/XX/unites": { unites: [] },
    "/geodata/api/registre-sources": { registre: null },
    "/studio05/api/catalogues/actif": { catalogue: null },
    "/sites/api/sites": { sites: [] },
    "/geodata/api/zones": { zones: [{ id: ZONE.id, nom: "Zone de recette" }] },
    "/geodata/api/colorgram/palettes": { palettes: [], limite: 200 },
    "/geodata/api/catalogue": { couches: COUCHES, suivant: null },
  };
  for (const [p, json] of Object.entries(lectures)) await page.route(chemin(p), (r) => r.fulfill({ json }));
  // Scénarios de site (L11), lus à l'ouverture d'une étude : servis vides, sinon le 401 du vrai serveur ferme la session.
  await page.route((url) => /^\/studio05\/api\/scenarios\/sources\/0[01]$/.test(url.pathname), (r) => r.fulfill({ json: { sources: [] } }));
  await page.route((url) => /^\/projects(?:\/|$)/.test(url.pathname), (r) => {
    if (r.request().resourceType() === "document") return r.fallback();
    journal.projets.push(r.request().url());
    return r.fulfill({ json: [] });
  });
  await page.route((url) => url.pathname.startsWith("/studio05/api/studies"), (r) => {
    const p = new URL(r.request().url()).pathname;
    if (p === "/studio05/api/studies") return r.fulfill({ json: { studies: journal.etude ? [{ ...ETUDE, nom: "Étude de recette L10" }] : [] } });
    return p === `/studio05/api/studies/${ETUDE.id}` && journal.etude
      ? r.fulfill({ json: journal.etude }) : r.fulfill({ status: 404, json: { error: "not_found" } });
  });
  // ASP-L11 : le panneau Études lit les sources et les reçus de scénarios ; aucun ici (`studio05-scenarios.mjs` les couvre).
  await page.route((url) => url.pathname.startsWith("/studio05/api/scenarios/sources/"), (r) => r.fulfill({ json: { sources: [] } }));
  await page.route((url) => /^\/studio05\/api\/studies\/[^/]+\/scenarios$/.test(url.pathname), (r) => r.fulfill({ json: { scenarios: [] } }));
  await page.route(chemin("/geodata/api/contraintes-site"), async (r) => {
    const q = Object.fromEntries(new URL(r.request().url()).searchParams);
    journal.lectures.push(q);
    const code = Object.keys(CAS).find((cas) => CAS[cas] === q.date);
    if (/^\d+$/.test(code)) return r.fulfill({ status: Number(code), json: { error: "recette", message: "Refus de recette." } });
    if (code === "lente") await journal.liberer;
    const constats = code === "vide" || code === "sansPreuve" ? [] : [q.famille === "regles" ? CLAUSE : RISQUE];
    return r.fulfill({ json: {
      zone: q.zone, revision: Number(q.revision), couche: q.couche, version: q.version, source: "source-recette",
      licence: "Licence de recette", attribution: "Attribution de recette", date: q.date, constats,
      ...(code === "mixte" ? { ecartes: 8, motifsEcartes: {
        champ_documentaire_perdu: 1, texte_documentaire_tronque: 2, integrite_non_prouvee: 3, fin_validite_masquee: 1,
      } } : code === "sansPreuve" ? { ecartes: 1, motifsEcartes: { integrite_non_prouvee: 1 } }
        : code === "vide" ? { ecartes: 0 } : { ecartes: 2, motifsEcartes: { fin_validite_masquee: 1 } }),
    } });
  });
}

/** Ouvre une étude enregistrée dont le contexte retient la zone d'étude. */
async function ouvrirEtude(page, module, t, journal) {
  await module.locator('nav a[href*="onglet=livrer"]').click();
  const [fichier] = await Promise.all([
    page.waitForEvent("download"), module.getByRole("button", { name: t.exporter, exact: true }).click(),
  ]);
  let texte = "";
  for await (const morceau of await fichier.createReadStream()) texte += morceau;
  const brouillon = JSON.parse(texte);
  journal.etude = { ...ETUDE, sources: [], configuration: {
    ...brouillon, schema: "studio05-brouillon/2", cadre: { ...brouillon.cadre, nom: "Étude de recette L10" }, references: [],
    contexteSite: { format: "fadi.site-context/1", site: { id: "s-recette", revision: "1" },
      perimetres: [{ role: "zone-etude", geometrie: ZONE, repere: { type: "geographic", crs: "OGC:CRS84" }, surfaceDeclaree: null, surfaceMesuree: null }],
      transformations: [] },
  } };
  await module.locator('nav a[href*="onglet=cadrer"]').click();
  const sommaire = module.locator("summary").filter({ hasText: new RegExp(`^${t.etudes}`) });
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

async function famille(module, numero) {
  await module.locator('nav a[href*="onglet=analyser"]').click();
  await (await listeFamilles(module)).locator("button").filter({ hasText: numero + " · " }).click();
}

async function recette(browser, langue, viewport) {
  const t = TEXTES[langue];
  const contexte = await browser.newContext({
    viewport, hasTouch: viewport.width === 390, locale: langue === "en" ? "en-GB" : "fr-FR", serviceWorkers: "block",
    acceptDownloads: true, deviceScaleFactor: OUT ? 2 : 1,
  });
  try {
    const page = await contexte.newPage();
    await page.addInitScript((code) => localStorage.setItem("fadi.langue", code), langue);
    let liberer;
    const journal = { projets: [], lectures: [], etude: null, liberer: new Promise((ok) => { liberer = ok; }) };
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await services(page, journal);
    await page.goto(BASE + "/studio/analyse-sites?onglet=analyser");
    const module = page.locator(".analyse-sites");
    const panneau = module.getByTestId("studio05-contraintes");
    const sections = module.locator('[data-testid="studio05-contraintes"] details.as-section-pliee');
    const resume = (i) => sections.nth(i).locator(".as-section-ligne");
    const resultat = sections.nth(1).locator(".as-section-corps");
    const basculer = async () => { for (let i = 0; i < 3; i++) await sections.nth(i).locator("summary").click(); };
    // Toutes les sections sont pliées à l'ouverture ; l'état « non évalué » se lit dans le résumé.
    const ouvrirSections = async (motif) => {
      await sections.nth(2).waitFor();
      assert.equal(await panneau.locator("details[open]").count(), 0, "Toutes les sections sont pliées par défaut.");
      await resume(1).getByText(`${t.nonEvalue} · ${motif}`, { exact: true }).waitFor();
      await basculer();
    };
    const photo = async (nom) => { if (OUT) await panneau.screenshot({ path: `${OUT}/${nom}-${langue}-${viewport.width}.png` }); };
    const examiner = panneau.getByRole("button", { name: t.examiner, exact: true });

    await famille(module, "13");
    await ouvrirSections(t.sansZone);
    await resultat.getByText(t.sansZone, { exact: true }).waitFor();
    assert.equal(await examiner.isDisabled(), true);

    await ouvrirEtude(page, module, t, journal);
    await famille(module, "13");
    await ouvrirSections(t.incomplet);
    await resultat.getByText(t.incomplet, { exact: true }).waitFor();
    const choix = panneau.getByLabel(t.couche, { exact: true });
    await choix.locator('option[value="doc"]').waitFor({ state: "attached" });
    assert.equal(await choix.locator('option[value="bati"]').count(), 0, "Une couche sans nature documentaire n'est pas proposée.");
    await choix.selectOption("doc");
    const date = panneau.getByLabel(t.date, { exact: true });
    await date.fill(CAS.lue);
    assert.equal(journal.lectures.length, 0, "Aucune lecture avant l'action explicite.");
    await examiner.click();
    await resultat.getByText(CLAUSE.constat, { exact: true }).waitFor();
    for (const texte of [t.dure, t.sansFin, t.ecartes, t.masquees]) await resultat.getByText(texte, { exact: true }).waitFor();
    assert.equal(await resume(1).textContent(), t.resumeClause);
    assert.equal(await resume(2).textContent(), "Documents de recette · Version de recette");
    await photo("2-clause-deplie");
    await basculer();
    await photo("1-clause-plie");
    await basculer();
    assert.deepEqual(journal.lectures, [{ zone: ZONE.id, revision: ZONE.revision, couche: "doc", version: "v-doc", famille: "regles", date: CAS.lue }]);
    // L16-5.2 : changer le mode ou la vue ne relance aucune lecture et garde le constat.
    await changerModeEtVue(module);
    await resultat.getByText(CLAUSE.constat, { exact: true }).waitFor();
    assert.equal(journal.lectures.length, 1, "Changer le mode ou la vue ne relance aucune lecture des contraintes.");

    await date.fill(CAS.vide);
    await resultat.getByText(CLAUSE.constat, { exact: true }).waitFor({ state: "detached" });
    assert.equal(journal.lectures.length, 1, "Un changement de date retire le constat sans relire.");
    await examiner.click();
    await resultat.getByText(t.vide, { exact: true }).waitFor();
    await resultat.getByText(t.preuve, { exact: true }).waitFor();
    assert.equal(await resume(1).textContent(), t.vide);
    await basculer();
    await photo("3-vide-plie");
    await basculer();

    // Une clause saine reste lisible. Chaque perte est comptée une fois, sans compter la fin masquée.
    const verifierMotifs = async (cas, nombres) => {
      await date.fill(CAS[cas]);
      await examiner.click();
      const compteurs = [t.nonEvalue, ...MOTIFS[langue]];
      const attendus = [nombres.reduce((a, b) => a + b, 0), ...nombres];
      await resultat.getByText(t.nonEvalue, { exact: true }).waitFor();
      for (const [i, libelle] of compteurs.entries()) {
        const terme = resultat.getByText(libelle, { exact: true });
        if (attendus[i] === 0) assert.equal(await terme.count(), 0);
        else await terme.locator("xpath=following-sibling::dd[1]").getByText(String(attendus[i]), { exact: true }).waitFor();
      }
      await basculer();
      assert.equal(await sections.nth(1).getAttribute("open"), null);
      const resumeLu = (await resume(1).innerText()).split(" · ");
      for (const [i, libelle] of compteurs.entries()) {
        const texte = libelle + (langue === "fr" ? " : " : ": ") + attendus[i];
        if (attendus[i]) assert.ok(resumeLu.includes(texte), JSON.stringify({ texte, resumeLu }));
        else assert.ok(!resumeLu.some(l => l.includes(libelle)));
      }
      assert.ok(await resume(1).evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight),
        "Les comptes et motifs doivent être visibles sans troncature dans le résumé replié.");
      await basculer();
    };
    await verifierMotifs("mixte", [1, 2, 3]);
    await resultat.getByText(CLAUSE.constat, { exact: true }).waitFor();
    await resultat.getByText(t.masquees, { exact: true }).waitFor();
    await resultat.getByText(t.dure, { exact: true }).waitFor();

    for (const [cas, motif] of [["400", t.incomplet], ["404", t.refus], ["409", t.refus], ["422", t.large]]) {
      await date.fill(CAS[cas]);
      await examiner.click();
      const alerte = resultat.getByRole("alert");
      await alerte.getByText(motif, { exact: true }).waitFor();
      await alerte.getByText(t.nonEvalue, { exact: true }).waitFor();
      assert.equal(await resume(1).textContent(), `${t.nonEvalue} · ${motif}`, "Le refus se lit dans le résumé.");
      if (cas === "409") {
        await photo("5-refus-deplie");
        await basculer();
        await photo("4-refus-plie");
        await basculer();
      }
    }

    await date.fill(CAS.lente);
    await examiner.click();
    await resultat.getByText(t.chargement, { exact: true }).waitFor();
    await date.fill(CAS.vide);
    liberer();
    await examiner.click();
    await resultat.getByText(t.vide, { exact: true }).waitFor();
    assert.equal(await resultat.getByText(CLAUSE.constat, { exact: true }).count(), 0, "Une réponse tardive ne remplace pas la lecture active.");

    await famille(module, "12");
    await ouvrirSections(t.incomplet);
    await panneau.getByText(t.hydro, { exact: true }).waitFor();
    await choix.locator('option[value="doc"]').waitFor({ state: "attached" });
    await choix.selectOption("doc");
    await date.fill(CAS.lue);
    await examiner.click();
    await resultat.getByText(RISQUE.scenario, { exact: true }).waitFor();
    assert.equal(await resultat.getByText(t.dure, { exact: true }).count(), 0, "Une dureté non déclarée n'est jamais affirmée.");
    await photo("6-risque-deplie");
    await verifierMotifs("sansPreuve", [0, 0, 1]);
    await resultat.getByText(t.preuve, { exact: true }).waitFor();
    assert.equal(await resultat.getByText(RISQUE.scenario, { exact: true }).count(), 0);
    assert.equal(journal.lectures.at(-1).famille, "eau-risques");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "Aucun débordement horizontal.");
    assert.deepEqual(journal.projets, []);
    assert.deepEqual(erreurs, []);
    console.log(`ASP-L10 Chromium ${langue.toUpperCase()} ${viewport.width} : zone, clause, risque, vide, refus, réponse tardive.`);
  } finally {
    await contexte.close();
  }
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  await Promise.all(["fr", "en"].flatMap((langue) => [{ width: 1280, height: 900 }, { width: 390, height: 844 }]
    .map((viewport) => recette(browser, langue, viewport))));
} finally {
  await browser.close();
}
