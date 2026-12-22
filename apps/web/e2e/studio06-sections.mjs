// Recette Studio 06 · sections pliables sur l'interface construite, avec un serveur d'études simulé : sections pliées
// par défaut (seule « Étude » ouverte sur une étude vide, en style normal), résumés exacts et entiers, style bloquant
// dit en mots, champ en erreur ouvert et pointé après un enregistrement refusé, aucune requête et aucun changement
// du contenu au pliage. FR et EN, 1 280 px et 390 px. Cette recette n'ouvre pas les sections d'elle-même.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";

const base = new URL(process.env.BASE_URL ?? "http://localhost:3001");
const url = "/studio/analyse-economique";
const captures = process.env.STUDIO06_CAPTURES;
const L = {
  fr: {
    enregistrer: "Enregistrer l’étude", onglets: { cadrer: "Cadrer", donnees: "Données", analyser: "Analyser", comparer: "Comparer", publier: "Publier" },
    ajouterScenario: "Ajouter un scénario", aRemplir: "À remplir : question et périmètre", bloquantCadre: "Bloquant : question et périmètre",
    bloquantPerimetre: "Bloquant : périmètre", motifCadre: "Renseignez la question et le périmètre pour enregistrer l’étude.",
    motifDevise: "La devise doit être un code à trois lettres, ou rester vide.", bloquantDevise: "Bloquant : devise « xt »",
    question: "Comparer deux variantes de recette", resumes: {
      "cadrer-conventions": "Non déclarées : 4 conventions", "cadrer-etudes": "Aucune étude",
      "donnees-sources": "Aucune source retenue", "donnees-rubriques": "Non évaluées : 4 sur 4", "donnees-diagnostic": "Aucun territoire ni indicateur",
      "analyser-demande": "Non évaluée : aucun scénario", "analyser-postes": "Aucun scénario", "analyser-sources": "Non évaluées : 4 sur 4",
      "comparer-scenarios": "Indisponible : 2 scénarios requis",
    },
    apresScenario: { "analyser-postes": "Aucun poste", "analyser-resultat": "Non évalué : devise non déclarée", "analyser-flux": "Non évaluées : VAN, TRI" },
  },
  en: {
    enregistrer: "Save study", onglets: { cadrer: "Scope", donnees: "Data", analyser: "Analyse", comparer: "Compare", publier: "Publish" },
    ajouterScenario: "Add a scenario", aRemplir: "To fill in: question and scope", bloquantCadre: "Blocking: question and scope",
    bloquantPerimetre: "Blocking: scope", motifCadre: "Enter the question and the scope to save the study.",
    motifDevise: "The currency must be a three-letter code, or stay empty.", bloquantDevise: "Blocking: currency “xt”",
    question: "Compare two test variants", resumes: {
      "cadrer-conventions": "Not declared: 4 conventions", "cadrer-etudes": "No study",
      "donnees-sources": "No source selected", "donnees-rubriques": "Not evaluated: 4 of 4", "donnees-diagnostic": "No territory or indicator",
      "analyser-demande": "Not evaluated: no scenario", "analyser-postes": "No scenario", "analyser-sources": "Not evaluated: 4 of 4",
      "comparer-scenarios": "Unavailable: 2 scenarios required",
    },
    apresScenario: { "analyser-postes": "No item", "analyser-resultat": "Not evaluated: currency not declared", "analyser-flux": "Not evaluated: NPV, IRR" },
  },
};

async function capturer(page, nom) {
  if (!captures) return;
  await mkdir(captures, { recursive: true });
  await page.screenshot({ path: join(captures, `${nom}.png`), fullPage: true });
}

