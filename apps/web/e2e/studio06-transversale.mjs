// Recette ECO-L09 (Studio 06, recette transversale) : autonomie, reprise, concurrence, révocation, affichage sans
// recalcul, poste incomplet et publier puis modifier (ECO-A18), sur l'interface construite avec un serveur d'études simulé (révisions, conflit 409,
// sources relues). La preuve du serveur réel est dans apps/api/src/routes/analyse-economique-etudes.test.ts (DB-3).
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
    enregistree: (n) => `Étude enregistrée, révision ${n}`, cadrer: "Cadrer", donnees: "Données", analyser: "Analyser", comparer: "Comparer",
    revision: "Enregistrer une révision", ouvrir: "Ouvrir", retirer: "Retirer",
    conflit: "Une révision plus récente a été enregistrée entre-temps ; la vôtre ne l’est pas. Choisissez la version à garder.", reprendre: "Reprendre l’autre version",
    indisponible: "Source devenue indisponible : version retirée. Retirez-la pour enregistrer une révision.",
    refus: "Enregistrement refusé : une source n’est pas disponible. Retirez-la pour enregistrer une révision.",
    aucuneSource: "Aucune source retenue pour cette étude.",
    partiel: "Total partiel : 2 postes valorisés sur 3. Non évalué : « Aléas » (Montant manquant : chiffrage attendu).",
    publier: "Publier", publierRapport: "Publier le rapport", conclusion: "Conclusion de l’auteur (facultatif)", limite: "Limite d’usage",
    revisionN: (n) => `Révision ${n}`, aJour: "À jour", posterieure: "Révision postérieure", modifies: "Scénarios modifiés depuis :",
    retour: "Revenir aux publications", autonome: "Étude autonome.",
  },
  en: {
    enregistree: (n) => `Saved study, revision ${n}`, cadrer: "Scope", donnees: "Data", analyser: "Analyse", comparer: "Compare",
    revision: "Save a revision", ouvrir: "Open", retirer: "Remove",
    conflit: "A newer revision was saved in the meantime; yours was not. Choose which version to keep.", reprendre: "Take the other version",
    indisponible: "Source no longer available: version withdrawn. Remove it to save a revision.",
    refus: "Save refused: a source is not available. Remove it to save a revision.",
    aucuneSource: "No source selected for this study.",
    partiel: "Partial total: 2 valued items out of 3. Not evaluated: “Aléas” (Amount missing: chiffrage attendu).",
    publier: "Publish", publierRapport: "Publish the report", conclusion: "Author’s conclusion (optional)", limite: "Limit of use",
    revisionN: (n) => `Revision ${n}`, aJour: "Up to date", posterieure: "Later revision", modifies: "Scenarios changed since:",
    retour: "Back to publications", autonome: "Standalone study.",
  },
};

async function capturer(page, nom) {
  if (!captures) return;
  await mkdir(captures, { recursive: true });
  // Sans focus et en haut de page : un élément fixe (lien d'évitement) se dessinerait sinon au décalage du défilement.
  await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); window.scrollTo(0, 0); });
  await page.screenshot({ path: join(captures, `${nom}.png`), fullPage: true });
}

