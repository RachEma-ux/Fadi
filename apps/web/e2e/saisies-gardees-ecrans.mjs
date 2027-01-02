/**
 * Recette « ce qui n'est pas encore enregistré se voit et se garde » : un arbitrage Harmonie, un commentaire, une réponse, une
 * invitation, une conversation, une demande ou un message commencés se retrouvent après un passage par un autre écran, et
 * l'accueil du projet les compte au lieu d'annoncer que rien n'attend. Une fois envoyés, ils disparaissent.
 *
 * Aucune attente fixe : une réponse lente est retenue par la recette puis rendue. Chaque passage crée son compte et ses
 * projets, puis les supprime.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/saisies-ecrans node apps/web/e2e/saisies-gardees-ecrans.mjs
 */
import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { ouvrirSectionsPliables } from "./lib-sections-pliables.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/saisies-ecrans";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};
const TEXTES = {
  fr: { contactEnregistre: "Contact enregistré", un: "1 saisie à reprendre", plusieurs: (n) => `${n} saisies à reprendre`, rien: "Aucun envoi en attente", ecart: /Adaptation proposée ou motif : modifié entre-temps. La fiche contient maintenant « Sa version »\. Votre saisie est gardée/, vide: /La fiche contient maintenant « Sa version »\. Vous l’aviez laissé vide/ },
  en: { contactEnregistre: "Contact saved", un: "1 entry to resume", plusieurs: (n) => `${n} entries to resume`, rien: "No uploads pending", ecart: /changed in the meantime. The record now contains “Sa version”\. Your entry is kept/, vide: /The record now contains “Sa version”\. You had left it empty/ },
};
const navigateur = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined }));