/** Serveur d'études en mémoire : aucune étude enregistrée ; un enregistrement reçu est compté, jamais attendu ici. */
async function intercepter(context, appels) {
  await context.route("**/*", async (route) => {
    const requete = route.request();
    const u = new URL(requete.url());
    if (u.origin !== base.origin) return route.abort();
    const { pathname } = u;
    const methode = requete.method();
    if (methode === "GET" && ((requete.isNavigationRequest() && /^\/studio(?:\/|$)/.test(pathname)) ||
      (/^(?:script|stylesheet|font|image|media|manifest)$/.test(requete.resourceType()) &&
        (/^\/(?:assets|polices|images|icons)\//.test(pathname) || /^\/[^/]+\.(?:ico|svg|png|webmanifest)$/.test(pathname))))) {
      return route.continue();
    }
    appels.push({ methode, pathname });
    const json = (valeur, status = 200) => route.fulfill({ status, json: valeur });
    if (pathname === "/auth/me") return json({ id: "compte-recette-sections", email: "studio@example.invalid", displayName: "Studio", emailVerified: true });
    if (pathname === "/notifications") return json({ seenAt: null, items: [] });
    if (pathname === "/notifications/invitations") return json({ invitations: [], emailVerified: true });
    if (pathname === "/health") return json({ ok: true });
    if (pathname === "/studio06/api/etudes/donnees-retenues" && methode === "GET") return json({ donnees: [] });
    if (pathname === "/studio06/api/etudes" && methode === "GET") return json({ etudes: [] });
    return json({ error: "not_found" }, 404);
  });
}

const panneau = (page, onglet) => page.locator(`#studio-economie-panneau-${onglet}`);
const section = (page, cle) => page.locator(`details[data-section="${cle}"]`);

/** Résumé d'une section : texte, entier sur sa ligne (rien de coupé), ton, ouverture. */
async function lire(page, cle) {
  return section(page, cle).evaluate((d) => {
    const ligne = d.querySelector(":scope > summary .as-section-ligne");
    return { texte: ligne.textContent, entier: ligne.scrollWidth <= ligne.clientWidth + 1, ton: d.dataset.ton ?? null, ouverte: d.open };
  });
}

async function ouvrirOnglet(page, T, onglet) {
  await page.getByRole("tab", { name: T.onglets[onglet], exact: true }).click();
  await panneau(page, onglet).waitFor();
}

async function verifier(page, appels, langue, largeur) {
  const T = L[langue];
  const ecritures = () => appels.filter((a) => a.methode !== "GET");
  await page.goto(new URL(url, base).href);
  await section(page, "cadrer-etudes").locator(".as-section-ligne", { hasText: T.resumes["cadrer-etudes"] }).waitFor();

  // Première étude vide : seule « Étude » est ouverte, « À remplir », sans style bloquant ; tout le reste est plié.
  assert.deepEqual(await lire(page, "cadrer-etude"), { texte: T.aRemplir, entier: true, ton: null, ouverte: true });
  assert.equal(await page.locator('details.as-section-pliee[data-ton="erreur"]').count(), 0, "Aucun style bloquant avant un essai.");
  for (const [onglet] of Object.entries(T.onglets).filter(([o]) => o !== "publier")) {
    if (onglet !== "cadrer") await ouvrirOnglet(page, T, onglet);
    for (const cle of await panneau(page, onglet).locator("details.as-section-pliee").evaluateAll((ds) => ds.map((d) => d.dataset.section))) {
      const r = await lire(page, cle);
      assert.equal(r.ouverte, cle === "cadrer-etude", `${cle} : pliée par défaut (${langue}, ${largeur} px).`);
      assert.ok(r.entier, `${cle} : résumé entier à ${largeur} px (« ${r.texte} »).`);
      if (cle in T.resumes) assert.equal(r.texte, T.resumes[cle], `${cle} : résumé exact.`);
    }
    await capturer(page, `sections-${onglet}-${langue}-${largeur}`);
  }

  // Analyser : la barre des scénarios est au-dessus des sections, qu'elle commande.
  await ouvrirOnglet(page, T, "analyser");
  await panneau(page, "analyser").getByRole("button", { name: T.ajouterScenario, exact: true }).click();
  await panneau(page, "analyser").locator('[data-studio-scenarios-barre] [role="tab"][aria-selected="true"]').waitFor();
  for (const [cle, texte] of Object.entries(T.apresScenario)) {
    const r = await lire(page, cle);
    assert.equal(r.texte, texte, `${cle} : résumé après l'ajout d'un scénario.`);
    assert.ok(!r.ouverte && r.entier, `${cle} : pliée, résumé entier.`);
  }
  assert.equal(await page.getByRole("button", { name: T.ajouterScenario, exact: true }).count(), 1, "Un seul « Ajouter un scénario ».");

  // Plier et déplier ne lit ni n'écrit rien, et ne change pas le contenu des sections.
  const contenu = () => page.locator('[role="tabpanel"]').evaluateAll((ps) => ps.map((p) => {
    const c = p.cloneNode(true);
    for (const d of c.querySelectorAll("details")) d.removeAttribute("open");
    return c.innerHTML;
  }).join(""));
  const avant = await contenu();
  const appelsAvant = appels.length;
  for (const cle of ["analyser-demande", "analyser-postes", "analyser-resultat", "analyser-flux", "analyser-sources"]) {
    await section(page, cle).locator(":scope > summary").click();
    assert.equal((await lire(page, cle)).ouverte, true);
    await section(page, cle).locator(":scope > summary").click();
    assert.equal((await lire(page, cle)).ouverte, false);
  }
  assert.equal(appels.length, appelsAvant, "Aucune requête au pliage.");
  assert.equal(await contenu(), avant, "Contenu inchangé au pliage.");

  // Ouverture gardée d'un onglet à l'autre.
  await section(page, "analyser-flux").locator(":scope > summary").click();
  await ouvrirOnglet(page, T, "cadrer");
  await ouvrirOnglet(page, T, "analyser");
  assert.equal((await lire(page, "analyser-flux")).ouverte, true, "Section ouverte gardée au changement d'onglet.");

  // Enregistrement refusé, question et périmètre vides : Cadrer s'ouvre sur « Étude », bloquante en mots, question pointée.
  await page.getByRole("button", { name: T.enregistrer, exact: true }).click();
  await page.getByText(T.motifCadre, { exact: true }).waitFor();
  await panneau(page, "cadrer").waitFor();
  assert.deepEqual(await lire(page, "cadrer-etude"), { texte: T.bloquantCadre, entier: true, ton: "erreur", ouverte: true });
  const question = section(page, "cadrer-etude").locator("[data-studio-cadre-question]");
  await page.waitForFunction(() => document.activeElement?.hasAttribute("data-studio-cadre-question"));
  assert.equal(await question.getAttribute("aria-invalid"), "true");
  // Le mot « Bloquant » est dans le nom de la section : le lecteur d'écran l'annonce, la couleur ne fait que le souligner.
  assert.match(await section(page, "cadrer-etude").locator(":scope > summary").innerText(), new RegExp(T.bloquantCadre.split(" ")[0]));
  const bord = await page.locator('.studio-economie-pliable:has(> details[data-section="cadrer-etude"])').evaluate((b) => getComputedStyle(b).borderLeftWidth);
  assert.equal(bord, "4px", "Style bloquant souligné par un bord.");
  await capturer(page, `sections-refus-cadre-${langue}-${largeur}`);

  // La question saisie : son marquage d'erreur tombe ; le périmètre manque encore.
  await question.fill(T.question);
  assert.equal(await question.getAttribute("aria-invalid"), null);
  assert.deepEqual(await lire(page, "cadrer-etude"), { texte: T.bloquantPerimetre, entier: true, ton: "erreur", ouverte: true });
  await section(page, "cadrer-etude").locator("[data-studio-cadre-perimetre]").fill("Recette");
  assert.equal((await lire(page, "cadrer-etude")).ton, null);

  // Valeur fausse : bloquante dès la saisie, section pliée ; l'enregistrement refusé l'ouvre et pointe la devise.
  await section(page, "cadrer-conventions").locator(":scope > summary").click();
  const devise = section(page, "cadrer-conventions").locator("[data-studio-cadre-devise]");
  await devise.fill("xt");
  await section(page, "cadrer-conventions").locator(":scope > summary").click();
  assert.deepEqual(await lire(page, "cadrer-conventions"), { texte: T.bloquantDevise, entier: true, ton: "erreur", ouverte: false });
  await ouvrirOnglet(page, T, "donnees");
  await page.getByRole("button", { name: T.enregistrer, exact: true }).click();
  await page.getByText(T.motifDevise, { exact: true }).waitFor();
  await panneau(page, "cadrer").waitFor();
  assert.equal((await lire(page, "cadrer-conventions")).ouverte, true, "Section du champ en erreur ouverte.");
  await page.waitForFunction(() => document.activeElement?.hasAttribute("data-studio-cadre-devise"));
  assert.equal(await devise.getAttribute("aria-invalid"), "true");
  assert.equal((await lire(page, "cadrer-etude")).ton, null, "Seule la section en cause est bloquante.");
  await capturer(page, `sections-refus-devise-${langue}-${largeur}`);

  // Même refus une seconde fois, section repliée et autre onglet : tout se rouvre et le champ est repointé.
  await section(page, "cadrer-conventions").locator(":scope > summary").click();
  assert.equal((await lire(page, "cadrer-conventions")).ouverte, false);
  await ouvrirOnglet(page, T, "comparer");
  await page.getByRole("button", { name: T.enregistrer, exact: true }).click();
  await panneau(page, "cadrer").waitFor();
  await page.waitForFunction(() => document.activeElement?.hasAttribute("data-studio-cadre-devise"));
  assert.equal((await lire(page, "cadrer-conventions")).ouverte, true, "Refus répété : section rouverte.");
  // Le motif du refus est lu avec le champ.
  assert.equal(await devise.getAttribute("aria-describedby"), await page.locator("[data-studio-etude-avis]").getAttribute("id"));

  assert.deepEqual(ecritures(), [], "Aucun enregistrement envoyé : les refus sont ceux de l'écran.");
}

for (const [langue, largeur] of [["fr", 1280], ["fr", 390], ["en", 390], ["en", 1280]]) {
  const locale = langue === "fr" ? "fr-CH" : "en-GB";
  const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const contexte = await navigateur.newContext({
      viewport: { width: largeur, height: 900 }, locale, timezoneId: "Europe/Zurich", serviceWorkers: "block",
      ...(largeur === 390 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
      storageState: { cookies: [], origins: [{ origin: base.origin, localStorage: [{ name: "fadi.langue", value: langue }] }] },
    });
    const page = await contexte.newPage();
    const appels = [], incidents = [];
    page.on("pageerror", (error) => incidents.push(error.message));
    try {
      await intercepter(contexte, appels);
      await verifier(page, appels, langue, largeur);
    } catch (cause) {
      if (incidents.length) console.error("Erreurs de navigateur :", incidents);
      throw cause;
    } finally {
      await contexte.close();
    }
    assert.deepEqual(incidents, [], "Aucune erreur de navigateur attendue.");
    console.log(`Studio 06 · sections pliables : pliées par défaut, résumés entiers, style bloquant, champ en erreur pointé, pliage sans requête vérifiés (${langue}, ${largeur} px).`);
  } finally {
    await navigateur.close();
  }
}
