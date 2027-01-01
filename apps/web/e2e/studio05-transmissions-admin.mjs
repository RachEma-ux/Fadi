// Recette de l'administration des transmissions Studio 05 sur l'interface construite, avec un serveur simulé. La preuve
// du serveur réel est dans apps/api/src/routes/analyse-sites-publications.test.ts (DB-3).
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";

const base = new URL(process.env.BASE_URL ?? "http://localhost:3001");
const captures = process.env.STUDIO05_CAPTURES;
const L = {
  fr: {
    titre: "Transmissions Studio 05", mfa: "La double authentification est obligatoire pour l’administration de la plateforme.",
    demande: (n) => `Demande ${n}`, reference: (p) => `Étude 2, publication ${p}, révision 1`, approuver: "Approuver", refuser: "Refuser", retirer: "Retirer",
    motif: "Motif (obligatoire pour refuser ou retirer)", manquant: "Écrivez le motif avant de refuser ou de retirer.", enregistree: "Décision enregistrée.",
    masque: "Non lisible par ce compte", soi: "Une transmission ne se tranche pas par la personne qui l’a proposée.",
    source: "Une source du rapport n’est plus autorisée à la consultation ou à l’export : la transmission ne peut pas être approuvée.",
    limite: ["À attester", "450 m²", "Règlement fictif.pdf", "Article 7", "01.03.2026", "Approuver cette demande atteste aussi cette limite."],
    limiteChangee: ["Non attestée", "450 m²", "Le document a changé depuis la publication : approuver n’attestera pas cette limite."],
    transition: "Cette décision ne peut plus passer à cet état.", aucune: "Aucune demande de transmission.", suite: "Afficher plus",
    approuvee: "Approuvée", refusee: "Refusée", retiree: "Retirée", incertaine: "Refusée ou retirée", supprime: "Projet supprimé", verifiee: "Empreinte vérifiée", copier: "Copier", copie: "Copié", proposee: "Proposée le 21.12.2026", conclusionMasquee: "Texte réservé aux comptes qui lisent le projet.",
  },
  en: {
    titre: "Studio 05 transmissions", mfa: null,
    demande: (n) => `Request ${n}`, reference: (p) => `Study 2, publication ${p}, revision 1`, approuver: "Approve", refuser: "Refuse", retirer: "Withdraw",
    motif: "Reason (required to refuse or withdraw)", manquant: "Enter the reason before refusing or withdrawing.", enregistree: "Decision saved.",
    masque: "Not readable by this account", soi: "A transmission cannot be decided by the person who proposed it.",
    source: "A report source is no longer authorised for viewing or export: the transmission cannot be approved.",
    limite: ["To be attested", "450 m²", "Règlement fictif.pdf", "Article 7", "01/03/2026", "Approving this request also attests this limit."],
    limiteChangee: ["Not attested", "450 m²", "The document has changed since the publication: approving will not attest this limit."],
    transition: "This decision can no longer move to this state.", aucune: "No transmission request.", suite: "Show more",
    approuvee: "Approved", refusee: "Refused", retiree: "Withdrawn", incertaine: "Refused or withdrawn", supprime: "Deleted project", verifiee: "Fingerprint verified", copier: "Copy", copie: "Copied", proposee: "Proposed on 21/12/2026", conclusionMasquee: "Text reserved for accounts that can read the project.",
  },
};

async function capturer(page, nom) {
  if (!captures) return;
  await mkdir(captures, { recursive: true });
  await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); window.scrollTo(0, 0); });
  await page.screenshot({ path: join(captures, `${nom}.png`), fullPage: true });
}

const EMPREINTE = "a".repeat(64);
const QUESTION = "Le site de recette convient-il au programme ?";
const MOTIF = "Source à requalifier avant une nouvelle proposition.";
const PROJET = "projet-recette-1", NOM = "Projet de recette";
const rapport = {
  etudeRevision: 1, projet: PROJET, empreinte: EMPREINTE,
  rapport: {
    cadre: { nom: "Étude de site de recette", question: QUESTION, territoire: "Commune de recette", phase: "Esquisse", scenario: "" },
    sources: [{ id: "source-recette", empreinte: "b".repeat(64), titre: "Couche de recette" }], recit: [],
    limites: { obligatoires: [], declarees: ["Données de recette, sans valeur réelle."] }, conclusion: null,
  },
};
const decision = (id, plus = {}) => ({
  id: String(id), decision: `s05-${id}`, etat: "non-validee", projet: PROJET, etude: "2", publication: String(id + 10), revision: 1, empreinte: EMPREINTE,
  creeLe: "2026-12-21T09:30:00Z", decideLe: null, motif: null, etudeArchivee: false, propre: false, rapport: null, references: "lisibles", conclusions: [],
  projetNom: NOM, projetEtat: "present", dejaApprouvee: null, ...plus,
});

