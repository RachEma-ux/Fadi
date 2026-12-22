/**
 * Recette « ±0,00 d'une Planche gardé sur le compte » (22.12.2026) : une valeur non lue n'est jamais envoyée comme
 * vide. Trois navigateurs du même compte :
 * - A enregistre une Planche et son ±0,00 (42,84 m) ;
 * - B l'ouvre depuis le compte alors que la lecture des informations échoue : l'ouverture le dit ; B dessine, le serveur
 *   garde 42,84 m et B retrouve la valeur ;
 * - C l'ouvre avec une lecture lente : la valeur est là ;
 * - deux onglets de A : le second, resté sans la valeur, pose un jalon sans rien effacer ;
 * - A retire son ±0,00 : l'effacement voulu passe, la valeur d'avant reste dans l'historique du serveur ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-zero-compte node apps/web/e2e/planche-zero-compte.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-zero-compte";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const erreurs = [];
const ADRESSE = "/sandbox/planches/brouillon/versions";

const ouvrir = async (page, nom) => {
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => erreurs.push(`${nom} : ${e.message}`));
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.waitForTimeout(1000);
};
const menu = async (page, item) => {
  await page.locator("[data-planche-menu-ouvrir]").click();
  await page.locator(`[data-planche-menu-item='${item}']`).click();
};
/** ±0,00 affiché par le volet Renommer (refermé sans rien changer). */
const zero = async (page) => {
  await menu(page, "renommer");
  const v = await page.locator("[data-planche-volet-niveau]").inputValue();
  await page.locator("[data-planche-volet-annuler]").click();
  await page.keyboard.press("Escape");
  return v;
};
const poserZero = async (page, nom, valeur) => {
  await menu(page, "renommer");
  await page.locator("[data-planche-volet-nom]").fill(nom);
  await page.locator("[data-planche-volet-niveau]").fill(valeur);
  await page.locator("[data-planche-volet-valider]").click();
  await page.waitForTimeout(1500);
};
const rectangle = async (page, fx, fy) => {
  const vue = page.locator("[data-planche-vue]");
  const faces = await page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.faces).length);
  await vue.focus();
  await page.keyboard.press("r");
  const b = await page.locator("[data-planche-vue] canvas").boundingBox();
  await page.mouse.move(b.x + b.width * fx, b.y + b.height * fy, { steps: 4 });
  await page.mouse.click(b.x + b.width * fx, b.y + b.height * fy);
  await page.mouse.move(b.x + b.width * fx + 60, b.y + b.height * fy + 30, { steps: 4 });
  await page.keyboard.type("4;3");
  await page.keyboard.press("Enter");
  await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.faces).length > n, faces);
  await page.keyboard.press("Space");
};
const poserJalon = async (page, nom) => {
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.waitForTimeout(80);
  await page.keyboard.press("v");
  await page.locator("[data-planche-versions-poser]").click();
  await page.locator("[data-planche-mesures-jalon]").waitFor();
  await page.locator("[data-planche-mesures]").fill(nom);
  await page.locator("[data-planche-mesures]").press("Enter");
};

