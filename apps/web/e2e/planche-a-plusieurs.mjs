/**
 * Recette « Dessiner à plusieurs » de la Planche (cas 4 du catalogue des extensions, lot C1, étape 6 : D1-F19-034 ;
 * option 11a ; maquettes `analyses/catalogue-extensions/cas-4/maquettes/c1-etape-6a-a-plusieurs.png` et
 * `c1-etape-6b-session.png`), deux navigateurs, API avec `FADI_TEMPS_REEL=1` :
 * - l'hôte (propriétaire d'un projet) et Léa (éditrice du projet) ; une dalle dessinée par l'hôte ;
 * - Ctrl+Maj+Espace, Maj+B, M ouvre « Session de dessin » ; l'hôte ouvre la session sur la Planche, rattachée au projet,
 *   et invite Léa (membre du projet) ; bandeau de présence ;
 * - Léa rejoint : le dessin de la session s'ouvre dans une Planche à part ; les deux se voient connectés ;
 * - le curseur de Léa, nommé, apparaît chez l'hôte avec ce qu'elle tape dans Mesures ; son tracé en cours aussi ;
 * - la dalle de Léa, terminée, arrive chez l'hôte (un pas d'historique à son nom) ;
 * - Annuler chez l'hôte ne retire rien de Léa ; Annuler chez Léa retire sa dalle partout, Rétablir la remet ;
 * - l'hôte met Léa en lecture : sa Planche passe en lecture seule ; l'hôte arrête la session ;
 * - Léa ouvre une session, y invite Noé, puis perd l'accès au projet : Noé n'a pas de bouton pour clore ; le propriétaire du
 *   projet, non invité, la clôt après confirmation ; Noé lit qui l'a close et quand ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-a-plusieurs node apps/web/e2e/planche-a-plusieurs.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { appelPlaywright, inviterEtAccepter } from "./lib-invitations.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-a-plusieurs";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const erreurs = [];
const ouvrir = async (nom) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => erreurs.push(`${nom} : ${e.message}`));
  const email = `a-plusieurs-${nom}-${Date.now()}@example.com`;
  await inscrireDansLaPage(page, email, `planche-a-plusieurs-${nom}-ci-123`, BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  return { page, email, appel: appelPlaywright(context.request, BASE), vue: page.locator("[data-planche-vue]") };
};
const hote = await ouvrir("hote");
const lea = await ouvrir("lea");
const noe = await ouvrir("noe");
await hote.appel("PATCH", "/auth/me", { displayName: "Hôte" });
await lea.appel("PATCH", "/auth/me", { displayName: "Léa M." });

const projet = await hote.appel("POST", "/projects", { code: `AP-${Date.now().toString(36).slice(-5)}`, name: "Maison Morel" });
check("projet créé par l'hôte", projet.status === 201, String(projet.status));
const pid = projet.body?.id;
check("Léa éditrice du projet", (await inviterEtAccepter(hote.appel, lea.appel, pid, lea.email, "editeur")).ok);
check("Noé lecteur du projet", (await inviterEtAccepter(hote.appel, noe.appel, pid, noe.email, "lecteur")).ok);
// Une session montre le dessin entier, position comprise : un invité doit avoir le droit d'export (règle de main).
const noeId = ((m) => m?.user?.id ?? m?.id)((await noe.appel("GET", "/auth/me")).body);
check("Noé reçoit le droit d'export", (await hote.appel("PATCH", `/projects/${pid}/members/${noeId}`, { canExport: true })).status === 200);

for (const q of [hote, lea, noe]) {
  await q.page.goto(`${BASE}/sandbox`);
  await q.page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await q.page.waitForFunction(() => !!window.fadiPlanche);
  await q.page.waitForTimeout(800);
}
const dalles = (q) => q.page.evaluate(() => Object.keys(window.fadiPlanche.modele().annotations?.dalles ?? {}).length);
const famille = async (q) => {
  await q.vue.focus();
  await q.page.keyboard.press("Control+Shift+Space");
  await q.page.keyboard.press("Shift+B");
};
/** Pose une dalle rectangulaire au plan z = 0 par l'outil Dalle (Maj+B, F) ; `fin` = false s'arrête avant le dernier point. */
const dalle = async (q, x, y, l, p, fin = true) => {
  await famille(q);
  await q.page.locator("[data-planche-deux-temps-commande='outil:dalle']").waitFor();
  await q.page.keyboard.press("f");
  await q.page.locator("[data-planche-dalle-barre]").waitFor();
  const coins = [{ x, y }, { x: x + l, y }, { x: x + l, y: y + p }, { x, y: y + p }];
  for (const c of fin ? coins : coins.slice(0, 3)) {
    const e = await pointVisiblePlanche(q.page, { ...c, z: 0 });
    await q.page.mouse.move(e.x - 6, e.y - 4, { steps: 3 });
    await q.page.mouse.move(e.x, e.y, { steps: 3 });
    await q.page.mouse.click(e.x, e.y);
  }
  if (!fin) return;
  await q.vue.focus();
  await q.page.keyboard.press("Enter");
  await q.page.keyboard.press("Escape");
  await q.page.keyboard.press("Space");
};
const commandeSession = async (q) => {
  // La commande ouvre le panneau, ou le ferme s'il est déjà ouvert.
  if ((await q.page.evaluate(() => window.fadiPlanche.panneau())) === "session-dessin") return;
  await famille(q);
  await q.page.locator("[data-planche-deux-temps-commande='session-dessin']").waitFor();
  await q.page.keyboard.press("m");
  await q.page.locator("[data-planche-session]").waitFor();
};

