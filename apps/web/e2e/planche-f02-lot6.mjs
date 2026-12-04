/**
 * Recette de la famille F02 « Modification », lot 6 « Plier » (maquettes `f02-lot6a-plier-angle.png`,
 * `f02-lot6b-plier-rayon.png`, `f02-lot6c-plier-courbe.png`, validées le 30 novembre 2026, point 89) :
 * - Ctrl+Maj+Espace, Maj+Q, L choisit Plier ; panneau (par angle, charnière verte, 12 segments par défaut) ;
 * - planche 4,00 × 0,30 × 0,10 : « 90 » tapé dans Mesures → un pas, 13 × 4 sommets, le bout libre relevé de 2,55 m
 *   environ (rayon de la fibre neutre), le bout de départ en place ; Annuler ;
 * - « 24s » dans Mesures règle les segments ; mode Par rayon : « 1,5 » → angle déduit 152,8° ; Annuler ;
 * - poignée glissée : l'angle apparaît dans l'aperçu ;
 * - le long d'une courbe : clic sur un arc tracé, aperçu de la courbe, bouton Plier → un pas ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-f02-lot6 node apps/web/e2e/planche-f02-lot6.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-f02-lot6";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `f02l6-${Date.now()}@example.com`, "planche-f02-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const vue = page.locator("[data-planche-vue]");
const mesures = page.locator("[data-planche-mesures]");
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const corps = async () => (await page.locator("body").textContent()) ?? "";
const taper = async (texte) => {
  await mesures.fill(texte);
  await mesures.press("Enter");
};
const pt = (p) => `[${p.map((x) => String(x).replace(".", ",")).join(";")}]`;
const trace = async (points, fermer) => {
  await vue.focus();
  await page.keyboard.press("l");
  await page.waitForFunction(() => window.fadiPlanche.outil() === "ligne");
  for (const p of fermer ? [...points, points[0]] : points) await taper(pt(p));
  await vue.focus();
  await page.keyboard.press("Escape");
};
const survoler = async (p) => {
  const e = await pointVisiblePlanche(page, p);
  await page.mouse.move(e.x - 5, e.y - 3, { steps: 3 });
  await page.mouse.move(e.x, e.y, { steps: 3 });
  return e;
};
const cliquer = async (p) => {
  const e = await survoler(p);
  await page.mouse.click(e.x, e.y);
};

// --- Planche 4,00 × 0,30 × 0,10 m, à gauche (le panneau couvre la droite de la vue) ------------------------------------
// Six faces tracées en contours fermés (la planche est trop fine pour viser sa face à la souris).
const X0 = -6, X1 = -2, Y1 = 0.3, Z1 = 0.1;
for (const contour of [
  [[X0, 0, 0], [X1, 0, 0], [X1, Y1, 0], [X0, Y1, 0]],
  [[X0, 0, Z1], [X1, 0, Z1], [X1, Y1, Z1], [X0, Y1, Z1]],
  [[X0, 0, 0], [X1, 0, 0], [X1, 0, Z1], [X0, 0, Z1]],
  [[X0, Y1, 0], [X1, Y1, 0], [X1, Y1, Z1], [X0, Y1, Z1]],
  [[X0, 0, 0], [X0, Y1, 0], [X0, Y1, Z1], [X0, 0, Z1]],
  [[X1, 0, 0], [X1, Y1, 0], [X1, Y1, Z1], [X1, 0, Z1]],
])
  await trace(contour, true);
const sommetsPlanche = () => page.evaluate(() => Object.values(window.fadiPlanche.modele().racine.sommets).filter((s) => s.position.y > -0.5).map((s) => s.position));
check("planche de 8 sommets et 6 faces", (await sommetsPlanche()).length === 8 && (await page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.faces).length)) === 6, String((await sommetsPlanche()).length));
const choisirPlanche = () =>
  page.evaluate(() => {
    const c = window.fadiPlanche.modele().racine;
    const dans = (ids) => ids.every((s) => c.sommets[s].position.y > -0.5);
    window.fadiPlanche.choisir([...Object.values(c.faces).filter((f) => dans(f.exterieur)).map((f) => f.id), ...Object.values(c.aretes).filter((a) => dans([a.a, a.b])).map((a) => a.id)]);
  });
await choisirPlanche();
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+Q");
await page.locator("[data-planche-deux-temps-commande='outil:plier']").waitFor();
check("famille Modification : Plier (L) listé", ((await page.locator("[data-planche-deux-temps-commande='outil:plier']").textContent()) ?? "").includes("Plier"));
await page.keyboard.press("l");
await page.waitForFunction(() => window.fadiPlanche.outil() === "plier");
check("Ctrl+Maj+Espace, Maj+Q, L choisit Plier", true);
const pp = page.locator("[data-planche-panneau='plier']");
await pp.waitFor();
check(
  "panneau : par angle, charnière verte (Y), 12 segments par défaut",
  (await pp.locator("[data-planche-plier-choix='angle']").isChecked()) && (await pp.locator("[data-planche-plier-charniere='y']").isChecked()) && (await pp.locator("[data-planche-plier-segments]").inputValue()) === "12",
);
check("longueur développée 4,00 m", (await pp.locator("[data-planche-plier-longueur]").getAttribute("data-planche-plier-longueur")) === "4");
check("barre d'état : charnière selon le vert", (await corps()).includes("Plier : charnière selon le vert (Y), point fixe au bout de départ"));

// --- Par angle : 90° ---------------------------------------------------------------------------------------------------
const pas1 = await pas();
await taper("90");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pas1);
const s1 = await sommetsPlanche();
const zmax1 = Math.max(...s1.map((p) => p.z));
const depart = s1.some((p) => Math.abs(p.x + 6) < 1e-6 && Math.abs(p.z) < 1e-6);
check("90° : un pas, 13 × 4 sommets, bout libre relevé (rayon 2,55 m), départ en place", s1.length === 52 && zmax1 > 2.5 && zmax1 < 2.7 && depart, `${s1.length} sommets, z max ${zmax1.toFixed(3)}`);
check("opération « Plier » à l'historique", (await page.evaluate(() => window.fadiPlanche.derniereOperation())) === "Plier");
await page.screenshot({ path: `${OUT}/6a-angle.png` });
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n, pas1);
check("Annuler : la planche revient (8 sommets)", (await sommetsPlanche()).length === 8);
await choisirPlanche();

// --- Segments par Mesures, puis par rayon -----------------------------------------------------------------------------
await taper("24s");
await page.waitForFunction(() => document.querySelector("[data-planche-plier-segments]")?.value === "24");
check("« 24s » dans Mesures règle les segments", true);
await pp.locator("[data-planche-plier-choix='rayon']").check();
await page.waitForFunction(() => document.querySelector("[data-planche-panneau='plier']")?.getAttribute("data-planche-plier-mode") === "rayon");
check("barre d'état : par rayon", (await corps()).includes("Plier : par rayon, charnière selon le vert (Y)"));
const pas2 = await pas();
await taper("1,5");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pas2);
check("rayon 1,50 m : un pas, 25 × 4 sommets", (await sommetsPlanche()).length === 100, String((await sommetsPlanche()).length));
await page.screenshot({ path: `${OUT}/6b-rayon.png` });
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n, pas2);
await choisirPlanche();

// --- Poignée (par angle) ----------------------------------------------------------------------------------------------
await pp.locator("[data-planche-plier-choix='angle']").check();
await page.waitForFunction(() => document.querySelector("[data-planche-panneau='plier']")?.getAttribute("data-planche-plier-mode") === "angle");
const ecran = (p) => page.evaluate((p) => window.fadiPlanche.versEcran(p), p);
const box = await page.locator("[data-planche-vue] canvas").first().boundingBox();
// Poignée : bout libre, sur le bord de la planche le long du vert, sur la fibre neutre.
const a = await ecran({ x: -2, y: 0.3, z: 0.05 });
const b = await ecran({ x: -3, y: 0.3, z: 1.05 });
if (a && b && box) {
  await page.mouse.move(box.x + a.x, box.y + a.y, { steps: 3 });
  await page.mouse.down();
  await page.mouse.move(box.x + (a.x + b.x) / 2, box.y + (a.y + b.y) / 2, { steps: 4 });
  await page.mouse.move(box.x + b.x, box.y + b.y, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(300);
}
const anglePoignee = ((await pp.locator("[data-planche-plier-apercu='angle']").textContent()) ?? "").trim();
check("poignée glissée : un angle s'affiche dans l'aperçu", /^-?\d+(,\d)?°$/.test(anglePoignee), anglePoignee);
await page.screenshot({ path: `${OUT}/6a-poignee.png` });
await vue.focus();
await page.keyboard.press("Escape");

// --- Le long d'une courbe ----------------------------------------------------------------------------------------------
// Arc de rayon 2 m sur 150°, tangent au rouge à son début (-6 ; -2), tournant vers -y, en 15 segments (5,24 m).
const arc = Array.from({ length: 16 }, (_, i) => {
  const t = Math.PI / 2 - ((5 * Math.PI) / 6) * (i / 15);
  return [Number((-6 + 2 * Math.cos(t)).toFixed(4)), Number((-4 + 2 * Math.sin(t)).toFixed(4)), 0];
});
await trace(arc, false);
await choisirPlanche();
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+Q");
await page.locator("[data-planche-deux-temps-commande='outil:plier']").waitFor();
await page.keyboard.press("l");
await page.waitForFunction(() => window.fadiPlanche.outil() === "plier");
await pp.waitFor();
await pp.locator("[data-planche-plier-choix='courbe']").check();
await page.waitForFunction(() => document.querySelector("[data-planche-panneau='plier']")?.getAttribute("data-planche-plier-mode") === "courbe");
check("barre d'état : cliquez la courbe", (await corps()).includes("Plier : le long d'une courbe ; cliquez la courbe"));
const milieu = (p, q) => ({ x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2, z: 0 });
await cliquer(milieu(arc[1], arc[2]));
await page.waitForFunction(() => (document.querySelector("[data-planche-plier-apercu='courbe']")?.textContent ?? "").includes("15 arêtes"));
const texteCourbe = ((await pp.locator("[data-planche-plier-apercu='courbe']").textContent()) ?? "").trim();
check("aperçu : courbe de 5,2 m environ, 15 arêtes, ouverte", texteCourbe.startsWith("5,2") && texteCourbe.includes("ouverte"), texteCourbe);
await page.screenshot({ path: `${OUT}/6c-courbe.png` });
const guide = await page.evaluate((points) => Object.fromEntries(
  Object.entries(window.fadiPlanche.modele().racine.sommets).filter(([, s]) =>
    points.some(([x, y, z]) => Math.hypot(s.position.x - x, s.position.y - y, s.position.z - z) < 1e-6))
    .map(([id, s]) => [id, s.position]),
), arc);
check("guide : les 16 sommets du tracé sont identifiés", Object.keys(guide).length === 16);
const pas3 = await pas();
await pp.locator("[data-planche-plier-appliquer]").click();
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pas3);
const s3 = await page.evaluate(() => window.fadiPlanche.modele().racine.sommets);
check("les sommets de la courbe-guide restent en place", Object.entries(guide).every(([id, p]) => {
  const q = s3[id]?.position;
  return q && Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < 1e-6;
}));
const plies = Object.entries(s3).filter(([id, s]) => !Object.hasOwn(guide, id) && s.position.y < -2.5);
check("bouton Plier : un pas, seul le solide compte au seuil", plies.length > 8
  && (await page.evaluate(() => window.fadiPlanche.derniereOperation())) === "Plier", `${plies.length} sommets hors guide`);
await page.screenshot({ path: `${OUT}/6c-plie.png` });

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.log(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette F02 lot 6 : tout est vert");