async function passage(largeur, langue) {
  const nom = `${largeur} ${langue}`, t = TEXTES[langue];
  const ctx = await navigateur.newContext({ viewport: { width: largeur, height: 900 }, serviceWorkers: "block" });
  await ouvrirSectionsPliables(ctx);
  await ctx.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  const erreurs = [], dialogues = [];
  let refuserSortie = false;
  page.on("pageerror", (e) => erreurs.push(e.message));
  page.on("dialog", (d) => { dialogues.push(d.type()); void (refuserSortie ? d.dismiss() : d.accept()); });
  const api = async (m, chemin, data) => {
    const r = await ctx.request.fetch(`${BASE}${chemin}`, { method: m, headers: { origin: BASE }, ...(data === undefined ? {} : { data }) });
    return { status: r.status(), body: await r.json().catch(() => null) };
  };
  const projets = [];
  /** Change d'écran dans l'application, sans recharger la page. */
  const aller = (chemin) => page.evaluate((c) => { history.pushState({}, "", c); dispatchEvent(new PopStateEvent("popstate")); }, chemin);
  const etape = async (titre, faire) => {
    try { await faire(); } catch (e) {
      check(`${nom} · ${titre} : étape complète`, false, String(e?.message ?? e).split("\n").slice(0, 3).join(" "));
      await page.screenshot({ path: `${OUT}/arret-${titre.replace(/\W+/g, "-")}-${largeur}-${langue}.png` }).catch(() => undefined);
      await page.unrouteAll({ behavior: "ignoreErrors" });
    }
  };
  try {
    await inscrireAvecContexte(ctx.request, BASE, { email: `saisies-${largeur}-${langue}-${Date.now()}@example.com`, password: randomBytes(18).toString("hex") });
    const pid = (await api("POST", "/projects", { code: "SG", name: "Essai des saisies gardées" })).body.id;
    projets.push(pid);
    const chemin = { accueil: `/projets/${pid}`, etape: (n) => `/projets/${pid}?module=parcours&etape=${n}`, collaboration: `/projets/${pid}?module=collaboration` };
    const tuile = page.locator(".dossier-status-strip > div").nth(2).locator("strong");
    const annonce = async (attendu) => { await aller(chemin.accueil); return tuile.filter({ hasText: attendu }).waitFor().then(() => true, async () => { console.log(`  (tuile : ${await tuile.textContent().catch(() => "absente")})`); return false; }); };
    const nouveau = page.locator(".step-comments form.comment-form").last();
    const carte = page.locator("[data-proposal]").first();
    const champs = { notes: "textarea >> nth=0", owner: "input >> nth=0", link: "input >> nth=1", proof: "textarea >> nth=1" };
    const saisi = async () => Object.fromEntries(await Promise.all(Object.entries(champs).map(async ([k, s]) => [k, await carte.locator(s).inputValue()])));
    const ARBITRAGE = { notes: "Garder l'accès au nord", owner: "Bureau A", link: "F-12", proof: "Revue 3" };

    await etape("Parcours", async () => {
      await page.goto(`${BASE}${chemin.etape(2)}`);
      await carte.waitFor();
      await carte.locator("button[aria-controls]").click();
      for (const [k, s] of Object.entries(champs)) await carte.locator(s).fill(ARBITRAGE[k]);
      check(`${nom} · accueil : un arbitrage commencé est annoncé « ${t.un} »`, await annonce(t.un));
      await tuile.evaluate((e) => e.scrollIntoView({ block: "center" }));
      await page.screenshot({ path: `${OUT}/tuile-une-${largeur}-${langue}.png` });
      await aller(chemin.etape(2));
      await nouveau.locator("textarea").fill("Commentaire commencé");
      await nouveau.locator("[data-comment-audience]").check();
      check(`${nom} · accueil : deux saisies sont comptées`, await annonce(t.plusieurs(2)));
      await aller(chemin.etape(3));
      await page.waitForFunction(() => /03/.test(document.querySelector(".step-comments form.comment-form:last-of-type label")?.textContent ?? ""));
      check(`${nom} · une autre étape ne reçoit pas le commentaire`, (await nouveau.locator("textarea").inputValue()) === "");
      await aller(chemin.etape(2));
      await carte.locator("details.h7-editor[open]").waitFor();
      check(`${nom} · Harmonie : les quatre champs se retrouvent, ouverts`, JSON.stringify(await saisi()) === JSON.stringify(ARBITRAGE), JSON.stringify(await saisi()));
      check(`${nom} · commentaire : texte et audience se retrouvent`, (await nouveau.locator("textarea").inputValue()) === "Commentaire commencé" && await nouveau.locator("[data-comment-audience]").isChecked());

      const avant = dialogues.length;
      await page.reload();
      await carte.waitFor();
      check(`${nom} · recharger demande confirmation`, dialogues.slice(avant).includes("beforeunload"), dialogues.slice(avant).join(","));
      check(`${nom} · une fois rechargé, rien ne reste à reprendre`, await annonce(t.rien));
    });

    await etape("Arbitrage changé ailleurs", async () => {
      await aller(chemin.etape(2));
      await carte.waitFor();
      const id = await carte.getAttribute("data-proposal");
      await carte.locator("button[aria-controls]").click();
      await carte.locator(champs.notes).fill("Ma version");
      const r = await api("POST", `/projects/${pid}/steps/2/harmonie/${encodeURIComponent(id)}`, { status: "retained", notes: "Sa version", owner: "Autre personne", link: "", proof: "" });
      check(`${nom} · l'autre appareil écrit`, r.status === 200, String(r.status));
      // Un champ de l'étape enregistré ici : la réponse porte aussi l'arbitrage de l'autre appareil.
      await page.locator("#biz-f1").fill("Zone I");
      await page.locator("#biz-f1").press("Enter");
      await carte.locator(".avis-champ").filter({ hasText: t.ecart }).waitFor();
      check(`${nom} · Harmonie : la valeur changée ailleurs est dite, ma saisie reste`, (await saisi()).notes === "Ma version");
      check(`${nom} · Harmonie : un champ que je n'ai pas touché prend la valeur de l'autre appareil, sans avis`, (await saisi()).owner === "Autre personne" && (await carte.locator(".avis-champ").count()) === 1);
      check(`${nom} · Harmonie : l'avis est juste sous sa case`, await carte.locator(champs.notes).evaluate((e) => { const c = e.getBoundingClientRect(), b = document.getElementById(e.getAttribute("aria-describedby")).getBoundingClientRect(); return b.top >= c.bottom - 1 && b.top - c.bottom < 24 && Math.abs(b.left - c.left) < 4; }));
      await carte.locator(".avis-champ").first().evaluate((e) => e.scrollIntoView({ block: "center" }));
      await page.screenshot({ path: `${OUT}/harmonie-ecart-${largeur}-${langue}.png` });
      await carte.locator(champs.notes).fill("");
      check(`${nom} · Harmonie : un champ vidé est dit vide, pas « gardé »`, await carte.locator(".avis-champ").filter({ hasText: t.vide }).waitFor().then(() => true, () => false));
      await carte.locator(champs.notes).fill("Ma version");
      const [reponse] = await Promise.all([page.waitForResponse((x) => x.request().method() === "POST" && x.url().includes("/harmonie/")), carte.locator("form button[type=submit]").click()]);
      check(`${nom} · Harmonie : valider de nouveau enregistre ma version`, reponse.status() === 200);
      const servie = (await api("GET", `/projects/${pid}/steps`)).body.find((s) => s.number === 2).proposals.find((p) => p.id === id).decision;
      check(`${nom} · Harmonie : le serveur a mon texte et le responsable de l'autre appareil`, servie.notes === "Ma version" && servie.owner === "Autre personne", JSON.stringify([servie.notes, servie.owner]));
      check(`${nom} · accueil : rien n'attend plus`, await annonce(t.rien));
    });

    await etape("Commentaire publié en changeant d'écran", async () => {
      await aller(chemin.etape(2));
      await nouveau.locator("textarea").fill("Publié en partant");
      let rendre;
      const decision = new Promise((ok) => { rendre = ok; });
      let recue;
      const arrivee = new Promise((ok, ko) => { const m = setTimeout(() => ko(new Error("le commentaire n'est pas parti")), 15_000); recue = () => { clearTimeout(m); ok(); }; });
      const posts = [];
      const motif = `**/projects/${pid}/collaboration/comments`;
      const retenir = async (r) => {
        if (r.request().method() !== "POST") return r.fallback();
        posts.push(r.request().postDataJSON());
        const reponse = await r.fetch();
        recue();
        await decision;
        return r.fulfill({ response: reponse });
      };
      await page.route(motif, retenir);
      await nouveau.locator("button[type=submit]").click();
      await arrivee;
      await aller(chemin.accueil);
      await tuile.waitFor();
      await aller(chemin.etape(2));
      await nouveau.waitFor();
      check(`${nom} · commentaire en route : son bouton n'en publie pas un second`, await nouveau.locator("button[type=submit]").isDisabled());
      refuserSortie = true;
      const avantRoute = dialogues.length;
      await page.evaluate(() => window.location.reload());
      for (const fin = Date.now() + 10_000; dialogues.length === avantRoute && Date.now() < fin;) await page.waitForTimeout(50);
      refuserSortie = false;
      check(`${nom} · commentaire en route : recharger demande confirmation, le texte est encore là`, dialogues.slice(avantRoute).includes("beforeunload") && (await nouveau.locator("textarea").inputValue()) === "Publié en partant", dialogues.slice(avantRoute).join(","));
      await aller(chemin.accueil);
      rendre();
      check(`${nom} · commentaire accepté écran fermé : plus rien à reprendre`, await annonce(t.rien));
      await aller(chemin.etape(2));
      await page.locator(".step-comments .comment", { hasText: "Publié en partant" }).waitFor();
      check(`${nom} · commentaire accepté écran fermé : le champ est vide, un seul commentaire`, (await nouveau.locator("textarea").inputValue()) === "" && posts.length === 1 && (await page.locator(".step-comments .comment", { hasText: "Publié en partant" }).count()) === 1);
      await page.unroute(motif, retenir);

      await page.locator(".step-comments .comment-reply-button").first().click();
      const reponse = page.locator(".step-comments .comment-reply-form");
      await reponse.locator("textarea").fill("Réponse commencée");
      await aller(chemin.accueil);
      await tuile.waitFor();
      await aller(chemin.etape(2));
      await reponse.waitFor();
      check(`${nom} · réponse commencée : retrouvée ouverte, sous son commentaire`, (await reponse.locator("textarea").inputValue()) === "Réponse commencée");
      await reponse.locator("button.button-secondary").click();
      check(`${nom} · réponse annulée : plus rien à reprendre`, await annonce(t.rien));
    });

    await etape("Collaboration", async () => {
      await aller(chemin.collaboration);
      const invitation = page.locator("[data-invitation-form]").first();
      await invitation.locator("input[type=email]").fill("personne@example.com");
      await invitation.locator("select").first().selectOption("concepteur");
      await invitation.locator("input[type=date]").fill("2027-03-01");
      await page.locator('[data-commande-collaboration="nouvelle-conversation"]').first().click();
      const conversation = page.locator("[data-com-creation]");
      await conversation.locator("input").first().fill("Façade nord");
      await conversation.locator("select").last().selectOption("projet");
      await page.locator('[data-commande-collaboration="nouvelle-demande"]').first().click();
      const demande = page.locator("[data-com-demande-creation]");
      await demande.locator("textarea").fill("Quelle hauteur ?");
      await demande.locator("input[type=date]").fill("2027-02-01");
      check(`${nom} · accueil : invitation, conversation et demande comptées`, await annonce(t.plusieurs(3)));
      await aller(chemin.collaboration);
      await conversation.waitFor();
      await demande.waitFor();
      check(`${nom} · invitation retrouvée : adresse, rôle et échéance`, (await invitation.locator("input[type=email]").inputValue()) === "personne@example.com" && (await invitation.locator("select").first().inputValue()) === "concepteur" && (await invitation.locator("input[type=date]").inputValue()) === "2027-03-01");
      check(`${nom} · conversation retrouvée : titre et audience`, (await conversation.locator("input").first().inputValue()) === "Façade nord" && (await conversation.locator("select").last().inputValue()) === "projet");
      check(`${nom} · demande retrouvée : question et échéance`, (await demande.locator("textarea").inputValue()) === "Quelle hauteur ?" && (await demande.locator("input[type=date]").inputValue()) === "2027-02-01");
      await conversation.evaluate((e) => e.scrollIntoView({ block: "center" }));
      await page.screenshot({ path: `${OUT}/collaboration-${largeur}-${langue}.png` });

      await conversation.locator("button[type=submit]").click();
      const message = page.locator("[data-com-composer]");
      await message.waitFor();
      check(`${nom} · conversation créée : son formulaire se ferme`, (await conversation.count()) === 0);
      await message.locator("textarea").fill("Message commencé");
      await message.locator('.com-options > label input[type="checkbox"]').first().check();
      await demande.locator("button.button-secondary").click();
      await invitation.locator("input[type=email]").fill("");
      await invitation.locator("select").first().selectOption("lecteur");
      await invitation.locator("input[type=date]").fill("");
      check(`${nom} · accueil : il ne reste que le message`, await annonce(t.un));
      await aller(chemin.collaboration);
      await page.locator("[data-com-conversation]").first().click();
      check(`${nom} · message retrouvé avec son accusé de réception demandé`, (await message.locator("textarea").inputValue()) === "Message commencé" && await message.locator('.com-options > label input[type="checkbox"]').first().isChecked());
      await message.locator("button[type=submit]").click();
      await page.locator("[data-com-message]", { hasText: "Message commencé" }).waitFor();
      await page.screenshot({ path: `${OUT}/message-envoye-${largeur}-${langue}.png` });
      check(`${nom} · message envoyé : plus rien à reprendre`, await annonce(t.rien));
    });

    await etape("Contact d'un projet", async () => {
      await aller(chemin.collaboration);
      const contact = page.locator("[data-formulaire-contact]");
      await page.locator("[data-participants] [data-commande-collaboration=nouveau-contact]").click();
      await contact.locator('[data-champ="nom"]').fill("Bureau Exemple");
      await contact.locator('[data-champ="fonction"]').fill("Structure");
      check(`${nom} · accueil : un contact commencé est compté`, await annonce(t.un));
      await aller(chemin.collaboration);
      await contact.waitFor();
      check(`${nom} · contact : retrouvé ouvert, nom et fonction`, (await contact.locator('[data-champ="nom"]').inputValue()) === "Bureau Exemple" && (await contact.locator('[data-champ="fonction"]').inputValue()) === "Structure");
      // Un champ rempli pendant l'enregistrement : le contact est créé, la suite reste à l'écran.
      let liberer;
      const attente = new Promise((ok) => { liberer = ok; });
      let partie;
      const depart = new Promise((ok) => { partie = ok; });
      const motifContact = `**/projects/${pid}/participants/contacts`;
      const retenirContact = async (r) => { if (r.request().method() !== "POST") return r.fallback(); partie(r.request().url()); await attente; return r.continue(); };
      await page.route(motifContact, retenirContact);
      await contact.locator("button[type=submit]").click();
      await depart;
      await contact.locator('[data-champ="telephone"]').fill("+41 00 000 00 00");
      liberer();
      await page.locator("[data-participants]", { hasText: t.contactEnregistre }).waitFor();
      check(`${nom} · contact : un champ rempli pendant l'enregistrement reste à l'écran`, (await contact.count()) === 1 && (await contact.locator('[data-champ="telephone"]').inputValue()) === "+41 00 000 00 00");
      await page.unroute(motifContact, retenirContact);
      await contact.locator("button.button-secondary").last().click();
      check(`${nom} · contact annulé : plus rien à reprendre`, await annonce(t.rien));
    });

    await etape("Fiche d'une organisation", async () => {
      const org = (await api("POST", "/organizations", { name: "Atelier Essai", details: "Rue A" })).body.organization.id;
      const champ = (n) => page.locator(`[name="${n}"]`);
      /** Revenir sur l'onglet relit le serveur dès que la dernière lecture a vieilli ; l'état attendu est observé. */
      const relue = async (vrai) => { while (!(await page.evaluate(vrai))) { await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange", { bubbles: true }))); await page.waitForFunction(vrai, null, { timeout: 500 }).catch(() => undefined); if (Date.now() > fin) throw new Error("fiche jamais relue"); } };
      const fin = Date.now() + 30_000;
      await aller(`/organisations/${org}`);
      await champ("editDetails").fill("Rue de ma saisie");
      await aller(chemin.accueil);
      await tuile.waitFor();
      check(`${nom} · organisation : un autre appareil change le nom`, (await api("PATCH", `/organizations/${org}`, { name: "Atelier Renommé" })).status === 200);
      await aller(`/organisations/${org}`);
      await relue(() => document.querySelector('[name="editName"]')?.value === "Atelier Renommé");
      check(`${nom} · organisation : ma saisie reste, l'autre champ suit le serveur, sans avis`, (await champ("editDetails").inputValue()) === "Rue de ma saisie" && (await page.locator(".avis-champ").count()) === 0);
      await aller(chemin.accueil);
      await tuile.waitFor();
      await api("PATCH", `/organizations/${org}`, { details: "Sa version" });
      await aller(`/organisations/${org}`);
      await relue(() => document.querySelector(".avis-champ")?.textContent.includes("Sa version"));
      check(`${nom} · organisation : le même champ changé ailleurs est dit, ma saisie reste`, (await champ("editDetails").inputValue()) === "Rue de ma saisie");
      await page.locator(".avis-champ").first().evaluate((e) => e.scrollIntoView({ block: "center" }));
      await page.screenshot({ path: `${OUT}/organisation-ecart-${largeur}-${langue}.png` });
      await champ("editDetails").locator("xpath=ancestor::form").locator("button[type=submit]").click();
      await page.locator(".avis-champ").waitFor({ state: "detached" });
      const lue = (await api("GET", `/organizations/${org}`)).body.organization;
      check(`${nom} · organisation : valider de nouveau écrit ma saisie, et le nom de l'autre appareil reste`, lue.details === "Rue de ma saisie" && lue.name === "Atelier Renommé", JSON.stringify([lue.name, lue.details]));
      check(`${nom} · organisation enregistrée : plus rien à reprendre`, await annonce(t.rien));
      // Accès à l'organisation retiré pendant une saisie : elle ne peut plus partir, elle n'est pas gardée.
      await aller(`/organisations/${org}`);
      await champ("editDetails").fill("Saisie sans suite");
      await aller(chemin.accueil);
      await tuile.waitFor();
      const fiche = new RegExp(`/organizations/${org}$`);
      const retirer = (r) => (r.request().method() === "GET" ? r.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ message: "Introuvable" }) }) : r.fallback());
      await page.route(fiche, retirer);
      const perdue = page.waitForResponse((r) => fiche.test(r.url()) && r.status() === 404);
      await aller(`/organisations/${org}`);
      const relire = setInterval(() => void page.evaluate(() => document.dispatchEvent(new Event("visibilitychange", { bubbles: true }))).catch(() => undefined), 500);
      await perdue.finally(() => clearInterval(relire));
      await champ("editDetails").waitFor({ state: "detached" }).catch(() => undefined);
      await page.unroute(fiche, retirer);
      await aller(chemin.accueil);
      await tuile.waitFor();
      await aller(`/organisations/${org}`);
      await champ("editDetails").waitFor();
      check(`${nom} · organisation : accès retiré puis rendu, la fiche montre ce qui est enregistré`, (await champ("editDetails").inputValue()) === "Rue de ma saisie", await champ("editDetails").inputValue());
    });

    await etape("Nouveau projet", async () => {
      await aller("/projets#new-project-heading");
      await page.locator("#project-code").fill("SG-2");
      await page.locator("#project-name").fill("Projet commencé");
      await aller(chemin.accueil);
      await tuile.waitFor();
      await aller("/projets");
      await page.locator("#project-code").waitFor();
      check(`${nom} · nouveau projet : retrouvé, sa rubrique ouverte`, (await page.locator("#project-code").inputValue()) === "SG-2" && (await page.locator("#project-name").inputValue()) === "Projet commencé");
      const [cree] = await Promise.all([page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/projects"), page.locator("#project-name").press("Enter")]);
      projets.push((await cree.json()).id);
      check(`${nom} · nouveau projet créé : plus rien à reprendre`, cree.ok() && await annonce(t.rien));
    });

    await etape("Exigence de Studio", async () => {
      const racine = `/projects/${pid}/studio/studies`;
      const e = (await api("POST", racine, { name: "Étude des saisies" })).body;
      const domaine = `/studio/projets/${pid}/etudes/${e.study.id}/variantes/${e.variant.id}?domaine=bim`;
      const champ = (n) => page.locator(`[data-studio-exigence-formulaire] [data-studio-champ-exigence="${n}"]`);
      await aller(domaine);
      await champ("libelle").fill("Exigence commencée");
      await champ("source").fill("Programme d'essai");
      check(`${nom} · accueil : une exigence commencée est comptée`, await annonce(t.un));
      await aller(domaine);
      await champ("libelle").waitFor();
      check(`${nom} · Studio : l'exigence commencée se retrouve`, (await champ("libelle").inputValue()) === "Exigence commencée" && (await champ("source").inputValue()) === "Programme d'essai");
      await champ("libelle").fill("");
      await champ("source").fill("");
      check(`${nom} · exigence vidée : plus rien à reprendre`, await annonce(t.rien));
    });

    // Le navigateur de l'Atelier est une colonne, absente en largeur de téléphone.
    if (largeur >= 1280) await etape("Niveau de l'Atelier", async () => {
      const formulaire = page.locator(".nav-formulaire");
      await aller(`/projets/${pid}?module=atelier`);
      await page.locator("form", { hasText: "Nom du niveau" }).locator("input").nth(1).fill("0");
      await page.getByRole("button", { name: "Créer le niveau" }).click();
      await page.locator(".nav-ajout").click();
      await formulaire.locator("input").nth(1).fill("3,1");
      check(`${nom} · accueil : un niveau commencé est compté`, await annonce(t.un));
      await aller(`/projets/${pid}?module=atelier`);
      await formulaire.waitFor();
      check(`${nom} · Atelier : le niveau commencé se retrouve ouvert`, (await formulaire.locator("input").nth(1).inputValue()) === "3,1");
      await formulaire.locator("button[type=button]").click();
      check(`${nom} · niveau annulé : plus rien à reprendre`, await annonce(t.rien));
      // Repère altimétrique refusé : la saisie reste, elle n'est « enregistrée » qu'une fois appliquée.
      const champ = (c) => page.locator(`[data-altimetrie-champ="${c}"]`);
      await aller(`/projets/${pid}?module=atelier`);
      const repere = page.locator("details[data-altimetrie]");
      const declarer = async (altitude) => {
        await repere.waitFor({ state: "attached" });
        await repere.evaluate((e) => { e.open = true; });
        await champ("altitude").fill(altitude);
        await champ("systeme").fill("Système d'essai");
        await champ("source").fill("Plan d'essai");
        await repere.getByRole("button", { name: "Déclarer" }).click();
      };
      await declarer("12500");
      await page.getByText("altitude hors des valeurs terrestres").first().waitFor();
      check(`${nom} · repère altimétrique refusé : la saisie reste à reprendre`, (await champ("altitude").inputValue()) === "12500" && await annonce(t.un));
      await aller(`/projets/${pid}?module=atelier`);
      await declarer("12,5");
      await page.locator("details[data-altimetrie=declaree]").waitFor({ state: "attached" });
      check(`${nom} · repère altimétrique déclaré : plus rien à reprendre`, await annonce(t.rien));
      // Altitude tapée avec une virgule : le modèle l'écrit avec un point, ce n'est pas un changement fait ailleurs.
      await aller(`/projets/${pid}?module=atelier`);
      const gerer = page.locator("details.nav-gerer-niveau");
      await gerer.waitFor({ state: "attached" });
      await gerer.evaluate((e) => {
        e.open = true;
        window.avisVus = 0;
        new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (/modifié entre-temps/.test(n.textContent ?? "")) window.avisVus += 1; }).observe(document.body, { childList: true, subtree: true });
      });
      await gerer.locator("form input").nth(1).fill("3,1");
      await gerer.locator("form button[type=submit]").click();
      await page.waitForFunction(() => document.querySelectorAll("details.nav-gerer-niveau form input")[1]?.value === "3.1");
      check(`${nom} · altitude d'un niveau enregistrée : aucun avis de changement, plus rien à reprendre`, await annonce(t.rien) && (await page.evaluate(() => window.avisVus)) === 0);
    });

    // Exemple protégé : la première commande crée une copie de travail et s'y applique ; l'exemple n'a plus rien à reprendre.
    if (largeur >= 1280) await etape("Exemple protégé", async () => {
      const exemples = (await api("GET", "/examples")).body;
      const exemple = (await api("POST", `/examples/${exemples[0].id}/import`)).body.id;
      projets.push(exemple);
      await aller(`/projets/${exemple}?module=atelier`);
      const repere = page.locator("details[data-altimetrie]");
      await page.locator(".atelier-n-reference").waitFor();
      await repere.waitFor({ state: "attached" });
      await repere.evaluate((e) => { e.open = true; });
      for (const [c, v] of [["altitude", "7,5"], ["systeme", "Système d'essai"], ["source", "Plan d'essai"]]) await page.locator(`[data-altimetrie-champ="${c}"]`).fill(v);
      await repere.getByRole("button", { name: "Déclarer" }).click();
      await page.waitForURL((u) => u.pathname.startsWith("/projets/") && !u.pathname.endsWith(exemple));
      projets.push(new URL(page.url()).pathname.split("/").pop());
      await page.locator("details[data-altimetrie=declaree] summary", { hasText: "7,5" }).waitFor({ state: "attached" });
      await aller(`/projets/${exemple}`);
      check(`${nom} · exemple protégé : la saisie appliquée à la copie n'est plus à reprendre`, await tuile.filter({ hasText: t.rien }).waitFor().then(() => true, () => false), await tuile.textContent());
      const avant = dialogues.length;
      await page.reload();
      await tuile.waitFor();
      check(`${nom} · exemple protégé : recharger ne demande rien`, dialogues.length === avant);
    });

    await etape("Emplacement de GeoData", async () => {
      await aller("/geodata");
      const bouton = page.locator("[data-gd-mini-emplacements]"), champ = (c) => page.locator(`[data-gd-emplacement-champ='${c}']`);
      await bouton.click();
      await champ("lieu").fill("Lieu d'essai");
      await champ("altitude").fill("12");
      // En largeur de téléphone, le volet couvre le bouton qui le ferme.
      await bouton.evaluate((e) => e.click());
      await champ("lieu").waitFor({ state: "detached" });
      await bouton.click();
      check(`${nom} · GeoData : l'emplacement commencé se retrouve au panneau rouvert`, (await champ("lieu").inputValue()) === "Lieu d'essai" && (await champ("altitude").inputValue()) === "12");
      await champ("latitude").fill("1");
      await champ("longitude").fill("2");
      await page.locator("[data-gd-emplacement-enregistrer]").click();
      await page.locator("[data-gd-emplacement]").first().waitFor();
      check(`${nom} · GeoData, emplacement enregistré : plus rien à reprendre`, await annonce(t.rien));
    });

    check(`${nom} · aucune erreur de page`, erreurs.length === 0, erreurs.join(" ; "));
  } catch (e) {
    check(`${nom} · passage complet`, false, String(e?.message ?? e).split("\n").slice(0, 3).join(" "));
  } finally {
    for (const p of projets) await api("DELETE", `/projects/${p}`).catch(() => undefined);
    await ctx.close();
  }
}

const PASSAGES = (process.env.PASSAGES ?? "1280-fr,390-en").split(",").map((p) => p.split("-"));
for (const [largeur, langue] of PASSAGES) await passage(Number(largeur), langue);
await navigateur.close();
console.log(echecs ? `\n${echecs} échec(s)` : "\nRecette « saisies gardées d'un écran à l'autre » verte");
process.exit(echecs ? 1 : 0);
