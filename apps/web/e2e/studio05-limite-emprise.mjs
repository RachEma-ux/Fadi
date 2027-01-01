#!/usr/bin/env node
/**
 * X-229, limite d'emprise au sol, sur la vraie API et sans réponse simulée : l'auteur la déclare dans Analyser avec son
 * document et sa page, propose la publication ; un administrateur qui lit la limite et son document approuve la demande ;
 * la page du projet la compare et nomme l'étude et la publication ; l'attestation tombe si le document, puis l'approbation
 * changent. Joué en français à 1280 px et en anglais à 390 px ; `ECRANS=tout` ajoute les deux autres combinaisons.
 * La base (`DATABASE_URL`, locale et jetable) ne sert qu'à nommer l'administrateur.
 *
 *   BASE_URL=http://localhost:3001 DATABASE_URL=postgresql://… OUT=atelier-captures/studio05-limite-emprise \
 *     node apps/web/e2e/studio05-limite-emprise.mjs
 */
import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import pg from "pg";
import { listeFamilles } from "./lib-sections-pliees.mjs";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/studio05-limite-emprise";
const BASE_DE_DONNEES = process.env.DATABASE_URL ?? "";
if (!["localhost", "127.0.0.1"].includes(new URL(BASE_DE_DONNEES).hostname)) throw new Error("DATABASE_URL doit désigner une base locale jetable");
mkdirSync(OUT, { recursive: true });