// Étude de recette déjà enregistrée : valeurs fictives saisies par un utilisateur, devise de test ISO « XTS ».
const hyp = (valeur, unite, justification) => ({ etat: "hypothese", valeur, unite, justification, auteur: "compte-recette-eco-l09" });
const postes = (avecAleas) => [
  { id: "p1", libelle: "Travaux", categorie: "investissement", couverture: { relation: "autonome" }, echeancier: [{ periode: 0, part: 1 }],
    valorisation: { mode: "unitaire", quantite: hyp(1200, "m2", "Surface de recette"), prixUnitaire: hyp(2000, "XTS/m2", "Ratio de recette") } },
  { id: "p2", libelle: "Ventes", categorie: "recette", couverture: { relation: "autonome" }, echeancier: [{ periode: 1, part: 1 }],
    valorisation: { mode: "forfait", montant: hyp(2700000, "XTS", "Prix de vente de recette") } },
  ...(avecAleas ? [{ id: "p3", libelle: "Aléas", categorie: "investissement", couverture: { relation: "autonome" },
    valorisation: { mode: "forfait", montant: { etat: "manquante", motif: "chiffrage attendu" } } }] : []),
];
const ETUDE = {
  format: "studio06.etude-economique/1", question: "Comparer deux variantes du programme de recette", responsable: "compte-recette-eco-l09",
  perimetre: "Investissement et ventes, hors foncier", usage: null, rattachement: { type: "autonome" },
  conventions: { devise: "XTS", dateReference: "2026-12-20", taxes: "hors-taxes", montants: "courants", definitionSurface: null, pas: "annee", horizon: 2 },
  sources: [{ id: "v-a", revision: "e-a", titre: "Source de recette A" }],
  scenarios: [
    { id: "A", nom: "Variante avec aléas", revision: 3, programme: null, postes: postes(true), hypotheses: [],
      actualisation: { tauxPourcent: 5, justification: "Taux de recette", auteur: "compte-recette-eco-l09" } },
    { id: "B", nom: "Variante sans aléas", revision: 2, programme: null, postes: postes(false), hypotheses: [],
      actualisation: { tauxPourcent: 5, justification: "Taux de recette", auteur: "compte-recette-eco-l09" } },
  ],
  sensibilites: [{ scenario: "B", poste: "p1", valeur: "prixUnitaire", unite: "XTS/m2", basse: 1900, haute: 2100, justification: "Plage de recette", auteur: "compte-recette-eco-l09" }],
};

const SOURCE = { titre: "Source de recette A", fournisseur: "Producteur de recette", version: "Édition de recette 1", periode: "Période de recette",
  licence: "Licence de recette", attribution: "Attribution de recette", droits: { consultation: "autorise", stockage: "autorise", calcul: "autorise", export: "refuse" } };

/**
 * Situation d'une publication face à la tête de l'étude (ECO-A18), comme le serveur : à jour tant qu'aucune révision
 * ne suit ; sinon scénarios modifiés ou retirés depuis la révision publiée.
 */
function situation(etat, p) {
  if (p.revision === etat.versions.length) return { etat: "a-jour" };
  const publies = etat.versions[p.revision - 1].etude.scenarios, tete = etat.versions.at(-1).etude.scenarios;
  return { etat: "revision-posterieure",
    scenariosModifies: publies.filter((s) => { const t = tete.find((x) => x.id === s.id); return t && JSON.stringify(t) !== JSON.stringify(s); }).map((s) => s.id),
    scenariosRetires: publies.filter((s) => !tete.some((x) => x.id === s.id)).map((s) => s.id) };
}

