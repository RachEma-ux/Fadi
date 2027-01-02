#!/usr/bin/env node
/**
 * Studio 05 en anglais (QA-33) : les sept onglets et les seize familles d'Analyser, toutes sections ouvertes, dans trois
 * états : aucune étude, étude mesurée et publiée, couches retirées. Vraie API et vraie base, aucune réponse simulée. Un
 * texte d'interface resté en français, une page qui déborde ou un texte coupé fait échouer la recette. EN 1280 et 390.
 *
 * Données fictives au large dans l'Atlantique. La base (`DATABASE_URL`, locale et jetable) ne sert qu'à retirer les couches.
 *
 *   BASE_URL=http://localhost:3001 DATABASE_URL=postgresql://… OUT=atelier-captures/studio05-anglais \
 *     node apps/web/e2e/studio05-anglais.mjs
 */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import pg from "pg";
import { chromium } from "playwright";
import { appelant, etudeDeSitePubliee, NOMS_PRIVES } from "./lib-envoi-mesures.mjs";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { releverFrancais } from "./lib-releve-anglais.mjs";
import { listeFamilles } from "./lib-sections-pliees.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/studio05-anglais";
const BASE_DE_DONNEES = process.env.DATABASE_URL ?? "";
if (!["localhost", "127.0.0.1"].includes(new URL(BASE_DE_DONNEES).hostname)) throw new Error("DATABASE_URL doit désigner une base locale jetable");
mkdirSync(OUT, { recursive: true });

const NOM = "Étude de site fictive";
const ONGLETS = ["globe-map", "cadrer", "donnees", "analyser", "comparer", "presenter", "livrer"];
const FAMILLES = 16;
/** Ce que la recette a saisi : des données, affichées telles quelles dans les deux langues. */
const SAISIS = [...NOMS_PRIVES, NOM, "Question fictive ?", "Conclusion SECRETE", "Projet fictif", "Opportunité"];

const sql = new pg.Client({ connectionString: BASE_DE_DONNEES });
await sql.connect();
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const constats = new Map();
const constater = (ou, quoi) => constats.set(quoi, [...(constats.get(quoi) ?? []), ou]);

