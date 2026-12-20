/** Recette LOD-5 sur une instance d'essai locale autorisée : BASE_URL=http://localhost:3001 node apps/web/e2e/atelier-bcf-lod5.mjs
 * (le modèle est chargé par tsImport : le lanceur E2E_DEFAUT appelle node sans --import=tsx). */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { ouvrirExports } from "./lib-barre.mjs";
import { tsImport } from "tsx/esm/api";

const { appliquerLot, atelierIfcProduitsBcf, exporterBcf, guidStable, importerBcf, lireZip, zipStocke } = await tsImport("../../../packages/atelier-model/src/index.ts", import.meta.url);

if (!process.env.BASE_URL) throw new Error("BASE_URL d’essai local requis.");
const adresse = new URL(process.env.BASE_URL);
if (!["localhost", "127.0.0.1", "[::1]"].includes(adresse.hostname)) throw new Error("Recette réservée à une instance locale.");
const base = adresse.origin, stamp = Date.now();
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const ctx = await navigateur.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  await inscrireDansLaPage(page, `lod5-${stamp}@example.com`, "atelier-pass-123", base);
  await page.waitForURL(/\/(projets|accueil)/);
  const cree = await page.request.post(`${base}/projects`, { data: { code: "LOD5", name: "Témoin temporaire BCF" } });
  assert.equal(cree.status(), 201);
  const pid = (await cree.json()).id;
  const api = `${base}/projects/${pid}/atelier`;
  const projet = { id: pid, nom: "Témoin temporaire BCF", code: "LOD5" };
  const p = (x, y) => ({ x, y, frame: "local", unit: "m" });
  const m = (value) => ({ value, unit: "m" });
  const rendu = (requestId, baseRevision, commands) => ({ requestId, baseRevision, commands, contract: "atelier-commands/3", label: "LOD-5 témoin" });
  const lot = await page.request.post(`${api}/commands`, { data: rendu("lod5-geometrie", 0, [
    { type: "niveau.creer", params: { id: "n", nom: "RDC", elevation: 0, hauteur: 3 } },
    { type: "mur.tracer", params: { id: "m1", niveauId: "n", a: p(0, 0), b: p(4, 0), epaisseur: m(0.2), hauteur: m(3) } },
  ]) });
  assert.equal(lot.status(), 200);
  const lu = await page.request.get(`${api}/model`);
  assert.equal(lu.status(), 200);
  const { modele, nativeId, revision } = await lu.json();
  assert.equal(revision, 1);
  assert.ok(nativeId);
  const source = { flux: "atelier", projet: pid, modele: nativeId, revision };
  const camera = { position: { x: 2, y: -3, z: 4 }, cible: { x: 0, y: 0, z: 1 } };
  const id = "source-vue";
  const temoin = appliquerLot(modele, rendu("vue-fixture", revision, [{ type: "vue3d.enregistrer",
    params: { id, nom: "BCF LOD-5", camera, liaisonBcf: { source, objets: ["m1"] } },
  }])).etat;
  const horodatage = new Date(0).toISOString();
  const produits = atelierIfcProduitsBcf(modele, { projet, horodatage, revision });
  assert.ok(produits.get("m1"));
  const preuves = [{ source, produits }];
  const fichier = zipStocke(exporterBcf(temoin, { projet, preuves, horodatage, auteur: "recette", champDeVision: 45 }).fichiers);
  await page.goto(`${base}/projets/${pid}?module=atelier`);
  await page.locator('.barre-sync[data-etat="enregistre"]').waitFor();
  await page.getByRole("button", { name: "3D", exact: true }).click();
  await page.locator("[data-vues-3d] > summary").click();
  const input = page.locator("[data-import-bcf]");
  const importBcf = () => input.setInputFiles({ name: "lod5.bcfzip", mimeType: "application/octet-stream", buffer: Buffer.from(fichier) });
  await importBcf();
  await page.getByRole("option", { name: "BCF LOD-5", exact: true }).waitFor({ state: "attached" });
  await page.waitForFunction(() => document.querySelector(".barre-sync")?.textContent?.includes("r2"));
  await page.reload();
  await page.waitForFunction(() => document.querySelector(".barre-sync")?.textContent?.includes("r2"));
  if (!(await page.locator("[data-vues-3d]").count())) await page.getByRole("button", { name: "3D", exact: true }).click();
  if ((await page.locator("[data-vues-3d]").getAttribute("open")) === null) await page.locator("[data-vues-3d] > summary").click();
  await page.getByLabel("Vue enregistrée").selectOption({ label: "BCF LOD-5" });
  await importBcf();
  await page.getByText(/BCF : aucun sujet repris/).waitFor();
  const rouvert = await (await page.request.get(`${api}/model`)).json();
  assert.equal(rouvert.revision, 2, "la relecture du même Topic ne réécrit rien");
  assert.deepEqual(rouvert.modele.objets, modele.objets);
  await ouvrirExports(page);
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator('[data-export="bcf"]').click()]);
  const bcf = await lireZip(await readFile(await download.path()));
  const retour = importerBcf(bcf, 10, preuves);
  assert.equal(retour.vues.length, 1);
  assert.deepEqual(retour.vues[0].camera, camera);
  assert.equal(retour.vues[0].liaisonBcf.importee.sujet, guidStable(`vue3d|${pid}|${id}`));
  assert.deepEqual(retour.vues[0].liaisonBcf.objets, ["m1"]);
  assert.deepEqual(retour.vues[0].liaisonBcf.source, source);
  console.log("LOD-5 Atelier : import, réouverture, rejeu idempotent et export exact réussis.");
} finally { await navigateur.close(); }