/** Serveur d'études en mémoire, partagé par les onglets du contexte : révisions, conflit 409, source retirée en 422, publications figées. */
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
    appels.push({ methode, pathname });
    const json = (valeur, status = 200) => route.fulfill({ status, json: valeur });
    if (pathname === "/auth/me") return json({ id: "compte-recette-eco-l09", email: "studio@example.invalid", displayName: "Studio", emailVerified: true });
    if (pathname === "/notifications") return json({ seenAt: null, items: [] });
    if (pathname === "/notifications/invitations") return json({ invitations: [], emailVerified: true });
    if (pathname === "/health") return json({ ok: true });
    if (pathname === "/studio06/api/etudes/donnees-retenues" && methode === "GET") {
      return json({ donnees: [{ cle: "k-a", ...SOURCE, etat: etat.retiree ? "indisponible" : "consultable", motif: etat.retiree ? "version_retiree" : null,
        source: etat.retiree ? null : { id: "v-a", revision: "e-a" }, ...(etat.retiree ? { licence: null, attribution: null, droits: null } : {}) }] });
    }
    if (pathname === "/studio06/api/etudes" && methode === "GET") {
      return json({ etudes: [{ id: "1", revision: etat.versions.length, question: etat.versions.at(-1).etude.question, enregistre_le: etat.versions.at(-1).le }] });
    }
    if (pathname === "/studio06/api/etudes/1" && methode === "GET") {
      const v = etat.versions.at(-1);
      return json({ id: "1", revision: etat.versions.length, tete: etat.versions.length, enregistreLe: v.le, etude: v.etude,
        revisions: etat.versions.map((x, i) => ({ revision: i + 1, enregistre_le: x.le })).reverse(),
        sources: v.etude.sources.map((s) => ({ id: s.id, revision: s.revision, ...SOURCE, disponible: !etat.retiree, motif: etat.retiree ? "version_retiree" : null, usage: null })) });
    }
    if (pathname === "/studio06/api/etudes/1" && methode === "PUT") {
      const corps = requete.postDataJSON();
      if (corps.expectedRevision !== etat.versions.length) return json({ error: "revision_conflict", message: "La révision attendue ne correspond plus.", revision: etat.versions.length }, 409);
      if (etat.retiree && corps.etude.sources.some((s) => s.id === "v-a")) {
        return json({ error: "source_reference_unavailable", message: "Une source de l’étude n’est pas disponible pour l’enregistrement.",
          sources: [{ id: "v-a", motif: "version_retiree", usage: null }] }, 422);
      }
      etat.versions.push({ etude: { ...corps.etude, responsable: "compte-recette-eco-l09" }, le: `2026-12-21T1${etat.versions.length}:00:00Z` });
      etat.ecrits.push(corps.etude);
      return json({ id: "1", revision: etat.versions.length });
    }
    if (pathname === "/studio06/api/etudes/1/publications" && methode === "GET") {
      return json({ publications: etat.publications.map((p) => ({ id: p.id, revision: p.revision, empreinte: p.empreinte, scenarios: p.corps.scenarios,
        publieLe: "2026-12-21T15:00:00Z", situation: situation(etat, p) })).reverse() });
    }
    if (pathname === "/studio06/api/etudes/1/publications" && methode === "POST") {
      const corps = requete.postDataJSON();
      const p = { id: String(etat.publications.length + 1), revision: corps.revision, corps, empreinte: `empreinte-recette-${etat.publications.length + 1}` };
      etat.publications.push(p);
      etat.publiees.push(structuredClone(p));
      return json({ id: p.id, revision: p.revision, empreinte: p.empreinte }, 201);
    }
    const pub = /^\/studio06\/api\/etudes\/1\/publications\/(\d+)(\/transmissions)?$/.exec(pathname);
    if (pub && methode === "GET") {
      const p = etat.publications.find((x) => x.id === pub[1]);
      if (!p) return json({ error: "not_found" }, 404);
      if (pub[2]) return json({ projet: null, transmissions: [] });
      return json({ id: p.id, publieLe: "2026-12-21T15:00:00Z", situation: situation(etat, p), sources: [],
        publication: { etudeRevision: p.revision, rapport: { question: etat.versions[p.revision - 1].etude.question, conclusion: p.corps.conclusion, limites: p.corps.limites } } });
    }
    return json({ error: "not_found" }, 404);
  });
}

const espaces = (t) => t.replace(/\s+/g, " ").trim();

/** Résultat affiché du scénario courant : totaux, couverture, total partiel, VAN et TRI. */
async function resultat(page) {
  const analyser = page.locator("#studio-economie-panneau-analyser");
  const lire = async (sel) => ((await analyser.locator(sel).count()) ? espaces(await analyser.locator(sel).first().innerText()) : null);
  return {
    investissement: await lire('[data-studio-total="investissement"] strong'), recette: await lire('[data-studio-total="recette"] strong'),
    couverture: await lire("[data-studio-couverture] strong"), partiel: await lire("[data-studio-total-partiel]"),
    van: await lire("[data-studio-flux-van]"), tri: await lire("[data-studio-flux-tri]"),
  };
}

async function ouvrir(page, T) {
  await page.getByRole("tab", { name: T.cadrer, exact: true }).click();
  await page.getByRole("button", { name: T.ouvrir, exact: true }).click();
}

