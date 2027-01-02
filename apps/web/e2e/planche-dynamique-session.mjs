/**
 * Recette DC-0 en session partagée : deux navigateurs, API avec `FADI_TEMPS_REEL=1`.
 * - l'hôte ouvre une session sur un dessin de deux étagères dynamiques de 2 m ; Léa la rejoint ;
 * - Léa agrandit une étagère × 3, puis l'hôte agrandit l'autre × 2, par l'outil Échelle : chacune est recalculée, à
 *   l'échelle 1, et l'autre ne bouge pas ; les deux navigateurs portent le même dessin ;
 * - chacun n'annule que la sienne ; Léa change ensuite une option pour « Celle-ci seulement » (DC-1) : la copie se sépare chez
 *   les deux, celle de l'hôte garde sa valeur, et son annulation, demandée pendant l'enregistrement, les réunit ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-dynamique-session node apps/web/e2e/planche-dynamique-session.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { agrandir, etat, graine, semer } from "./lib-etagere-dynamique.mjs";
import { attendu } from "./lib-attente.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { appelPlaywright, inviterEtAccepter } from "./lib-invitations.mjs";
import { attendreSynchroAuRepos } from "./lib-synchro-planche.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-dynamique-session";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined }));
const erreurs = [];
const ouvrir = async (nom) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => erreurs.push(`${nom} : ${e.message}`));
  const email = `a-plusieurs-${nom}-${Date.now()}@example.com`;
  await inscrireDansLaPage(page, email, `planche-dynamique-session-${nom}-ci-123`, BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  return { page, email, appel: appelPlaywright(context.request, BASE), vue: page.locator("[data-planche-vue]") };
};
const hote = await ouvrir("hote");
const lea = await ouvrir("lea");
await hote.appel("PATCH", "/auth/me", { displayName: "Hôte" });
await lea.appel("PATCH", "/auth/me", { displayName: "Léa M." });

const projet = await hote.appel("POST", "/projects", { code: `AP-${Date.now().toString(36).slice(-5)}`, name: "Maison Morel" });
check("projet créé par l'hôte", projet.status === 201, String(projet.status));
const pid = projet.body?.id;
check("Léa éditrice du projet", (await inviterEtAccepter(hote.appel, lea.appel, pid, lea.email, "editeur")).ok);

for (const q of [hote, lea]) {
  await q.page.goto(`${BASE}/sandbox`);
  await q.page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await q.page.waitForFunction(() => !!window.fadiPlanche);
  await q.page.waitForTimeout(800);
}
const famille = async (q) => {
  await q.vue.focus();
  await q.page.keyboard.press("Control+Shift+Space");
  await q.page.keyboard.press("Shift+B");
};
const commandeSession = async (q) => {
  // La commande ouvre le panneau, ou le ferme s'il est déjà ouvert.
  if ((await q.page.evaluate(() => window.fadiPlanche.panneau())) === "session-dessin") return;
  await famille(q);
  await q.page.locator("[data-planche-deux-temps-commande='session-dessin']").waitFor();
  await q.page.keyboard.press("m");
  await q.page.locator("[data-planche-session]").waitFor();
};

// --- Le dessin de l'hôte, puis la session -------------------------------------------------------------------------------
const g = graine(1);
await semer(hote.page, g);
await attendreSynchroAuRepos(hote.page, { envoiAccepte: true });
await commandeSession(hote);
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

await commandeSession(lea);
await lea.page.locator("[data-planche-session-rejoindre]").first().click();
await lea.page.locator("[data-planche-session-bandeau='connecte']").waitFor();
await lea.page.waitForFunction((id) => !!window.fadiPlanche.modele().racine.occurrences[id], g.id);
for (const q of [hote, lea]) {
  if ((await q.page.evaluate(() => window.fadiPlanche.panneau())) !== "session-dessin") continue;
  await famille(q);
  await q.page.locator("[data-planche-deux-temps-commande='session-dessin']").waitFor();
  await q.page.keyboard.press("m");
  await q.page.waitForFunction(() => window.fadiPlanche.panneau() !== "session-dessin");
}

/** Ce que porte chaque étagère, hors identifiants : longueur, objets, échelle, nom. */
const lu = async (q, id) => {
  const { longueur, objets, echelle, nom } = await etat(q.page, id);
  return `${longueur} · ${objets} · ${echelle} · ${nom}`;
};
/** Attend que l'étagère ait cette longueur chez les deux. */
const chezLesDeux = async (id, longueur) => {
  for (const q of [hote, lea]) await attendu(q.page.waitForFunction(([i, l]) => {
    const m = window.fadiPlanche.modele();
    return m.definitions[m.racine.occurrences[i].definition].dynamique.parametres[0].valeur === l;
  }, [id, longueur], { timeout: 15000 }), `étagère à ${longueur} chez ${q === hote ? "l'hôte" : "l'invitée"}`);
  return [await lu(hote, id), await lu(lea, id)];
};
const memeDessin = async () => {
  const [a, b] = await Promise.all([hote, lea].map((q) => q.page.evaluate(() => {
    const m = window.fadiPlanche.modele();
    const trier = (v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, trier(v[k])])) : Array.isArray(v) ? v.map(trier) : v);
    return JSON.stringify(trier({ racine: m.racine.occurrences, definitions: m.definitions }));
  })));
  return a === b;
};
const DEUX = "2 m · 5 · 1 · Étagère";
const SIX = "6 m · 13 · 1 · Étagère 6,00 m";
const QUATRE = "4 m · 9 · 1 · Étagère 4,00 m";

