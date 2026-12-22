/**
 * Recette « Matière d'une couche de mur » de la Planche (famille F12, lot 1d ; maquettes `f12-lot1d-*.png`, validées le
 * 6.12.2026) :
 * - deux matières de la Planche ; un mur à trois couches et son type (« Depuis le mur sélectionné ») ;
 * - Types de murs : colonne Matière (« Aucune » et les seules matières de la Planche), « était », alerte ;
 *   « Appliquer aux 2 murs » : les murs du type sont reconstruits en un pas, le groupe de chaque couche porte sa matière ;
 * - Info entité : la matière de chaque couche ;
 * - Matériaux : l'emploi compte la couche ; supprimer avec report : la couche suit, les murs restent conformes, un pas ;
 * - relecture par le serveur, téléphone (rien ne dépasse du panneau), aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-couches-matieres node apps/web/e2e/planche-couches-matieres.mjs
 */
import { mkdirSync } from "node:fs";
import { deplierInfo } from "./lib-info-entite.mjs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-couches-matieres";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
const page = await context.newPage();
page.on("filechooser", () => {}); // règle 11 c : aucun sélecteur natif ne reste ouvert
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
try {
  await inscrireDansLaPage(page, `couches-matieres-${Date.now()}@example.com`, "planche-couches-matieres-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.waitForTimeout(800);

  const modele = () => page.evaluate(() => window.fadiPlanche.modele());
  const pas = () => page.evaluate(() => window.fadiPlanche.pas());
  const murs = async () => Object.values((await modele()).annotations?.murs ?? {});
  const vue = page.locator("[data-planche-vue]");
  const boite = await page.locator("[data-planche-vue] canvas").boundingBox();
  const porte = async (porteTouche, lettre, commande) => {
    await vue.focus();
    await page.keyboard.press("Control+Shift+Space");
    await page.keyboard.press(porteTouche);
    await page.locator(`[data-planche-deux-temps-commande='${commande}']`).waitFor();
    await page.keyboard.press(lettre);
    await page.waitForTimeout(200);
  };
  /** Matière du groupe de chaque couche d'un mur (dans l'ordre des couches). */
  const matieresDesCouches = (occ) => page.evaluate((o) => {
    const m = window.fadiPlanche.modele();
    const def = m.definitions[m.racine.occurrences[o].definition];
    return Object.values(def.contenu.occurrences).map((x) => x.materiau ?? null);
  }, occ);
  const tracer = async (x, y) => {
    const n = (await murs()).length;
    await vue.focus();
    await page.mouse.move(x, y, { steps: 4 });
    await page.mouse.click(x, y);
    await page.mouse.move(x + 140, y, { steps: 6 });
    await page.keyboard.press("ArrowRight");
    await page.keyboard.type("4");
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await page.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === k + 1, n);
    return (await murs())[n];
  };

  // --- Deux matières de la Planche ---------------------------------------------------------------------------------------
  await porte("Shift+M", "m", "materiaux");
  const mat = page.locator("[data-planche-panneau='materiaux']");
  await mat.waitFor();
  for (const [nom, couleur] of [["Brique rouge", "#a5532f"], ["Laine minérale", "#f1d77a"], ["Laine de bois", "#c9b48a"]]) {
    await mat.locator("[data-planche-materiau-nom]").fill(nom);
    await mat.locator("[data-planche-materiau-couleur]").fill(couleur);
    await mat.locator("[data-planche-materiau-creer]").click();
    await page.waitForFunction((n) => Object.values(window.fadiPlanche.modele().annotations?.materiaux ?? {}).some((x) => x.nom === n), nom);
  }
  const idDe = async (nom) => Object.values((await modele()).annotations.materiaux).find((x) => x.nom === nom).id;
  const brique = await idDe("Brique rouge");
  const laine = await idDe("Laine minérale");
  const bois = await idDe("Laine de bois");
  await page.keyboard.press("Escape");

  // --- Deux murs à trois couches et leur type ----------------------------------------------------------------------------
  await vue.focus();
  await page.keyboard.press("Control+Shift+M");
  const barre = page.locator("[data-planche-mur-barre]");
  await barre.waitFor();
  await barre.locator("[data-planche-mur-champ='couches']").fill("Parement 0,105 ; Isolant 0,12 ; Doublage 0,013");
  const w1 = await tracer(boite.x + boite.width * 0.12, boite.y + boite.height * 0.45);
  await page.keyboard.press("Escape");
  await porte("Shift+B", "y", "types-murs");
  const pan = page.locator("[data-planche-panneau='types-murs']");
  await pan.waitFor();
  await page.evaluate((id) => window.fadiPlanche.choisir([id]), w1.occurrence);
  await page.waitForFunction(() => !document.querySelector("[data-planche-types-murs-action='depuis-mur']")?.disabled);
  await pan.locator("[data-planche-types-murs-action='depuis-mur']").click();
  await pan.locator("[data-planche-types-murs-champ='nom']").fill("Mur ext. 238");
  await pan.locator("[data-planche-types-murs-action='appliquer']").click();
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.typesMurs ?? {}).length === 1);
  const [type] = Object.values((await modele()).annotations.typesMurs);
  await page.evaluate(() => window.fadiPlanche.choisir([]));
  await vue.focus();
  await page.keyboard.press("Control+Shift+M");
  await barre.waitFor();
  await barre.locator("[data-planche-mur-champ='type']").selectOption(type.id);
  await tracer(boite.x + boite.width * 0.12, boite.y + boite.height * 0.7);
  await page.keyboard.press("Escape");
  await page.waitForFunction((id) => document.querySelector(`[data-planche-type-mur='${id}'] [data-planche-type-mur-murs]`)?.getAttribute("data-planche-type-mur-murs") === "2", type.id);

  // --- 1. Colonne Matière -------------------------------------------------------------------------------------------------
  await pan.locator(`[data-planche-type-mur='${type.id}']`).click();
  const choix = pan.locator("[data-planche-types-murs-couche-matiere='1']");
  const options = await choix.locator("option").allTextContents();
  check("colonne Matière : « Aucune » puis les seules matières de la Planche, par nom", JSON.stringify(options) === JSON.stringify(["Aucune", "Brique rouge", "Laine de bois", "Laine minérale"]) && (await choix.inputValue()) === "", JSON.stringify(options));
  await choix.selectOption(brique);
  await pan.locator("[data-planche-types-murs-couche-matiere='2']").selectOption(laine);
  check(
    "matière changée : « était aucune », alerte 2 murs, « Appliquer aux 2 murs »",
    ((await pan.locator("[data-planche-types-murs-matiere-etait='1']").textContent()) ?? "").includes("était aucune") && (await pan.locator("[data-planche-types-murs-alerte]").getAttribute("data-planche-types-murs-alerte")) === "2" && ((await pan.locator("[data-planche-types-murs-action='appliquer']").textContent()) ?? "").includes("2 murs"),
  );
  await pan.screenshot({ path: `${OUT}/1-types-murs-matieres.png` });
  const deborde = (loc) => loc.evaluate((n) => {
    const bord = Math.min(n.getBoundingClientRect().right, window.innerWidth);
    return [...n.querySelectorAll("button, input, select, span, small, p")].filter((e) => e.getBoundingClientRect().width > 0).some((e) => e.getBoundingClientRect().right > bord + 1);
  });
  check("grand écran : rien ne dépasse du panneau", !(await deborde(pan)));
  const pas0 = await pas();
  await pan.locator("[data-planche-types-murs-action='appliquer']").click();
  await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.murs).every((w) => w.couches?.[1]?.materiau));
  const m1 = await modele();
  const ms = Object.values(m1.annotations.murs);
  const couches = await Promise.all(ms.map((w) => matieresDesCouches(w.occurrence)));
  check(
    "Appliquer : type et deux murs reconstruits en un pas ; le groupe de chaque couche porte sa matière",
    (await pas()) === pas0 + 1 && JSON.stringify(m1.annotations.typesMurs[type.id].couches.map((c) => c.materiau ?? null)) === JSON.stringify([brique, laine, null]) && couches.every((c) => JSON.stringify(c) === JSON.stringify([brique, laine, null])),
    JSON.stringify(couches),
  );
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/2-vue-murs.png` });

  // --- 2. Info entité ---------------------------------------------------------------------------------------------------
  await vue.focus();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Space");
  await page.locator("[data-planche-panneau-icone='info-entite']").click();
  await page.evaluate((id) => window.fadiPlanche.choisir([id]), ms[0].occurrence);
  await deplierInfo(page, "mur");
  const info = page.locator("[data-planche-info-mur-couche-matiere]");
  const visible = await info.first().waitFor({ timeout: 4000 }).then(() => true, () => false);
  if (visible) {
    const v = await info.evaluateAll((l) => l.map((x) => [x.getAttribute("data-planche-info-mur-couche-matiere"), x.textContent.trim()]));
    check("Info entité : la matière de chaque couche", JSON.stringify(v.map((x) => x[0])) === JSON.stringify([brique, laine, ""]) && v[0][1].includes("Brique rouge") && v[2][1].includes("Aucune"), JSON.stringify(v));
    check("Info entité : le mur est intact", (await page.locator("[data-planche-info-mur]").getAttribute("data-planche-info-mur")) === "intact");
  } else check("Info entité : la matière de chaque couche", false, "panneau Info entité introuvable");
  await page.evaluate(() => window.fadiPlanche.choisir([]));

  // --- 3. Matériaux : emploi et suppression avec report ---------------------------------------------------------------
  await porte("Shift+M", "m", "materiaux");
  await mat.waitFor();
  check("emploi : la couche de type est comptée", ((await mat.locator(`[data-planche-materiau-emploi='${laine}']`).textContent()) ?? "").includes("1 couche de type de mur"), await mat.locator(`[data-planche-materiau-emploi='${laine}']`).textContent());
  await mat.locator(`[data-planche-materiau-menu='${laine}']`).click();
  await mat.locator("[data-planche-materiau-action='supprimer']").click();
  await mat.locator("[data-planche-matieres-report]").selectOption(bois);
  await mat.screenshot({ path: `${OUT}/3-supprimer-report.png` });
  const pas1 = await pas();
  await mat.locator("[data-planche-matieres-confirmer-suppression]").click();
  await page.waitForFunction((id) => !window.fadiPlanche.modele().annotations.materiaux[id], laine);
  const m2 = await modele();
  const ms2 = Object.values(m2.annotations.murs);
  const couches2 = await Promise.all(ms2.map((w) => matieresDesCouches(w.occurrence)));
  const conformes = ms2.every((w) => JSON.stringify(w.couches) === JSON.stringify(m2.annotations.typesMurs[type.id].couches));
  check(
    "supprimer avec report : la couche du type et des murs passe à « Laine de bois », un pas, murs conformes",
    (await pas()) === pas1 + 1 && m2.annotations.typesMurs[type.id].couches[1].materiau === bois && couches2.every((c) => c[1] === bois) && conformes,
    JSON.stringify(couches2),
  );

  // Le serveur relit le dessin et l'accepte.
  await page.waitForTimeout(2500);
  check("le serveur accepte le dessin : aucun refus de relecture", (await page.locator("[data-planche-serveur-refus]").count()) === 0);

  // --- 4. Téléphone ---------------------------------------------------------------------------------------------------
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await porte("Shift+B", "y", "types-murs");
  await pan.waitFor();
  await pan.locator(`[data-planche-type-mur='${type.id}']`).click();
  await pan.locator("[data-planche-types-murs-couche-matiere='1']").scrollIntoViewIfNeeded();
  check("téléphone : rien ne dépasse du panneau Types de murs", !(await deborde(pan)));
  await page.screenshot({ path: `${OUT}/4-telephone.png` });

  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
} finally {
  await browser.close();
}
if (echecs) {
  console.error(`${echecs} contrôle(s) en échec.`);
  process.exit(1);
}
console.log("Recette matière des couches : tout est vert.");
