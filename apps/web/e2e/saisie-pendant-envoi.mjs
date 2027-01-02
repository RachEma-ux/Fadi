/**
 * Recette « saisie gardée pendant l'enregistrement » : ce que la personne tape pendant qu'un envoi est en route n'est
 * jamais remplacé par la réponse, part ensuite, et un bouton qui crée ne crée qu'un objet par demande.
 *
 * La lenteur est commandée, jamais mesurée : la requête atteint le serveur, puis sa réponse est retenue par la recette
 * et rendue quand l'étape l'exige. Aucune attente fixe. Parcours joué à 1280 et 390, en français et en anglais ; chaque
 * passage crée son compte, ses projets et ses objets GeoData, puis les supprime.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/saisie node apps/web/e2e/saisie-pendant-envoi.mjs
 */
import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { ouvrirSectionsPliables } from "./lib-sections-pliables.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/saisie";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

/**
 * Retient les réponses d'une route. `attendre(n)` : la n-ième requête a été écrite par le serveur et sa réponse est
 * retenue ; `rendre()` : la plus ancienne réponse retenue part vers l'écran ; `perdre()` : elle est remplacée par une panne.
 */
async function retenir(page, motif, methode) {
  const retenues = [], recues = [], guets = [], enCours = new Set();
  const annoncer = () => { for (const g of [...guets]) if (recues.length >= g.n) { guets.splice(guets.indexOf(g), 1); g.ok(); } };
  const traiter = async (r) => {
    const reponse = await r.fetch();
    let agir;
    const decision = new Promise((ok) => { agir = ok; });
    recues.push({ url: r.request().url(), corps: r.request().postDataJSON(), statut: reponse.status() });
    retenues.push(agir);
    annoncer();
    return (await decision) === "perdre" ? r.fulfill({ status: 500, contentType: "application/json", body: "{}" }) : r.fulfill({ response: reponse });
  };
  const route = async (r) => {
    if (r.request().method() !== methode) return r.fallback();
    const p = traiter(r);
    enCours.add(p);
    await p.finally(() => enCours.delete(p));
  };
  await page.route(motif, route);
  return {
    recues,
    attendre: (n) => new Promise((ok, ko) => {
      const g = { n, ok: () => { clearTimeout(m); ok(); } };
      const m = setTimeout(() => { guets.splice(guets.indexOf(g), 1); ko(new Error(`${methode} ${motif} : ${recues.length} requête(s) sur ${n}`)); }, 15_000);
      guets.push(g);
      annoncer();
    }),
    rendre: () => retenues.shift()?.("rendre"),
    perdre: () => retenues.shift()?.("perdre"),
    fin: async () => { while (retenues.length) retenues.shift()("rendre"); await Promise.all(enCours); await page.unroute(motif, route); },
  };
}

/** Attend qu'une condition portant sur un élément (cadre compris) soit vraie ; rend `false` au délai, sans lever. */
async function devient(lire, attendu, timeout = 15_000) {
  const fin = performance.now() + timeout;
  let v;
  while (performance.now() < fin) {
    v = await lire().catch(() => undefined);
    if (typeof attendu === "function" ? attendu(v) : v === attendu) return true;
    await new Promise((r) => setTimeout(r, 40));
  }
  console.log(`  (dernière valeur lue : ${JSON.stringify(v)})`);
  return false;
}

/** Le message est juste sous la case, relié à elle pour un lecteur d'écran, et la case porte un contour d'erreur. */
const relie = (champ) => champ.evaluate((e) => {
  const avis = e.ownerDocument.getElementById(e.getAttribute("aria-describedby") ?? "");
  if (!avis || e.getAttribute("aria-invalid") !== "true" || avis.getAttribute("role") !== "alert") return false;
  const a = e.getBoundingClientRect(), b = avis.getBoundingClientRect(), v = e.ownerDocument.documentElement;
  return b.top >= a.bottom - 1 && b.top - a.bottom < 24 && b.right <= v.clientWidth + 1 && e.ownerDocument.defaultView.getComputedStyle(e).borderTopWidth === "2px";
});

const navigateur = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }));

