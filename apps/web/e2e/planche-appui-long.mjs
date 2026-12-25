/**
 * Appui long au doigt dans la Planche (PL1-213), téléphone 390 px et tablette 924 px : tenir le doigt une demi-seconde sur
 * un objet l'ajoute à la sélection et ouvre le menu du clic droit ; le doigt levé ne choisit rien. Toucher bref, glisser,
 * deux doigts et tracé en cours gardent leur sens.
 *
 *   BASE_URL=http://localhost:3001 node apps/web/e2e/planche-appui-long.mjs
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-appui-long";
mkdirSync(OUT, { recursive: true });
const MENU = "[data-planche-menu-contextuel]";

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
async function jouer([largeur, hauteur, langue]) {
  const la = `${largeur} px, ${langue}`;
  const ctx = await browser.newContext({ viewport: { width: largeur, height: hauteur }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: "fr-CH" });
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, `appui-long-${largeur}-${langue}-${Date.now()}@example.com`, "planche-pass-123", BASE);
  await page.waitForURL(/\/(projets|accueil)/);
  await page.evaluate((l) => localStorage.setItem("fadi.langue", l), langue);
  await page.goto(`${BASE}/sandbox`);
  const vue = page.locator("[data-planche-vue]"), menu = page.locator(MENU);
  await vue.locator("canvas").waitFor();
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.locator(".planche-pied").evaluate((e) => e.scrollIntoView({ block: "end" }));

  // Un carré de 2 m posé au clavier.
  await vue.focus();
  await page.keyboard.press("l");
  const canvas = await vue.locator("canvas").first().boundingBox();
  await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
  for (const p of ["[0;0;0]", "[2;0;0]", "[2;2;0]", "[0;2;0]", "[0;0;0]"]) { await page.keyboard.type(p); await page.keyboard.press("Enter"); }
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
  await page.keyboard.press("Escape");
  await page.keyboard.press(" ");
  await page.keyboard.press("Shift+z");
  await page.waitForFunction(() => window.fadiPlanche.outil() === "selection");

  // La souris du tracé quitte la vue : posée sous le menu, elle en ouvrirait un sous-menu au survol.
  await page.mouse.move(1, 1);

  const cdp = await ctx.newCDPSession(page);
  const doigts = (type, ...points) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  // Toucher bref : le lever part sans attendre la page, qu'une machine chargée peut retenir plus longtemps qu'un appui long.
  const toucher = (p) => Promise.all([doigts("touchStart", p), doigts("touchEnd")]);
  const ecran = (q) => page.evaluate((x) => { const c = document.querySelector("[data-planche-vue] canvas").getBoundingClientRect(), e = window.fadiPlanche.versEcran(x); return [c.x + e.x, c.y + e.y]; }, q);
  const libre = (p) => page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName === "CANVAS", p);
  const selection = () => page.evaluate(() => [...window.fadiPlanche.selection()]);
  const tenir = (ms) => page.evaluate((d) => new Promise((r) => setTimeout(r, d)), ms);
  const LONG = 700, BREF = 80;
  const face = await page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.faces)[0]);
  // Point libre de la face : ni barre ni panneau dessus.
  let sur = null;
  for (const x of [1, 0.6, 1.4, 0.3, 1.7]) for (const y of [1, 0.6, 1.4, 0.3, 1.7]) { const p = await ecran({ x, y, z: 0 }); if (!sur && (await libre(p))) sur = p; }
  assert.ok(sur, `${la} : face touchable`);
  const boite = [await ecran({ x: 0, y: 0, z: 0 }), await ecran({ x: 2, y: 2, z: 0 }), await ecran({ x: 2, y: 0, z: 0 }), await ecran({ x: 0, y: 2, z: 0 })];
  const bas = Math.max(...boite.map((p) => p[1]));
  let vide = null;
  for (let y = bas + 40; y < canvas.y + canvas.height - 10 && !vide; y += 20) for (let x = canvas.x + canvas.width * 0.3; x < canvas.x + canvas.width * 0.7 && !vide; x += 25) if (await libre([x, y])) vide = [x, y];
  if (!vide) { const haut = Math.min(...boite.map((p) => p[1])); for (let y = haut - 40; y > canvas.y + 10 && !vide; y -= 20) for (let x = canvas.x + canvas.width * 0.3; x < canvas.x + canvas.width * 0.7 && !vide; x += 25) if (await libre([x, y])) vide = [x, y]; }
  assert.ok(vide, `${la} : vide touchable`);
  const pas = await page.evaluate(() => window.fadiPlanche.pas());

  // 1. Toucher bref : la face est choisie, aucun menu.
  await toucher(sur);
  await page.waitForFunction((f) => window.fadiPlanche.selection().includes(f), face);
  await tenir(LONG);
  assert.equal(await menu.count(), 0, `${la} : un toucher bref n'ouvre pas de menu`);
  await page.keyboard.press("Escape");
  await page.keyboard.press(" ");
  await toucher(vide);
  await page.waitForFunction(() => window.fadiPlanche.selection().length === 0);

  // 2. Doigt tenu sur la face : le menu s'ouvre avant le lever, la face est choisie ; le doigt levé ne change rien.
  await tenir(500);
  await doigts("touchStart", sur);
  await menu.waitFor();
  assert.deepEqual(await selection(), [face], `${la} : l'objet tenu est choisi`);
  await doigts("touchEnd");
  await tenir(BREF);
  assert.equal(await menu.count(), 1, `${la} : le menu reste au lever du doigt`);
  assert.deepEqual(await selection(), [face], `${la} : le lever ne change pas la sélection`);
  const basLibre = await page.evaluate(() => innerHeight - (Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--fd-barre-bas-reelle")) || 0));
  const cadre = await menu.boundingBox();
  assert.ok(cadre.x >= 0 && cadre.y >= 0 && cadre.x + cadre.width <= largeur && cadre.y + cadre.height <= basLibre + 1, `${la} : menu entier à l'écran ${JSON.stringify(cadre)}`);
  const [couvert, sous] = await menu.evaluate((m) => { const r = m.getBoundingClientRect(); return [[r.top + 6, r.bottom - 6].some((y) => !m.contains(document.elementFromPoint(r.left + 12, y))), m.querySelectorAll(".planche-menu-sous").length]; });
  assert.deepEqual([couvert, sous], [false, 0], `${la} : rien ne couvre le menu, aucun sous-menu ouvert sous le doigt`);
  await page.screenshot({ path: `${OUT}/objet-${largeur}-${langue}.png` });
  const { recouvre, suite, reste } = await menu.evaluate((m) => ({ recouvre: document.querySelector(".app-topbar").getBoundingClientRect().bottom > m.getBoundingClientRect().top, suite: getComputedStyle(m.querySelector(".planche-menu-suite")).display !== "none", reste: m.scrollTop + m.clientHeight < m.scrollHeight - 4 }));
  assert.equal(recouvre, false, `${la} : le bandeau de Fadi reste visible au-dessus du menu`);
  assert.equal(suite, reste, `${la} : le chevron dit s'il reste des lignes plus bas`);
  if (largeur === 390) assert.ok(suite, `${la} : le menu défile`);
  await menu.evaluate((m) => m.scrollTo(0, m.scrollHeight));
  await page.waitForFunction((sel) => getComputedStyle(document.querySelector(sel).querySelector(".planche-menu-suite")).display === "none", MENU);
  await menu.evaluate((m) => m.scrollTo(0, 0));
  // Un toucher ouvre le sous-menu ; le menu reste entier.
  const sousMenu = menu.locator('[aria-haspopup="menu"]').first(), b = await sousMenu.boundingBox();
  await toucher([b.x + 30, b.y + b.height / 2]);
  await menu.locator(".planche-menu-sous").waitFor();
  await page.waitForFunction(([sel, limite]) => { const r = document.querySelector(sel).getBoundingClientRect(); return r.top >= 0 && r.bottom <= limite; }, [MENU, basLibre + 1]);
  const surFace = await menu.getByRole("menuitem").count();
  // Toucher ailleurs ferme le menu.
  await toucher(vide);
  await menu.waitFor({ state: "detached" });

  // 3. Doigt tenu dans le vide : menu court, sans objet.
  await tenir(500);
  await page.waitForFunction(() => window.fadiPlanche.selection().length === 0);
  await doigts("touchStart", vide);
  await menu.waitFor();
  await doigts("touchEnd");
  assert.ok((await menu.getByRole("menuitem").count()) < surFace, `${la} : menu plus court dans le vide`);
  await page.keyboard.press("Escape");
  await menu.waitFor({ state: "detached" });

  // 4. Glisser puis tenir : cadre de sélection, aucun menu.
  await doigts("touchStart", vide); await doigts("touchMove", [vide[0] + 20, vide[1] + 6]); await tenir(LONG);
  assert.equal(await menu.count(), 0, `${la} : glisser puis tenir n'ouvre pas de menu`);
  await doigts("touchEnd");

  // 5. Deux doigts tenus : navigation, aucun menu.
  await doigts("touchStart", sur); await doigts("touchStart", sur, [sur[0] + 50, sur[1] + 30]); await tenir(LONG);
  assert.equal(await menu.count(), 0, `${la} : deux doigts n'ouvrent pas de menu`);
  await doigts("touchEnd");

  // 6. Outil Ligne : tenir le doigt vise (loupe), puis pose le point au lever.
  await vue.focus();
  await page.keyboard.press("l");
  await page.waitForFunction(() => window.fadiPlanche.outil() === "ligne");
  await doigts("touchStart", vide); await tenir(LONG);
  assert.equal(await menu.count(), 0, `${la} : pas de menu pendant un tracé`);
  await doigts("touchEnd");
  await page.waitForFunction(() => (window.fadiPlanche.etatOutil()?.etape ?? 0) >= 1);
  await page.keyboard.press("Escape");

  assert.equal(await page.evaluate(() => window.fadiPlanche.pas()), pas, `${la} : aucun geste n'a modifié le dessin`);
  assert.deepEqual(erreurs, [], `${la} : aucune erreur JavaScript`);
  await ctx.close();
  console.log(`✓ ${la}`);
}
try {
  await Promise.all([[390, 844, "fr"], [390, 844, "en"], [924, 1366, "fr"], [924, 1366, "en"]].map(jouer));
  console.log("Appui long au doigt : tout est vert.");
} finally {
  await browser.close();
}
