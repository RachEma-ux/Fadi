/** Étude C : réutilise le compte, le paquet officiel et les niveaux finis de la recette du droit. */
import assert from "node:assert/strict";

export async function rouvrirEscalierSelectionne(page, carte, occurrence) {
  // Le reçu de pose précède parfois la publication de la sélection dans la Planche.
  const attendreSelection = () => page.waitForFunction(id => {
    const ids = window.fadiPlanche.selection();
    return ids.length === 1 && ids[0] === id;
  }, occurrence);
  await attendreSelection();
  // Une pose peut déjà être inscrite dans la Planche pendant que son
  // acquittement et les notifications associées reviennent dans le panneau.
  await carte.locator('#barre:not([aria-busy="true"])').waitFor({state:"attached"});
  await carte.locator('#etudes-natives:not([aria-busy="true"])').waitFor({state:"attached"});
  await carte.getByRole("tab", { name:"Rouvrir" }).click();
  await carte.getByRole("tab", { name:"Rouvrir", selected:true }).waitFor();
  await carte.locator("#etudes-natives:not([hidden]) #actions-etudes-natives:not([hidden])").waitFor();
  await attendreSelection();
  const lire = carte.locator("#etudes-natives").getByRole("button", { name:"Lire l’escalier natif sélectionné" });
  await lire.waitFor({state:"visible"});
  await lire.click();
}

