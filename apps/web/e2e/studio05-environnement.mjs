// Enveloppe Studio et Chromium réels. Seuls les services HTTP de recette sont émulés.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { listeFamilles } from "./lib-sections-pliees.mjs";
import { parametresLus } from "./lib-lecture-position.mjs";

const OUT = process.env.OUT;
if (OUT) mkdirSync(OUT, { recursive: true });
const origine = new URL(process.env.BASE_URL ?? "http://localhost:3001");
const analyse = new URL("/studio/analyse-sites?onglet=analyser", origine);
const api = "/geodata/api/champs";
const revision = "r1";
const debut = "2024-01-01T00:00:00Z";
const fin = "2024-01-02T00:00:00Z";
const horsPeriode = "2024-01-03T00:00:00Z";
const crs = "EPSG:2154";
const unite = "K";
const niveaux = ["E0", "E1", "E2", "E3"];
const niveau = Object.fromEntries([
  ...niveaux.map((id) => [id, id]),
  ...["refuse", "source-non-qualifiee", "echantillon-absent", "echantillon-divergent",
    "contexte-divergent", "version-absente", "grille-indeterminee"].map((id) => [id, "E2"]),
]);
const capacites = {
  E0: { valeurs: false, legendeChiffree: false, animation: false, mention: "illustratif" },
  E1: { valeurs: true, legendeChiffree: true, animation: false, mention: "indicatif" },
  E2: { valeurs: true, legendeChiffree: true, animation: true, mention: "modelise" },
  E3: { valeurs: true, legendeChiffree: true, animation: true, mention: "observe" },
};
const textes = {
  fr: {
    familles: "Familles d’analyse",
    champ: "Champs environnementaux",
    E0: "Champ illustratif. Aucune valeur ni légende chiffrée.",
    E1: "Champ indicatif. Lecture ponctuelle seulement.",
    E2: "Champ modélisé. Parcours des instants disponible selon le champ.",
    E3: "Champ observé. Parcours des instants disponible selon le champ.",
    animation: "Parcourir les instants du champ",
    lire: "Échantillonner",
    nodata: "Point non évalué. Cellule sans donnée (NoData).",
    hors: "Point hors couverture.",
    grilleIndeterminee: "Non évalué : résolution de la grille indéterminée.",
    pas: "Résolution insuffisante pour le pas demandé.",
    periode: "Instant hors période.",
    droit: "Lecture du champ impossible. Droit de consultation retiré.",
    qualification: "Une version source n’est plus qualifiée.",
    revision: "Référence absente ou version indisponible.",
  },
  en: {
    familles: "Analysis families",
    champ: "Environmental fields",
    E0: "Illustrative field. No values or numeric legend.",
    E1: "Indicative field. Point sampling only.",
    E2: "Modelled field. Time navigation depends on the field.",
    E3: "Observed field. Time navigation depends on the field.",
    animation: "Browse the field's time steps",
    lire: "Sample",
    nodata: "Point not evaluated. No data for this cell (NoData).",
    hors: "Point outside coverage.",
    grilleIndeterminee: "Not evaluated: grid resolution could not be determined.",
    pas: "Insufficient resolution for the requested spacing.",
    periode: "Time outside the declared period.",
    droit: "Unable to read the field. Read access was revoked.",
    qualification: "A source version is no longer qualified.",
    revision: "Missing reference or unavailable version.",
  },
};