try {
  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-CH" });
  const A = await ctxA.newPage();
  A.setDefaultTimeout(30000);
  await inscrireDansLaPage(A, `zero-compte-${Date.now()}@example.com`, "planche-zero-ci-123", BASE);
  await A.waitForURL(/\/(accueil|projets)$/);
  const lire = async (chemin = ADRESSE) => {
    const r = await ctxA.request.get(`${BASE}${chemin}`);
    return r.ok() ? r.json() : null;
  };
  const attendre = async (condition, nom) => {
    for (const fin = Date.now() + 20000; ; await A.waitForTimeout(300)) {
      const v = await condition();
      if (v) return v;
      if (Date.now() > fin) throw new Error(`attente : ${nom}`);
    }
  };
  const version = async () => (await lire("/sandbox/planches"))?.planches.find((p) => p.id === "brouillon")?.version ?? 0;
  const connu = (v) => v?.infos?.altitudeRef === 42.84;

  await ouvrir(A, "A");
  await rectangle(A, 0.35, 0.55);
  await attendre(async () => (await version()) > 0, "Planche sur le compte");
  // Second onglet ouvert avant que le ±0,00 ne soit déclaré : il le croit absent.
  const A2 = await ctxA.newPage();
  await ouvrir(A2, "A2");
  await poserZero(A, "Essai du zéro", "42,84");
  await attendre(async () => connu(await lire()), "±0,00 sur le compte");
  check("A : ±0,00 de 42,84 m enregistré sur le compte", true);
  await poserJalon(A2, "Second onglet");
  const v2 = await attendre(async () => { const v = await lire(); return v?.registre.jalons.length ? v : null; }, "jalon du second onglet");
  check("Second onglet : son jalon part, le ±0,00 du compte reste", connu(v2), JSON.stringify(v2.infos));
  await A2.close();

  const neuf = async (nom, regle) => {
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-CH", storageState: { cookies: await ctxA.cookies(), origins: [] } });
    const page = await c.newPage();
    if (regle) await page.route(`**${ADRESSE}`, regle);
    await ouvrir(page, nom);
    return page;
  };

  // --- Lecture en échec
  let panne = true;
  const B = await neuf("B", (route) => (panne && route.request().method() === "GET" ? route.abort() : route.continue()));
  await A.waitForTimeout(500);
  const avant = await version();
  await rectangle(B, 0.6, 0.4);
  await attendre(async () => (await version()) > avant, "dessin de B enregistré");
  await B.waitForTimeout(2500);
  const vb = await lire();
  check("Lecture en échec : le dessin de B part, le ±0,00 du compte reste", connu(vb), JSON.stringify(vb?.infos));
  check("Lecture en échec : B retrouve la valeur du compte", (await zero(B)) === "42,84", await zero(B));
  await B.screenshot({ path: `${OUT}/b-lecture-en-echec.png` });
  panne = false;

  // --- Lecture lente
  const C = await neuf("C", async (route) => { if (route.request().method() === "GET") await new Promise((r) => setTimeout(r, 4000)); await route.continue().catch(() => undefined); });
  await C.waitForTimeout(5500);
  check("Lecture lente : C a la valeur du compte", (await zero(C)) === "42,84", await zero(C));
  check("Lecture lente : le compte garde la valeur", connu(await lire()));

  // --- Effacement voulu, depuis l'appareil à jour
  await poserZero(C, "Essai du zéro", "");
  const ve = await attendre(async () => { const v = await lire(); return v?.infos?.altitudeRef === null ? v : null; }, "effacement voulu sur le compte");
  const trace = ve.historique?.[0];
  check("Effacement voulu : passé, la valeur d'avant reste dans l'historique", trace?.geste === "efface" && trace.avant?.altitudeRef === 42.84, JSON.stringify(trace));

  // --- Ouverte depuis la liste du compte, lecture en échec : l'écran le dit, puis la reprise suffit
  await menu(C, "nouvelle");
  await C.locator("[data-planche-volet-nom]").fill("Seconde");
  await C.locator("[data-planche-volet-niveau]").fill("12,5");
  await C.locator("[data-planche-volet-valider]").click();
  await C.waitForTimeout(800);
  await rectangle(C, 0.5, 0.5);
  const autre = await attendre(async () => (await lire("/sandbox/planches")).planches.find((p) => p.nom === "Seconde"), "seconde Planche sur le compte");
  await attendre(async () => (await lire(`/sandbox/planches/${autre.id}/versions`))?.infos?.altitudeRef === 12.5, "±0,00 de la seconde");
  // Son dessin aussi, pour que B n'ouvre pas une version déjà dépassée.
  await attendre(async () => Object.keys((await lire(`/sandbox/planches/${autre.id}`))?.modele.racine.faces ?? {}).length === 1, "dessin de la seconde");
  let muette = true;
  await B.route(`**/sandbox/planches/${autre.id}/versions`, (route) => (muette ? route.abort() : route.continue()));
  await menu(B, "ouvrir");
  await B.locator(`[data-planche-ouvrir-compte='${autre.id}']`).click();
  const alerte = B.locator("[data-planche-infos-non-lues]");
  await alerte.waitFor({ timeout: 10000 }).catch(() => undefined);
  for (const [l, h] of [[1280, 800], [390, 844]]) {
    await B.setViewportSize({ width: l, height: h });
    await B.waitForTimeout(700);
    // En entier : dans la fenêtre, texte non coupé, rien par-dessus.
    const vu = await alerte.evaluate((e) => {
      e.scrollIntoView({ block: "nearest" });
      const r = e.getBoundingClientRect();
      const libre = [0.05, 0.5, 0.95].every((x) => [0.15, 0.5, 0.85].every((y) => e.contains(document.elementFromPoint(r.left + r.width * x, r.top + r.height * y))));
      return { dedans: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, entier: e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1, libre, largeur: Math.round(r.width), hauteur: Math.round(r.height) };
    }).catch(() => null);
    check(`Ouverture depuis le compte, lecture en échec : l'alerte se lit en entier à ${l} px`, !!vu && vu.dedans && vu.entier && vu.libre, JSON.stringify(vu));
    await B.screenshot({ path: `${OUT}/b-informations-non-lues-${l}.png` });
  }
  await B.setViewportSize({ width: 1440, height: 900 });
  muette = false;
  await alerte.waitFor({ state: "detached", timeout: 45000 }).catch(() => undefined);
  check("L'alerte disparaît d'elle-même une fois la valeur lue", (await alerte.count()) === 0);
  check("La reprise rend la valeur sans aucun geste", (await zero(B)) === "12,5", await zero(B));
  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
} catch (e) {
  check("déroulé", false, e instanceof Error ? e.message : String(e));
} finally {
  await browser.close();
}
console.log(echecs ? `${echecs} contrôle(s) en échec` : "Recette du ±0,00 sur le compte : tout passe.");
process.exit(echecs ? 1 : 0);
