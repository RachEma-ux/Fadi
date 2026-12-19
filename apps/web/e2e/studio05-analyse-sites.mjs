// Parcours dans la véritable enveloppe React, avec services HTTP de recette isolés.
import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  const page = await browser.newPage({ hasTouch: true });
  const projets = [];
  page.on("request", (r) => {
    if (
      r.resourceType() === "fetch" &&
      /^\/projects\//.test(new URL(r.url()).pathname)
    )
      projets.push(r.url());
  });
  // Services de recette communs : toute requête d'API non servie ici recevrait un 401 du serveur réel,
  // qui met fin à la session (retour à la connexion). Les notifications de la barre sont donc servies vides.
  const servicesDeRecette = async (p) => {
    await p.route("**/auth/me", (r) =>
      r.fulfill({
        json: {
          id: "recette-05",
          email: "studio@example.invalid",
          displayName: "Studio",
          emailVerified: true,
        },
      }),
    );
    await p.route("**/geodata/api/territoires", (r) =>
      r.fulfill({
        json: { pays: [{ code: "XX", nom: "Territoire de recette" }] },
      }),
    );
    await p.route("**/geodata/api/territoires/XX/unites", (r) =>
      r.fulfill({ json: { unites: [] } }),
    );
    await p.route("**/geodata/api/registre-sources", (r) =>
      r.fulfill({ json: { registre: null } }),
    );
    await p.route("**/studio05/api/catalogues/actif", r => r.fulfill({
      json: { catalogue: {
        reference: { catalogue: { id: "recette", revision: "1" }, attribution: "Attribution de recette" },
        pays: [{ id: "XX", nom: "Pays de recette" }],
        fournisseurs: [{ id: "f1", nom: "Producteur de recette" }],
        notices: [{ id: "n1", paysId: "XX", fournisseurId: "f1", categories: ["bld", "geo"],
          anneeDeclaree: 2024, derive: true, licenceDeclaree: null, lien: "https://example.invalid/recette" }],
      } },
    }));
    await p.route((url) => url.pathname === "/studio05/api/studies", (r) => {
      if (r.request().method() !== "GET") return r.fulfill({ status: 405, json: { error: "method_not_allowed" } });
      return r.fulfill({ json: { studies: [] } });
    });
    await p.route("**/notifications", (r) => r.fulfill({ json: { seenAt: null, items: [] } }));
  };
  await servicesDeRecette(page);
  await page.route("**/projects", (r) => r.fulfill({ json: [] }));
  const direct = await browser.newPage();
  const lecturesProjet = [];
  await servicesDeRecette(direct);
  await direct.route(/\/projects(?:[/?]|$)/, (r) => {
    lecturesProjet.push(new URL(r.request().url()).pathname);
    return r.fulfill({ json: [] });
  });
  await direct.goto((process.env.BASE_URL ?? "http://localhost:3001") + "/studio/analyse-sites?onglet=cadrer");
  await direct.locator(".analyse-sites").getByLabel("Nom de l’étude").waitFor();
  assert.deepEqual(lecturesProjet, [], "Une ouverture directe doit rester indépendante du projet.");
  await direct.close();

  await page.goto(
    (process.env.BASE_URL ?? "http://localhost:3001") + "/studio/console",
  );
  await page.locator('[data-studio-console-carte="analyse-sites"]').click();
  const module = page.locator(".analyse-sites");
  await module.getByRole("button", { name: "Territoire de recette" }).click();
  await module.getByLabel("Pays du catalogue").selectOption("XX");
  await module.getByRole("button", { name: "Geography" }).click();
  await module.getByText("Producteur de recette · Pays de recette").click();
  await module.getByRole("link", { name: "Consulter la source" }).waitFor();
  assert.equal(await module.getByText("Dérivé", { exact: true }).isVisible(), true);
  await module.getByRole("button", { name: "Environment" }).click();
  await module.getByText("Aucune notice pour cette sélection.").waitFor();
  await module.getByRole("button", { name: "Buildings" }).click();
  assert.equal(await module.getByLabel("Pays du catalogue").inputValue(), "XX");
  await module.getByText("Producteur de recette · Pays de recette").waitFor();
  const tabs = module.getByRole("navigation");
  const tabLinks = tabs.getByRole("link");
  await tabLinks.nth(1).focus();
  for (const [key, index] of [["Home", 0], ["ArrowLeft", 6], ["ArrowRight", 0], ["End", 6]]) {
    await page.keyboard.press(key);
    await page.waitForFunction(i => document.querySelectorAll(".analyse-sites nav a")[i]?.getAttribute("aria-current") === "page", index);
    assert.ok(await tabLinks.nth(index).evaluate(el => document.activeElement === el));
  }
  await tabs.getByRole("link", { name: /Cadrer/ }).click();
  assert.equal(
    await module.getByLabel("Territoire", { exact: true }).inputValue(),
    "Territoire de recette",
  );
  await module.getByLabel("Nom de l’étude").fill("Projet de recette");
  await module.getByRole("button", { name: "Enregistrer le cadrage" }).click();
  await tabs.getByRole("link", { name: /Données/ }).click();
  await module
    .getByText("Aucune source disponible dans le registre.")
    .waitFor();
  await tabs.getByRole("link", { name: /Analyser/ }).click();
  await module
    .getByRole("heading", { name: "Trajectoires solaires" })
    .waitFor();
  await tabs.getByRole("link", { name: /Comparer/ }).click();
  await module.getByText("Total : 100 points").waitFor();
  await tabs.getByRole("link", { name: /Présenter/ }).click();
  await module.getByRole("button", { name: "Ajouter la vue au récit" }).click();
  await tabs.getByRole("link", { name: /Livrer/ }).click();
  await module
    .locator(".as-paper")
    .getByRole("heading", { name: "Projet de recette" })
    .waitFor();
  assert.match(
    await module.locator(".as-paper").innerText(),
    /Trajectoires solaires/,
  );
  for (const [width, height, canvasHeight] of [
    [1920, 1080, 600],
    [1440, 1000, 560],
    [1024, 768, 520],
    [768, 1024, 440],
    [390, 844, 365],
    [360, 800, 365],
  ]) {
    await page.setViewportSize({ width, height });
    await tabs.getByRole("link", { name: /Globe-Map/ }).click();
    const canvas = await module.locator("canvas").boundingBox();
    assert.equal(canvas.height, canvasHeight);
    // Repères CSS de la maquette gelée (coordonnées du document).
    const reference = { 1920: [277, 470.3, 801.5], 390: [17, 480.3, 356], 360: [17, 513.2, 326] }[width];
    if (reference) {
      const y = canvas.y + await page.evaluate(() => window.scrollY);
      for (const [i, value] of [canvas.x, y, canvas.width].entries()) {
        assert.ok(Math.abs(value - reference[i]) <= 1, `Globe ${width}px : ${value} attendu à 1px de ${reference[i]}`);
      }
    }
    await tabs.getByRole("link", { name: /Analyser/ }).click();
    await module.locator(".as-analysis h1").waitFor();
    const toggle = module.getByRole("button", { name: "Familles d’analyse" });
    const list = module.locator("#as-liste-familles");
    if (width > 850) {
      assert.equal(await toggle.isVisible(), false);
      assert.equal(await list.getByRole("button").count(), 16);
      continue;
    }
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    assert.equal(await list.isVisible(), false);
    if (width <= 390) {
      for (const target of [
        module.locator("h1"),
        module.locator(".as-analysis article"),
      ]) {
        const box = await target.boundingBox();
        assert.ok(
          box && box.y >= 0 && box.y + box.height <= height,
          "Scène et titre visibles dès l’ouverture",
        );
      }
    }
    await toggle.tap();
    await list.waitFor();
    assert.equal(await list.getByRole("button").count(), 16);
    await list.getByRole("button").last().tap();
    assert.equal(await module.locator("h1").innerText(), "Synthèse et rapport");
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    assert.ok(await toggle.evaluate((el) => el === document.activeElement));
    await page.keyboard.press("Space");
    await page.keyboard.press("Tab");
    assert.ok(
      await list
        .getByRole("button")
        .first()
        .evaluate((el) => el === document.activeElement),
    );
    await page.keyboard.press("Enter");
    assert.equal(await module.locator("h1").innerText(), "Sources et qualité");
    await toggle.press("Enter");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Escape");
    assert.equal(await list.isVisible(), false);
    assert.ok(await toggle.evaluate((el) => el === document.activeElement));
  }
  assert.deepEqual(projets, []);

  const etudesPage = await browser.newPage({ serviceWorkers: "block" });
  try {
    await servicesDeRecette(etudesPage);
    await etudesPage.addInitScript(() => {
      window.impressionsStudio05 = [];
      window.print = () => {
        window.impressionsStudio05.push(document.querySelector("[data-impression-revision]")?.textContent ?? null);
        window.dispatchEvent(new Event("afterprint"));
      };
    });
    const racineEtudes = "/studio05/api/studies";
    const id = "41";
    const chemin = racineEtudes + "/" + id;
    const idLiee = "51";
    const cheminLiee = racineEtudes + "/" + idLiee;
    const versions = new Map();
    const versionsLiees = new Map();
    const sourcesLiees = [
      { id: "version-liee-b", revision: "b".repeat(64) },
      { id: "version-liee-a", revision: "a".repeat(64) },
    ];
    let retrait = false;
    let tete = 0;
    const copies = new Map();
    let attendreLecture = null;
    const lectures = [];
    const exportations = [];
    const telechargements = [];
    const appelsInattendus = [];
    etudesPage.on("download", (fichier) => telechargements.push(fichier.suggestedFilename()));
    const projetsEtudes = [];
    etudesPage.on("request", (req) => {
      const path = new URL(req.url()).pathname;
      if (req.resourceType() === "fetch" && /^\/projects(?:\/|$)/.test(path)) projetsEtudes.push(path);
    });
    await etudesPage.route((url) => url.pathname === racineEtudes || url.pathname.startsWith(racineEtudes + "/"), async (r) => {
      const req = r.request();
      const path = new URL(req.url()).pathname;
      const method = req.method();
      if (method === "GET" && path === racineEtudes) {
        const studies = tete === 0 ? [] : [{ id, revision: tete, nom: versions.get(tete).configuration.cadre.nom }];
        if (versionsLiees.size) {
          const revision = versionsLiees.size;
          studies.push({ id: idLiee, revision, nom: versionsLiees.get(revision).configuration.cadre.nom });
        }
        for (const copie of copies.values()) {
          studies.push({ id: copie.id, revision: 1, nom: copie.configuration.cadre.nom });
        }
        await r.fulfill({ json: { studies } });
        return;
      }
      if (method === "POST" && path === racineEtudes) {
        const { configuration, sources, creationId } = req.postDataJSON();
        if (tete === 0) {
          tete = 1;
          versions.set(1, { id, revision: 1, configuration, sources });
          const liee = structuredClone(configuration);
          liee.references = [{ id: sourcesLiees[1].id, titre: "Source qualifiée", empreinte: sourcesLiees[1].revision }];
          for (const revision of [1, 2]) {
            const variante = {
              ...liee,
              cadre: { ...liee.cadre, nom: "Étude avec sources, cadrage " + revision },
              formulaire: { ...liee.formulaire, nom: "Étude avec sources, formulaire " + revision },
            };
            versionsLiees.set(revision, { id: idLiee, revision, configuration: variante, sources: sourcesLiees });
          }
          await r.fulfill({ status: 201, json: { id, revision: 1 } });
          return;
        }
        const precedente = copies.get(creationId);
        if (precedente) {
          await r.fulfill({ json: { id: precedente.id, revision: 1 } });
          return;
        }
        const copie = { id: String(42 + copies.size), revision: 1, configuration, sources };
        copies.set(creationId, copie);
        if (copies.size === 1) {
          // L'écriture est engagée, mais la réponse reçue invite à retenter le même geste.
          await r.fulfill({ status: 500, json: { error: "internal_error" } });
          return;
        }
        await r.fulfill({ status: 201, json: { id: copie.id, revision: 1 } });
        return;
      }
      if (method === "PUT" && path === chemin) {
        const { expectedRevision, configuration, sources } = req.postDataJSON();
        if (expectedRevision !== tete) {
          await r.fulfill({ status: 409, json: { error: "revision_conflict", revision: tete } });
          return;
        }
        tete += 1;
        versions.set(tete, {
          id, revision: tete, configuration: { ...configuration, extension: { conservee: true } }, sources,
        });
        await r.fulfill({ json: { id, revision: tete } });
        return;
      }
      if (path === cheminLiee && method === "PUT") {
        if (retrait) {
          await r.fulfill({ status: 422, json: { error: "source_reference_unavailable" } });
          return;
        }
        const { expectedRevision, configuration, sources } = req.postDataJSON();
        if (expectedRevision !== versionsLiees.size) {
          await r.fulfill({ status: 409, json: { error: "revision_conflict", revision: versionsLiees.size } });
          return;
        }
        const revision = versionsLiees.size + 1;
        versionsLiees.set(revision, { id: idLiee, revision, configuration, sources });
        await r.fulfill({ json: { id: idLiee, revision } });
        return;
      }
      if (method === "GET" && path.endsWith("/export")) {
        exportations.push(path);
        const match = path.match(/\/studies\/(\d+)\/versions\/(\d+)\/export$/);
        if (match?.[1] === idLiee) {
          await r.fulfill({ status: 422, json: { error: "source_reference_unavailable" } });
          return;
        }
        if (match?.[1] === id && versions.has(Number(match[2]))) {
          await r.fulfill({ json: versions.get(Number(match[2])) });
          return;
        }
      }
      if (method === "GET" && (path === cheminLiee || path.startsWith(cheminLiee + "/versions/"))) {
        if (retrait) {
          await r.fulfill({ status: 422, json: { error: "source_reference_unavailable" } });
          return;
        }
        const revision = path === cheminLiee ? versionsLiees.size : Number(path.slice((cheminLiee + "/versions/").length));
        const stockee = versionsLiees.get(revision);
        await r.fulfill(stockee ? { json: stockee } : { status: 404, json: { error: "not_found" } });
        return;
      }
      const version = path.startsWith(chemin + "/versions/") ? Number(path.slice((chemin + "/versions/").length)) : null;
      if (method === "GET" && (path === chemin || versions.has(version))) {
        lectures.push(path);
        if (attendreLecture && !(await attendreLecture)) return;
        await r.fulfill({ json: versions.get(version ?? tete) });
        return;
      }
      appelsInattendus.push({ method, path });
      await r.fulfill({ status: 404, json: { error: "not_found" } });
    });

    const cadrer = etudesPage.locator(".analyse-sites");
    const nom = cadrer.getByLabel("Nom de l’étude", { exact: true });
    const sommaire = cadrer.locator("summary").filter({ hasText: /^Études$/ });
    const panneau = sommaire.locator("xpath=..");
    const choisir = panneau.getByLabel("Choisir une étude", { exact: true });
    const enregistrer = panneau.getByRole("button", { name: "Enregistrer", exact: true });
    const rouvrir = panneau.getByRole("button", { name: "Ouvrir", exact: true }).first();
    const historique = panneau.getByRole("group", { name: "Historique des révisions", exact: true });
    const etat = panneau.getByRole("status");
    const apercu = panneau.locator('article[aria-label="Lecture seule"]');
    const action = async (method, path, clic) => {
      const [response] = await Promise.all([
        etudesPage.waitForResponse((r) => r.request().method() === method && new URL(r.url()).pathname === path),
        clic(),
      ]);
      return response;
    };
    const lireTelechargement = async (fichier) => {
      let texte = "";
      const flux = await fichier.createReadStream();
      flux.setEncoding("utf8");
      for await (const morceau of flux) texte += morceau;
      return JSON.parse(texte);
    };
    const saisir = async (valeur) => {
      await nom.fill(valeur);
      await cadrer.getByRole("button", { name: "Enregistrer le cadrage", exact: true }).click();
    };
    const attendreNom = async (attendu) => {
      const champ = await nom.elementHandle();
      try {
        await etudesPage.waitForFunction(({ champ, attendu }) => champ.value === attendu, { champ, attendu });
      } finally {
        await champ.dispose();
      }
    };

    await etudesPage.goto((process.env.BASE_URL ?? "http://localhost:3001") + "/studio/analyse-sites?onglet=cadrer");
    await sommaire.click();
    const premierNom = "Étude de recette, première révision";
    const premierBrouillon = "Saisie non confirmée, première révision";
    const secondNom = "Étude de recette, deuxième révision";
    await saisir(premierNom);
    await nom.fill(premierBrouillon);
    const creation = await action("POST", racineEtudes, () => enregistrer.click());
    assert.equal(creation.status(), 201);
    const corpsCreation = creation.request().postDataJSON();
    assert.deepEqual(Object.keys(corpsCreation).sort(), ["configuration", "creationId", "sources"]);
    assert.equal(typeof corpsCreation.creationId, "string");
    assert.ok(corpsCreation.creationId.length);
    assert.equal(corpsCreation.configuration.cadre.nom, premierNom);
    assert.equal(corpsCreation.configuration.formulaire.nom, premierBrouillon);
    assert.deepEqual(corpsCreation.sources, []);
    await choisir.selectOption(id);

    await saisir(secondNom);
    const update = await action("PUT", chemin, () => enregistrer.click());
    assert.equal(update.status(), 200);
    const corpsUpdate = update.request().postDataJSON();
    assert.deepEqual(Object.keys(corpsUpdate).sort(), ["configuration", "expectedRevision", "requestId", "sources"]);
    assert.equal(corpsUpdate.expectedRevision, 1);
    assert.equal(typeof corpsUpdate.requestId, "string");
    assert.ok(corpsUpdate.requestId.length);
    assert.equal(corpsUpdate.configuration.cadre.nom, secondNom);
    assert.equal(corpsUpdate.configuration.formulaire.nom, secondNom);
    assert.deepEqual(corpsUpdate.sources, []);

    await etudesPage.reload();
    await nom.waitFor();
    assert.notEqual(await nom.inputValue(), secondNom, "L’ouverture d’une étude doit rester explicite après rechargement.");
    await sommaire.click();
    await choisir.selectOption(id);
    assert.deepEqual(lectures, []);
    const lecture = await action("GET", chemin, () => rouvrir.click());
    assert.equal(lecture.status(), 200);
    await attendreNom(secondNom);
    await etat.filter({ hasText: /^Enregistré$/ }).waitFor();

    await historique.getByLabel("Révision", { exact: true }).fill("1");
    const lectureHistorique = await action("GET", chemin + "/versions/1", () =>
      historique.getByRole("button", { name: "Ouvrir", exact: true }).click(),
    );
    assert.equal(lectureHistorique.status(), 200);
    await attendreNom(premierBrouillon);
    assert.equal((await action("GET", chemin, () => rouvrir.click())).status(), 200);
    await attendreNom(secondNom);

    // Une lecture entamée avant une saisie ne remplace pas cette dernière.
    let libererLecture;
    attendreLecture = new Promise((resolve) => { libererLecture = resolve; });
    const envoiLecture = etudesPage.waitForRequest((r) => r.method() === "GET" && new URL(r.url()).pathname === chemin);
    await rouvrir.click();
    await envoiLecture;
    await nom.fill("Saisie pendant la lecture");
    libererLecture(true);
    attendreLecture = null;
    await etat.filter({ hasText: /^Lecture impossible\.$/ }).waitFor();
    assert.equal(await nom.inputValue(), "Saisie pendant la lecture");

    const navigation = cadrer.getByRole("navigation");
    await navigation.getByRole("link", { name: /Livrer/ }).click();
    const imprimer = cadrer.getByRole("button", { name: "Imprimer le dossier", exact: true });
    const exporterRevision = cadrer.getByRole("button", { name: "Exporter la révision JSON", exact: true });
    const exporterBrouillon = cadrer.getByRole("button", { name: "Exporter le brouillon JSON", exact: true });
    const cheminExport = chemin + "/versions/2/export";
    assert.equal((await action("GET", cheminExport, () => imprimer.click())).status(), 200);
    await etudesPage.waitForFunction(() => window.impressionsStudio05.length === 1);
    const impressions = await etudesPage.evaluate(() => window.impressionsStudio05);
    assert.match(impressions[0], /Étude de recette, deuxième révision/);
    assert.doesNotMatch(impressions[0], /Saisie pendant la lecture/);
    const [fichierRevision, exportRevision] = await Promise.all([
      etudesPage.waitForEvent("download"),
      action("GET", cheminExport, () => exporterRevision.click()),
    ]);
    assert.equal(exportRevision.status(), 200);
    assert.equal(fichierRevision.suggestedFilename(), "studio-05-revision-2.json");
    assert.deepEqual(await lireTelechargement(fichierRevision), versions.get(2));

    await navigation.getByRole("link", { name: /Cadrer/ }).click();
    await choisir.selectOption(id);
    const interrompreLecture = async (abandonner, revenir) => {
      let liberer;
      attendreLecture = new Promise((resolve) => { liberer = resolve; });
      const ouverte = etudesPage.waitForRequest((r) => r.method() === "GET" && new URL(r.url()).pathname === chemin);
      await rouvrir.click();
      await ouverte;
      const annulation = etudesPage.waitForEvent("requestfailed", {
        predicate: (r) => r.method() === "GET" && new URL(r.url()).pathname === chemin,
      });
      await abandonner();
      await annulation;
      liberer(false);
      attendreLecture = null;
      await revenir();
      await choisir.selectOption(id);
      assert.equal(await nom.inputValue(), "Saisie pendant la lecture");
    };
    await interrompreLecture(() => sommaire.click(), () => sommaire.click());
    await interrompreLecture(
      () => navigation.getByRole("link", { name: /Analyser/ }).click(),
      () => navigation.getByRole("link", { name: /Cadrer/ }).click(),
    );

    const nomLocal = "Cadrage à conserver après le conflit";
    const formulaireLocal = "Saisie à conserver après le conflit";
    await saisir(nomLocal);
    await nom.fill(formulaireLocal);
    const autreVersion = structuredClone(versions.get(2));
    autreVersion.revision = 3;
    autreVersion.configuration.cadre.nom = "Révision d’une autre session";
    autreVersion.configuration.formulaire.nom = autreVersion.configuration.cadre.nom;
    versions.set(3, autreVersion);
    tete = 3;
    const refus = await action("PUT", chemin, () => enregistrer.click());
    assert.equal(refus.status(), 409);
    const corpsRefus = refus.request().postDataJSON();
    assert.equal(corpsRefus.expectedRevision, 2);
    assert.ok(corpsRefus.requestId && corpsRefus.requestId !== corpsUpdate.requestId);
    assert.equal(corpsRefus.configuration.cadre.nom, nomLocal);
    assert.equal(corpsRefus.configuration.formulaire.nom, formulaireLocal);
    assert.deepEqual(corpsRefus.configuration.extension, { conservee: true });
    await etat.filter({ hasText: /^Conflit de révision\. Le brouillon est conservé\.$/ }).waitFor();
    assert.equal(await nom.inputValue(), formulaireLocal);
    const saisiePoursuivie = "Saisie poursuivie après le conflit";
    await nom.fill(saisiePoursuivie);
    const revision = historique.getByLabel("Révision", { exact: true });
    assert.equal(await revision.getAttribute("max"), "3");

    // Le GET de tête annonce une nouvelle version même lorsque la liste est encore à r3.
    const nouvelleTete = structuredClone(autreVersion);
    nouvelleTete.revision = 4;
    nouvelleTete.configuration.cadre.nom = "Révision suivante d’une autre session";
    nouvelleTete.configuration.formulaire.nom = nouvelleTete.configuration.cadre.nom;
    versions.set(4, nouvelleTete);
    tete = 4;
    const lectureConcurrente = await action("GET", chemin, () => rouvrir.click());
    assert.equal(lectureConcurrente.status(), 200);
    await apercu.getByRole("heading", { name: "Lecture seule / Révision 4" }).waitFor();
    assert.match(await apercu.innerText(), /Révision suivante d’une autre session/);
    assert.equal(await revision.getAttribute("max"), "4");
    assert.equal(await nom.inputValue(), saisiePoursuivie);
    assert.equal(await cadrer.locator("header").getByRole("link", { name: nomLocal }).count(), 1);

    await revision.fill("1");
    const lectureAncienne = await action("GET", chemin + "/versions/1", () =>
      historique.getByRole("button", { name: "Ouvrir", exact: true }).click(),
    );
    assert.equal(lectureAncienne.status(), 200);
    await apercu.getByRole("heading", { name: "Lecture seule / Révision 1" }).waitFor();
    assert.match(await apercu.innerText(), /Saisie non confirmée, première révision/);
    assert.equal(await nom.inputValue(), saisiePoursuivie);
    await apercu.getByRole("button", { name: "Annuler", exact: true }).click();
    await apercu.waitFor({ state: "hidden" });
    assert.equal(await nom.inputValue(), saisiePoursuivie);

    const dupliquer = panneau.getByRole("button", { name: "Dupliquer", exact: true });
    const premiereCopie = await action("POST", racineEtudes, () => dupliquer.click());
    assert.equal(premiereCopie.status(), 500);
    await etat.filter({ hasText: /^Enregistrement impossible\.$/ }).waitFor();
    const repriseCopie = await action("POST", racineEtudes, () => dupliquer.click());
    assert.equal(repriseCopie.status(), 200);
    assert.equal(repriseCopie.request().postDataJSON().creationId, premiereCopie.request().postDataJSON().creationId);
    assert.equal(repriseCopie.request().postDataJSON().configuration.cadre.nom, nomLocal);
    assert.equal(repriseCopie.request().postDataJSON().configuration.formulaire.nom, saisiePoursuivie);
    assert.deepEqual(repriseCopie.request().postDataJSON().configuration.extension, { conservee: true });
    assert.equal(await nom.inputValue(), saisiePoursuivie);

    const copiesHistoriques = [];
    for (const indice of [0, 1]) {
      await navigation.getByRole("link", { name: /Analyser/ }).click();
      await cadrer.locator("#as-liste-familles").getByRole("button").nth(indice).click();
      await navigation.getByRole("link", { name: /Cadrer/ }).click();
      await choisir.selectOption(id);
      await revision.fill("1");
      const lecture = await action("GET", chemin + "/versions/1", () =>
        historique.getByRole("button", { name: "Ouvrir", exact: true }).click(),
      );
      assert.equal(lecture.status(), 200);
      await attendreNom(premierBrouillon);
      const duplication = await action("POST", racineEtudes, () => dupliquer.click());
      assert.equal(duplication.status(), 201);
      await etat.filter({ hasText: /^Enregistré$/ }).waitFor();
      copiesHistoriques.push(duplication.request().postDataJSON().configuration);
    }
    assert.equal(Object.hasOwn(copiesHistoriques[0], "famille"), false);
    assert.deepEqual(copiesHistoriques[0], copiesHistoriques[1]);

    await choisir.selectOption(idLiee);
    await revision.fill("1");
    const histoireLiee = await action("GET", cheminLiee + "/versions/1", () =>
      historique.getByRole("button", { name: "Ouvrir", exact: true }).click(),
    );
    assert.equal(histoireLiee.status(), 200);
    await attendreNom("Étude avec sources, formulaire 1");
    const copieLiee = await action("POST", racineEtudes, () => dupliquer.click());
    assert.equal(copieLiee.status(), 201);
    assert.deepEqual(copieLiee.request().postDataJSON().sources, sourcesLiees);
    assert.deepEqual(copieLiee.request().postDataJSON().configuration.references,
      versionsLiees.get(1).configuration.references);
    await etat.filter({ hasText: /^Enregistré$/ }).waitFor();

    await choisir.selectOption(idLiee);
    assert.equal((await action("GET", cheminLiee, () => rouvrir.click())).status(), 200);
    await attendreNom("Étude avec sources, formulaire 2");
    await saisir("Cadrage avec sources enregistré");
    const miseAJourLiee = await action("PUT", cheminLiee, () => enregistrer.click());
    assert.equal(miseAJourLiee.status(), 200);
    assert.equal(miseAJourLiee.request().postDataJSON().expectedRevision, 2);
    assert.deepEqual(miseAJourLiee.request().postDataJSON().sources, sourcesLiees);
    await etat.filter({ hasText: /^Enregistré$/ }).waitFor();
    const nomBrouillonExporte = "Formulaire pour l’aller-retour local";
    await nom.fill(nomBrouillonExporte);

    await navigation.getByRole("link", { name: /Livrer/ }).click();
    await etudesPage.emulateMedia({ media: "print" });
    assert.equal(await cadrer.locator(".as-paper").evaluate(el => getComputedStyle(el).visibility), "hidden");
    await etudesPage.emulateMedia({ media: null });
    const interdit = cheminLiee + "/versions/3/export";
    const nbTelechargements = telechargements.length;
    for (const bouton of [exporterRevision, imprimer]) {
      const refusExport = await action("GET", interdit, () => bouton.click());
      assert.equal(refusExport.status(), 422);
      await cadrer.getByRole("alert").filter({ hasText: /^Export impossible\.$/ }).waitFor();
    }
    assert.equal(telechargements.length, nbTelechargements);
    assert.deepEqual(await etudesPage.evaluate(() => window.impressionsStudio05), impressions);
    const nbExportations = exportations.length;
    const [fichierBrouillon] = await Promise.all([etudesPage.waitForEvent("download"), exporterBrouillon.click()]);
    assert.equal(fichierBrouillon.suggestedFilename(), "studio-05-brouillon.json");
    const documentBrouillon = await lireTelechargement(fichierBrouillon);
    assert.equal(documentBrouillon.statut, "Brouillon, non exporté");
    assert.equal(documentBrouillon.cadre.nom, "Cadrage avec sources enregistré");
    assert.equal(documentBrouillon.formulaire.nom, nomBrouillonExporte);
    assert.deepEqual(documentBrouillon.references, []);
    assert.equal(exportations.length, nbExportations);

    await navigation.getByRole("link", { name: /Cadrer/ }).click();
    await choisir.selectOption(idLiee);
    retrait = true;
    await saisir("Cadrage local après retrait");
    await nom.fill("Formulaire local après retrait");
    const lieeRetiree = await action("PUT", cheminLiee, () => enregistrer.click());
    assert.equal(lieeRetiree.status(), 422);
    assert.equal(lieeRetiree.request().postDataJSON().expectedRevision, 3);
    await etat.filter({ hasText: /^Enregistrement refusé\. Le brouillon reste non enregistré\.$/ }).waitFor();
    assert.equal(await nom.inputValue(), "Formulaire local après retrait");
    assert.equal((await action("GET", cheminLiee, () => rouvrir.click())).status(), 422);
    await etat.filter({ hasText: /^Étude indisponible\.$/ }).waitFor();
    assert.equal(await nom.inputValue(), "Formulaire local après retrait");
    assert.equal(await cadrer.locator("header").getByRole("link", { name: "Cadrage local après retrait" }).count(), 1);

    await cadrer.getByLabel("Importer une configuration").setInputFiles({
      name: "studio-05-brouillon.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(documentBrouillon)),
    });
    await cadrer.getByRole("button", { name: "Remplacer le brouillon", exact: true }).click();
    await attendreNom(nomBrouillonExporte);
    assert.equal(await cadrer.locator("header").getByRole("link", { name: "Cadrage avec sources enregistré" }).count(), 1);
    assert.equal(await panneau.evaluate(el => el.open), false);

    assert.deepEqual(appelsInattendus, []);
    assert.deepEqual(projetsEtudes, []);
    console.log("Studio 05 L03A : sauvegarde, réouverture, historique et conservation de la saisie après conflit vérifiés.");
  } finally {
    await etudesPage.close();
  }
  console.log(
    "Studio 05 : Console, sept onglets, cadrage, récit et dossier vérifiés.",
  );
} finally {
  await browser.close();
}