async function servicesDeRecette(page, appels) {
  // Fixtures communes de la recette ASP-L06. Un vrai 401 fermerait la session de recette.
  const lectures = {
    "/auth/me": { id: "recette-05", email: "studio@example.invalid", displayName: "Studio", emailVerified: true },
    "/geodata/api/territoires": { pays: [{ code: "XX", nom: "Territoire de recette" }] },
    "/geodata/api/territoires/XX/unites": { unites: [] },
    "/geodata/api/registre-sources": { registre: null },
    "/geodata/api/catalogue": { couches: [], suivant: null },
    "/studio05/api/catalogues/actif": { catalogue: {
      reference: { catalogue: { id: "recette", revision: "1" }, dateInstantane: "2024-01-01", geometrieAffichage: null, attribution: "Attribution de recette" },
      pays: [{ id: "XX", nom: "Pays de recette" }],
      fournisseurs: [{ id: "f1", nom: "Producteur de recette" }],
      notices: [{ id: "n1", paysId: "XX", fournisseurId: "f1", categories: ["bld", "geo"],
        anneeDeclaree: 2024, derive: true, licenceDeclaree: null, lien: "https://example.invalid/recette" }],
    } },
    "/studio05/api/studies": { studies: [] },
    "/notifications": { seenAt: null, items: [] },
    "/sites/api/sites": { sites: [] },
    "/geodata/api/zones": { zones: [] },
  };
  await page.route((url) => url.origin === origine.origin && Object.hasOwn(lectures, url.pathname),
    (route) => route.fulfill({ json: lectures[new URL(route.request().url()).pathname] }));

  const introuvable = { status: 404, json: { error: "not_found", message: "Ressource introuvable." } };
  const notices = Object.entries(niveau).map(([id, n]) => ({
    id, revision, sorte: "scalaire", crs, unite, niveau: n, capacites: capacites[n],
    instants: [debut, fin], chargeLe: debut, courante: true,
  }));
  await page.route((url) => url.origin === origine.origin && (url.pathname === api || url.pathname.startsWith(api + "/")), (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === api) return route.fulfill({ json: { champs: notices } });

    const [id, operation] = url.pathname.slice(api.length + 1).split("/");
    const demande = Object.fromEntries(parametresLus(route.request()));
    appels.champs.push({ id, operation, ...demande });
    const notice = notices.find((n) => n.id === id);
    if (!notice || demande.revision !== revision || (!operation && demande.vue !== "contexte")) {
      return route.fulfill({ status: 400, json: { error: "demande_invalide" } });
    }
    if (!operation) {
      if (id === "version-absente") {
        return route.fulfill(introuvable);
      }
      return route.fulfill({ json: {
        id,
        revision: id === "contexte-divergent" ? "r2" : notice.revision,
        nature: { E0: "scenario", E1: "derived", E2: "modelled", E3: "observed" }[notice.niveau], grandeur: null, parPeriode: false,
        legende: notice.capacites.legendeChiffree ? { unite, min: 0, max: 42, sousMin: false, surMax: true, pas: 2 } : null,
        origines: [{ versionId: "version-recette", titre: "Jeu de recette", grandeur: "Grandeur de recette", palette: "eau", periode: "2024", producteur: "Producteur", attribution: "Attribution de recette", licence: "L", version: "V", precision: null }],
        niveau: notice.niveau, crs, unite, methode: "m1", rapportQualite: "q1",
        sources: [{ datasetId: "jeu-recette", versionId: "version-recette" }],
        instants: notice.instants, animation: notice.capacites.animation,
        grille: id === "grille-indeterminee" ? null : { x0: 0, y0: 0, xmax: 2, ymax: 2, dx: 1, dy: 1 },
      } });
    }
    if (operation !== "echantillon") {
      return route.fulfill({ status: 400, json: { error: "demande_invalide" } });
    }
    if (id === "refuse") return route.fulfill({ status: 403, json: { error: "forbidden", message: "Consultation interdite." } });
    if (id === "echantillon-absent") return route.fulfill(introuvable);
    if (id === "source-non-qualifiee") {
      return route.fulfill({ status: 409, json: {
        error: "champ_non_qualifie",
        message: "Une version citée par cette couche n’est plus qualifiée.",
        motifs: ["version-recette : version non publiée"],
      } });
    }
    const x = Number(demande.x);
    const y = Number(demande.y);
    const valeur = id === "echantillon-divergent" ? 42 : x === 0 ? null : 0;
    return route.fulfill({ json: {
      id,
      revision: id === "echantillon-divergent" ? "r2" : notice.revision,
      niveau: notice.niveau, mention: notice.capacites.mention, crs, unite,
      x, y, instant: demande.instant, valeur,
      ...(valeur === null ? { motif: "non-evaluee" } : {}),
    } });
  });

  // Le garde intercepte les accès projet et les écritures avant les fixtures précédentes.
  await page.route("**/*", (route) => {
    const requete = route.request();
    const url = new URL(requete.url());
    // Une lecture à un point passe en POST (la position reste hors de l'adresse) : ce n'est pas une écriture.
    const lecturePosition = requete.method() === "POST" && url.pathname.startsWith(api + "/") && url.pathname.endsWith("/echantillon");
    if (!lecturePosition && !["GET", "HEAD", "OPTIONS"].includes(requete.method())) {
      appels.ecritures.push(`${requete.method()} ${url.pathname}`);
      return route.fulfill({ status: 405, json: { error: "method_not_allowed" } });
    }
    if (url.origin === origine.origin && /^\/projects(?:\/|$)/.test(url.pathname)) {
      appels.projets.push(url.pathname);
      return route.fulfill({ json: [] });
    }
    return route.fallback();
  });
}