/** Les listes hors session sont pliées par défaut. */
const ouvrirListe = async (q, cle) => {
  const liste = q.page.locator(`[data-planche-session-liste='${cle}']`);
  await liste.waitFor();
  if (!(await liste.evaluate((e) => e.open))) await liste.locator("summary").click();
  return liste;
};

// --- Une dalle dessinée par l'hôte, puis la session ---------------------------------------------------------------------
await dalle(hote, 0, 0, 6, 4);
await hote.page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.dalles ?? {}).length === 1);
// ±0,00 déclaré avant la session : il y sera en lecture seule (il n'est pas transmis aux participants).
const referenceZero = (q) => q.page.locator("[data-planche-niveaux-reference]");
await hote.page.locator("[data-planche-panneau-icone='niveaux']").click();
await referenceZero(hote).fill("42,84");
await referenceZero(hote).press("Enter");
await hote.page.locator("[data-planche-brouillon][data-sauvegarde='enregistre']").waitFor({ state: "attached" });
await commandeSession(hote);
check("commande Maj+B, M : panneau « Session de dessin »", (await hote.page.evaluate(() => window.fadiPlanche.panneau())) === "session-dessin");
await hote.page.locator("[data-planche-session='hors-session']").waitFor();
await hote.page.locator("[data-planche-session-projet]").selectOption(pid);
await hote.page.locator("[data-planche-session-ouvrir]").click();
await hote.page.locator("[data-planche-session-bandeau='connecte']").waitFor();
check("session ouverte : bandeau de présence connecté", true);
await hote.page.waitForFunction((email) => [...document.querySelectorAll("[data-planche-session-membre] option")].some((o) => o.textContent.startsWith(email)), lea.email);
const optionLea = await hote.page.locator("[data-planche-session-membre] option", { hasText: lea.email }).getAttribute("value");
await hote.page.locator("[data-planche-session-membre]").selectOption(optionLea);
await hote.page.locator("[data-planche-session-inviter]").click();
await hote.page.locator(`[data-planche-session-participant='${optionLea}']`).waitFor();
check("Léa invitée (membre du projet, droit de dessiner)", (await hote.page.locator(`[data-planche-session-participant='${optionLea}']`).getAttribute("data-planche-session-droit")) === "dessine");

// --- Léa rejoint ------------------------------------------------------------------------------------------------------
await commandeSession(lea);
await ouvrirListe(lea, "invitations");
await lea.page.locator("[data-planche-session-rejoindre]").first().click();
await lea.page.locator("[data-planche-session-bandeau='connecte']").waitFor();
await lea.page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.dalles ?? {}).length === 1);
check("Léa rejoint : le dessin de la session s'ouvre chez elle", (await dalles(lea)) === 1);
await hote.page.waitForFunction(() => document.querySelector("[data-planche-session-bandeau]")?.getAttribute("data-planche-session-presents") === "2");
check("présence : deux participants connectés chez l'hôte", true);
for (const [q, nom] of [[hote, "hote"], [lea, "invitee"]]) {
  await q.page.locator("[data-planche-panneau-icone='niveaux']").click();
  await referenceZero(q).waitFor();
  const aide = await q.page.locator(".planche-niveaux-reference-aide").innerText();
  check(`session : ±0,00 en lecture seule avec son motif (${nom})`, (await referenceZero(q).isDisabled()) && aide.includes("Quittez la session partagée pour modifier le ±0,00.") && (await referenceZero(q).inputValue()) === (q === hote ? "42,84" : ""), `${await referenceZero(q).inputValue()} · ${aide}`);
  await q.page.locator("[data-planche-panneau='niveaux']").screenshot({ path: `${OUT}/zero-session-${nom}.png` });
}
await commandeSession(hote);
await lea.page.locator("[data-planche-panneau-icone='niveaux']").click();
await lea.page.keyboard.press("Escape");

