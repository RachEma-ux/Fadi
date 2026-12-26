/**
 * Panneau « Navigation » de la Planche (visa du coordinateur, 25.12.2026) : réglages de l'Atelier repris, réglage
 * unique de l'appareil pour l'Atelier et la Planche (clé commune), menu Caméra à l'ordinateur, menu ☰ au téléphone
 * seulement, bloc « Deux doigts en 3D » d'abord au toucher. Chaque geste décrit est essayé dans la vue : molette,
 * molette maintenue, Maj + molette maintenue ; au trackpad, deux doigts, Maj + deux doigts, pincement. Espace + glisser
 * et clic droit glissé ne naviguent pas dans la Planche : ils ne sont pas décrits. FR et EN, 1280 et 390.
 *
 *   BASE_URL=http://localhost:3001 node apps/web/e2e/planche-reglages-navigation.mjs
 */
import { randomBytes, randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
let echecs = 0;
const check = (nom, ok, detail = "") => { console.log(`${ok ? "✓" : "✗"} ${nom}${ok || !detail ? "" : ` — ${detail}`}`); if (!ok) echecs++; };
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const erreurs = [];
const TRACKPAD = { peripherique: "trackpad", deuxDoigts: "pan", inverserZoom: false, inverserPan: false, inverserOrbite: false, sensibiliteZoom: 1, sensibilitePan: 1, sensibiliteOrbite: 1 };

async function ouvrir(langue, largeur, tactile, avant = null) {
  const c = await browser.newContext({ viewport: { width: largeur, height: tactile ? 844 : 900 }, hasTouch: tactile, isMobile: tactile });
  const page = await c.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  if (langue === "en") { await page.goto(`${base}/inscription`); await page.locator("[data-choix-langue]").selectOption("en"); await page.waitForFunction(() => document.documentElement.lang === "en"); }
  await inscrireDansLaPage(page, `nav-planche-${randomUUID()}@example.com`, randomBytes(18).toString("base64url"), base);
  await page.waitForURL(/\/(accueil|projets)$/);
  if (avant) await page.evaluate(avant);
  await page.goto(`${base}/sandbox`);
  await page.locator("[data-planche-vue] canvas").waitFor({ timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche?.camera);
  return { c, page };
}
const camera = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.fadiPlanche.camera())));
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const long = (v) => Math.hypot(v.x, v.y, v.z);
/** Nature du mouvement de caméra entre deux états : zoom (direction de visée fixe, distance changée), orbite (cible et distance fixes), panoramique (décalage fixe). */
function nature(a, b) {
  const cible = long(sub(b.cible, a.cible)) > 1e-6;
  const da = long(sub(a.position, a.cible)), db = long(sub(b.position, b.cible));
  const decalage = long(sub(sub(b.position, b.cible), sub(a.position, a.cible)));
  if (!cible && decalage < 1e-6) return "aucun";
  if (cible && decalage < 1e-4 * Math.max(1, da)) return "pan";
  // Zoom vers le pointeur : la cible peut glisser vers le point visé, la direction de visée reste la même.
  const oa = sub(a.position, a.cible), ob = sub(b.position, b.cible);
  const cos = (oa.x * ob.x + oa.y * ob.y + oa.z * ob.z) / (da * db);
  if (Math.abs(db - da) > 1e-4 * da && cos > 1 - 1e-6) return "zoom";
  if (!cible) return "orbite";
  return "autre";
}
async function geste(page, faire) {
  const avant = await camera(page);
  await faire();
  await page.waitForTimeout(250);
  return nature(avant, await camera(page));
}
async function centre(page) { const r = await page.locator("[data-planche-vue] canvas").boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }

