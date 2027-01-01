// Recette Chromium du Portfolio rendu, avec comptes, dossiers et réponses HTTP synthétiques.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const base = new URL(process.env.BASE_URL ?? "http://localhost:3001");
const projetA = "recette-portfolio-a";
const projetB = "recette-portfolio-b";
const date = "2026-12-01T00:00:00.000Z";
const registre = JSON.parse(readFileSync(new URL("../../api/src/data/parcours-steps.json", import.meta.url), "utf8"));
const etapes = registre.steps.map(etape => ({
  ...etape, form: null, status: "a-faire", content: {}, proposals: [], incoming: [], retainedCount: 0,
  stale: false, staleRetainedCount: 0, site: null, recommendation: null, model: null, programme: null,
}));
const famille = (qualifiee = false, sourceIndisponible = false) => ({ qualifiee, sourceIndisponible });
const versions = [
  { version: 2, parent: 1, creeLe: date },
  { version: 1, parent: null, creeLe: date },
];
const modele = {
  ref: { famille: "k4", decision: "modele-valide", sha256: "a".repeat(64) },
  titre: "Modèle historique de recette", revision: 17, chemin: `/projets/${projetA}?module=documents`,
};
const etude = {
  ref: { famille: "k5", decision: "etude-validee", sha256: "b".repeat(64) },
  titre: "Étude historique de recette", revision: "R1", chemin: null, conclusions: ["Conclusion synthétique du témoin."],
};
// Publication Studio 05 avec zone d'étude (visa du 22.12.2026) : nom et surface figés ; pour ce lecteur, qui n'en est pas
// l'auteur, chaque diagramme cité est « réservé à l'auteur », sans titre ni lien. Données synthétiques.
const etudeZone = {
  ref: { famille: "k5", decision: "etude-validee", sha256: "c".repeat(64) },
  titre: "Étude avec zone de recette", revision: "R2", chemin: null, conclusions: ["Conclusion synthétique de la zone."],
  zoneEtude: { nom: "Zone de recette", surfaceM2: 1230174, contourMontre: [[[[-600, -450], [500, -520], [620, 480], [-200, 560], [-600, -450]]]] },
  diagrammes: [{ reserve: "auteur" }, { reserve: "auteur" }],
};
// Même étude, lue sans droit d'export ou publiée sans nom ni surface figés : une seule ligne, ni nom ni surface.
const { zoneEtude: _zone, ...sansZone } = etudeZone;
const etudeMasquee = { ...sansZone, zoneNonMontree: true };
const etiquettes = {
  fr: {
    nonEvalue: "Non évalué", indisponible: "Source indisponible", vide: "Aucun résultat validé disponible",
    version: "Version du Portfolio", ajouter: "Ajouter depuis les validations", enregistrer: "Enregistrer une version",
    source: "Voir la source autorisée",
    zone: "Zone d’étude : Zone de recette, 1230174 m²", reserve: "Un diagramme réservé à l’auteur", nonMontree: "Zone d’étude non montrée",
  },
  en: {
    nonEvalue: "Not evaluated", indisponible: "Source unavailable", vide: "No validated result available",
    version: "Portfolio version", ajouter: "Add from validations", enregistrer: "Save a version",
    source: "View the authorised source",
    zone: "Study area: Zone de recette, 1230174 m²", reserve: "A diagram reserved for its author", nonMontree: "Study area not shown",
  },
};
const cheminProjet = (dossier) => `/projets/${dossier}?module=parcours`;
const cheminPortfolio = (dossier) => `/projects/${dossier}/portfolio`;

function projet(dossier, lecteur) {
  return {
    id: dossier, ownerId: "proprietaire-recette", name: `Dossier de recette ${dossier === projetA ? "A" : "B"}`,
    code: dossier, role: lecteur ? "lecteur" : "proprietaire", modelRevision: 0, createdAt: date, updatedAt: date,
  };
}

