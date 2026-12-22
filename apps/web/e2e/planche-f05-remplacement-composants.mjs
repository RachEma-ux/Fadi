/** F05.5 : choix natif, portée explicite, nombre avant mutation, refus et annulation. */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendreSynchroAuRepos } from "./lib-synchro-planche.mjs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const contexte = (occurrences = {}) => ({ sommets: {}, aretes: {}, faces: {}, courbes: {}, occurrences });
const transformation = (x) => [0,-1,0,x, 1,0,0,0, 0,0,1,0, 0,0,0,1];
const occurrence = (id, definition, x, suite = {}) => ({ id, definition, nom: id, transformation: transformation(x), ...suite });
const definition = (id, nom, contenu = contexte(), genre = "composant") => ({ id, nom, contenu, genre });
const o1 = occurrence("o1", "d1", 2);
const modele = {
  prochainId: 30,
  racine: contexte({
    o1, o2: occurrence("o2", "d2", 4), o3: occurrence("o3", "d3", 8), o5: occurrence("o5", "d4", 12, { verrouille: true }), o6: occurrence("o6", "d3", 16),
  }),
  definitions: {
    d1: definition("d1", "Source"),
    d2: definition("d2", "Cible"),
    d3: definition("d3", "Groupe", contexte({ o7: occurrence("o7", "d5", 4) }), "groupe"),
    d4: definition("d4", "Verrouillé"),
    d5: definition("d5", "Sous-groupe", contexte({ o4: occurrence("o4", "d1", 3) }), "groupe"),
  },
};
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: "fr-CH" });
  const erreurs = [];
  page.on("pageerror", (err) => erreurs.push(err.message));
  await inscrireDansLaPage(page, `f05-remplacement-${Date.now()}@example.com`, "planche-f05-remplacement-ci-123", base);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${base}/sandbox`);
  await page.waitForFunction(() => !!window.fadiPlanche).catch(async (err) => {
    const diagnostic = await page.locator("body").innerText();
    throw new Error(`Planche non initialisée (${page.url()}) : ${diagnostic.slice(0, 350)} ; erreurs JS : ${erreurs.join("; ")}`, { cause: err });
  });
  // Planche au repos avant de semer : sinon son propre enregistrement (dessin vide) écrase la graine (E-16, 22.12).
  await attendreSynchroAuRepos(page, { envoiAccepte: true });
  await page.evaluate((g) => new Promise((reussir, refuser) => {
    const r = indexedDB.open("fadi-local");
    r.onerror = () => refuser(r.error);
    r.onsuccess = () => {
      const tx = r.result.transaction("keyValue", "readwrite");
      tx.objectStore("keyValue").put({ key: "sandbox-planche-brouillon", value: JSON.stringify({ format: "sandbox-planche-brouillon/1", modele: g }), updatedAt: new Date().toISOString() });
      tx.oncomplete = () => { r.result.close(); reussir(null); };
      tx.onerror = () => refuser(tx.error);
    };
  }), modele);
  await page.reload();
  await page.waitForFunction(() => !!window.fadiPlanche?.modele().racine.occurrences.o5);
  const pas = () => page.evaluate(() => window.fadiPlanche.pas());
  const lire = () => page.evaluate(() => window.fadiPlanche.modele());
  const initial = await pas();
  const descendant = (m, racine) => {
    const parent = Object.values(m.definitions[m.racine.occurrences[racine].definition].contenu.occurrences)[0];
    return { parent, feuille: Object.values(m.definitions[parent.definition].contenu.occurrences)[0] };
  };
  const panneau = (nom) => page.locator(`[data-planche-panneau-icone='${nom}']`).click();
  const annuler = async () => {
    await page.locator("[data-planche-vue]").focus();
    await page.keyboard.press("Control+z");
    await page.waitForFunction(() => window.fadiPlanche.modele().racine.occurrences.o1.definition === "d1");
  };
  await panneau("composants");
  const choix = page.locator("[data-planche-remplacement-composants]");
  await choix.locator("summary").click();
  const selectionner = (def) => page.locator(`[data-planche-composant-definition='${def}'] .planche-ligne-choix`).click();
  const apercu = () => choix.getByRole("button", { name: "Vérifier le remplacement" }).click();
  const confirmer = () => choix.getByRole("button", { name: "Confirmer le remplacement" }).click();

  await selectionner("d1");
  await choix.getByLabel("Composant de destination").selectOption("d2");
  await apercu();
  assert.match(await choix.getByRole("status").innerText(), /Occurrences à remplacer : 1\./);
  assert.equal(await pas(), initial);
  await selectionner("d2");
  await confirmer();
  assert.match(await choix.getByRole("status").innerText(), /sélection a changé/);
  assert.equal(await pas(), initial);

  await selectionner("d1");
  await apercu();
  await confirmer();
  assert.equal(await pas(), initial + 1);
  const partiel = await lire();
  assert.deepEqual(partiel.racine.occurrences.o1, { ...o1, definition: "d2" });
  assert.equal(descendant(partiel, "o3").feuille.definition, "d1");
  await annuler();

  await choix.getByLabel("Portée").selectOption("source");
  await choix.getByLabel("Composant source").selectOption("d1");
  await apercu();
  assert.match(await choix.getByRole("status").innerText(), /Occurrences à remplacer : 3\./);
  await confirmer();
  const complet = await lire();
  assert.equal(complet.racine.occurrences.o1.definition, "d2");
  assert.equal(descendant(complet, "o3").feuille.definition, "d2");
  assert.equal(descendant(complet, "o6").feuille.definition, "d2");
  assert.equal(await pas(), initial + 1);

  await choix.getByLabel("Composant source").selectOption("d4");
  await apercu();
  assert.match(await choix.getByRole("status").innerText(), /verrouillé/);
  assert.equal(await choix.getByRole("button", { name: "Confirmer le remplacement" }).count(), 0);
  assert.equal(await pas(), initial + 1);
  await annuler();
  await panneau("navigateur");
  // Le navigateur s'ouvre replié : déplier o3 pour atteindre le sous-groupe o7.
  await page.locator(`[data-planche-navigateur-chemin='["o3"]'] .planche-deplier`).click();
  const parent = page.locator(`[data-planche-navigateur-chemin='["o3","o7"]'] .planche-ligne-choix`);
  await parent.dblclick();
  await page.waitForFunction(() => window.fadiPlanche.dans() === "o7");
  await panneau("composants");
  await choix.locator("summary").click();
  await selectionner("d1");
  await choix.getByLabel("Composant de destination").selectOption("d2");
  await apercu();
  assert.match(await choix.getByRole("status").innerText(), /Occurrences à remplacer : 1\./);
  await confirmer();
  const imbrique = await lire(), branche = descendant(imbrique, "o3");
  assert.equal(branche.feuille.definition, "d2");
  assert.notEqual(branche.parent.id, "o7");
  assert.equal(descendant(imbrique, "o6").feuille.definition, "d1");
  assert.equal(await page.evaluate(() => window.fadiPlanche.dans()), branche.parent.id);
  assert.deepEqual(await page.evaluate(() => window.fadiPlanche.selection()), [branche.feuille.id]);
  assert.equal(await pas(), initial + 1);
  assert.deepEqual(erreurs, []);
  console.log("F05.5 : sélection, aperçu périmé, annulation, occurrences imbriquées et verrou testés dans la Planche.");
} finally {
  await browser.close();
}
