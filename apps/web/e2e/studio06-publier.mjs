// Recette L08c (Studio 06, onglet Publier et page d'administration des transmissions) sur l'interface construite, avec un
// serveur simulé. La preuve du serveur réel est dans apps/api/src/routes/analyse-economique-publications.test.ts et
// analyse-economique-transmissions.test.ts (DB-3). Vérifie aussi qu'aucun onglet de Studio 06 n'est coupé à 390 px.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";

const base = new URL(process.env.BASE_URL ?? "http://localhost:3001");
const captures = process.env.STUDIO06_CAPTURES;
const L = {
  fr: {
    session: "Session temporaire : rien n’est enregistré", enregistree: (n) => `Étude enregistrée, révision ${n}`, ouvrir: "Ouvrir",
    cadrer: "Cadrer", publier: "Publier", analyser: "Analyser", nomScenario: "Nom du scénario",
    nonEnregistre: "Des scénarios ont changé depuis la révision enregistrée. La publication reprend la révision enregistrée : enregistrez d’abord pour publier vos changements.", question: "Question étudiée", projet: "Projet PRJ-01, Résidence de recette", aucunePublication: "Aucune publication pour cette étude.",
    revision: (n) => `Révision ${n}`, publierRapport: "Publier le rapport", conclusion: "Conclusion de l’auteur (facultatif)",
    comparaison: "A comparée à B", aJour: "À jour", posterieure: "Révision postérieure", modifies: "Scénarios modifiés depuis :",
    publieeLe: "Publiée le 21.12.2026", proposer: "Proposer la transmission", joindre: "Joindre la conclusion de l’auteur",
    proposee: "Transmission proposée.", enAttente: "En attente de décision", demande: (n) => `Demande ${n}`,
    autonome: "Cette étude n’est rattachée à aucun projet : elle se publie, mais ne se transmet pas.",
    mfa: "La double authentification est obligatoire pour l’administration de la plateforme.", titreNav: "Transmissions Studio 06",
    approuver: "Approuver", retirer: "Retirer", motif: "Motif (facultatif)", toutes: "Toutes", approuvee: "Approuvée",
    reference: (pid) => `Projet PRJ-01, étude 1, publication ${pid}, révision 1`, enregistreeDecision: "Décision enregistrée.", refusSource: "Une source du rapport n’est plus disponible : la transmission ne peut pas être approuvée.",
    aucune: "Aucune demande de transmission.",
    sourcesPublication: "Sources de la publication", colDroitsRelus: "Droits d’usage (relus à l’ouverture)",
    sourceIndisponible: "Source devenue indisponible depuis la publication : version retirée. Une nouvelle publication de l’étude sera refusée tant que la source n’est pas remplacée dans l’onglet Données.",
    affichees: (n) => `${n} demandes affichées, les plus récentes d’abord.`, toutesAffichees: (n) => `Toutes les demandes sont affichées (${n}).`,
    plusAnciennes: "Afficher les demandes plus anciennes",
    calculRefuse: "Calcul refusé depuis la publication pour cette source. La publication reste consultable ; une nouvelle publication de l’étude sera refusée tant que la source n’est pas remplacée dans l’onglet Données.",
    suiteIndisponible: "Suite de la liste indisponible.",
  },
  en: {
    session: "Temporary session: nothing is saved", enregistree: (n) => `Saved study, revision ${n}`, ouvrir: "Open",
    cadrer: "Scope", publier: "Publish", analyser: "Analyse", nomScenario: "Scenario name",
    nonEnregistre: "Some scenarios have changed since the saved revision. Publishing uses the saved revision: save first to publish your changes.", question: "Question studied", projet: "Project PRJ-01, Résidence de recette", aucunePublication: "No publication for this study.",
    revision: (n) => `Revision ${n}`, publierRapport: "Publish the report", conclusion: "Author’s conclusion (optional)",
    comparaison: "A compared with B", aJour: "Up to date", posterieure: "Later revision", modifies: "Scenarios changed since:",
    publieeLe: "Published on 21/12/2026", proposer: "Propose the transmission", joindre: "Attach the author’s conclusion",
    proposee: "Transmission proposed.", enAttente: "Awaiting decision", demande: (n) => `Request ${n}`,
    autonome: "This study is not attached to a project: it can be published but not transmitted.",
    mfa: null, titreNav: "Studio 06 transmissions",
    approuver: "Approve", retirer: "Withdraw", motif: "Reason (optional)", toutes: "All", approuvee: "Approved",
    reference: (pid) => `Project PRJ-01, study 1, publication ${pid}, revision 1`, enregistreeDecision: "Decision saved.", refusSource: "A report source is no longer available: the transmission cannot be approved.",
    aucune: "No transmission request.",
    sourcesPublication: "Publication sources", colDroitsRelus: "Usage rights (reread on opening)",
    sourceIndisponible: "Source no longer available since publication: version withdrawn. A new publication of the study will be refused until the source is replaced in the Data tab.",
    affichees: (n) => `${n} requests shown, most recent first.`, toutesAffichees: (n) => `All requests are shown (${n}).`,
    plusAnciennes: "Show older requests",
    calculRefuse: "Calculation refused for this source since publication. The publication remains viewable; a new publication of the study will be refused until the source is replaced in the Data tab.",
    suiteIndisponible: "Rest of the list unavailable.",
  },
};

