// Recette Studio 06 · saisie gardée pendant l'enregistrement, sur l'interface construite, avec un serveur d'études
// simulé qui retient sa réponse : ce qui est tapé pendant l'envoi (cadre, sources, postes, reprise d'une révision)
// reste à l'écran, l'avis dit que ces changements ne sont pas encore enregistrés, et l'enregistrement suivant les envoie.
// Le mécanisme partagé lui-même est éprouvé par apps/web/src/lib/saisie-gardee.test.ts et use-saisie-gardee.test.ts.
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
    ouvrir: "Ouvrir", revision: "Enregistrer une révision", perimetre: "Périmètre de l’étude", donnees: "Données", analyser: "Analyser",
    cadrer: "Cadrer", retirer: "Retirer", ajouterPoste: "Ajouter un poste", libelle: "Libellé", categorie: "Catégorie",
    mode: "Mode de valorisation", montant: "Montant", etat: "État", motif: "Motif", appliquer: "Appliquer au poste",
    consulter: (n) => `Consulter la révision ${n}`, repartir: "Repartir de cette révision", confirmer: "Confirmer",
    enregistre: "Étude enregistrée.",
    changements: "Étude enregistrée. Des changements faits pendant l’enregistrement ne sont pas encore enregistrés.",
    reprise: (n, r) => `Révision ${n} créée à partir de la révision ${r}. Des changements faits pendant la reprise ne sont pas encore enregistrés.`,
    echec: "Enregistrement impossible. Votre saisie est gardée.",
    rattacher: "Rattacher à un projet",
  },
  en: {
    ouvrir: "Open", revision: "Save a revision", perimetre: "Study scope", donnees: "Data", analyser: "Analyse",
    cadrer: "Scope", retirer: "Remove", ajouterPoste: "Add an item", libelle: "Label", categorie: "Category",
    mode: "Valuation mode", montant: "Amount", etat: "Status", motif: "Reason", appliquer: "Apply to item",
    consulter: (n) => `View revision ${n}`, repartir: "Start again from this revision", confirmer: "Confirm",
    enregistre: "Study saved.",
    changements: "Study saved. Changes made while saving are not saved yet.",
    reprise: (n, r) => `Revision ${n} created from revision ${r}. Changes made while starting again are not saved yet.`,
    echec: "Saving not possible. Your input is kept.",
    rattacher: "Attach to a project",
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
const DROITS = { consultation: "autorise", stockage: "autorise", calcul: "autorise", export: "refuse" };
const RETENUES = [
  { cle: "k-a", titre: "Source de recette A", fournisseur: "Producteur de recette", version: "Édition de recette 1", periode: "Période de recette",
    licence: "Licence de recette", attribution: "Attribution de recette", droits: DROITS, etat: "consultable", motif: null, source: { id: "v-a", revision: "e-a" } },
];
const etude = (perimetre) => ({
  format: "studio06.etude-economique/1", question: "Comparer deux variantes de recette", responsable: "compte-recette-saisie", perimetre, usage: null,
  rattachement: { type: "autonome" },
  conventions: { devise: "XTS", dateReference: "2027-01-01", taxes: "hors-taxes", montants: "courants", definitionSurface: null, pas: "annee", horizon: 25 },
  sources: [{ id: "v-a", revision: "e-a", titre: "Source de recette A" }],
  scenarios: [{ id: "A", nom: "Variante A", revision: 1, programme: null, hypotheses: [], postes: [
    { id: "p1", libelle: "Gros œuvre", categorie: "investissement", couverture: { relation: "autonome" },
      valorisation: { mode: "unitaire", quantite: hyp(1200, "m3"), prixUnitaire: hyp(420, "XTS/m3") } },
  ] }],
});
const sourceLue = (s) => {
  const r = RETENUES.find((x) => x.source?.id === s.id);
  return { id: s.id, revision: s.revision, titre: r?.titre ?? null, fournisseur: r?.fournisseur ?? null, version: r?.version ?? null,
    periode: r?.periode ?? null, licence: r?.licence ?? null, attribution: r?.attribution ?? null, droits: r?.droits ?? null,
    disponible: true, motif: null, usage: null };
};

/**
 * Serveur d'études en mémoire. Quand `etat.retenir` est vrai, l'écriture suivante attend `etat.liberer()` avant de
 * répondre : c'est la réponse lente pendant laquelle la personne continue de saisir.
 */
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
    if (pathname === "/auth/me") return json({ id: "compte-recette-saisie", email: "studio@example.invalid", displayName: "Studio", emailVerified: true });
    if (pathname === "/notifications") return json({ seenAt: null, items: [] });
    if (pathname === "/notifications/invitations") return json({ invitations: [], emailVerified: true });
    if (pathname === "/health") return json({ ok: true });
    if (pathname === "/studio06/api/etudes/donnees-retenues" && methode === "GET") return json({ donnees: RETENUES });
    const v = etat.versions;
    const lecture = (r) => ({
      id: "1", revision: r, tete: v.length, enregistreLe: v[r - 1].le, etude: v[r - 1].etude, sources: v[r - 1].etude.sources.map(sourceLue), projet: null,
      revisions: v.map((x, i) => ({ revision: i + 1, enregistre_le: x.le, reprise_de: x.repriseDe ?? null })).reverse(),
    });
    if (pathname === "/studio06/api/etudes" && methode === "GET") {
      return json({ etudes: [{ id: "1", revision: v.length, question: v.at(-1).etude.question, enregistre_le: v.at(-1).le }] });
    }
    if (pathname === "/studio06/api/etudes/1" && methode === "GET") return json(lecture(v.length));
    const lu = /^\/studio06\/api\/etudes\/1\/versions\/(\d+)$/.exec(pathname);
    if (lu && methode === "GET") return Number(lu[1]) <= v.length ? json(lecture(Number(lu[1]))) : json({ error: "not_found" }, 404);
    if (methode !== "GET" && etat.retenir) {
      etat.retenir = false;
      await new Promise((liberer) => { etat.liberer = liberer; });
    }
    if (pathname === "/studio06/api/etudes/1" && methode === "PUT") {
      const corps = requete.postDataJSON();
      if (etat.echouer) { etat.echouer = false; return json({ error: "internal" }, 500); }
      if (corps.expectedRevision !== v.length) return json({ error: "revision_conflict", message: "La révision attendue ne correspond plus.", revision: v.length }, 409);
      v.push({ etude: { ...corps.etude, responsable: "compte-recette-saisie" }, le: "2026-12-22T11:00:00Z" });
      return json({ id: "1", revision: v.length });
    }
    const rep = /^\/studio06\/api\/etudes\/1\/versions\/(\d+)\/repartir$/.exec(pathname);
    if (rep && methode === "POST") {
      const r = Number(rep[1]);
      const corps = requete.postDataJSON();
      if (corps.expectedRevision !== v.length) return json({ error: "revision_conflict", message: "La révision attendue ne correspond plus.", revision: v.length }, 409);
      v.push({ etude: structuredClone(v[r - 1].etude), le: "2026-12-22T11:30:00Z", repriseDe: r });
      return json({ id: "1", revision: v.length, repriseDe: r });
    }
    return json({ error: "not_found" }, 404);
  });
}

