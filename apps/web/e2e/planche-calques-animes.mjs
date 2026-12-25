/**
 * Recette « calques animés » de la Scène de présentation (cas 4, C2), sur l'API réelle et la vraie Planche.
 *
 * Une maison de deux niveaux et un toit posés l'un sur l'autre, trois balises, un plan de vol accepté. Dans un plan, l'étage monte de 3 m et la
 * toiture est cachée. « Lire ce plan » joue le mouvement ; l'appareil qui réduit les animations montre la fin sans
 * mouvement. Balise non montrée : champs inactifs. Le dessin ne change pas.
 *
 *   BASE_URL=http://localhost:3001 API_LOG=api.log NODE_OPTIONS=--import=tsx node apps/web/e2e/planche-calques-animes.mjs
 *   QUATRE_VUES=1 : 390 et 1280 px, en français et en anglais.
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { accepterPlanDeVol, ajouterRectangle, baliserOccurrences, boiteOccurrence, deplacer, grouper, modeleVide, modifierAnnotations, pousserTirer, v3 } from "@parcours/sandbox-planche-model";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT ?? "atelier-captures/planche-calques-animes";
mkdirSync(OUT, { recursive: true });
const TEXTES = {
  fr: { aucun: "Aucun calque animé", resume: "2 calques sur 1 plan", vide: /Aucun objet au premier niveau/, regle: /c’est la balise du groupe qui compte/ },
  en: { aucun: "No animated layer", resume: "2 layers over 1 shot", vide: /No top-level object/, regle: /the group’s tag counts/ },
};

function maison() {
  let m = modeleVide();
  const faces = (x) => Object.keys(x.racine.faces);
  for (const [balise, nom, z, h] of [["b-rez", "Rez", 0, 3], ["b-etage", "Étage", 3, 3], ["b-toiture", "Toiture", 6, 0.4]]) {
    const r = ajouterRectangle(m, v3(0, 0, z + 20), v3(8, 0, 0), v3(0, 6, 0)).modele;
    const s = pousserTirer(r, faces(r).find((f) => !m.racine.faces[f]), h).modele;
    const g = grouper(s, faces(s).filter((f) => !m.racine.faces[f]));
    const pose = deplacer(g.modele, [g.occurrence], v3(0, 0, z - boiteOccurrence(g.modele, g.occurrence).min.z)).modele;
    const avec = modifierAnnotations(pose, (a) => { a.balises[balise] = { id: balise, nom, couleur: "#888888", visible: true }; }).modele;
    m = baliserOccurrences(avec, [g.occurrence], balise).modele;
  }
  m = modifierAnnotations(m, (a) => { a.balises["b-vide"] = { id: "b-vide", nom: "Mobilier", couleur: "#888888", visible: true }; }).modele;
  const plan = (nature, x, y, z) => ({ nature, position: v3(x, y, z), cible: v3(4, 3, 4), duree: 4 });
  return accepterPlanDeVol(m, { plans: [plan("arrivee", 26, -18, 14), plan("entree", 24, -16, 16), plan("ensemble", -16, -18, 18)], champDeVision: 45 });
}

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ["--enable-unsafe-swiftshader"] });
try {
  for (const [largeur, langue] of [[1280, "fr"], [390, "en"], ...(process.env.QUATRE_VUES ? [[1280, "en"], [390, "fr"]] : [])]) {
    const dit = TEXTES[langue], suffixe = `${largeur}-${langue}`, T = `${Date.now()}-${suffixe}`, cle = `calques-${T}`;
    const contexte = await navigateur.newContext({ serviceWorkers: "block", viewport: { width: largeur, height: 900 }, deviceScaleFactor: 2 });
    await contexte.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
    const r = await inscrireAvecContexte(contexte.request, BASE, { email: `calques-${T}@example.test`, password: `${crypto.randomUUID()}-Aa1`, displayName: "Essai" });
    assert.equal(r.status, 201, JSON.stringify(r));
    const pose = await contexte.request.put(`${BASE}/sandbox/planches/${cle}`, { headers: { origin: BASE }, data: { nom: "Maison d'essai", modele: maison(), versionBase: 0, operations: [] } });
    assert.ok(pose.ok(), await pose.text());

    const page = await contexte.newPage(), erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.goto(`${BASE}/sandbox?planche=${cle}`);
    await page.waitForFunction(() => (window.fadiPlanche?.modele().annotations?.planDeVol?.plans.length ?? 0) === 3);
    const declares = () => page.evaluate(() => window.fadiPlanche.modele().annotations?.presentation?.calques ?? null);
    const altitudes = () => page.evaluate(() => Object.values(window.fadiPlanche.modele().racine.occurrences).map((o) => o.transformation[11]).join());
    const avant = await altitudes();
    const ouvrir = async () => {
      await page.locator("[data-planche-vue]").focus();
      for (const touche of ["Control+Shift+Space", "Shift+M", "g"]) await page.keyboard.press(touche);
      await page.locator("[data-planche-scene-presentation]").waitFor();
    };
    await ouvrir();
    const section = page.locator("[data-section-pliable='calques-animes']"), resume = section.locator("> summary .planche-section-resume");
    // Repliée au départ, avec son résumé.
    assert.equal(await section.getAttribute("open"), null);
    assert.equal((await resume.innerText()).trim(), dit.aucun);
    await section.locator("> summary").click();
    assert.match(await section.locator("[data-planche-calques-regle]").innerText(), dit.regle);
    await section.locator("[data-planche-calques-plan]").selectOption("entree");
    const calque = (nom) => section.locator(`[data-planche-calque='${nom}']`);
    for (const nom of ["Étage", "Toiture", "Mobilier"]) {
      await section.locator("[data-planche-calques-balise]").selectOption({ label: nom });
      await section.locator("[data-planche-calques-ajouter]").click();
      await calque(nom).waitFor();
    }
    // Une balise que rien ne porte le dit ; on la retire.
    assert.match(await calque("Mobilier").innerText(), dit.vide);
    await calque("Mobilier").locator("button").click();
    await calque("Mobilier").waitFor({ state: "detached" });
    const champs = (nom) => calque(nom).locator("input:not([type=checkbox])");
    await champs("Étage").nth(1).fill("vingt");
    await champs("Étage").nth(1).press("Enter");
    await calque("Étage").locator("[role=alert]").waitFor();
    await champs("Étage").nth(1).fill("3");
    await champs("Étage").nth(1).press("Enter");
    await calque("Toiture").locator("[type=checkbox]").uncheck();
    // Non montrée : les deux décalages sont inactifs.
    for (const i of [0, 1]) assert.ok(await champs("Toiture").nth(i).isDisabled());
    assert.ok(await champs("Étage").nth(1).isEnabled());
    await page.waitForFunction((s) => document.querySelector("[data-section-pliable='calques-animes'] > summary .planche-section-resume").innerText.trim() === s, dit.resume);
    assert.deepEqual(await declares(), { entree: [{ balise: "b-etage", montree: true, debut: 0, fin: 3 }, { balise: "b-toiture", montree: false, debut: 0, fin: 0 }] });
    const debord = await page.evaluate(() => { const p = document.querySelector(".planche-calques-animes"); return p.scrollWidth - p.clientWidth; });
    assert.ok(debord <= 0, String(debord));
    // Un décalage se lit en entier, au téléphone aussi.
    for (const i of [0, 1]) assert.ok(await champs("Étage").nth(i).evaluate((x) => x.clientWidth >= 50 && x.scrollWidth <= x.clientWidth), `champ ${i} trop étroit`);
    await section.evaluate((x) => x.scrollIntoView({ block: "start" }));
    await page.screenshot({ path: `${OUT}/panneau-${suffixe}.png` });

    // « Lire ce plan » : l'étage monte de 0 à 3 m, la toiture est cachée.
    // Téléphone : chaque libellé est contre son champ ; à l'ordinateur, les en-têtes suffisent.
    for (const x of await section.locator(".planche-calque-libelle").all()) assert.equal(await x.isVisible(), largeur <= 600);
    const lecteur = page.locator("[data-planche-lecteur='pret']");
    const jouer = async () => {
      await section.locator("[data-planche-calques-lire]").click();
      await lecteur.waitFor({ timeout: 60000 });
      await page.waitForFunction(() => document.querySelector("[data-planche-lecteur]")?.getAttribute("data-planche-lecteur-calques") === "c1:3.00 c2:-", null, { timeout: 60000 });
      assert.equal(await page.locator("[data-planche-lecteur]").getAttribute("data-planche-lecteur-plan"), "2");
    };
    await jouer();
    // Ordinateur : la liste des plans est repliée sur les points et le nom du plan en cours ; elle s'ouvre et se replie.
    const replier = page.locator("[data-planche-lecteur-liste]"), noms = page.locator("[data-planche-lecteur-point] > span");
    if (largeur > 600) {
      assert.equal(await replier.getAttribute("aria-expanded"), "false");
      assert.equal(await noms.count(), 1);
    } else assert.equal(await replier.count(), 0);
    await page.screenshot({ path: `${OUT}/lecteur-${suffixe}.png` });
    if (largeur > 600) {
      await replier.click();
      assert.equal(await noms.count(), await page.locator("[data-planche-lecteur-point]").count());
      await replier.click();
      assert.equal(await noms.count(), 1);
    }
    // Au plan suivant, plus aucun décalage.
    await page.keyboard.press("End");
    await page.waitForFunction(() => document.querySelector("[data-planche-lecteur]").getAttribute("data-planche-lecteur-calques") === "", null, { timeout: 60000 });
    await page.keyboard.press("Escape");
    await page.locator("[data-planche-lecteur]").waitFor({ state: "detached" });

    // Animations réduites : la position de fin, sans mouvement.
    await page.emulateMedia({ reducedMotion: "reduce" });
    if (!(await section.isVisible())) { await ouvrir(); }
    if ((await section.getAttribute("open")) === null) await section.locator("> summary").click();
    await section.locator("[data-planche-calques-plan]").selectOption("entree");
    await jouer();
    await page.keyboard.press("Escape");
    assert.equal(await altitudes(), avant, "le dessin a changé");
    assert.deepEqual(erreurs, []);
    console.log(suffixe, "OK");
    await contexte.close();
  }
} finally {
  await navigateur.close();
}
