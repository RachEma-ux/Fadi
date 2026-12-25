// Recette Studio 06 · révisions (consulter une révision passée, repartir de cette révision) sur l'interface construite,
// avec un serveur d'études simulé. La preuve du serveur réel (droits, rejeu, conflit, reprise_de) est dans
// apps/api/src/routes/analyse-economique-etudes.test.ts et analyse-economique-transmissions.test.ts (DB-3).
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { ouvrirSectionsStudio06 } from "./lib-studio06-sections.mjs";

const base = new URL(process.env.BASE_URL ?? "http://localhost:3001");
const url = "/studio/analyse-economique";
const captures = process.env.STUDIO06_CAPTURES;
const L = {
  fr: {
    ouvrir: "Ouvrir", consulter: (n) => `Consulter la révision ${n}`, repartir: "Repartir de cette révision", confirmer: "Confirmer",
    renoncer: "Renoncer", fermer: "Fermer", perimetre: "Périmètre de l’étude",
    titre: (n) => new RegExp(`^Révision ${n} du \\d{2}\\.\\d{2}\\.\\d{4} à \\d{2} h \\d{2} · lecture seule$`),
    sections: ["Cadre de l’étude", "Sources", "Scénarios et postes", "Comparaison avec la révision actuelle"],
    ecart: /^1 poste change · 0 inchangé · écart \+54\u202f000 XTS$/,
    confirmation: "La révision 3 est gardée ; une révision 4 reprendra le contenu de la révision 1.",
    modifications: "Enregistrez ou abandonnez vos modifications avant de repartir d’une révision.",
    creee: "Révision 4 créée à partir de la révision 1.", repriseDe: "reprise de la révision 1",
    creeeN: (n, r) => `Révision ${n} créée à partir de la révision ${r}.`, nonVisible: "Résultat inconnu : aucune nouvelle révision n’est visible pour l’instant, mais elle peut encore arriver. Réessayer ne la crée pas deux fois.",
    inconnu: "Le serveur n’a pas répondu : la révision a peut-être été créée. Réessayer ne la crée pas deux fois.", reessayer: "Réessayer", relire: "Relire les révisions",
    refusSource: "Une source de cette révision n’est plus disponible. Elle reste consultable ; aucune révision n’a été créée.",
  },
  en: {
    ouvrir: "Open", consulter: (n) => `View revision ${n}`, repartir: "Start again from this revision", confirmer: "Confirm",
    renoncer: "Cancel", fermer: "Close", perimetre: "Study scope",
    titre: (n) => new RegExp(`^Revision ${n} of \\d{2}\\.\\d{2}\\.\\d{4} \\d{2}:\\d{2} · read-only$`),
    sections: ["Study framework", "Sources", "Scenarios and items", "Comparison with the current revision"],
    ecart: /^1 item changes · 0 unchanged · difference \+54,000 XTS$/,
    confirmation: "Revision 3 is kept; a revision 4 will take the content of revision 1.",
    modifications: "Save or discard your changes before starting again from a revision.",
    creee: "Revision 4 created from revision 1.", repriseDe: "taken from revision 1",
    creeeN: (n, r) => `Revision ${n} created from revision ${r}.`, nonVisible: "Unknown result: no new revision is visible for now, but it may still arrive. Trying again does not create it twice.",
    inconnu: "The server did not answer: the revision may have been created. Trying again does not create it twice.", reessayer: "Retry", relire: "Reload the revisions",
    refusSource: "A source of this revision is no longer available. It can still be viewed; no revision was created.",
  },
};

async function capturer(page, nom) {
  if (!captures) return;
  await mkdir(captures, { recursive: true });
  await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); });
  await page.screenshot({ path: join(captures, `${nom}.png`), fullPage: true });
}

// Valeurs de recette (devise de test ISO XTS) : aucune n'est un prix réel.
const hyp = (valeur, unite) => ({ etat: "hypothese", valeur, unite, justification: "Valeur de recette", auteur: "recette" });
const etude = (prix, perimetre) => ({
  format: "studio06.etude-economique/1", question: "Comparer deux variantes de recette", responsable: "compte-recette-revisions", perimetre, usage: null,
  rattachement: { type: "autonome" },
  conventions: { devise: "XTS", dateReference: "2027-01-01", taxes: "hors-taxes", montants: "courants", definitionSurface: null, pas: "annee", horizon: 25 },
  sources: [], scenarios: [{ id: "A", nom: "Variante A", revision: 1, programme: null, hypotheses: [], postes: [
    { id: "p1", libelle: "Gros œuvre", categorie: "investissement", couverture: { relation: "autonome" },
      valorisation: { mode: "unitaire", quantite: hyp(1200, "m3"), prixUnitaire: hyp(prix, "XTS/m3") } },
  ] }],
});