async function capturer(page, nom) {
  if (!captures) return;
  await mkdir(captures, { recursive: true });
  await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); window.scrollTo(0, 0); });
  await page.screenshot({ path: join(captures, `${nom}.png`), fullPage: true });
}

const EMPREINTE = "a".repeat(64);
const CONCLUSION = "Le programme A reste à confirmer par devis.";
/** Montant de recette présent dans la publication simulée : il ne doit jamais s'afficher côté administration. */
const MONTANT = "987654321";
const conventions = { devise: "XTS", dateReference: "2026-12-20", taxes: "hors-taxes", montants: "courants", definitionSurface: null, pas: null, horizon: null };
const scenario = (id) => ({ id, nom: id, revision: 1, programme: null, postes: [], hypotheses: [] });
const documentEtude = (question, rattachement, scenarios) => ({
  format: "studio06.etude-economique/1", question, responsable: "compte-recette-l08c", perimetre: "Périmètre de recette", usage: null,
  rattachement, conventions, sources: [], scenarios: scenarios.map(scenario),
});
const PROJET = { id: "projet-recette-1", code: "PRJ-01", nom: "Résidence de recette" };
// ECO-A17 : sources de la publication 11 telles que le serveur les relit à l'ouverture (l'une retirée depuis).
const SOURCE_PUBLIEE = { revision: "e".repeat(64), fournisseur: "Fournisseur de recette", version: "2025", periode: "2024", licence: "Licence de recette", attribution: null };
const SOURCES_PUBLICATION = [
  { ...SOURCE_PUBLIEE, id: "gdver_recette_a", titre: "Source de recette A", droits: { consultation: "autorise", stockage: "autorise", calcul: "autorise", export: "autorise" }, disponible: true, motif: null, usage: null },
  { ...SOURCE_PUBLIEE, id: "gdver_recette_b", titre: "Source de recette B", droits: { consultation: "autorise", stockage: "autorise", calcul: "autorise", export: "refuse" }, disponible: false, motif: "version_retiree", usage: null },
  // Toujours consultable, calcul refusé depuis la publication : une nouvelle publication serait refusée (relecture P3).
  { ...SOURCE_PUBLIEE, id: "gdver_recette_c", titre: "Source de recette C", droits: { consultation: "autorise", stockage: "autorise", calcul: "refuse", export: "autorise" }, disponible: true, motif: null, usage: null },
];
// Pages de la liste d'administration réduites à 2 lignes (200 au serveur) pour éprouver la suite.
const PAGE_DECISIONS = 2;

/** Verrou de simulation : la réponse attend que la recette l'ouvre, sans délai de temps mural. */
function verrou() {
  let liberer;
  const promesse = new Promise((r) => { liberer = r; });
  return { promesse, liberer: () => liberer() };
}

function etatInitial() {
  return {
    mfa: false,
    etudes: [
      { id: "1", etude: documentEtude("Comparer deux programmes rattachés", { type: "projet", projectId: PROJET.id }, ["A", "B"]), projet: PROJET },
      { id: "2", etude: documentEtude("Étude autonome de recette", { type: "autonome" }, ["A"]), projet: null },
      // Revue D #881 (2e lecture) : étude rattachée en révision 2, dont l'historique est lu lentement à l'ouverture.
      { id: "3", tete: 2, etude: { ...documentEtude("Étude rattachée en deux révisions", { type: "projet", projectId: PROJET.id }, ["A"]),
        scenarios: [{ ...scenario("A"), nom: "Nord" }] }, projet: PROJET },
    ],
    // Une publication antérieure de l'étude 1, dépassée par une révision postérieure (scénario B modifié depuis).
    publications: [{ id: "7", etude: "1", revision: 1, corps: null, situation: { etat: "revision-posterieure", scenariosModifies: ["B"], scenariosRetires: [] } }],
    postes: [], transmissions: [], decisions: [],
  };
}