async function services(context, scenario) {
  const appels = [];
  const config = { scenario, conflits: 0, enregistre: false, refuserEcriture: false, droitEcriture: true, sourceRefusee: null, k4Retiree: false };
  const enregistrement = () => config.scenario === "editeur" && config.enregistre;

  await context.route("**/auth/me", (r) => r.fulfill({ json: {
    id: scenario === "editeur" ? "proprietaire-recette" : "lecteur-recette",
    displayName: "Compte de recette", email: "portfolio@example.invalid", emailVerified: true,
  } }));
  await context.route("**/notifications", (r) => r.fulfill({ json: { seenAt: null, items: [] } }));
  await context.route(url => url.pathname === "/projects", (r) => r.fulfill({ json: [projet(projetA, scenario !== "editeur"), projet(projetB, true)] }));

  for (const dossier of [projetA, projetB]) {
    const racine = `/projects/${dossier}`;
    const portfolio = cheminPortfolio(dossier);
    // Les autres lectures du dossier (bandeau : programme, revue de conception…) restent absentes, jamais servies par le
    // vrai serveur : son 401 fermerait la session. Enregistrée d'abord, cette réponse passe après les routes ci-dessous.
    await context.route(url => url.pathname.startsWith(`${racine}/`), (r) => r.fulfill({ status: 404, json: { error: "not_found" } }));
    await context.route(url => url.pathname === racine, (r) => r.fulfill({ json: projet(dossier, scenario !== "editeur") }));
    await context.route(url => url.pathname === `${racine}/steps`, (r) => r.fulfill({ json: etapes }));
    await context.route(url => url.pathname === portfolio || url.pathname.startsWith(`${portfolio}/`), (r) => {
      const pathname = new URL(r.request().url()).pathname;
      const action = pathname.slice(portfolio.length);
      const methode = r.request().method();
      const corps = methode === "POST" ? r.request().postDataJSON() : null;
      appels.push({ dossier, action, methode, corps });
      const zone = { "lecteur-zone": etudeZone, "lecteur-zone-masquee": etudeMasquee }[config.scenario];
      const portee = config.scenario === "absence" || dossier === projetB ? "absence" : zone ? "lecteur" : config.scenario;
      const familles = { k4: famille(portee !== "absence" && !config.k4Retiree), k5: famille(portee !== "absence") };

      if (action === "" && methode === "GET") {
        const historique = portee === "lecteur" ? versions : enregistrement() ? [versions[1]] : [];
        return r.fulfill({ json: {
          etat: portee === "absence" ? "non-evalue" : "disponible",
          peutEnregistrer: portee === "editeur" && config.droitEcriture,
          versions: historique, tete: historique[0]?.version ?? null, familles,
        } });
      }
      if (action === "/validations" && methode === "GET") {
        return r.fulfill({ json: { etat: "disponible", elements: [modele, etude], familles } });
      }
      if (action === "/versions/1" && methode === "GET" && portee !== "absence") {
        const expurge = portee === "lecteur" && !zone;
        return r.fulfill({ json: {
          version: versions[1], elements: zone ? [modele, zone] : [modele], familles: { ...familles, k5: famille(true, expurge) },
        } });
      }
      if (action === "/versions" && methode === "POST" && portee === "editeur") {
        if (config.refuserEcriture) {
          config.droitEcriture = false;
          return r.fulfill({ status: 403, json: { error: "forbidden" } });
        }
        // Relecture L08c (P2-2) : le serveur répond source_indisponible sans dire si la famille a perdu son autorité.
        if (config.sourceRefusee) {
          if (config.sourceRefusee === "famille") config.k4Retiree = true;
          return r.fulfill({ status: 409, json: { error: "source_indisponible" } });
        }
        if (config.conflits > 0) {
          config.conflits -= 1;
          return r.fulfill({ status: 409, json: { error: "version_concurrente" } });
        }
        config.enregistre = true;
        return r.fulfill({ status: 201, json: versions[1] });
      }
      return r.fulfill({ status: 404, json: { error: "not_found" } });
    });
  }
  return { config, appels };
}