async function jouer(largeur) {
  const contexte = await navigateur.newContext({ viewport: { width: largeur, height: largeur < 500 ? 844 : 900 }, serviceWorkers: "block" });
  const email = `anglais-${largeur}-${randomUUID().slice(0, 8)}@example.test`;
  assert.equal((await inscrireAvecContexte(contexte.request, BASE, { email, password: randomBytes(18).toString("hex") })).status, 201);
  await contexte.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
  const page = await contexte.newPage();
  page.on("pageerror", (e) => constater(String(largeur), "erreur de page : " + e.message));
  const studio = page.locator(".analyse-sites");
  let ecrans = 0, lus = 0;

  async function relever(ou) {
    // Une section ouverte peut lire le serveur et en montrer d'autres, pliées : ouvrir jusqu'à ce qu'il n'en reste plus.
    for (let i = 0; i < 6; i++) {
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(200);
      if (!await page.evaluate(() => { const pliees = document.querySelectorAll(".analyse-sites details:not([open])"); for (const d of pliees) d.open = true; return pliees.length; })) break;
    }
    const releve = await releverFrancais(page, ".analyse-sites", SAISIS);
    ecrans++;
    lus += releve.lus;
    for (const t of releve.restes) constater(`${ou}, ${largeur}`, "en français : " + t);
    for (const d of await page.evaluate(() => {
      const sortie = [];
      if (document.documentElement.scrollWidth > innerWidth) sortie.push(`page large de ${document.documentElement.scrollWidth} px pour ${innerWidth}`);
      for (const e of document.querySelectorAll(".analyse-sites *")) {
        if (!e.checkVisibility() || e.closest("svg") || ![...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim())) continue;
        // Libellé gardé pour les lecteurs d'écran seulement : boîte d'un pixel au plus, masquée par clip-path.
        const boite = e.getBoundingClientRect();
        if (boite.width <= 1 && boite.height <= 1 && getComputedStyle(e).clipPath !== "none") continue;
        if (/hidden|clip/.test(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 1) sortie.push(`texte coupé : « ${e.textContent.trim().slice(0, 60)} »`);
      }
      return sortie;
    })) constater(`${ou}, ${largeur}`, d);
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: `${OUT}/${ou.replaceAll(" ", "-")}-${largeur}.png`, fullPage: true });
  }

  async function parcourir(etat) {
    for (const onglet of ONGLETS) {
      await studio.locator(`nav a[href$="${onglet === "globe-map" ? "analyse-sites" : "onglet=" + onglet}"]`).click();
      await studio.locator(`.as-page[data-onglet="${onglet}"]`).waitFor();
      if (onglet === "analyser") {
        for (let f = 0; f < FAMILLES; f++) {
          await (await listeFamilles(studio)).locator("button").nth(f).click();
          await relever(`${etat} analyser ${String(f + 1).padStart(2, "0")}`);
        }
      } else if (onglet === "presenter") {
        const modes = studio.getByRole("tab");
        for (let m = 0, n = await modes.count(); m < n; m++) { await modes.nth(m).click(); await relever(`${etat} presenter ${m + 1}`); }
        if (!await modes.count()) await relever(`${etat} presenter`);
      } else await relever(`${etat} ${onglet}`);
    }
  }

  // --- 1. Aucune étude ouverte.
  await page.goto(BASE + "/studio/analyse-sites");
  await studio.waitFor();
  await parcourir("vide");

  // --- 2. Une étude mesurée, rattachée et publiée, puis rouverte ; sa publication est affichée.
  const etude = await etudeDeSitePubliee(appelant({ request: contexte.request }, BASE), "EN-" + randomUUID().slice(0, 6));
  await etude.publier(0);
  await page.goto(BASE + "/studio/analyse-sites?onglet=cadrer");
  const etudes = studio.locator("[data-etudes-section]");
  await etudes.locator(":scope > summary").click();
  await etudes.locator("select option").filter({ hasText: NOM }).waitFor({ state: "attached" });
  await etudes.locator("select").selectOption({ label: NOM });
  await etudes.getByRole("button", { name: "Open", exact: true }).first().click();
  await studio.locator("header").getByText(NOM, { exact: true }).waitFor();
  await parcourir("etude");
  const voir = studio.getByRole("button", { name: "View", exact: true });
  await voir.click();
  await studio.locator(".as-livrer-apercu").getByText("Conclusion SECRETE", { exact: true }).waitFor();
  await relever("etude publication");

  // --- 3. Ses couches sont retirées : motifs de refus et états « indisponible ».
  await sql.query(`UPDATE geodata_versions v SET etat = 'retiree', retiree_le = now(), motif_retrait = 'Test'
    FROM geodata_espaces e JOIN users u ON u.id = e.proprietaire_id WHERE v.espace_id = e.id AND v.etat = 'publiee' AND u.email = $1`, [email]);
  await voir.click();
  await studio.locator('[data-livrer-section="publications"]').getByRole("alert").waitFor();
  await relever("retiree refus");
  await parcourir("retiree");
  await contexte.close();
  console.log(`en ${largeur} : ${ecrans} écrans, ${lus} textes lus`);
  assert.ok(ecrans > 60 && lus > 3000, "relevé trop court pour couvrir les sept onglets");
}

try {
  await Promise.all([1280, 390].map(jouer));
} finally {
  await navigateur.close();
  await sql.end();
}
for (const [quoi, ou] of constats) console.log(`✗ ${quoi} (${ou.slice(0, 3).join(" ; ")}${ou.length > 3 ? ` ; ${ou.length} écrans` : ""})`);
assert.equal(constats.size, 0, `${constats.size} constat(s) sur Studio 05 en anglais`);
console.log("Studio 05 QA-33 : sept onglets et seize familles en anglais, dans trois états.");