// --- Curseur nommé, saisie de Mesures et tracé en cours de Léa, chez l'hôte -------------------------------------------
// Le panneau de l'hôte se ferme (même commande) : la vue est dégagée.
await famille(hote);
await hote.page.locator("[data-planche-deux-temps-commande='session-dessin']").waitFor();
await hote.page.keyboard.press("m");
await hote.page.waitForFunction(() => window.fadiPlanche.panneau() !== "session-dessin");
await dalle(lea, -5, -4, 3, 3, false);
await lea.page.keyboard.type("4,20");
const p = await pointVisiblePlanche(lea.page, { x: -4, y: 0, z: 0 });
await lea.page.mouse.move(p.x, p.y, { steps: 4 });
await hote.page.waitForFunction(() => window.fadiPlanche.participants().curseurs.some((c) => c.includes("Léa M.")), null, { timeout: 15000 }).catch(() => {});
const vus = await hote.page.evaluate(() => window.fadiPlanche.participants());
check("le curseur de Léa, nommé, apparaît chez l'hôte", vus.curseurs.some((c) => c.includes("Léa M.")), JSON.stringify(vus));
check("ce qu'elle tape dans Mesures aussi", vus.curseurs.some((c) => c.includes("4,20")), JSON.stringify(vus.curseurs));
check("son tracé en cours aussi", vus.traces >= 1, String(vus.traces));
await hote.page.screenshot({ path: `${OUT}/a-plusieurs-6a-hote.png` });
await lea.page.keyboard.press("Escape");
await lea.page.keyboard.press("Escape");

// --- Dalle de Léa : enregistrée, arrivée chez l'hôte à son nom ------------------------------------------------------------
await dalle(lea, -5, -4, 3, 3);
await lea.page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.dalles ?? {}).length === 2);
await hote.page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.dalles ?? {}).length === 2, null, { timeout: 15000 }).catch(() => {});
check("la dalle de Léa arrive chez l'hôte", (await dalles(hote)) === 2, String(await dalles(hote)));
const op = await hote.page.evaluate(() => window.fadiPlanche.derniereOperation());
check("un pas d'historique à son nom", (op ?? "").startsWith("Léa M."), op ?? "");

// --- Annuler : chacun les siennes -----------------------------------------------------------------------------------
await hote.vue.focus();
await hote.page.keyboard.press("Control+z");
await hote.page.waitForTimeout(500);
check("Annuler chez l'hôte ne retire pas la dalle de Léa", (await dalles(hote)) === 2 && (await dalles(lea)) === 2);
await lea.vue.focus();
await lea.page.keyboard.press("Control+z");
for (const cote of [hote, lea]) await cote.page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.dalles ?? {}).length === 1, null, { timeout: 15000 }).catch(() => {});
check("Annuler chez Léa retire sa dalle partout", (await dalles(hote)) === 1 && (await dalles(lea)) === 1, `${await dalles(hote)} / ${await dalles(lea)}`);
await lea.vue.focus();
await lea.page.keyboard.press("Control+y");
// Attendre l'état observable des deux côtés : chez l'hôte (diffusion) et chez Léa (son historique local).
for (const cote of [hote, lea]) await cote.page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.dalles ?? {}).length === 2, null, { timeout: 15000 }).catch(() => {});
check("Rétablir chez Léa la remet partout", (await dalles(hote)) === 2 && (await dalles(lea)) === 2, `${await dalles(hote)} / ${await dalles(lea)}`);

// --- Droit de dessiner retiré, puis session arrêtée -----------------------------------------------------------------------
await commandeSession(hote);
await hote.page.locator(`[data-planche-session-changer-droit='${optionLea}']`).click();
await lea.page.waitForFunction(() => document.querySelector("[data-planche-session-bandeau]")?.textContent?.includes("lecture seule"), null, { timeout: 15000 }).catch(() => {});
check("Léa mise en lecture : sa Planche passe en lecture seule", (await lea.page.locator("[data-planche-session-bandeau]").textContent())?.includes("lecture seule") ?? false);
await hote.page.screenshot({ path: `${OUT}/a-plusieurs-6b-panneau.png` });
await hote.page.locator("[data-planche-session-arreter]").click();
// Attendre l'état observable des deux côtés : l'hôte retire son bandeau à la réponse de l'arrêt, Léa à la diffusion.
for (const cote of [hote, lea]) await cote.page.waitForFunction(() => !document.querySelector("[data-planche-session-bandeau]"), null, { timeout: 15000 }).catch(() => {});
const bandeaux = [await hote.page.locator("[data-planche-session-bandeau]").count(), await lea.page.locator("[data-planche-session-bandeau]").count()];
check("session arrêtée : le bandeau disparaît chez chacun", bandeaux[0] === 0 && bandeaux[1] === 0, `hôte ${bandeaux[0]} / Léa ${bandeaux[1]}`);
check("la Planche de Léa reste à elle, avec le dessin de la session", (await dalles(lea)) === 2);