// --- Léa agrandit la sienne, puis l'hôte l'autre ------------------------------------------------------------------------
await agrandir(lea.page, "o901", "x", 3);
let r = await chezLesDeux("o901", "6 m");
check("l'étagère agrandie par Léa est recalculée chez les deux", r.every((x) => x === SIX), r.join(" | "));
r = await chezLesDeux(g.id, "2 m");
check("l'autre ne bouge pas", r.every((x) => x === DEUX), r.join(" | "));
check("même dessin chez les deux après le geste de Léa", await memeDessin());
await agrandir(hote.page, g.id, "x", 2);
r = await chezLesDeux(g.id, "4 m");
check("l'étagère agrandie par l'hôte est recalculée chez les deux", r.every((x) => x === QUATRE), r.join(" | "));
r = await chezLesDeux("o901", "6 m");
check("celle de Léa garde ses 6 m", r.every((x) => x === SIX), r.join(" | "));
check("même dessin chez les deux après le geste de l'hôte", await memeDessin());
await hote.page.screenshot({ path: `${OUT}/hote.png` });
await lea.page.screenshot({ path: `${OUT}/lea.png` });

// --- Chacun n'annule que la sienne ------------------------------------------------------------------------------------
await lea.vue.focus();
await lea.page.keyboard.press("Escape");
await lea.page.keyboard.press("Control+z");
r = await chezLesDeux("o901", "2 m");
check("Annuler chez Léa rend ses 2 m à la sienne, partout", r.every((x) => x === DEUX), r.join(" | "));
r = await chezLesDeux(g.id, "4 m");
check("celle de l'hôte garde ses 4 m", r.every((x) => x === QUATRE), r.join(" | "));
check("même dessin chez les deux après l'annulation", await memeDessin());
// --- DC-1 : une option pour une seule copie -----------------------------------------------------------------------------
await hote.vue.focus();
await hote.page.keyboard.press("Escape");
await hote.page.keyboard.press("Control+z");
await chezLesDeux(g.id, "2 m");
await lea.page.locator("[data-planche-menu-ouvrir]").click();
await lea.page.locator('[data-planche-menu-item="extensions"]').click();
await lea.page.locator('[data-planche-extension-interrupteur="dynamiques"]').click();
await lea.page.keyboard.press("Escape");
await lea.page.keyboard.press("Escape");
await lea.page.evaluate(() => window.fadiPlanche.choisir(["o901"]));
await lea.page.locator('[data-planche-panneau-icone="dynamique"]').click();
await lea.page.locator('[data-planche-dynamique-portee="seule"]').check();
await lea.page.locator('details[data-section-pliable="dynamique-options"] > summary').click();
const repere = lea.page.locator('[data-planche-dynamique-option="Repere"]');
// L'enregistrement de Léa est encore en cours quand Léa annule : sa relecture est retenue jusqu'à la touche.
let laisserPasser;
const annulationDemandee = new Promise((r) => { laisserPasser = r; });
await lea.page.route(/\/sessions-dessin\/[^/?]+\?depuis=/, async (route) => {
  await annulationDemandee;
  await route.continue();
});
const relecture = lea.page.waitForRequest(/\/sessions-dessin\/[^/?]+\?depuis=/, { timeout: 15000 }).then(() => true, () => false);
await repere.fill("B");
await repere.press("Enter");
const reperes = (q) => q.page.evaluate((ids) => {
  const m = window.fadiPlanche.modele();
  return ids.map((i) => m.definitions[m.racine.occurrences[i].definition].dynamique.parametres[1].valeur).join(" ");
}, [g.id, "o901"]);
const attendreReperes = async (v) => {
  for (const q of [hote, lea]) await attendu(q.page.waitForFunction(([ids, voulu]) => {
    const m = window.fadiPlanche.modele();
    return ids.map((i) => m.definitions[m.racine.occurrences[i].definition].dynamique.parametres[1].valeur).join(" ") === voulu;
  }, [[g.id, "o901"], v], { timeout: 15000 }), `repères ${v} chez ${q === hote ? "l'hôte" : "l'invitée"}`);
  return [await reperes(hote), await reperes(lea)];
};
r = await attendreReperes("A B");
check("« Celle-ci seulement » chez Léa : la copie se sépare chez les deux, celle de l'hôte garde A", r.every((x) => x === "A B"), r.join(" | "));
check("même dessin chez les deux après la séparation", await memeDessin());
check("l'option de Léa est encore en cours d'enregistrement quand Léa annule", await relecture);
await lea.vue.focus();
await lea.page.keyboard.press("Control+z");
laisserPasser();
r = await attendreReperes("A A");
check("Annuler chez Léa réunit les deux copies, partout", r.every((x) => x === "A A") && (await hote.page.evaluate((i) => { const o = window.fadiPlanche.modele().racine.occurrences; return o[i].definition === o.o901.definition; }, g.id)), r.join(" | "));
check("même dessin chez les deux après la réunion", await memeDessin());
check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette DC-0 en session partagée : tout est conforme.");
process.exit(echecs ? 1 : 0);
