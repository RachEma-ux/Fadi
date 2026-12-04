/** Étude C : réutilise le compte, le paquet officiel et les niveaux finis de la recette du droit. */
import assert from "node:assert/strict";

export async function verifierEtudeEscalierV2({ page }) {
  const vue = page.locator("[data-planche-vue]");
  const carte = page.frameLocator("iframe[data-planche-panneau-cadre]");
  const section = carte.locator("#etudes-natives");
  const choix = carte.locator("#champ-type");
  const poser = section.getByRole("button", { name: "Poser l’étude dans la Planche" });
  const dialogue = page.locator("[data-planche-saisie-extension]");
  const statut = section.getByRole("status");
  const etat = () => page.evaluate(() => {
    const h = window.fadiPlanche, m = h.modele();
    return {
      pas: h.pas(), etudes: Object.values(m.annotations?.escaliersV2 ?? {}),
      occurrences: Object.keys(m.racine.occurrences), droits: m.annotations?.escaliers ?? {},
      dalles: m.annotations?.dalles ?? {}, gardes: m.annotations?.gardeCorps ?? {},
    };
  });
  const avant = await etat();
  await carte.locator("[data-typologie=divergent]").click();
  await poser.waitFor();
  // Le document affiche déjà le dernier choix, avant la notification de l'ancien état "change".
  await carte.locator("[data-typologie=courbe]").click();
  await carte.locator("#champ-nombre").fill("16");
  await carte.locator("#champ-giron").fill("0,30");
  await carte.locator("#champ-largeur").fill("1,00");
  assert.equal(await choix.inputValue(), "courbe");
  await poser.click();
  await dialogue.getByRole("heading", { name: /étude : escalier courbe/ }).waitFor();
  assert.equal(await choix.isDisabled(), true);
  assert.deepEqual(await etat(), avant);
  await dialogue.locator("[data-planche-saisie-annuler]").click();
  await statut.getByText("Pose annulée").waitFor();
  assert.deepEqual(await etat(), avant);

  await poser.click();
  await dialogue.getByRole("heading", { name: /étude : escalier courbe/ }).waitFor();
  await dialogue.locator('[data-saisie-champ="largeur"]').fill("1,05");
  await dialogue.locator('[data-saisie-champ="epaisseur"]').fill("0,04");
  await dialogue.locator('[data-saisie-champ="confirme"]').check();
  await dialogue.locator("[data-planche-saisie-valider]").click();
  await dialogue.getByRole("heading",{name:"Confirmer l’aperçu de l’escalier"}).waitFor();
  assert.deepEqual(await etat(),avant);
  await dialogue.locator('[data-saisie-champ="confirme"]').check();
  await dialogue.locator("[data-planche-saisie-valider]").click();
  await statut.getByText("Étude implantée").waitFor();
  const apres = await etat();
  const etude = apres.etudes.find((e) => !avant.etudes.some((a) => a.id === e.id));
  assert(etude, "une vraie annotation native C, pas un groupe SDK dépourvu de type");
  assert.equal(apres.etudes.length, avant.etudes.length + 1);
  assert.equal(apres.occurrences.length, avant.occurrences.length + 1);
  assert(apres.occurrences.includes(etude.occurrence));
  assert.equal(etude.parametres.type, "courbe");
  assert.equal(etude.parametres.largeurM, 1.05);
  assert.equal(apres.pas, avant.pas + 1);
  assert.deepEqual(apres.droits, avant.droits);
  assert.deepEqual(apres.dalles, avant.dalles);
  assert.deepEqual(apres.gardes, avant.gardes);
  assert.deepEqual(await page.evaluate(() => window.fadiPlanche.selection()), [etude.occurrence]);

  await vue.focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.fadiPlanche.pas() === n, avant.pas);
  assert.deepEqual(await etat(), avant);
  console.log("✓ Escaliers V2 C : dernier type courant, consentement, étude courbe native en un pas et Undo.");
}
