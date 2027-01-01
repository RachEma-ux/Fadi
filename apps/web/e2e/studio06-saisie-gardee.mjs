// Recette Studio 06 · saisie gardée pendant l'enregistrement, sur l'interface construite, avec un serveur d'études
// simulé qui retient sa réponse : ce qui est tapé pendant l'envoi (cadre, sources, postes) reste à l'écran, l'avis dit
// que ces changements ne sont pas encore enregistrés, et l'enregistrement suivant les envoie. Un nouvel essai rejoue la
// même demande ; la reprise d'une révision bloque l'édition ; un conflit attend le choix de la personne.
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
    reprise: (n, r) => `Révision ${n} créée à partir de la révision ${r}.`,
    repriseEnCours: "Reprise en cours… La saisie est bloquée jusqu’à la fin de la reprise.",
    conflit: "Une révision plus récente a été enregistrée entre-temps ; la vôtre ne l’est pas. Choisissez la version à garder.",
    conflitTitre: "Conflit d’enregistrement", reprendre: "Reprendre l’autre version", remplacer: "Garder ma saisie",
    conflitDetail: (n) => `Révision ${n}, enregistrée le 22.12.2026 à 12 h 45 par vous, depuis un autre onglet ou un autre appareil.`,
    conflitParties: "Sections modifiées : cadre de l’étude, sources",
    conflitCadre: "Sections modifiées : cadre de l’étude",
    versionReprise: "Version enregistrée entre-temps reprise ; vos changements non enregistrés sont abandonnés.",
    echec: "Enregistrement impossible. Votre saisie est gardée.",
    rattacher: "Rattacher à un projet", projet: "Projet de rattachement", rester: "Rester autonome",
    avisProjet: "À l’enregistrement, l’étude sera rattachée au projet R-01, Maison de recette. Ce rattachement ne pourra plus changer.",
    nonRelu: "Étude enregistrée, relecture impossible. Votre saisie est gardée.", relire: "Relire l’étude",
    saisieEnCours: "Étude enregistrée. Votre saisie a des changements non enregistrés.",
    creeeNonRelue: (n) => `Révision ${n} créée. Rouvrez l’étude pour la voir.`,
    rattacheeAilleurs: "Étude rattachée entre-temps au projet R-01, Maison de recette. Votre saisie y restera rattachée.",
  },
  en: {
    ouvrir: "Open", revision: "Save a revision", perimetre: "Study scope", donnees: "Data", analyser: "Analyse",
    cadrer: "Scope", retirer: "Remove", ajouterPoste: "Add an item", libelle: "Label", categorie: "Category",
    mode: "Valuation mode", montant: "Amount", etat: "Status", motif: "Reason", appliquer: "Apply to item",
    consulter: (n) => `View revision ${n}`, repartir: "Start again from this revision", confirmer: "Confirm",
    enregistre: "Study saved.",
    changements: "Study saved. Changes made while saving are not saved yet.",
    reprise: (n, r) => `Revision ${n} created from revision ${r}.`,
    repriseEnCours: "Starting again… Editing is blocked until it is done.",
    conflit: "A newer revision was saved in the meantime; yours was not. Choose which version to keep.",
    conflitTitre: "Save conflict", reprendre: "Take the other version", remplacer: "Keep my input",
    conflitDetail: (n) => `Revision ${n}, saved on 22.12.2026 12:45 by you, from another tab or device.`,
    conflitParties: "Changed sections: study framework, sources",
    conflitCadre: "Changed sections: study framework",
    versionReprise: "Version saved in the meantime taken; your unsaved changes are discarded.",
    echec: "Saving not possible. Your input is kept.",
    rattacher: "Attach to a project", projet: "Project to attach to", rester: "Stay standalone",
    avisProjet: "On saving, the study will be attached to project R-01, Maison de recette. This attachment can no longer change.",
    nonRelu: "Study saved, reading it back not possible. Your input is kept.", relire: "Read the study again",
    saisieEnCours: "Study saved. Your input has unsaved changes.",
    creeeNonRelue: (n) => `Revision ${n} created. Reopen the study to see it.`,
    rattacheeAilleurs: "Study attached meanwhile to project R-01, Maison de recette. Your input will stay attached to it.",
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
// Seconde source, seulement dans l'étude (pas parmi les données retenues), pour le double appui sur « Retirer ».
const SOURCE_B = { ...RETENUES[0], cle: "k-b", titre: "Source de recette B", source: { id: "v-b", revision: "e-b" } };
const sourceLue = (s) => {
  const r = [...RETENUES, SOURCE_B].find((x) => x.source?.id === s.id);
  return { id: s.id, revision: s.revision, titre: r?.titre ?? null, fournisseur: r?.fournisseur ?? null, version: r?.version ?? null,
    periode: r?.periode ?? null, licence: r?.licence ?? null, attribution: r?.attribution ?? null, droits: r?.droits ?? null,
    disponible: true, motif: null, usage: null };
};

// Projet fictif du compte de recette, modifiable.
const PROJETS = [{ id: "r01", code: "R-01", name: "Maison de recette", role: "proprietaire" }];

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
    if (pathname === "/projects" && methode === "GET") return json(PROJETS);
    const v = etat.versions;
    const projetLu = (e) => e.rattachement.type === "projet" ? { id: "r01", code: "R-01", nom: "Maison de recette" } : null;
    const lecture = (r) => ({
      id: "1", revision: r, tete: v.length, enregistreLe: v[r - 1].le, etude: v[r - 1].etude, sources: v[r - 1].etude.sources.map(sourceLue), projet: projetLu(v.at(-1).etude),
      revisions: v.map((x, i) => ({ revision: i + 1, enregistre_le: x.le, reprise_de: x.repriseDe ?? null })).reverse(),
    });
    if (pathname === "/studio06/api/etudes" && methode === "GET") {
      return json({ etudes: [{ id: "1", revision: v.length, question: v.at(-1).etude.question, enregistre_le: v.at(-1).le }] });
    }
    if (pathname === "/studio06/api/etudes" && methode === "POST") {
      const corps = requete.postDataJSON();
      if (etat.echouer) { etat.echouer = false; return json({ error: "internal" }, 500); }
      // Création rejouée dont l'étude a été archivée entre-temps : conflit sans étude à montrer, comme le serveur réel.
      if (etat.archivee) { etat.archivee = false; return json({ error: "revision_conflict", message: "Cette création a déjà été utilisée." }, 409); }
      v.splice(0, v.length, { etude: { ...corps.etude, responsable: "compte-recette-saisie" }, le: "2026-12-22T11:00:00Z" });
      if (etat.perdre) { etat.perdre = false; return route.abort("connectionreset"); }
      return json({ id: "1", revision: 1 }, 201);
    }
    if (pathname === "/studio06/api/etudes/1" && methode === "GET") {
      // Relecture coupée juste après une écriture réussie.
      if (etat.refuserGet) return json({ error: "not_found" }, 404);
      if (etat.couperGet) { etat.couperGet = false; return route.abort("connectionreset"); }
      return json(lecture(v.length));
    }
    const lu = /^\/studio06\/api\/etudes\/1\/versions\/(\d+)$/.exec(pathname);
    if (lu && methode === "GET") return Number(lu[1]) <= v.length ? json(lecture(Number(lu[1]))) : json({ error: "not_found" }, 404);
    if (methode !== "GET" && etat.retenir) {
      etat.retenir = false;
      await new Promise((liberer) => { etat.liberer = liberer; });
    }
    if (pathname === "/studio06/api/etudes/1" && methode === "PUT") {
      const corps = requete.postDataJSON();
      if (etat.echouer) { etat.echouer = false; return json({ error: "internal" }, 500); }
      // Demande que le serveur refuse à chaque fois (500), sans rien écrire.
      if (etat.refusees.has(corps.requestId)) return json({ error: "internal" }, 500);
      if (etat.echecPersistant) { etat.echecPersistant = false; etat.refusees.add(corps.requestId); return json({ error: "internal" }, 500); }
      // Même demande rejouée (réponse perdue) : la révision déjà créée, sans en créer une autre, comme le serveur réel.
      const deja = etat.demandes.get(corps.requestId);
      if (deja) return json({ id: "1", revision: deja });
      // Comme le serveur réel : une étude rattachée le reste, vérifié avant la révision attendue.
      const rattachee = v.at(-1).etude.rattachement;
      if (rattachee.type === "projet" && (corps.etude.rattachement.type !== "projet" || corps.etude.rattachement.projectId !== rattachee.projectId)) {
        return json({ error: "attachment_immutable", message: "Une étude rattachée à un projet le reste." }, 422);
      }
      if (corps.expectedRevision !== v.length) return json({ error: "revision_conflict", message: "La révision attendue ne correspond plus.", revision: v.length }, 409);
      v.push({ etude: { ...corps.etude, responsable: "compte-recette-saisie" }, le: "2026-12-22T11:00:00Z" });
      const ecrite = v.length;
      etat.demandes.set(corps.requestId, ecrite);
      // Un autre onglet écrit entre cette écriture et sa relecture.
      if (etat.autreApres) { etat.autreApres = false; v.push({ etude: { ...corps.etude, perimetre: "Écrit par l’autre onglet après" }, le: "2026-12-22T11:45:00Z" }); }
      if (etat.couperRelecture) { etat.couperRelecture = false; etat.couperGet = true; }
      if (etat.perdre) { etat.perdre = false; return route.abort("connectionreset"); }
      return json({ id: "1", revision: ecrite });
    }
    const rep = /^\/studio06\/api\/etudes\/1\/versions\/(\d+)\/repartir$/.exec(pathname);
    if (rep && methode === "POST") {
      const r = Number(rep[1]);
      const corps = requete.postDataJSON();
      if (corps.expectedRevision !== v.length) return json({ error: "revision_conflict", message: "La révision attendue ne correspond plus.", revision: v.length }, 409);
      v.push({ etude: structuredClone(v[r - 1].etude), le: "2026-12-22T11:30:00Z", repriseDe: r });
      if (etat.couperRelecture) { etat.couperRelecture = false; etat.couperGet = true; }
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
  assert.equal(await avis.getAttribute("data-ton"), "avertissement", "Pas encore enregistrés : avertissement, ni réussite ni erreur.");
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
  const [refuse, rejoue] = ecritures().slice(-2);
  // Une réponse du serveur, 5xx comprise, clôt la demande ; la révision attendue protège le cas où elle aurait écrit.
  assert.notEqual(rejoue.corps.requestId, refuse.corps.requestId, "Après une réponse 500 : nouvelle demande.");
  assert.equal(rejoue.corps.expectedRevision, refuse.corps.expectedRevision, "Fondée sur la même révision.");

  // Réponse perdue après l'écriture : le nouvel essai rejoue la même demande ; une seule révision, aucun conflit.
  await perimetre.fill("Hors foncier, réponse perdue");
  const avantPerte = etat.versions.length;
  etat.perdre = true;
  await enregistrer.click();
  await avis.filter({ hasText: T.echec }).waitFor();
  assert.equal(etat.versions.length, avantPerte + 1, "L'écriture a eu lieu ; seule la réponse est perdue.");
  await enregistrer.click();
  await avis.filter({ hasText: new RegExp(`^${T.enregistre.replace(".", "\\.")}$`) }).waitFor();
  const [perdue, rejouee] = ecritures().slice(-2);
  assert.equal(rejouee.corps.requestId, perdue.corps.requestId, "La demande sans réponse est rejouée telle quelle.");
  assert.equal(etat.versions.length, avantPerte + 1, "Une seule révision pour la demande rejouée.");
  assert.equal(await page.locator("[data-studio-etude-conflit]").count(), 0, "Aucun conflit avec sa propre écriture.");
  const tete = etat.versions.length;

  // Reprise d'une révision : l'édition est bloquée pendant la reprise ; l'éditeur reprend tout le contenu de la révision 1
  // (cadre, sources, postes), et l'enregistrement suivant envoie ce contenu, pas l'ancien.
  await page.getByRole("button", { name: T.consulter(1), exact: true }).click();
  const un = page.locator('[data-studio-revision-consultee="1"][data-etat="ouverte"]');
  await un.waitFor();
  etat.retenir = true;
  await un.getByRole("button", { name: T.repartir, exact: true }).click();
  await un.locator("[data-studio-revision-confirmation]").getByRole("button", { name: T.confirmer, exact: true }).click();
  await attendreRetenue(etat);
  await avis.filter({ hasText: T.repriseEnCours }).waitFor();
  assert.equal(await page.locator('fieldset[data-studio-etude-reprise="en-cours"]').count(), 1);
  assert.equal(await perimetre.isDisabled(), true, "Aucune frappe pendant la reprise.");
  assert.equal(await enregistrer.isDisabled(), true);
  await capturer(page, `saisie-reprise-en-cours-${langue}-${largeur}`);
  liberer(etat);
  await avis.filter({ hasText: new RegExp(`^${T.reprise(tete + 1, 1).replace(/[.()]/g, "\\$&")}$`) }).waitFor();
  assert.equal(await perimetre.isDisabled(), false);
  assert.equal(await perimetre.inputValue(), "Hors foncier", "Le cadre de la révision 1.");
  assert.equal(etat.versions.length, tete + 1);
  await page.getByRole("tab", { name: T.donnees, exact: true }).click();
  await donnees.locator('[data-studio-etude-source="v-a"]').waitFor();
  await page.getByRole("tab", { name: T.analyser, exact: true }).click();
  assert.equal(await analyser.locator('[data-studio-poste="p2"]').count(), 0, "Les postes de la révision 1.");
  await capturer(page, `saisie-reprise-${langue}-${largeur}`);
  await enregistrer.click();
  await avis.filter({ hasText: new RegExp(`^${T.enregistre.replace(".", "\\.")}$`) }).waitFor();
  const repris = ecritures().at(-1).corps.etude;
  assert.equal(repris.perimetre, "Hors foncier");
  assert.deepEqual(repris.sources, [{ id: "v-a", revision: "e-a", titre: "Source de recette A" }]);
  assert.deepEqual(repris.scenarios[0].postes.map((x) => x.id), ["p1"]);

  // Conflit : un autre onglet enregistre entre-temps. Rien n'est enregistré avant le choix ; l'écran dit quelle révision,
  // quand, et quelles sections diffèrent. « Garder ma saisie » écrit sur cette révision.
  await page.getByRole("tab", { name: T.cadrer, exact: true }).click();
  const ailleurs = (perimetreAilleurs, sources) => etat.versions.push({ etude: { ...structuredClone(etat.versions.at(-1).etude), perimetre: perimetreAilleurs, sources }, le: "2026-12-22T11:45:00Z" });
  ailleurs("Modifié dans un autre onglet", []);
  const autre = etat.versions.length;
  await perimetre.fill("Ma version du périmètre");
  await enregistrer.click();
  await page.getByRole("alert").filter({ hasText: T.conflit }).waitFor();
  const panneauConflit = page.locator(`[data-studio-etude-conflit="${autre}"]`);
  await panneauConflit.waitFor();
  assert.equal((await panneauConflit.locator("h2").innerText()).trim(), T.conflitTitre);
  assert.equal((await panneauConflit.locator("[data-studio-conflit-detail]").innerText()).trim(), T.conflitDetail(autre));
  assert.equal((await panneauConflit.locator("[data-studio-conflit-parties]").innerText()).trim(), T.conflitParties);
  assert.equal(await enregistrer.isDisabled(), true, "Aucun enregistrement avant le choix.");
  assert.equal(await perimetre.inputValue(), "Ma version du périmètre", "La saisie reste visible.");
  const ecritsAvantChoix = ecritures().length;
  await capturer(page, `saisie-conflit-${langue}-${largeur}`);
  await panneauConflit.getByRole("button", { name: T.remplacer, exact: true }).click();
  await avis.filter({ hasText: new RegExp(`^${T.enregistre.replace(".", "\\.")}$`) }).waitFor();
  assert.equal(ecritures().length, ecritsAvantChoix + 1);
  assert.equal(ecritures().at(-1).corps.expectedRevision, autre, "Écrit sur la révision montrée.");
  assert.equal(etat.versions.at(-1).etude.perimetre, "Ma version du périmètre");
  assert.equal(await page.locator("[data-studio-etude-conflit]").count(), 0);

  // Second conflit : « Reprendre l’autre version » remplace la saisie par la révision enregistrée ailleurs, sans rien écrire.
  ailleurs("Encore modifié ailleurs", etat.versions.at(-1).etude.sources);
  const autre2 = etat.versions.length;
  await perimetre.fill("Ma seconde version");
  await enregistrer.click();
  const conflit2 = page.locator(`[data-studio-etude-conflit="${autre2}"]`);
  await conflit2.waitFor();
  assert.equal((await conflit2.locator("[data-studio-conflit-parties]").innerText()).trim(), T.conflitCadre);
  const ecritsAvantReprise = ecritures().length;
  await conflit2.getByRole("button", { name: T.reprendre, exact: true }).click();
  await avis.filter({ hasText: T.versionReprise }).waitFor();
  assert.equal(await perimetre.inputValue(), "Encore modifié ailleurs");
  assert.equal(ecritures().length, ecritsAvantReprise, "Reprendre l’autre version n'écrit rien.");
  assert.equal(etat.versions.length, autre2);
  assert.equal(await enregistrer.isDisabled(), false);

  // Rattachement choisi pendant l'enregistrement : à la réponse, l'écran montre toujours le projet choisi (jamais
  // « Étude autonome »), puisque l'enregistrement suivant l'envoie et que le rattachement est définitif.
  const choix = cadrer.getByLabel(T.projet, { exact: true });
  await perimetre.fill("Hors foncier, projet choisi pendant l'envoi");
  etat.retenir = true;
  await enregistrer.click();
  await attendreRetenue(etat);
  await cadrer.getByRole("button", { name: T.rattacher, exact: true }).click();
  await choix.selectOption("r01");
  liberer(etat);
  await avis.filter({ hasText: T.changements }).waitFor();
  assert.deepEqual(ecritures().at(-1).corps.etude.rattachement, { type: "autonome" }, "L'envoi en cours part sans le projet.");
  assert.equal(await cadrer.locator('[data-studio-rattachement="autonome"]').count(), 0, "L'écran ne dit pas « autonome » alors qu'un projet partira.");
  assert.equal(await choix.inputValue(), "r01", "Le projet choisi reste affiché.");
  await cadrer.locator("[data-studio-rattachement-avis]").filter({ hasText: T.avisProjet }).waitFor();
  await capturer(page, `saisie-rattachement-${langue}-${largeur}`);
  await enregistrer.click();
  await avis.filter({ hasText: new RegExp(`^${T.enregistre.replace(".", "\\.")}$`) }).waitFor();
  assert.deepEqual(ecritures().at(-1).corps.etude.rattachement, { type: "projet", projectId: "r01" }, "L'envoi suivant porte le projet affiché.");
  await cadrer.locator('[data-studio-rattachement="rattachee"]').waitFor();

  // « Retirer » au double appui : la ligne suivante remonte sous le doigt, mais une seule source est retirée.
  etat.versions.push({ etude: { ...structuredClone(etat.versions.at(-1).etude), sources: [
    { id: "v-a", revision: "e-a", titre: "Source de recette A" }, { id: "v-b", revision: "e-b", titre: "Source de recette B" },
  ] }, le: "2026-12-22T12:00:00Z" });
  await page.goto(new URL(url, base).href);
  await page.getByRole("button", { name: T.ouvrir, exact: true }).click();
  await page.locator(`[data-studio-revision="${etat.versions.length}"]`).waitFor();
  await page.getByRole("tab", { name: T.donnees, exact: true }).click();
  const premiere = donnees.locator('[data-studio-source-retirer="v-a"]');
  await premiere.scrollIntoViewIfNeeded();
  const boite = await premiere.boundingBox();
  await page.mouse.dblclick(boite.x + boite.width / 2, boite.y + boite.height / 2);
  await donnees.locator('[data-studio-etude-source="v-a"]').waitFor({ state: "detached" });
  await page.waitForTimeout(800);
  assert.equal(await donnees.locator('[data-studio-etude-source="v-b"]').count(), 1, "Le second appui ne retire pas la ligne remontée.");
  await enregistrer.click();
  await avis.filter({ hasText: new RegExp(`^${T.enregistre.replace(".", "\\.")}$`) }).waitFor();
  assert.deepEqual(ecritures().at(-1).corps.etude.sources, [{ id: "v-b", revision: "e-b", titre: "Source de recette B" }]);

  // Étude autonome rattachée à un projet depuis un autre onglet : le serveur refuse l'écriture autonome (422). L'écran
  // montre le conflit, comme pour une révision, saisie gardée et message traduit ; « Garder ma saisie » écrit rattaché.
  etat.versions.splice(0, etat.versions.length, { etude: etude("Hors foncier"), le: "2026-12-20T09:00:00Z" });
  etat.demandes.clear();
  await page.goto(new URL(url, base).href);
  await page.getByRole("button", { name: T.ouvrir, exact: true }).click();
  await page.locator('[data-studio-revision="1"]').waitFor();
  await page.getByRole("tab", { name: T.cadrer, exact: true }).click();
  await cadrer.locator('[data-studio-rattachement="autonome"]').waitFor();
  etat.versions.push({ etude: { ...structuredClone(etat.versions[0].etude), rattachement: { type: "projet", projectId: "r01" } }, le: "2026-12-22T11:45:00Z" });
  await perimetre.fill("Ma saisie, étude rattachée ailleurs");
  const ecritsAvantRefus = ecritures().length;
  await enregistrer.click();
  const conflit3 = page.locator('[data-studio-etude-conflit="2"]');
  await conflit3.waitFor();
  assert.equal(ecritures().length, ecritsAvantRefus + 1, "Une seule écriture, refusée.");
  await page.getByRole("alert").filter({ hasText: T.conflit }).waitFor();
  assert.equal((await conflit3.locator("[data-studio-conflit-rattachement]").innerText()).trim(), T.rattacheeAilleurs);
  assert.equal(await page.getByText("Une étude rattachée à un projet le reste.").count(), 0, "Le message brut du serveur n'est pas montré.");
  assert.equal(await perimetre.inputValue(), "Ma saisie, étude rattachée ailleurs", "La saisie reste.");
  assert.equal(await enregistrer.isDisabled(), true, "Aucun enregistrement avant le choix.");
  await capturer(page, `saisie-rattachee-ailleurs-${langue}-${largeur}`);
  await conflit3.getByRole("button", { name: T.remplacer, exact: true }).click();
  await avis.filter({ hasText: new RegExp(`^${T.enregistre.replace(".", "\\.")}$`) }).waitFor();
  assert.equal(ecritures().length, ecritsAvantRefus + 2);
  assert.equal(ecritures().at(-1).corps.expectedRevision, 2, "Écrit sur la révision rattachée.");
  assert.deepEqual(ecritures().at(-1).corps.etude.rattachement, { type: "projet", projectId: "r01" }, "La saisie part rattachée au projet.");
  assert.equal(etat.versions.at(-1).etude.perimetre, "Ma saisie, étude rattachée ailleurs");
  await cadrer.locator('[data-studio-rattachement="rattachee"]').waitFor();

  // Écriture réussie, relecture coupée : l'écran dit « enregistrée, relecture impossible », jamais « Enregistrement
  // impossible » ; l'enregistrement suivant part de la révision créée (sa propre révision, aucun conflit).
  const relireBouton = page.getByRole("button", { name: T.relire, exact: true });
  await perimetre.fill("Relecture coupée");
  const avantCoupure = etat.versions.length;
  etat.couperRelecture = true;
  await enregistrer.click();
  await avis.filter({ hasText: T.nonRelu }).waitFor();
  assert.equal(await avis.filter({ hasText: T.echec }).count(), 0, "L'écran ne dit pas que l'enregistrement a échoué.");
  assert.equal(etat.versions.length, avantCoupure + 1, "La révision a été créée.");
  assert.equal(await perimetre.inputValue(), "Relecture coupée", "La saisie reste.");
  await relireBouton.waitFor();
  assert.ok((await relireBouton.boundingBox()).height >= 44, "Cible de 44 px au moins.");
  await capturer(page, `saisie-relecture-coupee-${langue}-${largeur}`);
  await perimetre.fill("Après relecture coupée");
  await enregistrer.click();
  await avis.filter({ hasText: new RegExp(`^${T.enregistre.replace(".", "\\.")}$`) }).waitFor();
  assert.equal(ecritures().at(-1).corps.expectedRevision, avantCoupure + 1, "Écrit sur sa propre révision.");
  assert.equal(await page.locator("[data-studio-etude-conflit]").count(), 0, "Aucun conflit avec sa propre écriture.");
  assert.equal(etat.versions.length, avantCoupure + 2);
  // « Relire l’étude » : la révision enregistrée est relue, la saisie reste, le bouton disparaît.
  await perimetre.fill("Relue à la demande");
  etat.couperRelecture = true;
  await enregistrer.click();
  await relireBouton.waitFor();
  await relireBouton.click();
  await avis.filter({ hasText: new RegExp(`^${T.enregistre.replace(".", "\\.")}$`) }).waitFor();
  assert.equal(await relireBouton.count(), 0);
  assert.equal(await perimetre.inputValue(), "Relue à la demande");
  await page.locator(`[data-studio-revision="${avantCoupure + 3}"]`).waitFor();
  const enregistree = new RegExp(`^${T.enregistre.replace(".", "\\.")}$`);

  // « Relire l’étude » après une frappe : enregistrée, avec des changements non enregistrés ; la saisie reste.
  await perimetre.fill("Relue puis tapée");
  etat.couperRelecture = true;
  await enregistrer.click();
  await relireBouton.waitFor();
  await perimetre.fill("Relue puis tapée, suite");
  await relireBouton.click();
  await avis.filter({ hasText: T.saisieEnCours }).waitFor();
  assert.equal(await perimetre.inputValue(), "Relue puis tapée, suite");
  assert.equal(await page.locator("[data-studio-etude-conflit]").count(), 0, "Sa propre révision n'est pas un conflit.");
  await enregistrer.click();
  await avis.filter({ hasText: enregistree }).waitFor();

  // « Relire l’étude » quand un autre onglet a écrit après la révision créée : le conflit est montré, rien n'est écrit,
  // l'autre version ne remplace pas la saisie et ne devient pas la base de l'envoi suivant. Essai sans frappe, puis avec.
  for (const frappe of [false, true]) {
    const mien = `Coupée avant l’autre onglet (${frappe ? "avec" : "sans"} frappe)`;
    await perimetre.fill(mien);
    etat.couperRelecture = true;
    await enregistrer.click();
    await relireBouton.waitFor();
    const autre = etat.versions.length + 1;
    etat.versions.push({ etude: { ...structuredClone(etat.versions.at(-1).etude), perimetre: "Écrit par l’autre onglet" }, le: "2026-12-22T11:45:00Z" });
    const saisie = frappe ? `${mien}, suite` : mien;
    if (frappe) await perimetre.fill(saisie);
    const ecritsAvant = ecritures().length;
    await relireBouton.click();
    const conflitRelu = page.locator(`[data-studio-etude-conflit="${autre}"]`);
    await conflitRelu.waitFor();
    await page.getByRole("alert").filter({ hasText: T.conflit }).waitFor();
    assert.equal(ecritures().length, ecritsAvant, "Relire n'écrit rien.");
    assert.equal(await perimetre.inputValue(), saisie, "L'autre version ne remplace pas la saisie.");
    assert.equal(await enregistrer.isDisabled(), true, "Aucun enregistrement avant le choix.");
    if (frappe) {
      await capturer(page, `saisie-relire-conflit-${langue}-${largeur}`);
      await conflitRelu.getByRole("button", { name: T.remplacer, exact: true }).click();
      await avis.filter({ hasText: enregistree }).waitFor();
      assert.equal(ecritures().at(-1).corps.expectedRevision, autre, "« Garder ma saisie » écrit sur la révision montrée.");
      assert.equal(etat.versions.at(-1).etude.perimetre, saisie);
    } else {
      await conflitRelu.getByRole("button", { name: T.reprendre, exact: true }).click();
      await avis.filter({ hasText: T.versionReprise }).waitFor();
      assert.equal(ecritures().length, ecritsAvant, "Reprendre l'autre version n'écrit rien.");
      assert.equal(await perimetre.inputValue(), "Écrit par l’autre onglet");
    }
  }

  // Un autre onglet écrit entre l'écriture et sa relecture : la tête relue est montrée en conflit, jamais prise en silence.
  await perimetre.fill("Écrite juste avant l’autre onglet");
  etat.autreApres = true;
  await enregistrer.click();
  const conflitApres = page.locator(`[data-studio-etude-conflit="${etat.versions.length}"]`);
  await conflitApres.waitFor();
  assert.equal(etat.versions.at(-2).etude.perimetre, "Écrite juste avant l’autre onglet", "Sa propre écriture a eu lieu.");
  assert.equal(await perimetre.inputValue(), "Écrite juste avant l’autre onglet", "La saisie reste.");
  await conflitApres.getByRole("button", { name: T.reprendre, exact: true }).click();
  await avis.filter({ hasText: T.versionReprise }).waitFor();
  assert.equal(await perimetre.inputValue(), "Écrit par l’autre onglet après");

  // Réponse perdue, puis saisie changée : rien n'est rejoué en silence. La saisie part de la révision lue ; sa propre
  // écriture perdue est montrée en conflit, et « Garder ma saisie » écrit sur elle.
  await perimetre.fill("Perdue puis changée");
  const avantPerte2 = etat.versions.length;
  etat.perdre = true;
  await enregistrer.click();
  await avis.filter({ hasText: T.echec }).waitFor();
  await perimetre.fill("Perdue puis changée, suite");
  const ecritsPerte = ecritures().length;
  await enregistrer.click();
  const conflitPerte = page.locator(`[data-studio-etude-conflit="${avantPerte2 + 1}"]`);
  await conflitPerte.waitFor();
  assert.equal(ecritures().length, ecritsPerte + 1, "Une seule écriture, refusée : la demande perdue n'est pas rejouée.");
  assert.equal(ecritures().at(-1).corps.expectedRevision, avantPerte2, "Fondée sur la révision lue.");
  assert.equal(await perimetre.inputValue(), "Perdue puis changée, suite", "La saisie reste.");
  await conflitPerte.getByRole("button", { name: T.remplacer, exact: true }).click();
  await avis.filter({ hasText: enregistree }).waitFor();
  assert.equal(ecritures().at(-1).corps.expectedRevision, avantPerte2 + 1);
  assert.equal(etat.versions.length, avantPerte2 + 2);
  assert.equal(etat.versions.at(-1).etude.perimetre, "Perdue puis changée, suite");

  // « Repartir » réussi mais non relu : l'éditeur porte encore l'ancien contenu. « Enregistrer » est bloqué et
  // « Relire l’étude » remplace tout l'éditeur (cadre, sources, postes) par la révision créée ; rien n'est défait.
  await page.getByRole("tab", { name: T.donnees, exact: true }).click();
  await donnees.locator('[data-studio-source-retirer="v-a"]').click();
  await donnees.locator('[data-studio-etude-source="v-a"]').waitFor({ state: "detached" });
  await page.getByRole("tab", { name: T.analyser, exact: true }).click();
  await analyser.getByRole("button", { name: T.ajouterPoste, exact: true }).click();
  await analyser.getByLabel(T.libelle, { exact: true }).fill("Honoraires");
  await analyser.getByLabel(T.categorie, { exact: true }).selectOption("investissement");
  await analyser.getByLabel(T.mode, { exact: true }).selectOption("forfait");
  await groupe(T.montant).getByLabel(T.etat, { exact: true }).selectOption("manquante");
  await groupe(T.montant).getByLabel(T.motif, { exact: true }).fill("devis non reçu");
  await analyser.getByRole("button", { name: T.appliquer, exact: true }).click();
  await page.getByRole("tab", { name: T.cadrer, exact: true }).click();
  await perimetre.fill("Avant la reprise");
  await enregistrer.click();
  await avis.filter({ hasText: enregistree }).waitFor();
  assert.deepEqual(etat.versions.at(-1).etude.sources, [], "Sans source avant la reprise.");
  assert.equal(etat.versions.at(-1).etude.scenarios[0].postes.length, 2, "Deux postes avant la reprise.");
  await page.getByRole("button", { name: T.consulter(1), exact: true }).click();
  const revisionUne = page.locator('[data-studio-revision-consultee="1"][data-etat="ouverte"]');
  await revisionUne.waitFor();
  const creee = etat.versions.length + 1;
  etat.couperRelecture = true;
  await revisionUne.getByRole("button", { name: T.repartir, exact: true }).click();
  await revisionUne.locator("[data-studio-revision-confirmation]").getByRole("button", { name: T.confirmer, exact: true }).click();
  await page.getByText(T.creeeNonRelue(creee), { exact: true }).first().waitFor();
  assert.equal(etat.versions.length, creee, "La révision a été créée.");
  await relireBouton.waitFor();
  assert.equal(await enregistrer.isDisabled(), true, "Enregistrer est bloqué tant que la reprise n'est pas relue.");
  assert.equal(await revisionUne.getByRole("button", { name: T.repartir, exact: true }).isDisabled(), true, "Pas de second « Repartir » avant la relecture.");
  assert.equal(await page.locator('fieldset[data-studio-etude-reprise="a-relire"]').count(), 1, "Les champs paraissent bloqués.");
  assert.equal(await perimetre.isDisabled(), true);
  const ecritsReprise = ecritures().length;
  await capturer(page, `saisie-reprise-non-relue-${langue}-${largeur}`);
  await relireBouton.click();
  await page.waitForFunction(() => !document.querySelector("[data-studio-etude-relire]"));
  assert.equal(await perimetre.inputValue(), "Hors foncier", "Le cadre de la révision reprise.");
  await page.getByRole("tab", { name: T.donnees, exact: true }).click();
  await donnees.locator('[data-studio-etude-source="v-a"]').waitFor();
  await page.getByRole("tab", { name: T.analyser, exact: true }).click();
  assert.equal(await analyser.locator('[data-studio-poste="p2"]').count(), 0, "Les postes de la révision reprise.");
  await page.getByRole("tab", { name: T.cadrer, exact: true }).click();
  assert.equal(ecritures().length, ecritsReprise, "Relire n'écrit rien.");
  assert.equal(await perimetre.isDisabled(), false, "Les champs se débloquent après la relecture.");
  assert.equal(await enregistrer.isDisabled(), false);
  await perimetre.fill("Après une reprise relue");
  await enregistrer.click();
  await avis.filter({ hasText: enregistree }).waitFor();
  const apresReprise = ecritures().at(-1).corps;
  assert.equal(apresReprise.expectedRevision, creee, "Écrit sur la révision créée par la reprise.");
  assert.deepEqual(apresReprise.etude.sources, [{ id: "v-a", revision: "e-a", titre: "Source de recette A" }], "Les sources reprises restent.");
  assert.deepEqual(apresReprise.etude.scenarios[0].postes.map((x) => x.id), ["p1"], "Les postes repris restent.");
  assert.equal(await page.locator("[data-studio-etude-conflit]").count(), 0, "Aucun conflit avec sa propre reprise.");

  // Projet choisi, refus 500 (rien d'écrit), puis « Rester autonome » : l'étude reste autonome, aucune demande
  // ancienne ne la rattache au projet.
  etat.versions.splice(0, etat.versions.length, { etude: etude("Hors foncier"), le: "2026-12-20T09:00:00Z" });
  etat.demandes.clear();
  await page.goto(new URL(url, base).href);
  await page.getByRole("button", { name: T.ouvrir, exact: true }).click();
  await page.locator('[data-studio-revision="1"]').waitFor();
  await page.getByRole("tab", { name: T.cadrer, exact: true }).click();
  await cadrer.getByRole("button", { name: T.rattacher, exact: true }).click();
  await cadrer.getByLabel(T.projet, { exact: true }).selectOption("r01");
  await perimetre.fill("Projet choisi puis refus");
  etat.echouer = true;
  await enregistrer.click();
  await avis.filter({ hasText: T.echec }).waitFor();
  assert.equal(etat.versions.length, 1, "Rien n'a été écrit.");
  await cadrer.getByRole("button", { name: T.rester, exact: true }).click();
  await enregistrer.click();
  await avis.filter({ hasText: enregistree }).waitFor();
  assert.deepEqual(ecritures().at(-1).corps.etude.rattachement, { type: "autonome" });
  assert.equal(etat.versions.length, 2);
  assert.deepEqual(etat.versions.at(-1).etude.rattachement, { type: "autonome" }, "L'étude reste autonome.");

  // Une demande que le serveur refuse à chaque fois ne bloque pas les enregistrements suivants.
  await perimetre.fill("Refusée à chaque fois");
  etat.echecPersistant = true;
  await enregistrer.click();
  await avis.filter({ hasText: T.echec }).waitFor();
  await perimetre.fill("Après le refus persistant");
  await enregistrer.click();
  await avis.filter({ hasText: enregistree }).waitFor();
  assert.equal(etat.versions.at(-1).etude.perimetre, "Après le refus persistant");
}

/**
 * « Nouvelle étude » et « Ouvrir » ne font disparaître aucune saisie sans un choix : confirmation dès que la saisie n'est
 * pas enregistrée ou qu'un envoi est en cours (« Enregistrer d'abord », « Abandonner la saisie », « Annuler »), rappel
 * visible quand l'envoi n'aboutit pas, « Mes études » relue après l'abandon d'un envoi sans réponse.
 */
async function quitter(page, appels, etat, langue, largeur) {
  const T = L[langue];
  const Q = {
    fr: { nouvelle: "Commencer une nouvelle étude ?", autre: "Ouvrir une autre étude ?", dabord: "Enregistrer d’abord", abandonner: "Abandonner la saisie", annuler: "Annuler", continuer: "Continuer",
      non: "Votre saisie n’est pas enregistrée.", envoi: "Un enregistrement est en cours. Si vous abandonnez maintenant, il peut ne pas aboutir.",
      echec: "Le dernier enregistrement n’a pas abouti : votre saisie n’est gardée que sur cette page.", enregistree: "Votre étude est enregistrée.",
      brouillon: "Un formulaire est commencé : appliquez-le ou annulez-le pour l’enregistrer avec l’étude.",
      attendre: "Attendre l’enregistrement", formulaire: "Revenir au formulaire",
      nonConfirme: "L’enregistrement précédent n’a pas été confirmé. S’il a abouti, l’étude figure dans « Mes études ».",
      archivee: "Cette étude a été archivée entre-temps. Votre saisie est gardée : enregistrez de nouveau pour créer une nouvelle étude.",
    },
    en: { nouvelle: "Start a new study?", autre: "Open another study?", dabord: "Save first", abandonner: "Discard entry", annuler: "Cancel", continuer: "Continue",
      non: "Your input is not saved.", envoi: "A save is in progress. If you discard now, it may not complete.",
      echec: "The last save did not complete: your input is kept on this page only.", enregistree: "Your study is saved.",
      brouillon: "A form is in progress: apply or cancel it to save it with the study.",
      attendre: "Wait for the save", formulaire: "Back to the form",
      nonConfirme: "The previous save was not confirmed. If it completed, the study is listed under “My studies”.",
      archivee: "This study was archived in the meantime. Your input is kept: save again to create a new study.",
    },
  }[langue];
  const ecritures = () => appels.filter((a) => a.methode !== "GET");
  const listes = () => appels.filter((a) => a.methode === "GET" && a.pathname === "/studio06/api/etudes").length;
  const avis = page.locator("[data-studio-etude-avis]");
  const fenetre = page.locator("dialog.confirm-dialog");
  const nouvelle = page.locator("[data-studio-etude-nouvelle]");
  const ouvrir = page.getByRole("button", { name: T.ouvrir, exact: true });
  const cadrer = page.locator("#studio-economie-panneau-cadrer");
  const perimetre = cadrer.getByLabel(T.perimetre, { exact: true });
  const question = cadrer.locator("[data-studio-cadre-question]");
  const enregistrer = page.locator("[data-studio-etude-enregistrer]");
  const choisir = (nom) => fenetre.getByRole("button", { name: nom, exact: true }).click();
  const texte = (attendu) => fenetre.locator("[data-studio-quitter-saisie] p", { hasText: attendu }).first().waitFor();
  const fermee = () => fenetre.waitFor({ state: "detached" });
  const vue = async (nom) => {
    if (!captures) return;
    await mkdir(captures, { recursive: true });
    await page.screenshot({ path: join(captures, `quitter-${nom}-${langue}-${largeur}.png`) });
  };
  const repartir = async () => {
    etat.versions.splice(0, etat.versions.length, { etude: etude("Hors foncier"), le: "2026-12-20T09:00:00Z" });
    etat.demandes.clear();
    await page.goto(new URL(url, base).href);
    await ouvrir.waitFor();
  };
  const ouvrirEtude = async () => { await ouvrir.click(); await page.locator('[data-studio-revision="1"]').waitFor(); };

  // Rien à perdre : aucune question.
  await repartir();
  await nouvelle.click();
  assert.equal(await fenetre.count(), 0, "Étude vide : « Nouvelle étude » agit sans question.");
  await ouvrirEtude();
  assert.equal(await fenetre.count(), 0, "Rien de saisi : « Ouvrir » agit sans question.");

  // Étude jamais enregistrée, seul un formulaire est commencé : rien n'est dit enregistré.
  await nouvelle.click();
  await page.locator('[data-studio-economie-mode="session"]').waitFor();
  await page.locator('[data-studio-economie-onglet="donnees"]').click();
  await page.locator("[data-studio-territoire-ajouter]").click();
  await page.locator("[data-studio-diagnostic-formulaire] input").first().fill("Territoire commencé");
  await nouvelle.click();
  await fenetre.waitFor();
  assert.deepEqual(await fenetre.locator("[data-studio-quitter-saisie] p").allInnerTexts(), [Q.brouillon], "Seule la phrase du formulaire est dite.");
  await vue("jamais-enregistree");
  await choisir(Q.formulaire);
  await fermee();
  await page.waitForFunction(() => document.activeElement?.closest("[data-studio-diagnostic-formulaire]"));
  await repartir();
  await ouvrirEtude();

  // Saisie non enregistrée : trois choix ; « Annuler » et Échap gardent tout et n'envoient rien.
  await perimetre.fill("Saisie à garder");
  const avant = ecritures().length;
  await nouvelle.click();
  await fenetre.waitFor();
  assert.equal((await fenetre.locator("h2").innerText()).trim(), Q.nouvelle);
  await texte(Q.non);
  for (const nom of [Q.dabord, Q.abandonner, Q.annuler]) {
    const b = fenetre.getByRole("button", { name: nom, exact: true });
    assert.equal(await b.count(), 1, nom);
    assert.ok((await b.boundingBox()).height >= 44, `Cible de 44 px au moins : ${nom}`);
  }
  const principal = await fenetre.locator("[data-confirm]").evaluate((b) => { const s = getComputedStyle(b); return { texte: s.color, fond: s.backgroundColor }; });
  assert.notEqual(principal.fond, "rgba(0, 0, 0, 0)", "« Enregistrer d'abord » est le bouton principal.");
  assert.notEqual(principal.texte, principal.fond, "Son texte se lit.");
  assert.equal(await fenetre.locator("[data-alternative]").evaluate((b) => getComputedStyle(b).color), "rgb(255, 255, 255)", "« Abandonner la saisie » se lit sur le rouge.");
  await vue("non-enregistree");
  await choisir(Q.annuler);
  await fermee();
  await ouvrir.click();
  assert.equal((await fenetre.locator("h2").innerText()).trim(), Q.autre);
  await page.keyboard.press("Escape");
  await fermee();
  assert.equal(await perimetre.inputValue(), "Saisie à garder", "« Annuler » et Échap gardent la saisie.");
  assert.equal(ecritures().length, avant, "Rien n'est parti.");

  // « Abandonner la saisie » : l'étude est rouverte telle qu'enregistrée.
  await ouvrir.click();
  await choisir(Q.abandonner);
  await fermee();
  await page.waitForFunction(() => document.querySelector("[data-studio-cadre-perimetre]").value === "Hors foncier");
  assert.equal(ecritures().length, avant, "Abandonner n'écrit rien.");

  // « Enregistrer d'abord » : la révision est écrite, puis l'étude vide paraît.
  await perimetre.fill("Enregistrée avant de partir");
  await nouvelle.click();
  await choisir(Q.dabord);
  await fermee();
  assert.equal(etat.versions.at(-1).etude.perimetre, "Enregistrée avant de partir");
  assert.equal(etat.versions.length, 2);
  assert.equal(await perimetre.inputValue(), "", "La nouvelle étude est vide.");

  // Envoi en cours : la fenêtre le dit ; « Enregistrer d'abord » attend sa réponse et n'envoie pas deux fois.
  await repartir();
  await ouvrirEtude();
  await perimetre.fill("Envoi en cours");
  etat.retenir = true;
  await enregistrer.click();
  await attendreRetenue(etat);
  await nouvelle.click();
  await texte(Q.envoi);
  await vue("envoi");
  const unSeul = ecritures().length;
  await choisir(Q.attendre);
  assert.equal(await perimetre.inputValue(), "Envoi en cours", "Rien n'est effacé pendant l'attente.");
  liberer(etat);
  await fermee();
  assert.equal(await perimetre.inputValue(), "");
  assert.equal(ecritures().length, unSeul, "L'envoi en cours suffit : aucun second enregistrement.");
  assert.equal(etat.versions.at(-1).etude.perimetre, "Envoi en cours");

  // Envoi fini pendant que la fenêtre est ouverte : elle le dit et ne parle plus d'abandon.
  await repartir();
  await ouvrirEtude();
  await perimetre.fill("Envoi fini fenêtre ouverte");
  etat.retenir = true;
  await enregistrer.click();
  await attendreRetenue(etat);
  await nouvelle.click();
  await texte(Q.envoi);
  liberer(etat);
  await texte(Q.enregistree);
  assert.equal(await fenetre.getByRole("button", { name: Q.abandonner, exact: true }).count(), 0);
  await choisir(Q.continuer);
  await fermee();
  assert.equal(await perimetre.inputValue(), "");

  // Enregistrement qui n'aboutit pas : la fenêtre reste, le dit, rien n'est effacé ; un nouvel appui aboutit.
  await repartir();
  await ouvrirEtude();
  await perimetre.fill("Envoi sans suite");
  etat.echouer = true;
  await nouvelle.click();
  await choisir(Q.dabord);
  await fenetre.locator("[data-studio-quitter-echec]", { hasText: T.echec }).waitFor();
  await vue("echec");
  assert.equal(await perimetre.inputValue(), "Envoi sans suite", "La saisie reste.");
  await choisir(Q.annuler);
  await fermee();
  await avis.filter({ hasText: T.echec }).waitFor();
  await nouvelle.click();
  await texte(Q.echec);
  await choisir(Q.dabord);
  await fermee();
  assert.equal(etat.versions.at(-1).etude.perimetre, "Envoi sans suite");

  // Conflit : « Enregistrer d'abord » ne choisit pas à la place de la personne ; la page montre les deux versions.
  await repartir();
  await ouvrirEtude();
  etat.versions.push({ etude: { ...structuredClone(etat.versions[0].etude), perimetre: "Modifié ailleurs" }, le: "2026-12-22T11:45:00Z" });
  await perimetre.fill("Ma version avant de partir");
  await nouvelle.click();
  await choisir(Q.dabord);
  await fermee();
  await page.locator('[data-studio-etude-conflit="2"]').waitFor();
  assert.equal(await perimetre.inputValue(), "Ma version avant de partir");
  await nouvelle.click();
  await texte(Q.non);
  await choisir(Q.annuler);
  await fermee();

  // Étude jamais enregistrée, champ manquant : la fenêtre se referme et la page montre le champ.
  await repartir();
  await question.fill("Question sans périmètre");
  const sansEnvoi = ecritures().length;
  await ouvrir.click();
  await choisir(Q.dabord);
  await fermee();
  await page.waitForFunction(() => document.activeElement?.matches("[data-studio-cadre-perimetre]"));
  assert.equal(await question.inputValue(), "Question sans périmètre");
  assert.equal(ecritures().length, sansEnvoi);

  // Création sans réponse, puis abandon : l'étude a peut-être été créée ; « Mes études » est relue et l'écran le dit.
  await perimetre.fill("Création sans réponse");
  etat.perdre = true;
  await enregistrer.click();
  await avis.filter({ hasText: T.echec }).waitFor();
  const lues = listes();
  await nouvelle.click();
  await texte(Q.echec);
  await choisir(Q.abandonner);
  await fermee();
  await avis.filter({ hasText: Q.nonConfirme }).waitFor();
  assert.equal(await avis.getAttribute("data-ton"), "avertissement");
  await page.locator("[data-studio-etudes-economiques] strong", { hasText: "Question sans périmètre" }).waitFor();
  assert.equal(listes(), lues + 1, "La liste est relue une fois.");
  await capturer(page, `quitter-non-confirme-${langue}-${largeur}`);

  // Création dont l'étude a été archivée ailleurs : l'écran dit qu'un nouvel enregistrement en crée une autre, et c'est vrai.
  await question.fill("Création archivée ailleurs");
  await perimetre.fill("Hors foncier");
  etat.archivee = true;
  await enregistrer.click();
  await avis.filter({ hasText: Q.archivee }).waitFor();
  await enregistrer.click();
  await avis.filter({ hasText: new RegExp(`^${T.enregistre.replace(".", "\\.")}$`) }).waitFor();
  const [refusee, acceptee] = ecritures().slice(-2);
  assert.notEqual(acceptee.corps.creationId, refusee.corps.creationId, "Une autre création.");

  // Formulaire de poste commencé : il n'est pas dans l'étude ; « Revenir au formulaire » y ramène depuis un autre onglet, sans rien envoyer.
  await repartir();
  await ouvrirEtude();
  await page.getByRole("tab", { name: T.analyser, exact: true }).click();
  const analyser = page.locator("#studio-economie-panneau-analyser");
  await analyser.getByRole("button", { name: T.ajouterPoste, exact: true }).click();
  const libelle = analyser.getByLabel(T.libelle, { exact: true });
  await libelle.fill("Honoraires");
  const sansBrouillon = ecritures().length;
  await page.getByRole("tab", { name: T.cadrer, exact: true }).click();
  await nouvelle.click();
  await texte(Q.brouillon);
  assert.equal(await fenetre.getByRole("button", { name: Q.annuler, exact: true }).count(), 0, "« Annuler » ferait double emploi.");
  await vue("formulaire");
  await choisir(Q.formulaire);
  await fermee();
  await page.waitForFunction(() => document.activeElement?.closest("[data-studio-poste-formulaire]"));
  assert.equal(await libelle.inputValue(), "Honoraires", "Le formulaire commencé reste.");
  assert.equal(ecritures().length, sansBrouillon);
  await nouvelle.click();
  await choisir(Q.abandonner);
  await fermee();
  assert.equal(await libelle.count(), 0, "Le formulaire abandonné ne reste pas dans la nouvelle étude.");

  // Étude pas encore créée : la saisie revient quand on quitte la page puis qu'on y retourne ; « Nouvelle étude » l'oublie
  // après confirmation, et une étude créée n'est jamais resservie comme une étude neuve.
  const allerRetour = async () => {
    await page.locator('.studio-shell a[href="/studio/console"]').first().click();
    await perimetre.waitFor({ state: "detached" });
    await page.goBack();
    await perimetre.waitFor();
  };
  await repartir();
  await question.fill("Étude commencée");
  await perimetre.fill("Avant l'aller-retour");
  await allerRetour();
  assert.deepEqual([await question.inputValue(), await perimetre.inputValue()], ["Étude commencée", "Avant l'aller-retour"], "La saisie revient.");
  // Création sans réponse, puis aller-retour : le même identifiant repart, jamais une seconde étude.
  etat.perdre = true;
  await enregistrer.click();
  await avis.filter({ hasText: T.echec }).waitFor();
  await allerRetour();
  assert.equal(await question.inputValue(), "Étude commencée");
  await enregistrer.click();
  await avis.filter({ hasText: new RegExp(`^${T.enregistre.replace(".", "\\.")}$`) }).waitFor();
  const [perdueCreation, rejoueeCreation] = ecritures().slice(-2);
  assert.equal(rejoueeCreation.corps.creationId, perdueCreation.corps.creationId, "La même création est rejouée.");
  await allerRetour();
  assert.equal(await question.inputValue(), "", "Une étude créée ne revient pas comme une étude neuve.");
  await question.fill("Étude abandonnée");
  await nouvelle.click();
  await choisir(Q.abandonner);
  await fermee();
  await allerRetour();
  assert.equal(await question.inputValue(), "", "La saisie abandonnée ne revient pas.");

  // Adresse d'une étude : une saisie gardée est demandée avant d'être remplacée ; « Nouvelle étude » ne rouvre pas l'adresse.
  await question.fill("Gardée avant l'adresse");
  await page.evaluate(() => { history.pushState(null, "", "/studio/analyse-economique?etude=1"); dispatchEvent(new PopStateEvent("popstate")); });
  assert.equal((await fenetre.locator("h2").innerText()).trim(), Q.autre);
  await choisir(Q.abandonner);
  await fermee();
  await page.locator('[data-studio-revision="1"]').waitFor();
  await nouvelle.click();
  await page.waitForFunction(() => document.querySelector("[data-studio-cadre-question]").value === "");
  await page.waitForTimeout(400);
  assert.equal(await question.inputValue(), "", "L'étude de l'adresse ne se rouvre pas d'elle-même.");
}

/** Étude déjà créée : ce qui n'est pas enregistré, et le formulaire commencé, reviennent quand on quitte la page puis qu'on y retourne. */
async function revenir(page, appels, etat, langue, largeur) {
  const T = L[langue];
  const R = langue === "fr"
    ? { retrouvee: "Votre saisie est retrouvée. Elle n’est pas encore enregistrée.", nonRelue: "Relecture impossible. Votre saisie est gardée.", indisponible: "Étude indisponible.", comparer: "Comparer", publier: "Publier" }
    : { retrouvee: "Your input has been recovered. It is not saved yet.", nonRelue: "Reading back not possible. Your input is kept.", indisponible: "Study unavailable.", comparer: "Compare", publier: "Publish" };
  const ecritures = () => appels.filter((a) => a.methode !== "GET");
  const avis = page.locator("[data-studio-etude-avis]");
  const dit = (texte) => avis.filter({ hasText: new RegExp(`^${texte.replaceAll(".", "\\.")}$`) }).waitFor();
  const onglet = (id) => page.locator(`[data-studio-economie-onglet="${id}"]`);
  const perimetre = page.locator("[data-studio-cadre-perimetre]");
  const enregistrer = page.locator("[data-studio-etude-enregistrer]");
  const fenetre = page.locator("[data-studio-quitter-saisie]");
  const poste = page.locator("[data-studio-poste-formulaire]");
  const partir = async () => {
    await page.locator('.studio-shell a[href="/studio/console"]').first().click();
    await page.locator("[data-studio-analyse-economique]").waitFor({ state: "detached" });
  };
  const retourner = async () => { await page.goBack(); await page.locator("[data-studio-analyse-economique]").waitFor(); };
  const ouvrir = async () => {
    etat.versions.splice(0, etat.versions.length, { etude: etude("Hors foncier"), le: "2026-12-20T09:00:00Z" });
    etat.versions[0].etude.scenarios.push({ ...structuredClone(etat.versions[0].etude.scenarios[0]), id: "B", nom: "Variante B" });
    await page.goto(new URL(url, base).href);
    await page.getByRole("button", { name: T.ouvrir, exact: true }).click();
    await page.locator('[data-studio-revision="1"]').waitFor();
  };

  // Cadre modifié : l'étude revient ouverte, avec la saisie ; l'enregistrement part de la révision lue.
  await ouvrir();
  await perimetre.fill("Changé avant de partir");
  await partir();
  await retourner();
  await dit(R.retrouvee);
  assert.equal(await perimetre.inputValue(), "Changé avant de partir", "La saisie revient.");
  await capturer(page, `retour-saisie-${langue}-${largeur}`);
  await enregistrer.click();
  await dit(T.enregistre);
  assert.deepEqual([ecritures().at(-1).corps.expectedRevision, ecritures().at(-1).corps.etude.perimetre, etat.versions.length], [1, "Changé avant de partir", 2]);
  // Rien à enregistrer : la page revient vide, comme avant.
  await partir();
  await retourner();
  assert.equal(await perimetre.inputValue(), "", "Une étude enregistrée ne se rouvre pas d'elle-même.");

  // Poste commencé dans le second scénario : l'onglet, le scénario et le formulaire reviennent ; il s'applique et s'enregistre.
  await ouvrir();
  await onglet("analyser").click();
  await page.locator('[data-studio-scenario-onglet="B"]').click();
  await page.locator('[data-studio-poste-modifier="p1"]').click();
  await partir();
  await retourner();
  assert.equal(await poste.count(), 0, "Un formulaire ouvert sans rien y changer n'est pas gardé.");
  await ouvrir();
  await onglet("analyser").click();
  await page.locator('[data-studio-scenario-onglet="B"]').click();
  await page.locator('[data-studio-poste-modifier="p1"]').click();
  await poste.getByLabel(T.libelle, { exact: true }).fill("Gros œuvre repris");
  await partir();
  await retourner();
  await dit(R.retrouvee);
  assert.equal(await poste.getByLabel(T.libelle, { exact: true }).inputValue(), "Gros œuvre repris", "Le poste commencé revient.");
  assert.equal(await poste.isVisible(), true, "L'onglet quitté est affiché.");
  await capturer(page, `retour-poste-${langue}-${largeur}`);
  await poste.getByRole("button", { name: T.appliquer, exact: true }).click();
  await enregistrer.click();
  await dit(T.enregistre);
  assert.deepEqual(ecritures().at(-1).corps.etude.scenarios.map((s) => s.postes[0].libelle), ["Gros œuvre", "Gros œuvre repris"], "Le poste du second scénario seulement.");

  // Territoire, taux, plage et conclusion commencés.
  await ouvrir();
  await onglet("donnees").click();
  await page.locator("[data-studio-territoire-ajouter]").click();
  await page.locator("[data-studio-territoire-nom]").fill("Territoire commencé");
  await onglet("analyser").click();
  await page.locator("[data-studio-flux-taux]").fill("4");
  await onglet("comparer").click();
  await page.locator("[data-studio-sensibilite-basse]").fill("900");
  await onglet("publier").click();
  await page.locator("[data-studio-publier-redaction]").fill("Conclusion commencée");
  await partir();
  await retourner();
  await dit(R.retrouvee);
  assert.equal(await page.locator("[data-studio-publier-redaction]").inputValue(), "Conclusion commencée");
  await onglet("comparer").click();
  assert.equal(await page.locator("[data-studio-sensibilite-basse]").inputValue(), "900");
  await onglet("analyser").click();
  assert.equal(await page.locator("[data-studio-flux-taux]").inputValue(), "4");
  await onglet("donnees").click();
  assert.equal(await page.locator("[data-studio-territoire-nom]").inputValue(), "Territoire commencé");
  // Abandon voulu : plus rien ne revient.
  await page.locator("[data-studio-etude-nouvelle]").click();
  await fenetre.waitFor();
  await page.locator("dialog.confirm-dialog [data-alternative]").click();
  await fenetre.waitFor({ state: "detached" });
  await partir();
  await retourner();
  assert.equal(await page.locator("[data-studio-territoire-nom], [data-studio-etude-avis]").count(), 0, "Un formulaire abandonné ne revient pas.");

  // Enregistrée ailleurs pendant l'absence : le conflit est montré, rien n'est écrasé sans choix.
  await ouvrir();
  await perimetre.fill("Ma saisie");
  await partir();
  etat.versions.push({ etude: { ...structuredClone(etat.versions[0].etude), perimetre: "Écrit ailleurs" }, le: "2026-12-22T11:45:00Z" });
  const avant = ecritures().length;
  await retourner();
  await page.locator('[data-studio-etude-conflit="2"]').waitFor();
  assert.equal(await perimetre.inputValue(), "Ma saisie");
  assert.equal(ecritures().length, avant, "Rien n'est envoyé avant le choix.");
  await capturer(page, `retour-conflit-${langue}-${largeur}`);
  await page.locator("[data-studio-conflit-remplacer]").click();
  await dit(T.enregistre);
  assert.deepEqual([ecritures().at(-1).corps.expectedRevision, etat.versions.at(-1).etude.perimetre], [2, "Ma saisie"]);

  // Page quittée pendant un enregistrement qui aboutit : au retour, l'étude est dite enregistrée, sans conflit avec elle-même.
  await ouvrir();
  await perimetre.fill("Envoyée en partant");
  etat.retenir = true;
  await enregistrer.click();
  await attendreRetenue(etat);
  await partir();
  liberer(etat);
  for (let i = 0; i < 250 && etat.versions.length < 2; i += 1) await new Promise((r) => setTimeout(r, 20));
  await retourner();
  await dit(T.enregistre);
  assert.deepEqual([await perimetre.inputValue(), await page.locator("[data-studio-etude-conflit]").count(), etat.versions.length], ["Envoyée en partant", 0, 2]);

  // Serveur injoignable au retour : la saisie reste, « Relire l'étude » la rattache.
  await ouvrir();
  await perimetre.fill("Gardée sans réseau");
  await partir();
  etat.couperGet = true;
  await retourner();
  await dit(R.nonRelue);
  assert.equal(await perimetre.inputValue(), "Gardée sans réseau");
  await page.locator("[data-studio-etude-relire]").click();
  await dit(T.saisieEnCours);
  assert.equal(await perimetre.inputValue(), "Gardée sans réseau");
  // Adresse de cette même étude : elle est déjà ouverte, rien n'est demandé.
  await partir();
  await page.evaluate(() => { history.pushState(null, "", "/studio/analyse-economique?etude=1"); dispatchEvent(new PopStateEvent("popstate")); });
  await dit(R.retrouvee);
  assert.deepEqual([await perimetre.inputValue(), await fenetre.count()], ["Gardée sans réseau", 0]);

  // Étude devenue inaccessible : l'écran le dit et repart d'une étude vide.
  await partir();
  etat.refuserGet = true;
  await retourner();
  await dit(R.indisponible);
  assert.equal(await perimetre.inputValue(), "");
  etat.refuserGet = false;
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
      const etat = { retenir: false, liberer: null, echouer: false, perdre: false, autreApres: false, echecPersistant: false, refusees: new Set(), demandes: new Map(), versions: [{ etude: etude("Hors foncier"), le: "2026-12-20T09:00:00Z" }] };
      await intercepter(contexte, appels, etat);
      await verifier(page, appels, etat, langue, largeur);
      await quitter(page, appels, etat, langue, largeur);
      await revenir(page, appels, etat, langue, largeur);
    } catch (cause) {
      if (incidents.length) console.error("Erreurs de navigateur :", incidents);
      throw cause;
    } finally {
      await contexte.close();
    }
    assert.deepEqual(incidents, [], "Aucune erreur de navigateur attendue.");
    console.log(`Studio 06 · saisie gardée pendant l'enregistrement : cadre, sources, postes, échec, réponse perdue, reprise, conflits, rattachement choisi pendant l'envoi, double appui sur « Retirer », étude rattachée depuis un autre onglet, relecture coupée, « Relire » face à un autre onglet avec et sans frappe, écriture suivie d'un autre onglet, réponse perdue puis saisie changée, reprise non relue relue en entier, refus 500 puis « Rester autonome », refus persistant, bouton de rattachement, « Nouvelle étude » et « Ouvrir » avec confirmation, page quittée puis retrouvée avec sa saisie et ses formulaires vérifiés (${langue}, ${largeur} px).`);
  } finally {
    await navigateur.close();
  }
}