export async function verifierEtudeEscalierV2({ page }) {
  const vue = page.locator("[data-planche-vue]");
  const carte = page.frameLocator("iframe[data-planche-panneau-cadre]");
  const section = carte.locator("#etudes-natives");
  const choix = carte.locator("#champ-type");
  const poser = carte.locator('#etudes-natives:not([aria-busy="true"])').getByRole("button", { name: "Poser l’étude dans la Planche" });
  const dialogue = page.locator("[data-planche-saisie-extension]");
  const statut = section.getByRole("status");
  const demanderCourbe = async () => {
    // Le calcul de simulation modifie la hauteur de la carte au-dessus de Poser.
    await carte.locator('#simulation[aria-busy="false"]').waitFor();
    await poser.click();
    try {
      await dialogue.getByRole("heading", { name: /étude : escalier courbe/ }).waitFor();
    } catch (cause) {
      const reçu = await statut.textContent({ timeout: 1000 }).catch(() => null);
      const type = await choix.inputValue({ timeout: 1000 }).catch(() => null);
      const titre = await dialogue.getByRole("heading").textContent({ timeout: 1000 }).catch(() => null);
      throw new Error("Dialogue de pose courbe non ouvert : " + JSON.stringify({ reçu, type, titre }), { cause });
    }
  };

  // Depuis c17e4726, le dialogue de pose ne reprend que ce que la carte déclare : un nombre
  // non déclaré s'affiche vide et un choix reste « Non renseigné ». La recette déclare donc
  // elle-même les valeurs qu'elle préremplissait par défaut (niveaux finis dans l'ordre, pied
  // à l'origine, orientation nulle, marche de 10 cm, rayon de 1,5 m, bois, intérieur, gauche).
  const declarerDialogue = async () => {
    const champ = (id) => dialogue.locator(`[data-saisie-champ="${id}"]`);
    await champ("depart").selectOption({ index: 1 });
    await champ("arrivee").selectOption({ index: 2 });
    for (const [id, valeur] of Object.entries({ piedX: "0", piedY: "0", orientation: "0", epaisseur: "0,10", rayon: "1,5" })) {
      if (await champ(id).inputValue() === "") await champ(id).fill(valeur);
    }
    for (const [id, valeur] of Object.entries({ materiau: "bois", contexte: "interieur", sens: "gauche" })) {
      if (await champ(id).inputValue() === "") await champ(id).selectOption(valeur);
    }
  };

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
  await demanderCourbe();
  assert.equal(await choix.isDisabled(), true);
  assert.deepEqual(await etat(), avant);
  await dialogue.locator("[data-planche-saisie-annuler]").click();
  await statut.getByText("Pose annulée").waitFor();
  assert.deepEqual(await etat(), avant);

  await demanderCourbe();
  await declarerDialogue();
  await dialogue.locator('[data-saisie-champ="largeur"]').fill("1,05");
  await dialogue.locator('[data-saisie-champ="epaisseur"]').fill("0,04");
  await dialogue.locator('[data-saisie-champ="confirme"]').check();
  await dialogue.locator("[data-planche-saisie-valider]").click();
  const confirmation = page.locator("[data-planche-confirmer-escalier]").getByRole("dialog", { name: "Confirmer l’aperçu de l’escalier" });
  try {
    await confirmation.waitFor();
    assert.deepEqual(await etat(), avant);
    // Le dialogue ne suffit pas : la scène Planche doit dessiner l’aperçu avant l’accord.
    await page.waitForFunction(() => window.fadiPlanche.apercuEscalier() > 0);
    await confirmation.locator('[data-saisie-champ="confirme"]').check();
    await confirmation.locator("[data-planche-saisie-valider]").click();
    await statut.getByText("Étude implantée").waitFor();
  } catch (cause) {
    const recu = await carte.locator("#etat-etudes-natives").textContent({ timeout: 1000 }).catch(() => null);
    const vueHote = await etat().catch(() => null);
    const aperçu = await page.evaluate(() => window.fadiPlanche?.apercuEscalier()).catch(() => null);
    const dialogueRestant = await dialogue.getAttribute("aria-label", { timeout: 1000 }).catch(() => null);
    // Motif affiché par la fenêtre restée ouverte : sans lui, une saisie refusée ressemble à un aperçu qui ne vient pas.
    const motif = await page.evaluate(() => document.querySelector("[data-planche-saisie-erreur]")?.textContent ?? null).catch(() => null);
    throw new Error(JSON.stringify({
      reçu: recu, dialogue: dialogueRestant, motif, aperçu,
      historiqueAvant: avant.pas, historiqueAprès: vueHote?.pas,
      nouvellesOccurrences: vueHote?.occurrences.filter((id) => !avant.occurrences.includes(id)),
      nouvellesÉtudes: vueHote?.etudes.filter((e) => !avant.etudes.some((a) => a.id === e.id)).map((e) => e.id),
    }), { cause });
  }
  const apres = await etat();
  const etude = apres.etudes.find((e) => !avant.etudes.some((a) => a.id === e.id));
  assert(etude, "une vraie annotation native C, pas un groupe SDK dépourvu de type");
  assert.equal(apres.etudes.length, avant.etudes.length + 1);
  assert.equal(apres.occurrences.length, avant.occurrences.length + 1);
  assert(apres.occurrences.includes(etude.occurrence));
  assert.equal(etude.parametres.type, "courbe");
  assert.equal(etude.gardeEtude, undefined, "aucun tronçon par défaut");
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

  // Un tronçon reste facultatif. Un retrait qui ne peut pas porter le pied ne crée même pas l'escalier.
  const demanderGarde = async (retrait) => {
    await demanderCourbe();
    await declarerDialogue();
    const rive = dialogue.locator('[data-saisie-champ="gardeRive"]');
    assert.equal(await rive.inputValue(), "aucune");
    await rive.selectOption("principale-g");
    await dialogue.locator('[data-saisie-champ="gardeHauteur"]').fill("1,04");
    await dialogue.locator('[data-saisie-champ="gardeRetrait"]').fill(retrait);
    await dialogue.locator('[data-saisie-champ="gardeSection"]').fill("0,04");
    await dialogue.locator('[data-saisie-champ="confirme"]').check();
    await dialogue.locator("[data-planche-saisie-valider]").click();
  };
  await demanderGarde("0,01");
  try {
    await statut.getByText(/Rien n’a été créé/).waitFor();
  } catch (cause) {
    const vueHote = await etat();
    const diag = await page.evaluate(() => ({
      dialogue: document.querySelector("[data-planche-saisie-extension]")?.textContent?.slice(0, 1600),
      confirmation: !!document.querySelector("[data-planche-confirmer-escalier]"),
      aperçu: window.fadiPlanche.apercuEscalier(),
    }));
    const recu = await carte.locator("#etat-etudes-natives").textContent({ timeout: 1000 }).catch(() => null);
    const type = await choix.inputValue({ timeout: 1000 }).catch(() => null);
    throw new Error(JSON.stringify({ ...diag, reçu: recu, type, historiqueAvant: avant.pas, historiqueAprès: vueHote.pas }), { cause });
  }
  assert.deepEqual(await etat(), avant);
  await demanderGarde("0,10");
  await dialogue.getByRole("heading", { name: "Confirmer l’aperçu de l’escalier" }).waitFor();
  assert.deepEqual(await etat(), avant);
  await dialogue.locator('[data-saisie-champ="confirme"]').check();
  await dialogue.locator("[data-planche-saisie-valider]").click();
  await statut.getByText("Étude implantée").waitFor();
  const avecGarde = await etat();
  const e11 = avecGarde.etudes.find((e) => !avant.etudes.some((a) => a.id === e.id));
  assert(e11?.gardeEtude, "la main courante d’étude est liée à l’annotation native");
  assert.equal(e11.gardeEtude.parametres.hauteurM, 1.04);
  assert.deepEqual(e11.gardeEtude.rive, { volee:"principale", cote:"gauche" });
  assert.equal(avecGarde.pas, avant.pas + 1);
  assert.equal(avecGarde.occurrences.length, avant.occurrences.length + 1);
  assert.deepEqual(avecGarde.gardes, avant.gardes);
  assert.deepEqual(avecGarde.dalles, avant.dalles);
  const rail = await page.evaluate(({ esc, id }) => {
    const m = window.fadiPlanche.modele();
    const racine = m.racine.occurrences[esc], o = racine && m.definitions[racine.definition]?.contenu.occurrences[id];
    return { racine: !!m.racine.occurrences[id], faces: o ? Object.keys(m.definitions[o.definition].contenu.faces).length : 0 };
  }, { esc:e11.occurrence, id:e11.gardeEtude.occurrence });
  assert.equal(rail.racine, false);
  assert(rail.faces > 0);
  await rouvrirEscalierSelectionne(page, carte, e11.occurrence);
  await statut.getByText(/main courante d’étude, sans remplissage/).waitFor();
  await vue.focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.fadiPlanche.pas() === n, avant.pas);
  assert.deepEqual(await etat(), avant);
  console.log("✓ Escaliers V2 E11 : appui insuffisant refusé sans effet, tronçon d’étude lié et annulé avec son escalier.");
}
