/**
 * Recette O60 / O61 (22.12.2026) : « Importer un catalogue sourcé » et « Famille de pièces » dans l'inspecteur de
 * l'Atelier, ouverts par la palette (aucun raccourci). Modèle vide sans valeur ; fichier refusé (toutes les lignes
 * fautives, 20 au plus à l'écran, le total à part, aucune écriture) ; fichier valable → aperçu des vraies valeurs, une
 * commande, annulable ; famille : paramètres, tailles, valeurs calculées avec leur unité, taille active enregistrée avec
 * la famille, motif en clair. Fichiers de recette fictifs (« Document de recette »), aucune valeur de Fadi.
 * FR et EN, 1280 et 390 ; cibles de 44 px ; captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 node apps/web/e2e/atelier-catalogues-familles.mjs
 */
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT ?? "docs/atelier/captures";
let echecs = 0;
const check = (nom, ok, detail = "") => { console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`); if (!ok) echecs++; };

const ENTETE = "designation;forme;hauteur_mm;largeur_mm;epaisseur_ame_mm;epaisseur_aile_mm;masse_kg_m;source;edition;page";
const fautif = [ENTETE, ...Array.from({ length: 23 }, (_, i) => `RECETTE ${i + 1};I;${100 + i};50;;;;Document de recette (fictif);;p. ${i + 1}`), "RECETTE X;I;abc;50;;;;Document de recette (fictif);2026;p. 30"].join("\n");
const valable = [ENTETE, "RECETTE A;I;120;60;;;;Document de recette (fictif);édition 2026;p. 1", "RECETTE B;I;140;70;;;;Document de recette (fictif);édition 2026;p. 2", "RECETTE C;H;160;160;;;;Document de recette (fictif);édition 2026;p. 3"].join("\n");

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const erreursPage = [];

async function petitesCibles(page, sel) {
  return page.$$eval(`${sel} button, ${sel} select, ${sel} input:not([type=radio]):not([type=file]), ${sel} summary, ${sel} .dp-bouton, ${sel} .dp-radio`, (l) =>
    l.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.height < 43.5 || r.width < 43.5); }).map((e) => `${e.tagName}.${e.className}:${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`));
}

for (const langue of ["fr", "en"]) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, acceptDownloads: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => erreursPage.push(e.message));
  const api = async (m, chemin, data) => { const r = await page.request[m](`${BASE}${chemin}`, data === undefined ? undefined : { data }); return { status: r.status(), body: await r.json().catch(() => null) }; };
  if (langue === "en") { await page.goto(`${BASE}/inscription`); await page.locator("[data-choix-langue]").selectOption("en"); await page.waitForFunction(() => document.documentElement.lang === "en"); }
  await inscrireDansLaPage(page, `o60-${langue}-${Date.now()}@example.com`, "catalogues-recette-123", BASE);
  await page.waitForURL(/\/(projets|accueil)/);
  const reference = (await api("post", "/examples/p118-exemple-complet/import")).body.id;
  const pid = (await api("post", `/projects/${reference}/copies`, { name: `O60 ${langue}` })).body.id;
  const modele = async () => (await api("get", `/projects/${pid}/atelier/model`)).body.modele;
  await page.goto(`${BASE}/projets/${pid}?module=atelier`);
  await page.waitForSelector(".plan2d .plan-objets [data-objet]", { timeout: 30000 });
  const outil = async (terme, cible) => {
    for (let essai = 0; essai < 3; essai++) {
      await page.keyboard.press("Escape").catch(() => {});
      await page.locator(".plan2d").first().click({ position: { x: 5, y: 5 } }).catch(() => {});
      await page.keyboard.press("Control+k");
      if (!(await page.locator(".palette-champ").waitFor({ timeout: 5000 }).then(() => true, () => false))) continue;
      await page.locator(".palette-champ").fill(terme);
      await page.waitForTimeout(300);
      await page.keyboard.press("Enter");
      if (await page.locator(cible).waitFor({ state: "attached", timeout: 5000 }).then(() => true, () => false)) return;
    }
  };

  // ——— O60 ———
  await outil(langue === "fr" ? "importer un catalogue" : "catalogue", "[data-outil-catalogue-source]");
  const cat = page.locator("[data-outil-catalogue-source]");
  await cat.waitFor({ timeout: 15000 });
  check(`${langue} · O60 : l'outil s'ouvre par la palette, sans raccourci`, await cat.isVisible());
  const [dl] = await Promise.all([page.waitForEvent("download"), cat.locator("[data-catalogue-modele]").click()]);
  const modeleTexte = readFileSync(await dl.path(), "utf8");
  check(`${langue} · modèle vide : l'en-tête seul, aucune valeur`, modeleTexte.trim() === ENTETE && dl.suggestedFilename() === "profils-acier.csv", JSON.stringify(modeleTexte));
  check(`${langue} · consigne des colonnes en gris (pas d'alerte)`, (await cat.locator("[data-catalogue-consigne]").evaluate((e) => getComputedStyle(e).color)) !== "rgb(154, 52, 18)");
  const rev0 = (await api("get", `/projects/${pid}/atelier/model`)).body.revision;
  await cat.locator("[data-catalogue-fichier]").setInputFiles({ name: "recette-fautif.csv", mimeType: "text/csv", buffer: Buffer.from(fautif) });
  await page.locator("[data-catalogue-refus]").waitFor();
  check(`${langue} · refus : le total des lignes fautives (24)`, (await page.locator("[data-catalogue-refus]").getAttribute("data-catalogue-refus")) === "24");
  check(`${langue} · refus : 20 lignes au plus à l'écran`, (await page.locator("[data-catalogue-refus-ligne]").count()) === 20);
  check(`${langue} · refus : vraies valeurs du fichier citées`, /RECETTE 1 ; I ; 100/.test(await page.locator("[data-catalogue-refus-ligne]").first().textContent()));
  check(`${langue} · refus : Importer reste inactif, rien n'est écrit`, (await cat.locator("[data-catalogue-importer]").isDisabled()) && (await api("get", `/projects/${pid}/atelier/model`)).body.revision === rev0);
  if (langue === "en") check("en · refus : motif en anglais, sans nom de colonne technique", /Edition \(date\) empty/.test(await page.locator("[data-catalogue-refus-ligne]").first().textContent()), await page.locator("[data-catalogue-refus-ligne]").first().textContent());
  await page.locator("[data-catalogue-refus]").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/O60-${langue}-1280-refus.png` });
  await cat.locator("[data-catalogue-fichier]").setInputFiles({ name: "recette-valable.csv", mimeType: "text/csv", buffer: Buffer.from(valable) });
  await page.locator("[data-catalogue-apercu]").waitFor();
  check(`${langue} · aperçu : vraies valeurs du fichier`, /RECETTE A/.test(await page.locator("[data-catalogue-apercu]").textContent()));
  await cat.locator("[data-catalogue-nom]").fill("Catalogue de recette");
  await page.screenshot({ path: `${OUT}/O60-${langue}-1280-apercu.png` });
  await cat.locator("[data-catalogue-importer]").click();
  await page.waitForFunction(async () => true);
  await page.locator("[data-catalogue-importe]").waitFor();
  await page.waitForTimeout(1500);
  const cats = Object.values((await modele()).definitions).filter((d) => d.classe === "catalogue");
  check(`${langue} · import : une définition, 3 lignes sourcées, domaine Structure`, cats.length === 1 && cats[0].params.lignes.length === 3 && cats[0].params.ontologie === "structure" && cats[0].params.lignes.every((l) => l.source.edition === "édition 2026"));
  check(`${langue} · petites cibles (catalogue, 1280)`, (await petitesCibles(page, "[data-outil-catalogue-source]")).length === 0, (await petitesCibles(page, "[data-outil-catalogue-source]")).join(" ; "));

  // ——— O61 ———
  await outil(langue === "fr" ? "famille de pièces" : "part family", "[data-outil-famille-pieces]");
  const fam = page.locator("[data-outil-famille-pieces]");
  await fam.waitFor({ timeout: 15000 });
  await fam.locator("[data-famille-nom]").fill("Équerre de recette");
  await fam.locator("[data-famille-parametre-nom]").first().fill("a");
  await fam.locator("[data-famille-parametre-formule]").first().fill("10");
  await fam.locator("[data-famille-parametre-unite]").first().fill("mm");
  await fam.locator("[data-famille-parametre-ajouter]").click();
  await fam.locator("[data-famille-parametre-nom]").nth(1).fill("b");
  await fam.locator("[data-famille-parametre-formule]").nth(1).fill("c * 2");
  await fam.locator("[data-famille-parametre-unite]").nth(1).fill("mm");
  await page.locator("[data-famille-motif='inconnu']").waitFor();
  check(`${langue} · famille : formule qui cite un paramètre absent → motif en clair, Enregistrer inactif`, await fam.locator("[data-famille-enregistrer]").isDisabled());
  await fam.locator("[data-famille-parametre-formule]").nth(1).fill("a * 2");
  for (const [t, a] of [["M6", "6"], ["M8", "8"]]) {
    await fam.locator("[data-famille-taille-ajouter]").click();
    await fam.locator("[data-famille-taille-nom]").last().fill(t);
    await fam.locator("[data-famille-taille]").last().locator("[data-famille-valeur='a']").fill(a);
  }
  await fam.locator("[data-famille-taille='M8'] [data-famille-taille-active]").check();
  const calc = (await fam.locator("[data-famille-taille='M8'] [data-famille-calcule='b']").textContent()).trim();
  check(`${langue} · valeur calculée avec son unité (b de M8)`, /^= 16 mm$/.test(calc), calc);
  await fam.locator("[data-famille-enregistrer]").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/O61-${langue}-1280.png` });
  await fam.locator("[data-famille-enregistrer]").click();
  await page.locator("[data-famille-enregistree]").waitFor();
  await page.waitForTimeout(1500);
  const f = Object.values((await modele()).definitions).find((d) => d.classe === "famille");
  check(`${langue} · un seul bouton enregistre la famille et sa taille active`, f?.params.active === "M8" && f.params.configurations.M6.a === 6 && f.params.parametres.b.expression === "a * 2" && f.params.parametres.b.unite === "mm");
  check(`${langue} · petites cibles (famille, 1280)`, (await petitesCibles(page, "[data-outil-famille-pieces]")).length === 0, (await petitesCibles(page, "[data-outil-famille-pieces]")).join(" ; "));

  // ——— 390 ———
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  const onglet = page.locator(".atelier-n-onglets button").filter({ hasText: langue === "fr" ? "Inspecteur" : "Inspector" });
  if (await onglet.count()) await onglet.first().click();
  check(`${langue} · 390 : pas de défilement horizontal de la page`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await fam.locator("[data-famille-choix]").selectOption({ label: "Équerre de recette" });
  await fam.locator("[data-famille-taille='M6'] [data-famille-taille-active]").check();
  await page.locator("[data-famille-effets]").waitFor();
  check(`${langue} · changer de taille active prévient (pièces posées : 0)`, (await page.locator("[data-famille-effets]").getAttribute("data-famille-effets")) === "0");
  await fam.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/O61-${langue}-390.png`, fullPage: false });
  check(`${langue} · petites cibles (famille, 390)`, (await petitesCibles(page, "[data-outil-famille-pieces]")).length === 0, (await petitesCibles(page, "[data-outil-famille-pieces]")).join(" ; "));
  await outil(langue === "fr" ? "importer un catalogue" : "catalogue", "[data-outil-catalogue-source]");
  if (await onglet.count()) await onglet.first().click();
  await cat.waitFor();
  await cat.locator("[data-catalogue-fichier]").setInputFiles({ name: "recette-fautif.csv", mimeType: "text/csv", buffer: Buffer.from(fautif) });
  await page.locator("[data-catalogue-refus]").waitFor();
  await cat.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/O60-${langue}-390.png`, fullPage: false });
  check(`${langue} · petites cibles (catalogue, 390)`, (await petitesCibles(page, "[data-outil-catalogue-source]")).length === 0, (await petitesCibles(page, "[data-outil-catalogue-source]")).join(" ; "));
  await ctx.close();
}
check("aucune erreur de page", erreursPage.length === 0, erreursPage.join(" | "));
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette O60 / O61 : tout est vert.");
process.exit(echecs ? 1 : 0);
