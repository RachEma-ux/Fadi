/**
 * Recette A13 : composant « Toujours face à la caméra » (PL1-210) et étiquette qui suit sa pièce (PL1-253).
 * - la silhouette montre toute sa largeur à chaque angle, pendant le geste comme au repos ; le panneau ordinaire, non ;
 * - elle se prend là où elle est affichée ; tourner la vue ne change ni le dessin ni l'historique ;
 * - le Mètre n'y accroche que son axe et son centre, au même endroit quel que soit l'angle, et la bulle le dit ;
 * - ouverte à l'édition, elle reprend sa place réelle ;
 * - une pièce déplacée emmène son étiquette, en un pas ; Annuler ramène les deux ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-face-camera LARGEUR=1280 LANGUE=fr-CH node apps/web/e2e/planche-face-camera.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { semer } from "./lib-etagere-dynamique.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-face-camera";
const LARGEUR = Number(process.env.LARGEUR ?? 1280);
const LANGUE = process.env.LANGUE ?? "fr-CH";
const EN = LANGUE.startsWith("en");
const TELEPHONE = LARGEUR < 800;
const SUITE = `${LARGEUR}-${EN ? "en" : "fr"}`;
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: LARGEUR, height: TELEPHONE ? 844 : 900 }, locale: LANGUE, ...(TELEPHONE ? { hasTouch: true, isMobile: true } : {}) });
if (EN) await context.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
const page = await context.newPage();
page.setDefaultTimeout(30_000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `a13-${Date.now()}@example.com`, "planche-a13-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60_000 });
await page.waitForFunction(() => !!window.fadiPlanche);

const texte = readFileSync(new URL("./donnees/planche-suivi-et-face.json", import.meta.url), "utf8");
const objets = JSON.parse(texte).modele.racine.occurrences;
const parNom = (nom) => Object.values(objets).find((o) => JSON.parse(texte).modele.definitions[o.definition].nom === nom).id;
const silhouette = parNom("Silhouette");
const barre = Object.values(objets).find((o) => o.repere === "P1").id;
await semer(page, { texte, id: silhouette });
await page.locator("[data-planche-cadrer]").first().click();
const toile = page.locator("[data-planche-vue] canvas").first();
const cadre = await toile.boundingBox();
const modele = () => page.evaluate(() => JSON.stringify(window.fadiPlanche.modele()));
const pas = () => page.evaluate(() => window.fadiPlanche.pas());

/** Largeurs à l'écran (px) de la silhouette magenta et du panneau cyan ; celle d'un mètre vu de face, au milieu de la silhouette. */
const lire = async () => {
  await page.waitForTimeout(60);
  const image = (await page.screenshot()).toString("base64");
  return page.evaluate(async ([src, c]) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${src}`)).blob());
    const k = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height });
    const g = k.getContext("2d");
    g.drawImage(img, 0, 0);
    const f = window.fadiPlanche, e = f.camera();
    const largeur = (garde, z, l) => {
      // Une ligne de l'image, à mi-hauteur de l'objet et autour de lui : l'emprise de sa couleur.
      const y = Math.round(f.versEcran(z).y + c.y);
      const d = g.getImageData(0, y, img.width, 1).data;
      const xs = [];
      const m = f.versEcran(z).x + c.x;
      for (let x = Math.max(0, Math.round(m - l)); x < Math.min(img.width, m + l); x++) if (garde(d[4 * x], d[4 * x + 1], d[4 * x + 2])) xs.push(x);
      return xs.length ? { l: xs[xs.length - 1] - xs[0] + 1, x0: xs[0], x1: xs[xs.length - 1], y } : { l: 0, y };
    };
    const vx = e.position.x, vy = e.position.y, n = Math.hypot(vx, vy);
    const u = { x: (-vy / n) * 0.5, y: (vx / n) * 0.5 };
    const [p, q] = [f.versEcran({ x: u.x, y: u.y, z: 1 }), f.versEcran({ x: -u.x, y: -u.y, z: 1 })];
    const attendu = Math.hypot(p.x - q.x, p.y - q.y);
    return { face: largeur((r, v, b) => r > 1.5 * v + 20 && b > 1.5 * v + 20, { x: 0, y: 0, z: 1 }, attendu), fixe: largeur((r, v, b) => v > 1.5 * r + 20 && b > 1.5 * r + 20, { x: 3, y: 0, z: 1 }, attendu).l, attendu, angle: Math.round((Math.atan2(vx, -vy) * 180) / Math.PI) };
  }, [image, cadre]);
};
const deFace = (nom, v) => check(nom, Math.abs(v.face.l - v.attendu) <= Math.max(3, 0.06 * v.attendu), `${v.face.l} px pour ${v.attendu.toFixed(1)} attendus, caméra à ${v.angle}° ; panneau fixe ${v.fixe} px`);

const milieu = { x: cadre.x + cadre.width / 2, y: cadre.y + cadre.height / 2 };
if (TELEPHONE) {
  // La colonne d'outils couvre le bord gauche : le dessin est poussé vers la droite.
  await page.mouse.move(milieu.x, milieu.y);
  await page.keyboard.down("Shift");
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(milieu.x + 60, milieu.y, { steps: 4 });
  await page.mouse.up({ button: "middle" });
  await page.keyboard.up("Shift");
}
const depart = await modele();
const pasDepart = await pas();
deFace("à l'ouverture, la silhouette est de face", await lire());
await page.screenshot({ path: `${OUT}/${SUITE}-1-ouverture.png` });
await page.mouse.move(milieu.x, milieu.y);
await page.mouse.down({ button: "middle" });
const largeurs = [];
for (const dx of [60, 160, 220]) {
  await page.mouse.move(milieu.x + dx * (TELEPHONE ? 0.7 : 1), milieu.y, { steps: 5 });
  const v = await lire();
  largeurs.push(v);
  deFace("pendant le geste, elle reste de face", v);
}
await page.mouse.up({ button: "middle" });
check("la vue a tourné, et le panneau ordinaire change de largeur", new Set(largeurs.map((v) => v.angle)).size === 3 && Math.max(...largeurs.map((v) => v.fixe)) > 1.3 * Math.min(...largeurs.map((v) => v.fixe)), JSON.stringify(largeurs.map((v) => [v.angle, v.fixe])));
await page.waitForTimeout(500);
const repos = await lire();
deFace("au repos, elle est de face", repos);

// Prise là où elle est affichée, tout près de son bord : sa place réelle est ailleurs.
await page.keyboard.press("Escape");
for (const x of [repos.face.x0 + 5, repos.face.x1 - 5]) {
  await page.evaluate(() => window.fadiPlanche.choisir([]));
  await page.mouse.click(x, repos.face.y);
  await page.waitForTimeout(120);
  const s = await page.evaluate(() => window.fadiPlanche.selection());
  check("un clic près de son bord affiché la choisit", s.length === 1 && s[0] === silhouette, JSON.stringify(s));
}
await page.screenshot({ path: `${OUT}/${SUITE}-2-choisie.png` });
check("tourner la vue et choisir ne changent ni le dessin ni l'historique", (await modele()) === depart && (await pas()) === pasDepart);

// Mesurer : son bord affiché dépend de la vue, il ne s'accroche pas ; son axe et son centre, si.
await page.evaluate(() => window.fadiPlanche.choisir([]));
await page.evaluate(() => document.activeElement?.blur?.());
await page.keyboard.press("t");
await page.waitForFunction(() => window.fadiPlanche.outil() === "metre");
const bulle = page.locator(".planche-infobulle");
const viserMetre = async (x, y) => {
  await page.mouse.move(x - 3, y, { steps: 2 });
  await page.mouse.move(x, y);
  await page.waitForTimeout(120);
  return { ...(await page.evaluate(() => { const i = window.fadiPlanche.etatOutil().inference; return { type: i.type, point: i.point }; })), texte: await bulle.textContent(), vue: await bulle.isVisible() };
};
const phrase = EN ? "this object turns with the view" : "cet objet tourne avec la vue";
const surAxe = (i) => i.type === "axe-rotation" && Math.abs(i.point.x) < 1e-9 && Math.abs(i.point.y) < 1e-9 && i.vue && i.texte.includes(phrase);
const ici = await lire();
const bords = [await viserMetre(ici.face.x0 + 2, ici.face.y), await viserMetre(ici.face.x1 - 2, ici.face.y)];
check("le Mètre sur ses deux bords : l'axe de rotation, et la bulle le dit", bords.every(surAxe), JSON.stringify(bords));
await page.screenshot({ path: `${OUT}/${SUITE}-5-axe.png` });
const milieuEcran = await page.evaluate((c) => { const p = window.fadiPlanche.versEcran({ x: 0, y: 0, z: 1 }); return { x: p.x + c.x, y: p.y + c.y }; }, cadre);
const auCentre = await viserMetre(milieuEcran.x, milieuEcran.y);
check("au milieu : le centre de rotation", auCentre.type === "centre" && Math.abs(auCentre.point.z - 1) < 1e-9 && auCentre.texte.includes(phrase), JSON.stringify(auCentre));
await page.mouse.move(milieu.x, milieu.y);
await page.mouse.down({ button: "middle" });
await page.mouse.move(milieu.x - 90, milieu.y, { steps: 5 });
await page.mouse.up({ button: "middle" });
await page.waitForTimeout(500);
const la = await lire();
const bord = await viserMetre(la.face.x1 - 2, la.face.y);
check("sous un autre angle, le même axe", la.angle !== ici.angle && surAxe(bord), JSON.stringify([ici.angle, la.angle, bord]));
await page.keyboard.press("Escape");
await page.keyboard.press(" ");
await page.mouse.move(milieu.x, milieu.y);
await page.mouse.down({ button: "middle" });
await page.mouse.move(milieu.x + 90, milieu.y, { steps: 5 });
await page.mouse.up({ button: "middle" });
await page.waitForTimeout(500);

// Ouverte à l'édition : sa place réelle, plus étroite sous cet angle.
await page.mouse.dblclick((repos.face.x0 + repos.face.x1) / 2, repos.face.y);
await page.waitForFunction((id) => window.fadiPlanche.dans() === id, silhouette);
await page.evaluate(() => window.fadiPlanche.choisir([]));
await page.mouse.move(cadre.x + cadre.width / 2, cadre.y + 60);
const ouverte = await lire();
check("ouverte à l'édition, elle reprend sa place réelle", ouverte.face.l > 0 && ouverte.face.l < 0.93 * ouverte.attendu, `${ouverte.face.l} px pour ${ouverte.attendu.toFixed(1)} de face`);
await page.screenshot({ path: `${OUT}/${SUITE}-3-ouverte.png` });
await page.keyboard.press("Escape");
if (await page.evaluate(() => window.fadiPlanche.dans() !== undefined)) await page.keyboard.press("Escape");
await page.waitForFunction(() => window.fadiPlanche.dans() === undefined);
deFace("refermée, elle se remet de face", await lire());

// Étiquette : la barre avance d'un mètre sur l'axe rouge.
const etiquette = () => page.evaluate(() => { const [t] = Object.values(window.fadiPlanche.modele().annotations.textes); return { x: t.ancre.x, tx: t.position.x, tz: t.position.z, texte: t.texte }; });
const avant = await etiquette();
await page.locator("[data-planche-cadrer]").first().click();
await page.evaluate(() => window.fadiPlanche.choisir([]));
await page.evaluate(() => document.activeElement?.blur?.());
await page.keyboard.press("m");
await page.waitForFunction(() => window.fadiPlanche.outil() === "deplacer");
// La pièce se prend par un bout que rien ne couvre.
const prise = await page.evaluate((c) => [-1, 1, 0].map((x) => window.fadiPlanche.versEcran({ x, y: 3, z: 0 })).map((p) => ({ x: p.x + c.x, y: p.y + c.y })).find((p) => document.elementFromPoint(p.x, p.y)?.tagName === "CANVAS"), cadre);
await page.mouse.move(prise.x, prise.y, { steps: 3 });
await page.mouse.click(prise.x, prise.y);
await page.waitForFunction(() => window.fadiPlanche.etatOutil()?.etape === 2);
await page.keyboard.press("ArrowRight");
await page.keyboard.type("1");
await page.keyboard.press("Enter");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pasDepart);
const apres = await etiquette();
check("la pièce déplacée d'un mètre emmène son étiquette, l'ancre et le texte", Math.abs(Math.abs(apres.x - avant.x) - 1) < 1e-6 && Math.abs(apres.tx - avant.tx - (apres.x - avant.x)) < 1e-9 && Math.abs(apres.tz - avant.tz) < 1e-9, JSON.stringify({ avant, apres }));
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
await page.keyboard.press(" ");
await page.evaluate(() => window.fadiPlanche.choisir([]));
await page.waitForTimeout(200);
await page.screenshot({ path: `${OUT}/${SUITE}-4-etiquette.png` });
await page.keyboard.press("Control+z");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n, pasDepart);
check("Annuler ramène la pièce et son étiquette, d'un seul pas", JSON.stringify(await etiquette()) === JSON.stringify(avant));
// La case, dans les options de « Créer un composant » : une phrase dit ce qu'elle fait.
await page.evaluate((id) => window.fadiPlanche.choisir([id]), barre);
await page.evaluate(() => document.activeElement?.blur?.());
await page.keyboard.press("g");
await page.locator("[data-planche-composant-options]").click();
const caseFace = page.locator("[data-planche-composant-face]");
const aide = page.locator(`[id="${await caseFace.getAttribute("aria-describedby")}"]`);
await aide.scrollIntoViewIfNeeded();
check("sous la case, la phrase dit que le dessin et les exports ne changent pas", (await aide.innerText()) === (EN ? "Turns on screen only; the drawing and exports do not change." : "Tourne à l'écran seulement ; le dessin et les exports ne changent pas."), await aide.innerText());
await page.screenshot({ path: `${OUT}/${SUITE}-6-case.png` });
await page.locator("[data-planche-composant-annuler]").click();
check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs ? `\n${echecs} échec(s)` : "\nTout est vert.");
process.exit(echecs ? 1 : 0);
