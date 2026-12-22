/**
 * Recette « ±0,00 d'une Planche gardé sur le compte » (22.12.2026) : une valeur non lue n'est jamais envoyée comme
 * vide. Trois navigateurs du même compte :
 * - A enregistre une Planche et son ±0,00 (42,84 m) ;
 * - B l'ouvre depuis le compte alors que la lecture des informations échoue : l'ouverture le dit ; B dessine, le serveur
 *   garde 42,84 m et B retrouve la valeur ;
 * - C l'ouvre avec une lecture lente : la valeur est là ;
 * - deux onglets de A : le second, resté sans la valeur, pose un jalon sans rien effacer ;
 * - A retire son ±0,00 : l'effacement voulu passe, la valeur d'avant reste dans l'historique du serveur ;
 * - volet Renommer ouvert pendant que la valeur est lue, ou changée ailleurs : renommer seul ne la touche pas ;
 * - tant qu'elle n'est pas lue, les trois champs du ±0,00 disent « non lu » et ne se modifient pas ;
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
const panneau = async (page, id) => {
  await page.locator(`[data-planche-panneau-icone='${id}']`).click();
  await page.locator(`[data-planche-panneau='${id}']`).waitFor();
};
const renommerSeul = async (page, nom) => {
  await page.locator("[data-planche-volet-nom]").fill(nom);
  await page.locator("[data-planche-volet-valider]").click();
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

  const neuf = async (nom, regle, adresse = `**${ADRESSE}`) => {
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-CH", storageState: { cookies: await ctxA.cookies(), origins: [] } });
    const page = await c.newPage();
    if (regle) await page.route(adresse, regle);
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

  // --- Navigateur tout neuf : rien n'est encore arrivé du compte
  let retenu = true;
  const D = await neuf("D", async (route) => { while (retenu) await new Promise((r) => setTimeout(r, 100)); await route.continue().catch(() => undefined); }, "**/sandbox/planches**");
  await menu(D, "renommer");
  const champD = D.locator("[data-planche-volet-niveau]");
  check("Navigateur neuf, compte pas encore lu : le ±0,00 est « non lu » et ne se saisit pas", (await champD.isDisabled()) && (await champD.getAttribute("placeholder")) === "non lu");
  retenu = false;
  await D.waitForFunction(() => document.querySelector("[data-planche-volet-niveau]")?.value === "42,84" || !document.querySelector("[data-planche-volet-niveau]"), null, { timeout: 20000 }).catch(() => undefined);
  await D.waitForTimeout(2500);
  check("Navigateur neuf : le dessin du compte arrive aussi", (await D.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.faces).length)) >= 2);
  check("Navigateur neuf : la valeur arrive, le compte la garde", connu(await lire()), JSON.stringify((await lire())?.infos));
  await D.close();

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
  // Le dessin refusé pour sa taille en même temps : les deux avis se suivent dans la bande, sans se recouvrir ni rien recouvrir.
  await B.setViewportSize({ width: 1440, height: 900 });
  await B.route(`**/sandbox/planches/${autre.id}`, (route) => (route.request().method() === "PUT" ? route.fulfill({ status: 413, contentType: "application/json", body: "{}" }) : route.continue()));
  await rectangle(B, 0.35, 0.6);
  const refus = B.locator("[data-planche-serveur-refus]");
  await refus.waitFor({ timeout: 15000 }).catch(() => undefined);
  const dit = (await refus.locator(".planche-serveur-resume > span").textContent()) ?? "";
  check("Refus de taille sans limite dite : aucune limite n'est inventée", /^Non enregistré : \d+(,\d+)? Mo refusés, limite non dite$/.test(dit), dit);
  for (const [l, h] of [[1440, 900], [1280, 800], [820, 1180], [390, 844]]) {
    await B.setViewportSize({ width: l, height: h });
    await B.waitForTimeout(700);
    const vu = await B.locator(".planche-avis").evaluate((e) => {
      e.scrollIntoView({ block: "nearest" });
      const avis = [...e.children].map((x) => x.getBoundingClientRect());
      const bande = e.getBoundingClientRect();
      const croise = (b) => b.width > 0 && b.height > 0 && b.left < bande.right - 1 && b.right > bande.left + 1 && b.top < bande.bottom - 1 && b.bottom > bande.top + 1;
      const recouverts = [...document.querySelectorAll(".planche-panneau, .planche-outils, .planche-colonne, .planche-bas, .planche-saisie, .planche-bouton-agents")].filter((x) => croise(x.getBoundingClientRect())).map((x) => x.className);
      const libres = [...e.children].every((x, i) => [0.1, 0.5, 0.9].every((k) => x.contains(document.elementFromPoint(avis[i].left + avis[i].width * k, avis[i].top + avis[i].height / 2))));
      return { nombre: avis.length, suivis: avis.length === 2 && avis[1].top >= avis[0].bottom - 1, libres, recouverts, hauteur: Math.round(bande.height), vue: Math.round(document.querySelector("[data-planche-vue]").getBoundingClientRect().height) };
    }).catch(() => null);
    check(`Refus du dessin et informations non lues ensemble, à ${l} px : les deux se lisent, rien n'est recouvert`, !!vu && vu.suivis && vu.libres && vu.recouverts.length === 0, JSON.stringify(vu));
    await B.screenshot({ path: `${OUT}/b-deux-avis-${l}.png` });
  }
  await B.setViewportSize({ width: 1440, height: 900 });
  // Tablette debout, au doigt.
  const tactile = await B.context().newCDPSession(B);
  await tactile.send("Emulation.setDeviceMetricsOverride", { width: 820, height: 1180, deviceScaleFactor: 1, mobile: true });
  await tactile.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await B.waitForTimeout(500);
  const doigt = await refus.locator(".planche-serveur-resume").evaluate((e) => ({ doigt: matchMedia("(hover: none) and (pointer: coarse)").matches, largeur: innerWidth, hauteur: Math.round(e.getBoundingClientRect().height) }));
  check("Tablette au doigt : la ligne du refus fait 44 px", doigt.doigt && doigt.largeur > 760 && doigt.hauteur >= 44, JSON.stringify(doigt));
  await tactile.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await tactile.send("Emulation.clearDeviceMetricsOverride");
  await tactile.detach();
  await B.setViewportSize({ width: 1441, height: 900 });
  await B.setViewportSize({ width: 1440, height: 900 });
  await B.unroute(`**/sandbox/planches/${autre.id}`);
  await rectangle(B, 0.65, 0.65);
  await refus.waitFor({ state: "detached", timeout: 20000 }).catch(() => undefined);
  check("Dessin accepté : son avis part, celui des informations non lues reste", (await refus.count()) === 0 && (await alerte.count()) === 1);
  const infosAutre = async () => (await lire(`/sandbox/planches/${autre.id}/versions`))?.infos;
  // Annuler ne peut pas remettre « vide » : aucune valeur ne se pose avant la lecture, dans aucun des trois champs.
  await panneau(B, "niveaux");
  const champNiveaux = B.locator("[data-planche-niveaux-reference]");
  await champNiveaux.waitFor();
  check("Non lu : le champ des Niveaux le dit et ne se modifie pas", (await champNiveaux.isDisabled()) && (await champNiveaux.getAttribute("placeholder")) === "non lu");
  await menu(B, "extensions");
  await B.locator('[data-planche-extension-interrupteur="emplacement"]').click();
  await B.waitForTimeout(600);
  await B.keyboard.press("Escape");
  await B.keyboard.press("Escape");
  await panneau(B, "emplacement");
  await B.locator("[data-planche-zero] summary").click();
  check("Non lu : l'Emplacement le dit et ne se modifie pas", (await B.locator("[data-planche-zero]").getAttribute("data-planche-zero")) === "non-lu" && (await B.locator("[data-planche-zero-valeur]").isDisabled().catch(() => false)));
  await menu(B, "extensions");
  await B.locator('[data-planche-extension-interrupteur="controle"]').click();
  await B.keyboard.press("Escape");
  await B.keyboard.press("Escape");
  await B.locator("[data-planche-vue]").focus();
  await B.keyboard.press("Control+Shift+F12");
  const altitudeControle = await B.locator("[data-planche-site='altitude']").textContent();
  check("Non lu : le contrôle avant émission dit « non évaluée », pas « non déclarée »", altitudeControle === "non évaluée", altitudeControle);
  const niveau = B.locator("[data-planche-volet-niveau]");
  await menu(B, "renommer");
  check("Non lu : le volet Renommer le dit et ne se modifie pas", (await niveau.isDisabled()) && (await niveau.getAttribute("placeholder")) === "non lu" && (await niveau.inputValue()) === "");
  await B.screenshot({ path: `${OUT}/b-renommer-non-lu.png` });
  muette = false;
  await alerte.waitFor({ state: "detached", timeout: 45000 }).catch(() => undefined);
  check("L'alerte disparaît d'elle-même une fois la valeur lue", (await alerte.count()) === 0);
  await B.waitForTimeout(300);
  check("Volet resté ouvert : il montre la valeur lue", (await niveau.inputValue()) === "12,5" && !(await niveau.isDisabled()), await niveau.inputValue());
  await renommerSeul(B, "Seconde renommée");
  await attendre(async () => (await lire("/sandbox/planches")).planches.some((p) => p.nom === "Seconde renommée"), "nouveau nom sur le compte");
  await B.waitForTimeout(2500);
  check("Volet ouvert avant la lecture, renommage seul : le compte garde 12,5", (await infosAutre())?.altitudeRef === 12.5, JSON.stringify(await infosAutre()));

  // --- Valeur changée ailleurs pendant que le volet est ouvert
  await menu(B, "renommer");
  const enPlace = await lire(`/sandbox/planches/${autre.id}/versions`);
  const pose = await ctxA.request.put(`${BASE}/sandbox/planches/${autre.id}/versions`, { headers: { origin: BASE }, data: { infos: { ...enPlace.infos, altitudeRef: 13.75 }, base: enPlace.infos, registre: enPlace.registre } });
  check("Autre appareil : 13,75 posé pendant que le volet de B est ouvert", pose.ok() && (await infosAutre())?.altitudeRef === 13.75, String(pose.status()));
  await renommerSeul(B, "Seconde encore renommée");
  await attendre(async () => (await lire("/sandbox/planches")).planches.some((p) => p.nom === "Seconde encore renommée"), "second nom sur le compte");
  await B.waitForTimeout(2500);
  check("Valeur changée ailleurs, renommage seul : le compte garde 13,75", (await infosAutre())?.altitudeRef === 13.75, JSON.stringify(await infosAutre()));

  // --- Annuler une valeur posée après la lecture rend celle du compte, jamais le vide
  await poserZero(B, "Seconde encore renommée", "14");
  await attendre(async () => (await infosAutre())?.altitudeRef === 14, "14 sur le compte");
  await B.locator("[data-planche-vue]").focus();
  await B.keyboard.press("Control+z");
  await attendre(async () => (await infosAutre())?.altitudeRef !== 14, "Annuler sur le compte").catch(() => undefined);
  check("Annuler rend la valeur lue du compte", (await infosAutre())?.altitudeRef === 13.75, JSON.stringify(await infosAutre()));
  await poserZero(B, "Seconde", "12,5");
  check("La reprise rend la valeur sans aucun geste", (await zero(B)) === "12,5", await zero(B));
  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
} catch (e) {
  check("déroulé", false, e instanceof Error ? e.message : String(e));
} finally {
  await browser.close();
}
console.log(echecs ? `${echecs} contrôle(s) en échec` : "Recette du ±0,00 sur le compte : tout passe.");
process.exit(echecs ? 1 : 0);
