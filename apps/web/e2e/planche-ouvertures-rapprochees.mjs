/**
 * Recette « Deux ouvertures rapprochées » de la Planche : une seconde Planche est demandée avant que la première soit à
 * l'écran. Chaque dessin reste sous sa Planche, sur l'appareil et sur le compte ; après « Enregistrer sous », la suite du
 * dessin va dans la copie, jamais dans l'original. Appliquer un brouillon ou copier une Planche pendant qu'elle s'ouvre : rien
 * n'est pris du dessin encore à l'écran. Aucune erreur JavaScript. Capture dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-ouvertures-rapprochees node apps/web/e2e/planche-ouvertures-rapprochees.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-ouvertures-rapprochees";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const erreurs = [];
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, `ouvertures-${Date.now()}@example.com`, "ouvertures-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  const actionner = (sel) => page.evaluate((x) => document.querySelector(x).click(), sel);
  const nbFaces = () => page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.faces).length);
  const attendreFaces = (k) => page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.faces).length === n, k);
  const enregistree = () => page.locator('[data-planche-brouillon][data-sauvegarde="enregistre"][data-serveur="enregistre"]').waitFor({ state: "attached" });
  const poserRectangle = async (fx, fy) => {
    const n = await nbFaces();
    await page.locator("[data-planche-vue]").focus();
    await page.keyboard.press("r");
    const c = await page.locator("[data-planche-vue] canvas").boundingBox();
    await page.mouse.move(c.x + c.width * fx, c.y + c.height * fy, { steps: 4 });
    await page.mouse.click(c.x + c.width * fx, c.y + c.height * fy);
    await page.mouse.move(c.x + c.width * fx + 40, c.y + c.height * fy + 20, { steps: 4 });
    await page.keyboard.type("2;1");
    await page.keyboard.press("Enter");
    await page.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().racine.faces).length > k, n);
    await page.keyboard.press("Space");
    await page.keyboard.press("Escape");
  };
  const menu = async (item) => {
    await actionner("[data-planche-menu-ouvrir]");
    await page.locator(`[data-planche-menu-item='${item}']`).waitFor({ state: "attached" });
    await actionner(`[data-planche-menu-item='${item}']`);
  };
  const menuFerme = () => page.locator("[data-planche-menu-item='ouvrir']").waitFor({ state: "detached" });
  const nommer = async (item, nom) => {
    await menu(item);
    await page.locator("[data-planche-volet-nom]").fill(nom);
    await actionner("[data-planche-volet-valider]");
    await menuFerme();
  };
  const ouvrirPlanche = async (id) => {
    await menu("ouvrir");
    await page.locator(`[data-planche-ouvrir='${id}']`).waitFor({ state: "attached" });
    await actionner(`[data-planche-ouvrir='${id}']`);
  };
  const chezFadi = () => page.evaluate(async () => {
    const lire = async (x) => (await fetch(`/sandbox/planches${x}`, { credentials: "include" })).json();
    const parNom = {};
    for (const p of (await lire("")).planches) parNom[p.nom] = { id: p.id, faces: Object.keys((await lire(`/${p.id}`)).modele.racine.faces).length };
    return parNom;
  });
  const attendreChezFadi = async (condition) => {
    let l = {};
    for (const fin = Date.now() + 20000; Date.now() < fin; await page.waitForTimeout(250)) if (condition((l = await chezFadi()))) break;
    return l;
  };
  await page.waitForFunction(() => !!window.fadiPlanche);
  await poserRectangle(0.35, 0.55);
  await enregistree();
  const nbQuittee = await nbFaces();
  await nommer("nouvelle", "Voisine");
  await attendreFaces(0);
  // Une variante de la voisine, à un dessin : c'est elle qu'on ouvrira en second, depuis le panneau Brouillon.
  await page.locator("[data-planche-vue]").focus();
  for (const k of ["Control+Shift+Space", "Shift+V"]) await page.keyboard.press(k);
  await page.locator("[data-planche-panneau='brouillon']").waitFor();
  await actionner("[data-planche-brouillon-essayer]");
  await page.locator("[data-planche-brouillon-garder]").waitFor();
  await actionner("[data-planche-brouillon-garder]");
  await page.locator("[data-planche-brouillon-garder]").waitFor({ state: "detached" });
  await poserRectangle(0.3, 0.3);
  await poserRectangle(0.6, 0.6);
  await enregistree();
  const nbVariante = await nbFaces();
  await ouvrirPlanche("brouillon");
  await attendreFaces(nbQuittee);
  await enregistree();
  await menuFerme();
  const voisine = (await attendreChezFadi((l) => l.Voisine)).Voisine;
  // Ordre imposé : l'écriture qui ouvre la voisine n'est annoncée qu'une fois la seconde ouverture demandée. Celle-ci
  // écrit la même clé, après la première (CPT-136) : elle ne peut pas être à l'écran avant cette annonce.
  await page.evaluate((id) => {
    const ecrire = IDBObjectStore.prototype.put;
    window.ouvertureRetenue = null;
    IDBObjectStore.prototype.put = function (ligneEcrite, ...suite) {
      const demande = ecrire.call(this, ligneEcrite, ...suite);
      if (ligneEcrite?.key === "sandbox-planches-index" && !window.ouvertureRetenue && JSON.parse(ligneEcrite.value).courante === id) {
        Object.defineProperty(demande, "onsuccess", { set(f) { window.ouvertureRetenue = () => f?.call(demande, { type: "success", target: demande, stopPropagation() {}, preventDefault() {} }); } });
      }
      return demande;
    };
  }, voisine.id);
  await ouvrirPlanche(voisine.id);
  await page.waitForFunction(() => !!window.ouvertureRetenue);
  await page.locator("[data-planche-brouillon-variante] button").first().waitFor({ state: "attached" });
  await actionner("[data-planche-brouillon-variante] button");
  await page.evaluate(() => window.ouvertureRetenue());
  await attendreFaces(nbVariante);
  await menuFerme();
  await enregistree();
  check("deux ouvertures rapprochées : la seconde Planche demandée est à l'écran, avec son dessin", (await nbFaces()) === nbVariante, `${await nbFaces()} faces pour ${nbVariante}`);
  await poserRectangle(0.45, 0.2);
  await enregistree();
  const compte = await attendreChezFadi((l) => Object.values(l).some((p) => p.faces > nbVariante));
  const parId = Object.fromEntries(Object.values(compte).map((p) => [p.id, p.faces]));
  check("deux ouvertures rapprochées : sur le compte, la Planche quittée et la première demandée gardent chacune leur dessin", parId.brouillon === nbQuittee && parId[voisine.id] === 0, JSON.stringify(compte));
  await ouvrirPlanche(voisine.id);
  await attendreFaces(0).catch(() => undefined);
  check("deux ouvertures rapprochées : la première Planche demandée se rouvre avec son dessin", (await nbFaces()) === 0, `${await nbFaces()} faces pour 0`);
  // « Enregistrer sous » : la suite du dessin va dans la copie, jamais dans l'original.
  await menuFerme();
  await ouvrirPlanche("brouillon");
  await attendreFaces(nbQuittee);
  await menuFerme();
  await nommer("enregistrer-sous", "Copie de travail");
  await page.screenshot({ path: `${OUT}/copie.png` });
  await poserRectangle(0.45, 0.2);
  await enregistree();
  const nbCopie = await nbFaces();
  const suite = await attendreChezFadi((l) => l["Copie de travail"]?.faces === nbCopie);
  check("enregistrer sous : la suite du dessin va dans la copie, l'original reste tel quel", suite["Copie de travail"]?.faces === nbCopie && Object.values(suite).find((p) => p.id === "brouillon")?.faces === nbQuittee, JSON.stringify(suite));
  // Relues après rechargement : la copie, ouverte en dernier, puis l'original.
  await page.reload();
  await page.waitForFunction((n) => window.fadiPlanche && Object.keys(window.fadiPlanche.modele().racine.faces).length === n, nbCopie);
  await enregistree();
  await ouvrirPlanche("brouillon");
  await attendreFaces(nbQuittee);
  check("enregistrer sous, puis recharger : la copie et l'original se rouvrent chacun avec leur dessin", (await nbFaces()) === nbQuittee && nbCopie > nbQuittee, `copie ${nbCopie}, original ${nbQuittee}`);
  const copieId = suite["Copie de travail"].id;
  await menuFerme();
  // Le plan de travail est propre à chaque Planche : en ouvrir une autre ne remplace pas celui de la Planche quittée.
  const plans = () => page.evaluate((ids) => ids.map((id) => { const c = JSON.parse(localStorage.getItem(`fadi.sandbox.contexte-travail.${id}`) ?? "null"); return c ? `${c.plan}${c.verrou ? " verrouillé" : ""}` : "aucun"; }).join(", "), ["brouillon", copieId]);
  await page.evaluate((id) => localStorage.setItem(`fadi.sandbox.contexte-travail.${id}`, JSON.stringify({ repere: null, source: { genre: "modele" }, plan: "xz", verrou: true })), copieId);
  const plansAvant = await plans();
  await ouvrirPlanche(copieId);
  await attendreFaces(nbCopie);
  await enregistree();
  check("ouvrir une autre Planche : chacune garde son plan de travail", plansAvant === "xy, xz verrouillé" && (await plans()) === plansAvant, `${plansAvant} puis ${await plans()}`);
  await menuFerme();
  for (const k of ["Control+Shift+Space", "Shift+V"]) await page.locator("[data-planche-vue]").focus().then(() => page.keyboard.press(k));
  await page.locator("[data-planche-panneau='brouillon']").waitFor();
  // Un geste fait pendant qu'une Planche s'ouvre encore : l'écran tient le dessin d'une autre, rien n'en est pris.
  const retenirLecture = (cle) => page.evaluate((k) => {
    const lire = IDBObjectStore.prototype.get;
    window.lectureRetenue = null;
    IDBObjectStore.prototype.get = function (demandee, ...suite) {
      const demande = lire.call(this, demandee, ...suite);
      if (demandee === k && !window.lectureRetenue) {
        IDBObjectStore.prototype.get = lire;
        Object.defineProperty(demande, "onsuccess", { set(f) { window.lectureRetenue = () => f?.call(demande, { type: "success", target: demande, stopPropagation() {}, preventDefault() {} }); } });
      }
      return demande;
    };
  }, cle);
  const rendreLecture = () => page.evaluate(() => window.lectureRetenue());
  const annonce = () => page.locator("[data-planche-message]").first().textContent();
  const connues = new Set(Object.values(suite).map((p) => p.id));
  await actionner("[data-planche-brouillon-essayer]");
  await page.locator("[data-planche-brouillon-appliquer]").waitFor();
  const essai = Object.values(await attendreChezFadi((l) => Object.values(l).some((p) => !connues.has(p.id)))).find((p) => !connues.has(p.id));
  await enregistree();
  await ouvrirPlanche("brouillon");
  await attendreFaces(nbQuittee);
  await menuFerme();
  await retenirLecture(`sandbox-planche-brouillon/${essai.id}`);
  await ouvrirPlanche(essai.id);
  await page.waitForFunction(() => !!window.lectureRetenue);
  await page.locator("[data-planche-brouillon-appliquer]").waitFor({ state: "attached" });
  await actionner("[data-planche-brouillon-appliquer]");
  const ditAppliquer = (await annonce()) ?? "";
  await rendreLecture();
  await attendreFaces(nbCopie).catch(() => undefined);
  await enregistree();
  const apresAppliquer = await chezFadi();
  check("appliquer un brouillon pendant qu'il s'ouvre : l'original garde son dessin, le brouillon s'ouvre avec le sien", apresAppliquer["Copie de travail"]?.faces === nbCopie && Object.values(apresAppliquer).some((p) => p.id === essai.id) && (await nbFaces()) === nbCopie, JSON.stringify(apresAppliquer));
  check("appliquer un brouillon pendant qu'il s'ouvre : la personne est prévenue", ditAppliquer.includes("s'ouvre encore. Recommencez dans un instant."), ditAppliquer);
  await menuFerme();
  await retenirLecture("sandbox-planche-brouillon");
  await ouvrirPlanche("brouillon");
  await page.waitForFunction(() => !!window.lectureRetenue);
  await menuFerme();
  await nommer("enregistrer-sous", "Copie trop tôt");
  const ditCopie = (await annonce()) ?? "";
  await rendreLecture();
  await attendreFaces(nbQuittee);
  await poserRectangle(0.45, 0.2);
  await enregistree();
  const nbSuite = await nbFaces();
  const apresCopie = await attendreChezFadi((l) => Object.values(l).some((p) => p.id === "brouillon" && p.faces === nbSuite));
  check("enregistrer sous pendant une ouverture : aucune copie du dessin d'une autre Planche, la suite va dans la Planche ouverte", !apresCopie["Copie trop tôt"] && Object.values(apresCopie).find((p) => p.id === "brouillon")?.faces === nbSuite, JSON.stringify(apresCopie));
  check("enregistrer sous pendant une ouverture : la personne est prévenue", ditCopie.includes("s'ouvre encore. Recommencez dans un instant."), ditCopie);
  // Place du navigateur pleine au moment d'un trait fait pendant une ouverture : le compte a reçu ce trait, la copie de
  // l'appareil est restée plus ancienne. Rouvrir la Planche, tout de suite ou à la visite suivante, rend le dessin du compte.
  const surLeCompte = (l) => Object.values(l).find((p) => p.id === "brouillon")?.faces;
  let attendues = nbSuite;
  for (const suivante of [false, true]) {
    const quand = suivante ? "à la visite suivante" : "tout de suite";
    await menuFerme();
    await retenirLecture(`sandbox-planche-brouillon/${voisine.id}`);
    await ouvrirPlanche(voisine.id);
    await page.waitForFunction(() => !!window.lectureRetenue);
    await page.evaluate(() => {
      const ecrire = IDBObjectStore.prototype.put;
      window.refusees = 0;
      IDBObjectStore.prototype.put = function (ligneEcrite, ...reste) {
        if (ligneEcrite?.key === "sandbox-planche-brouillon" && ++window.refusees) throw new DOMException("Place pleine", "QuotaExceededError");
        return ecrire.call(this, ligneEcrite, ...reste);
      };
      window.rendreLaPlace = () => { IDBObjectStore.prototype.put = ecrire; };
    });
    await menuFerme();
    await poserRectangle(0.25, suivante ? 0.35 : 0.75);
    attendues += 1;
    await rendreLecture();
    await attendreFaces(0);
    const recu = surLeCompte(await attendreChezFadi((l) => surLeCompte(l) === attendues));
    const refusees = await page.evaluate(() => window.refusees);
    await enregistree();
    await page.evaluate(() => window.rendreLaPlace());
    if (suivante) {
      await page.reload();
      await page.waitForFunction(() => window.fadiPlanche && Object.keys(window.fadiPlanche.modele().racine.faces).length === 0);
      await enregistree();
    }
    await ouvrirPlanche("brouillon");
    await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length > 0);
    await enregistree();
    const aLEcran = await nbFaces();
    const garde = surLeCompte(await chezFadi());
    check(`place pleine pendant une ouverture, Planche rouverte ${quand} : le dernier trait est à l'écran et sur le compte`, refusees > 0 && recu === attendues && aLEcran === attendues && garde === attendues, `attendu ${attendues}, reçu ${recu}, à l'écran ${aLEcran}, sur le compte ${garde}, écritures refusées ${refusees}`);
    attendues = aLEcran;
  }
  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
} catch (e) {
  echecs++;
  console.error(e);
} finally {
  await browser.close();
}
if (echecs) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("recette planche-ouvertures-rapprochees : tout est vert");
