/**
 * Recette LOD-4c sur le build servi par l'API : sous-sections des tableaux dans l'écran Tableaux de l'Atelier et sur
 * les feuilles. Projet d'essai créé ici (deux dalles trouées, deux feuilles A1 : synthèse, portes). FR et EN à 1280
 * et 390 px : titre, note, lignes de dalle et de contour, empreinte avec sous-sections ; un tableau sans sous-section
 * n'en montre aucune. Feuilles : sous-section dessinée, PDF et SVG servis égaux à la composition du paquet ; la feuille
 * sans sous-section garde les entrées d'empreinte d'avant LOD-4c (octets
 * face à main : sous-sections-feuille.test.ts).
 *
 *   BASE_URL=http://localhost:3001 node apps/web/e2e/atelier-sous-sections.mjs
 * (le modèle est chargé par tsImport : le lanceur E2E_DEFAUT appelle node sans --import=tsx).
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { tsImport } from "tsx/esm/api";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const {
  CONTRAT_COMMANDES, composerFeuilleDefinition, csvTableau, empreinteAvecSousSections, empreinteDe, entreesVersionnees, genererTableau, pdfFeuille,
  svgFeuille, VERSION_CALCUL_DESSINS,
} = await tsImport("../../../packages/atelier-model/src/index.ts", import.meta.url);

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT ?? "docs/atelier/captures";
const AXE_SCRIPT = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const stamp = Date.now();
const p = (x, y) => ({ x, y, frame: "local", unit: "m" });
const rect = (x, y, l, h) => [p(x, y), p(x + l, y), p(x + l, y + h), p(x, y + h)];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const ctx0 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page0 = await ctx0.newPage();
  await inscrireDansLaPage(page0, `lod4c-${stamp}@example.com`, "atelier-pass-123", BASE);
  await page0.waitForURL(/\/(projets|accueil)/);
  const projet = { nom: "Témoin sous-sections", code: "LOD4C" };
  const cree = await page0.request.post(`${BASE}/projects`, { data: { code: projet.code, name: projet.nom } });
  assert.equal(cree.status(), 201);
  const pid = (await cree.json()).id;
  const api = `${BASE}/projects/${pid}/atelier`;
  const lot = await page0.request.post(`${api}/commands`, { data: { requestId: `lod4c-${stamp}`, baseRevision: 0, contract: CONTRAT_COMMANDES, label: "LOD-4c témoin", commands: [
    // Libellés de l’auteur qui ressemblent à des textes d’interface ou à des décimales : jamais traduits.
    { type: "niveau.creer", params: { id: "rez", nom: "Projet", elevation: 0, hauteur: 3 } },
    { type: "niveau.creer", params: { id: "e1", nom: "Étage 1", elevation: 3, hauteur: 3 } },
    { type: "dalle.creer", params: { id: "d1", niveauId: "rez", nom: "Dalle 1,2", contour: rect(0, 0, 10, 12), trous: [rect(1, 1, 1.5, 3), rect(5, 5, 1, 2)], epaisseur: { value: 0.25, unit: "m" } } },
    { type: "dalle.creer", params: { id: "d2", niveauId: "e1", nom: "Dalle étage", contour: rect(0, 0, 10, 8), trous: [rect(2, 2, 2, 2), rect(3, 3, 2, 2)], epaisseur: { value: 0.25, unit: "m" } } },
    { type: "feuille.creer", params: { id: "fa", titre: "Quantités", numero: "A-901", format: "A1", orientation: "paysage" } },
    { type: "feuille.placerTableau", params: { id: "fa", type: "synthese", x: 40, y: 560 } },
    { type: "feuille.creer", params: { id: "fb", titre: "Portes", numero: "A-902", format: "A1", orientation: "paysage" } },
    { type: "feuille.placerTableau", params: { id: "fb", type: "portes", x: 40, y: 560 } },
  ] } });
  assert.equal(lot.status(), 200, await lot.text());
  const { modele, revision } = await (await page0.request.get(`${api}/model`)).json();
  const synthese = genererTableau(modele, "synthese");
  const ss = synthese.sousSections?.[0];
  assert.equal(ss?.titre, "Trous de dalle");
  assert.equal(ss.lignes.length, 6, "deux dalles, deux contours chacune");
  const etat = await ctx0.storageState();
  await ctx0.close();

  // Écran Tableaux : FR et EN, 1280 et 390 px.
  for (const langue of ["fr", "en"]) {
    for (const largeur of [1280, 390]) {
      const fr = langue === "fr";
      const ctx = await browser.newContext({ storageState: etat, viewport: { width: largeur, height: largeur > 400 ? 900 : 844 }, acceptDownloads: true });
      await ctx.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
      const page = await ctx.newPage();
      const erreurs = [];
      page.on("pageerror", (e) => erreurs.push(e.message));
      await page.goto(`${BASE}/projets/${pid}?module=atelier`);
      await page.locator('.barre-sync[data-etat="enregistre"]').waitFor({ timeout: 60000 });
      await page.locator(".barre-mode button", { hasText: /^Documents$/ }).click();
      await page.locator('button.docs-item[data-tableau="synthese"]').click();
      const section = page.locator('[data-sous-section="Trous de dalle"]');
      await section.waitFor({ timeout: 30000 });
      assert.equal((await section.locator("h3").textContent()).trim(), fr ? "Trous de dalle" : "Slab openings");
      assert.match(await section.locator(".docs-note").textContent(), fr ? /^Détail de lecture, hors total et hors CSV\. Une ligne par dalle, puis une ligne par contour\.$/ : /^Reading detail, not in the total or the CSV\. One row per slab, then one row per outline\.$/);
      assert.equal(await section.locator("tbody tr").count(), ss.lignes.length);
      assert.equal(await section.locator("tbody tr.docs-regroupement").count(), 2, "une ligne de regroupement par dalle");
      assert.equal(await section.locator("thead th").count(), ss.colonnes.length);
      assert.equal(await section.locator("tbody td.ne").count(), ss.lignes.flat().filter((v) => v === null).length, "« non évaluée » pour chaque valeur absente");
      if (!fr) assert.ok((await section.textContent()).includes("Openings touching or overlapping"), "signalement traduit");
      const premiere = section.locator("tbody tr").first().locator("td");
      assert.deepEqual([await premiere.nth(0).textContent(), await premiere.nth(1).textContent()], ["Projet", "Dalle 1,2 (d1)"], "libellés de l’auteur tels quels");
      assert.equal(await premiere.nth(0).getAttribute("translate"), "no");
      assert.equal(await section.locator('tbody td[translate="no"]').count(), ss.lignes.flat().filter((v, i) => typeof v === "string" && i % ss.colonnes.length < 3).length);
      assert.equal(await section.getByRole("region").getAttribute("aria-label"), fr ? "Tableau défilant : Trous de dalle" : "Scrollable table: Slab openings");
      const metas = page.locator('[data-detail="tableau"] .docs-meta code');
      assert.equal(await metas.nth(0).textContent(), synthese.empreinte, "empreinte du tableau seul inchangée");
      assert.equal(await page.locator("[data-empreinte-sous-sections] code").textContent(), empreinteAvecSousSections(synthese));
      assert.notEqual(empreinteAvecSousSections(synthese), synthese.empreinte);
      assert.match(await page.locator("[data-empreinte-sous-sections]").textContent(), fr ? /^1 sous-section rendue, empreinte avec sous-sections / : /^1 sub-section shown, fingerprint with sub-sections /);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, "aucun défilement horizontal de la page");
      await section.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${OUT}/lod4c-tableaux-${langue}-${largeur}.png` });
      if (fr && largeur === 1280) {
        await page.addScriptTag({ path: AXE_SCRIPT });
        const violations = await page.evaluate(async () => {
          // eslint-disable-next-line no-undef
          const r = await axe.run(document.querySelector('[data-detail="tableau"]'), { resultTypes: ["violations"] });
          return r.violations.filter((v) => v.impact === "critical" || v.impact === "serious").map((v) => `${v.id} ${v.nodes[0]?.target}`);
        });
        assert.deepEqual(violations, [], "axe : aucune violation critique ou sérieuse");
      }
      // Tableau sans sous-section : rien de nouveau.
      await page.locator('button.docs-item[data-tableau="portes"]').click();
      await page.locator('[data-detail="tableau"] h2', { hasText: fr ? "Tableau des portes" : /door/i }).waitFor();
      assert.equal(await page.locator("[data-sous-section]").count(), 0);
      assert.equal(await page.locator("[data-empreinte-sous-sections]").count(), 0);

      // Feuille : la sous-section est dessinée sous le tableau placé, l'empreinte est celle de la composition.
      const fa = composerFeuilleDefinition(modele, "fa", revision, projet);
      await page.locator('button.docs-item[data-feuille="fa"]').click();
      // Aperçu traduit par le traducteur de l'interface comme les autres textes de la feuille ; le fichier servi reste en français.
      await page.waitForFunction((titre) => document.querySelector('[data-detail="feuille"] .docs-svg svg')?.textContent?.includes(titre), fr ? "Trous de dalle" : "Slab openings", { timeout: 60000 });
      assert.equal(await page.locator('[data-detail="feuille"] .docs-meta code').first().textContent(), fa.empreinte);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
      await page.screenshot({ path: `${OUT}/lod4c-feuille-${langue}-${largeur}.png` });
      assert.deepEqual(erreurs, []);
      console.log(`✓ LOD-4c ${langue} · ${largeur} px : sous-section à l'écran (${ss.lignes.length} lignes, empreintes), absente du tableau des portes, dessinée sur la feuille`);
      await ctx.close();
    }
  }

  // Sorties servies : égales à la composition du paquet ; la sous-section n'existe que sur la feuille qui la rend.
  const ctx = await browser.newContext({ storageState: etat });
  const lire = async (chemin) => {
    const r = await ctx.request.get(`${BASE}/projects/${pid}/documents/atelier/${chemin}`);
    assert.equal(r.status(), 200, chemin);
    return Buffer.from(await r.body());
  };
  for (const id of ["fa", "fb"]) {
    const f = composerFeuilleDefinition(modele, id, revision, projet);
    const svg = await lire(`feuilles/${id}.svg`);
    const pdf = await lire(`feuilles/${id}.pdf`);
    assert.ok(svg.equals(Buffer.from(svgFeuille(f))), `${id}.svg servi = composition du paquet`);
    assert.ok(pdf.equals(Buffer.from(pdfFeuille(f))), `${id}.pdf servi = composition du paquet`);
    assert.equal(pdf.subarray(0, 8).toString("latin1"), "%PDF-1.4");
    assert.equal(svg.toString("utf8").includes("Trous de dalle"), id === "fa");
    assert.equal("sousSections" in f.tableaux[0], id === "fa");
  }
  const fb = composerFeuilleDefinition(modele, "fb", revision, projet);
  const params = modele.definitions["fb"].params;
  // Entrées d'avant LOD-4c, sans rien des sous-sections. La version du calcul des dessins s'y ajoute comme à toute feuille.
  const entrees = { params, vues: [], projet, tableaux: [["portes", genererTableau(modele, "portes").empreinte]] };
  assert.equal(empreinteDe(entreesVersionnees(entrees, "1")), empreinteDe(entrees), "première version du calcul : empreinte d'avant LOD-4c");
  assert.equal(fb.empreinte, empreinteDe(entreesVersionnees(entrees, VERSION_CALCUL_DESSINS)), "feuille sans sous-section : entrées d'avant LOD-4c");
  const csv = (await lire("tableaux/synthese.csv")).toString("utf8");
  assert.equal(csv, csvTableau(synthese));
  assert.ok(!csv.includes("Trous de dalle"), "CSV inchangé, sans sous-section");
  await ctx.close();
  console.log("✓ LOD-4c sorties : SVG et PDF servis égaux au paquet, sous-section seulement sur la feuille qui la rend, CSV sans sous-section");
} finally {
  await browser.close();
}
