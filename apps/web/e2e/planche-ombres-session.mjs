/**
 * Recette « Ombre capturée dans une session de dessin » de la Planche, deux navigateurs, API avec `FADI_TEMPS_REEL=1` :
 * - l'hôte ouvre la session sans Emplacement, le déclare ensuite et capture une ombre : Léa reçoit un groupe vide ;
 * - Léa efface tout : l'hôte perd le reste, pas son ombre ; elle annule, le dessin revient ;
 * - l'hôte annule puis rétablit sa capture : l'ombre revient entière ;
 * - une opération refusée par le serveur est dite en entier, aussi à 390 px.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-ombres-session node apps/web/e2e/planche-ombres-session.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";
import { appelPlaywright, inviterEtAccepter } from "./lib-invitations.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-ombres-session";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const erreurs = [];
const ouvrir = async (nom) => {
  const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", timezoneId: "Europe/Zurich" }));
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => erreurs.push(`${nom} : ${e.message}`));
  const email = `ombres-session-${nom}-${Date.now()}@example.com`;
  await inscrireDansLaPage(page, email, `planche-ombres-session-${nom}-ci-123`, BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.waitForTimeout(800);
  return { page, email, appel: appelPlaywright(context.request, BASE), vue: page.locator("[data-planche-vue]"), racine: page.locator("[data-sandbox-planche]") };
};
const hote = await ouvrir("hote"), lea = await ouvrir("lea");
const projet = (await hote.appel("POST", "/projects", { code: `OS-${Date.now().toString(36).slice(-5)}`, name: "Maison d'essai" })).body?.id;
check("Léa éditrice du projet", (await inviterEtAccepter(hote.appel, lea.appel, projet, lea.email, "editeur")).ok);

const { page } = hote;
const ecran = (q) => page.evaluate((x) => {
  const b = document.querySelector("[data-planche-vue] canvas").getBoundingClientRect(), e = window.fadiPlanche.versEcran(x);
  return { x: b.x + e.x, y: b.y + e.y };
}, q);
const survoler = async (q) => { const e = await ecran(q); await page.mouse.move(e.x, e.y, { steps: 4 }); return e; };
const cliquer = async (q) => { const e = await survoler(q); await page.mouse.click(e.x, e.y); await page.waitForTimeout(40); };
const saisir = async (t) => { await page.keyboard.type(t); await page.keyboard.press("Enter"); await page.waitForTimeout(120); };
const famille = async (q, ...touches) => {
  await q.vue.focus();
  await q.page.keyboard.press("Control+Shift+Space");
  await q.page.locator("[data-planche-deux-temps]").waitFor();
  for (const t of touches) { await q.page.keyboard.press(t); await q.page.waitForTimeout(100); }
};
/** Ce que chacun a du dessin : faces de la racine, groupes avec leur nom et leurs arêtes. */
const etat = (q) => q.page.evaluate(() => {
  const m = window.fadiPlanche.modele();
  return { faces: Object.keys(m.racine.faces).length, groupes: Object.values(m.racine.occurrences).map((o) => ({ nom: m.definitions[o.definition].nom, aretes: Object.keys(m.definitions[o.definition].contenu.aretes).length })), texte: JSON.stringify(m) };
});
const attendre = async (q, predicat, quoi) => {
  for (let i = 0; i < 60; i++) { const e = await etat(q); if (predicat(e)) return e; await q.page.waitForTimeout(250); }
  const e = await etat(q);
  check(quoi, false, JSON.stringify({ faces: e.faces, groupes: e.groupes }));
  return e;
};