const TEXTES = {
  fr: { autre: /modifié entre-temps. La fiche contient maintenant « Valeur B7 »\. Votre saisie est gardée/, echecNom: /Le nom n’a pas pu être enregistré/, echecChamp: /n’a pas pu être enregistrée/ },
  en: { autre: /changed in the meantime. The record now contains “Valeur B7”\. Your entry is kept/, echecNom: /could not be saved/i, echecChamp: /could not be saved/i },
};

async function passage(largeur, langue) {
  const nom = `${largeur} ${langue}`;
  const t = TEXTES[langue];
  const ctx = await navigateur.newContext({ viewport: { width: largeur, height: 900 } });
  await ouvrirSectionsPliables(ctx);
  await ctx.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  /** Demandes de confirmation du navigateur ; `rester` : la personne choisit de ne pas quitter la page. */
  const dialogues = [];
  let rester = false;
  page.on("dialog", (d) => { dialogues.push(d.type()); void (rester ? d.dismiss() : d.accept()); });
  const api = async (m, chemin, data) => {
    const r = await ctx.request.fetch(`${BASE}${chemin}`, { method: m, headers: { origin: BASE }, ...(data === undefined ? {} : { data }) });
    return { status: r.status(), body: await r.json().catch(() => null) };
  };
  const captures = (n) => page.screenshot({ path: `${OUT}/${n}-${largeur}-${langue}.png` });
  const projets = [];
  /** Une étape en panne est comptée et n'empêche pas les suivantes : le journal dit tout ce qui manque. */
  const etape = async (titre, faire) => {
    try { await faire(); } catch (e) {
      check(`${nom} · ${titre} : étape complète`, false, String(e?.message ?? e).split("\n").slice(0, 3).join(" "));
      await captures(`arret-${titre.replace(/\W+/g, "-")}`).catch(() => undefined);
      await page.unrouteAll({ behavior: "ignoreErrors" });
    }
  };
  try {
    await inscrireAvecContexte(ctx.request, BASE, { email: `saisie-${largeur}-${langue}-${Date.now()}@example.com`, password: randomBytes(18).toString("hex") });
    const creer = async (n) => { const r = await api("POST", "/projects", { code: n.slice(-1), name: n }); projets.push(r.body.id); return r.body.id; };
    const pid = await creer("Essai de saisie A");
    const autre = await creer("Essai de saisie B");
    const champ = page.locator("#biz-f1");
    const servi = async (p = pid) => (await api("GET", `/projects/${p}/steps`)).body.find((s) => s.number === 2).content.fields.f1 ?? "";

    let r;
    await etape("Parcours", async () => {
      // 1. Parcours : le défaut signalé (« Zone I », Entrée, puis la suite tapée pendant l'envoi).
      await page.goto(`${BASE}/projets/${pid}?module=parcours&etape=2`);
      await champ.waitFor();
      r = await retenir(page, `**/projects/${pid}/steps/2`, "PATCH");
      await champ.fill("Zone I");
      await champ.press("Enter");
      await r.attendre(1);
      await champ.fill("Zone I secteur 5");
      r.rendre();
      // La réponse est à l'écran quand la liste des étapes porte la valeur : la relecture qui la suit est attendue.
      await page.waitForResponse((x) => x.request().method() === "GET" && new URL(x.url()).pathname === `/projects/${pid}/steps`);
      check(`${nom} · Parcours : ce qui est tapé pendant l'envoi reste dans le champ`, await devient(() => champ.inputValue(), "Zone I secteur 5", 3000));
      await champ.press("Enter");
      await r.attendre(2);
      r.rendre();
      check(`${nom} · Parcours : la suite est envoyée ensuite et enregistrée`, await devient(() => servi(), "Zone I secteur 5") && r.recues[1].corps.baseline.f1 === "Zone I");

      // 2. Deux validations pendant le même envoi : dans l'ordre, sans conflit avec soi-même.
      await champ.fill("Un");
      await champ.press("Enter");
      await r.attendre(3);
      await champ.fill("Deux");
      await champ.press("Enter");
      r.rendre();
      await r.attendre(4);
      r.rendre();
      check(`${nom} · Parcours : deux validations rapprochées s'écrivent dans l'ordre`, await devient(() => servi(), "Deux") && r.recues.slice(2).every((x) => x.statut === 200) && (await champ.inputValue()) === "Deux");

      // 3. Réponse perdue : la saisie reste, l'échec est dit, revenir à l'ancienne valeur part aussi.
      await champ.fill("Trois");
      await champ.press("Enter");
      await r.attendre(5);
      r.perdre();
      await page.locator("[data-biz-echec=f1]").filter({ hasText: t.echecChamp }).waitFor();
      check(`${nom} · Parcours : un enregistrement en échec garde la saisie et le dit sous le champ`, (await champ.inputValue()) === "Trois" && await relie(champ));
      await page.locator("[data-biz-echec=f1]").evaluate((e) => e.scrollIntoView({ block: "center" }));
      await captures("parcours-echec");
      await champ.fill("Deux");
      await champ.press("Enter");
      await r.attendre(6);
      r.rendre();
      // Le serveur avait écrit « Trois » : il refuse, les deux valeurs sont montrées.
      check(`${nom} · Parcours : après une réponse perdue, l'ancienne valeur est renvoyée`, r.recues[5].corps.fields.f1 === "Deux");
      await r.fin();
      await api("PATCH", `/projects/${pid}/steps/2`, { fields: { f1: "Quatre" }, baseline: { f1: await servi() } });
      await page.reload();
      await champ.waitFor();
      check(`${nom} · Parcours : la valeur enregistrée est relue`, await devient(() => champ.inputValue(), "Quatre"));
    });
    await etape("Parcours, autre appareil", async () => {
      // 4. Un autre appareil change la valeur pendant la frappe : dite sous le champ, la saisie reste.
      await champ.fill("Ma saisie");
      await api("PATCH", `/projects/${pid}/steps/2`, { fields: { f1: "Valeur B7" }, baseline: { f1: "Quatre" } });
      const f2 = page.locator("#biz-f2");
      // L'écran relit les étapes après l'enregistrement d'un autre champ, sans quitter celui-ci par un clic.
      await f2.evaluate((e) => { Object.getOwnPropertyDescriptor(e.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value").set.call(e, "Voisin"); e.dispatchEvent(new Event("input", { bubbles: true })); });
      await f2.evaluate((e) => { e.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
      await page.locator("[data-biz-autre=f1]").waitFor();
      check(`${nom} · Parcours : la valeur d'un autre appareil est montrée, la saisie reste`, await devient(() => page.locator("[data-biz-autre=f1]").innerText(), (v) => t.autre.test(v ?? "")) && (await champ.inputValue()) === "Ma saisie");
      await page.locator("[data-biz-autre=f1]").scrollIntoViewIfNeeded();
      await captures("parcours-autre-valeur");
      await champ.press("Enter");
      check(`${nom} · Parcours : valider de nouveau la remplace`, await devient(() => servi(), "Ma saisie"));
    });
    await etape("Rechargement", async () => {
      // Une frappe pas encore envoyée : recharger, ou changer de langue, demande confirmation ; rester garde la saisie.
      await page.goto(`${BASE}/projets/${pid}?module=parcours&etape=2`);
      await champ.waitFor();
      const avant = await champ.inputValue();
      await champ.click();
      await champ.press("End");
      await champ.pressSequentially(" suite");
      const langues = page.locator("select[data-choix-langue]").first();
      dialogues.length = 0;
      rester = true;
      await page.evaluate(() => { location.reload(); });
      check(`${nom} · Rechargement : une saisie pas encore envoyée demande confirmation`, await devient(async () => dialogues.join(), "beforeunload"));
      check(`${nom} · Rechargement : rester garde la saisie`, (await champ.inputValue()) === `${avant} suite`);
      rester = false;
      await champ.press("Tab");
      check(`${nom} · Rechargement : la saisie validée est enregistrée`, await devient(() => servi(), `${avant} suite`));
      await page.waitForLoadState("networkidle");
      dialogues.length = 0;
      await page.reload();
      await champ.waitFor();
      check(`${nom} · Rechargement : rien à perdre, rien n'est demandé`, dialogues.length === 0 && (await champ.inputValue()) === `${avant} suite`, dialogues.join());
      if (await langues.isVisible()) {
        await champ.click();
        await champ.pressSequentially("x");
        rester = true;
        await langues.selectOption(langue === "fr" ? "en" : "fr");
        check(`${nom} · Rechargement : changer de langue avec une saisie en cours demande confirmation`, await devient(async () => dialogues.join(), "beforeunload"));
        rester = false;
        await page.evaluate((l) => localStorage.setItem("fadi.langue", l), langue);
        await champ.press("Backspace").catch(() => undefined);
      }
    });
    await etape("Projets", async () => {
      // 5. D'un projet à l'autre sans rechargement : aucun texte ne passe dans le second.
      await champ.fill("Brouillon du projet A");
      await page.evaluate((u) => { history.pushState(null, "", u); window.dispatchEvent(new PopStateEvent("popstate")); }, `/projets/${autre}?module=parcours&etape=2`);
      await page.waitForResponse((x) => new URL(x.url()).pathname === `/projects/${autre}/steps`);
      check(`${nom} · Projets : le texte du premier n'apparaît pas dans le second`, await devient(() => champ.inputValue(), ""));
      await champ.focus();
      await champ.press("Enter");
      check(`${nom} · Projets : rien n'est écrit dans le second`, (await servi(autre)) === "");
    });
    await etape("Paramètres", async () => {
      // 6. Paramètres : « Nom affiché ».
      await page.goto(`${BASE}/parametres`);
      const affiche = page.locator("#display-name");
      await affiche.waitFor();
      r = await retenir(page, "**/auth/me", "PATCH");
      const envoyerNom = page.locator(".settings-name-form button[type=submit]");
      await affiche.fill("Essai");
      // Entrée ne soumet pas un formulaire dont le bouton est encore désactivé : attendre que l'écran ait pris la saisie.
      await devient(() => envoyerNom.isEnabled(), true);
      await affiche.press("Enter");
      await r.attendre(1);
      await affiche.fill("Essai suite");
      r.rendre();
      check(`${nom} · Paramètres : le nom tapé pendant l'envoi reste`, await devient(async () => (await envoyerNom.isEnabled()) && (await affiche.inputValue()), "Essai suite"));
      await affiche.press("Enter");
      await r.attendre(2);
      r.perdre();
      await page.locator(".settings-name-form small").filter({ hasText: t.echecNom }).waitFor();
      check(`${nom} · Paramètres : l'échec est dit, le nom reste`, (await affiche.inputValue()) === "Essai suite");
      await affiche.press("Enter");
      await r.attendre(3);
      r.rendre();
      check(`${nom} · Paramètres : valider de nouveau après une réponse perdue n'annonce pas un faux écart`, await devient(() => envoyerNom.isDisabled(), true) && !(await page.locator(".settings-name-form small").innerText()).includes("Essai suite"));
      await r.fin();
    });
    await etape("Programmation", async () => {
      // 7. Programmation : surface de référence, puis deux ratios coup sur coup.
      await page.goto(`${BASE}/projets/${pid}?module=parcours&etape=6`);
      const surface = page.locator("#programme-area");
      await surface.waitFor();
      r = await retenir(page, `**/projects/${pid}/programme`, "PUT");
      await surface.fill("1200");
      await surface.press("Tab");
      await r.attendre(1);
      await surface.fill("1350");
      r.rendre();
      await page.waitForResponse((x) => x.request().method() === "GET" && new URL(x.url()).pathname === `/projects/${pid}/steps`);
      check(`${nom} · Programmation : la surface tapée pendant l'envoi reste`, await devient(() => surface.inputValue(), "1350", 3000));
      await surface.press("Tab");
      await r.attendre(2);
      r.rendre();
      const ratios = page.locator(".programme-table input[type=number]");
      await ratios.nth(0).fill("41");
      await ratios.nth(0).press("Tab");
      await ratios.nth(1).fill("12");
      await ratios.nth(1).press("Tab");
      await r.attendre(3);
      r.rendre();
      await r.attendre(4);
      r.rendre();
      const rep = async () => { const p = (await api("GET", `/projects/${pid}/programme`)).body; return [p.repartition.baseArea, p.rows[0].ratio, p.rows[1].ratio].join(" "); };
      check(`${nom} · Programmation : surface et deux ratios rapprochés sont tous enregistrés`, await devient(rep, "1350 41 12"));
      await r.fin();
    });
    await etape("Données du site", async () => {
      // 7 bis. Données du site (étape 01, exemple importé puis copié) : la note tapée pendant l'envoi reste ; un autre appareil est dit.
      const reference = (await api("POST", "/examples/p118-exemple-complet/import")).body.id;
      projets.push(reference);
      const site = (await api("POST", `/projects/${reference}/copies`, { name: "Essai de saisie, site" })).body.id;
      projets.push(site);
      await page.goto(`${BASE}/projets/${site}?module=parcours&etape=1`);
      const cadre = page.frameLocator(".parcelle-tool iframe");
      // L'outil Parcelle pose le panneau dans sa colonne une fois prêt (même attente que parcours-scenario.mjs).
      await page.waitForFunction(() => document.querySelector(".parcelle-tool iframe")?.contentWindow?.ParcoursParcel?.ready && !!document.querySelector(".parcelle-tool iframe").contentDocument.querySelector("#fadi-harmonie-slot .h7-panel"));
      if (!(await cadre.locator("#fadi-harmonie-slot .h7-panel").evaluate((e) => e.open))) await cadre.locator("#fadi-harmonie-slot .h7-panel > summary").click();
      await cadre.locator("#fadi-harmonie-slot .h7-panel details.h7-fold > summary").first().click();
      const note = cadre.locator(".h7-panel form textarea").first();
      const enregistrerSite = cadre.locator(".h7-panel form button[type=submit]").first();
      const observations = async () => (await api("GET", `/projects/${site}/steps`)).body.find((s) => s.number === 1).site.observations;
      r = await retenir(page, `**/projects/${site}/**site**`, "PUT");
      await note.fill("Note un");
      await enregistrerSite.click();
      await r.attendre(1);
      await note.fill("Note un et suite");
      r.rendre();
      await devient(() => enregistrerSite.isEnabled(), true);
      check(`${nom} · Données du site : la note tapée pendant l'envoi reste`, (await note.inputValue()) === "Note un et suite" && (await observations()).note === "Note un");
      const { geographic: _repere, ...autres } = await observations();
      await api("PUT", new URL(r.recues[0].url).pathname, { ...autres, note: "Valeur B7" });
      await r.fin();
      await enregistrerSite.click();
      const avisSite = cadre.locator(".h7-panel form .avis-champ");
      await avisSite.waitFor();
      check(`${nom} · Données du site : la note d'un autre appareil est montrée sous sa case, rien n'est remplacé`, (await avisSite.count()) === 1 && await relie(note) && (await avisSite.innerText()).includes("Valeur B7") && (await note.inputValue()) === "Note un et suite" && (await observations()).note === "Valeur B7", await avisSite.innerText());
      await cadre.locator(".h7-panel form").first().screenshot({ path: `${OUT}/site-autre-valeur-${largeur}-${langue}.png` });
      await enregistrerSite.click();
      check(`${nom} · Données du site : enregistrer de nouveau la remplace`, await devient(async () => (await observations()).note, "Note un et suite"));
    });
    await etape("Commentaires", async () => {
      // 8. Commentaires : le message commencé pendant l'envoi du précédent reste.
      await page.goto(`${BASE}/projets/${pid}?module=collaboration`);
      const message = page.locator("form.comment-form:not(.comment-reply-form) textarea").first();
      await message.waitFor();
      r = await retenir(page, `**/projects/${pid}/collaboration/comments`, "POST");
      const formulaire = page.locator("form.comment-form:not(.comment-reply-form)").first();
      await message.fill("Premier message");
      await formulaire.locator("button[type=submit]").click();
      await r.attendre(1);
      await message.fill("Second message");
      r.rendre();
      await page.locator("li.comment").filter({ hasText: "Premier message" }).waitFor();
      check(`${nom} · Commentaires : le message tapé pendant l'envoi reste`, (await message.inputValue()) === "Second message");
      await formulaire.locator("button[type=submit]").click();
      await r.attendre(2);
      r.rendre();
      check(`${nom} · Commentaires : un message envoyé sans suite quitte le champ`, await devient(() => message.inputValue(), ""));
      await page.locator(".comment-reply-button").first().click();
      const reponse = page.locator(".comment-reply-form textarea");
      await reponse.fill("Première réponse");
      await page.locator(".comment-reply-form button[type=submit]").click();
      await r.attendre(3);
      await reponse.fill("Seconde réponse");
      r.rendre();
      await page.locator(".comment-reply").filter({ hasText: "Première réponse" }).waitFor();
      check(`${nom} · Commentaires : la réponse tapée pendant l'envoi reste`, (await reponse.count()) === 1 && (await reponse.inputValue()) === "Seconde réponse");
      await r.fin();
    });
    await etape("GeoData", async () => {
      // 9. GeoData : un double clic, puis une réponse perdue et un nouvel essai, ne créent qu'un objet.
      await page.goto(`${BASE}/geodata`);
      const menu = async (sel) => {
        if (!(await page.locator("#gd-menu-liste").count())) await page.locator("[data-gd-menu]").click();
        if (!(await page.locator(sel).isVisible())) await page.locator("[data-gd-menu-cartes]").click();
        await page.locator(sel).click();
      };
      const deuxClics = (bouton) => bouton.evaluate((b) => { b.click(); b.click(); });
      await menu("[data-gd-volet='etudes']");
      await page.locator("[data-gd-zone-par-coordonnees] summary").click();
      const bornes = page.locator("[data-gd-zone-par-coordonnees] input");
      for (const [i, v] of ["0.1", "0.1", "0.2", "0.2", "Zone d'essai"].entries()) await bornes.nth(i).fill(v);
      const zones = async () => (await api("GET", "/geodata/api/zones")).body.zones.length;
      const creerZone = page.locator("[data-gd-zone-par-coordonnees] button[type=submit]");
      r = await retenir(page, "**/geodata/api/zones", "POST");
      await deuxClics(creerZone);
      await r.attendre(1);
      r.perdre();
      await page.locator("[data-gd-etudes] [role=alert]").waitFor();
      check(`${nom} · GeoData : un double clic n'envoie qu'une zone`, r.recues.length === 1 && (await zones()) === 1);
      await creerZone.click();
      await r.attendre(2);
      await bornes.nth(4).fill("Zone suivante");
      r.rendre();
      await page.locator("[data-gd-zone]").first().waitFor();
      check(`${nom} · GeoData : la même demande renvoyée après une réponse perdue ne crée pas une seconde zone`, (await zones()) === 1 && r.recues[1].statut === 200);
      check(`${nom} · GeoData : le nom tapé pendant l'envoi reste`, (await bornes.nth(4).inputValue()) === "Zone suivante");
      await r.fin();

      await menu("[data-gd-menu-entree='collection:nouveau']");
      await page.locator("[data-gd-collection-nouvelle] [data-gd-collection-titre-saisie]").fill("Collection d'essai");
      r = await retenir(page, "**/geodata/api/collections", "POST");
      await deuxClics(page.locator("[data-gd-collection-creer]"));
      await r.attendre(1);
      r.rendre();
      await page.locator("[data-gd-collection-ouverte]").waitFor();
      check(`${nom} · GeoData : un double clic ne crée qu'une collection`, (await api("GET", "/geodata/api/collections")).body.collections.length === 1);
      await r.fin();
    });

    check(`${nom} · aucune erreur de page`, erreurs.length === 0, erreurs.join(" ; "));
  } catch (e) {
    check(`${nom} · passage complet`, false, String(e?.message ?? e).split("\n").slice(0, 3).join(" "));
    await captures("arret").catch(() => undefined);
  } finally {
    for (const z of (await api("GET", "/geodata/api/zones").catch(() => null))?.body?.zones ?? []) await api("DELETE", `/geodata/api/zones/${z.id}`).catch(() => undefined);
    for (const c of (await api("GET", "/geodata/api/collections").catch(() => null))?.body?.collections ?? []) await api("DELETE", `/geodata/api/collections/${c.id}`).catch(() => undefined);
    for (const p of projets) await api("DELETE", `/projects/${p}`).catch(() => undefined);
    await ctx.close();
  }
}

const PASSAGES = (process.env.PASSAGES ?? "1280-fr,390-fr,1280-en,390-en").split(",").map((p) => p.split("-"));
for (const [largeur, langue] of PASSAGES) await passage(Number(largeur), langue);
await navigateur.close();
console.log(echecs ? `\n${echecs} échec(s)` : "\nRecette « saisie pendant l'envoi » verte");
process.exit(echecs ? 1 : 0);