for (const langue of ["fr", "en"]) {
  // ——— Ordinateur, 1280 ———
  const { c, page } = await ouvrir(langue, 1280, false, () => localStorage.setItem("fadi.atelier.prefs", JSON.stringify({ navigation: { peripherique: "trackpad", deuxDoigts: "orbite" } })));
  await page.locator("[data-planche-menu-ouvrir]").click();
  check(`${langue} · 1280 : le menu ☰ n'a pas l'entrée Navigation (le menu Caméra suffit)`, (await page.locator("[data-planche-menu-item=navigation]").count()) === 0);
  await page.keyboard.press("Escape");
  await page.locator("[data-planche-menu-bandeau=camera]").click();
  await page.locator("[data-planche-menu-bandeau-entree=reglages-navigation]").click();
  const panneau = page.locator("[data-nav-reglages]");
  await panneau.waitFor();
  check(`${langue} · réglage commun : la Planche reprend le réglage personnalisé de l'Atelier (trackpad, orbite)`, (await page.locator("[data-nav-peripherique=trackpad]").isChecked()) && (await page.locator("[data-nav-deux-doigts=orbite]").isChecked()));
  check(`${langue} · 1280 : périphérique avant les deux doigts`, (await panneau.getAttribute("data-nav-ordre")) === "souris");
  const commune = await page.evaluate(() => JSON.parse(localStorage.getItem("fadi.navigation") ?? "null"));
  check(`${langue} · la clé commune est écrite, l'ancienne clé de l'Atelier reste`, commune?.peripherique === "trackpad" && (await page.evaluate(() => !!localStorage.getItem("fadi.atelier.prefs"))));
  // Trackpad : chaque geste décrit.
  check(`${langue} · trackpad : deux gestes décrits`, (await page.locator("[data-nav-geste]").evaluateAll((l) => l.map((e) => e.dataset.navGeste).join(","))) === "deux-doigts,pincement");
  const legende1280 = (await page.locator("[data-nav-bloc-deux-doigts] legend").textContent()).trim();
  check(`${langue} · ordinateur : le bloc des deux doigts dit qu'il vaut pour l'écran tactile`, legende1280 === (langue === "fr" ? "Écran tactile, deux doigts en 3D" : "Touch screen, two fingers in 3D"), legende1280);
  await page.locator(".planche-panneau [aria-label]").filter({ has: page.locator("svg") }).first().count();
  await page.keyboard.press("Escape");
  const p = await centre(page);
  await page.mouse.move(p.x - 200, p.y);
  check(`${langue} · trackpad, deux doigts : orbite`, (await geste(page, () => page.mouse.wheel(30, 20))) === "orbite");
  check(`${langue} · trackpad, Maj + deux doigts : panoramique`, (await geste(page, async () => { await page.keyboard.down("Shift"); await page.mouse.wheel(30, 20); await page.keyboard.up("Shift"); })) === "pan");
  const pince = await geste(page, () => page.locator("[data-planche-vue] canvas").dispatchEvent("wheel", { deltaX: 0, deltaY: -40, deltaMode: 0, ctrlKey: true, clientX: p.x - 200, clientY: p.y, bubbles: true, cancelable: true }));
  check(`${langue} · trackpad, pincement (molette + Ctrl, comme le navigateur le transmet) : zoom`, pince === "zoom", pince);
  // Souris : chaque geste décrit ; Espace + glisser et clic droit glissé ne naviguent pas (non décrits).
  if (!(await page.locator("[data-nav-reglages]").isVisible())) {
    await page.locator("[data-planche-menu-bandeau=camera]").click();
    await page.locator("[data-planche-menu-bandeau-entree=reglages-navigation]").click();
  }
  await page.locator("[data-nav-peripherique=souris]").check();
  check(`${langue} · souris : deux gestes décrits, ni Espace ni clic droit`, (await page.locator("[data-nav-geste]").evaluateAll((l) => l.map((e) => e.dataset.navGeste).join(","))) === "molette,molette-maintenue");
  check(`${langue} · changement écrit dans la clé commune`, (await page.evaluate(() => JSON.parse(localStorage.getItem("fadi.navigation")).peripherique)) === "souris");
  await page.mouse.move(p.x - 200, p.y);
  check(`${langue} · souris, molette : zoom`, (await geste(page, () => page.mouse.wheel(0, -200))) === "zoom");
  const glisser = async (bouton, maj = false) => { if (maj) await page.keyboard.down("Shift"); await page.mouse.move(p.x - 200, p.y); await page.mouse.down({ button: bouton }); await page.mouse.move(p.x - 140, p.y + 30, { steps: 5 }); await page.mouse.up({ button: bouton }); if (maj) await page.keyboard.up("Shift"); };
  check(`${langue} · souris, molette maintenue : orbite`, (await geste(page, () => glisser("middle"))) === "orbite");
  check(`${langue} · souris, Maj + molette maintenue : panoramique`, (await geste(page, () => glisser("middle", true))) === "pan");
  check(`${langue} · Espace + glisser : pas de navigation (non décrit)`, (await geste(page, async () => { await page.keyboard.down(" "); await glisser("left"); await page.keyboard.up(" "); await page.keyboard.press("Escape"); })) === "aucun");
  check(`${langue} · clic droit glissé : pas de navigation (non décrit)`, (await geste(page, async () => { await glisser("right"); await page.keyboard.press("Escape"); })) === "aucun");
  await c.close();

  // ——— Téléphone, 390, au toucher ———
  const t = await ouvrir(langue, 390, true, () => { localStorage.setItem("fadi.atelier.prefs", JSON.stringify({ navigation: { inverserZoom: true } })); localStorage.setItem("fadi.sandbox.prefs", JSON.stringify({ navigation: { peripherique: "trackpad" } })); });
  await t.page.locator("[data-planche-menu-ouvrir]").click();
  const entree = t.page.locator("[data-planche-menu-item=navigation]");
  check(`${langue} · 390 : l'entrée Navigation est dans le menu ☰`, await entree.isVisible());
  await entree.click();
  const pan390 = t.page.locator("[data-nav-reglages]");
  await pan390.waitFor();
  check(`${langue} · réglage commun : les deux écrans personnalisés → celui de la Planche (écran ouvert)`, (await t.page.locator("[data-nav-peripherique=trackpad]").isChecked()) && !(await t.page.locator("[data-nav-inverser=zoom]").isChecked()));
  const premier = await pan390.locator("fieldset").first().getAttribute("data-nav-bloc-deux-doigts");
  check(`${langue} · 390 au toucher : « Deux doigts en 3D » en premier`, premier !== null && (await pan390.getAttribute("data-nav-ordre")) === "toucher");
  const legende = await pan390.locator("[data-nav-bloc-deux-doigts] legend").evaluate((e) => { const r = e.getBoundingClientRect(); return { h: r.height, lh: parseFloat(getComputedStyle(e).lineHeight) || 24 }; });
  check(`${langue} · titre du bloc sur une ligne`, legende.h < legende.lh * 1.5, JSON.stringify(legende));
  const petites = await pan390.locator("label, button, input[type=range]").evaluateAll((l) => l.filter((e) => { const r = e.getBoundingClientRect(); return r.height > 0 && r.height < 43.5; }).length);
  check(`${langue} · 390 : cibles de 44 px`, petites === 0, String(petites));
  check(`${langue} · 390 : pas de défilement horizontal`, await t.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await t.c.close();
}
check("aucune erreur de page", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette Navigation de la Planche : tout est vert.");
process.exit(echecs ? 1 : 0);
