/**
 * Recette PL1-178 : la touche Alt de Déplacer.
 * - la consigne dit l'état : « Alt = Pliage : permis » au départ, « empêché » après Alt (touche, bouton au téléphone) ;
 * - empêché, un coin de boîte levé est refusé, le motif se lit en entier, le dessin ne change pas, le geste reste en cours ;
 * - Alt de nouveau, puis Entrée : la même distance plie le dessus ; un seul Annuler ;
 * - un solide retourné est refusé dans les deux états ; quitter l'outil remet « permis » ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-deplacer-pliage LARGEUR=1280 LANGUE=fr-CH node apps/web/e2e/planche-deplacer-pliage.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { semer } from "./lib-etagere-dynamique.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-deplacer-pliage";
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
page.setDefaultTimeout(15_000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `pl1178-${Date.now()}@example.com`, "planche-pl1178-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60_000 });
await page.waitForFunction(() => !!window.fadiPlanche);

const texte = readFileSync(new URL("./donnees/planche-deplacer-pliage.json", import.meta.url), "utf8");
await semer(page, { texte });
await page.locator("[data-planche-cadrer]").first().click();
const cadre = await page.locator("[data-planche-vue] canvas").first().boundingBox();

const T = EN
  ? { permis: "Folding: allowed", empeche: "Folding: prevented", motif: "This move would fold 1 neighbouring face. Alt allows folding.", retourne: "The solid would be turned inside out: nothing was moved." }
  : { permis: "Pliage : permis", empeche: "Pliage : empêché", motif: "Ce déplacement plierait 1 face voisine. Alt permet le pliage.", retourne: "Le solide se retournerait : rien n'est déplacé." };
const etat = () => page.evaluate(() => { const r = window.fadiPlanche.modele().racine; return { pas: window.fadiPlanche.pas(), faces: Object.keys(r.faces).length, zMax: Math.max(...Object.values(r.sommets).map((s) => s.position.z)) }; });
const ecran = async (p) => { const q = await page.evaluate((v) => window.fadiPlanche.versEcran(v), p); const c = await page.locator("[data-planche-vue] canvas").first().boundingBox(); return { x: q.x + c.x, y: q.y + c.y }; };
const photo = async (nom) => { await page.locator("[data-planche-etat]").evaluate((e) => e.scrollIntoView({ block: "center" })); await page.screenshot({ path: `${OUT}/${SUITE}-${nom}.png` }); };
const consigne = () => page.locator(".planche-consigne").first().evaluate((e) => e.textContent);
const attendreConsigne = (x) => page.waitForFunction((x) => document.querySelector(".planche-consigne")?.textContent.includes(x), x);
const alt = () => (TELEPHONE ? page.locator("[data-planche-mod='Alt']:visible").first().tap() : page.keyboard.press("Alt"));
const mesurer = async (v) => { const champ = page.locator("#planche-mesures"); await champ.fill(v); await champ.press("Enter"); };
/** Texte de l'avis, et vrai si rien n'en est coupé : ni par le bord de la barre, ni par l'écran, ni par un panneau posé dessus. */
const avis = () => page.locator("[data-planche-message]").evaluate((e) => {
  e.scrollIntoView({ block: "center" });
  const zone = document.createRange();
  zone.selectNodeContents(e);
  const barreDe = (q) => !!q?.closest("[data-planche-etat]");
  const barre = e.closest("[data-planche-etat]").getBoundingClientRect(), l = [...zone.getClientRects()].filter((r) => r.width > 0);
  return { texte: e.textContent, lisible: l.length > 0 && l.every((r) => r.left >= barre.left - 1 && r.right <= Math.min(barre.right, innerWidth) + 1 && r.top >= barre.top - 1 && r.bottom <= barre.bottom + 1 && [r.left + 2, (r.left + r.right) / 2, r.right - 2].every((x) => barreDe(document.elementFromPoint(x, (r.top + r.bottom) / 2)))) };
});
const outil = async () => {
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press("Escape");
  await page.keyboard.press("Space");
  await page.keyboard.press("m");
  await page.waitForFunction(() => window.fadiPlanche.outil() === "deplacer");
};

if (TELEPHONE) {
  await page.mouse.move(cadre.x + cadre.width / 2, cadre.y + cadre.height / 2);
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, 120);
  await page.waitForTimeout(300);
}
const depart = await etat();
await outil();
check("au départ, la consigne dit que le pliage est permis", (await consigne()).includes(T.permis), await consigne());
await alt();
await attendreConsigne(T.empeche);
check("Alt : la consigne dit que le pliage est empêché", (await consigne()).includes(T.empeche));
if (TELEPHONE) {
  await page.waitForFunction((x) => document.querySelector("[data-planche-message]")?.textContent.includes(x), T.empeche);
  const dit = await avis();
  check("téléphone : le bouton Alt est enfoncé et l'état se lit en entier", dit.lisible && (await page.locator("[data-planche-mod='Alt']").first().getAttribute("aria-pressed")) === "true", JSON.stringify(dit));
  await photo("0-alt");
}

