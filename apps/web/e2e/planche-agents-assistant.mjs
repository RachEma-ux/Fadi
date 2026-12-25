/** Recette F23.6 locale/CI : vrai shell Planche, vrai défaut serveur, doublure navigateur hermétique pour l'état configuré. */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const out = process.env.OUT ?? "atelier-captures/planche-agents-assistant";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const planche = "recette-assistant-integre";
const projet = "recette-projet-assistant";
const prefixe = "/sandbox/agents/assistant";
const modele = { racine: { sommets: {}, aretes: {}, faces: {}, courbes: {}, occurrences: {} }, definitions: {}, prochainId: 1 };
const textes = {
  fr: { assistant: "Assistant intégré", non: "Assistant intégré non configuré.", preparer: "Vérifier avant envoi",
    demande: "Votre demande", projet: "Projet", classification: "Classification du texte", refus: "Refuser",
    encours: "Traitement en cours…", envoyer: "Autoriser et envoyer", resultat: "Généré, non contractuel", quota: /Quota de l’assistant atteint.*Rien n’a été envoyé ; réessayez après .*\d+ h \d\d/, hypotheses: "Voir les hypothèses et effets", sansQuota: "Aucun quota n’est fixé sur le serveur : l’assistant reste fermé." },
  en: { assistant: "Integrated assistant", non: "Integrated assistant not configured.", preparer: "Review before sending",
    demande: "Your request", projet: "Project", classification: "Text classification", refus: "Decline",
    encours: "Processing…", envoyer: "Authorise and send", resultat: "Generated, non-contractual", quota: /Assistant quota reached.*Nothing was sent; try again after \d\d:\d\d/, hypotheses: "View assumptions and effects", sansQuota: "No quota is set on the server: the assistant stays closed." },
};
async function verifie(lg, largeur) {
  const t = textes[lg], contexte = await browser.newContext({ viewport: { width: largeur, height: 900 }, locale: lg, serviceWorkers: "block", ignoreHTTPSErrors: process.env.ASSISTANT_BANC_TLS === "1" });
  const page = await contexte.newPage(), erreurs = [], externes = [], critiques = [];
  await contexte.addInitScript(langue => localStorage.setItem("fadi.langue", langue), lg);
  page.on("pageerror", e => erreurs.push(e.message));
  page.on("request", r => {
    const url = new URL(r.url());
    if (url.protocol.startsWith("http") && url.origin !== new URL(base).origin) externes.push(url.origin);
    if (r.method() !== "GET" && /\/sandbox\/agents\/(?:propositions|actions)\//.test(url.pathname)) critiques.push(url.pathname);
  });
  let sortiesRefusees = 0;
  await contexte.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.protocol.startsWith("http") && url.origin !== new URL(base).origin) { sortiesRefusees++; return route.abort(); }
    return route.fallback();
  });
  const mdp = "Assistant-temoin-Z1!" + Date.now();
  await inscrireDansLaPage(page, `f236-${lg}-${largeur}-${Date.now()}@example.com`, mdp, base);
  await page.waitForURL(/\/(accueil|projets)$/);
  const sauvegarde = await contexte.request.put(`${base}/sandbox/planches/${planche}`, { data: { nom: "Planche témoin", modele, versionBase: 0, operations: [] } });
  assert.equal(sauvegarde.status(), 200, await sauvegarde.text());
  const etat = await contexte.request.get(base + prefixe + "/etat");
  assert.equal(etat.status(), 200, await etat.text());
  assert.deepEqual(await etat.json(), { configure: false, administration: false });
  assert.equal((await contexte.request.get(base + prefixe + "/reglages")).status(), 404);
  await page.goto(base + "/sandbox");
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.locator("[data-planche-menu-ouvrir]").click();
  await page.locator("[data-planche-menu-item='ouvrir']").click();
  await page.locator(`[data-planche-ouvrir-compte='${planche}'], [data-planche-ouvrir='${planche}']`).first().click();
  // L'état « enregistré » du brouillon d'avant suffirait : la Planche demandée doit d'abord être celle du menu.
  await page.waitForSelector("[data-planche-menu-ouvrir][data-planche-nom='Planche témoin']");
  await page.waitForSelector("[data-planche-brouillon][data-serveur='enregistre'][data-sauvegarde='enregistre']", { state: "attached" });
  const box = page.locator("[data-planche-agents]");
  if (largeur > 500) {
    await page.locator("[data-planche-vue]").focus();
    await page.keyboard.press("Control+Shift+Space"); await page.keyboard.press("Shift+L");
    await page.locator("[data-planche-deux-temps-commande='agents']").waitFor();
    await page.keyboard.press("a");
  } else await page.locator("[data-planche-bouton-agents]").click();
  const assistant = box.locator("[data-planche-assistant]"), ouvrir = assistant.locator("summary", { hasText: t.assistant });
  await ouvrir.waitFor();
  assert.equal(await assistant.locator('[data-section-pliable="agents-assistant"]').evaluate(d => d.open), false);
  assert.equal(await assistant.evaluate(s => Boolean(s.compareDocumentPosition(document.querySelector("#planche-agents-jetons")) & Node.DOCUMENT_POSITION_PRECEDING) &&
    Boolean(s.compareDocumentPosition(document.querySelector("[data-planche-agents-propositions]")) & Node.DOCUMENT_POSITION_PRECEDING)), true);
  await ouvrir.click();
  await assistant.getByText(t.non, { exact: true }).waitFor();
  assert.equal(await assistant.locator("textarea,[data-planche-assistant-administration]").count(), 0);
  await page.screenshot({ path: `${out}/${lg}-${largeur}-non-configure.png` });
  await ouvrir.click();

  // Service fictif par interception des réponses HTTP de la page, jamais configuré ni démarré côté serveur.
  let administrateurSansQuota = false, quotaAtteint = false, generations = 0, annulations = 0, apercus = 0;
  const saisie = "Vérifier la légende de la façade nord.";
  await page.route("**/projects", async route => {
    if (route.request().method() !== "GET" || !route.request().resourceType().match(/fetch|xhr/)) return route.fallback();
    return route.fulfill({ json: [{ id: projet, name: "Projet témoin", role: "proprietaire" }] });
  });
  await page.route(`**${prefixe}/**`, async route => {
    const p = new URL(route.request().url()).pathname.split("/").at(-1);
    if (p === "etat") return route.fulfill({ json: { configure: !administrateurSansQuota, administration: administrateurSansQuota } });
    if (p === "reglages" && administrateurSansQuota) return route.fulfill({ json: { reglages: null, quotaConfigure: false,
      services: [{ id: "service-temoin", destinataire: "Service témoin · Suisse", retentionMinutes: 37, devise: "CHF" }] } });
    const d = route.request().postDataJSON();
    switch (p) {
      case "apercu":
        apercus++;
        assert.equal(d.planche, planche); assert.equal(d.projet, projet); assert.equal(d.texte, saisie);
        assert.ok(d.incarnation && d.version); assert.equal(d.classification, "interne");
        assert.deepEqual(Object.keys(d).sort(), ["classification", "incarnation", "planche", "projet", "texte", "version"]);
        return route.fulfill({ json: { apercu: "temoin-" + apercus, texte: d.texte, projet: "Projet témoin", classification: d.classification, destinataire: "Service témoin · Suisse", retentionMinutes: 37, devise: "CHF", plafondCentimes: 225 } });
      case "refuser":
        annulations++;
        assert.match(d.apercu, /^temoin-\d+$/); return route.fulfill({ status: 204 });
      case "generer":
        generations++;
        if (quotaAtteint) return route.fulfill({ status: 429, headers: { "Retry-After": "42" }, json: { error: "quota_exceeded", limite: 1, fenetreMinutes: 60, retryAfterSeconds: 42 } });
        assert.equal(d.apercu, "temoin-" + apercus); assert.equal(d.accord, true); assert.equal(d.texte, saisie);
        return route.fulfill({ json: { texte: lg === "fr" ? "Une réponse témoin." : "A sample answer.", hypotheses: ["Élévation inchangée"], propositionEnAttente: false, nature: "genere_non_contractuel" } });
      default:
        assert.fail("Requête non prévue : " + p);
    }
  });
  const demande = assistant.getByLabel(t.demande), preparer = assistant.getByRole("button", { name: t.preparer });
  async function saisir() {
    await ouvrir.click();
    await demande.waitFor();
    assert.equal(await demande.inputValue(), "");
    await assistant.locator("[data-planche-assistant-projet]").selectOption(projet);
    await assistant.locator("[data-planche-assistant-classification]").selectOption("interne");
    await demande.fill(saisie);
    await preparer.click();
    await assistant.locator("[data-planche-assistant-apercu]").getByText(saisie, { exact: true }).waitFor();
  }
  // Ouvrir un aperçu ne génère rien, ni refuser, ni fermer sans accord.
  await saisir();
  assert.equal(generations, 0);
  assert.equal(await assistant.getByRole("button", { name: t.envoyer }).isEnabled(), false);
  await assistant.getByRole("button", { name: t.refus }).click();
  await page.waitForFunction(() => !document.querySelector("[data-planche-assistant-apercu]"));
  await preparer.click();
  await assistant.getByText("Service témoin · Suisse").waitFor();
  await ouvrir.click();
  await saisir();
  assert.equal(generations, 0);
  for (let i = 0; i < 20 && annulations < 2; i++) await new Promise(resolve => setTimeout(resolve, 50));
  assert.ok(annulations >= 2);
  await assistant.getByText("37 min", { exact: true }).waitFor();
  await page.screenshot({ path: `${out}/${lg}-${largeur}-accord.png` });
  await assistant.getByRole("checkbox").check();
  await assistant.getByRole("button", { name: t.envoyer }).click();
  await assistant.getByRole("heading", { name: t.resultat }).waitFor();
  assert.equal(generations, 1);
  const details = assistant.getByRole("button", { name: t.hypotheses });
  assert.equal(await details.getAttribute("aria-expanded"), "false");
  assert.equal(await details.locator("svg path").getAttribute("d"), "M9 6l6 6l-6 6");
  await details.press("Enter");
  assert.equal(await details.getAttribute("aria-expanded"), "true");
  assert.equal(await details.locator("svg path").getAttribute("d"), "M6 9l6 6l6 -6");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await page.screenshot({ path: `${out}/${lg}-${largeur}-resultat.png` });
  // Quota atteint : la cause est écrite, aucun résultat ne s'affiche.
  quotaAtteint = true;
  await ouvrir.click();
  await saisir();
  await assistant.getByRole("checkbox").check();
  await assistant.getByRole("button", { name: t.envoyer }).click();
  await assistant.getByText(t.quota).waitFor();
  assert.equal(await assistant.getByRole("heading", { name: t.resultat }).count(), 0);
  await page.screenshot({ path: `${out}/${lg}-${largeur}-quota.png` });
  // Condition d'ouverture : un administrateur lit que le quota manque avant toute ouverture de l'assistant.
  administrateurSansQuota = true;
  await ouvrir.click();
  await ouvrir.click();
  await assistant.locator("[data-planche-assistant-quota-absent]").getByText(t.sansQuota, { exact: true }).waitFor();
  assert.equal(await demande.count(), 0);
  await page.screenshot({ path: `${out}/${lg}-${largeur}-administrateur-sans-quota.png` });
  assert.deepEqual(erreurs, []);
  assert.deepEqual(externes, []);
  assert.equal(sortiesRefusees, 0);
  assert.deepEqual(critiques, []);
  await contexte.close();
  console.log(`✓ ${lg} ${largeur}px : boîte existante, non configuré, refus, fermeture, consentement, résultat non contractuel sans sortie réseau`);
}
try {
  for (const lg of ["fr", "en"]) for (const largeur of [1280, 390]) await verifie(lg, largeur);
} finally { await browser.close(); }