// --- Une boîte et un poteau, puis la session, sans Emplacement ----------------------------------------------------------
await hote.vue.focus();
await page.keyboard.press("r");
await cliquer({ x: 0, y: 0, z: 0 });
await survoler({ x: 2, y: 1.5, z: 0 });
await saisir("4;3");
await page.keyboard.press("p");
await cliquer({ x: 2, y: 1.5, z: 0 });
await saisir("3");
await page.keyboard.press("Escape");
// Le toit se voit presque par la tranche : approcher le pointeur du poteau, pour viser sa face et non une arête.
await survoler({ x: 2, y: 1.5, z: 3 });
for (let i = 0; i < 4; i++) {
  await page.mouse.wheel(0, -240);
  await page.waitForTimeout(80);
}
await page.keyboard.press("r");
await cliquer({ x: 1.75, y: 1.25, z: 3 });
await survoler({ x: 2.1, y: 1.6, z: 3 });
await saisir("0,5;0,5");
await page.keyboard.press("p");
await cliquer({ x: 2, y: 1.5, z: 3 });
await saisir("1");
await page.keyboard.press("Escape");
const toit = await page.evaluate(() => {
  const c = window.fadiPlanche.modele().racine;
  return Object.values(c.faces).find((f) => f.trous.length === 1 && f.exterieur.every((s) => Math.abs(c.sommets[s].position.z - 3) < 1e-6))?.id ?? null;
});
check("boîte et poteau dessinés", toit !== null);
await famille(hote, "Shift+B", "m");
await page.locator("[data-planche-session='hors-session']").waitFor();
await page.locator("[data-planche-session-projet]").selectOption(projet);
await page.locator("[data-planche-session-ouvrir]").click();
await page.locator("[data-planche-session-bandeau='connecte']").waitFor();
const option = page.locator("[data-planche-session-membre] option", { hasText: lea.email });
await option.waitFor({ state: "attached" });
await page.locator("[data-planche-session-membre]").selectOption(await option.getAttribute("value"));
await page.locator("[data-planche-session-inviter]").click();
await famille(lea, "Shift+B", "m");
await lea.page.locator("[data-planche-session-rejoindre]").first().click();
await lea.page.locator("[data-planche-session-bandeau='connecte']").waitFor();
const depart = await attendre(lea, (e) => e.faces > 5, "Léa reçoit la boîte");

// --- L'hôte déclare l'Emplacement et capture une ombre -------------------------------------------------------------------
await hote.racine.locator("[data-planche-menu-ouvrir]").click();
await hote.racine.locator('[data-planche-menu-item="extensions"]').click();
await page.locator('[data-planche-extension-interrupteur="emplacement"]').click();
await page.locator("[data-planche-panneau-icone='emplacement']").waitFor({ state: "attached" });
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
await hote.racine.locator('[data-planche-panneau-icone="emplacement"]').click();
const lieu = hote.racine.locator("[data-planche-lieu]");
for (const [champ, valeur] of [["lieu", "Parcelle exemple"], ["latitude", "46,2"], ["longitude", "6,15"], ["nord", "0"]]) await lieu.locator(`[data-planche-lieu-champ="${champ}"]`).fill(valeur);
await lieu.locator("[data-planche-lieu-enregistrer]").click();
await page.waitForTimeout(400);
await hote.racine.locator('[data-planche-panneau-icone="ombres"]').click();
const opt = hote.racine.locator("[data-planche-ombres]");
await opt.locator("[data-planche-ombres-fuseau]").selectOption("Europe/Zurich");
await opt.locator('[data-planche-option="date"]').fill("2026-06-21");
await opt.locator('[data-planche-option="heure"]').fill("13");
await opt.locator('[data-planche-option="heure"]').dispatchEvent("input");
await page.waitForTimeout(400);
await page.evaluate((id) => window.fadiPlanche.choisir([id]), toit);
await page.waitForFunction(() => document.querySelector("[data-planche-ombre-face] b")?.textContent.includes("m²"));
await famille(hote, "Shift+T", "f");
const OMBRE = "Ombre 21.06 13 h 00";
const capture = await attendre(hote, (e) => e.groupes.length === 1 && e.groupes[0].aretes > 0, "ombre capturée chez l'hôte");
check("l'hôte a son ombre, entière", capture.groupes[0]?.nom === OMBRE && capture.groupes[0].aretes > 3, JSON.stringify(capture.groupes));
const recu = await attendre(lea, (e) => e.groupes.length === 1, "Léa reçoit l'opération");
check("Léa reçoit un groupe vide, sans date, heure ni tracé", recu.groupes[0]?.nom === "Réservé à l'hôte" && recu.groupes[0].aretes === 0 && !/Ombre \d|13 h 00|21\.06|46[.,]2/.test(recu.texte), JSON.stringify(recu.groupes));
await page.screenshot({ path: `${OUT}/1-hote.png` });
await lea.page.screenshot({ path: `${OUT}/2-lea.png` });

