/**
 * Panneaux de la Planche au clavier et au doigt : chaque panneau de la colonne et des menus prend le focus à l'ouverture,
 * Échap le ferme si le focus y est et rend le focus au bouton ; ailleurs, Échap garde son rôle dans le dessin. Au doigt,
 * l'ouverture ne pose jamais le focus dans un champ (clavier de l'écran). Une saisie non appliquée est dite avant d'être
 * perdue. Planche vide, sans donnée de projet.
 */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const check = (nom, vrai, detail = "") => { console.log(`${vrai ? "OK" : "ÉCHEC"} ${nom}${vrai || !detail ? "" : ` — ${detail}`}`); assert(vrai, `${nom} ${detail}`); };
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });

async function ouvrir(largeur, hauteur, tactile) {
  const c = await sectionsOuvertes(browser.newContext({ locale: "fr-CH", viewport: { width: largeur, height: hauteur }, hasTouch: tactile, isMobile: tactile }));
  const page = await c.newPage();
  page.setDefaultTimeout(20000);
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, `panneaux-clavier-${randomUUID()}@example.com`, randomBytes(18).toString("base64url"), base);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${base}/sandbox`);
  await page.locator("[data-planche-vue] canvas").waitFor({ timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  return { c, page, erreurs };
}
/** Panneau ouvert, et où est le focus. */
const etat = (page) => page.evaluate(() => {
  const p = [...document.querySelectorAll(".planche-panneau[data-planche-panneau]")].at(-1), a = document.activeElement;
  return { panneau: p?.dataset.planchePanneau ?? null, dedans: !!p?.contains(a), champ: !!a?.matches("input:not([type=checkbox]):not([type=radio]):not([type=range]), textarea"), vue: !!a?.matches("[data-planche-vue]") };
});
const pause = (page) => page.evaluate(() => new Promise((f) => setTimeout(f, 60)));
const COLONNE = "[data-planche-panneau-icone]";
const icone = (page, id) => page.locator(`[data-planche-panneau-icone=${id}]`);

// --- Clavier, ordinateur : tous les boutons de la colonne -------------------------------------------------------------
{
  const { c, page, erreurs } = await ouvrir(1280, 900, false);
  const fautes = [], vus = new Set();
  let ouverts = 0;
  const essayer = async (nom, activer, retour) => {
    await activer();
    await pause(page);
    const o = await etat(page);
    if (!o.panneau) return;
    vus.add(o.panneau);
    ouverts++;
    if (!o.dedans) { fautes.push(`${nom} : focus hors du panneau ${o.panneau}`); await page.locator("[data-planche-panneau] .canevas-fermer").first().click(); return; }
    // Même depuis un champ, tant que rien n'y est saisi, un seul Échap suffit.
    await page.keyboard.press("Escape");
    await pause(page);
    const f = await etat(page);
    if (f.panneau) { fautes.push(`${nom} : Échap ne ferme pas ${o.panneau}`); await page.locator("[data-planche-panneau] .canevas-fermer").first().click(); return; }
    if (retour && !(await retour())) fautes.push(`${nom} : focus perdu à la fermeture de ${o.panneau}`);
  };
  const boutons = page.locator(COLONNE);
  for (let i = 0; i < (await boutons.count()); i++) {
    const b = boutons.nth(i);
    if (!(await b.isVisible()) || (await b.isDisabled())) continue;
    const nom = (await b.getAttribute("aria-label")) ?? (await b.innerText()).trim();
    await essayer(nom, async () => { await b.focus(); await page.keyboard.press("Enter"); }, () => b.evaluate((e) => e === document.activeElement));
  }
  const colonne = vus.size;
  check(`colonne au clavier : ${colonne} panneaux prennent le focus, Échap les ferme et rend le focus au bouton`, fautes.length === 0 && colonne >= 20, fautes.join(" | "));

  // --- Menus du bandeau : chaque entrée qui ouvre un panneau ------------------------------------------------------------
  const menu = page.locator("[data-planche-menu-bandeau=fenetres]");
  await menu.click();
  const entrees = await page.locator("[data-planche-menu-bandeau-liste=fenetres] [role^=menuitem]:not([aria-disabled=true])").evaluateAll((l) => l.map((e) => e.dataset.plancheMenuBandeauEntree));
  await page.keyboard.press("Escape");
  ouverts = 0;
  for (const id of entrees.filter((x) => x.startsWith("panneau-")))
    await essayer(`menu ${id}`, async () => { await menu.click(); await page.locator(`[data-planche-menu-bandeau-entree="${id}"]`).click(); }, null);
  check(`menu Fenêtres : ${ouverts} panneaux, même règle`, fautes.length === 0 && ouverts >= 20, fautes.join(" | "));

  // --- Échap dans le dessin --------------------------------------------------------------------------------------------
  const vue = page.locator("[data-planche-vue]");
  const bouton = icone(page, "styles");
  await bouton.click();
  await vue.focus();
  await page.keyboard.press("l");
  const b = await page.locator("[data-planche-vue] canvas").first().boundingBox();
  await page.mouse.click(b.x + b.width * 0.4, b.y + b.height * 0.5);
  await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.55);
  await page.keyboard.press("Escape");
  await pause(page);
  let e = await etat(page);
  check("focus dans le dessin : Échap abandonne le tracé, le panneau reste", e.panneau === "styles" && (await page.evaluate(() => (window.fadiPlanche.etatOutil()?.points ?? []).length)) === 0, JSON.stringify(e));

  await page.keyboard.press("Escape");
  await bouton.click();
  check("le bouton de la colonne ferme toujours son panneau", (await etat(page)).panneau === null);

  // --- Saisie en cours ---------------------------------------------------------------------------------------------------
  await icone(page, "balises").click();
  const champ = page.locator("[data-planche-balise-nom]");
  await champ.fill("Essai");
  const echap = async () => { await page.keyboard.press("Escape"); await pause(page); return etat(page); };
  e = await echap();
  check("Échap dans un champ : la main revient au panneau, la saisie reste", e.panneau === "balises" && e.dedans && !e.champ && (await champ.inputValue()) === "Essai", JSON.stringify(e));
  e = await echap();
  check("saisie non appliquée : le premier Échap prévient", e.panneau === "balises" && /n'est pas appliquée/.test(await page.locator("[data-planche-etat]").innerText()), JSON.stringify(e));
  e = await echap();
  check("le second Échap ferme", e.panneau === null, JSON.stringify(e));
  await icone(page, "balises").click();
  await champ.fill("Appliquée");
  await champ.press("Enter");
  await page.waitForFunction(() => window.fadiPlanche.pas() > 0);
  await echap();
  check("saisie appliquée : Échap ferme sans avertir", (await etat(page)).panneau === null || (await echap()).panneau === null);

  // --- Recherche : jamais une saisie à appliquer --------------------------------------------------------------------------
  for (const [panneau, texte] of [["materiaux", "be"], ["navigateur", "mur"]]) {
    await icone(page, panneau).click();
    const recherche = page.locator(`[data-planche-panneau=${panneau}]`).locator("input[type=search], input[data-planche-recherche]").first();
    await recherche.fill(texte);
    e = await echap();
    check(`${panneau} : Échap vide la recherche, le panneau reste`, e.panneau === panneau && (await recherche.inputValue()) === "", JSON.stringify(e));
    e = await echap();
    check(`${panneau} : le deuxième Échap ferme, sans avertir`, e.panneau === null, JSON.stringify(e));
  }

  // Depuis une recherche vide, une autre saisie laissée en cours dans le panneau est dite ; la recherche des classifications aussi.
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("r");
  const vb = await page.locator("[data-planche-vue] canvas").first().boundingBox();
  await page.mouse.click(vb.x + 420, vb.y + 330);
  await page.mouse.move(vb.x + 600, vb.y + 420, { steps: 5 });
  await page.mouse.click(vb.x + 600, vb.y + 420);
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
  for (const t of ["Escape", " ", "Control+a", "Control+g"]) await page.keyboard.press(t);
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 1);
  const ouvrirInfo = async () => {
    await icone(page, "info-entite").click();
    await page.locator("[data-planche-panneau=info-entite]").waitFor();
    await page.locator("[data-planche-panneau=info-entite] details:not([open]) > summary").evaluateAll((l) => l.forEach((x) => x.click()));
    await chercher.waitFor();
  };
  const chercher = page.locator("[data-planche-info-bim-classification-chercher]").first();
  await ouvrirInfo();
  await chercher.fill("zz");
  e = await echap();
  check("Info entité : Échap vide la recherche, le panneau reste", e.panneau === "info-entite" && (await chercher.inputValue()) === "", JSON.stringify(e));
  e = await echap();
  check("Info entité : le deuxième Échap ferme, sans avertir", e.panneau === null, JSON.stringify(e));
  await ouvrirInfo();
  await page.locator("[data-planche-info-bim-ajout-nom]").first().fill("Essai en cours");
  await chercher.click();
  e = await echap();
  check("Info entité : saisie en cours, Échap depuis la recherche vide prévient", e.panneau === "info-entite" && /n'est pas appliquée/.test(await page.locator("[data-planche-etat]").innerText()), JSON.stringify(e));
  e = await echap();
  check("Info entité : l'Échap suivant ferme", e.panneau === null, JSON.stringify(e));

  // --- Le bouton utilisé disparaît ; le menu par familles passe devant ---------------------------------------------------
  await icone(page, "balises").click();
  await page.evaluate(() => {
    const b = document.createElement("button");
    document.querySelector("[data-planche-panneau=balises]").append(b);
    b.focus();
    b.remove();
  });
  e = await echap();
  check("le bouton utilisé a disparu : Échap ferme encore le panneau", e.panneau === null, JSON.stringify(e));
  await icone(page, "balises").click();
  await page.keyboard.press("Control+Shift+Space");
  await page.locator("[data-planche-deux-temps]").waitFor();
  e = await echap();
  check("menu par familles ouvert : Échap le ferme, le panneau reste", e.panneau === "balises" && (await page.locator("[data-planche-deux-temps]").count()) === 0, JSON.stringify(e));
  e = await echap();
  check("puis Échap ferme le panneau", e.panneau === null, JSON.stringify(e));
  check("ordinateur : aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
  await c.close();
}

// --- Doigt, téléphone et tablette : jamais le clavier de l'écran --------------------------------------------------------
for (const [l, h] of [[390, 844], [924, 1366]]) {
  const { c, page, erreurs } = await ouvrir(l, h, true);
  const fautes = [];
  let n = 0;
  const boutons = page.locator(COLONNE);
  for (let i = 0; i < (await boutons.count()); i++) {
    const b = boutons.nth(i);
    if (!(await b.isVisible()) || (await b.isDisabled())) continue;
    await b.scrollIntoViewIfNeeded();
    await b.tap();
    await pause(page);
    const o = await etat(page);
    if (!o.panneau) continue;
    n++;
    if (o.champ) fautes.push(`${o.panneau} : clavier de l'écran`);
    await page.locator(`[data-planche-panneau="${o.panneau}"] .canevas-fermer`).first().tap();
    await pause(page);
  }
  check(`${l} px au doigt : ${n} panneaux ouverts sans clavier de l'écran`, fautes.length === 0 && n >= 15, `${n} ${fautes.join(" | ")}`);
  check(`${l} px : aucune erreur JavaScript`, erreurs.length === 0, erreurs.join(" | "));
  await c.close();
}
await browser.close();
console.log("Recette des panneaux au clavier : tout est vert.");