const TEXTES = {
  fr: {
    nonRenseignee: "Non renseignée", valeur: "Limite (m²)", document: "Document", reference: "Page ou article", date: "Date du document (facultatif)", jour: "01.03.2026",
    enregistrer: "Enregistrer la limite", surface: "Écrivez une surface supérieure à zéro.", fichier: "Choisissez le document qui fixe cette limite.", page: "Écrivez la page ou l’article.",
    declaree: "450 m² · Déclarée", attestee: "450 m² · Attestée", tombee: "450 m² · Attestation tombée",
    documentParti: "Le document a été remplacé ou retiré des sources du projet. La limite n’est plus que déclarée.",
    retrait: "L’approbation de la publication a été retirée. La limite n’est plus que déclarée.",
    masquee: "Limite et document non lisibles par ce compte : approuver n’attestera pas cette limite, elle restera déclarée.",
    aAttester: "À attester", approuver: "Approuver cette demande atteste aussi cette limite.", ouvrir: "Ouvrir le document", decidee: "Décision enregistrée.",
    outils: "Outils d’analyse", comparer: "Comparer",
    aucune: "Aucune limite approuvée pour ce projet.", attendue: "Une limite est déclarée, son approbation est attendue.",
    modifiee: "La limite ou son document a changé depuis l’approbation.", retiree: "Aucune limite retenue : l’approbation de la dernière a été retirée.",
    precedente: (e, p) => `Limite précédente : ${e} / Publication ${p} L’administrateur peut l’approuver de nouveau.`,
    remplacee: "La limite qui avait remplacé celle-ci ne tient plus : le projet n’en retient aucune.", reprendre: "Approuver de nouveau cette limite", reprise: "Limite approuvée de nouveau.",
    projet: (e, p) => `450 m² · Attestée Source : Règlement fictif.pdf, Article 7 Étude : ${e} / Publication ${p}`,
  },
  en: {
    nonRenseignee: "Not provided", valeur: "Limit (m²)", document: "Document", reference: "Page or article", date: "Document date (optional)", jour: "01/03/2026",
    enregistrer: "Save the limit", surface: "Enter an area greater than zero.", fichier: "Choose the document that sets this limit.", page: "Enter the page or article.",
    declaree: "450 m² · Declared", attestee: "450 m² · Attested", tombee: "450 m² · Attestation lapsed",
    documentParti: "The document was replaced or removed from the project sources. The limit is now only declared.",
    retrait: "The approval of the publication was withdrawn. The limit is now only declared.",
    masquee: "Limit and document not readable by this account: approving will not attest this limit, it will remain declared.",
    aAttester: "To be attested", approuver: "Approving this request also attests this limit.", ouvrir: "Open the document", decidee: "Decision saved.",
    outils: "Analysis tools", comparer: "Compare",
    aucune: "No approved limit for this project.", attendue: "A limit is declared, its approval is pending.",
    modifiee: "The limit or its document has changed since the approval.", retiree: "No limit in force: the approval of the latest one was withdrawn.",
    precedente: (e, p) => `Previous limit: ${e} / Publication ${p} The administrator can approve it again.`,
    remplacee: "The limit that replaced this one no longer holds: the project has no limit in force.", reprendre: "Approve this limit again", reprise: "Limit approved again.",
    projet: (e, p) => `450 m² · Attested Source: Règlement fictif.pdf, Article 7 Study: ${e} / Publication ${p}`,
  },
};
/** Code à usage unique du compte administrateur (RFC 6238), depuis le secret que l'API vient de lui remettre. */
function codeUnique(secret) {
  let bits = "";
  for (const c of secret.replace(/[\s=]/g, "").toUpperCase()) bits += "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0");
  const cle = Buffer.from((bits.match(/.{8}/g) ?? []).map((o) => parseInt(o, 2)));
  const pas = Buffer.alloc(8);
  pas.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const mac = createHmac("sha1", cle).update(pas).digest();
  return String((mac.readUInt32BE(mac[mac.length - 1] & 15) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
const DOCUMENT = "Règlement fictif.pdf", CONTENU = "contenu fictif";

const sql = new pg.Client({ connectionString: BASE_DE_DONNEES });
await sql.connect();
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

async function jouer(langue, largeur) {
  const T = TEXTES[langue];
  const essai = `${langue}-${largeur}-${randomUUID().slice(0, 8)}`;
  const anomalies = [];
  const compte = async (nom) => {
    const contexte = await navigateur.newContext({ viewport: { width: largeur, height: 900 }, deviceScaleFactor: process.env.ECRANS === "tout" ? 2 : 1, serviceWorkers: "block" });
    const email = `${nom}-${essai}@example.test`, motDePasse = randomBytes(18).toString("hex");
    assert.equal((await inscrireAvecContexte(contexte.request, BASE, { email, password: motDePasse })).status, 201);
    await contexte.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
    const page = await contexte.newPage();
    page.on("pageerror", (e) => anomalies.push(`${nom} : ${e.message}`));
    page.on("response", (r) => { if (r.url().startsWith(BASE) && r.status() >= 400) anomalies.push(`${nom} : ${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });
    const api = async (methode, chemin, data, statut = 200, entetes = {}) => {
      const r = await contexte.request.fetch(BASE + chemin, { method: methode, headers: { origin: BASE, ...entetes }, data });
      const texte = await r.text();
      assert.equal(r.status(), statut, `${methode} ${chemin} : ${texte.slice(0, 300)}`);
      return texte ? JSON.parse(texte) : null;
    };
    return { contexte, page, api, email, motDePasse };
  };
  const capture = async (page, nom, bloc) => {
    await page.setViewportSize({ width: largeur, height: 2600 });
    await page.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });
    await bloc.screenshot({ path: `${OUT}/${nom}-${langue}-${largeur}.png` });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${nom} : la page ne défile pas de côté`);
    await page.setViewportSize({ width: largeur, height: 900 });
  };
  const attendre = (bloc, texte) => bloc.filter({ hasText: new RegExp(texte.split(/\s+/).map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s*"), "u") }).waitFor();

  const auteur = await compte("auteur"), admin = await compte("admin");
  await sql.query("UPDATE users SET platform_role = 'admin' WHERE email = $1", [admin.email]);
  const { secret } = await admin.api("POST", "/auth/me/mfa/setup");
  await admin.api("POST", "/auth/me/mfa/enable", { password: admin.motDePasse, code: codeUnique(secret) });

  // --- Une étude fictive rattachée à un projet qui a un document dans ses sources.
  const nomEtude = "Étude fictive " + langue;
  const projet = await auteur.api("POST", "/projects", { code: "X229-" + essai.slice(-6), name: "Projet fictif" }, 201);
  const deposer = (contenu) => auteur.api("POST", `/projects/${projet.id}/steps/1/files`, Buffer.from(contenu), 201,
    { "X-File-Name": encodeURIComponent(DOCUMENT), "Content-Type": "application/octet-stream" });
  const { file } = await deposer(CONTENU);
  const cadre = { nom: nomEtude, territoire: "Territoire fictif", question: "Question fictive ?", scenario: "A", phase: "Opportunité" };
  const configurationEtude = {
    schema: "studio05-brouillon/1", cadre, revision: 0, references: [], poids: [0, 0, 0, 0], contraintes: true, mode: "Environnemental", vue: "Perspective",
    couleurs: { Bâti: "#c8c0b4", Végétation: "#a1b59a", Eau: "#b5d3d6", Voirie: "#e5e2db" }, recit: [],
  };
  const { id } = await auteur.api("POST", "/studio05/api/studies", { creationId: randomUUID(), sources: [], configuration: configurationEtude }, 201);
  const etude = `/studio05/api/studies/${id}`;
  await auteur.api("PUT", `${etude}/rattachement`, { projectId: projet.id });

  const page = auteur.page;
  const limite = page.locator('[data-analyser-section="limite-emprise"]');
  const analyser = async () => {
    await page.goto(BASE + "/studio/analyse-sites?onglet=cadrer");
    const etudes = page.locator("[data-etudes-section]");
    await etudes.locator(":scope > summary").click();
    const choix = etudes.locator("select");
    await choix.locator("option").filter({ hasText: nomEtude }).waitFor({ state: "attached" });
    await choix.selectOption({ label: nomEtude });
    await etudes.getByRole("button", { name: langue === "fr" ? "Ouvrir" : "Open", exact: true }).first().click();
    await page.locator(".analyse-sites header").getByText(nomEtude, { exact: true }).waitFor();
    await page.locator('.analyse-sites nav a[href*="onglet=analyser"]').click();
    await (await listeFamilles(page.locator(".analyse-sites"))).locator("button").filter({ hasText: "13 · " }).click();
    await limite.waitFor();
  };
  const resume = (texte) => attendre(limite.locator(".as-section-ligne"), texte);
  const duProjet = async (texte, nom) => {
    await page.goto(`${BASE}/studio/projets/${projet.id}`);
    const outils = page.getByRole("region", { name: T.outils, exact: true });
    const site = outils.locator("[data-studio-analyse-site]"), economie = outils.locator("[data-studio-analyse-economique]");
    await site.locator("summary").click();
    await attendre(site.locator("[data-studio-limite-projet]"), texte);
    await economie.locator(":scope > summary").click();
    await economie.locator('[data-studio-comparaison-champ="emprise"]').first().fill("300");
    await economie.locator('[data-studio-comparaison-champ="emprise"]').last().fill("500");
    await economie.getByRole("button", { name: T.comparer, exact: true }).click();
    // La même phrase dans la comparaison que dans « Site du projet ».
    const critere = economie.locator('[data-studio-comparaison-ligne="site"]');
    await attendre(critere, texte.replace(/^450 m² · \S+ /, ""));
    if (nom) { await capture(page, nom + "-site", site); await capture(page, nom + "-comparaison", economie); }
  };

  // --- Déclarer : aucune valeur proposée, rien ne s'enregistre sans document ni page.
  await analyser();
  await resume(T.nonRenseignee);
  assert.equal(await limite.getByLabel(T.valeur, { exact: true }).inputValue(), "");
  await limite.getByRole("button", { name: T.enregistrer, exact: true }).click();
  for (const erreur of [T.surface, T.fichier, T.page]) await limite.getByText(erreur, { exact: true }).waitFor();
  await capture(page, "analyser-erreurs", limite);
  await limite.getByLabel(T.valeur, { exact: true }).fill("450");
  await limite.getByRole("combobox").selectOption({ label: DOCUMENT });
  await limite.getByLabel(T.reference, { exact: true }).fill("Article 7");
  await limite.getByLabel(T.date, { exact: true }).fill(T.jour);
  await limite.getByRole("button", { name: T.enregistrer, exact: true }).click();
  await resume(T.declaree);
  await capture(page, "analyser-declaree", limite);
  const revision = async () => (await auteur.api("GET", etude)).revision;
  const lue = await auteur.api("GET", `${etude}/versions/${await revision()}/limite-emprise`);
  assert.deepEqual(lue.limite, { valeurM2: 450, fichier: file.id, documentNom: DOCUMENT, reference: "Article 7", dateDocument: "2026-03-01" });
  await duProjet(T.aucune);

  // --- Proposer, puis lire la demande avec un compte qui n'a pas accès au projet.
  const { id: publication } = await auteur.api("POST", `${etude}/publications`, { requestId: randomUUID(), revision: await revision(), conclusion: null, limites: [] }, 201);
  const { id: demande } = await auteur.api("POST", `${etude}/publications/${publication}/transmissions`, { requestId: randomUUID(), conclusion: false }, 201);
  await duProjet(T.attendue, "projet-attendue");
  const detail = admin.page.locator(`[data-admin-t05-detail="${demande}"]`);
  const section = detail.locator('[data-admin-t05-section="limite"]');
  const ouvrirDemande = async () => {
    await admin.page.goto(BASE + "/admin/transmissions-studio05");
    await admin.page.locator(`[data-admin-t05-ouvrir="${demande}"]`).click();
    await detail.waitFor();
  };
  await ouvrirDemande();
  await section.getByText(T.masquee, { exact: true }).waitFor();
  await capture(admin.page, "demande-masquee", section);

  // --- Membre du projet : la limite et son document sont sous ses yeux ; l'approbation atteste.
  const invite = await auteur.api("POST", `/projects/${projet.id}/members`, { email: admin.email, role: "editeur" }, 202);
  await admin.api("POST", `/notifications/invitations/${invite.invitation.id}/accept`, {});
  await ouvrirDemande();
  await attendre(section, T.aAttester);
  await section.getByText(T.approuver, { exact: true }).waitFor();
  const [telechargement] = await Promise.all([admin.page.waitForEvent("download"), section.getByRole("link", { name: T.ouvrir, exact: true }).click()]);
  assert.equal(readFileSync(await telechargement.path(), "utf8"), CONTENU);
  await capture(admin.page, "demande-a-attester", detail);
  await detail.locator("[data-admin-t05-approuver]").click();
  await detail.getByText(T.decidee, { exact: true }).waitFor();
  await admin.page.locator(`[data-admin-t05-detail="${demande}"][data-etat="approuvee"]`).waitFor();
  await section.locator("summary").click();
  await attendre(section, T.attestee.split(" · ")[1]);
  await capture(admin.page, "demande-attestee", section);
  await analyser();
  await resume(T.attestee);
  await capture(page, "analyser-attestee", limite);
  await duProjet(T.projet(nomEtude, publication), "projet-attestee");

  // --- Le document quitte les sources, puis revient à l'identique.
  await auteur.api("DELETE", `/projects/${projet.id}/steps/1/files/${file.id}`, undefined, 204);
  await analyser();
  await resume(T.tombee);
  await limite.getByText(T.documentParti, { exact: true }).waitFor();
  await capture(page, "analyser-document", limite);
  await duProjet(T.modifiee, "projet-modifiee");
  await deposer(CONTENU);
  await analyser();
  await resume(T.attestee);

  // --- Une approbation plus récente la remplace, puis est retirée : la précédente est nommée, elle ne revient qu'approuvée de nouveau.
  const seconde = await auteur.api("POST", `${etude}/publications`, { requestId: randomUUID(), revision: await revision(), conclusion: "Conclusion fictive.", limites: [] }, 201);
  const { id: demande2 } = await auteur.api("POST", `${etude}/publications/${seconde.id}/transmissions`, { requestId: randomUUID(), conclusion: false }, 201);
  await admin.api("POST", `/studio05/api/decisions/${demande2}`, { etat: "approuvee", motif: null });
  await duProjet(T.projet(nomEtude, seconde.id));
  await admin.api("POST", `/studio05/api/decisions/${demande}/limite`, {}, 409);
  await admin.api("POST", `/studio05/api/decisions/${demande2}`, { etat: "retiree", motif: "Motif fictif." });
  await duProjet(T.retiree, "projet-precedente");
  await attendre(page.locator("[data-studio-limite-projet]"), T.precedente(nomEtude, publication));
  await admin.page.goto(BASE + "/admin/transmissions-studio05");
  await admin.page.locator('[data-admin-t05-filtre="approuvee"]').click();
  await admin.page.locator(`[data-admin-t05-ouvrir="${demande}"]`).click();
  await section.getByText(T.remplacee, { exact: true }).waitFor();
  await capture(admin.page, "demande-a-reprendre", detail);
  await section.getByRole("button", { name: T.reprendre, exact: true }).click();
  await detail.getByText(T.reprise, { exact: true }).waitFor();
  await duProjet(T.projet(nomEtude, publication));

  // --- Le nom du document suit le droit d'export du projet, relu à chaque lecture, y compris pour l'auteur d'une étude.
  const membre = await compte("membre");
  const { invitation } = await auteur.api("POST", `/projects/${projet.id}/members`, { email: membre.email, role: "editeur" }, 202);
  await membre.api("POST", `/notifications/invitations/${invitation.id}/accept`, {});
  const { id: sienne } = await membre.api("POST", "/studio05/api/studies", { creationId: randomUUID(), sources: [], configuration: configurationEtude }, 201);
  const siennes = `/studio05/api/studies/${sienne}`;
  await membre.api("PUT", `${siennes}/rattachement`, { projectId: projet.id });
  const { revision: portee } = await membre.api("PUT", siennes, { requestId: randomUUID(), expectedRevision: 1, sources: [], configuration: configurationEtude,
    limiteEmprise: { valeurM2: 450, fichier: (await auteur.api("GET", `${etude}/versions/${await revision()}/limite-emprise`)).limite.fichier, reference: "Article 7", dateDocument: null } });
  const { id: saPublication } = await membre.api("POST", `${siennes}/publications`, { requestId: randomUUID(), revision: portee, conclusion: null, limites: [] }, 201);
  const lectures = [`/projects/${projet.id}/limite-emprise`, siennes, `${siennes}/versions/${portee}`, `${siennes}/versions/${portee}/export`,
    `${siennes}/publications/${saPublication}`, `${siennes}/versions/${portee}/limite-emprise`];
  const { rows: [{ id: idMembre }] } = await sql.query("SELECT id FROM users WHERE email = $1", [membre.email]);
  for (const canExport of [true, false, true]) {
    await auteur.api("PATCH", `/projects/${projet.id}/members/${idMembre}`, { role: "lecteur", canExport });
    const nommees = [];
    for (const chemin of lectures) if (JSON.stringify(await membre.api("GET", chemin)).includes(DOCUMENT)) nommees.push(chemin);
    assert.deepEqual(nommees, canExport ? lectures : [], "Lectures qui nomment le document");
    const { limite: servie } = await membre.api("GET", lectures[0]);
    assert.deepEqual([servie.valeurM2, servie.reference, servie.documentNom], [450, "Article 7", canExport ? DOCUMENT : "Nom non montré"]);
  }

  // --- L'approbation est retirée : l'attestation tombe, avec sa raison.
  await admin.api("POST", `/studio05/api/decisions/${demande}`, { etat: "retiree", motif: "Motif fictif." });
  await analyser();
  await resume(T.tombee);
  await limite.getByText(T.retrait, { exact: true }).waitFor();
  await capture(page, "analyser-retrait", limite);
  await duProjet(T.retiree, "projet-retiree");

  // Le programme du projet demande les catalogues Harmonie, que toutes les bases jetables n'ont pas ; il a ses propres recettes.
  assert.deepEqual(anomalies.filter((a) => !/ 503 GET \/projects\/[^/]+\/programme$/.test(a)), []);
  await auteur.contexte.close();
  await admin.contexte.close();
  console.log(`✓ limite d'emprise au sol : ${langue} ${largeur}`);
}

try {
  const combinaisons = process.env.ECRANS === "tout" ? [["fr", 1280], ["en", 390], ["fr", 390], ["en", 1280]] : [["fr", 1280], ["en", 390]];
  for (const [langue, largeur] of combinaisons) await jouer(langue, largeur);
} finally {
  await navigateur.close();
  await sql.end();
}
