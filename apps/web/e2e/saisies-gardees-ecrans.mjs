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

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/saisies-ecrans";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};
const TEXTES = {
  fr: { un: "1 saisie à reprendre", plusieurs: (n) => `${n} saisies à reprendre`, rien: "Aucun envoi en attente", ecart: /Adaptation proposée ou motif : modifié entre-temps, le serveur porte « Sa version »\. Votre saisie est gardée/, vide: /le serveur porte « Sa version »\. Vous l’aviez laissé vide/ },
  en: { un: "1 entry to resume", plusieurs: (n) => `${n} entries to resume`, rien: "No uploads pending", ecart: /changed in the meantime, the server now holds “Sa version”\. Your entry is kept/, vide: /the server now holds “Sa version”\. You had left it empty/ },
};
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

async function passage(largeur, langue) {
  const nom = `${largeur} ${langue}`, t = TEXTES[langue];
  const ctx = await navigateur.newContext({ viewport: { width: largeur, height: 900 }, serviceWorkers: "block" });
  await ouvrirSectionsPliables(ctx);
  await ctx.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  const erreurs = [], dialogues = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  page.on("dialog", (d) => { dialogues.push(d.type()); void d.accept(); });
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