// --- Léa efface tout, puis annule ----------------------------------------------------------------------------------------
await lea.vue.focus();
await lea.page.keyboard.press("Control+a");
await lea.page.waitForFunction(() => window.fadiPlanche.selection().length > 5);
await lea.page.keyboard.press("Delete");
const efface = await attendre(hote, (e) => e.faces === 0, "l'effacement de Léa arrive chez l'hôte");
check("Léa efface tout : l'ombre de l'hôte reste, entière", efface.groupes.length === 1 && efface.groupes[0].nom === OMBRE && efface.groupes[0].aretes === capture.groupes[0].aretes, JSON.stringify(efface.groupes));
await lea.page.waitForTimeout(600);
await lea.vue.focus();
await lea.page.keyboard.press("Control+z");
const revenu = await attendre(hote, (e) => e.faces === depart.faces, "l'annulation de Léa arrive chez l'hôte");
check("Léa annule : le dessin revient, l'ombre n'est ni perdue ni doublée", revenu.groupes.length === 1 && revenu.groupes[0].aretes === capture.groupes[0].aretes, JSON.stringify(revenu.groupes));

// --- L'hôte annule sa capture, puis la rétablit --------------------------------------------------------------------------
await hote.vue.focus();
await page.keyboard.press("Control+z");
const sans = await attendre(hote, (e) => e.groupes.length === 0, "l'hôte annule sa capture");
check("Annuler chez l'hôte : son ombre part, chez lui et chez Léa", sans.groupes.length === 0 && (await attendre(lea, (e) => e.groupes.length === 0, "Léa suit l'annulation")).groupes.length === 0);
await hote.vue.focus();
await page.keyboard.press("Control+y");
const retablie = await attendre(hote, (e) => e.groupes.length === 1 && e.groupes[0].aretes > 0, "l'hôte rétablit sa capture");
check("Rétablir : l'ombre revient entière", retablie.groupes[0]?.nom === OMBRE && retablie.groupes[0].aretes === capture.groupes[0].aretes, JSON.stringify(retablie.groupes));

// --- Un refus du serveur se lit en entier, aussi sur un téléphone ---------------------------------------------------------
await page.route("**/sessions-dessin/*/operations", (r) => r.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "page_a_recharger", message: "Rechargez cette page de Fadi : elle date d’avant une mise à jour. Votre opération n’est pas enregistrée." }) }));
await hote.vue.focus();
await page.keyboard.press("Space");
await page.keyboard.press("Control+a");
await page.waitForFunction(() => window.fadiPlanche.selection().length > 5);
await page.keyboard.press("Delete");
await page.waitForFunction(() => document.querySelector("[data-planche-etat]")?.textContent.includes("Rechargez cette page"));
check("refusé : le dessin de l'hôte ne change pas", (await attendre(hote, (e) => e.faces === depart.faces, "le dessin refusé revient")).groupes.length === 1);
for (const [width, height] of [[1440, 900], [390, 844]]) {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(600);
  const lu = await page.evaluate(() => {
    const p = document.querySelector("[data-planche-etat]"), b = p.getBoundingClientRect();
    return { entier: p.scrollHeight <= p.clientHeight + 1 && p.scrollWidth <= p.clientWidth + 1, dansLaPage: b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight,
      // Panneau « Ombres » encore ouvert : rien n'est posé sur le message, d'un bord à l'autre de chaque ligne.
      couvert: [0.1, 0.3, 0.5, 0.7, 0.9].flatMap((y) => [0.02, 0.25, 0.5, 0.75, 0.98].map((x) => document.elementFromPoint(b.left + x * b.width, b.top + y * b.height))).filter((e) => !e || !p.contains(e)).map((e) => e?.className ?? "hors page") };
  });
  check(`refus lu en entier à ${width} px, devant le panneau ouvert`, lu.entier && lu.dansLaPage && lu.couvert.length === 0, JSON.stringify(lu));
  await page.screenshot({ path: `${OUT}/3-refus-${width}.png` });
}

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.error(`${echecs} échec(s)`);
  process.exit(1);
}
console.log("Recette « Ombre capturée dans une session de dessin » : tout est vert.");
