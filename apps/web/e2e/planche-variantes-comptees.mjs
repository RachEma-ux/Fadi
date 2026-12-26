/**
 * Recette « variante comptée » : une Planche à variantes ne compte et n'exporte que la base et la variante active.
 * - Base 12 m², variante A 12 m² de plus, variante B 20 m² de plus : le tableau des locaux donne 24 m² dans A, 12 dans la base ;
 * - les panneaux qui comptent (Locaux, Métrés, Débit, Chiffrage) et les deux fenêtres d'export écrivent « Variante : A » ;
 * - le fichier IFC exporté ne porte que les murs de la base et de A, et nomme la variante ;
 * - les CSV portent le nom de la variante ; plan de vol, menuiseries et grille de visite ne listent que la base et A ;
 * - une Planche sans variante n'écrit aucune ligne ; aucune erreur JavaScript.
 *   LARGEUR=1280|390 LANGUE=fr-CH|en-GB
 */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { tsImport } from "tsx/esm/api";
import { semer } from "./lib-etagere-dynamique.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const out = process.env.OUT ?? "atelier-captures/planche-variantes-comptees";
const LARGEUR = Number(process.env.LARGEUR ?? 1280);
const LANGUE = process.env.LANGUE ?? "fr-CH";
const EN = LANGUE.startsWith("en");
const TELEPHONE = LARGEUR < 800;
const SUITE = `${LARGEUR}-${EN ? "en" : "fr"}`;
const { accepterPlanDeVol, activerVariante, ajouterNiveau, ajouterRectangle, creerLocal, creerVariante, modeleVide, mursDuModele, numeroSuivant, poserMurs, proposerPlanDeVol, suivreVariante } = await tsImport("../../../packages/sandbox-planche-model/src/index.ts", import.meta.url);
const ok = (r) => { assert(r.ok, JSON.stringify(r)); return r; };
/** Un mur et un local de `l` × `p` à l'abscisse donnée. */
const piece = (m, x, l, p, nom) => {
  const w = ok(poserMurs(m, [[{ x, y: 6, z: 0 }, { x: x + 5, y: 6, z: 0 }]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" })).modele;
  const s = ajouterRectangle(w, { x, y: 0, z: 0 }, { x: l, y: 0, z: 0 }, { x: 0, y: p, z: 0 }).modele;
  return ok(creerLocal(s, Object.keys(s.racine.faces).find((f) => !w.racine.faces[f]), { numero: numeroSuivant(s), nom, hauteur: 2.5 })).modele;
};
const seule = piece(ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 })).modele, 0, 4, 3, "Séjour");
const a = ok(creerVariante(seule, "A"));
const b = ok(creerVariante(ok(activerVariante(suivreVariante(a.modele, piece(a.modele, 10, 4, 3, "Bureau")), null)).modele, "B"));
const deux = suivreVariante(b.modele, piece(b.modele, 20, 5, 4, "Atelier"));

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  mkdirSync(out, { recursive: true });
  const erreurs = [];
  const ouvrir = async (nom, modele) => {
    const contexte = await browser.newContext({ locale: LANGUE, viewport: { width: LARGEUR, height: TELEPHONE ? 844 : 900 }, deviceScaleFactor: 2, acceptDownloads: true, ...(TELEPHONE ? { hasTouch: true, isMobile: true } : {}) });
    if (EN) await contexte.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
    const page = await contexte.newPage();
    page.setDefaultTimeout(30_000);
    page.on("pageerror", (e) => erreurs.push(e.message));
    await inscrireDansLaPage(page, `variantes-comptees-${nom}-${Date.now()}@example.com`, "planche-variantes-comptees-ci-123", base);
    await page.waitForURL(/\/(accueil|projets)$/);
    await page.goto(`${base}/sandbox`);
    await page.locator("[data-planche-vue] canvas").waitFor({ timeout: 60_000 });
    await page.waitForFunction(() => !!window.fadiPlanche);
    await semer(page, { texte: JSON.stringify({ format: "sandbox-planche-brouillon/1", enregistreA: new Date().toISOString(), modele }), id: mursDuModele(modele)[0].occurrence });
    return { contexte, page };
  };
  const panneau = async (page, id) => {
    if ((await page.evaluate(() => window.fadiPlanche.panneau())) === id) return;
    await page.locator(`[data-planche-panneau-icone='${id}']`).evaluate((e) => e.click());
    await page.locator(`[data-planche-panneau='${id}']`).waitFor();
  };
  const ligne = (page) => page.locator("[data-planche-variante-comptee]");
  const dit = (nom) => `${EN ? "Variant: " : "Variante : "}${nom}`;
  /** Nom du CSV des métrés téléchargé. */
  const csv = async (page) => (await Promise.all([page.waitForEvent("download"), page.locator("[data-planche-metres-csv]").evaluate((e) => e.click())]))[0].suggestedFilename();
  const total = async (page) => (await page.locator("[data-planche-panneau='locaux']").innerText()).replace(/\s+/g, " ");
  const surface = (n) => new RegExp(`\\b${n}[.,]00`);

  const { contexte, page } = await ouvrir("deux", ok(activerVariante(deux, a.id)).modele);
  await panneau(page, "locaux");
  assert.equal((await ligne(page).innerText()).trim(), dit("A"));
  assert.match(await total(page), surface(24));
  assert(!(await total(page)).includes("Atelier"), "le local de la variante B n'est pas listé dans A");
  await page.screenshot({ path: `${out}/1-locaux-a-${SUITE}.png` });
  for (const id of ["metres", "debit", "chiffrage"]) {
    await panneau(page, id);
    assert.equal((await ligne(page).innerText()).trim(), dit("A"), id);
    if (id === "metres") await page.locator("[data-planche-panneau='metres'] select").first().selectOption({ index: 1 });
    if (id === "metres") await page.screenshot({ path: `${out}/2-metres-a-${SUITE}.png` });
    if (id === "metres") assert.match(await csv(page), /-A\.csv$/);
  }
  // Plan de vol et grille de visite : la base et A seulement.
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+M");
  await page.locator("[data-planche-deux-temps-commande='plan-de-vol']").waitFor();
  await page.keyboard.press("f");
  await page.locator("[data-planche-panneau='plan-de-vol']").waitFor();
  const stations = async (p) => (await p.locator("[data-planche-vol-plan]").allInnerTexts()).join(" ");
  assert.match(await stations(page), /Séjour[\s\S]*Bureau/);
  assert(!(await stations(page)).includes("Atelier"), "le plan de vol ne visite pas le local de B");
  assert.equal((await ligne(page).innerText()).trim(), dit("A"));
  await page.screenshot({ path: `${out}/6-plan-de-vol-a-${SUITE}.png` });
  // Les réserves n'ont pas de bouton dans la colonne.
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+Alt+Shift+Digit8");
  await page.locator("[data-planche-panneau='reserves']").waitFor();
  const visites = await page.locator("[data-planche-panneau='reserves'] .c5-opr select").first().locator("option").allInnerTexts();
  assert.equal(visites.length, 3, visites.join());
  assert(!visites.join(" ").includes("Atelier"));
  // Un panneau qui ne compte rien n'a pas la ligne.
  await panneau(page, "balises");
  assert.equal(await ligne(page).count(), 0);
  // Export IFC structuré : la variante est écrite au-dessus du bouton, et dans le fichier.
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("u");
  const ifc = page.locator("[data-planche-ifc]");
  await ifc.waitFor();
  assert.equal((await ligne(page).innerText()).trim(), dit("A"));
  // Les nombres annoncés sont ceux du fichier.
  assert.match((await page.locator("[data-planche-panneau='ifc-structure']").innerText()).replace(/\s+/g, " "), /IfcSpace 2 /);
  assert.equal(await page.locator(".c3-echanges span").first().innerText(), "2");
  await page.screenshot({ path: `${out}/3-export-ifc-a-${SUITE}.png` });
  const [recu] = await Promise.all([page.waitForEvent("download"), ifc.locator("[data-planche-commande='exporter-ifc']").first().evaluate((e) => e.click())]);
  const texte = readFileSync(await recu.path(), "utf8");
  assert.equal(texte.split("=IFCSPACE(").length - 1, 2);
  assert(texte.includes("'Variante : A'"), "la variante est nommée dans le fichier IFC");
  // Fenêtre « Exporter » (OBJ, STL, glTF).
  await page.evaluate(() => document.querySelector("[data-planche-panneau] .canevas-fermer")?.click());
  await page.locator("[data-planche-menu-ouvrir]").first().evaluate((e) => e.click());
  await page.locator('[data-planche-menu-item="exporter"]').evaluate((e) => e.click());
  await page.locator("[data-planche-exporter='obj']").first().evaluate((e) => e.click());
  await page.locator("[data-planche-panneau='echange-export']").waitFor();
  assert.equal((await ligne(page).innerText()).trim(), dit("A"));
  await page.screenshot({ path: `${out}/4-exporter-a-${SUITE}.png` });
  // Retour à la base par le sélecteur : un clic, tout suit.
  await page.locator("[data-planche-variante-choix='base']").evaluate((e) => e.click());
  await panneau(page, "locaux");
  await page.waitForFunction(() => document.querySelector("[data-planche-variante-comptee]")?.getAttribute("data-planche-variante-comptee") === "base");
  assert.equal((await ligne(page).innerText()).trim(), dit("Base"));
  assert.match(await total(page), surface(12));
  assert(!(await total(page)).includes("Bureau"));
  assert.match(await total(page), EN ? /1 of 1 room evaluated/ : /1 local évalué sur 1/);
  await page.screenshot({ path: `${out}/5-locaux-base-${SUITE}.png` });
  await contexte.close();

  // Plan de vol accepté dans B, relu dans A : l'arrêt de B est dit dans la liste et sauté à la lecture, le plan accepté reste entier.
  const plan = proposerPlanDeVol(deux).plan;
  const autre = await ouvrir("vol", ok(activerVariante(accepterPlanDeVol(deux, plan), a.id)).modele);
  await autre.page.locator("[data-planche-vue]").focus();
  await autre.page.keyboard.press("Control+Shift+Space");
  await autre.page.keyboard.press("Shift+M");
  await autre.page.locator("[data-planche-deux-temps-commande='plan-de-vol']").waitFor();
  await autre.page.keyboard.press("f");
  await autre.page.locator("[data-planche-plan-de-vol='edition']").waitFor();
  assert.equal(await autre.page.locator("[data-planche-vol-plan]").count(), plan.plans.length);
  assert((await autre.page.locator("[data-planche-plan-de-vol]").innerText()).includes(EN ? "in another variant" : "dans une autre variante"));
  await autre.page.locator("[data-planche-commande='lire-plan-de-vol']").evaluate((e) => e.click());
  await autre.page.locator("[data-planche-plan-de-vol='lecture']").waitFor();
  assert.equal(await autre.page.locator("[data-planche-vol-plan]").count(), plan.plans.length - 1);
  assert(!(await autre.page.locator("[data-planche-plan-de-vol]").innerText()).includes("Atelier"));
  await autre.page.locator("[data-planche-vol-arreter]").evaluate((e) => e.click());
  await autre.page.locator("[data-planche-plan-de-vol='edition']").waitFor();
  assert.equal(await autre.page.locator("[data-planche-vol-plan]").count(), plan.plans.length);
  assert.equal(await autre.page.evaluate(() => window.fadiPlanche.modele().annotations.planDeVol.plans.length), plan.plans.length);
  await autre.contexte.close();

  const nue = await ouvrir("nue", seule);
  await panneau(nue.page, "locaux");
  assert.match(await total(nue.page), surface(12));
  await panneau(nue.page, "metres");
  await nue.page.locator("[data-planche-panneau='metres'] select").first().selectOption({ index: 1 });
  assert.doesNotMatch(await csv(nue.page), /-(A|Base)\.csv$/);
  assert.equal(await ligne(nue.page).count(), 0, "sans variante, aucune ligne");
  await nue.contexte.close();
  assert.deepEqual(erreurs, []);
  console.log("Variante comptée : 24 m² dans A, 12 m² dans la base, B jamais comptée ; ligne présente dans les panneaux et les exports ; IFC de A à 2 locaux, variante nommée ; aucune erreur JavaScript.");
} finally {
  await browser.close();
}
