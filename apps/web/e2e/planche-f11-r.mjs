/**
 * F11.R — recette de l'existant (Planche, aucun changement de produit).
 * Utiliser une instance et une base de test locales jetables ; inscrit un compte d'essai.
 * BASE_URL=http://localhost:3001 DATABASE_URL=postgresql://localhost/base_jetable node apps/web/e2e/planche-f11-r.mjs
 * CHROMIUM_PATH est facultatif (même convention que les autres recettes Planche).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomBytes, randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const base = new URL(process.env.BASE_URL ?? "http://localhost:3001");
assert.ok(["http:", "https:"].includes(base.protocol) && ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname), "La recette n'est autorisée que sur une instance locale jetable.");
const dbUrl = new URL(process.env.DATABASE_URL ?? "postgresql://invalid.invalid/");
assert.ok(["postgres:", "postgresql:"].includes(dbUrl.protocol) && ["localhost", "127.0.0.1", "[::1]"].includes(dbUrl.hostname), "DATABASE_URL doit désigner la base PostgreSQL locale jetable du serveur de test.");
const paquet = JSON.parse(readFileSync(new URL("../extensions/surfaces-programme/surfaces-programme.fadi-addon.json", import.meta.url), "utf8"));
assert.equal(paquet.fiche.id, "surfaces-programme");
// La CI démarre sans dépôt automatique : rendre le paquet officiel disponible sans changer ses réglages.
const pg = (await import("pg")).default;
const sql = new pg.Client({ connectionString: dbUrl.href });
await sql.connect();
try {
  await sql.query("INSERT INTO addon_packages (addon_id, version, package) VALUES ($1, $2, $3::jsonb) ON CONFLICT (addon_id) DO NOTHING", [paquet.fiche.id, paquet.fiche.version, JSON.stringify(paquet)]);
} finally {
  await sql.end();
}
const { modele, faces, pieces } = JSON.parse(readFileSync(new URL("donnees/planche-f11-r.json", import.meta.url), "utf8"));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const contexte = await browser.newContext({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1, locale: "fr-CH", acceptDownloads: true });
const page = await contexte.newPage();
page.setDefaultTimeout(20000);
const erreurs = [];
page.on("pageerror", e => erreurs.push(e.message));
const conflit = page.locator("[data-planche-serveur-conflit]");
const vue = page.locator("[data-planche-vue]");
const canevas = vue.locator("canvas").first();
const texte = async l => (await l.innerText()).replace(/\s+/g, " ").trim();
const m2 = n => n.toFixed(2).replace(".", ",") + " m²";
const score = (v, n) => {
  assert.notEqual(v, null);
  assert.ok(Math.abs(Number(v) - n) < 1e-9, `attendu ${n}, obtenu ${v}`);
};
async function panneau(id) {
  await page.locator(`[data-planche-panneau-icone="${id}"]`).click();
  await page.waitForFunction(id => window.fadiPlanche.panneau() === id, id);
}
async function choisir(ids) {
  await page.evaluate(ids => window.fadiPlanche.choisir(ids), ids);
  await page.waitForFunction(ids => JSON.stringify([...window.fadiPlanche.selection()].sort()) === JSON.stringify([...ids].sort()), ids);
}
const graine = JSON.stringify({ format: "sandbox-planche-brouillon/1", enregistreA: new Date().toISOString(), modele });

try {
  await inscrireDansLaPage(page, `f11-r-${randomUUID()}@example.com`, randomBytes(12).toString("hex"), base.origin);
  await page.waitForURL(/\/(accueil|projets)$/);
  // L'installation du compte est distincte de la présence du paquet sur la plateforme.
  const endpoint = new URL("/sandbox/preferences/extensions", base);
  const installation = await contexte.request.put(new URL(paquet.fiche.id, endpoint.href + "/").href, {
    headers: { origin: base.origin }, data: { installee: true },
  });
  assert.ok(installation.ok(), `Installation Surfaces : HTTP ${installation.status()} ${await installation.text()}`);
  const lecture = await contexte.request.get(endpoint.href);
  assert.ok(lecture.ok(), `Extensions actives : HTTP ${lecture.status()}`);
  assert.ok((await lecture.json()).extensions.some(x => x.fiche?.id === paquet.fiche.id && x.fiche.version === paquet.fiche.version),
    "Le serveur doit fournir le paquet officiel au compte avant l’ouverture de la Planche.");

  await page.goto(new URL("/sandbox", base).href);
  await canevas.waitFor({ timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.evaluate(v => new Promise((resolve, reject) => {
    const r = indexedDB.open("fadi-local");
    r.onerror = () => reject(r.error);
    r.onsuccess = () => {
      const db = r.result;
      const tx = db.transaction("keyValue", "readwrite");
      tx.objectStore("keyValue").put({ key: "sandbox-planche-brouillon", value: v, updatedAt: new Date().toISOString() });
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
      tx.onabort = tx.onerror;
    };
  }), graine);
  await page.reload();
  await canevas.waitFor({ timeout: 60000 });
  await page.waitForFunction(({ faces, pieces }) => {
    const m = window.fadiPlanche?.modele();
    return m && faces.every(f => m.racine.faces[f.face] && m.annotations.locaux[f.local]) &&
      pieces.every(p => m.racine.occurrences[p.id]);
  }, { faces, pieces });
  assert.equal(await conflit.isVisible(), false, "Le brouillon de recette doit être chargé sans conflit serveur.");

  // Aire › Matériau : clic droit réel sur le sol RDC. L'étage a le même matériau,
  // la troisième face (3 m²) et les profils n'en ont pas : 16 m², pas 12 ni 19.
  const avant = await page.evaluate(() => JSON.stringify(window.fadiPlanche.modele()));
  await page.locator("[data-planche-cadrer]:visible").first().click();
  await choisir([]);
  const e = await page.evaluate(p => window.fadiPlanche.versEcran(p), faces[0].centre);
  assert.ok(Number.isFinite(e?.x) && Number.isFinite(e?.y), "Projection de la face RDC");
  const b = await canevas.boundingBox();
  assert.ok(b && e.x > 0 && e.x < b.width && e.y > 0 && e.y < b.height, "Face du RDC dans le canevas");
  await page.mouse.click(b.x + e.x, b.y + e.y, { button: "right" });
  const menu = page.locator("[data-planche-menu-contextuel]");
  await menu.locator("[data-planche-menu='aire']").click();
  assert.deepEqual(await page.evaluate(() => [...window.fadiPlanche.selection()]), [faces[0].face]);
  await menu.locator("[data-planche-menu='aire-materiau']").click();
  const resultat = page.locator("[data-planche-message]").filter({ hasText: /Aire\s*:\s*16(?:[,.]0+)?\s*m²\s*\(2 face\(s\)\)/ });
  await resultat.waitFor();
  assert.equal(await page.evaluate(() => JSON.stringify(window.fadiPlanche.modele())), avant, "La mesure ne modifie pas la Planche");
  console.log("✓ Aire › Matériau : 16 m², deux faces multi-niveaux, aucune mutation.");

  // Locaux natifs : références, rattachement au niveau, aire et volume calculés.
  await panneau("locaux");
  const locaux = page.locator("[data-planche-locaux]");
  assert.equal(await locaux.locator("[data-planche-local]").count(), 2);
  for (const f of faces) {
    const ligne = locaux.locator(`[data-planche-local="${f.local}"]`);
    assert.equal(await ligne.getAttribute("data-planche-local-etat"), "ferme");
    const cellules = ligne.locator("td");
    assert.deepEqual(await Promise.all([0, 1, 2, 3].map(i => texte(cellules.nth(i)))), [f.numero, f.nom, f.usage, f.niveau]);
    score(await ligne.locator("[data-planche-local-surface]").getAttribute("data-planche-local-surface"), f.aire);
    assert.equal(await texte(cellules.nth(7)), (f.aire * 2.5).toFixed(2).replace(".", ",") + " m³");
  }
  score(await locaux.locator("[data-planche-locaux-total]").getAttribute("data-planche-locaux-total"), 16);
  console.log("✓ Locaux natifs : 2 locaux fermés, RDC 12 m²/30 m³, R+1 4 m²/10 m³.");

  // Liste de débit : regroupement 2×2 m et 1×3 m, ni masse inventée ni mélange hors sélection.
  await vue.focus();
  await page.keyboard.press("Alt+Shift+T");
  await page.waitForFunction(() => window.fadiPlanche.panneau() === "debit");
  const debit = page.locator("[data-planche-debit]");
  await debit.locator("[data-planche-debit-onglet='profiles']").click();
  await debit.locator("[data-planche-debit-portee]").selectOption("tout");
  const lignes = debit.locator("[data-planche-debit-ligne]");
  assert.equal(await lignes.count(), 2);
  const mesures = await lignes.evaluateAll(rows => rows.map(row => {
    const t = i => row.cells[i].textContent.trim();
    return [t(1), Number(t(2)), parseFloat(t(3).replace(",", ".")), parseFloat(t(4).replace(",", ".")), t(7)];
  }).sort((a,b) => a[2] - b[2]));
  assert.deepEqual(mesures, [["Profil F11.R", 2, 2, 4, "non évaluée"], ["Profil F11.R", 1, 3, 3, "non évaluée"]]);
  assert.match(await texte(debit.locator("[data-planche-debit-total]")), /^7(?:[,.]0+)? m$/);
  const deux = lignes.filter({ has: page.locator("td:nth-child(4)", { hasText: /^2(?:[,.]0+)?\s*m$/ }) });
  await deux.click();
  const selection2 = pieces.filter(p => p.longueur === 2).map(p => p.id).sort();
  await page.waitForFunction(ids => JSON.stringify([...window.fadiPlanche.selection()].sort()) === JSON.stringify(ids), selection2);
  await debit.locator("[data-planche-debit-portee]").selectOption("selection");
  assert.equal(await lignes.count(), 1);
  assert.match(await texte(debit.locator("[data-planche-debit-total]")), /^4(?:[,.]0+)? m$/);
  await debit.locator("[data-planche-debit-portee]").selectOption("tout");
  await vue.focus();
  const [exportDeb] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("Alt+Shift+X")]);
  const csvDeb = readFileSync(await exportDeb.path(), "utf8");
  assert.match(csvDeb, /"Total";"2 ligne\(s\)";3;;7;/);
  console.log("✓ Liste de débit profils : 3 pièces, 2 lignes, 7 m, sélection 4 m, CSV concordant.");

  // Surfaces par niveau : le PUT/GET du compte a déjà installé le paquet officiel.
  // Menu › Extensions ne bascule que les extensions livrées, pas les paquets installés.
  // Les déclarations de l'extension et celles des Locaux natifs restent indépendantes.
  await vue.focus();
  await page.keyboard.press("Control+Alt+s");
  const panneauSurfaces = "[data-planche-panneau='extension:surfaces-programme:surfaces']";
  await page.locator(panneauSurfaces).waitFor();
  const cadre = page.frameLocator(`${panneauSurfaces} [data-planche-panneau-cadre]`);
  const declarer = cadre.getByRole("button", { name: /^＋ Déclarer un local$/ });
  await declarer.waitFor();
  assert.equal(await cadre.locator("#lignes tr[data-id]").count(), 0, "L'extension démarre sans déclarations propres aux surfaces.");
  for (const f of faces) {
    await choisir([f.face]);
    await declarer.click();
    const dialogue = page.locator("[data-planche-saisie-extension]");
    for (const champ of ["numero", "nom", "usage", "niveau"]) await dialogue.locator(`[data-saisie-champ="${champ}"]`).fill(f[champ]);
    await dialogue.locator("[data-planche-saisie-valider]").click();
    await dialogue.waitFor({ state: "hidden" });
    await cadre.locator("#lignes tr[data-id]").filter({ hasText: f.nom }).waitFor();
  }
  const groupes = await cadre.locator("#lignes tr.groupe").allTextContents();
  assert.equal(groupes.length, 2);
  for (const f of faces) {
    const g = cadre.locator("#lignes tr.groupe").filter({ hasText: `${f.niveau} · 1 local` });
    assert.ok((await texte(g)).includes(m2(f.aire)));
    const row = cadre.locator("#lignes tr[data-id]").filter({ hasText: f.nom });
    assert.deepEqual((await row.locator("td").allTextContents()).map(s => s.replace(/\s+/g, " ").trim()), [f.numero, f.nom, f.usage, m2(f.aire)]);
  }
  assert.deepEqual((await cadre.locator("#pied td").allTextContents()).map(s => s.trim()), ["Total · 2 locaux", m2(16)]);
  await cadre.getByRole("button", { name: "Exporter le CSV", exact: true }).click();
  const confirmer = page.locator("[data-planche-fichier-extension='enregistrer'] [data-planche-fichier-valider]");
  const [exportSurf] = await Promise.all([page.waitForEvent("download"), confirmer.click()]);
  const csvSurf = readFileSync(await exportSurf.path(), "utf8");
  assert.ok(csvSurf.includes('"RDC";"001";"Salle RDC";"Réunion";12,00') && csvSurf.includes('"R+1";"101";"Salle étage";"Bureau";4,00') && csvSurf.includes('"Total";;"2 locaux";;16,00'), csvSurf);
  assert.deepEqual(erreurs, []);
  console.log("✓ Surfaces par niveau : 2 groupes, 12 + 4 = 16 m², export CSV concordant ; aucune erreur JavaScript.");
} finally {
  await browser.close();
}