/** Attend que l'écriture retenue soit arrivée au serveur, sans la libérer. */
async function attendreRetenue(etat) {
  for (let i = 0; i < 500 && !etat.liberer; i += 1) await new Promise((r) => setTimeout(r, 20));
  assert.ok(etat.liberer, "L'écriture retenue est arrivée au serveur.");
}
function liberer(etat) {
  const l = etat.liberer;
  etat.liberer = null;
  l();
}

async function verifier(page, appels, etat, langue, largeur) {
  const T = L[langue];
  const ecritures = () => appels.filter((a) => a.methode !== "GET");
  const avis = page.locator("[data-studio-etude-avis]");
  const enregistrer = page.getByRole("button", { name: T.revision, exact: true });
  const cadrer = page.locator("#studio-economie-panneau-cadrer");
  const perimetre = cadrer.getByLabel(T.perimetre, { exact: true });
  await page.goto(new URL(url, base).href);
  await page.getByRole("button", { name: T.ouvrir, exact: true }).click();
  await page.locator('[data-studio-revision="1"]').waitFor();
  assert.equal(await perimetre.inputValue(), "Hors foncier");

  // Bouton « Rattacher à un projet » : icône centrée sur le mot et séparée de lui.
  const bouton = cadrer.getByRole("button", { name: T.rattacher, exact: true });
  const alignement = await bouton.evaluate((b) => {
    const icone = b.querySelector("svg").getBoundingClientRect();
    const r = document.createRange();
    const texte = [...b.childNodes].find((n) => n.nodeType === Node.TEXT_NODE);
    r.selectNodeContents(texte);
    const mot = r.getBoundingClientRect();
    return { ecart: mot.left - icone.right, decalage: Math.abs((icone.top + icone.height / 2) - (mot.top + mot.height / 2)) };
  });
  assert.ok(alignement.ecart >= 4, `Icône séparée du mot : ${JSON.stringify(alignement)}`);
  assert.ok(alignement.decalage <= 1.5, `Icône centrée sur le mot : ${JSON.stringify(alignement)}`);
  await capturer(page, `saisie-rattacher-${langue}-${largeur}`);

  // Cadre : la saisie faite pendant l'enregistrement reste ; l'avis le dit ; l'enregistrement suivant l'envoie.
  await perimetre.fill("Hors foncier, avec exploitation");
  etat.retenir = true;
  await enregistrer.click();
  await attendreRetenue(etat);
  assert.equal(await enregistrer.isDisabled(), true, "Un seul enregistrement à la fois.");
  await perimetre.fill("Hors foncier, avec exploitation et entretien");
  liberer(etat);
  await avis.filter({ hasText: T.changements }).waitFor();
  assert.equal(await perimetre.inputValue(), "Hors foncier, avec exploitation et entretien", "La saisie faite pendant l'envoi reste.");
  assert.equal(ecritures().at(-1).corps.etude.perimetre, "Hors foncier, avec exploitation", "L'envoi part avec la saisie du clic.");
  assert.equal(etat.versions.length, 2);
  await capturer(page, `saisie-cadre-${langue}-${largeur}`);
  await enregistrer.click();
  await avis.filter({ hasText: new RegExp(`^${T.enregistre.replace(".", "\\.")}$`) }).waitFor();
  assert.equal(ecritures().at(-1).corps.etude.perimetre, "Hors foncier, avec exploitation et entretien");
  assert.equal(etat.versions.length, 3);

  // Sources : une source retirée pendant l'enregistrement reste retirée.
  await page.getByRole("tab", { name: T.donnees, exact: true }).click();
  const donnees = page.locator("#studio-economie-panneau-donnees");
  await donnees.locator('[data-studio-etude-source="v-a"]').waitFor();
  await page.getByRole("tab", { name: T.cadrer, exact: true }).click();
  await perimetre.fill("Hors foncier, sources revues");
  await page.getByRole("tab", { name: T.donnees, exact: true }).click();
  etat.retenir = true;
  await enregistrer.click();
  await attendreRetenue(etat);
  await donnees.getByRole("button", { name: T.retirer, exact: true }).click();
  liberer(etat);
  await avis.filter({ hasText: T.changements }).waitFor();
  assert.equal(await donnees.locator('[data-studio-etude-source="v-a"]').count(), 0, "La source retirée pendant l'envoi reste retirée.");
  assert.deepEqual(ecritures().at(-1).corps.etude.sources, [{ id: "v-a", revision: "e-a", titre: "Source de recette A" }]);
  await enregistrer.click();
  await avis.filter({ hasText: new RegExp(`^${T.enregistre.replace(".", "\\.")}$`) }).waitFor();
  assert.deepEqual(ecritures().at(-1).corps.etude.sources, []);

  // Postes : un poste ajouté pendant l'enregistrement reste.
  await page.getByRole("tab", { name: T.analyser, exact: true }).click();
  const analyser = page.locator("#studio-economie-panneau-analyser");
  const groupe = (nom) => analyser.getByRole("group", { name: nom, exact: true });
  await page.getByRole("tab", { name: T.cadrer, exact: true }).click();
  await perimetre.fill("Hors foncier, postes revus");
  await page.getByRole("tab", { name: T.analyser, exact: true }).click();
  etat.retenir = true;
  await enregistrer.click();
  await attendreRetenue(etat);
  await analyser.getByRole("button", { name: T.ajouterPoste, exact: true }).click();
  await analyser.getByLabel(T.libelle, { exact: true }).fill("Honoraires");
  await analyser.getByLabel(T.categorie, { exact: true }).selectOption("investissement");
  await analyser.getByLabel(T.mode, { exact: true }).selectOption("forfait");
  await groupe(T.montant).getByLabel(T.etat, { exact: true }).selectOption("manquante");
  await groupe(T.montant).getByLabel(T.motif, { exact: true }).fill("devis non reçu");
  await analyser.getByRole("button", { name: T.appliquer, exact: true }).click();
  liberer(etat);
  await avis.filter({ hasText: T.changements }).waitFor();
  assert.equal(await analyser.locator('[data-studio-poste="p2"]').count(), 1, "Le poste ajouté pendant l'envoi reste.");
  assert.equal(ecritures().at(-1).corps.etude.scenarios[0].postes.length, 1);
  await capturer(page, `saisie-postes-${langue}-${largeur}`);
  await enregistrer.click();
  await avis.filter({ hasText: new RegExp(`^${T.enregistre.replace(".", "\\.")}$`) }).waitFor();
  assert.equal(ecritures().at(-1).corps.etude.scenarios[0].postes.length, 2);

  // Échec pendant l'envoi : la saisie reste et l'avis le dit.
  await page.getByRole("tab", { name: T.cadrer, exact: true }).click();
  await perimetre.fill("Hors foncier, essai refusé");
  etat.echouer = true;
  await enregistrer.click();
  await avis.filter({ hasText: T.echec }).waitFor();
  assert.equal(await perimetre.inputValue(), "Hors foncier, essai refusé");
  await enregistrer.click();
  await avis.filter({ hasText: new RegExp(`^${T.enregistre.replace(".", "\\.")}$`) }).waitFor();
  const tete = etat.versions.length;

  // Reprise d'une révision : ce qui est tapé pendant la reprise reste, et l'avis le dit.
  await page.getByRole("button", { name: T.consulter(1), exact: true }).click();
  const un = page.locator('[data-studio-revision-consultee="1"][data-etat="ouverte"]');
  await un.waitFor();
  etat.retenir = true;
  await un.getByRole("button", { name: T.repartir, exact: true }).click();
  await un.locator("[data-studio-revision-confirmation]").getByRole("button", { name: T.confirmer, exact: true }).click();
  await attendreRetenue(etat);
  await perimetre.fill("Hors foncier, repris puis complété");
  liberer(etat);
  await avis.filter({ hasText: T.reprise(tete + 1, 1) }).waitFor();
  assert.equal(await perimetre.inputValue(), "Hors foncier, repris puis complété", "La saisie faite pendant la reprise reste.");
  assert.equal(etat.versions.length, tete + 1);
  assert.equal(etat.versions.at(-1).etude.perimetre, "Hors foncier", "La révision créée reprend la révision 1.");
  await capturer(page, `saisie-reprise-${langue}-${largeur}`);
  await enregistrer.click();
  await avis.filter({ hasText: new RegExp(`^${T.enregistre.replace(".", "\\.")}$`) }).waitFor();
  assert.equal(ecritures().at(-1).corps.etude.perimetre, "Hors foncier, repris puis complété");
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
      const etat = { retenir: false, liberer: null, echouer: false, versions: [{ etude: etude("Hors foncier"), le: "2026-12-20T09:00:00Z" }] };
      await intercepter(contexte, appels, etat);
      await verifier(page, appels, etat, langue, largeur);
    } catch (cause) {
      if (incidents.length) console.error("Erreurs de navigateur :", incidents);
      throw cause;
    } finally {
      await contexte.close();
    }
    assert.deepEqual(incidents, [], "Aucune erreur de navigateur attendue.");
    console.log(`Studio 06 · saisie gardée pendant l'enregistrement : cadre, sources, postes, échec, reprise, bouton de rattachement vérifiés (${langue}, ${largeur} px).`);
  } finally {
    await navigateur.close();
  }
}