async function verifier(contexte, page, appels, etat, langue) {
  const T = L[langue];
  const ecritures = () => appels.filter((a) => a.methode !== "GET");

  // Autonomie (ECO-A01) : Studio 06 s'ouvre sans projet ni site ; l'étude autonome se rouvre et s'enregistre.
  await page.goto(new URL(url, base).href);
  await ouvrir(page, T);
  await page.getByText(T.enregistree(1), { exact: true }).waitFor();
  await page.getByRole("tab", { name: T.analyser, exact: true }).click();
  const analyser = page.locator("#studio-economie-panneau-analyser");
  await analyser.locator('[data-studio-poste="p1"][data-etat="valorise"]').waitFor();

  // Poste incomplet (ECO-A22) : total partiel et couverture affichés, le calcul des autres postes aboutit.
  assert.equal(espaces(await analyser.locator("[data-studio-total-partiel]").innerText()), T.partiel);
  assert.equal(espaces(await analyser.locator("[data-studio-couverture] strong").innerText()), "2 / 3");
  await capturer(page, `eco-l09-incomplet-${langue}-${page.viewportSize().width}`);

  // Affichage sans recalcul (ECO-A13) : onglets, scénario et largeur changent, le résultat reste le même, sans écriture.
  const avant = await resultat(page);
  assert.match(avant.investissement, /^2.400.000 XTS$/);
  assert.match(avant.recette, /^2.700.000 XTS$/);
  assert.ok(avant.van && avant.tri, "VAN et TRI affichés (évalués ou non, avec leur motif).");
  const largeur = page.viewportSize().width;
  await page.getByRole("tab", { name: T.comparer, exact: true }).click();
  await page.getByRole("tab", { name: T.donnees, exact: true }).click();
  await page.getByRole("tab", { name: T.analyser, exact: true }).click();
  await analyser.getByRole("tab", { name: "B", exact: true }).click();
  await analyser.locator('[data-studio-poste="p2"]').waitFor();
  const resultatB = await resultat(page);
  await analyser.getByRole("tab", { name: "A", exact: true }).click();
  await page.setViewportSize({ width: largeur === 1280 ? 390 : 1280, height: 900 });
  await page.setViewportSize({ width: largeur, height: 900 });
  assert.deepEqual(await resultat(page), avant);
  assert.deepEqual(ecritures(), [], "Aucune écriture pour un changement d'affichage.");

  await page.getByRole("button", { name: T.revision, exact: true }).click();
  await page.getByText(T.enregistree(2), { exact: true }).waitFor();
  const premier = etat.ecrits.at(-1);
  assert.deepEqual(premier.rattachement, { type: "autonome" });
  assert.deepEqual({ ...premier, responsable: ETUDE.responsable }, ETUDE, "Le document réenregistré est celui qui a été ouvert.");
  assert.deepEqual(ecritures().map((a) => `${a.methode} ${a.pathname}`), ["PUT /studio06/api/etudes/1"]);
  assert.deepEqual(appels.filter((a) => /^\/(?:projects|sites|sandbox\/planches)(?:\/|$)/.test(a.pathname)), [], "Aucun projet, site ni planche n'est lu.");

  // Reprise (ECO-A03, A15) : rechargement, réouverture, même résultat et même document réenregistré.
  await page.reload();
  await ouvrir(page, T);
  await page.getByText(T.enregistree(2), { exact: true }).waitFor();
  await page.getByRole("tab", { name: T.analyser, exact: true }).click();
  await analyser.locator('[data-studio-poste="p1"][data-etat="valorise"]').waitFor();
  assert.deepEqual(await resultat(page), avant);
  await analyser.getByRole("tab", { name: "B", exact: true }).click();
  assert.deepEqual(await resultat(page), resultatB);
  await analyser.getByRole("tab", { name: "A", exact: true }).click();
  await page.getByRole("button", { name: T.revision, exact: true }).click();
  await page.getByText(T.enregistree(3), { exact: true }).waitFor();
  assert.deepEqual(etat.ecrits.at(-1), premier);

  // Concurrence (ECO-A14) : un second onglet enregistre ; le premier reçoit le conflit et n'écrase rien.
  const second = await contexte.newPage();
  await second.goto(new URL(url, base).href);
  await ouvrir(second, T);
  await second.getByText(T.enregistree(3), { exact: true }).waitFor();
  await second.getByRole("tab", { name: T.analyser, exact: true }).click();
  await second.locator("#studio-economie-panneau-analyser [data-studio-scenario-nom]").fill("Variante modifiée ailleurs");
  await second.getByRole("button", { name: T.revision, exact: true }).click();
  await second.getByText(T.enregistree(4), { exact: true }).waitFor();
  await analyser.locator("[data-studio-scenario-nom]").fill("Variante modifiée ici");
  await page.getByRole("button", { name: T.revision, exact: true }).click();
  await page.getByRole("alert").filter({ hasText: T.conflit }).waitFor();
  assert.equal(etat.versions.length, 4);
  assert.equal(etat.versions.at(-1).etude.scenarios[0].nom, "Variante modifiée ailleurs");
  await capturer(page, `eco-l09-conflit-${langue}-${page.viewportSize().width}`);
  await second.close();
  await ouvrir(page, T);
  // Conflit sans choix : l'écran demande avant d'abandonner la saisie.
  await page.locator("dialog.confirm-dialog [data-alternative]").click();
  await page.getByText(T.enregistree(4), { exact: true }).waitFor();
  await page.getByRole("tab", { name: T.analyser, exact: true }).click();
  assert.equal(await analyser.locator("[data-studio-scenario-nom]").inputValue(), "Variante modifiée ailleurs");

  // Révocation (ECO-A17) : la version de la source est retirée ; relue indisponible, enregistrement refusé, puis retrait.
  etat.retiree = true;
  await ouvrir(page, T);
  await page.getByRole("tab", { name: T.donnees, exact: true }).click();
  const donnees = page.locator("#studio-economie-panneau-donnees");
  await donnees.getByRole("alert").filter({ hasText: T.indisponible }).waitFor();
  assert.equal(await donnees.locator('[data-studio-etude-source="v-a"]').getAttribute("data-disponible"), "non");
  await page.getByRole("button", { name: T.revision, exact: true }).click();
  await page.getByRole("alert").filter({ hasText: T.refus }).waitFor();
  assert.equal(etat.versions.length, 4);
  await capturer(page, `eco-l09-revocation-${langue}-${page.viewportSize().width}`);
  await donnees.getByRole("button", { name: T.retirer, exact: true }).click();
  await donnees.getByText(T.aucuneSource, { exact: true }).waitFor();
  await page.getByRole("button", { name: T.revision, exact: true }).click();
  await page.getByText(T.enregistree(5), { exact: true }).waitFor();
  assert.deepEqual(etat.ecrits.at(-1).sources, []);

  // Publier puis modifier (ECO-A18) : la publication fige la révision 5 ; la révision 6 ne la change pas, elle est
  // signalée « Révision postérieure » avec le scénario modifié, et se publie à son tour comme une publication distincte.
  await page.getByRole("tab", { name: T.publier, exact: true }).click();
  const publier = page.locator("#studio-economie-panneau-publier");
  const formulaire = publier.locator("[data-studio-publier-formulaire]");
  assert.equal(espaces(await formulaire.locator("[data-studio-publier-revision]").innerText()), T.revisionN(5));
  await formulaire.getByLabel(T.conclusion, { exact: true }).fill("Conclusion de recette sur la révision 5");
  await formulaire.getByLabel(T.limite, { exact: true }).fill("Limite de recette : ordre de grandeur seulement");
  await formulaire.getByRole("button", { name: T.publierRapport, exact: true }).click();
  const p1 = publier.locator('[data-studio-publication="1"]');
  await p1.locator('[data-studio-publication-situation="a-jour"]').waitFor();
  assert.equal(espaces(await p1.locator("[data-studio-publication-situation]").innerText()), T.aJour);
  assert.ok(espaces(await p1.innerText()).includes(T.revisionN(5)));
  await page.getByRole("tab", { name: T.analyser, exact: true }).click();
  await analyser.locator("[data-studio-scenario-nom]").fill("Variante révisée après publication");
  await page.getByRole("button", { name: T.revision, exact: true }).click();
  await page.getByText(T.enregistree(6), { exact: true }).waitFor();
  await page.getByRole("tab", { name: T.publier, exact: true }).click();
  await p1.locator('[data-studio-publication-situation="revision-posterieure"]').waitFor();
  const ligne = espaces(await p1.innerText());
  assert.equal(espaces(await p1.locator("[data-studio-publication-situation]").innerText()), T.posterieure);
  assert.ok(ligne.includes(T.revisionN(5)), "La publication garde la révision publiée.");
  assert.ok(ligne.includes(`${T.modifies} Variante révisée après publication`), "Le scénario modifié depuis est nommé.");
  assert.equal(espaces(await formulaire.locator("[data-studio-publier-revision]").innerText()), T.revisionN(6));
  await capturer(page, `eco-l09-publier-modifier-${langue}-${page.viewportSize().width}`);
  await p1.locator('[data-studio-publication-ouvrir="1"]').click();
  const detail = publier.locator('[data-studio-publication-detail="1"]');
  await detail.waitFor();
  assert.ok(espaces(await detail.locator(".studio-economie-motif").first().innerText()).startsWith(T.revisionN(5)));
  await detail.locator('[data-studio-publication-situation="revision-posterieure"]').waitFor();
  await detail.locator("[data-studio-transmettre-autonome]").getByText(T.autonome, { exact: true }).waitFor();
  await detail.getByRole("button", { name: T.retour, exact: true }).click();
  await formulaire.getByRole("button", { name: T.publierRapport, exact: true }).click();
  const p2 = publier.locator('[data-studio-publication="2"]');
  await p2.locator('[data-studio-publication-situation="a-jour"]').waitFor();
  assert.ok(espaces(await p2.innerText()).includes(T.revisionN(6)));
  assert.equal(await p1.getAttribute("data-studio-publication"), "1");
  assert.ok(espaces(await p1.innerText()).includes(T.revisionN(5)));
  assert.deepEqual(etat.publications.map((p) => p.revision), [5, 6], "Deux publications distinctes, une par révision.");
  assert.deepEqual(etat.publications, etat.publiees, "Aucune publication n'est réécrite.");
  assert.deepEqual(etat.publiees[0].corps.limites, ["Limite de recette : ordre de grandeur seulement"]);
  assert.deepEqual(appels.filter((a) => a.methode !== "GET" && /\/publications/.test(a.pathname)).map((a) => `${a.methode} ${a.pathname}`),
    ["POST /studio06/api/etudes/1/publications", "POST /studio06/api/etudes/1/publications"], "Aucune autre écriture de publication.");
  // Aucune réponse de l'API Studio 06 n'est gardée par le service worker : le préfixe passe en réseau seul.
  const sw = await (await fetch(new URL("/sw.js", base))).text();
  assert.match(sw, /studio06\\\/api/);
}

