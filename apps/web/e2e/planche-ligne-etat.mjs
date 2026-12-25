/**
 * Ligne d'état de la Planche au téléphone (390 px, français et anglais) : un refus ou un message prend la place de la
 * consigne et se lit en entier ; les options, le bouton Agents et les colonnes s'arrêtent au-dessus ; le refus reste au
 * survol et au défilement, part au geste suivant, et s'annonce aux lecteurs d'écran. Aucun code technique à l'écran.
 *
 *   BASE_URL=http://localhost:3001 node apps/web/e2e/planche-ligne-etat.mjs
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-ligne-etat";
mkdirSync(OUT, { recursive: true });
const TEXTES = {
  fr: { vide: "Presse-papiers vide.", consigne: /^Cliquez ou faites glisser/, refus: /^Trop complexe : environ 2[\u202f\u00a0]400 triangles, ([\d\u202f\u00a0]+) au plus\. Réduisez le profil, le chemin ou la segmentation\.$/ },
  en: { vide: "Clipboard empty.", consigne: /^Click or drag/, refus: /^Too complex: about 2,400 triangles, ([\d,]+) at most\. Reduce the profile, path or segmentation\.$/ },
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
async function jouer(langue) {
  const attendu = TEXTES[langue];
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: "fr-CH" });
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, `ligne-etat-${langue}-${Date.now()}@example.com`, "planche-pass-123", BASE);
  await page.waitForURL(/\/(projets|accueil)/);
  await page.evaluate((l) => localStorage.setItem("fadi.langue", l), langue);
  await page.goto(`${BASE}/sandbox`);
  const vue = page.locator("[data-planche-vue]"), etat = page.locator("[data-planche-etat]");
  await vue.locator("canvas").waitFor();
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.locator(".planche-pied").evaluate((e) => e.scrollIntoView({ block: "end" }));

  const ecran = async (q) => {
    const b = await vue.locator("canvas").first().boundingBox(), e = await page.evaluate((x) => window.fadiPlanche.versEcran(x), q);
    return { x: b.x + e.x, y: b.y + e.y };
  };
  const survoler = async (q) => { const e = await ecran(q); await page.mouse.move(e.x, e.y, { steps: 4 }); return e; };
  const saisir = async (t) => { await page.keyboard.type(t); await page.keyboard.press("Enter"); };
  /** Texte lu en entier dans la ligne : rien ne dépasse, rien ne le recouvre. */
  const lire = () => page.evaluate(() => {
    const e = document.querySelector("[data-planche-etat]"), r = e.getBoundingClientRect();
    const points = [];
    for (let x = r.left + 4; x < r.right - 3; x += 12) for (let y = r.top + 4; y < r.bottom - 3; y += 8) points.push([x, y]);
    return {
      texte: e.innerText.trim(), haut: r.top, avis: document.querySelector(".planche-bas").hasAttribute("data-planche-avis"),
      entier: e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1,
      couvert: points.filter(([x, y]) => !e.contains(document.elementFromPoint(x, y))).length,
      annonce: e.getAttribute("aria-live"),
      flottants: Object.fromEntries([".planche-options-outil", ".planche-bouton-agents", ".planche-colonne", ".planche-outils"].map((c) => [c, document.querySelector(c)?.getBoundingClientRect().bottom ?? null])),
      // Dernier bouton de la colonne qui montre quelque chose : il est entier.
      rogne: (() => { const c = document.querySelector(".planche-colonne"), b = c.getBoundingClientRect(); return [...c.querySelectorAll("[data-planche-panneau-icone]")].map((x) => x.getBoundingClientRect()).filter((q) => q.top < b.bottom - 1 && q.bottom > b.bottom + 1).length; })(),
    };
  });
  const vueFixe = () => page.evaluate(() => { const r = document.querySelector("[data-planche-vue] canvas").getBoundingClientRect(), m = document.querySelector("[data-planche-mesures]").getBoundingClientRect(); return [r.top, r.height, m.top].map(Math.round); });

  // 1. Un message court : « Presse-papiers vide » se lit à la place de la consigne.
  await vue.focus();
  assert.match(await etat.innerText(), attendu.consigne);
  const place = await vueFixe();
  await page.keyboard.press("Control+c");
  await page.waitForFunction(() => document.querySelector(".planche-bas").hasAttribute("data-planche-avis"));
  let v = await lire();
  assert.deepEqual([v.texte, v.entier, v.couvert, v.annonce], [attendu.vide, true, 0, "polite"], `${langue} : message seul et entier ${JSON.stringify(v)}`);
  await page.screenshot({ path: `${OUT}/message-390-${langue}.png` });
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".planche-bas").hasAttribute("data-planche-avis"));
  assert.match(await etat.innerText(), attendu.consigne, `${langue} : la consigne revient au geste suivant`);

  // 2. Un refus long, barre d'options présente : un profil rond tourné avec trop de segments.
  await page.keyboard.press("l");
  await survoler({ x: 2, y: 0, z: 0 });
  const n = (x) => (langue === "en" ? x.toFixed(4) : x.toFixed(4).replace(".", ","));
  for (let k = 0; k <= 20; k++) await saisir(`[${n(2 + 0.9 * Math.cos((k % 20) * Math.PI / 10))};0;${n(1 + 0.9 * Math.sin((k % 20) * Math.PI / 10))}]`);
  await page.keyboard.press("Escape");
  await page.keyboard.press("l");
  await survoler({ x: 0, y: 0, z: 1 });
  for (const p of ["[0;0;0]", "[0;0;2]"]) await saisir(p);
  await page.waitForFunction(() => { const r = window.fadiPlanche.modele().racine; return Object.keys(r.faces).length === 1 && Object.keys(r.aretes).length === 21; });
  await page.keyboard.press("Escape");
  await page.keyboard.press(" ");
  await vue.focus();
  const axe = await survoler({ x: 0, y: 0, z: 1 });
  await page.mouse.click(axe.x, axe.y);
  await page.keyboard.press("Shift+F");
  await page.keyboard.press("Alt");
  await survoler({ x: 0.3, y: 0, z: 3.2 });
  await saisir("60s");
  await page.waitForFunction(() => window.fadiPlanche.etatOutil()?.segments === 60);
  const profil = await survoler({ x: 2, y: 0, z: 1 });
  await page.mouse.click(profil.x, profil.y);
  await page.waitForFunction(() => !!document.querySelector('[data-diagnostic="EX_COMPLEXITY_LIMIT"]'));
  await page.waitForFunction(() => document.querySelector(".planche-options-outil").getBoundingClientRect().bottom <= document.querySelector("[data-planche-etat]").getBoundingClientRect().top + 1);
  v = await lire();
  assert.match(v.texte, attendu.refus, `${langue} : refus court, sans code`);
  assert.deepEqual([v.entier, v.couvert, v.rogne], [true, 0, 0], `${langue} : refus entier, jamais recouvert, colonne arrêtée sur un bouton entier ${JSON.stringify(v)}`);
  for (const [c, bas] of Object.entries(v.flottants)) assert.ok(bas !== null && bas <= v.haut + 1, `${langue} : ${c} au-dessus du message ${JSON.stringify(v)}`);
  assert.deepEqual(await vueFixe(), place, `${langue} : la vue et la rangée des touches ne bougent pas`);
  await page.screenshot({ path: `${OUT}/refus-390-${langue}.png` });
  // Ni le survol ni le défilement ne l'effacent ; le geste suivant, oui.
  const vide = { x: 230, y: 480 };
  assert.equal(await page.evaluate((p) => document.elementFromPoint(p.x, p.y).tagName, vide), "CANVAS");
  await page.mouse.move(vide.x, vide.y, { steps: 4 });
  await page.waitForFunction(() => !window.fadiPlanche.etatOutil()?.erreur);
  await page.mouse.wheel(0, -60);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  assert.match((await lire()).texte, attendu.refus, `${langue} : le refus reste lisible au survol et au défilement`);
  await page.mouse.click(vide.x, vide.y);
  await page.waitForFunction(() => !document.querySelector("[data-diagnostic]"));

  assert.deepEqual(erreurs, [], `${langue} : aucune erreur JavaScript`);
  await ctx.close();
  console.log(`✓ ${langue} : message, refus, dégagement, survol, geste suivant`);
}
try {
  await Promise.all(["fr", "en"].map(jouer));
  console.log("Ligne d'état au téléphone : tout est vert.");
} finally {
  await browser.close();
}