async function ouvrir(page, appels, dossier = projetA) {
  await page.goto(new URL(cheminProjet(dossier), base).href);
  const volet = page.locator("[data-portfolio-projet]");
  await volet.waitFor();
  assert.equal(await volet.evaluate(element => element.open), false);
  assert.equal(appels.length, 0, "Le Portfolio fermé ne charge aucune donnée.");
  assert.deepEqual(await page.locator(".overview-grid .overview-step").evaluateAll(cards => cards.map(card => Number(card.dataset.n))),
    etapes.map(etape => etape.number));
  await volet.locator("summary").press("Enter");
  return volet;
}

/** Volet entier à l'écran : plus haut que la fenêtre, sa capture montrerait le lien d'évitement rangé au-dessus de la page. */
async function capturer(page, volet, nom) {
  const { width, height } = page.viewportSize();
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains("fadi-skip")), false, "Aucun lien d'évitement n'a le focus.");
  await page.setViewportSize({ width, height: 2000 });
  await volet.screenshot({ path: `${process.env.CAPTURES}/${nom}.png` });
  await page.setViewportSize({ width, height });
}

async function sansDebordement(page, volet) {
  assert.ok(await volet.evaluate(element => element.scrollWidth <= element.clientWidth + 1));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
}

async function examiner(browser, langue, largeur, scenario, examinerEtat) {
  const context = await browser.newContext({ viewport: { width: largeur, height: 850 }, serviceWorkers: "block" });
  try {
    await context.addInitScript(cleLangue => localStorage.setItem("fadi.langue", cleLangue), langue);
    const { config, appels } = await services(context, scenario);
    const page = await context.newPage();
    const incidents = [];
    page.on("pageerror", erreur => incidents.push(erreur.message));
    const volet = await ouvrir(page, appels);
    await examinerEtat({ page, volet, appels, config, mots: etiquettes[langue] });
    await sansDebordement(page, volet);
    assert.deepEqual(incidents, []);
    console.log(`Portfolio ${scenario} vérifié (${langue}, ${largeur} px).`);
  } finally {
    await context.close();
  }
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const [langue, largeur] of [["fr", 1280], ["en", 390]]) {
    await examiner(browser, langue, largeur, "absence", async ({ volet, appels, mots }) => {
      const indications = volet.getByText(mots.nonEvalue, { exact: true });
      await indications.first().waitFor();
      assert.equal(await indications.count(), 2, "Les deux familles indiquent une autorité non qualifiée.");
      assert.equal(await volet.locator("a, button, select").count(), 0);
      assert.deepEqual(appels.map(({ methode, action }) => [methode, action]), [["GET", ""]]);
    });

    await examiner(browser, langue, largeur, "lecteur", async ({ page, volet, appels, mots }) => {
      const choix = volet.getByLabel(mots.version, { exact: true });
      await choix.selectOption("1");
      await volet.getByText(mots.indisponible, { exact: true }).waitFor();
      await volet.getByText(modele.titre, { exact: true }).waitFor();
      assert.equal(await volet.getByText(mots.vide, { exact: true }).count(), 0, "Une famille expurgée ne devient pas une famille vide.");
      assert.equal(await volet.getByText(etude.titre, { exact: true }).count(), 0);
      assert.equal(await volet.getByRole("link", { name: mots.source }).getAttribute("href"), modele.chemin);
      assert.equal(await volet.getByRole("button", { name: mots.ajouter }).count(), 0);

      const refus = page.waitForResponse(r => new URL(r.url()).pathname === `${cheminPortfolio(projetA)}/versions/2`);
      await choix.selectOption("2");
      assert.equal((await refus).status(), 404);
      await volet.getByRole("alert").waitFor();
      assert.equal(await choix.inputValue(), "2", "La version refusée ne bascule pas silencieusement.");
      assert.equal(await volet.getByText(modele.titre, { exact: true }).count(), 0);

      await page.evaluate(path => {
        window.history.pushState(window.history.state, "", path);
        window.dispatchEvent(new PopStateEvent("popstate"));
      }, cheminProjet(projetB));
      await page.getByText("Dossier de recette B", { exact: false }).first().waitFor();
      const autreVolet = page.locator("[data-portfolio-projet]");
      await autreVolet.locator("summary").press("Enter");
      await autreVolet.getByText(mots.nonEvalue, { exact: true }).first().waitFor();
      assert.equal(await autreVolet.getByText(modele.titre, { exact: true }).count(), 0);
      assert.deepEqual(appels.filter(({ dossier }) => dossier === projetB).map(({ action }) => action), [""]);
    });
  }

  for (const [langue, largeur] of [["fr", 390], ["en", 1280]]) {
    await examiner(browser, langue, largeur, "lecteur-zone-masquee", async ({ page, volet, mots }) => {
      await volet.getByLabel(mots.version, { exact: true }).selectOption("1");
      const ligne = volet.locator("[data-portfolio-zone-non-montree]");
      await ligne.waitFor();
      assert.equal((await ligne.innerText()).trim(), mots.nonMontree);
      assert.equal(await volet.locator("[data-portfolio-zone-etude], [data-forme-zone-etude]").count(), 0);
      if (process.env.CAPTURES) await capturer(page, volet, `zone-non-montree-${langue}-${largeur}`);
    });
  }

  // Zone d'étude publiée : ligne nom et surface, diagrammes réservés à l'auteur, à 1280 et 390 dans les deux langues.
  for (const [langue, largeur] of [["fr", 1280], ["fr", 390], ["en", 1280], ["en", 390]]) {
    await examiner(browser, langue, largeur, "lecteur-zone", async ({ page, volet, mots }) => {
      await volet.getByLabel(mots.version, { exact: true }).selectOption("1");
      await volet.getByText(etudeZone.titre, { exact: true }).waitFor();
      const ligne = volet.locator("[data-portfolio-zone-etude]");
      await ligne.waitFor();
      assert.equal((await ligne.innerText()).replace(/[\s\u202f\u00a0]+/gu, " ").replace(/(\d)[ ,.'](?=\d{3}(?!\d))/gu, "$1").trim(), mots.zone);
      // E90 : forme montrée par l'auteur, avec son échelle et le nord, dans la largeur de l'écran.
      const figure = volet.locator("[data-forme-zone-etude]");
      await figure.scrollIntoViewIfNeeded();
      assert.match((await figure.innerText()).replace(/\s+/gu, " ").trim(), langue === "fr" ? /^500 m Nord$/ : /^500 m North$/);
      assert.ok(await figure.evaluate((n) => { const b = n.getBoundingClientRect(); return b.width > 200 && b.left >= 0 && b.right <= innerWidth; }), "Le dessin tient dans l'écran.");
      if (process.env.CAPTURES) await capturer(page, volet, `forme-portfolio-${langue}-${largeur}`);
      const diagrammes = volet.locator("details.portfolio-diagrammes");
      await diagrammes.locator("summary").click();
      const reserves = volet.locator("[data-portfolio-diagramme-reserve]");
      await reserves.first().waitFor();
      assert.deepEqual((await reserves.allInnerTexts()).map((t) => t.trim()), [mots.reserve, mots.reserve]);
      assert.equal(await diagrammes.locator("a").count(), 0, "Un diagramme réservé n'a ni lien ni titre.");
      // Le motif est à l'écran et non recouvert (contrôle motifVisible).
      await ligne.scrollIntoViewIfNeeded();
      const visible = await ligne.evaluate((n) => {
        const b = n.getBoundingClientRect();
        const haut = document.elementFromPoint(b.left + Math.min(8, b.width / 2), b.top + b.height / 2);
        return b.width > 0 && b.height > 0 && b.right <= innerWidth + 1 && (haut === n || n.contains(haut));
      });
      assert.ok(visible, "La ligne de zone est visible, non recouverte.");
      if (process.env.CAPTURES) await page.screenshot({ path: `${process.env.CAPTURES}/portfolio-zone-${langue}-${largeur}.png`, fullPage: false });
    });
  }

  await examiner(browser, "fr", 1280, "editeur", async ({ page, volet, appels, mots }) => {
    await volet.getByRole("button", { name: mots.ajouter, exact: true }).click();
    await volet.getByRole("checkbox", { name: new RegExp(modele.titre) }).check();
    const reponse = page.waitForResponse(r => r.request().method() === "POST" && new URL(r.url()).pathname.endsWith("/portfolio/versions"));
    await volet.getByRole("button", { name: mots.enregistrer, exact: true }).click();
    assert.equal((await reponse).status(), 201);
    await volet.getByText(modele.titre, { exact: true }).waitFor();
    await volet.getByText(mots.vide, { exact: true }).waitFor();
    const mutations = appels.filter(({ methode }) => methode === "POST");
    assert.equal(mutations.length, 1);
    assert.deepEqual(mutations[0].corps, { demande: mutations[0].corps.demande, parent: null, sources: [modele.ref] });
    assert.match(mutations[0].corps.demande, /^[0-9a-f-]{36}$/u);
    assert.equal(await volet.getByLabel(mots.version, { exact: true }).inputValue(), "1");
  });

  await examiner(browser, "en", 390, "editeur", async ({ page, volet, appels, config, mots }) => {
    config.conflits = 1;
    await volet.getByRole("button", { name: mots.ajouter, exact: true }).click();
    const caseModele = volet.getByRole("checkbox", { name: new RegExp(modele.titre) });
    await caseModele.check();
    const conflit = page.waitForResponse(r => r.request().method() === "POST" && r.status() === 409);
    await volet.getByRole("button", { name: mots.enregistrer, exact: true }).click();
    await conflit;
    await volet.getByRole("alert").waitFor();
    assert.equal(await caseModele.isChecked(), true);
    assert.equal(await volet.getByRole("button", { name: mots.enregistrer, exact: true }).isDisabled(), true);
    assert.equal(appels.filter(({ methode }) => methode === "POST").length, 1);
  });

  await examiner(browser, "fr", 390, "editeur", async ({ page, volet, appels, config, mots }) => {
    config.refuserEcriture = true;
    await volet.getByRole("button", { name: mots.ajouter, exact: true }).click();
    await volet.getByRole("checkbox", { name: new RegExp(modele.titre) }).check();
    const relecture = page.waitForResponse(r => r.request().method() === "GET" && new URL(r.url()).pathname === cheminPortfolio(projetA));
    await volet.getByRole("button", { name: mots.enregistrer, exact: true }).click();
    assert.equal((await (await relecture).json()).peutEnregistrer, false);
    await volet.getByRole("alert").filter({ hasText: "Enregistrement refusé : droit ou validation indisponible." }).waitFor();
    assert.equal(await volet.getByRole("checkbox").count(), 0);
    assert.equal(await volet.getByRole("button", { name: mots.enregistrer }).count(), 0);
    assert.equal(await volet.getByText(modele.titre, { exact: true }).count(), 0);
    assert.equal(appels.filter(({ methode }) => methode === "POST").length, 1);
  });

  // Refus source_indisponible (relecture L08c, P2-2) : le motif vient de l'état des familles relu, pas du seul code.
  for (const [motif, texte] of [
    ["source", "Enregistrement refusé : une validation choisie a été retirée ou a changé. Revoyez votre sélection."],
    ["famille", "Enregistrement refusé : une famille choisie n’a plus de source d’approbation qualifiée."],
  ]) {
    await examiner(browser, "fr", 1280, "editeur", async ({ page, volet, appels, config, mots }) => {
      config.sourceRefusee = motif;
      await volet.getByRole("button", { name: mots.ajouter, exact: true }).click();
      await volet.getByRole("checkbox", { name: new RegExp(modele.titre) }).check();
      const refus = page.waitForResponse(r => r.request().method() === "POST" && r.status() === 409);
      await volet.getByRole("button", { name: mots.enregistrer, exact: true }).click();
      await refus;
      const alerte = volet.locator(`[data-portfolio-refus-source="${motif}"]`);
      await alerte.waitFor();
      assert.equal((await alerte.innerText()).trim(), texte);
      assert.equal(appels.filter(({ methode }) => methode === "POST").length, 1);
    });
  }
} finally {
  await browser.close();
}
