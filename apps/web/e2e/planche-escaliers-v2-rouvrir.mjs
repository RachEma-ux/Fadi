/** Recette Escaliers E07 : modèle Browser natif, sélection d’une occurrence, réouverture et édition sans remplacement. */
import assert from "node:assert/strict";

export async function verifierReouvertureDroitNatif({ page, occurrence }) {
  const carte = page.frameLocator("iframe[data-planche-panneau-cadre]");
  const dialogue = page.locator("[data-planche-saisie-extension]");
  const vue = page.locator("[data-planche-vue]");
  const lire = () => page.evaluate((id) => {
    const modele = window.fadiPlanche.modele();
    const occ = modele.racine.occurrences[id];
    return { occ, pas: window.fadiPlanche.pas(), escalier: Object.values(modele.annotations?.escaliers ?? {}).find((e) => e.occurrence === id) };
  }, occurrence);
  await page.evaluate((id) => window.fadiPlanche.choisir([id]), occurrence);
  const avant = await lire();
  assert(avant.occ && avant.escalier, "la recette cible une seule annotation native existante");
  await carte.getByRole("tab", { name: "Rouvrir" }).click();
  await carte.getByRole("button", { name: "Lire l’escalier natif sélectionné" }).click();
  const statut = carte.locator("#etat-etudes-natives");
  await statut.getByText(/Hauteur posée/).waitFor();
  assert.match(await statut.innerText(), /Niveau fini de départ/);
  assert.match(await statut.innerText(), /Largeur/);
  assert.equal(await carte.getByRole("button", { name: "Régénérer", exact: true }).count(), 0);
  assert.deepEqual(await lire(), avant);
  const modifier = carte.locator("[data-modifier-droit-natif]");
  await modifier.click();
  await dialogue.locator("[data-planche-saisie-annuler]").click();
  assert.deepEqual(await lire(), avant);
  await modifier.click();
  await dialogue.locator('[data-saisie-champ="largeur"]').fill("1,50");
  await dialogue.locator('[data-saisie-champ="confirme"]').check();
  await dialogue.locator("[data-planche-saisie-valider]").click();
  await page.waitForFunction((n) => window.fadiPlanche.pas() === n, avant.pas + 1);
  const apres = await lire();
  assert.deepEqual(apres.occ, avant.occ, "même occurrence, définition et transformation");
  assert.equal(apres.escalier.id, avant.escalier.id);
  assert.equal(apres.escalier.largeur, 1.5);
  await vue.focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.fadiPlanche.pas() === n, avant.pas);
  assert.deepEqual(await lire(), avant);
  await page.evaluate((id) => window.fadiPlanche.choisir([id]), occurrence);
  console.log("✓ Escaliers E07 : lecture seule, annulation, modification native en un pas, même identité et Undo.");
}
