/**
 * Recette « Niveaux d'étage » de la Planche (cas 4 du catalogue des extensions, étape 1 : D4-F5-001, D4-F5-054 ;
 * maquette validée le 27 novembre 2026) :
 * - panneau « Niveaux » dans la colonne de droite ; premier niveau saisi, « Ajouter un niveau » propose l'étage suivant ;
 * - altitude absolue « non évaluée » sans niveau de référence, calculée dès qu'il est saisi ;
 * - « Travailler sur ce niveau » pose le plan de travail à l'altitude du niveau ; un objet créé ensuite lui est rattaché ;
 * - changer l'altitude du niveau déplace ses objets en un seul pas d'annulation, Annuler les remet ;
 * - à 1280 et 390, les repères de niveau de la vue ne se couvrent jamais : écartés avec un trait, dans l'ordre ; de très loin,
 *   le premier, « N niveaux » et le dernier ; toucher « N niveaux » les montre tous, bouger la vue les replie ;
 * - Info entité montre le niveau de l'objet et son altitude ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-niveaux node apps/web/e2e/planche-niveaux.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { deplierInfo } from "./lib-info-entite.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-niveaux";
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
await inscrireDansLaPage(page, `niveaux-${Date.now()}@example.com`, "planche-niveaux-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const panneau = page.locator("[data-planche-niveaux]");
const lignes = panneau.locator("[data-planche-niveau]");

// --- Panneau et premier niveau ---------------------------------------------------------------------------------------
await page.locator("[data-planche-panneau-icone='niveaux']").click();
await panneau.waitFor();
check("panneau Niveaux ouvert depuis la colonne de droite", (await page.evaluate(() => window.fadiPlanche.panneau())) === "niveaux");
check("sans niveau : le panneau le dit", (await panneau.locator("[data-planche-niveaux-vide]").count()) === 1);
await panneau.locator("[data-planche-niveau-champ='nom']").fill("RDC");
await panneau.locator("[data-planche-niveau-champ='altitude']").fill("0");
await panneau.locator("[data-planche-niveau-champ='hauteur']").fill("2,85");
await panneau.locator("[data-planche-commande='ajouter-niveau']").click();
await lignes.first().waitFor();
await panneau.locator("[data-planche-commande='ajouter-niveau']").click();
await page.waitForFunction(() => document.querySelectorAll("[data-planche-niveau]").length === 2);
const noms = await lignes.locator("td:first-child").allTextContents();
check("« Ajouter un niveau » propose l'étage suivant : R+1 au-dessus du RDC", JSON.stringify(noms.map((n) => n.trim())) === JSON.stringify(["R+1", "RDC"]), noms.join(" | "));
const niveaux = Object.values((await modele()).annotations?.niveaux ?? {});
const r1 = niveaux.find((n) => n.nom === "R+1");
check("R+1 enregistré à +2,85 m, hauteur 2,85 m", r1 && Math.abs(r1.altitude - 2.85) < 1e-9 && Math.abs(r1.hauteur - 2.85) < 1e-9, JSON.stringify(niveaux));
check("altitude absolue non évaluée sans niveau de référence", (await lignes.first().locator("[data-planche-niveau-ngf]").getAttribute("data-planche-niveau-ngf")) === "non-evaluee");

// --- Niveau de référence → altitude absolue -----------------------------------------------------------------------------
await panneau.locator("[data-planche-niveaux-reference]").fill("375,20");
await panneau.locator("[data-planche-niveaux-reference]").press("Enter");
await page.waitForFunction(() => document.querySelector("[data-planche-niveau] [data-planche-niveau-ngf]")?.getAttribute("data-planche-niveau-ngf") !== "non-evaluee");
const ngf = await lignes.first().locator("[data-planche-niveau-ngf]").textContent();
check("altitude absolue de R+1 = 375,20 + 2,85", ngf?.trim() === "378,05 m", ngf ?? "");

// --- Niveau de travail : plan de travail et rattachement des objets créés ------------------------------------------
await lignes.first().click();
await panneau.locator("[data-planche-commande='travailler-niveau']").click();
const ctx = await page.evaluate(() => window.fadiPlanche.contexteTravail().contexte);
check("« Travailler sur ce niveau » pose le plan de travail à +2,85 m", ctx.repere && Math.abs(ctx.repere.origine.z - 2.85) < 1e-9 && ctx.plan === "xy", JSON.stringify(ctx.repere?.origine));
check("le niveau de travail est marqué dans la liste", (await panneau.locator("[data-planche-niveau-travail]").count()) === 1);
await page.screenshot({ path: `${OUT}/1-niveaux-travail.png` });

// Rectangle tracé sur le plan de travail, puis groupé : l'objet créé est rattaché au niveau de travail.
const vue = page.locator("[data-planche-vue] canvas");
const boite = await vue.boundingBox();
// Le plan de travail est surélevé : le premier coin est pris au centre de la vue (projeté sur ce plan), la taille tapée.
const cx = boite.x + boite.width / 2;
const cy = boite.y + boite.height / 2;
await page.locator("[data-planche-vue]").focus();
await page.keyboard.press("r");
await page.mouse.move(cx, cy, { steps: 4 });
await page.mouse.click(cx, cy);
await page.mouse.move(cx + 60, cy + 30, { steps: 4 });
await page.keyboard.type("3;2");
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length > 0);
await page.keyboard.press("Space");
await page.keyboard.press("Control+a");
await page.keyboard.press("Control+g");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 1);
let m = await modele();
const occ = Object.values(m.racine.occurrences)[0];
check("l'objet créé sur le niveau de travail lui est rattaché", occ.niveau === r1.id, JSON.stringify({ niveau: occ.niveau }));

// --- Changer l'altitude du niveau : ses objets suivent en un pas ; Annuler les remet -----------------------------
const zAvant = occ.transformation[11];
const pasAvant = await pas();
await lignes.first().click();
await panneau.locator("[data-planche-niveau-champ='altitude']").fill("3,10");
await panneau.locator("[data-planche-niveau-champ='altitude']").press("Enter");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pasAvant);
m = await modele();
const occApres = m.racine.occurrences[occ.id];
check("changer l'altitude du niveau déplace son objet du même écart (+0,25 m), en un pas", Math.abs(occApres.transformation[11] - zAvant - 0.25) < 1e-9 && (await pas()) === pasAvant + 1, `${zAvant} → ${occApres.transformation[11]}`);
const zPlan = async () => (await page.evaluate(() => window.fadiPlanche.contexteTravail().contexte)).repere?.origine.z;
check("le plan de travail suit la nouvelle altitude du niveau de travail (+3,10 m)", Math.abs((await zPlan()) - 3.1) < 1e-9, String(await zPlan()));
await page.screenshot({ path: `${OUT}/2-niveau-modifie.png` });
await page.locator("[data-planche-annuler]").click();
await page.waitForFunction((n) => window.fadiPlanche.pas() === n, pasAvant);
m = await modele();
check("Annuler remet le niveau et son objet", Math.abs(m.racine.occurrences[occ.id].transformation[11] - zAvant) < 1e-9 && Math.abs(m.annotations.niveaux[r1.id].altitude - 2.85) < 1e-9);
await page.waitForFunction(() => Math.abs(window.fadiPlanche.contexteTravail().contexte.repere.origine.z - 2.85) < 1e-9).catch(() => undefined);
check("Annuler ramène aussi le plan de travail à +2,85 m", Math.abs((await zPlan()) - 2.85) < 1e-9, String(await zPlan()));
check("« Supprimer le niveau » : commande avec icône et raccourci (Ctrl+F2)", ((await panneau.locator("[data-planche-commande='supprimer-niveau']").getAttribute("title")) ?? "").includes("Ctrl+F2") && (await panneau.locator("[data-planche-commande='supprimer-niveau'] svg").count()) === 1);

// Tout se lit sans défiler de côté, au bureau comme au téléphone ; le raccourci se lit au survol de l'en-tête.
for (const width of [1440, 390]) {
  await page.setViewportSize({ width, height: 900 });
  const vue = await panneau.evaluate((n, ligne) => {
    const corps = n.closest(".canevas-panneau-corps"), cadre = corps.getBoundingClientRect();
    const hors = [...n.querySelectorAll(ligne)].filter((c) => { const r = c.getBoundingClientRect(); return r.width > 0 && (r.right > cadre.right + 1 || r.left < cadre.left - 1); });
    return { defile: n.scrollWidth - n.clientWidth > 1 || corps.scrollWidth - corps.clientWidth > 1, hors: hors.map((c) => c.textContent) };
  }, ".planche-niveaux-table tbody :is(tr, td, input)");
  check(`${width} : « Niveaux » tient dans le panneau, sans défilement de côté`, !vue.defile && vue.hors.length === 0, JSON.stringify(vue));
  await panneau.locator("[data-planche-niveau]").first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/niveaux-panneau-${width}.png` });
}
await page.setViewportSize({ width: 1440, height: 900 });
const tete = page.locator("[data-planche-panneau] > .canevas-panneau-tete");
check("raccourci : au survol de l'en-tête, absent du titre", Boolean(await tete.getAttribute("title")) && (await tete.locator("[data-planche-panneau-raccourci]").count()) === 0);

// --- Info entité : niveau et altitude de l'objet ---------------------------------------------------------------------
await page.locator("[data-planche-vue]").focus();
await page.keyboard.press("Control+a");
await page.waitForFunction((id) => JSON.stringify(window.fadiPlanche.selection()).includes(id), occ.id);
await page.locator("[data-planche-panneau-icone='info-entite']").click();
await deplierInfo(page, "niveau");
const info = page.locator("[data-planche-info-niveau]");
await info.waitFor();
check("Info entité : l'objet porte R+1", (await info.inputValue()) === r1.id);
const altitudeInfo = await page.locator("[data-planche-info-niveau-altitude]").textContent();
check("Info entité : altitude du niveau et altitude absolue", altitudeInfo?.trim() === "+2,85 m · 378,05 m (système non évalué)", altitudeInfo ?? "");
await page.screenshot({ path: `${OUT}/3-info-entite.png` });

// --- Repères de niveau dans la vue : jamais l'un sur l'autre ------------------------------------------------------------
async function reperes(largeur) {
  const doigt = largeur < 760;
  const c = await browser.newContext({ viewport: { width: largeur, height: 844 }, deviceScaleFactor: 1, locale: "fr-CH", hasTouch: doigt, isMobile: doigt });
  const p = await c.newPage();
  p.setDefaultTimeout(30000);
  p.on("pageerror", (e) => erreurs.push(`${largeur} : ${e.message}`));
  // Compte neuf : la même Planche ouverte deux fois ouvrirait le dialogue de conflit.
  await inscrireDansLaPage(p, `reperes-${largeur}-${Date.now()}@example.com`, "planche-niveaux-ci-123", BASE);
  await p.waitForURL(/\/(accueil|projets)$/);
  await p.goto(`${BASE}/sandbox`);
  await p.waitForFunction(() => !!window.fadiPlanche && document.querySelector("[data-planche-brouillon]")?.getAttribute("data-sauvegarde") !== "chargement");
  await p.locator("[data-planche-panneau-icone='niveaux']").click();
  const pan = p.locator("[data-planche-niveaux]");
  await pan.waitFor();
  for (const [champ, valeur] of [["nom", "RDC"], ["altitude", "0"], ["hauteur", "2,85"]]) await pan.locator(`[data-planche-niveau-champ='${champ}']`).fill(valeur);
  for (let n = 0; n < 6; n++) {
    await pan.locator("[data-planche-commande='ajouter-niveau']").click();
    await p.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().annotations?.niveaux ?? {}).length === k, n + 1);
  }
  await p.locator("section.planche-panneau .canevas-fermer").first().click();
  const toile = p.locator("[data-planche-vue] canvas");
  const b = await toile.boundingBox();
  /** Recule la vue de `crans`, puis attend que la pile soit choisie, geste fini. */
  const reculer = async (crans) => {
    for (let k = 0; k < crans; k++) await toile.dispatchEvent("wheel", { deltaY: 240, clientX: b.x + b.width / 2, clientY: b.y + b.height / 2, bubbles: true, cancelable: true });
    await p.waitForFunction(() => document.querySelector(".planche-etiquettes")?.dataset.planchePileNiveaux === undefined).catch(() => undefined);
    await p.locator("[data-planche-pile-niveaux]").waitFor({ state: "attached" });
  };
  const lire = () => p.evaluate(() => {
    const boites = [...document.querySelectorAll(".planche-etiquette-niveau, .planche-niveaux-pile")].filter((e) => e.getClientRects().length > 0 && getComputedStyle(e).opacity !== "0")
      .map((e) => { const r = e.getBoundingClientRect(); return { texte: e.textContent, haut: r.top, bas: r.bottom, x: r.left + r.width / 2, y: r.top + r.height / 2, bouton: e.tagName === "BUTTON" }; }).sort((u, v) => u.haut - v.haut);
    return {
      textes: boites.map((x) => x.texte),
      separes: boites.every((x, i) => i === 0 || x.haut >= boites[i - 1].bas),
      traits: (document.querySelector(".planche-niveaux-traits path").getAttribute("d").match(/M/g) ?? []).length,
      clicDessous: boites.filter((x) => !x.bouton).every((x) => !document.elementFromPoint(x.x, x.y)?.closest(".planche-etiquettes, .planche-niveaux-pile")),
      pile: document.querySelector(".planche-etiquettes").dataset.planchePileNiveaux,
    };
  });
  const tous = ["R+5  +14,25", "R+4  +11,40", "R+3  +8,55", "R+2  +5,70", "R+1  +2,85", "RDC  ±0,00"];
  let serres = null;
  for (let k = 0; k < 14 && !serres; k++) {
    await reculer(1);
    const e = await lire();
    if (!e.separes) check(`${largeur} : repères séparés en reculant`, false, JSON.stringify(e));
    if (e.traits === 6) serres = e;
  }
  check(`${largeur} : repères écartés, dans l'ordre, mêmes valeurs, un trait chacun`, serres !== null && serres.separes && JSON.stringify(serres.textes) === JSON.stringify(tous), JSON.stringify(serres));
  check(`${largeur} : un repère ne prend aucun clic`, serres?.clicDessous === true);
  await p.screenshot({ path: `${OUT}/4-reperes-ecartes-${largeur}.png` });
  let loin = await lire();
  for (let k = 0; k < 20 && !loin.pile?.includes("replie"); k++) {
    await reculer(1);
    loin = await lire();
  }
  check(`${largeur} : de très loin, le premier, « 4 niveaux », le dernier`, loin.separes && JSON.stringify(loin.textes) === JSON.stringify([tous[0], "4 niveaux", tous[5]]), JSON.stringify(loin));
  const bouton = p.getByRole("button", { name: "4 niveaux entre R+5 et RDC : montrer" });
  if (doigt) {
    const zone = await bouton.evaluate((e) => { const r = e.getBoundingClientRect(); const x = r.left + r.width / 2; return [r.top + r.height / 2 - 20, r.top + r.height / 2 + 20].every((y) => document.elementFromPoint(x, y) === e); });
    check(`${largeur} : « 4 niveaux » a 44 px de zone au toucher`, zone);
    check(`${largeur} : « 4 niveaux », aucun voile du navigateur au toucher`, (await bouton.evaluate((e) => getComputedStyle(e).webkitTapHighlightColor)) === "rgba(0, 0, 0, 0)");
    await bouton.tap();
  } else {
    await bouton.focus();
    await p.keyboard.press("Enter");
  }
  const ouverte = await p.waitForFunction(() => document.querySelector(".planche-niveaux-pile")?.getAttribute("aria-expanded") === "true").then(lire);
  check(`${largeur} : « 4 niveaux » choisi, les six repères se lisent`, ouverte.separes && JSON.stringify(ouverte.textes.slice(0, 6)) === JSON.stringify(tous), JSON.stringify(ouverte));
  await p.screenshot({ path: `${OUT}/5-reperes-ouverts-${largeur}.png` });
  if (!doigt) {
    await p.keyboard.press("Escape");
    check(`${largeur} : Échap replie la pile, le bouton garde le focus`, await bouton.evaluate((e) => e === document.activeElement && e.getAttribute("aria-expanded") === "false"));
    await p.keyboard.press("Enter");
  }
  await reculer(1);
  check(`${largeur} : bouger la vue replie la pile`, (await lire()).textes.length === 3);
  await c.close();
}
await reperes(1280);
await reperes(390);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette des niveaux d'étage : tous les contrôles passent.");