/** Serveur d'études en mémoire : lecture de la tête et des révisions, enregistrement, reprise d'une révision. */
async function intercepter(context, appels, etat) {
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
    appels.push({ methode, pathname, corps: methode === "GET" ? null : requete.postDataJSON() });
    const json = (valeur, status = 200) => route.fulfill({ status, json: valeur });
    if (pathname === "/auth/me") return json({ id: "compte-recette-revisions", email: "studio@example.invalid", displayName: "Studio", emailVerified: true });
    if (pathname === "/notifications") return json({ seenAt: null, items: [] });
    if (pathname === "/notifications/invitations") return json({ invitations: [], emailVerified: true });
    if (pathname === "/health") return json({ ok: true });
    if (pathname === "/studio06/api/etudes/donnees-retenues" && methode === "GET") return json({ donnees: [] });
    const v = etat.versions;
    const lecture = (r) => ({
      id: "1", revision: r, tete: v.length, enregistreLe: v[r - 1].le, etude: v[r - 1].etude, sources: [], projet: null,
      revisions: v.map((x, i) => ({ revision: i + 1, enregistre_le: x.le, reprise_de: x.repriseDe ?? null })).reverse(),
    });
    if (pathname === "/studio06/api/etudes" && methode === "GET") {
      return json({ etudes: [{ id: "1", revision: v.length, question: v.at(-1).etude.question, enregistre_le: v.at(-1).le }] });
    }
    if (pathname === "/studio06/api/etudes/1" && methode === "GET" && etat.lecturePerdue) return route.abort("connectionreset");
    if (pathname === "/studio06/api/etudes/1" && methode === "GET") return json(lecture(v.length));
    const lu = /^\/studio06\/api\/etudes\/1\/versions\/(\d+)$/.exec(pathname);
    if (lu && methode === "GET") return Number(lu[1]) <= v.length ? json(lecture(Number(lu[1]))) : json({ error: "not_found" }, 404);
    const rep = /^\/studio06\/api\/etudes\/1\/versions\/(\d+)\/repartir$/.exec(pathname);
    if (rep && methode === "POST") {
      const r = Number(rep[1]);
      const corps = requete.postDataJSON();
      // Rejeu, comme le vrai serveur (requete_id) : la même demande rend la même révision, sans rien créer.
      const deja = v.findIndex((x) => x.requete === corps.requestId);
      if (deja >= 0) return v[deja].repriseDe === r && deja === corps.expectedRevision ? json({ id: "1", revision: deja + 1, repriseDe: r }) : json({ error: "revision_conflict", message: "Conflit.", revision: v.length }, 409);
      if (corps.expectedRevision !== v.length) return json({ error: "revision_conflict", message: "La révision attendue ne correspond plus.", revision: v.length }, 409);
      if (etat.refus) return json({ error: etat.refus, message: "Refus de recette.", sources: [] }, 422);
      // Réponse perdue (coupure réseau) avant ou après la création : l'écran ne sait pas ce que le serveur a fait.
      if (etat.perdre === "avant") { etat.perdre = null; return route.abort("connectionreset"); }
      const creer = () => v.push({ etude: structuredClone(v[r - 1].etude), le: "2026-12-22T10:30:00Z", repriseDe: r, requete: corps.requestId });
      // Création tardive : la réponse se perd, la révision n'arrive en base que plus tard (`etat.arriver`).
      if (etat.perdre === "tard") { etat.perdre = null; etat.arriver = creer; return route.abort("connectionreset"); }
      creer();
      if (etat.perdre === "apres") { etat.perdre = null; return route.abort("connectionreset"); }
      return json({ id: "1", revision: v.length, repriseDe: r });
    }
    return json({ error: "not_found" }, 404);
  });
}

