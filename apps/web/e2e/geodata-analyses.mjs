/** X-228 · Analyses du territoire dans la fiche (GWS-123, PLA-103, PLA-114 à 117, PLA-121). Base jetable locale migrée,
 * API construite, GEODATA_IMPORT_AUTO=non. Même amorçage que geodata-src6c.mjs : édition synthétique, aucune donnée
 * publiée ; les analyses sans donnée qualifiée doivent dire « non évalué » et ce qui manque. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import pg from "pg";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const racine = fileURLToPath(new URL("../../../", import.meta.url));
const base = process.env.BASE_URL ?? "http://localhost:3001";
const sortie = process.env.OUT ?? "test-results";
mkdirSync(sortie, { recursive: true });
const url = new URL(process.env.DATABASE_URL);
assert([url.hostname, new URL(base).hostname].every(h => ["localhost", "127.0.0.1"].includes(h)));
assert.equal(process.env.GEODATA_IMPORT_AUTO, "non");
const db = new pg.Client({ connectionString: url.href });
const cli = (cmd, ...args) => execFileSync("npm", ["run", "-s", cmd, "--workspace=@fadi/api", "--", ...args], { cwd: racine, encoding: "utf8" });
const lire = p => JSON.parse(readFileSync(join(racine, p), "utf8"));
const sha = contenu => createHash("sha256").update(contenu).digest("hex");
const id = Date.now().toString(36);
const compte = "x228-" + id + "@example.test";
const dossier = mkdtempSync(join(tmpdir(), "x228-"));
const f = lire("apps/api/test-corpus/geodata/synthetique-unites.fiche.json");
const objets = lire("apps/api/test-corpus/geodata/synthetique-unites.geojson");
f.cle = "x228-" + id;
f.couche.titre = f.cle;
objets.features[0].properties.nom = "Témoin " + id;
// Second indicateur fabriqué (valeurs du jeu synthétique), pour le scénario de la densité abandonnée.
objets.features.forEach((x, i) => { x.properties.temoin_b = i + 1; });
f.indicateurs.push({ ...f.indicateurs[0], propriete: "temoin_b", titre: "Témoin B", motifSiAbsente: null });
const geo = JSON.stringify(objets);
f.version.empreinte = sha(geo);
f.version.fichier = "unites.geojson";
async function fichier(nom, contenu, role, edition) {
  writeFileSync(join(dossier, nom), contenu);
  await db.query(`INSERT INTO geodata_fichiers(chemin, role, source_cle, type_media, taille, empreinte, contenu)
    VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (chemin) DO NOTHING`,
    [f.cle + "/" + edition + "/" + nom, role, f.cle, nom.endsWith(".csv") ? "text/csv" : "application/json",
      Buffer.byteLength(contenu), sha(contenu), Buffer.from(contenu)]);
}
let temoinB = "";
const ANALYSES = ["statistiques", "climat", "vent", "mobilite", "environnement", "barometre"];
const navigateur = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] }));
try {
  await db.connect();
  const page = await navigateur.newPage();
  await inscrireDansLaPage(page, compte, "geodata-recette-123", base);
  await page.waitForURL(/\/(accueil|projets)/);
  for (const role of ["gestionnaire-donnees", "responsable-publication"]) cli("geodata:role", "--email", compte, "--role", role);
  await fichier("unites.geojson", geo, "donnees", "commun");
  await fichier("fiche.json", JSON.stringify(f), "fiche", "1");
  cli("geodata:import-reference", "--fiche", join(dossier, "fiche.json"), "--preparateur", compte, "--publier-par", compte);
  const { rows: [ind] } = await db.query(`SELECT i.id FROM geodata_indicateurs i JOIN geodata_couches c ON c.id = i.couche_id
    JOIN geodata_versions v ON v.id = c.version_id JOIN geodata_sources s ON s.id = v.source_id WHERE s.cle = $1 AND i.titre = 'Témoin B'`, [f.cle]);
  temoinB = ind.id;
  // Routes : forme commune, jamais de valeur sans donnée qualifiée.
  for (const a of ["climat", "vent", "mobilite", "barometre"]) {
    const reponse = await page.request.get(base + "/geodata/api/analyses-territoire/" + a);
    assert.equal(reponse.status(), 200, a + " " + (await reponse.text()).slice(0, 300));
    const r = await reponse.json();
    assert.equal(r.forme, "geodata.analyse/1", a);
    for (const x of r.rubriques) if (x.etat === "non évalué") assert.equal(x.valeur, null, a + " " + x.id);
  }
  // Environnement : l'objet est désigné par son code, dans le corps de la demande.
  assert.equal((await page.request.get(base + "/geodata/api/analyses-territoire/environnement?lon=1&lat=1")).status(), 404);
  assert.equal((await page.request.post(base + "/geodata/api/analyses-territoire/environnement", { data: { lon: 1, lat: 1 } })).status(), 400);
  console.log("✓ Routes : forme commune geodata.analyse/1, « non évalué » sans valeur, environnement désigné par l'objet");

  for (const [langue, ne, nr, manque] of [["fr", "non évalué", "non réglementaire", "Ce qui manque"], ["en", "not evaluated", "non-regulatory", "What is missing"]]) {
    for (const largeur of [390, 1280]) {
      const p = await navigateur.newPage({ viewport: { width: largeur, height: largeur === 390 ? 844 : 900 }, deviceScaleFactor: 2 });
      await p.goto(base + "/inscription");
      await p.locator("[data-choix-langue]").selectOption(langue);
      await p.waitForFunction(l => document.documentElement.lang === l, langue);
      await inscrireDansLaPage(p, largeur + langue + compte, "geodata-recette-123", base, { dejaSurLaPage: true });
      await p.waitForURL(/\/(accueil|projets)/);
      // Requêtes des analyses relevées : environnement lu seulement à l'ouverture de sa section, par l'objet.
      const adresses = [];
      p.on("request", r => { if (r.url().includes("/analyses-territoire/")) adresses.push(r.method() + " " + r.url()); });
      // Liste des éditions du climat en échec une fois : alerte et nouvelle tentative.
      let echecs = 0;
      await p.route("**/analyses-territoire/climat/editions", route => (echecs++ === 0 ? route.fulfill({ status: 500, body: "{}" }) : route.continue()));
      // Densité : la recette retient la réponse du premier indicateur jusqu'au changement de choix.
      let liberer;
      const retenue = new Promise(suite => { liberer = suite; });
      await p.route("**/analyses-territoire/statistiques", async route => {
        const corps = route.request().postDataJSON();
        if (corps.operation === "densite-km2" && corps.zone.indicateurId !== temoinB) await retenue;
        await route.continue().catch(() => {}); // demande déjà abandonnée par la page
      });
      await p.goto(base + "/geodata");
      await p.locator("[data-gd-loupe]").click();
      const recherche = p.locator("[data-gd-recherche]");
      await recherche.fill(objets.features[0].properties.nom);
      await recherche.press("Enter");
      await p.locator("[data-gd-resultat='001']").first().click();
      const section = p.locator("[data-gd-fiche='001'] [data-gd-analyses]");
      await section.waitFor();
      // Six sections pliées, chacune avec sa ligne de résumé lue, et une flèche.
      await p.waitForFunction(() => [...document.querySelectorAll("[data-gd-analyse-resume]")].every(e => !/^(Lecture|Reading)/.test(e.textContent)));
      if (langue === "en") await p.waitForFunction(() => [...document.querySelectorAll("[data-gd-analyse-resume]")].every(e => !/évalu/.test(e.textContent)));
      const etats = await section.locator("[data-gd-analyse]").evaluateAll(ds => ds.map(d => ({ cle: d.dataset.gdAnalyse, ouvert: d.open,
        resume: d.querySelector("[data-gd-analyse-resume]").textContent, fleche: !!d.querySelector("summary .gd-analyse-chevron svg"),
        hauteur: d.querySelector("summary").getBoundingClientRect().height })));
      assert.deepEqual(etats.map(e => e.cle), ANALYSES);
      for (const e of etats) {
        assert.equal(e.ouvert, false, e.cle);
        assert.ok(e.fleche, e.cle);
        assert.ok(e.hauteur >= 44, e.cle + " " + e.hauteur);
        assert.ok(!/\(s\)/.test(e.resume), e.resume);
      }
      const resume = Object.fromEntries(etats.map(e => [e.cle, e.resume]));
      assert.equal(resume.climat, langue === "fr" ? "3 rubriques non évaluées" : "3 items not assessed");
      assert.equal(resume.vent, langue === "fr" ? "3 rubriques non évaluées" : "3 items not assessed");
      assert.equal(resume.environnement, langue === "fr" ? "Lu à l'ouverture, au centre de l'objet" : "Read on opening, at the centre of the object");
      assert.deepEqual(adresses.filter(a => a.includes("/environnement")), []); // éditions comprises
      // Climat ouvert : trois rubriques « non évalué », motif et pièces manquantes repliées derrière une flèche.
      await section.locator("[data-gd-analyse='climat'] > summary").click();
      const climat = section.locator("[data-gd-analyse='climat']");
      assert.equal(await climat.locator("[data-gd-analyse-rubrique]").count(), 3);
      assert.equal(await climat.locator("[data-gd-analyse-valeur]").count(), 0);
      await climat.locator(".gd-badge-neutre", { hasText: ne }).nth(2).waitFor();
      assert.equal(await climat.locator(".gd-badge-neutre", { hasText: ne }).count(), 3);
      await climat.locator("[data-gd-analyse-editions-erreur]").waitFor();
      // L'avis s'efface dès le début de la relecture : la réponse, et non sa disparition, prouve le second appel.
      const relue = p.waitForResponse(r => r.url().includes("/analyses-territoire/climat/editions") && r.status() === 200);
      await climat.locator("[data-gd-analyse-editions-reessayer]").click();
      await relue;
      await climat.locator("[data-gd-analyse-editions-erreur]").waitFor({ state: "detached" });
      assert.equal(echecs, 2);
      const manques = climat.locator("[data-gd-analyse-manques]").first();
      assert.ok((await manques.locator("summary").textContent()).startsWith(manque));
      await manques.locator("summary").click();
      assert.ok(await manques.locator("li").count() > 0);
      // Le badge « non évalué » n'est pas rouge (gris neutre).
      const couleur = await climat.locator(".gd-badge-neutre").first().evaluate(e => getComputedStyle(e).color);
      assert.equal(couleur, "rgb(87, 112, 121)");
      // Environnement : mention « non réglementaire » sur la section et à côté de chaque rubrique.
      await section.locator("[data-gd-analyse='environnement'] > summary").click();
      const envi = section.locator("[data-gd-analyse='environnement']");
      await envi.locator("summary .gd-badge-neutre", { hasText: nr }).waitFor();
      const lecturesEnv = adresses.filter(a => /\/environnement(\?|$)/.test(a));
      assert.ok(lecturesEnv.length >= 1 && lecturesEnv.every(a => a.startsWith("POST ")), lecturesEnv.join());
      assert.deepEqual(adresses.filter(a => /[?&](lon|lat)=/.test(a)), []);
      assert.equal(await envi.locator("[data-gd-analyse-mention]").count(), await envi.locator("[data-gd-analyse-rubrique]").count());
      if (langue === "en") {
        const francais = await section.evaluate(s => [...s.querySelectorAll("summary, strong, .gd-badge, p")].map(e => e.textContent)
          .filter(t => /\b(évalué|rubrique|Climat|Mobilité|manque)\b/.test(t)));
        assert.deepEqual(francais, []);
      }
      // Densité : changer d'indicateur avant la réponse abandonne le calcul ; le résultat nomme son indicateur.
      const stats = section.locator("[data-gd-analyse='statistiques']");
      await stats.locator("> summary").click();
      const choix = stats.locator("[data-gd-analyse-indicateur]");
      const options = await choix.locator("option").evaluateAll(os => os.map(o => ({ v: o.value, t: o.textContent })).filter(o => o.v));
      const a = options.find(o => o.v !== temoinB), b = options.find(o => o.v === temoinB);
      await choix.selectOption(a.v);
      const finie = r => r.url().endsWith("/analyses-territoire/statistiques") && r.postDataJSON().operation === "densite-km2";
      const terminee = Promise.race(["requestfinished", "requestfailed"].map(e => p.waitForEvent(e, { predicate: finie })));
      await stats.locator("[data-gd-analyse-calculer]").click();
      await choix.selectOption(b.v);
      liberer();
      await terminee;
      await p.evaluate(() => new Promise(f => requestAnimationFrame(() => requestAnimationFrame(f))));
      assert.equal(await stats.locator("[data-gd-analyse-densite]").count(), 0, "réponse tardive affichée");
      await stats.locator("[data-gd-analyse-calculer]").click();
      await stats.locator(`[data-gd-analyse-densite='${b.v}'] [data-gd-analyse-rubrique]`).first().waitFor();
      assert.equal(await stats.locator("[data-gd-analyse-densite-titre]").textContent(), b.t);
      assert.equal(await stats.locator("[data-gd-analyse-densite]").count(), 1);
      // Le résultat écrit ses termes : numérateur (indicateur publié) et dénominateur (surface en km²), chacun avec sa source.
      const densite = stats.locator(`[data-gd-analyse-densite='${b.v}']`);
      for (const terme of ["numerateur", "denominateur"]) assert.equal(await densite.locator(`[data-gd-analyse-rubrique='${terme}']`).count(), 1, terme);
      assert.match(await densite.locator("[data-gd-analyse-rubrique='denominateur']").innerText(), /km²/);
      assert.match(await densite.locator("[data-gd-analyse-rubrique='denominateur']").innerText(), langue === "en" ? /Denominator/ : /Dénominateur/);
      // Deux termes lus et pas de résultat : le motif dit la cause (période, dénominateur nul), jamais « mesure absente ».
      const resultatDensite = await densite.locator("[data-gd-analyse-rubrique='densite-km2']").innerText();
      console.log(`  densité ${langue} : ${resultatDensite.replace(/\s+/g, " ")}`);
      assert.doesNotMatch(resultatDensite, /Mesure absente ou incomplète|Measure missing or incomplete/);
      await densite.evaluate(e => e.scrollIntoView({ block: "start" }));
      await p.screenshot({ path: join(sortie, `geodata-statistiques-${largeur}-${langue}.png`) });
      // Image de l'écran réel : section Climat en haut de la fiche, pièces manquantes ouvertes.
      await climat.evaluate(e => e.scrollIntoView({ block: "start" }));
      await p.screenshot({ path: join(sortie, `geodata-analyses-${largeur}-${langue}.png`) });
      await p.close();
      console.log(`✓ ${langue} · ${largeur} px : six sections pliées avec flèche et résumé, « ${ne} » neutre, ${manque}, mention « ${nr} »`);
    }
  }
} finally {
  await navigateur.close();
  await db.end();
  rmSync(dossier, { recursive: true, force: true });
}