// Champs exacts de `limite` dans la lecture d'administration ; `detail` est absent quand ce compte ne peut pas lire.
const limiteDemandee = (etat) => ({ etat, attestee: false, detail: {
  valeurM2: 450, documentNom: "Règlement fictif.pdf", reference: "Article 7", dateDocument: "2026-03-01", fichier: etat === "document-present" ? { id: "fichier-recette", etape: 1 } : null } });

function etatInitial() {
  return {
    mfa: true, concurrente: false,
    decisions: [
      decision(5, { conclusions: [{ id: "conclusion-15", source: {}, empreinte: "c".repeat(64) }] }),
      decision(4, { rapport, limite: limiteDemandee("document-present") }), decision(3, { propre: true, projetNom: null, projetEtat: "supprime" }), decision(2, { references: "source_reference_unavailable", limite: limiteDemandee("document-change") }),
      decision(1, { etat: "approuvee", decideLe: "2026-12-21T10:00:00Z" }),
    ],
  };
}

async function intercepter(context, appels, etat) {
  await context.route("**/*", async (route) => {
    const requete = route.request();
    const u = new URL(requete.url());
    if (u.origin !== base.origin) return route.abort();
    const { pathname } = u;
    const methode = requete.method();
    if (methode === "GET" && ((requete.isNavigationRequest() && /^\/admin(?:\/|$)/.test(pathname)) ||
      (/^(?:script|stylesheet|font|image|media|manifest)$/.test(requete.resourceType()) &&
        (/^\/(?:assets|polices|images|icons)\//.test(pathname) || /^\/[^/]+\.(?:ico|svg|png|webmanifest)$/.test(pathname))))) return route.continue();
    const corps = methode === "POST" ? requete.postDataJSON() : null;
    appels.push({ methode, pathname, search: u.search, corps });
    const json = (valeur, status = 200) => route.fulfill({ status, json: valeur });
    if (pathname === "/auth/me") return json({ id: "compte-recette-admin", email: "admin@example.invalid", displayName: "Administration", emailVerified: true, adminEnabled: true });
    if (pathname === "/notifications") return json({ seenAt: null, items: [] });
    if (pathname === "/notifications/invitations") return json({ invitations: [], emailVerified: true });
    if (pathname === "/health") return json({ ok: true });
    if (!pathname.startsWith("/studio05/api/decisions")) return json({ error: "not_found" }, 404);
    if (etat.mfa) return json({ error: "mfa_required", message: "Double authentification requise." }, 403);
    // Champs exacts de `vueAdmin` ; les champs propres à la simulation ne sortent pas de la liste.
    const vue = ({ rapport: _r, references: _f, conclusions: _c, limite: _l, ...d }) => d;
    if (pathname === "/studio05/api/decisions") {
      const filtre = u.searchParams.get("etat"), avant = u.searchParams.get("avant");
      const toutes = etat.decisions.filter((d) => (!filtre || d.etat === filtre) && (!avant || Number(d.id) < Number(avant)));
      const page = toutes.slice(0, 3);
      return json({ suite: toutes.length > 3 ? page.at(-1).id : null, decisions: page.map(vue) });
    }
    const d = etat.decisions.find((x) => x.id === pathname.split("/").at(-1));
    if (!d) return json({ error: "not_found" }, 404);
    if (methode === "POST") {
      if (d.propre) return json({ error: "four_eyes", message: "Refus." }, 422);
      if (etat.concurrente) { d.etat = "retiree"; d.motif = "Décision prise ailleurs."; d.decideLe = "2026-12-21T11:00:00Z"; }
      if (d.etat === "retiree" || (d.etat === "approuvee" && corps.etat === "approuvee")) return json({ error: "decision_transition", message: "Refus.", etat: d.etat }, 409);
      if (corps.etat === "approuvee" && d.references !== "lisibles") return json({ error: d.references, message: "Refus." }, 422);
      Object.assign(d, { etat: corps.etat, motif: corps.motif, decideLe: "2026-12-21T10:00:00Z", ...(corps.etat === "retiree" ? { dejaApprouvee: d.etat === "approuvee" } : {}) });
      return json({ id: d.id, decision: d.decision, etat: d.etat });
    }
    return json({ ...vue(d), etudes: [], conclusions: d.conclusions, publicationFigee: d.rapport, limite: d.limite ?? null, referencesCourantes: d.references });
  });
}

async function verifier(page, appels, etat, langue) {
  const T = L[langue];
  const largeur = page.viewportSize().width;
  const decisions = () => appels.filter((a) => a.methode === "POST");
  await page.goto(new URL("/admin/transmissions-studio05", base).href);
  await page.locator("[data-admin-mfa-required]").waitFor();
  if (T.mfa) assert.equal(await page.locator("[data-admin-mfa-required]").innerText(), T.mfa);
  etat.mfa = false;
  await page.reload();
  const admin = page.locator("[data-admin-transmissions-studio05]");
  await admin.waitFor();
  await page.getByRole("link", { name: T.titre, exact: true }).waitFor();
  await admin.locator('[data-admin-t05-ligne="5"]').waitFor();
  assert.equal(appels.filter((a) => a.pathname === "/studio05/api/decisions").at(-1).search, "?etat=non-validee");
  const detail = (n) => admin.locator(`[data-admin-t05-detail="${n}"]`);
  const etroit = largeur <= 720;
  const section = (n, nom) => detail(n).locator(`[data-admin-t05-section="${nom}"]`);
  const deplier = async (n, nom) => { if (await section(n, nom).getAttribute("open") === null) await section(n, nom).locator("summary").click(); };
  // Au téléphone, le détail remplace la liste : revenir d'abord à la liste.
  const revenir = async () => { const b = admin.locator("[data-admin-t05-retour]"); if (etroit && await b.count()) await b.click(); };
  const ouvrir = async (n) => { await revenir(); await admin.locator(`[data-admin-t05-ouvrir="${n}"]`).click(); await detail(n).waitFor(); };

  // Après une décision, le clavier reste sur le résultat annoncé, jamais en haut de la page.
  const clavierSurAvis = () => page.waitForFunction(() => document.activeElement?.hasAttribute("data-admin-t05-avis"));

  // Suite de la liste, par le curseur du serveur.
  assert.equal(await admin.locator("[data-admin-t05-ligne]").count(), 3);
  await admin.getByRole("button", { name: T.suite, exact: true }).click();
  await admin.locator('[data-admin-t05-ligne="2"]').waitFor();
  assert.equal(appels.filter((a) => a.pathname === "/studio05/api/decisions").at(-1).search, "?etat=non-validee&avant=3");
  assert.equal(await admin.locator("[data-admin-t05-suite]").count(), 0);

  // Projet non lisible : sections pliées, références montrées, rapport et texte de la conclusion absents.
  await ouvrir(5);
  assert.equal(await detail(5).locator("details").count(), 3);
  assert.equal(await detail(5).locator("details[open]").count(), 0, "Les sections de lecture sont pliées au départ.");
  assert.ok(await detail(5).locator("[data-admin-t05-approuver]").isVisible(), "La décision en attente reste ouverte.");
  assert.equal(await admin.locator(".admin-t05-liste").isVisible(), !etroit);
  if (etroit) {
    // Toucher une demande amène en haut de son détail ; le retour rend la ligne d'origine.
    await page.waitForFunction(() => { const r = document.querySelector("[data-admin-t05-retour]").getBoundingClientRect(); return r.top >= 0 && r.top < 300; });
    await revenir();
    await page.waitForFunction(() => document.activeElement?.getAttribute("data-admin-t05-ouvrir") === "5");
    await ouvrir(5);
  }
  await detail(5).getByText(T.reference(15), { exact: true }).waitFor();
  await detail(5).getByText(T.masque, { exact: true }).waitFor();
  await detail(5).getByText(T.proposee, { exact: true }).waitFor();
  await capturer(page, `t05-plie-${langue}-${largeur}`);
  await deplier(5, "conclusion");
  await detail(5).getByText(T.conclusionMasquee, { exact: true }).waitFor();
  await deplier(5, "references");
  await detail(5).getByText(T.verifiee, { exact: true }).waitFor();
  await detail(5).getByText(NOM, { exact: true }).waitFor();
  const copie = section(5, "references").locator("[data-admin-t05-copier]").last();
  assert.equal(await copie.innerText(), T.copier);
  await copie.click();
  await section(5, "references").getByText(T.copie, { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), EMPREINTE);
  const lu = await admin.innerText();
  assert.ok(![EMPREINTE, "c".repeat(64), PROJET].some((x) => lu.includes(x)), "Ni empreinte ni identifiant brut à l'écran.");

  // Le motif est obligatoire pour refuser : aucune requête sans motif, le champ reçoit le focus.
  await detail(5).getByRole("button", { name: T.refuser, exact: true }).click();
  await detail(5).getByText(T.manquant, { exact: true }).waitFor();
  assert.equal(decisions().length, 0);
  assert.equal(await page.evaluate(() => document.activeElement?.hasAttribute("data-admin-t05-motif")), true);
  await capturer(page, `t05-motif-${langue}-${largeur}`);
  const petites = await admin.locator("button:visible, summary:visible, .admin-nav a:visible").evaluateAll((els) => els
    .filter((e) => { const r = e.getBoundingClientRect(); return r.width < 44 || r.height < 43.99; }).map((e) => `${e.textContent} ${e.getBoundingClientRect().width}×${e.getBoundingClientRect().height}`));
  assert.deepEqual(petites, [], "Chaque cible fait au moins 44 px.");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "La page ne déborde pas.");
  await detail(5).getByLabel(T.motif, { exact: true }).fill(`  ${MOTIF} `);
  assert.equal(await detail(5).locator("[data-admin-t05-motif-manquant]").count(), 0);
  await detail(5).getByRole("button", { name: T.refuser, exact: true }).click();
  await admin.locator('[data-admin-t05-detail="5"][data-etat="retiree"]').waitFor();
  await detail(5).getByText(T.enregistree, { exact: true }).waitFor();
  await detail(5).getByText(MOTIF, { exact: true }).waitFor();
  await admin.locator('[data-admin-t05-ligne="5"]').waitFor({ state: "detached" });
  await clavierSurAvis();
  await detail(5).getByText(T.refusee, { exact: true }).waitFor();
  assert.deepEqual(decisions().at(-1).corps, { etat: "retiree", motif: MOTIF });
  assert.equal(await section(5, "decision").count(), 0, "Une demande refusée ne se rejoue pas.");
  await admin.locator('[data-admin-t05-ligne="5"]').waitFor({ state: "detached" });

  // Projet lisible : le rapport figé se lit, l'approbation n'exige pas de motif.
  // Sa limite et son document sont sous les yeux avant d'approuver.
  await ouvrir(4);
  const limite = async (n) => (await section(n, "limite").innerText()).replace(/\s+/g, " ");
  const texteLimite = await limite(4);
  for (const t of T.limite) assert.ok(texteLimite.includes(t), `${t} : ${texteLimite}`);
  assert.match(await section(4, "limite").locator("[data-admin-t05-document]").getAttribute("href"), /fichier-recette/);
  await deplier(4, "rapport");
  await detail(4).getByText(QUESTION, { exact: true }).waitFor();
  await capturer(page, `t05-rapport-${langue}-${largeur}`);
  await detail(4).getByRole("button", { name: T.approuver, exact: true }).click();
  await admin.locator('[data-admin-t05-detail="4"][data-etat="approuvee"]').waitFor();
  assert.deepEqual(decisions().at(-1).corps, { etat: "approuvee", motif: null });
  await clavierSurAvis();
  assert.notEqual(await section(4, "rapport").getAttribute("open"), null, "Une section ouverte le reste après la décision.");

  // Demande proposée par ce compte : ni approuver, ni refuser, la raison est visible sans rien déplier.
  await ouvrir(3);
  await detail(3).locator('[data-admin-t05-blocage="four_eyes"]').waitFor();
  assert.equal(await detail(3).locator("[data-admin-t05-blocage]").innerText(), T.soi);
  await deplier(3, "references");
  await detail(3).getByText(T.supprime, { exact: true }).waitFor();
  assert.ok(await detail(3).locator("[data-admin-t05-approuver]").isDisabled());
  assert.ok(await detail(3).locator("[data-admin-t05-retirer]").isDisabled());

  // Source retirée : approuver est fermé, refuser reste permis.
  await ouvrir(2);
  assert.equal(await detail(2).locator("[data-admin-t05-blocage]").innerText(), T.source);
  assert.ok(await detail(2).locator("[data-admin-t05-approuver]").isDisabled());
  assert.ok(await detail(2).locator("[data-admin-t05-retirer]").isEnabled());

  const texteChange = await limite(2);
  for (const t of T.limiteChangee) assert.ok(texteChange.includes(t), `${t} : ${texteChange}`);
  assert.equal(await section(2, "limite").locator("[data-admin-t05-document]").count(), 0);

  // Décision prise ailleurs entre-temps : le refus est dit, le détail relu montre l'état du serveur.
  etat.concurrente = true;
  await detail(2).getByLabel(T.motif, { exact: true }).fill(MOTIF);
  await detail(2).getByRole("button", { name: T.refuser, exact: true }).click();
  await detail(2).getByText(T.transition, { exact: true }).waitFor();
  await admin.locator('[data-admin-t05-detail="2"][data-etat="retiree"]').waitFor();
  // Le journal ne dit rien de cette décision : l'écran garde les deux mots.
  await detail(2).getByText(T.incertaine, { exact: true }).waitFor();
  await clavierSurAvis();
  etat.concurrente = false;

  // Retrait d'une transmission approuvée, avec motif.
  await admin.locator('[data-admin-t05-filtre="approuvee"]').click();
  await admin.locator('[data-admin-t05-ligne="1"]').getByText(T.approuvee, { exact: true }).waitFor();
  await ouvrir(1);
  await deplier(1, "decision");
  assert.equal(await detail(1).locator("[data-admin-t05-approuver]").count(), 0);
  assert.equal(await detail(1).locator("[data-admin-t05-retirer]").innerText(), T.retirer);
  await detail(1).getByRole("button", { name: T.retirer, exact: true }).click();
  await detail(1).getByText(T.manquant, { exact: true }).waitFor();
  await detail(1).getByLabel(T.motif, { exact: true }).fill(MOTIF);
  await detail(1).getByRole("button", { name: T.retirer, exact: true }).click();
  await admin.locator('[data-admin-t05-detail="1"][data-etat="retiree"]').waitFor();
  await detail(1).getByText(T.retiree, { exact: true }).waitFor();
  assert.deepEqual(decisions().at(-1).corps, { etat: "retiree", motif: MOTIF });
  assert.equal(decisions().length, 4);
  await capturer(page, `t05-retiree-${langue}-${largeur}`);

  // Toutes les demandes en attente sont tranchées, sauf celle que ce compte a proposée.
  etat.decisions = etat.decisions.filter((d) => !d.propre);
  await admin.locator('[data-admin-t05-filtre="non-validee"]').click();
  await admin.getByText(T.aucune, { exact: true }).waitFor();
}

for (const [langue, width] of [["fr", 1280], ["en", 1280], ["en", 390], ["fr", 390]]) {
  const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const contexte = await navigateur.newContext({
      viewport: { width, height: 900 }, deviceScaleFactor: captures ? 2 : 1, locale: langue === "fr" ? "fr-CH" : "en-GB", timezoneId: "Europe/Zurich", serviceWorkers: "block", permissions: ["clipboard-read", "clipboard-write"],
      storageState: { cookies: [], origins: [{ origin: base.origin, localStorage: [{ name: "fadi.langue", value: langue }] }] },
    });
    const page = await contexte.newPage();
    const appels = [], incidents = [];
    page.on("pageerror", (error) => incidents.push(error.message));
    const etat = etatInitial();
    await intercepter(contexte, appels, etat);
    try {
      await verifier(page, appels, etat, langue);
    } catch (cause) {
      if (incidents.length) console.error("Erreurs de navigateur :", incidents);
      throw cause;
    }
    assert.deepEqual(incidents, [], "Aucune erreur de navigateur attendue.");
    console.log(`Studio 05, administration des transmissions : liste, sections pliées, motif obligatoire, approbation, refus et retrait vérifiés (${langue}, ${width} px).`);
  } finally {
    await navigateur.close();
  }
}