async function recette(navigateur, langue, viewport) {
  const mobile = viewport.width === 390;
  const contexte = await navigateur.newContext({
    viewport,
    hasTouch: mobile,
    locale: langue === "en" ? "en-GB" : "fr-FR",
    serviceWorkers: "block",
    deviceScaleFactor: OUT ? 2 : 1,
  });
  try {
    const page = await contexte.newPage();
    // Préférence de langue de l’application, fixée avant le démarrage du dictionnaire.
    await page.addInitScript((code) => localStorage.setItem("fadi.langue", code), langue);
    const appels = { champs: [], projets: [], ecritures: [] };
    const erreurs = [];
    page.on("pageerror", (erreur) => erreurs.push(erreur.message));
    await servicesDeRecette(page, appels);
    await page.goto(analyse.href);
    await page.locator(`html[lang="${langue}"]`).waitFor({ state: "attached" });
    const t = textes[langue];
    const studio = page.locator(".analyse-sites");
    const famille = (await listeFamilles(studio)).locator("button").filter({ hasText: "11 · " + t.champ });
    await famille.click();

    const parId = (id) => studio.locator(`#${id}, [data-testid="${id}"]`);
    const champ = parId("studio05-champ");
    const metadonnees = parId("studio05-champ-contexte");
    const resultat = parId("studio05-champ-resultat");
    const choix = champ.locator('select[name="champ"]');
    const x = champ.locator('[name="x"]');
    const y = champ.locator('[name="y"]');
    const pas = champ.locator('[name="pas"]');
    const instant = champ.locator('[name="instant"]');
    const lire = champ.getByRole("button", { name: t.lire, exact: true });
    const animation = champ.getByRole("button", { name: t.animation, exact: true });
    const zero = resultat.getByText("0 K", { exact: true });
    await champ.waitFor({ state: "visible" });
    const photo = async (nom) => {
      if (OUT) await champ.screenshot({ path: `${OUT}/${nom}-${langue}-${viewport.width}.png` });
    };

    const mode = studio.locator(".as-controls select").nth(0);
    const vue = studio.locator(".as-controls select").nth(1);
    const modeChoisi = "Volumétrique";
    const vueChoisie = "Axonométrie";
    await mode.selectOption(modeChoisi);
    await vue.selectOption(vueChoisie);
    async function verifierModeEtVue() {
      assert.equal(await mode.inputValue(), modeChoisi);
      assert.equal(await vue.inputValue(), vueChoisie);
      assert.equal(await famille.getAttribute("aria-pressed"), "true");
      assert.equal(page.url(), analyse.href);
    }

    async function verifierIcone(bouton, pictogramme) {
      const icone = bouton.locator(`svg[data-tabler="${pictogramme}"]`);
      await icone.waitFor({ state: "visible" });
      assert.equal(await bouton.locator("svg").count(), 1);
      assert.equal(await icone.getAttribute("aria-hidden"), "true");
      assert.equal(await icone.getAttribute("focusable"), "false");
      assert.ok(await icone.locator("path[d]").count(), `Le tracé Tabler ${pictogramme} est présent.`);
    }

    async function attendreLecture(id, operation, action, statut = 200, instantAttendu = null) {
      const suffixe = operation ? `/${operation}` : "";
      const [reponse] = await Promise.all([
        page.waitForResponse((r) => {
          const url = new URL(r.url());
          // Une lecture à une position passe par le corps d'un POST ; les autres restent des GET.
          const lus = url.pathname === `${api}/${id}${suffixe}` ? parametresLus(r.request()) : url.searchParams;
          return r.request().method() === (operation === "echantillon" ? "POST" : "GET")
            && url.origin === origine.origin
            && url.pathname === `${api}/${id}${suffixe}`
            && lus.get("revision") === revision
            && (instantAttendu === null || lus.get("instant") === instantAttendu);
        }),
        action(),
      ]);
      assert.equal(reponse.status(), statut, `${id} ${operation ?? "contexte"}`);
    }

    const capacitesDe = (id) => capacites[niveau[id]];
    const resumeEchantillon = champ.locator("details.as-section-pliee").nth(4).locator(".as-section-ligne");

    async function choisirQualification(id) {
      await attendreLecture(id, null, () => choix.selectOption(id));
      await metadonnees.waitFor({ state: "visible" });
      const sections = champ.locator("details.as-section-pliee");
      const nombre = await sections.count();
      assert.equal(nombre, capacitesDe(id).valeurs ? 5 : 2);
      assert.equal(await champ.locator("details.as-section-pliee[open]").count(), 0, "Toutes les sections sont pliées par défaut.");
      // L'aptitude se lit dans le résumé, sans déplier.
      // Avec des valeurs, la légende du champ (E57) vient en premier et l'aptitude la suit.
      const aptitude = sections.nth(capacitesDe(id).valeurs ? 1 : 0);
      assert.ok((await aptitude.locator(".as-section-ligne").textContent()).startsWith(niveau[id] + " · "));
      if (id === "E0" || id === "E2") await photo(id === "E0" ? "1-illustratif-plie" : "2-modelise-plie");
      for (let i = 0; i < nombre; i++) await sections.nth(i).locator("summary").click();
      await metadonnees.getByText(t[niveau[id]], { exact: true }).waitFor({ state: "visible" });
      for (const valeur of [revision, "m1", "q1", crs, "jeu-recette", "version-recette"]) {
        await metadonnees.getByText(valeur, { exact: false }).first().waitFor({ state: "visible" });
      }
    }

    await choisirQualification("E0");
    for (const controle of [x, y, pas, instant, lire, animation, zero]) {
      await controle.waitFor({ state: "hidden" });
    }
    await verifierModeEtVue();

    for (const id of niveaux.slice(1)) {
      await choisirQualification(id);
      await x.fill("2");
      await y.fill("1");
      await pas.fill("0.5");
      await resultat.getByText(t.pas, { exact: true }).waitFor({ state: "visible" });
      assert.equal(await lire.isDisabled(), true);

      await instant.fill(horsPeriode);
      await pas.fill("1");
      await resultat.getByText(t.periode, { exact: true }).waitFor({ state: "visible" });
      assert.equal(await lire.isDisabled(), true);

      await instant.fill(debut);
      await zero.waitFor({ state: "hidden" });
      await attendreLecture(id, "echantillon", () => lire.click());
      await zero.waitFor({ state: "visible" });
      await verifierIcone(lire, "crosshair");
      if (id === "E2") await photo("3-valeur-deplie");
      assert.equal(await resumeEchantillon.textContent(), "0 K");
      await animation.waitFor({ state: capacites[id].animation ? "visible" : "hidden" });
      if (capacites[id].animation) {
        await verifierIcone(animation, "clock-play");
        assert.equal(await animation.getAttribute("aria-pressed"), "false");
      }

      if (id === "E2") {
        await mode.selectOption("Environnemental");
        await vue.selectOption("Perspective");
        await mode.selectOption(modeChoisi);
        await vue.selectOption(vueChoisie);
        await verifierModeEtVue();

        const parcoursActif = animation.and(studio.locator('[aria-pressed="true"]'));
        await attendreLecture(id, "echantillon", () => animation.click(), 200, fin);
        await parcoursActif.click();
        await animation.and(studio.locator('[aria-pressed="false"]')).waitFor({ state: "visible" });
        assert.equal(await instant.inputValue(), fin);
      }

      await x.fill("5");
      await resultat.getByText(t.hors, { exact: true }).waitFor({ state: "visible" });
      assert.ok((await resumeEchantillon.textContent()).endsWith(" · " + t.hors), "Le motif se lit dans le résumé.");
      assert.equal(await resultat.getByText(t.grilleIndeterminee, { exact: true }).count(), 0);
      await zero.waitFor({ state: "hidden" });
      assert.equal(await lire.isDisabled(), true);

      await instant.fill(debut);
      await x.fill("0");
      await attendreLecture(id, "echantillon", () => lire.click());
      await resultat.getByText(t.nodata, { exact: true }).waitFor({ state: "visible" });
      await zero.waitFor({ state: "hidden" });
      await verifierModeEtVue();
    }

    await choisirQualification("grille-indeterminee");
    await instant.fill(debut);
    await pas.fill("1");
    await x.fill("5");
    await y.fill("1");
    const motifGrille = resultat.getByRole("status");
    await motifGrille.getByText(t.grilleIndeterminee, { exact: true }).waitFor({ state: "visible" });
    assert.deepEqual(await motifGrille.allTextContents(), [t.grilleIndeterminee]);
    assert.equal(await resultat.getByText(t.hors, { exact: true }).count(), 0);
    assert.equal(await resultat.locator("output").count(), 0);
    assert.equal(await lire.isDisabled(), true);
    await verifierModeEtVue();
    await photo("4-indeterminee-deplie");

    for (const [id, statut, motif] of [
      ["refuse", 403, t.droit],
      ["source-non-qualifiee", 409, t.qualification],
      ["echantillon-absent", 404, t.revision],
      ["echantillon-divergent", 200, t.revision],
    ]) {
      await choisirQualification(id);
      await x.fill("2");
      await y.fill("1");
      await instant.fill(debut);
      await pas.fill("1");
      await attendreLecture(id, "echantillon", () => lire.click(), statut);
      await resultat.getByText(motif, { exact: true }).waitFor({ state: "visible" });
      await zero.waitFor({ state: "hidden" });
      await resultat.getByText("42 K", { exact: true }).waitFor({ state: "hidden" });
      await verifierModeEtVue();
    }

    for (const [id, statut] of [["version-absente", 404], ["contexte-divergent", 200]]) {
      await attendreLecture(id, null, () => choix.selectOption(id), statut);
      await resultat.getByText(t.revision, { exact: true }).waitFor({ state: "visible" });
      await metadonnees.waitFor({ state: "hidden" });
      await x.waitFor({ state: "hidden" });
      await verifierModeEtVue();
    }

    assert.deepEqual(
      appels.champs.filter(({ operation }) => operation === "echantillon"),
      [
        { id: "E1", x: "2" }, { id: "E1", x: "0" },
        { id: "E2", x: "2" }, { id: "E2", x: "2" }, { id: "E2", x: "2", instant: fin }, { id: "E2", x: "0" },
        { id: "E3", x: "2" }, { id: "E3", x: "0" },
        ...["refuse", "source-non-qualifiee", "echantillon-absent", "echantillon-divergent"]
          .map((id) => ({ id, x: "2" })),
      ].map((point) => ({ operation: "echantillon", revision, y: "1", instant: debut, ...point })),
      "Les cas non qualifiés n’envoient aucune demande d’échantillon.",
    );
    assert.deepEqual(appels.projets, [], "La lecture de Studio ne requiert pas de projet.");
    assert.deepEqual(appels.ecritures, [], "La lecture de Studio n’écrit aucune donnée.");
    assert.deepEqual(erreurs, [], "Aucune exception de page.");
    console.log(`ASP-L09 Chromium ${langue.toUpperCase()} ${viewport.width}×${viewport.height} : E0–E3, 0 K, NoData, hors couverture, grille indéterminée, refus, révision, mode/vue, GET seuls et icônes Tabler décoratives.`);
  } finally {
    await contexte.close();
  }
}

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const langue of ["fr", "en"]) {
    for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
      await recette(navigateur, langue, viewport);
    }
  }
} finally {
  await navigateur.close();
}
