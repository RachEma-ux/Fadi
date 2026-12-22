/**
 * Extension F18, M1 : édition directe du graphe d'un schéma. Bureau : choisir un lien et Suppr, Ctrl+Z, glisser d'une
 * sortie à une entrée (entrées compatibles allumées), refus « type » et « boucle » avec leur motif, relâcher dans le vide,
 * clavier (Entrée, flèches, Échap), Cadrer. Téléphone 390 px : deux touchers, zone de 44 px, Délier, fiche pliée.
 * Rien ne part dans la Planche avant « Appliquer le schéma ».
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const out = process.env.OUT ?? "atelier-captures/planche-schema-graphe-edition";
const fixture = JSON.parse(readFileSync(new URL("./fixtures/planche-ajuster-dynamique.json", import.meta.url), "utf8"));
const id = "recette-schema-graphe-edition";
mkdirSync(out, { recursive: true });

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  const ctx = await navigateur.newContext({ viewport: { width: 1440, height: 960 }, locale: "fr-CH", hasTouch: true });
  const p = await ctx.newPage(), erreurs = [];
  p.on("pageerror", (x) => erreurs.push(x.message));
  await inscrireDansLaPage(p, `schema-graphe-${Date.now()}@example.com`, randomBytes(18).toString("hex") + "A9!", base);
  await p.waitForURL(/\/(accueil|projets)$/);
  const r = await ctx.request.put(`${base}/sandbox/planches/${id}`, { data: { nom: "Graphe éditable", modele: fixture.modele, versionBase: 0, operations: [] } });
  assert(r.ok(), `${r.status()} ${await r.text()}`);
  await p.goto(`${base}/sandbox`);
  await p.waitForFunction(() => !!window.fadiPlanche);
  await p.locator("[data-planche-menu-ouvrir]").click();
  await p.locator("[data-planche-menu-item='ouvrir']").click();
  await p.locator(`[data-planche-ouvrir-compte='${id}']`).or(p.locator(`[data-planche-ouvrir='${id}']`)).first().click();
  await p.waitForFunction((x) => !!window.fadiPlanche?.modele().racine.occurrences[x], fixture.source);
  await p.locator("[data-planche-menu-ouvrir]").click();
  await p.locator('[data-planche-menu-item="extensions"]').click();
  await p.locator('[data-planche-extension-interrupteur="scripts"]').click();
  await p.keyboard.press("Escape");
  await p.keyboard.press("Escape");
  if (!(await p.locator("[data-planche-schema-onglet]").isVisible())) await p.locator('[data-planche-panneau-icone="scripts"]').click();
  if (!(await p.locator("[data-planche-schemas]").isVisible())) await p.locator("[data-planche-schema-onglet]").click();
  const panneau = p.locator("[data-planche-schemas]");
  await panneau.waitFor();
  const avant = await p.evaluate(() => JSON.stringify(window.fadiPlanche.modele()));
  await panneau.locator("[data-planche-schema-exemple]").click();
  const graphe = panneau.locator("[data-planche-schema-graphe]");
  const lien = (cle) => graphe.locator(`[data-planche-schema-lien="${cle}"]`);
  const centre = async (loc) => {
    const b = await loc.boundingBox();
    assert(b, "élément sans boîte");
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  const sortie = (n) => centre(graphe.locator(`[data-planche-schema-sortie="${n}"] circle`));
  const entree = (cle) => centre(graphe.locator(`[data-planche-schema-entree="${cle}"] circle`));
  /** Point au milieu du trait d'un lien, à l'écran. */
  const milieuLien = (cle) => lien(cle).evaluate((d) => {
    const q = d.getPointAtLength(d.getTotalLength() / 2).matrixTransform(d.getScreenCTM());
    return { x: q.x, y: q.y };
  });
  const glisser = async (de, vers) => {
    await p.mouse.move(de.x, de.y);
    await p.mouse.down();
    await p.mouse.move((de.x + vers.x) / 2, (de.y + vers.y) / 2, { steps: 6 });
    await p.mouse.move(vers.x, vers.y, { steps: 6 });
  };
  await lien("boite:mesure.2").waitFor();

  // Délier : un clic choisit le lien (trait épaissi), Suppr le retire ; le port redevient « à relier ».
  const m = await milieuLien("boite:mesure.2");
  await p.mouse.click(m.x, m.y);
  await graphe.locator('[data-planche-schema-lien="boite:mesure.2"][data-choisi]').waitFor();
  await p.keyboard.press("Delete");
  await lien("boite:mesure.2").waitFor({ state: "detached" });
  await panneau.locator('[data-planche-schema-erreur="forme"]').waitFor();
  assert(await panneau.locator("[data-planche-schema-appliquer]").isDisabled());
  // Ctrl+Z : le lien revient (un pas d'annulation du brouillon).
  await p.keyboard.press("Control+z");
  await lien("boite:mesure.2").waitFor();

  // Glisser de la sortie « largeur » à l'entrée déjà reliée : les entrées compatibles s'allument, le lien est remplacé.
  await glisser(await sortie("largeur"), await entree("boite:mesure.2"));
  await graphe.locator("[data-planche-schema-lien-provisoire]").waitFor();
  assert.equal(await graphe.locator('[data-planche-schema-entree="boite:mesure.2"]').getAttribute("data-compatible"), "true");
  await p.screenshot({ path: `${out}/bureau-glisser.png` });
  await p.mouse.up();
  assert.equal(await lien("boite:mesure.2").getAttribute("data-planche-schema-lien-source"), "largeur");
  assert.equal(await graphe.locator("[data-planche-schema-lien-provisoire]").count(), 0);

  // Relâcher dans le vide annule.
  const s0 = await sortie("hauteur");
  await glisser(s0, { x: s0.x + 40, y: s0.y + 400 });
  await p.mouse.up();
  assert.equal(await panneau.locator("[data-planche-schema-lien-en-cours]").count(), 0);
  assert.equal(await lien("boite:mesure.2").getAttribute("data-planche-schema-lien-source"), "largeur");

  // Deux calculs ajoutés (grand écran) : refus « type » (géométrie dans un calcul) et « boucle », motif sous le graphe.
  const famille = panneau.getByRole("combobox", { name: "Fonction native", exact: true });
  await famille.selectOption("calcul");
  await panneau.locator("[data-planche-schema-ajouter]").click();
  await panneau.locator("[data-planche-schema-ajouter]").click();
  await graphe.locator('[data-planche-schema-noeud="n-2"]').waitFor();
  await glisser(await sortie("boite"), await entree("n-1:a"));
  assert.equal(await graphe.locator('[data-planche-schema-entree="n-1:a"]').getAttribute("data-compatible"), "false");
  await p.mouse.up();
  await panneau.locator('[data-planche-schema-motif-lien="type"]').waitFor();
  assert.equal(await lien("n-1:a").count(), 0);
  await glisser(await sortie("largeur"), await entree("n-1:a"));
  await p.mouse.up();
  await lien("n-1:a").waitFor();
  await glisser(await sortie("n-1"), await entree("n-2:a"));
  await p.mouse.up();
  await lien("n-2:a").waitFor();
  // Quatre colonnes ne tiennent pas dans le panneau : « Cadrer » les montre toutes avant de glisser de la dernière à la troisième.
  await panneau.locator("[data-planche-schema-cadrer]").click();
  await glisser(await sortie("n-2"), await entree("n-1:b"));
  await p.mouse.up();
  await panneau.locator("[data-planche-schema-cadrer]").click();
  await panneau.locator('[data-planche-schema-motif-lien="cycle"]').filter({ hasText: "Ces connexions forment une boucle." }).waitFor();
  assert.equal(await lien("n-1:b").count(), 0);

  // Clavier : Entrée sur la sortie du nœud actif commence un lien, les flèches visent une entrée compatible, Échap annule.
  await graphe.locator('[data-planche-schema-noeud="hauteur"]').click();
  await graphe.locator('[data-planche-schema-sortie="hauteur"]').focus();
  await p.keyboard.press("Enter");
  await panneau.locator('[data-planche-schema-lien-en-cours="hauteur"]').waitFor();
  await p.keyboard.press("ArrowDown");
  await graphe.locator("[data-vise]").waitFor();
  await p.keyboard.press("Escape");
  await panneau.locator("[data-planche-schema-lien-en-cours]").waitFor({ state: "detached" });

  // Suppr et une lettre après un bouton du panneau restent au panneau : l'objet choisi et l'outil de la Planche ne changent pas.
  const planche = () => p.evaluate(() => [window.fadiPlanche.outil(), Object.keys(window.fadiPlanche.modele().racine.occurrences).length].join());
  await p.locator("[data-planche-vue]").focus();
  await p.keyboard.press("Control+a");
  await panneau.locator("[data-planche-schema-ajouter]").click();
  const pose = await planche();
  for (const touche of ["Delete", "r"]) await p.keyboard.press(touche);
  assert.equal(await planche(), pose, "touches après « Ajouter un nœud »");
  await panneau.locator("[data-planche-schema-retirer]").click();
  for (const touche of ["Delete", "r"]) await p.keyboard.press(touche);
  assert.equal(await planche(), pose, "touches après « Retirer »");

  // Cadrer : le graphe tient dans la largeur du panneau.
  await panneau.locator("[data-planche-schema-cadrer]").click();
  assert(await graphe.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), "graphe cadré plus large que le panneau");
  await panneau.locator("[data-planche-schema-cadrer]").click();
  // Rien n'est parti dans la Planche avant « Appliquer le schéma ».
  assert.equal(await p.evaluate(() => JSON.stringify(window.fadiPlanche.modele())), avant);
  await p.screenshot({ path: `${out}/bureau.png` });

  // Téléphone, 390 px : deux touchers (sortie puis entrée), zone de 44 px autour du port, Délier, fiche pliée.
  await p.setViewportSize({ width: 390, height: 844 });
  await panneau.locator("[data-planche-schema-aide-toucher]").waitFor();
  assert.equal(await panneau.getByRole("button", { name: "Ajouter un nœud", exact: true }).count(), 0);
  assert.equal(await panneau.locator("[data-planche-schema-fiche]").getAttribute("open"), null, "fiche pliée par défaut");
  await graphe.locator('[data-planche-schema-sortie="profondeur"]').scrollIntoViewIfNeeded();
  const sp = await sortie("profondeur");
  await p.touchscreen.tap(sp.x, sp.y);
  await panneau.locator('[data-planche-schema-lien-en-cours="profondeur"]').waitFor();
  await p.screenshot({ path: `${out}/telephone-lien-en-cours.png` });
  const ep = await entree("boite:mesure.2");
  // Toucher à 18 px du point dessiné : dans la zone de 44 px.
  await p.touchscreen.tap(ep.x - 12, ep.y + 13);
  await p.waitForFunction(() => document.querySelector('[data-planche-schema-lien="boite:mesure.2"]')?.getAttribute("data-planche-schema-lien-source") === "profondeur");
  const ml = await milieuLien("boite:mesure.2");
  await p.touchscreen.tap(ml.x, ml.y);
  await graphe.locator('[data-planche-schema-lien="boite:mesure.2"][data-choisi]').waitFor();
  const delier = panneau.locator("[data-planche-schema-delier]");
  const h = await delier.evaluate((b) => b.getBoundingClientRect().height);
  assert(h >= 44, `bouton Délier de ${h} px`);
  await delier.tap();
  await lien("boite:mesure.2").waitFor({ state: "detached" });
  assert(await panneau.evaluate((e) => e.scrollWidth <= e.clientWidth + 2), "Le panneau déborde sur téléphone");
  await p.screenshot({ path: `${out}/telephone.png` });
  assert.equal(await p.evaluate(() => JSON.stringify(window.fadiPlanche.modele())), avant);
  assert.deepEqual(erreurs, []);
  console.log("M1 : graphe éditable — Suppr, Ctrl+Z, glisser, refus type et boucle, vide, clavier, Cadrer, deux touchers et Délier à 390 px.");
} finally {
  await navigateur.close();
}