// Le service worker est servi à part, sans les routes simulées : il est lu tel que construit.
for (const [langue, width] of [["fr", 1280], ["en", 390]]) {
  const locale = langue === "fr" ? "fr-CH" : "en-GB";
  const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const contexte = await navigateur.newContext({
      viewport: { width, height: 900 }, locale, timezoneId: "Europe/Zurich", serviceWorkers: "block",
      storageState: { cookies: [], origins: [{ origin: base.origin, localStorage: [{ name: "fadi.langue", value: langue }] }] },
    });
    // Sections pliables : ouvertes avant d'agir (lib-studio06-sections.mjs).
    await ouvrirSectionsStudio06(contexte);
    const page = await contexte.newPage();
    const appels = [], incidents = [];
    page.on("pageerror", (error) => incidents.push(error.message));
    try {
      const etat = { versions: [{ etude: ETUDE, le: "2026-12-21T09:00:00Z" }], ecrits: [], retiree: false, publications: [], publiees: [] };
      await intercepter(contexte, appels, etat);
      await verifier(contexte, page, appels, etat, langue);
    } catch (cause) {
      if (incidents.length) console.error("Erreurs de navigateur :", incidents);
      throw cause;
    } finally {
      await contexte.close();
    }
    assert.deepEqual(incidents, [], "Aucune erreur de navigateur attendue.");
    console.log(`Studio 06, recette transversale (autonomie, reprise, concurrence, révocation, publier puis modifier, affichage, poste incomplet) vérifiée (${langue}, ${width} px).`);
  } finally {
    await navigateur.close();
  }
}
