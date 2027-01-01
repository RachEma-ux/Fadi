/**
 * Recette F19, lot 4 « Réserver un groupe, un composant ou une balise en session » (point 79 validé le 30.11.2026 ;
 * maquettes `analyses/familles/F19-Collaboration/maquettes/f19-lot4a-reserve-chez-un-autre.png`, `f19-lot4b-hote.png`),
 * deux navigateurs, API avec `FADI_TEMPS_REEL=1` :
 * - l'hôte (propriétaire d'un projet) et Léa (éditrice) ; deux groupes « Abri » et « Remise » ; session, Léa la rejoint ;
 * - l'hôte choisit « Abri », Ctrl+Maj+Espace, Maj+L, V : réservé ; chez Léa, l'objet est encadré « Réservé par Hôte » ;
 * - Léa renomme « Abri » : refusé, le message dit qui l'a réservé ; elle renomme « Remise » : enregistré ;
 * - l'hôte renomme « Abri » librement ; Léa réserve « Remise » (clic droit) ; l'hôte retire sa réservation dans le
 *   panneau ; Léa la reprend puis quitte la session : elle tombe ;
 * - hors session, la commande dit pourquoi ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-reservations node apps/web/e2e/planche-reservations.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { attendu as exiger } from "./lib-attente.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { appelPlaywright, inviterEtAccepter } from "./lib-invitations.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-reservations";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const erreurs = [];
try {
  const ouvrir = async (nom) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    page.on("pageerror", (e) => erreurs.push(`${nom} : ${e.message}`));
    const email = `reservations-${nom}-${Date.now()}@example.com`;
    await inscrireDansLaPage(page, email, `planche-reservations-${nom}-ci-123`, BASE);
    await page.waitForURL(/\/(accueil|projets)$/);
    return { page, email, appel: appelPlaywright(context.request, BASE), vue: page.locator("[data-planche-vue]"), racine: page.locator("[data-sandbox-planche]") };
  };
  const hote = await ouvrir("hote");
  const lea = await ouvrir("lea");
  await hote.appel("PATCH", "/auth/me", { displayName: "Hôte" });
  await lea.appel("PATCH", "/auth/me", { displayName: "Léa M." });
  const projet = await hote.appel("POST", "/projects", { code: `RS-${Date.now().toString(36).slice(-5)}`, name: "Maison Morel" });
  check("projet créé par l'hôte", projet.status === 201, String(projet.status));
  const pid = projet.body?.id;
  check("Léa éditrice du projet", (await inviterEtAccepter(hote.appel, lea.appel, pid, lea.email, "editeur")).ok);
  for (const q of [hote, lea]) {
    await q.page.goto(`${BASE}/sandbox`);
    await q.page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
    await q.page.waitForFunction(() => !!window.fadiPlanche);
    await q.page.waitForTimeout(800);
  }
  const modele = (q) => q.page.evaluate(() => window.fadiPlanche.modele());
  const nomDe = async (q, id) => {
    const m = await modele(q);
    return m.definitions[m.racine.occurrences[id]?.definition]?.nom ?? null;
  };
  const message = async (q, attendu) => {
    await exiger(q.page.waitForFunction((d) => [...document.querySelectorAll("[data-planche-message]")].some((e) => (e.textContent ?? "").includes(d)), attendu, { timeout: 15000 }), `message « ${attendu} »`);
    const tous = (await q.page.locator("[data-planche-message]").allTextContents()).map((x) => x.replace(/\s+/g, " ").trim().replace(/^\| /, ""));
    return tous.find((x) => x.includes(attendu)) ?? tous.join(" | ");
  };
  const groupe = async (q, fx, fy) => {
    const avant = new Set(Object.keys((await modele(q)).racine.occurrences));
    const faces = Object.keys((await modele(q)).racine.faces).length;
    await q.page.bringToFront();
    await q.vue.focus();
    await q.page.keyboard.press("r");
    await q.page.waitForFunction(() => window.fadiPlanche.outil() === "rectangle");
    const b = await q.page.locator("[data-planche-vue] canvas").boundingBox();
    await q.page.mouse.move(b.x + b.width * fx, b.y + b.height * fy, { steps: 4 });
    await q.page.mouse.click(b.x + b.width * fx, b.y + b.height * fy);
    await q.page.mouse.move(b.x + b.width * fx + 60, b.y + b.height * fy + 30, { steps: 4 });
    await q.page.keyboard.type("4;3");
    await q.page.keyboard.press("Enter");
    await q.page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.faces).length > n, faces);
    await q.page.keyboard.press("Space");
    await q.page.waitForFunction(() => window.fadiPlanche.outil() === "selection");
    const m = await modele(q);
    await q.page.evaluate((ids) => window.fadiPlanche.choisir(ids), [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)]);
    await q.vue.focus();
    await q.page.keyboard.press("Control+g");
    await q.page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.occurrences).length > n, avant.size);
    await q.page.keyboard.press("Escape");
    return Object.keys((await modele(q)).racine.occurrences).find((id) => !avant.has(id));
  };
  /** Renomme le groupe par Info entité ; rend sans attendre l'issue. */
  const renommer = async (q, id, nom) => {
    await q.page.evaluate((x) => window.fadiPlanche.choisir([x]), id);
    if ((await q.page.evaluate(() => window.fadiPlanche.panneau())) !== "info-entite") await q.racine.locator("[data-planche-panneau-icone='info-entite']").click();
    await q.page.waitForFunction((x) => {
      const m = window.fadiPlanche.modele();
      return window.fadiPlanche.selection().includes(x) &&
        document.querySelector("[data-planche-info-definition]")?.value === m.definitions[m.racine.occurrences[x].definition]?.nom;
    }, id);
    await q.racine.locator("[data-planche-info-definition]").fill(nom);
    await q.racine.locator("[data-planche-info-definition]").press("Tab");
  };
  const reserver = async (q, id) => {
    await q.page.evaluate((x) => window.fadiPlanche.choisir([x]), id);
    await q.vue.focus();
    await q.page.keyboard.press("Control+Shift+Space");
    await q.page.keyboard.press("Shift+L");
    await q.page.locator("[data-planche-deux-temps-commande='reserver-objet']").waitFor();
    await q.page.keyboard.press("v");
  };
  const panneauSession = async (q) => {
    if ((await q.page.evaluate(() => window.fadiPlanche.panneau())) === "session-dessin") return;
    await q.vue.focus();
    await q.page.keyboard.press("Control+Shift+Space");
    await q.page.keyboard.press("Shift+B");
    await q.page.locator("[data-planche-deux-temps-commande='session-dessin']").waitFor();
    await q.page.keyboard.press("m");
    await q.page.locator("[data-planche-session]").waitFor();
  };

  // ——— 0. Deux groupes chez l'hôte, la session, Léa la rejoint.
  const abri = await groupe(hote, 0.4, 0.55);
  const remise = await groupe(hote, 0.2, 0.3);
  await renommer(hote, abri, "Abri");
  await hote.page.waitForFunction((x) => { const m = window.fadiPlanche.modele(); return m.definitions[m.racine.occurrences[x].definition]?.nom === "Abri"; }, abri);
  await renommer(hote, remise, "Remise");
  await hote.page.waitForFunction((x) => { const m = window.fadiPlanche.modele(); return m.definitions[m.racine.occurrences[x].definition]?.nom === "Remise"; }, remise);
  check("deux groupes « Abri » et « Remise »", !!abri && !!remise && abri !== remise);
  // Hors session : la commande dit pourquoi.
  await reserver(hote, abri);
  const hors = await message(hote, "Réserver n'a de sens");
  check("hors session : « Réserver » dit pourquoi", hors.startsWith("Réserver n'a de sens qu'à plusieurs"), hors);
  await panneauSession(hote);
  await hote.page.locator("[data-planche-session='hors-session']").waitFor();
  await hote.page.locator("[data-planche-session-projet]").selectOption(pid);
  await hote.page.locator("[data-planche-session-ouvrir]").click();
  await hote.page.locator("[data-planche-session-bandeau='connecte']").waitFor();
  await hote.page.waitForFunction((email) => [...document.querySelectorAll("[data-planche-session-membre] option")].some((o) => o.textContent.startsWith(email)), lea.email);
  const idLea = await hote.page.locator("[data-planche-session-membre] option", { hasText: lea.email }).getAttribute("value");
  await hote.page.locator("[data-planche-session-membre]").selectOption(idLea);
  await hote.page.locator("[data-planche-session-inviter]").click();
  await hote.page.locator(`[data-planche-session-participant='${idLea}']`).waitFor();
  await panneauSession(lea);
  await lea.page.locator("[data-planche-session-rejoindre]").first().click();
  await lea.page.locator("[data-planche-session-bandeau='connecte']").waitFor();
  await lea.page.waitForFunction((x) => !!window.fadiPlanche.modele().racine.occurrences[x], abri);
  check("Léa rejoint : les deux groupes chez elle", !!(await modele(lea)).racine.occurrences[remise]);
  await hote.page.waitForFunction(() => document.querySelector("[data-planche-session-bandeau]")?.getAttribute("data-planche-session-presents") === "2");

  // ——— 1. L'hôte réserve « Abri » (Maj+L, V) ; chez Léa, l'objet est encadré à son nom.
  await reserver(hote, abri);
  const m1 = await message(hote, "réservé");
  check("l'hôte réserve « Abri »", m1.startsWith("« Abri » réservé : il ne change que par vous"), m1);
  const cadreHote = hote.page.locator(`[data-planche-reservation='${abri}']`);
  await cadreHote.waitFor();
  check("chez l'hôte : « Réservé par vous », en pointillé", (await cadreHote.getAttribute("data-planche-reservation-mienne")) === "oui" && /^Réservé par vous · depuis \d\d:\d\d$/.test((await cadreHote.textContent()) ?? ""), (await cadreHote.textContent()) ?? "");
  const cadreLea = lea.page.locator(`[data-planche-reservation='${abri}']`);
  await cadreLea.waitFor({ timeout: 15000 });
  check("chez Léa : « Réservé par Hôte · depuis … »", (await cadreLea.getAttribute("data-planche-reservation-mienne")) === "non" && /^Réservé par Hôte · depuis \d\d:\d\d$/.test((await cadreLea.textContent()) ?? ""), (await cadreLea.textContent()) ?? "");
  await panneauSession(lea);
  await lea.page.locator(`[data-planche-session-reservation='objet:${abri}']`).waitFor();
  const ligne = (await lea.page.locator(`[data-planche-session-reservation='objet:${abri}']`).textContent()).replace(/\s+/g, " ").trim();
  check("panneau de Léa : la réservation listée, sans bouton", /^AbriHôte\d\d:\d\d$/.test(ligne) && (await lea.page.locator(`[data-planche-session-liberer='objet:${abri}']`).count()) === 0, ligne);
  await lea.page.screenshot({ path: `${OUT}/1-reserve-chez-lea.png` });

  // ——— 2. Léa renomme « Abri » : refusé ; « Remise » : enregistré.
  await renommer(lea, abri, "Abri de Léa");
  const refus = await message(lea, "est réservé par Hôte");
  check("refus : « Abri » est réservé par Hôte depuis …, rien n'est enregistré", /^« Abri » est réservé par Hôte depuis \d\d:\d\d : votre opération \(.+\) n'est pas enregistrée\. Demandez-lui de le libérer\.$/.test(refus), refus);
  await lea.page.waitForFunction((x) => { const m = window.fadiPlanche.modele(); return m.definitions[m.racine.occurrences[x].definition]?.nom === "Abri"; }, abri);
  check("chez Léa, « Abri » revient à son nom", (await nomDe(lea, abri)) === "Abri");
  await lea.page.screenshot({ path: `${OUT}/2-refus.png` });
  await renommer(lea, remise, "Remise de Léa");
  await hote.page.waitForFunction((x) => { const m = window.fadiPlanche.modele(); return m.definitions[m.racine.occurrences[x].definition]?.nom === "Remise de Léa"; }, remise, { timeout: 15000 });
  check("Léa renomme « Remise » (libre) : arrivé chez l'hôte", true);

  // ——— 3. L'hôte change « Abri » librement.
  await renommer(hote, abri, "Abri bois");
  await lea.page.waitForFunction((x) => { const m = window.fadiPlanche.modele(); return m.definitions[m.racine.occurrences[x].definition]?.nom === "Abri bois"; }, abri, { timeout: 15000 });
  check("l'hôte renomme « Abri » : arrivé chez Léa", true);

  // ——— 4. Léa réserve « Remise » par le clic droit ; l'hôte la retire dans le panneau.
  await lea.page.keyboard.press("Escape");
  const p = await lea.page.evaluate((x) => { const m = window.fadiPlanche.modele(); const f = Object.values(m.definitions[m.racine.occurrences[x].definition].contenu.sommets); const t = m.racine.occurrences[x].transformation; const c = f.reduce((a, s) => ({ x: a.x + s.position.x / f.length, y: a.y + s.position.y / f.length, z: 0 }), { x: 0, y: 0, z: 0 }); return window.fadiPlanche.versEcran({ x: c.x + t[3], y: c.y + t[7], z: 0 }); }, remise);
  const b = await lea.page.locator("[data-planche-vue] canvas").boundingBox();
  await lea.page.evaluate(() => window.fadiPlanche.choisir([]));
  await lea.page.mouse.click(b.x + p.x, b.y + p.y, { button: "right" });
  await lea.page.waitForFunction(() => (window.fadiPlanche.menu() ?? []).includes("reserver-objet"));
  // Le menu peut s'ouvrir sous l'en-tête de la Planche : clic sur l'entrée elle-même.
  await lea.page.locator("[data-planche-menu-contextuel] [data-planche-menu='reserver-objet']").evaluate((e) => e.click());
  await panneauSession(hote);
  await hote.page.locator(`[data-planche-session-reservation='objet:${remise}']`).waitFor({ timeout: 15000 });
  check("chez l'hôte : « Remise » réservée par Léa, « Retirer la réservation »", ((await hote.page.locator(`[data-planche-session-liberer='objet:${remise}']`).textContent()) ?? "").trim() === "Retirer la réservation");
  await hote.page.screenshot({ path: `${OUT}/3-hote.png` });
  await hote.page.locator(`[data-planche-session-liberer='objet:${remise}']`).click();
  await lea.page.waitForFunction((x) => !document.querySelector(`[data-planche-reservation='${x}']`), remise, { timeout: 15000 });
  check("l'hôte retire la réservation de Léa : elle tombe chez Léa", (await lea.page.locator(`[data-planche-reservation='${remise}']`).count()) === 0);

  // ——— 5. Léa la reprend, puis quitte la session : sa réservation tombe.
  await reserver(lea, remise);
  await hote.page.locator(`[data-planche-session-reservation='objet:${remise}']`).waitFor({ timeout: 15000 });
  await panneauSession(lea);
  await lea.page.locator("[data-planche-session-quitter]").click();
  await hote.page.waitForFunction((x) => !document.querySelector(`[data-planche-session-reservation='objet:${x}']`), remise, { timeout: 15000 });
  check("Léa quitte la session : sa réservation tombe", (await hote.page.locator(`[data-planche-session-reservation='objet:${remise}']`).count()) === 0);
  check("celle de l'hôte reste", (await hote.page.locator(`[data-planche-session-reservation='objet:${abri}']`).count()) === 1);

  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
} catch (e) {
  check("déroulé de la recette", false, e instanceof Error ? e.stack : String(e));
} finally {
  await browser.close();
}
console.log(echecs ? `recette planche-reservations : ${echecs} échec(s)` : "recette planche-reservations : tout est vert");
process.exit(echecs ? 1 : 0);