async function verifier(page, appels, etat, langue, largeur) {
  const T = L[langue];
  const ecritures = () => appels.filter((a) => a.methode !== "GET");
  await page.goto(new URL(url, base).href);
  await page.getByRole("button", { name: T.ouvrir, exact: true }).click();
  const liste = page.locator("[data-studio-etude-revisions]");
  await liste.locator('[data-studio-revision="3"]').waitFor();
  // La révision actuelle n'a pas de bouton « Consulter » ; les révisions passées en ont un.
  assert.equal(await liste.locator('[data-studio-revision="3"] [data-studio-revision-consulter]').count(), 0);
  // « Consulter » : icône et mot sur une seule ligne, le mot jamais coupé.
  const boutons = await liste.locator("[data-studio-revision-consulter]").evaluateAll((bs) => bs.map((b) => {
    const r = document.createRange(); r.selectNodeContents(b);
    // Une ligne par groupe de boîtes dont les centres sont à moins d'une demi-hauteur de ligne : l'icône et le mot
    // d'une même ligne diffèrent d'une fraction de pixel (791,72 et 791,47), qu'un arrondi séparerait.
    const demi = (parseFloat(getComputedStyle(b).lineHeight) || parseFloat(getComputedStyle(b).fontSize) * 1.2) / 2;
    const centres = [...r.getClientRects()].filter((x) => x.width > 0).map((x) => x.top + x.height / 2).sort((a, c) => a - c);
    const lignes = centres.reduce((n, c, i) => (i === 0 || c - centres[i - 1] >= demi ? n + 1 : n), 0);
    return { lignes, deborde: b.scrollWidth > b.clientWidth + 1 };
  }));
  assert.equal(boutons.length, 2);
  for (const b of boutons) assert.ok(b.lignes === 1 && !b.deborde, `« Consulter » sur une ligne : ${JSON.stringify(b)}`);
  await page.getByRole("button", { name: T.consulter(1), exact: true }).click();

  // Révision 1 en lecture seule au-dessus des onglets : quatre sections pliées, aucun champ.
  const panneau = page.locator('[data-studio-revision-consultee="1"][data-etat="ouverte"]');
  await panneau.waitFor();
  assert.match((await panneau.locator("h2").innerText()).trim(), T.titre(1));
  const titres = (await panneau.locator(".as-section-titre").allInnerTexts()).map((t) => t.trim());
  assert.deepEqual(titres, T.sections);
  assert.equal(await panneau.locator("details[open]").count(), 0, "Sections pliées par défaut.");
  assert.equal(await panneau.locator("input, select, textarea").count(), 0, "Aucun champ dans la révision consultée.");
  const resumeComparaison = (await panneau.locator(".as-section-ligne").nth(3).innerText()).trim();
  assert.match(resumeComparaison, T.ecart);
  const coupes = await panneau.locator(".as-section-ligne").evaluateAll((ls) => ls.filter((l) => l.scrollWidth > l.clientWidth + 1).map((l) => l.textContent));
  assert.deepEqual(coupes, [], "Résumés pliés entiers.");
  const avant = await page.locator(".studio-economie-onglets").boundingBox(), haut = await panneau.boundingBox();
  assert.ok(haut.y < avant.y, "La révision consultée est au-dessus des onglets.");
  await capturer(page, `revisions-consultee-pliee-${langue}-${largeur}`);
  await panneau.locator(".as-section-pliee > summary").nth(3).click();
  await capturer(page, `revisions-comparaison-ouverte-${langue}-${largeur}`);
  assert.deepEqual(ecritures(), [], "Consulter n'écrit rien.");

  assert.ok(!((await panneau.getByRole("button", { name: T.repartir, exact: true }).getAttribute("class")) ?? "").includes("principal"), "Bouton secondaire.");
  // Modifications non enregistrées : « Repartir » refusé sans requête, avec sa phrase.
  const perimetre = page.locator("#studio-economie-panneau-cadrer").getByLabel(T.perimetre, { exact: true });
  const initial = await perimetre.inputValue();
  await perimetre.fill(`${initial} (modifié)`);
  await panneau.getByRole("button", { name: T.repartir, exact: true }).click();
  await panneau.getByRole("alert").filter({ hasText: T.modifications }).waitFor();
  assert.deepEqual(ecritures(), [], "Aucune requête avec des modifications non enregistrées.");
  await perimetre.fill(initial);

  // Confirmation en ligne, une phrase ; Renoncer ne fait rien.
  await panneau.getByRole("button", { name: T.repartir, exact: true }).click();
  const confirmation = panneau.locator("[data-studio-revision-confirmation]");
  assert.equal((await confirmation.locator("p").first().innerText()).trim(), T.confirmation);
  await capturer(page, `revisions-confirmation-${langue}-${largeur}`);
  await confirmation.getByRole("button", { name: T.renoncer, exact: true }).click();
  await panneau.getByRole("button", { name: T.repartir, exact: true }).waitFor();
  assert.deepEqual(ecritures(), [], "Renoncer n'écrit rien.");

  // Confirmer : une révision 4 reprend le contenu de la révision 1 ; la révision 3 est gardée.
  await panneau.getByRole("button", { name: T.repartir, exact: true }).click();
  await confirmation.getByRole("button", { name: T.confirmer, exact: true }).click();
  await page.locator("[data-studio-etude-avis]").filter({ hasText: T.creee }).waitFor();
  assert.equal(await page.locator("[data-studio-revision-consultee]").count(), 0, "La consultation se ferme.");
  const ecrit = ecritures();
  assert.equal(ecrit.length, 1);
  assert.equal(ecrit[0].pathname, "/studio06/api/etudes/1/versions/1/repartir");
  assert.equal(ecrit[0].corps.expectedRevision, 3);
  assert.match(ecrit[0].corps.requestId, /^[0-9a-f-]{36}$/);
  assert.equal(etat.versions.length, 4);
  assert.deepEqual(etat.versions[3].etude, etat.versions[0].etude);
  assert.equal(etat.versions[2].etude.scenarios[0].postes[0].valorisation.prixUnitaire.valeur, 465, "La révision 3 est gardée.");
  await liste.locator('[data-studio-revision="4"] [data-studio-revision-reprise-de="1"]').filter({ hasText: T.repriseDe }).waitFor();
  assert.equal(await liste.locator("[data-studio-revision-reprise-de]").count(), 1);
  await capturer(page, `revisions-reprise-creee-${langue}-${largeur}`);

  // Refus du serveur : la révision reste consultable, la phrase dit qu'aucune révision n'a été créée.
  etat.refus = "source_reference_unavailable";
  await page.getByRole("button", { name: T.consulter(2), exact: true }).click();
  const deux = page.locator('[data-studio-revision-consultee="2"][data-etat="ouverte"]');
  await deux.waitFor();
  await deux.getByRole("button", { name: T.repartir, exact: true }).click();
  await deux.locator("[data-studio-revision-confirmation]").getByRole("button", { name: T.confirmer, exact: true }).click();
  await deux.getByRole("alert").filter({ hasText: T.refusSource }).waitFor();
  assert.equal(etat.versions.length, 4, "Aucune révision créée.");
  await deux.getByRole("button", { name: T.fermer, exact: true }).click();
  await deux.waitFor({ state: "detached" });

  // Réponse perdue avant la création : l'écran relit le serveur et dit que le résultat est inconnu ; le nouvel
  // essai rejoue la même demande (même identifiant) au lieu d'en ouvrir une autre.
  etat.refus = null;
  etat.perdre = "avant";
  const confirmer = async (panneauRevision) => {
    await panneauRevision.getByRole("button", { name: T.repartir, exact: true }).click();
    await panneauRevision.locator("[data-studio-revision-confirmation]").getByRole("button", { name: T.confirmer, exact: true }).click();
  };
  await page.getByRole("button", { name: T.consulter(2), exact: true }).click();
  await deux.waitFor();
  await confirmer(deux);
  const inconnue = page.locator("[data-studio-revision-inconnue]");
  await inconnue.getByRole("alert").filter({ hasText: T.nonVisible }).waitFor();
  assert.equal(await inconnue.getAttribute("data-ton"), "avertissement");
  assert.equal(etat.versions.length, 4, "Aucune révision créée.");
  await capturer(page, `revisions-reponse-perdue-${langue}-${largeur}`);
  // « Relire les révisions » n'envoie rien ; le message reste tant que rien n'est visible.
  const envois = ecritures().length;
  await inconnue.getByRole("button", { name: T.relire, exact: true }).click();
  await inconnue.locator("[data-studio-revision-relire]:not([disabled])").waitFor();
  await inconnue.getByText(T.nonVisible, { exact: true }).waitFor();
  assert.equal(ecritures().length, envois, "Relire n'écrit rien.");
  await inconnue.getByRole("button", { name: T.reessayer, exact: true }).click();
  await page.locator("[data-studio-etude-avis]").filter({ hasText: T.creeeN(5, 2) }).waitFor();
  const essais = ecritures().filter((a) => a.pathname === "/studio06/api/etudes/1/versions/2/repartir");
  assert.equal(essais.length, 3, "Refus, réponse perdue, nouvel essai.");
  assert.equal(essais[2].corps.requestId, essais[1].corps.requestId, "Le nouvel essai rejoue la demande sans réponse.");
  assert.notEqual(essais[1].corps.requestId, essais[0].corps.requestId, "Une demande refusée n'est pas rejouée.");
  assert.equal(etat.versions.length, 5);

  // Réponse perdue après la création : l'écran relit le serveur et dit la révision créée, sans en créer une autre.
  etat.perdre = "apres";
  await page.getByRole("button", { name: T.consulter(1), exact: true }).click();
  const un = page.locator('[data-studio-revision-consultee="1"][data-etat="ouverte"]');
  await un.waitFor();
  await confirmer(un);
  await page.locator("[data-studio-etude-avis]").filter({ hasText: T.creeeN(6, 1) }).waitFor();
  assert.equal(etat.versions.length, 6, "Une seule révision créée.");
  assert.equal(await page.locator("[data-studio-revision-consultee]").count(), 0, "La consultation se ferme.");
  await liste.locator('[data-studio-revision="6"] [data-studio-revision-reprise-de="1"]').waitFor();

  // Création tardive : la révision arrive après la relecture. Réessayer la retrouve, sans en créer une seconde.
  const demandes = () => ecritures().filter((a) => a.pathname.endsWith("/repartir"));
  const reprendre = async (n, perte, lecturePerdue = false) => {
    etat.perdre = perte;
    await page.getByRole("button", { name: T.consulter(n), exact: true }).click();
    const p = page.locator(`[data-studio-revision-consultee="${n}"][data-etat="ouverte"]`);
    await p.waitFor();
    etat.lecturePerdue = lecturePerdue;
    await confirmer(p);
  };
  await reprendre(2, "tard");
  await inconnue.getByRole("alert").filter({ hasText: T.nonVisible }).waitFor();
  etat.arriver();
  assert.equal(etat.versions.length, 7, "La révision est arrivée après la relecture.");
  await inconnue.getByRole("button", { name: T.reessayer, exact: true }).click();
  await page.locator("[data-studio-etude-avis]").filter({ hasText: T.creeeN(7, 2) }).waitFor();
  assert.equal(etat.versions.length, 7, "Réessayer ne crée jamais deux révisions.");
  assert.equal(demandes().at(-1).corps.requestId, demandes().at(-2).corps.requestId);

  // Même arrivée tardive, retrouvée par « Relire les révisions », sans nouvel envoi.
  await reprendre(1, "tard");
  await inconnue.getByRole("alert").filter({ hasText: T.nonVisible }).waitFor();
  etat.arriver();
  const nb = demandes().length;
  await inconnue.getByRole("button", { name: T.relire, exact: true }).click();
  await page.locator("[data-studio-etude-avis]").filter({ hasText: T.creeeN(8, 1) }).waitFor();
  assert.equal(demandes().length, nb);
  assert.equal(etat.versions.length, 8);

  // Relecture perdue elle aussi : l'écran dit que la révision a peut-être été créée, avec les deux mêmes gestes.
  await reprendre(2, "apres", true);
  await inconnue.getByRole("alert").filter({ hasText: T.inconnu }).waitFor();
  etat.lecturePerdue = false;
  await inconnue.getByRole("button", { name: T.reessayer, exact: true }).click();
  await page.locator("[data-studio-etude-avis]").filter({ hasText: T.creeeN(9, 2) }).waitFor();
  assert.equal(etat.versions.length, 9, "Une seule révision créée.");

  // Une autre révision arrive entre-temps : la relecture montre le conflit, et la demande tardive est refusée.
  await reprendre(1, "tard");
  await inconnue.getByRole("alert").filter({ hasText: T.nonVisible }).waitFor();
  etat.versions.push({ etude: structuredClone(etat.versions[0].etude), le: "2026-12-22T11:00:00Z" });
  await inconnue.getByRole("button", { name: T.relire, exact: true }).click();
  await page.locator(".studio-economie-conflit").waitFor();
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
    // Sections pliables : ouvertes avant d'agir (lib-studio06-sections.mjs).
    await ouvrirSectionsStudio06(contexte);
    const page = await contexte.newPage();
    const appels = [], incidents = [];
    page.on("pageerror", (error) => incidents.push(error.message));
    try {
      const etat = { refus: null, perdre: null, versions: [
        { etude: etude(420, "Investissement initial"), le: "2026-12-20T09:00:00Z" },
        { etude: etude(440, "Investissement initial"), le: "2026-12-21T09:00:00Z" },
        { etude: etude(465, "Investissement initial"), le: "2026-12-22T09:00:00Z" },
      ] };
      await intercepter(contexte, appels, etat);
      await verifier(page, appels, etat, langue, largeur);
    } catch (cause) {
      if (incidents.length) console.error("Erreurs de navigateur :", incidents);
      throw cause;
    } finally {
      await contexte.close();
    }
    assert.deepEqual(incidents, [], "Aucune erreur de navigateur attendue.");
    console.log(`Studio 06 · révisions : consulter, refuser avec modifications, confirmer, repartir, refus du serveur, réponse perdue vérifiés (${langue}, ${largeur} px).`);
  } finally {
    await navigateur.close();
  }
}
