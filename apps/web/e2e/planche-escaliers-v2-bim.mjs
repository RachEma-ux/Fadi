/** Sous-recette de la vraie Planche Escaliers : réutilise le droit sélectionné et la dalle d'arrivée du parcours existant. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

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

  await ouvrirCarte();
  const carte = page.locator(`[data-carte-escalier-bim-natif="${native.occurrence}"]`);
  await carte.waitFor();
  const agir = (id) => carte.locator(`[data-commande-bim="${id}"]`).click();
  assert.equal(await carte.locator("[data-commande-bim]:enabled").count(), 6);
  await agir("modele-3d");
  await carte.getByRole("status").getByText("Action effectuée.").waitFor();
  await agir("plans-coupes");
  const dessins = carte.locator("[data-escalier-bim-plans] svg");
  await dessins.nth(1).waitFor();
  assert.equal(await dessins.count(), 2);
  await agir("quantitatifs");
  await carte.getByText("Volume mesuré du solide").waitFor();
  await agir("controles");
  await carte.getByText("Intacte", { exact: true }).waitFor();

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

  await agir("tremies");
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
  console.log("✓ Escaliers BIM : six commandes du droit, JSON/IFC natifs, trémie sur accord puis Undo exact.");
}