const coin = await ecran({ x: 4, y: 0, z: 2 });
await page.mouse.move(coin.x, coin.y);
await page.mouse.click(coin.x, coin.y);
await page.evaluate(() => document.activeElement?.blur?.());
await page.keyboard.press("ArrowUp");
await mesurer(EN ? "0.8" : "0,8");
await page.locator("[data-planche-message]").waitFor();
const refus = await avis();
check("empêché : le coin levé est refusé, motif lisible en entier", refus.lisible && refus.texte.includes(T.motif), JSON.stringify(refus));
check("le dessin ne bouge pas", JSON.stringify(await etat()) === JSON.stringify(depart));
await photo("1-refus");

await alt();
await attendreConsigne(T.permis);
// La valeur refusée est restée dans la case : Entrée (ou OK au téléphone) la reprend.
if (TELEPHONE) await page.locator(".planche-mesures button[type='submit']").tap();
else await page.locator("#planche-mesures").press("Enter");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, depart.pas);
const plie = await etat();
check("Alt puis Entrée, sans rien retaper : le dessus se plie en deux, un seul pas", plie.faces === depart.faces + 1 && Math.abs(plie.zMax - 2.8) < 1e-9, JSON.stringify(plie));
await photo("2-plie");
await page.evaluate(() => document.activeElement?.blur?.());
await page.keyboard.press("Control+z");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n, depart.pas);

// Le dessus descendu sous le dessous : refusé même quand le pliage est permis.
await outil();
const dessus = await ecran({ x: 2, y: 1.5, z: 2 });
await page.mouse.click(dessus.x, dessus.y);
await mesurer(EN ? "<0;0;-3>" : "<0;0;-3>");
await page.locator("[data-planche-message]").waitFor();
const retourne = await avis();
check("un solide qui se retournerait est refusé, motif lisible en entier", retourne.lisible && retourne.texte.includes(T.retourne) && (await etat()).pas === depart.pas, JSON.stringify(retourne));
await photo("3-retourne");

await outil();
await alt();
await attendreConsigne(T.empeche);
await outil();
check("quitter l'outil remet le pliage à « permis »", (await consigne()).includes(T.permis), await consigne());

// Un solide de plus de 447 triangles (cylindre de 120 côtés) se déplace, et l'avis dit que le contrôle est partiel (X-403).
const dense = (() => {
  const n = 120, sommets = {}, aretes = {}, faces = {};
  const at = (i, haut) => `s${1 + (i % n) + (haut ? n : 0)}`;
  const arete = (id, a, b) => { aretes[id] = { id, a, b }; };
  for (let i = 0; i < n; i++) {
    const t = (2 * Math.PI * i) / n, u = (2 * Math.PI * (i + 0.5)) / n;
    for (const haut of [false, true]) sommets[at(i, haut)] = { id: at(i, haut), position: { x: 2 + 2 * Math.cos(t), y: 2 + 2 * Math.sin(t), z: haut ? 1 : 0 } };
    arete(`a${300 + i}`, at(i, false), at(i + 1, false));
    arete(`a${500 + i}`, at(i, true), at(i + 1, true));
    arete(`a${700 + i}`, at(i, false), at(i, true));
    faces[`f${900 + i}`] = { id: `f${900 + i}`, exterieur: [at(i, false), at(i + 1, false), at(i + 1, true), at(i, true)], trous: [], normale: { x: Math.cos(u), y: Math.sin(u), z: 0 } };
  }
  const tour = [...Array(n).keys()];
  faces.f1100 = { id: "f1100", exterieur: tour.map((i) => at(i, true)), trous: [], normale: { x: 0, y: 0, z: 1 } };
  faces.f1101 = { id: "f1101", exterieur: tour.map((i) => at(i, false)).reverse(), trous: [], normale: { x: 0, y: 0, z: -1 } };
  return JSON.stringify({ format: "sandbox-planche-brouillon/1", enregistreA: new Date().toISOString(), modele: { racine: { sommets, aretes, faces, courbes: {}, occurrences: {} }, definitions: {}, prochainId: 1200 } });
})();
await semer(page, { texte: dense });
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 122);
await page.locator("[data-planche-cadrer]").first().click();
await page.waitForTimeout(500);
const avantDense = await etat();
await outil();
const rond = await ecran({ x: 2, y: 2, z: 1 });
await page.mouse.click(rond.x, rond.y);
await mesurer("<0;0;1>");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, avantDense.pas);
const partiel = await avis();
check("solide très dense : déplacé, et le contrôle partiel se lit en entier", partiel.lisible && partiel.texte.includes(EN ? "Partial check: this solid has more than 447 triangles" : "Contrôle partiel : ce solide compte plus de 447 triangles") && (await etat()).zMax === 2, JSON.stringify(partiel));
await photo("4-partiel");

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette « touche Alt de Déplacer » : tous les contrôles passent.");
