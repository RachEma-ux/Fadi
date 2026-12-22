/** F20.3 : prise vide, gestes et correction, arrêt sans exécution, brouillon modifiable et sauvé. */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const adresse = new URL(process.env.BASE_URL ?? "http://localhost:3001");
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(adresse.hostname), "Instance locale jetable requise");
const base = adresse.origin;
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 }, locale: "fr-CH" });
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, `f20-prise-${Date.now()}@example.com`, "planche-f20-recette-123", base);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${base}/sandbox`);
  await page.waitForFunction(() => !!window.fadiPlanche);
  const ouvrirScripts = async () => {
    const icone = page.locator('[data-planche-panneau-icone="scripts"]');
    if (!(await icone.count())) {
      await page.locator("[data-planche-menu-ouvrir]").click();
      await page.locator('[data-planche-menu-item="extensions"]').click();
      const interrupteur = page.locator('[data-planche-extension-interrupteur="scripts"]');
      await interrupteur.waitFor();
      if ((await interrupteur.getAttribute("aria-checked")) !== "true") {
        await interrupteur.click();
        await page.locator('[data-planche-extension-interrupteur="scripts"][aria-checked="true"]').waitFor();
      }
      await page.locator("[data-planche-extensions-fermer]").click();
    }
    await icone.click();
    await page.locator("[data-planche-scripts]").waitFor();
  };
  await ouvrirScripts();
  const boutons = page.locator("[data-planche-scripts-capture]");
  const etat = page.locator("[data-planche-etat] [data-planche-capture-gestes]");
  await boutons.click();
  await etat.waitFor();
  await boutons.click();
  assert.match(await page.locator("[data-planche-scripts-capture-note]").innerText(), /Aucun geste enregistrable/);
  assert.equal(await page.locator('[data-planche-scripts-choix] option[value^="personnel:"]').count(), 0);
  await boutons.click();
  assert.equal(await page.locator('[data-planche-commande="executer-script"]').isDisabled(), true);
  const vue = page.locator("[data-planche-vue]");
  const canvas = vue.locator("canvas").first();
  await canvas.waitFor();
  await vue.focus();
  await page.keyboard.press("r");
  const b = await canvas.boundingBox();
  assert.ok(b);
  const x = b.x + b.width * .35, y = b.y + b.height * .54;
  await page.mouse.move(x, y, { steps: 4 });
  await page.mouse.click(x, y);
  await page.mouse.move(x + 46, y + 29, { steps: 4 });
  for (const valeur of ["4;3", "8;2"]) {
    await page.keyboard.type(valeur);
    await page.keyboard.press("Enter");
    await page.locator('[data-planche-operation-rejouable="rectangle"]').waitFor();
  }
  await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().racine.sommets).some((s) => s.position.x - Math.min(...Object.values(window.fadiPlanche.modele().racine.sommets).map((v) => v.position.x)) >= 7.99));
  const pas = await page.evaluate(() => window.fadiPlanche.pas());
  assert.equal(pas, 1);
  await vue.focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 0);
  await page.locator("[data-planche-operation-rejouable]").waitFor({ state: "hidden" });
  await page.keyboard.press("Control+Shift+z");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
  // Rétablir affiche son message natif (« Rétabli : Rectangle. »), prioritaire dans la barre : on vérifie que ce sont
  // les dimensions corrigées (8 m) qui reviennent, en un seul pas (même adaptation que planche-f20-traces.mjs).
  await page.waitForFunction(() => { const xs = Object.values(window.fadiPlanche.modele().racine.sommets).map((s) => s.position.x); return Math.max(...xs) - Math.min(...xs) >= 7.99; });
  assert.equal(await page.evaluate(() => window.fadiPlanche.pas()), pas);
  // Un cercle reste un geste valide, mais ne possède pas de description F20.1.
  await vue.focus();
  await page.keyboard.press("c");
  await page.mouse.move(x + 190, y + 8, { steps: 4 });
  await page.mouse.click(x + 190, y + 8);
  await page.mouse.move(x + 220, y + 15, { steps: 4 });
  await page.keyboard.type("1");
  await page.keyboard.press("Enter");
  await page.locator('[data-planche-operation-rejouable="non-enregistrable"]').waitFor();
  assert.equal(await page.evaluate(() => window.fadiPlanche.pas()), pas + 1);

  assert.equal(await etat.getAttribute("data-planche-capture-gestes"), "non-enregistrable");
  const avant = await page.evaluate(() => ({ pas: window.fadiPlanche.pas(), modele: window.fadiPlanche.modele() }));
  await boutons.click();
  await etat.waitFor({ state: "hidden" });
  const editeur = page.locator("[data-planche-scripts-code]");
  const code = await editeur.inputValue();
  const lignes = code.split("\n");
  assert.equal(lignes.length, 1);
  assert.match(lignes[0], /^planche\.rejouerGeste/);
  const g = JSON.parse(lignes[0].slice("planche.rejouerGeste(".length, -2));
  assert.equal(g.genre, "rectangle");
  assert.deepEqual([g.cote1, g.cote2].map(v => Math.hypot(v.x, v.y, v.z).toFixed(6)).sort(), ["2.000000", "8.000000"]);
  assert.deepEqual(await page.evaluate(() => ({ pas: window.fadiPlanche.pas(), modele: window.fadiPlanche.modele() })), avant);
  const id = await page.locator("[data-planche-scripts-choix]").inputValue();
  assert.match(id, /^personnel:/);
  await page.locator("[data-planche-scripts-nom]").fill("Prise de recette renommée");
  await page.locator("[data-planche-scripts-enregistrer]").click();
  await page.locator('[data-planche-scripts-etat="compte"]').waitFor();
  await page.reload();
  await page.waitForFunction(() => !!window.fadiPlanche);
  await ouvrirScripts();
  await page.locator("[data-planche-scripts-choix]").selectOption(id);
  assert.equal(await page.locator("[data-planche-scripts-nom]").inputValue(), "Prise de recette renommée");
  assert.equal(await editeur.inputValue(), code);
  assert.deepEqual(erreurs, []);
  console.log("✓ F20.3 : prise vide, témoin en bas, correction unique, cercle ignoré, arrêt sans lancement, renommage et réouverture du script");
} finally {
  await navigateur.close();
}