// --- Session sans hôte : close par le propriétaire du projet, qui n'y est pas invité -----------------------------------------
await commandeSession(lea);
await lea.page.locator("[data-planche-session='hors-session']").waitFor();
await lea.page.locator("[data-planche-session-projet]").selectOption(pid);
await lea.page.locator("[data-planche-session-ouvrir]").click();
await lea.page.locator("[data-planche-session-bandeau='connecte']").waitFor();
const optionNoe = await lea.page.locator("[data-planche-session-membre] option", { hasText: noe.email }).getAttribute("value");
await lea.page.locator("[data-planche-session-membre]").selectOption(optionNoe);
await lea.page.locator("[data-planche-session-inviter]").click();
await lea.page.locator(`[data-planche-session-participant='${optionNoe}']`).waitFor();
await commandeSession(noe);
const invitations = await ouvrirListe(noe, "invitations");
check("listes pliées : le résumé donne le nombre", (await invitations.locator("summary").textContent()).includes("1 session"));
await noe.page.locator("[data-planche-session-rejoindre]").first().click();
await noe.page.locator("[data-planche-session-bandeau='connecte']").waitFor();
check("Léa perd l'accès au projet", (await hote.appel("DELETE", `/projects/${pid}/members/${optionLea}`)).status === 204);
// Le panneau relit les participants à son ouverture.
await famille(noe);
await noe.page.locator("[data-planche-deux-temps-commande='session-dessin']").waitFor();
await noe.page.keyboard.press("m");
await noe.page.waitForFunction(() => window.fadiPlanche.panneau() !== "session-dessin");
await commandeSession(noe);
await noe.page.locator("[data-planche-session-orpheline]").waitFor();
check("Noé lit que la session n'a plus d'hôte, sans bouton pour la clore", (await noe.page.locator("[data-planche-session-clore]").count()) === 0);
// Le panneau de l'hôte est resté ouvert depuis l'arrêt de la première session : rouvert, il relit ses projets.
await famille(hote);
await hote.page.locator("[data-planche-deux-temps-commande='session-dessin']").waitFor();
await hote.page.keyboard.press("m");
await hote.page.waitForFunction(() => window.fadiPlanche.panneau() !== "session-dessin");
await commandeSession(hote);
const sansHote = await ouvrirListe(hote, "sans-hote");
check("le propriétaire lit « 1 session à clore »", (await sansHote.locator("summary").textContent()).includes("1 session à clore"));
await hote.page.locator("[data-planche-session-clore]").click();
await hote.page.locator("[data-planche-session-confirmer]").waitFor();
await hote.page.screenshot({ path: `${OUT}/sans-hote-confirmation.png` });
await hote.page.locator("[data-planche-session-clore-confirmer]").click();
await noe.page.waitForFunction(() => document.querySelector("[data-planche-session] [role=status]")?.textContent?.includes("a été close par Hôte le "));
check("Noé lit qui a clos la session et quand", / a été close par Hôte le \d{2}\.\d{2}\.\d{4} à \d{2}:\d{2}\./.test(await noe.page.locator("[data-planche-session] [role=status]").textContent()));
await noe.page.waitForFunction(() => !document.querySelector("[data-planche-session-bandeau]"));
check("la Planche de Noé garde le dessin de la session", (await dalles(noe)) === (await dalles(lea)));
await famille(noe);
await noe.page.locator("[data-planche-deux-temps-commande='session-dessin']").waitFor();
await noe.page.keyboard.press("m");
await noe.page.waitForFunction(() => window.fadiPlanche.panneau() !== "session-dessin");
await commandeSession(noe);
const closes = await ouvrirListe(noe, "closes");
check("la session close reste citée à la réouverture", (await closes.locator("[data-planche-session-close]").textContent()).includes("Close par Hôte le "));
await noe.page.screenshot({ path: `${OUT}/sans-hote-close.png` });

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.error(`${echecs} échec(s)`);
  process.exit(1);
}
console.log("Recette « Dessiner à plusieurs » : tout est vert.");
