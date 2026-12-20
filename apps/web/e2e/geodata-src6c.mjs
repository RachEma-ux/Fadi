/** SRC-6c · base jetable locale migrée, API construite, GEODATA_IMPORT_AUTO=non.
 * Même amorçage que geodata.mjs. Éditions synthétiques, jamais de données HCP publiées. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import pg from "pg";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const racine = fileURLToPath(new URL("../../../", import.meta.url));
const base = process.env.BASE_URL ?? "http://localhost:3001";
const url = new URL(process.env.DATABASE_URL);
assert([url.hostname, new URL(base).hostname].every(h => ["localhost", "127.0.0.1"].includes(h)));
assert.equal(process.env.GEODATA_IMPORT_AUTO, "non");
const db = new pg.Client({ connectionString: url.href });
const cli = (cmd, ...args) => execFileSync("npm", ["run", "-s", cmd, "--workspace=@fadi/api", "--", ...args], { cwd: racine, encoding: "utf8" });
const lire = p => JSON.parse(readFileSync(join(racine, p), "utf8"));
const sha = contenu => createHash("sha256").update(contenu).digest("hex");
const id = Date.now().toString(36);
const compte = "src6c-" + id + "@example.test";
const dossier = mkdtempSync(join(tmpdir(), "src6c-"));
const f = lire("apps/api/test-corpus/geodata/synthetique-unites.fiche.json");
const objets = lire("apps/api/test-corpus/geodata/synthetique-unites.geojson");
const signes = lire("docs/geodata/sources/hcp-rgph2024-population-communes.json").version.tableau.signes;
f.cle = "src6c-" + id;
f.couche.titre = f.cle;
objets.features[0].properties.nom = "Témoin " + id;
const geo = JSON.stringify(objets);
f.version.empreinte = sha(geo);
f.version.fichier = "unites.geojson";
// Deux grilles volontairement incomplètes. Une déclinaison absente ne porte aucun motif.
f.indicateurs = Array.from({ length: 6 }, (_, i) => ({
  ...f.indicateurs[0], propriete: "v" + i, titre: "Témoin " + i, motifSiAbsente: "non-appariee",
  theme: "Test", famille: i < 3 ? "Croisement" : "Modalités", milieu: i === 2 ? "urbain" : "ensemble",
  sexe: i === 1 || i === 5 ? "masculin" : "ensemble", modalite: i < 3 ? null : "Cas " + i,
}));
async function fichier(nom, contenu, role, edition) {
  writeFileSync(join(dossier, nom), contenu);
  await db.query(`INSERT INTO geodata_fichiers(chemin, role, source_cle, type_media, taille, empreinte, contenu)
    VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (chemin) DO NOTHING`,
    [f.cle + "/" + edition + "/" + nom, role, f.cle, nom.endsWith(".csv") ? "text/csv" : "application/json",
      Buffer.byteLength(contenu), sha(contenu), Buffer.from(contenu)]);
}
async function importer(edition, point, publier) {
  const csv = "code,v0,v1,v2,v3,v4,v5\n001,.,vide,0,.,vide,0\n002,vide\n003,0\n004,…\n005,_\n006,," + edition + "\n";
  f.version.tableau = { fichier: "valeurs.csv", empreinte: sha(csv), signes: { ...signes, ".": point } };
  f.version.libelle = "Synthétique " + edition;
  await fichier("valeurs.csv", csv, "donnees", edition);
  await fichier(point + ".json", JSON.stringify(f), "fiche", edition);
  return cli("geodata:import-reference", "--fiche", join(dossier, point + ".json"), "--preparateur", compte,
    ...(publier ? ["--publier-par", compte] : []));
}
const versions = async () => (await db.query(`SELECT v.id, v.etat, c.id AS couche FROM geodata_versions v
  JOIN geodata_sources s ON v.source_id=s.id JOIN geodata_couches c ON c.version_id=v.id WHERE s.cle=$1 ORDER BY v.libelle`, [f.cle])).rows;
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  await db.connect();
  const page = await navigateur.newPage();
  await inscrireDansLaPage(page, compte, "geodata-recette-123", base);
  await page.waitForURL(/\/(accueil|projets)/);
  for (const role of ["gestionnaire-donnees", "responsable-publication"]) cli("geodata:role", "--email", compte, "--role", role);
  await fichier("unites.geojson", geo, "donnees", "commun");
  const api = async chemin => {
    const res = await page.request.get(base + "/geodata/api/" + chemin);
    assert.equal(res.status(), 200, chemin);
    return res.json();
  };
  const fiche = couche => "couches/" + couche + "/objets/001";
  await importer(1, "non-publiee", true);
  const ancien = await versions();
  const historique = (await api(fiche(ancien[0].couche))).indicateurs;
  assert.equal(historique.find(i => i.titre === "Témoin 0").motifAbsence, "non-publiee");
  await importer(1, signes["."], true);
  assert.deepEqual(await versions(), ancien);
  await importer(2, signes["."], false);
  const [, v] = await versions();
  assert.equal(v.etat, "preparation");
  assert.equal((await page.request.get(base + "/geodata/api/" + fiche(v.couche))).status(), 404);
  await importer(2, signes["."], true);
  await importer(2, signes["."], true);
  assert.deepEqual(await versions(), [...ancien, { ...v, etat: "publiee" }]);
  assert.deepEqual((await api(fiche(ancien[0].couche))).indicateurs, historique);
  const ind = (await api(fiche(v.couche))).indicateurs.find(i => i.titre === "Témoin 0");
  assert.equal(ind.motifAbsence, "indisponible");
  const attendu = ["indisponible", "non-publiee", null, "sans-objet", "sans-objet", "non-appariee"]
    .map((motifAbsence, i) => ({ code: "00" + (i + 1), valeur: i === 2 ? 0 : null, motifAbsence }));
  const valeurs = (await api("indicateurs/" + ind.id + "/valeurs")).valeurs;
  assert.deepEqual(valeurs.sort((a, b) => a.code.localeCompare(b.code)), attendu);
  const table = await api("couches/" + v.couche + "/table?tri=code&taille=6");
  assert.deepEqual(table.lignes.map(l => ({ code: l.code, ...l.valeurs[ind.id] })), attendu);
  console.log("✓ Import, déduplication, préparation, publication, historique épinglé, fiche, valeurs et table");
  for (const [langue, indisponible, nonPubliee] of [["fr", "Indisponible", "Non publiée"], ["en", "Unavailable", "Not published"]]) {
    const p = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    await p.goto(base + "/inscription");
    await p.locator("[data-choix-langue]").selectOption(langue);
    await p.waitForFunction(l => document.documentElement.lang === l, langue);
    await inscrireDansLaPage(p, langue + compte, "geodata-recette-123", base, { dejaSurLaPage: true });
    await p.waitForURL(/\/(accueil|projets)/);
    await p.goto(base + "/geodata");
    await p.locator("[data-gd-loupe]").click();
    const recherche = p.locator("[data-gd-recherche]");
    await recherche.fill(objets.features[0].properties.nom);
    await recherche.press("Enter");
    await p.locator("[data-gd-resultat='001']").first().click();
    const article = p.locator("[data-gd-fiche='001']");
    await article.locator("[data-gd-croise]").waitFor({ state: "attached" });
    await p.waitForFunction(m => [...document.querySelectorAll(".gd-fiche abbr")].some(a => a.textContent === m), indisponible);
    await p.evaluate(() => {
      const ouvrir = window.open.bind(window);
      window.open = (...args) => {
        const w = ouvrir(...args);
        w.print = () => { window.copieFiche = w.document.body.innerHTML; };
        return w;
      };
    });
    await article.locator("[data-gd-imprimer]").click();
    const lectures = await p.evaluate(() => {
      const copie = new DOMParser().parseFromString(window.copieFiche, "text/html");
      return [document, copie].map(d => ["[data-gd-croise]", "[data-gd-ventilation]:not([data-gd-croise])"].map(sel =>
        [...d.querySelectorAll(".gd-fiche " + sel + " td")].map(td => [td.textContent.trim(), td.querySelector("abbr")?.title])));
    });
    const absente = langue === "fr" ? "Non évaluée" : "Not evaluated";
    for (const [croise, ventilation] of lectures) {
      assert.deepEqual(croise.map(c => c[0]), ["0", absente, indisponible, nonPubliee]);
      assert.deepEqual(ventilation.map(c => c[0]), [indisponible, absente, nonPubliee, absente, absente, "0"]);
      for (const [texte, titre] of [...croise, ...ventilation]) {
        if (texte === indisponible) assert.ok(titre.includes(indisponible), titre);
        if (texte === nonPubliee) assert.ok(titre.includes(langue === "fr" ? "non publiée" : "not published"), titre);
        if (texte === absente) assert.ok(titre.includes(absente), titre);
      }
    }
    console.log("✓ " + langue + " · tableaux croisé et ventilé, motifs, zéro et copie imprimable");
  }
} finally {
  await navigateur.close();
  await db.end();
  rmSync(dossier, { recursive: true, force: true });
}
