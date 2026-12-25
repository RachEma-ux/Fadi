/**
 * F11.5 : recette dans la Planche native, avec fichier .planche de synthèse, sans données de projet.
 * Puis les variantes (X-212) : un mur propre à la variante A ferme une pièce dans A, jamais dans la Base.
 *   LARGEUR=1440|1280|390 LANGUE=fr-CH|en-GB
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { tsImport } from "tsx/esm/api";
import { semer } from "./lib-etagere-dynamique.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const out = process.env.OUT ?? "atelier-captures/planche-trouver-pieces";
const LARGEUR = Number(process.env.LARGEUR ?? 1440);
const LANGUE = process.env.LANGUE ?? "fr-CH";
const EN = LANGUE.startsWith("en");
const TELEPHONE = LARGEUR < 800;
const SUITE = `${LARGEUR}-${EN ? "en" : "fr"}`;
const { activerVariante, ajouterNiveau, creerVariante, modeleVide, mursDuModele, poserMurs, rattacherAuNiveau, suivreVariante } = await tsImport("../../../packages/sandbox-planche-model/src/index.ts", import.meta.url);
const ok = (r) => { assert(r.ok, JSON.stringify(r)); return r; };
const rdc = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 }));
const haut = ok(ajouterNiveau(rdc.modele, { nom: "R+1", altitude: 3, hauteur: 3 }));
const trace = (z, ...pts) => pts.map(([x,y]) => ({ x,y,z }));
const poser = (m, n, ...traces) => {
  const r = ok(poserMurs(m, traces, { epaisseur: 0.1, hauteur: 2.8, reference: "axe" }));
  const lie = rattacherAuNiveau(r.modele, mursDuModele(r.modele).filter((w) => r.ids.includes(w.id)).map((w) => w.occurrence), n);
  assert(lie.modele);
  return lie.modele;
};
const bas = poser(haut.modele, rdc.id,
  trace(0,[0,0],[8,0],[8,4],[0,4],[0,0]), trace(0,[4,0],[4,4]),
  trace(0,[11.08,0],[15,0],[15,4],[11,4],[11,0]));
const modele = poser(bas, haut.id, trace(3,[11,0],[15,0],[15,4],[11,4],[11,0]));
// Un mur du même niveau dont le pied est à 1 m : écarté, et dit.
const plusHaut = poser(modele, rdc.id, trace(1,[1,6],[3,6]));
// Trois murs dans la Base, le quatrième dans la variante A seulement ; la Base est vue à l'ouverture.
const u = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 }));
const enU = ok(creerVariante(poser(u.modele, u.id, trace(0,[0,0],[5,0],[5,4],[0,4])), "A")).modele;
const ferme = suivreVariante(enU, poser(enU, u.id, trace(0,[0,4],[0,0])));
const variante = ferme.annotations.variantes[Object.keys(ferme.annotations.variantes)[0]].id;
const vueBase = ok(activerVariante(ferme, null)).modele;
const horodatage = new Date().toISOString();
const brouillon = JSON.stringify({ format: "sandbox-planche-brouillon/1", enregistreA: horodatage, modele });
const fichier = JSON.stringify({ format: "fadi-planche/1", nom: "Recette recherche de pièces", exporteLe: horodatage, empreinte: createHash("sha256").update(brouillon).digest("hex"), modele: brouillon });

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  mkdirSync(out, { recursive: true });
  const erreurs = [];
  /** Compte neuf et Planche ouverte. */
  const ouvrir = async (nom) => {
    const contexte = await browser.newContext({ locale: LANGUE, viewport: { width: LARGEUR, height: TELEPHONE ? 844 : 900 }, deviceScaleFactor: 2, ...(TELEPHONE ? { hasTouch: true, isMobile: true } : {}) });
    if (EN) await contexte.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
    const page = await contexte.newPage();
    page.setDefaultTimeout(30000);
    page.on("pageerror", (e) => erreurs.push(e.message));
    await inscrireDansLaPage(page, `trouver-pieces-${nom}-${Date.now()}@example.com`, "planche-trouver-pieces-ci-123", base);
    await page.waitForURL(/\/(accueil|projets)$/);
    await page.goto(`${base}/sandbox`);
    await page.locator("[data-planche-vue] canvas").waitFor({ timeout: 60000 });
    await page.waitForFunction(() => !!window.fadiPlanche);
    return { contexte, page };
  };
  const { contexte: context, page } = await ouvrir("import");
  const vue = page.locator("[data-planche-vue]");
  await vue.focus();
  await page.keyboard.press("Alt+F1");
  const [dialogue] = await Promise.all([page.waitForEvent("filechooser"), page.locator("[data-planche-natif-importer]").click()]);
  await dialogue.setFiles({ name: "recherche-pieces.planche", mimeType: "application/json", buffer: Buffer.from(fichier) });
  await page.waitForSelector('[data-planche-natif-reimport="conforme"]');
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.niveaux ?? {}).length === 2);
  const avant = await page.evaluate(() => ({ pas: window.fadiPlanche.pas(), modele: JSON.stringify(window.fadiPlanche.modele()) }));
  // La commande par le menu par familles (Maj+B, Maj+7), puis fermée et reprise par la barre du panneau.
  const recherche = page.locator("[data-planche-recherche-locaux]");
  await vue.focus();
  for (const t of ["Control+Shift+Space", "Shift+B", "Shift+Digit7"]) await page.keyboard.press(t);
  await recherche.waitFor();
  await page.locator("[data-planche-fermer-recherche-locaux]").click();
  await recherche.waitFor({ state: "detached" });
  // L'icône du bouton principal, sur fond foncé, a la couleur du texte.
  const bouton = page.locator(".planche-locaux [data-planche-commande='trouver-pieces']");
  await page.waitForFunction(() => {
    const b = document.querySelector(".planche-locaux [data-planche-commande='trouver-pieces']");
    const icone = b?.querySelector(".sandbox-picto");
    return !!icone && getComputedStyle(icone).color === getComputedStyle(b).color;
  }, null, { timeout: 10_000 });
  await page.screenshot({ path: `${out}/0-bouton-${SUITE}.png` });
  await bouton.click();
  const choisirNiveau = (label) => page.locator("[data-planche-recherche-niveau]").selectOption({ label });
  const chercher = () => page.locator("[data-planche-lancer-recherche-locaux]").click();
  const candidats = page.locator("[data-planche-candidat-local]");
  const contours = page.locator("[data-planche-contour-local]");
  await choisirNiveau("R+1");
  await chercher();
  await candidats.first().waitFor();
  assert.equal(await candidats.count(), 1);
  await choisirNiveau("RDC");
  await chercher();
  await candidats.nth(1).waitFor();
  assert.equal(await candidats.count(), 2);
  assert.equal(await contours.count(), 2);
  assert.equal(await page.locator("[data-planche-ouverture-locale]").count(), 2);
  assert.match(await page.locator("[data-planche-recherche-locaux]").innerText(), /11[,.]08\s*;\s*0/);
  assert(await page.locator("[data-planche-valider-recherche-locaux]").isDisabled());
  assert.equal(await page.evaluate(() => JSON.stringify(window.fadiPlanche.modele())), avant.modele);
  await candidats.first().check();
  await page.screenshot({ path: `${out}/1-apercu-${SUITE}.png` });
  await page.locator("[data-planche-valider-recherche-locaux]").click();
  await page.waitForSelector("[data-planche-local]");
  assert.equal(await page.locator("[data-planche-local]").count(), 1);
  const surface = Number(await page.locator("[data-planche-local-surface]").getAttribute("data-planche-local-surface"));
  assert(Math.abs(surface - 15.21) < 1e-5);
  assert.equal(await page.evaluate(() => window.fadiPlanche.pas()), avant.pas + 1);
  await vue.focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction((m) => JSON.stringify(window.fadiPlanche.modele()) === m, avant.modele);

  // --- Variantes : la Base vue n'emprunte pas le mur de A, A a sa pièce (page neuve, dessin semé dans le brouillon) ----------
  await context.close();
  const chercherDans = async (m, nom) => {
    const { contexte, page } = await ouvrir(nom);
    await semer(page, { texte: JSON.stringify({ format: "sandbox-planche-brouillon/1", enregistreA: horodatage, modele: m }), id: Object.values(m.annotations.murs)[0].occurrence });
    await page.locator("[data-planche-vue]").focus();
    for (const t of ["Control+Shift+Space", "Shift+B", "Shift+Digit7"]) await page.keyboard.press(t);
    await page.locator("[data-planche-recherche-niveau]").selectOption({ label: "RDC" });
    await page.locator("[data-planche-lancer-recherche-locaux]").click();
    const apercu = page.locator("[data-planche-apercu-locaux]");
    await apercu.waitFor();
    // Le bouton qui vient d'être touché reste en haut : le schéma et la première pièce se voient sans autre geste.
    await page.locator("[data-planche-lancer-recherche-locaux]").evaluate((e) => e.scrollIntoView({ block: "start" }));
    const piece = page.locator("[data-planche-recherche-locaux] fieldset label").first();
    if (await piece.count()) {
      const l = await piece.boundingBox(), c = await piece.locator("input").boundingBox(), libelle = await piece.locator("> span").boundingBox();
      assert(l.height >= 44, `ligne de ${l.height} px`);
      assert(c.x + c.width <= libelle.x && Math.abs(c.y + c.height / 2 - (libelle.y + libelle.height / 2)) < 6, "case à gauche, sur la ligne du libellé");
      assert(await piece.evaluate((e) => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 6)); }), "première pièce visible sous le schéma");
      // Toucher le bout de la ligne coche la pièce.
      await page.mouse.click(l.x + l.width - 8, l.y + l.height / 2);
      assert(await piece.locator("input").isChecked());
      await page.mouse.click(l.x + l.width - 8, l.y + l.height / 2);
    }
    await page.screenshot({ path: `${out}/${nom}-${SUITE}.png` });
    const vu = { pieces: await page.locator("[data-planche-candidat-local]").count(), ouvertures: await page.locator("[data-planche-breche-locale]").count(), hauteur: await page.locator("[data-planche-murs-autre-hauteur]").allInnerTexts() };
    await contexte.close();
    return vu;
  };
  assert.deepEqual(await chercherDans(vueBase, "2-base-sans-le-mur-de-a"), { pieces: 0, ouvertures: 2, hauteur: [] });
  assert.deepEqual(await chercherDans(ok(activerVariante(ferme, variante)).modele, "3-variante-a"), { pieces: 1, ouvertures: 0, hauteur: [] });
  assert.deepEqual(await chercherDans(plusHaut, "4-autre-hauteur"), { pieces: 2, ouvertures: 2, hauteur: [EN ? "1 wall at another height is not counted" : "1 mur à une autre hauteur n’est pas compté"] });
  assert.deepEqual(erreurs, []);
  console.log("F11.5 : 1 contour R+1, 2 contours RDC, 2 extrémités ouvertes, 1 local créé aux nus, 1 pas annulé ; mur de la variante A compté dans A, pas dans la Base ; aucune erreur JavaScript.");
} finally {
  await browser.close();
}
