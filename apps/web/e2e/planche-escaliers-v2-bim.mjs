/** Sous-recette de la vraie Planche Escaliers : réutilise le droit sélectionné et la dalle d'arrivée du parcours existant. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { teteExtension } from "./lib-extensions-liste.mjs";

export async function verifierBimEscalierV2({ page, native, ouvrirCarte }) {
  const vue = page.locator("[data-planche-vue]");
  const dialogue = page.locator("[data-planche-saisie-extension]");
  const etat = () => page.evaluate(() => ({
    modele: JSON.stringify(window.fadiPlanche.modele()),
    pas: window.fadiPlanche.pas(),
    selection: window.fadiPlanche.selection(),
  }));
  const avant = await etat();
  assert.deepEqual(avant.selection, [native.occurrence], "le droit annoté visé est la seule sélection");
  const dallesAvant = await page.evaluate(() => Object.fromEntries(
    Object.values(window.fadiPlanche.modele().annotations?.dalles ?? {}).map((d) => [d.id, d.tremies.length]),
  ));
  assert(Object.keys(dallesAvant).length, "le parcours existant fournit une dalle, la sous-recette n'en crée aucune");

  const inventaireEscaliers = async () => {
    const menu = page.locator("[data-planche-recherche]").first();
    await menu.click();
    const tete = await teteExtension(page, "escaliers");
    if ((await tete.getAttribute("aria-expanded")) !== "true") await tete.click();
    const commandes = await page.locator('[data-outils-groupe="installee:escaliers"] [data-outils-commande]').evaluateAll(
      (boutons) => boutons.map((b) => b.getAttribute("data-outils-commande")).sort(),
    );
    await page.keyboard.press("Escape");
    await page.locator("[data-planche-outils-liste]").waitFor({ state: "hidden" });
    return commandes;
  };
  const outilsAvant = await inventaireEscaliers();
  assert.deepEqual(outilsAvant, [
    "accessibilite", "generer-escalier", "ouvrir-panneau", "rouvrir-escalier", "solutions", "verifier-escalier",
  ].map((id) => `extension:escaliers:${id}`), "les actions de la carte ne sont pas des commandes publiques Outils");

  await ouvrirCarte();
  const carte = page.locator(`[data-carte-escalier-bim-natif="${native.occurrence}"]`);
  await carte.waitFor();
  const commande = (id) => carte.locator(`button[data-commande-bim="${id}"]`);
  const agir = async (id) => {
    const bouton = commande(id);
    assert.equal(await bouton.isEnabled(), true);
    await bouton.focus();
    assert.equal(await bouton.evaluate((el) => el === el.ownerDocument.activeElement), true);
    await page.keyboard.press("Enter");
  };
  const boutons = carte.locator("button[data-commande-bim]:enabled");
  assert.equal(await boutons.count(), 6);
  assert(await boutons.evaluateAll((els) => els.every((el) => el.tabIndex === 0 && el.textContent.trim())),
    "les six boutons de la carte sont nommés et atteignables par tabulation");
  await agir("modele-3d");
  await carte.getByRole("status").getByText("Action effectuée.").waitFor();
  assert.deepEqual(await etat(), avant, "le cadrage ne change ni la sélection, ni le modèle, ni son historique");
  await commande("modele-3d").focus();
  await page.keyboard.press("Tab");
  assert.equal(await commande("plans-coupes").evaluate((el) => el === el.ownerDocument.activeElement), true);
  await page.keyboard.press("Space");
  const dessins = carte.locator("[data-escalier-bim-plans] svg");
  await dessins.nth(1).waitFor();
  assert.equal(await dessins.count(), 2);
  assert.deepEqual(await etat(), avant, "plans et coupes sont en lecture seule");
  await agir("quantitatifs");
  await carte.getByText("Volume mesuré du solide").waitFor();
  assert.deepEqual(await etat(), avant, "les quantitatifs sont en lecture seule");
  await agir("controles");
  await carte.getByText("Intacte", { exact: true }).waitFor();
  assert.deepEqual(await etat(), avant, "les contrôles sont en lecture seule");
  assert.deepEqual(await inventaireEscaliers(), outilsAvant, "la carte ouverte ne change pas les entrées Outils d’Escaliers");

  for (const format of ["json", "ifc"]) {
    await agir("ifc-json");
    await carte.locator(`[data-escalier-bim-export="${format}"]`).click();
    await dialogue.locator('[data-saisie-champ="confirme"]').waitFor();
    assert.deepEqual(await etat(), avant, "l'export est non destructif avant l'accord");
    await dialogue.locator('[data-saisie-champ="confirme"]').check();
    const [fichier] = await Promise.all([
      page.waitForEvent("download"),
      dialogue.locator("[data-planche-saisie-valider]").click(),
    ]);
    try {
      assert.match(fichier.suggestedFilename(), new RegExp(`\\.${format}$`));
      const contenu = await readFile(await fichier.path(), "utf8");
      if (format === "json") {
        const doc = JSON.parse(contenu);
        assert.equal(doc.format, "fadi-escalier/2");
        assert.equal(doc.id, native.id);
        assert.equal(doc.parametres.n, native.contremarches);
        assert.equal(doc.contexteDroit.depart.id, native.depart);
        assert.equal(doc.contexteDroit.arrivee.id, native.arrivee);
      } else {
        assert.match(contenu, /^ISO-10303-21;/);
        assert.equal((contenu.match(/=IFCSTAIR\(/g) ?? []).length, 1);
        assert.doesNotMatch(contenu, /=IFCSLAB\(/);
      }
    } finally { await fichier.delete(); }
    await carte.getByRole("status").getByText("Action effectuée.").waitFor();
    assert.deepEqual(await etat(), avant, "l'export confirmé ne modifie ni le modèle ni l'historique");
  }

  await commande("tremies").click();
  const projet = carte.locator("[data-escalier-bim-tremie]");
  await projet.getByText(/Aucun percement appliqué/).waitFor();
  assert.deepEqual(await etat(), avant, "l’aperçu seul ne perce aucune dalle");
  await projet.locator("[data-escalier-bim-percer]").click();
  await dialogue.locator('[data-saisie-champ="confirme"]').waitFor();
  assert.deepEqual(await etat(), avant, "le dialogue seul ne perce aucune dalle");
  await dialogue.locator('[data-saisie-champ="confirme"]').check();
  await dialogue.locator("[data-planche-saisie-valider]").click();
  await page.waitForFunction((pas) => window.fadiPlanche.pas() === pas + 1, avant.pas);
  const dallesApres = await page.evaluate(() => Object.fromEntries(
    Object.values(window.fadiPlanche.modele().annotations?.dalles ?? {}).map((d) => [d.id, d.tremies.length]),
  ));
  const modifiees = Object.keys(dallesApres).filter((id) => dallesApres[id] !== dallesAvant[id]);
  assert.equal(modifiees.length, 1);
  assert.equal(dallesApres[modifiees[0]], dallesAvant[modifiees[0]] + 1);
  await vue.focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction((e) => window.fadiPlanche.pas() === e.pas && JSON.stringify(window.fadiPlanche.modele()) === e.modele, avant);
  await page.evaluate((id) => window.fadiPlanche.choisir([id]), native.occurrence);
  assert.deepEqual(await etat(), avant);
  console.log("✓ Escaliers BIM : six boutons nommés, cinq actions au clavier, JSON/IFC natifs, trémie sur accord puis Undo exact.");
}
