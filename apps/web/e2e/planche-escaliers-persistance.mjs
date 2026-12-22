/** LOD-1.09 · Le brouillon de ce compte jetable contient le droit historique et le L de F07.4. */
import assert from "node:assert/strict";
import { attendreSynchroAuRepos } from "./lib-synchro-planche.mjs";
import { rouvrirEscalierSelectionne } from "./planche-escaliers-v2-etude.mjs";

export async function relire(page, url) {
  const reponse = await page.request.get(url);
  assert.equal(reponse.status(), 200);
  const document = await reponse.json();
  assert.ok(Number.isInteger(document.version) && document.version > 0);
  return document;
}

function temoins(m) {
  const { escaliers, escaliersV2, niveaux, dalles } = m.annotations;
  const [droit] = Object.values(escaliers);
  const [angle] = Object.values(escaliersV2);
  assert.equal(Object.keys(escaliers).length, 1);
  assert.equal(Object.keys(escaliersV2).length, 1);
  assert.equal(angle.parametres.type, "l");
  const occurrences = [droit, angle].map(e => {
    const o = m.racine.occurrences[e.occurrence];
    assert.ok(o && m.definitions[o.definition]);
    const { depart, arrivee } = e.pose ?? e;
    assert.ok(niveaux[depart] && niveaux[arrivee]);
    return o;
  });
  return { droit, angle, niveaux, dalles, occurrences };
}

export async function verifierPersistance({ page, base, angle, lancer }) {
  const vue = page.locator("[data-planche-vue]");
  const url = base + "/sandbox/planches/brouillon";
  const lire = async () => temoins(await page.evaluate(() => JSON.parse(JSON.stringify(window.fadiPlanche.modele()))));
  const enregistrerEtRouvrir = async () => {
    const local = await lire();
    await attendreSynchroAuRepos(page);
    const serveur = await relire(page, url);
    assert.deepEqual(temoins(serveur.modele), local);
    await page.reload();
    await vue.locator("canvas").first().waitFor();
    await page.waitForFunction(id => !!window.fadiPlanche?.modele().annotations?.escaliersV2?.[id], angle.id);
    assert.deepEqual(await lire(), local);
    return serveur;
  };
  // F07.4 vient de défaire le percement, la modification et la pose. Rétablir seulement les deux dernières.
  const pas = await page.evaluate(() => window.fadiPlanche.pas());
  for (const delta of [1, 2]) {
    await vue.focus();
    await page.keyboard.press("Control+y");
    await page.waitForFunction(n => window.fadiPlanche.pas() === n, pas + delta);
  }
  const avant = await lire();
  assert.equal(avant.angle.occurrence, angle.occurrence);
  assert.equal(avant.angle.parametres.largeurM, .92);
  assert.equal(avant.droit.largeur, 1.10);
  const premiere = await enregistrerEtRouvrir();

  await lancer("ouvrir-panneau");
  const carte = page.frameLocator("iframe[data-planche-panneau-cadre]");
  const dialogue = page.locator("[data-planche-saisie-extension]");
  const choisir = id => page.evaluate(id => window.fadiPlanche.choisir([id]), id);
  for (const [objet, commande, largeur] of [
    [avant.droit, "[data-modifier-droit-natif]", "1,20"],
    [avant.angle, "[data-modifier-forme-native]", "0,96"],
  ]) {
    await choisir(objet.occurrence);
    await rouvrirEscalierSelectionne(page, carte, objet.occurrence);
    await carte.locator(commande).click();
    const n = await page.evaluate(() => window.fadiPlanche.pas());
    await dialogue.locator("[data-saisie-champ=largeur]").fill(largeur);
    if (objet === avant.angle) await dialogue.locator("[data-planche-saisie-valider]").click();
    await dialogue.locator("[data-saisie-champ=confirme]").check();
    await dialogue.locator("[data-planche-saisie-valider]").click();
    await page.waitForFunction(n => window.fadiPlanche.pas() === n + 1, n);
  }
  const seconde = await enregistrerEtRouvrir();
  assert.ok(seconde.version > premiere.version);
  const apres = temoins(seconde.modele);
  assert.deepEqual(apres.occurrences, avant.occurrences);
  assert.deepEqual(apres.niveaux, avant.niveaux);
  assert.deepEqual(apres.dalles, avant.dalles);
  assert.equal(apres.droit.largeur, 1.20);
  assert.equal(apres.angle.parametres.largeurM, .96);
  for (const cle of ["droit", "angle"]) {
    assert.equal(apres[cle].id, avant[cle].id);
    assert.equal(apres[cle].occurrence, avant[cle].occurrence);
    assert.notEqual(apres[cle].signature, avant[cle].signature);
  }
  // La référence de définition rompue ne doit jamais créer une nouvelle version.
  const casse = structuredClone(seconde.modele);
  delete casse.definitions[apres.occurrences[1].definition];
  const refus = await page.request.put(url, { data: {
    nom: seconde.nom, modele: casse, versionBase: seconde.version, operations: [],
  } });
  assert.equal(refus.status(), 400);
  assert.deepEqual((await refus.json()).champs, ["modele"]);
  assert.deepEqual(await relire(page, url), seconde);
  console.log("✓ LOD-1.09 · droit et L réédités après rechargement, versions", premiere.version, seconde.version);
  return seconde;
}