async function intercepter(context, appels, etat) {
  await context.route("**/*", async (route) => {
    const requete = route.request();
    const u = new URL(requete.url());
    if (u.origin !== base.origin) return route.abort();
    const { pathname } = u;
    const methode = requete.method();
    if (methode === "GET" && ((requete.isNavigationRequest() && /^\/(?:studio|admin)(?:\/|$)/.test(pathname)) ||
      (/^(?:script|stylesheet|font|image|media|manifest)$/.test(requete.resourceType()) &&
        (/^\/(?:assets|polices|images|icons)\//.test(pathname) || /^\/[^/]+\.(?:ico|svg|png|webmanifest)$/.test(pathname))))) {
      return route.continue();
    }
    const corps = methode === "POST" ? requete.postDataJSON() : null;
    appels.push({ methode, pathname, search: u.search, corps });
    const json = (valeur, status = 200) => route.fulfill({ status, json: valeur });
    if (pathname === "/auth/me") {
      return json({ id: "compte-recette-l08c", email: "studio@example.invalid", displayName: "Studio", emailVerified: true, adminEnabled: true });
    }
    if (pathname === "/notifications") return json({ seenAt: null, items: [] });
    if (pathname === "/notifications/invitations") return json({ invitations: [], emailVerified: true });
    if (pathname === "/health") return json({ ok: true });
    if (pathname === "/studio06/api/etudes/donnees-retenues") return json({ donnees: [] });
    if (pathname === "/studio06/api/etudes" && methode === "GET") {
      return json({ etudes: etat.etudes.map((e) => ({ id: e.id, revision: e.tete ?? 1, question: e.etude.question, enregistre_le: "2026-12-20T21:30:00Z" })) });
    }
    let m = /^\/studio06\/api\/etudes\/(\d+)$/.exec(pathname);
    if (m && methode === "GET") {
      const e = etat.etudes.find((x) => x.id === m[1]);
      if (!e) return json({ error: "not_found" }, 404);
      const tete = e.tete ?? 1;
      return json({ id: e.id, revision: tete, tete, enregistreLe: "2026-12-20T21:30:00Z", etude: e.etude, projet: e.projet,
        revisions: Array.from({ length: tete }, (_, i) => ({ revision: tete - i, enregistre_le: "2026-12-20T21:30:00Z" })), sources: [] });
    }
    m = /^\/studio06\/api\/etudes\/(\d+)\/versions\/(\d+)$/.exec(pathname);
    if (m && methode === "GET") {
      // Historique retenu par la recette : la page reste en transition jusqu'à ce que la recette le libère.
      if (etat.verrouVersions) await etat.verrouVersions.promesse;
      const e = etat.etudes.find((x) => x.id === m[1]);
      return e ? json({ id: e.id, revision: Number(m[2]), etude: e.etude }) : json({ error: "not_found" }, 404);
    }
    m = /^\/studio06\/api\/etudes\/(\d+)\/publications$/.exec(pathname);
    if (m && methode === "GET") {
      if (etat.verrouListe?.[m[1]]) await etat.verrouListe[m[1]].promesse;
      return json({ publications: etat.publications.filter((p) => p.etude === m[1]).map((p) => ({
        id: p.id, revision: p.revision, empreinte: EMPREINTE, scenarios: [], publieLe: "2026-12-21T09:00:00Z", situation: p.situation })).reverse() });
    }
    if (m && methode === "POST") {
      const id = String(etat.publications.length + 10);
      etat.publications.push({ id, etude: m[1], revision: corps.revision, corps, situation: { etat: "a-jour" } });
      return json({ id, revision: corps.revision }, 201);
    }
    m = /^\/studio06\/api\/etudes\/(\d+)\/publications\/(\d+)$/.exec(pathname);
    if (m && methode === "GET") {
      const p = etat.publications.find((x) => x.etude === m[1] && x.id === m[2]);
      if (!p) return json({ error: "not_found" }, 404);
      return json({ id: p.id, publieLe: "2026-12-21T09:00:00Z", situation: p.situation, sources: p.id === "11" ? SOURCES_PUBLICATION : [],
        publication: { etudeRevision: p.revision, rapport: { question: "Question", conclusion: p.corps?.conclusion ?? null } } });
    }
    m = /^\/studio06\/api\/etudes\/(\d+)\/publications\/(\d+)\/transmissions$/.exec(pathname);
    if (m) {
      const e = etat.etudes.find((x) => x.id === m[1]);
      if (methode === "POST") {
        if (!e?.projet) return json({ error: "etude_autonome", message: "Étude autonome." }, 409);
        const p = etat.publications.find((x) => x.id === m[2]);
        const id = String(etat.decisions.length + 1);
        etat.decisions.push({ id, etat: "non-validee", publication: m[2], etude: m[1], revision: p.revision, motif: null, decideLe: null,
          conclusions: corps.conclusion && p.corps?.conclusion ? [{ id: `conclusion-${m[2]}`, source: { projet: PROJET.id, etude: m[1], variante: m[2], revision: "1" }, texte: p.corps.conclusion, empreinte: "c".repeat(64) }] : [] });
        return json({ id, etat: "non-validee" }, 201);
      }
      return json({ projet: e?.projet ?? null, transmissions: etat.decisions.filter((d) => d.publication === m[2]).map((d) => ({
        id: d.id, etat: d.etat, creeLe: "2026-12-21T09:30:00Z", decideLe: d.decideLe, motif: d.motif })) });
    }
    if (pathname.startsWith("/studio06/api/decisions")) {
      if (etat.mfa) return json({ error: "mfa_required", message: "Double authentification requise." }, 403);
      if (pathname === "/studio06/api/decisions") {
        const filtre = u.searchParams.get("etat"), avant = u.searchParams.get("avant");
        // Échec ponctuel de la suite (relecture P3) : la lecture suivante réussit.
        if (avant && etat.suiteEnEchec) { etat.suiteEnEchec = false; return json({ error: "unavailable" }, 503); }
        const retenues = etat.decisions.filter((d) => (!filtre || d.etat === filtre) && (!avant || Number(d.id) < Number(avant)))
          .sort((a, b) => Number(b.id) - Number(a.id));
        const page = retenues.slice(0, PAGE_DECISIONS);
        return json({ suite: retenues.length > PAGE_DECISIONS ? page.at(-1).id : null, decisions: page.map((d) => ({
          id: d.id, etat: d.etat, projet: PROJET.id, projetCode: PROJET.code, projetNom: PROJET.nom, etude: d.etude, publication: d.publication,
          revision: d.revision, empreinte: EMPREINTE, creeLe: "2026-12-21T09:30:00Z", decideLe: d.decideLe, motif: d.motif })) });
      }
      m = /^\/studio06\/api\/decisions\/(\d+)$/.exec(pathname);
      const d = m && etat.decisions.find((x) => x.id === m[1]);
      if (!d) return json({ error: "not_found" }, 404);
      if (methode === "POST") {
        // Revue B #881 : refus tardif (source retirée entre la lecture et le geste), sans référence GeoData.
        if (etat.refusSource && corps.etat === "approuvee") return json({ error: "source_reference_unavailable", message: "Une source de la publication n’est plus disponible." }, 422);
        d.etat = corps.etat; d.motif = corps.motif; d.decideLe = "2026-12-21T10:00:00Z";
        return json({ id: d.id, etat: d.etat });
      }
      return json({ id: d.id, etat: d.etat, projet: PROJET.id, projetCode: PROJET.code, projetNom: PROJET.nom, etude: d.etude, publicationId: d.publication,
        creeLe: "2026-12-21T09:30:00Z", decideLe: d.decideLe, motif: d.motif,
        etudes: [{ ref: { projet: PROJET.id, etude: d.etude, variante: d.publication, revision: String(d.revision) }, empreinte: EMPREINTE }],
        // Comme le serveur réel pour un administrateur qui ne lit pas le projet (revue D #881, P1) : conclusions réduites à
        // leurs références, sans texte ni empreinte, et aucun rapport.
        conclusions: d.conclusions.map(({ id, source }) => ({ id, source })),
        publication: null, sourceIndisponible: etat.sourceIndisponible === true });
    }
    return json({ error: "not_found" }, 404);
  });
}

/** Aucun onglet de Studio 06 n'est coupé : chaque onglet tient dans la barre et la barre ne défile pas. */
async function ongletsEntiers(page) {
  const mesure = await page.locator(".studio-economie-onglets[role=tablist]").evaluate((barre) => {
    const b = barre.getBoundingClientRect();
    return {
      defile: barre.scrollWidth > barre.clientWidth || b.left < 0 || b.right > window.innerWidth,
      onglets: [...barre.querySelectorAll("[role=tab]")].map((t) => {
        const r = t.getBoundingClientRect();
        return { texte: t.textContent, dedans: r.left >= b.left - 0.5 && r.right <= b.right + 0.5, coupe: t.scrollWidth > t.clientWidth };
      }),
    };
  });
  assert.equal(mesure.defile, false, "La barre d'onglets tient dans l'écran sans défiler.");
  assert.equal(mesure.onglets.length, 5);
  for (const o of mesure.onglets) assert.ok(o.dedans && !o.coupe, `Onglet coupé : ${o.texte}`);
}

async function ouvrirEtude(page, T, etat, id) {
  await page.getByRole("tab", { name: T.cadrer, exact: true }).click();
  await page.locator(`[data-studio-etude-economique="${id}"]`).getByRole("button", { name: T.ouvrir, exact: true }).click();
  await page.locator(`[data-studio-etude-economique="${id}"][aria-current="true"]`).waitFor();
  await page.getByText(T.enregistree(1), { exact: true }).waitFor();
  const question = etat.etudes.find((e) => e.id === id).etude.question;
  const champ = page.locator("#studio-economie-panneau-cadrer").getByLabel(T.question, { exact: true });
  // Attente de la valeur observable du champ (revue D #881, P3), sans délai fixe.
  await page.waitForFunction(({ el, q }) => el.value === q, { el: await champ.elementHandle(), q: question });
  assert.equal(await champ.inputValue(), question);
}

async function verifier(page, appels, etat, langue) {
  const T = L[langue];
  const largeur = page.viewportSize().width;
  await page.goto(new URL("/studio/analyse-economique", base).href);
  await page.getByText(T.session, { exact: true }).waitFor();
  await ongletsEntiers(page);

  // Étude rattachée : le projet relu s'affiche dans Cadrer, hors traduction.
  await ouvrirEtude(page, T, etat, "1");
  assert.equal(await page.locator('[data-studio-rattachement="rattachee"] .studio-economie-fixe').innerText(), T.projet);
  await page.getByRole("tab", { name: T.publier, exact: true }).click();
  const panneau = page.locator("#studio-economie-panneau-publier");
  const formulaire = panneau.locator("[data-studio-publier-formulaire]");
  await formulaire.waitFor();
  await ongletsEntiers(page);
  assert.equal(await formulaire.locator("[data-studio-publier-revision]").innerText(), T.revision(1));
  // La publication antérieure est signalée dépassée, avec le scénario modifié depuis.
  const ancienne = panneau.locator('[data-studio-publication="7"]');
  await ancienne.locator('[data-studio-publication-situation="revision-posterieure"]').waitFor();
  assert.equal(await ancienne.locator('[data-studio-publication-situation]').innerText(), T.posterieure);
  await ancienne.getByText(T.modifies, { exact: true }).waitFor();
  await ancienne.getByText(T.publieeLe, { exact: false }).waitFor();

  await formulaire.locator("[data-studio-publier-comparaison]").selectOption({ label: T.comparaison });
  await formulaire.getByLabel(T.conclusion, { exact: true }).fill(CONCLUSION);
  await capturer(page, `l08c-publier-${langue}-${largeur}`);
  await formulaire.getByRole("button", { name: T.publierRapport, exact: true }).click();
  const nouvelle = panneau.locator('[data-studio-publication="11"]');
  await nouvelle.locator('[data-studio-publication-situation="a-jour"]').waitFor();
  assert.equal(await nouvelle.locator("[data-studio-publication-situation]").innerText(), T.aJour);
  const publie = appels.filter((a) => a.methode === "POST" && a.pathname === "/studio06/api/etudes/1/publications");
  assert.equal(publie.length, 1);
  assert.deepEqual({ ...publie[0].corps, requestId: undefined },
    { requestId: undefined, revision: 1, scenarios: ["A", "B"], comparaison: { reference: "A", compare: "B" }, conclusion: CONCLUSION, limites: [] });

  // Détail : sources relues (ECO-A17), projet, conclusion jointe, proposition de transmission.
  await nouvelle.locator('[data-studio-publication-ouvrir="11"]').click();
  const sources = panneau.locator("[data-studio-publication-sources]");
  await sources.getByRole("heading", { name: T.sourcesPublication, exact: true }).waitFor();
  await sources.getByText(T.colDroitsRelus, { exact: true }).first().waitFor();
  assert.equal(await sources.locator("[data-studio-etude-source]").count(), 3);
  assert.equal(await sources.locator('[data-studio-etude-source="gdver_recette_b"]').getAttribute("data-disponible"), "non");
  assert.equal(await sources.locator('[data-studio-publication-source-indisponible="gdver_recette_b"]').innerText(), T.sourceIndisponible);
  assert.equal(await sources.locator("[data-studio-publication-source-indisponible]").count(), 1);
  // Calcul refusé depuis la publication, source encore consultable : une alerte propre, la ligne reste disponible.
  assert.equal(await sources.locator('[data-studio-etude-source="gdver_recette_c"]').getAttribute("data-disponible"), "oui");
  const usageRefuse = sources.locator("[data-studio-publication-source-usage-refuse]");
  assert.equal(await usageRefuse.count(), 1);
  assert.equal(await usageRefuse.getAttribute("data-studio-publication-source-usage-refuse"), "gdver_recette_c");
  assert.equal(await usageRefuse.getAttribute("data-usage"), "calcul");
  assert.equal(await usageRefuse.innerText(), T.calculRefuse);
  assert.equal(await sources.locator("[data-studio-source-retirer]").count(), 0, "Une publication est figée : aucune source ne s'y retire.");
  await capturer(page, `eco-a17-sources-${langue}-${largeur}`);
  const transmettre = panneau.locator("[data-studio-transmettre]");
  await transmettre.waitFor();
  assert.equal(await transmettre.getAttribute("data-etat"), "projet");
  await transmettre.getByText(T.projet, { exact: true }).waitFor();
  assert.equal(await transmettre.getByLabel(T.joindre, { exact: true }).isChecked(), true);
  await transmettre.getByRole("button", { name: T.proposer, exact: true }).click();
  await transmettre.getByText(T.proposee, { exact: true }).waitFor();
  const transmission = panneau.locator('[data-studio-transmission="1"]');
  await transmission.waitFor();
  assert.equal(await transmission.getAttribute("data-etat"), "non-validee");
  await transmission.getByText(T.enAttente, { exact: true }).waitFor();
  await transmission.getByText(T.demande(1), { exact: true }).waitFor();
  const propose = appels.filter((a) => a.methode === "POST" && /\/transmissions$/.test(a.pathname));
  assert.equal(propose.length, 1);
  assert.equal(propose[0].corps.conclusion, true);
  // ECO-A19 : la transmission désigne la publication figée ; rien n'est ressaisi ni recalculé (aucun montant, aucune limite renvoyée).
  assert.deepEqual(Object.keys(propose[0].corps).sort(), ["conclusion", "requestId"]);
  assert.match(propose[0].corps.requestId, /^[0-9a-f-]{36}$/);
  await capturer(page, `l08c-transmettre-${langue}-${largeur}`);
  await panneau.locator("[data-studio-publication-retour]").click();
  await panneau.locator("[data-studio-publier-formulaire]").waitFor();

  // Étude autonome : elle se publie, mais la transmission est fermée (aucune requête).
  await ouvrirEtude(page, T, etat, "2");
  assert.equal(await page.locator('[data-studio-rattachement="rattachee"]').count(), 0);
  // Revue D #881 : un scénario renommé sans enregistrer n'est pas proposé sous son nouveau nom ; le formulaire montre la
  // révision enregistrée, celle que la publication fige, et dit qu'il faut d'abord enregistrer.
  await page.getByRole("tab", { name: T.analyser, exact: true }).click();
  await page.locator("#studio-economie-panneau-analyser [data-studio-scenario-nom]").fill("A renommé");
  await page.getByRole("tab", { name: T.publier, exact: true }).click();
  const brouillon = panneau.locator("[data-studio-publier-formulaire]");
  await brouillon.locator("[data-studio-publier-non-enregistre]").waitFor();
  assert.equal(await brouillon.locator("[data-studio-publier-non-enregistre]").innerText(), T.nonEnregistre);
  assert.deepEqual(await brouillon.locator("[data-studio-publier-scenarios] label").allInnerTexts(), ["A"]);
  await brouillon.getByRole("button", { name: T.publierRapport, exact: true }).click();
  await panneau.locator('[data-studio-publication="12"]').locator('[data-studio-publication-ouvrir="12"]').click();
  await panneau.locator('[data-studio-transmettre][data-etat="autonome"]').waitFor();
  await panneau.getByText(T.autonome, { exact: true }).waitFor();
  assert.equal(await panneau.getByRole("button", { name: T.proposer, exact: true }).isDisabled(), true);
  assert.equal(appels.filter((a) => a.methode === "POST" && /\/transmissions$/.test(a.pathname)).length, 1);
  await capturer(page, `l08c-autonome-${langue}-${largeur}`);
  assert.deepEqual(appels.filter((a) => /^\/projects(?:\/|$)/.test(a.pathname)), [], "Aucun projet n'est lu par l'onglet Publier.");

  // Revue D #881 (2e lecture) : pendant l'ouverture d'une autre étude, le formulaire ne mêle jamais l'étude précédente et
  // les scénarios de la suivante, et la soumission attend la fin de la transition.
  await panneau.locator("[data-studio-publication-retour]").click();
  await page.getByRole("tab", { name: T.cadrer, exact: true }).click();
  etat.verrouVersions = verrou();
  etat.verrouListe = { 3: verrou() };
  await page.locator('[data-studio-etude-economique="3"]').getByRole("button", { name: T.ouvrir, exact: true }).click();
  await page.getByRole("tab", { name: T.publier, exact: true }).click();
  const transition = panneau.locator("[data-studio-publier-formulaire]");
  await transition.locator("[data-studio-publier-envoyer][disabled]").waitFor();
  assert.equal(await transition.locator("[data-studio-publier-revision]").innerText(), T.revision(1));
  assert.deepEqual(await transition.locator("[data-studio-publier-scenarios] label").allInnerTexts(), ["A"]);
  etat.verrouVersions.liberer();
  await transition.locator("[data-studio-publier-revision]").filter({ hasText: T.revision(2) }).waitFor();
  assert.deepEqual(await transition.locator("[data-studio-publier-scenarios] label").allInnerTexts(), ["Nord"]);
  assert.equal(await transition.locator("[data-studio-publier-envoyer]").isDisabled(), false);
  // Revues B et D #881 : tant que la liste de l'étude 3 n'est pas revenue, aucune publication d'une autre étude ni
  // ancien badge n'est montré ; la liste est occupée.
  const liste = panneau.locator("[data-studio-publications]");
  assert.equal(await liste.getAttribute("aria-busy"), "true");
  assert.equal(await liste.locator("[data-studio-publication]").count(), 0);
  assert.equal(await liste.locator("[data-studio-publication-situation]").count(), 0);
  etat.verrouListe[3].liberer();
  await panneau.locator('[data-studio-publications][aria-busy="false"]').waitFor();
  await liste.getByText(T.aucunePublication, { exact: true }).waitFor();

  // Administration : sans double authentification, la page renvoie vers Mon compte.
  etat.mfa = true;
  await page.goto(new URL("/admin/transmissions-studio06", base).href);
  await page.locator("[data-admin-mfa-required]").waitFor();
  if (T.mfa) assert.equal(await page.locator("[data-admin-mfa-required]").innerText(), T.mfa);
  etat.mfa = false;
  await page.reload();
  const admin = page.locator("[data-admin-transmissions-studio06]");
  await admin.waitFor();
  await page.getByRole("link", { name: T.titreNav, exact: true }).waitFor();
  assert.equal(await admin.locator('[data-admin-t06-filtre="non-validee"]').getAttribute("aria-pressed"), "true");
  assert.equal(appels.filter((a) => a.pathname === "/studio06/api/decisions").at(-1).search, "?etat=non-validee");
  await admin.locator('[data-admin-t06-ligne="1"]').waitFor();
  // Seconde lecture #881 (P2-2) : une source indisponible suspend la transmission ; Approuver est désactivé, Retirer reste.
  etat.sourceIndisponible = true;
  await admin.locator('[data-admin-t06-ouvrir="1"]').click();
  await admin.locator('[data-admin-t06-detail="1"] [data-admin-t06-source-indisponible]').waitFor();
  assert.ok(await admin.locator('[data-admin-t06-detail="1"] [data-admin-t06-approuver]').isDisabled(), "Approuver est désactivé quand une source manque.");
  assert.ok(await admin.locator('[data-admin-t06-detail="1"] [data-admin-t06-retirer]').isEnabled(), "Retirer reste permis.");
  etat.sourceIndisponible = false;
  await page.reload();
  await admin.locator('[data-admin-t06-ligne="1"]').waitFor();
  await admin.locator('[data-admin-t06-ouvrir="1"]').click();
  const detail = admin.locator('[data-admin-t06-detail="1"]');
  await detail.locator("[data-admin-t06-approuver]:not([disabled])").waitFor();
  await detail.getByText(T.reference(11), { exact: true }).waitFor();
  await detail.getByText(EMPREINTE, { exact: true }).waitFor();
  await detail.getByText("conclusion-11", { exact: true }).waitFor(); // référence de la conclusion, sans son empreinte
  assert.ok(!(await detail.innerText()).includes(CONCLUSION), "Le texte de la conclusion n'est pas servi à l'administration.");
  assert.ok(!(await detail.innerText()).includes(MONTANT), "Aucun montant affiché côté administration.");
  assert.ok(!(await page.locator("body").innerText()).includes(MONTANT));
  await capturer(page, `l08c-admin-${langue}-${largeur}`);
  // Refus tardif : message dans la langue de l'interface, détail relu, Approuver désactivé sans autre geste.
  etat.refusSource = true; etat.sourceIndisponible = true;
  await detail.getByRole("button", { name: T.approuver, exact: true }).click();
  await detail.getByText(T.refusSource, { exact: true }).waitFor();
  await detail.locator("[data-admin-t06-approuver][disabled]").waitFor();
  await detail.locator("[data-admin-t06-source-indisponible]").waitFor();
  etat.refusSource = false; etat.sourceIndisponible = false;
  await page.reload();
  await admin.locator('[data-admin-t06-ouvrir="1"]').click();
  await detail.locator("[data-admin-t06-approuver]:not([disabled])").waitFor();
  await detail.getByLabel(T.motif, { exact: true }).fill("Références conformes");
  await detail.getByRole("button", { name: T.approuver, exact: true }).click();
  await page.locator('[data-admin-t06-detail="1"][data-etat="approuvee"]').waitFor();
  await page.getByText(T.enregistreeDecision, { exact: true }).waitFor();
  const decide = appels.filter((a) => a.methode === "POST" && a.pathname === "/studio06/api/decisions/1");
  assert.deepEqual(decide.map((a) => a.corps), [{ etat: "approuvee", motif: null }, { etat: "approuvee", motif: "Références conformes" }]);
  // La liste « En attente » est relue et vide ; « Toutes » montre la décision approuvée, que l'on peut retirer.
  await admin.getByText(T.aucune, { exact: true }).waitFor();
  await admin.locator('[data-admin-t06-filtre="toutes"]').click();
  assert.equal(await admin.locator('[data-admin-t06-filtre="toutes"]').innerText(), T.toutes);
  await admin.locator('[data-admin-t06-ligne="1"]').getByText(T.approuvee, { exact: true }).waitFor();
  await admin.locator('[data-admin-t06-ouvrir="1"]').click();
  assert.equal(await admin.locator('[data-admin-t06-detail="1"] [data-admin-t06-retirer]').innerText(), T.retirer);
  assert.equal(await admin.locator('[data-admin-t06-detail="1"] [data-admin-t06-approuver]').count(), 0);
  await capturer(page, `l08c-admin-approuvee-${langue}-${largeur}`);

  // Suite de la liste : deux demandes plus récentes, retirées ; la première page (2 lignes ici) annonce une suite.
  etat.decisions.push({ ...etat.decisions[0], id: "2", etat: "retiree", conclusions: [] }, { ...etat.decisions[0], id: "3", etat: "retiree", conclusions: [] });
  await admin.locator('[data-admin-t06-filtre="retiree"]').click();
  await admin.locator('[data-admin-t06-filtre="toutes"]').click();
  const suite = admin.locator('[data-admin-t06-suite="suite"]');
  await suite.getByText(T.affichees(2), { exact: true }).waitFor();
  assert.equal(await admin.locator("[data-admin-t06-ligne]").count(), 2);
  await admin.locator('[data-admin-t06-ouvrir="2"]').click();
  await admin.locator('[data-admin-t06-detail="2"]').waitFor();
  await capturer(page, `l08c-admin-suite-${langue}-${largeur}`);
  // Échec de la suite : alerte, la liste et la demande ouverte restent, le bouton permet de réessayer.
  etat.suiteEnEchec = true;
  await suite.getByRole("button", { name: T.plusAnciennes, exact: true }).click();
  await suite.getByRole("alert").filter({ hasText: T.suiteIndisponible }).waitFor();
  assert.equal(await admin.locator("[data-admin-t06-ligne]").count(), 2);
  assert.equal(await admin.locator('[data-admin-t06-detail="2"]').count(), 1);
  assert.equal(etat.suiteEnEchec, false, "La suite a bien été demandée et refusée une fois.");
  // Nouvel essai : la suite s'ajoute et l'alerte disparaît.
  await suite.getByRole("button", { name: T.plusAnciennes, exact: true }).click();
  await admin.locator('[data-admin-t06-suite="fin"]').getByText(T.toutesAffichees(3), { exact: true }).waitFor();
  assert.deepEqual(await admin.locator("[data-admin-t06-ligne]").evaluateAll((l) => l.map((x) => x.getAttribute("data-admin-t06-ligne"))), ["3", "2", "1"]);
  assert.equal(appels.filter((a) => a.pathname === "/studio06/api/decisions").at(-1).search, "?avant=2");
  assert.equal(await admin.locator("[data-admin-t06-plus-anciennes]").count(), 0);
  assert.equal(await admin.getByText(T.suiteIndisponible, { exact: true }).count(), 0, "L'alerte disparaît après le nouvel essai.");
  assert.equal(appels.filter((a) => a.pathname === "/studio06/api/decisions" && a.search === "?avant=2").length, 2, "Un échec puis un nouvel essai.");
  // La demande ouverte reste ouverte pendant la lecture de la suite.
  assert.equal(await admin.locator('[data-admin-t06-detail="2"]').count(), 1);
}

for (const [langue, width] of [["fr", 1280], ["en", 390], ["fr", 390]]) {
  const locale = langue === "fr" ? "fr-CH" : "en-GB";
  const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const contexte = await navigateur.newContext({
      viewport: { width, height: 900 }, locale, timezoneId: "Europe/Zurich", serviceWorkers: "block",
      storageState: { cookies: [], origins: [{ origin: base.origin, localStorage: [{ name: "fadi.langue", value: langue }] }] },
    });
    const page = await contexte.newPage();
    const appels = [], incidents = [];
    page.on("pageerror", (error) => incidents.push(error.message));
    try {
      const etat = etatInitial();
      await intercepter(contexte, appels, etat);
      await verifier(page, appels, etat, langue);
    } catch (cause) {
      if (incidents.length) console.error("Erreurs de navigateur :", incidents);
      throw cause;
    } finally {
      await contexte.close();
    }
    assert.deepEqual(incidents, [], "Aucune erreur de navigateur attendue.");
    console.log(`Studio 06, onglet Publier, transmission, approbation et présence du retrait (geste éprouvé en DB-3) vérifiés (${langue}, ${width} px).`);
  } finally {
    await navigateur.close();
  }
}
