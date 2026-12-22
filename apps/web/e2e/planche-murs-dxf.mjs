/**
 * Extension plomada, M3 : murs depuis un DXF vectoriel. Menu Importer, fichier lu, calques cochés à la main, recherche
 * hors du fil principal, champs de pose vides qui bloquent avec leur motif, acceptation une à une (un pas chacune),
 * annulation qui remet la proposition en attente, « Accepter les restantes » confirmé, puis téléphone 390 px.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const out = process.env.OUT ?? "atelier-captures/planche-murs-dxf";
const fixture = JSON.parse(readFileSync(new URL("./fixtures/planche-ajuster-dynamique.json", import.meta.url), "utf8"));
const id = "recette-murs-dxf";
mkdirSync(out, { recursive: true });

/** Plan d'essai en mm : trois murs de 200 mm (dont un avec une porte à arc de battant), un calque de cotes à ignorer. */
function dxf() {
  const e = [];
  const ligne = (calque, x1, y1, x2, y2) => e.push("0", "LINE", "8", calque, "10", x1, "20", y1, "11", x2, "21", y2);
  // Mur bas, de 0 à 6000, avec une porte de 900 entre 2000 et 2900.
  ligne("A-MUR", 0, 0, 2000, 0); ligne("A-MUR", 2900, 0, 6000, 0);
  ligne("A-MUR", 0, 200, 2000, 200); ligne("A-MUR", 2900, 200, 6000, 200);
  ligne("A-MUR", 2000, 0, 2000, 200); ligne("A-MUR", 2900, 0, 2900, 200);
  e.push("0", "ARC", "8", "A-MUR", "10", 2000, "20", 200, "40", 900, "50", 0, "51", 90);
  // Mur gauche et mur droit.
  ligne("A-MUR", 0, 200, 0, 4000); ligne("A-MUR", 200, 200, 200, 4000);
  ligne("A-MUR", 5800, 200, 5800, 4000); ligne("A-MUR", 6000, 200, 6000, 4000);
  ligne("A-COTE", 0, -500, 6000, -500);
  e.push("0", "TEXT", "8", "A-COTE", "10", 3000, "20", -600, "1", "6000");
  return ["0", "SECTION", "2", "HEADER", "9", "$INSUNITS", "70", 4, "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES", ...e, "0", "ENDSEC", "0", "EOF"].join("\n");
}

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  const ctx = await navigateur.newContext({ viewport: { width: 1440, height: 960 }, locale: "fr-CH" });
  const p = await ctx.newPage(), erreurs = [];
  p.on("pageerror", (x) => erreurs.push(x.message));
  await inscrireDansLaPage(p, `murs-dxf-${Date.now()}@example.com`, randomBytes(18).toString("hex") + "A9!", base);
  await p.waitForURL(/\/(accueil|projets)$/);
  const r = await ctx.request.put(`${base}/sandbox/planches/${id}`, { data: { nom: "Murs depuis un DXF", modele: fixture.modele, versionBase: 0, operations: [] } });
  assert(r.ok(), `${r.status()} ${await r.text()}`);
  await p.goto(`${base}/sandbox`);
  await p.waitForFunction(() => !!window.fadiPlanche);
  await p.locator("[data-planche-menu-ouvrir]").click();
  await p.locator("[data-planche-menu-item='ouvrir']").click();
  await p.locator(`[data-planche-ouvrir-compte='${id}']`).or(p.locator(`[data-planche-ouvrir='${id}']`)).first().click();
  await p.waitForFunction((x) => !!window.fadiPlanche?.modele().racine.occurrences[x], fixture.source);
  const murs = () => p.evaluate(() => Object.values(window.fadiPlanche.modele().annotations?.murs ?? {}));

  // Entrée : Importer > Murs depuis un DXF… ; le panneau choisit son fichier.
  await p.locator("[data-planche-menu-ouvrir]").click();
  await p.locator("[data-planche-menu-item='importer']").click();
  await p.locator("[data-planche-importer='murs-dxf']").click();
  const panneau = p.locator("[data-planche-murs-dxf]");
  await panneau.waitFor();
  await panneau.locator("input[type=file]").setInputFiles({ name: "plan-rdc.dxf", mimeType: "application/dxf", buffer: Buffer.from(dxf()) });
  await panneau.locator("[data-planche-murs-dxf-nom]").filter({ hasText: "plan-rdc.dxf · mm" }).waitFor();

  // Rien n'est coché : la recherche est bloquée avec son motif.
  assert.equal(await panneau.locator("[data-planche-murs-dxf-chercher]").isDisabled(), true);
  await panneau.locator("[data-planche-murs-dxf-section='calques'] summary").click();
  await panneau.locator("[data-planche-murs-dxf-calque='A-MUR']").check();
  await panneau.locator("[data-planche-murs-dxf-ignorees]").filter({ hasText: "arcs 1" }).waitFor();
  // L'écart s'ouvre vide (réglage de recherche, non deviné).
  assert.equal(await panneau.locator("[data-planche-murs-dxf-saisie='ecart']").inputValue(), "");
  await panneau.locator("[data-planche-murs-dxf-section='recherche'] summary").click();
  await panneau.locator("[data-planche-murs-dxf-saisie='ecart']").fill("5");
  await panneau.locator("[data-planche-murs-dxf-chercher]").click();
  await panneau.locator("[data-planche-murs-dxf-propositions]").waitFor();
  const proposes = Number(await panneau.locator("[data-planche-murs-dxf-propositions]").getAttribute("data-planche-murs-dxf-propositions"));
  assert.equal(proposes, 3);
  await panneau.locator("[data-planche-murs-dxf-baie='porte']").waitFor();
  await p.screenshot({ path: `${out}/bureau-propositions.png` });

  // Hauteur vide : Accepter bloqué avec son motif.
  assert.equal(await panneau.locator("[data-planche-murs-dxf-accepter]").isDisabled(), true);
  await panneau.locator("[data-planche-murs-dxf-motif-pose]").waitFor();
  await panneau.locator("[data-planche-murs-dxf-section='pose'] summary").click();
  await panneau.locator("[data-planche-murs-dxf-saisie='hauteur']").fill("2,6");
  await panneau.locator("[data-planche-murs-dxf-saisie='baieHauteur']").fill("2,1");
  await panneau.locator("[data-planche-murs-dxf-saisie='baieAllege']").fill("0");
  const avant = (await murs()).length;
  await panneau.locator("[data-planche-murs-dxf-accepter]").click();
  await p.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === n + 1, avant);
  assert.ok((await murs()).some((m) => m.provenance === "dxf"), "le mur accepté garde « proposé depuis un DXF »");

  // Annuler : la proposition repasse en attente.
  await p.keyboard.press("Control+z");
  await p.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === n, avant);
  await panneau.locator("[data-planche-murs-dxf-compte]").filter({ hasText: "acceptées : 0" }).waitFor();

  // Accepter les restantes : un seul pas.
  await panneau.locator("[data-planche-murs-dxf-restantes]").click();
  await p.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === n + 3, avant);
  await p.keyboard.press("Control+z");
  await p.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === n, avant);

  // Téléphone, 390 px : sections pliées, grands boutons, confirmation de « Accepter les restantes ».
  await p.setViewportSize({ width: 390, height: 844 });
  const h = await panneau.locator("[data-planche-murs-dxf-accepter]").evaluate((b) => b.getBoundingClientRect().height);
  assert.ok(h >= 44, `bouton Accepter de ${h} px`);
  await panneau.locator("[data-planche-murs-dxf-restantes]").click();
  await panneau.locator("[data-planche-murs-dxf-confirmer]").waitFor();
  await p.screenshot({ path: `${out}/telephone-confirmer.png` });
  await panneau.locator("[data-planche-murs-dxf-confirmer-non]").click();
  assert.equal((await murs()).length, avant);
  assert.deepEqual(erreurs, []);
  console.log("M3 : murs depuis un DXF, calques cochés, champs vides bloquants, un pas par mur, annulation, restantes, 390 px.");
} finally {
  await navigateur.close();
}
