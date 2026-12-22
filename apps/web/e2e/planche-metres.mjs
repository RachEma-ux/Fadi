/**
 * Recette « Métrés » de la Planche (famille F11, lots 0 et 1, point 41 du 29.11.2026 ; maquettes
 * `analyses/familles/F11-Metres/maquettes/f11-lots-0-1-*.png`) :
 * - Ctrl+Maj+Espace, Maj+B, Z ouvre le panneau « Métrés », aussi dans la colonne de droite ;
 * - sélection de 4 objets (volume 8 × 5 × 3, terrasse en une face, table posée deux fois) : une ligne par définition,
 *   table × 2, totaux 103,20 m / 182,32 m² / 121,92 m³, volume de la terrasse « non évalué » avec son motif, total
 *   partiel annoncé, encombrement 12,50 × 5,00 × 3,00 m ;
 * - « Tout le modèle » donne les mêmes totaux ; cliquer une ligne choisit ses objets sans réduire l'ensemble mesuré ;
 * - nomenclatures des matières et des composants en HTML et en Markdown : mêmes nombres que le CSV, noms et non codes ;
 * - CSV au format français ; copie des valeurs ; au téléphone, totaux et cartes ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-metres node apps/web/e2e/planche-metres.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendreSynchroAuRepos } from "./lib-synchro-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-metres";
mkdirSync(OUT, { recursive: true });
const ICI = dirname(fileURLToPath(import.meta.url));
const modele = JSON.parse(readFileSync(join(ICI, "donnees/planche-metres-modele.json"), "utf8"));
const graine = JSON.stringify({ format: "sandbox-planche-brouillon/1", enregistreA: "2026-11-29T00:00:00.000Z", modele });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", acceptDownloads: true, permissions: ["clipboard-read", "clipboard-write"] });
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `metres-${Date.now()}@example.com`, "planche-metres-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
// La page écrit son propre brouillon (vide) peu après son chargement, puis l'envoie au serveur : semer avant cette
// écriture la laisse écraser la graine (rouge de la recette de nuit du 22.12 sur un processeur lent, 0 occurrence après
// rechargement). On attend donc la Planche au repos (dessin écrit ici, envoi accepté et noté) avant de semer.
await attendreSynchroAuRepos(page, { envoiAccepte: true });
// Modèle d'essai semé dans le brouillon de ce navigateur, puis relu.
await page.evaluate((v) => new Promise((ok, ko) => {
  const r = indexedDB.open("fadi-local");
  r.onerror = () => ko(r.error);
  r.onsuccess = () => {
    const tx = r.result.transaction("keyValue", "readwrite");
    tx.objectStore("keyValue").put({ key: "sandbox-planche-brouillon", value: v, updatedAt: new Date().toISOString() });
    tx.oncomplete = () => { r.result.close(); ok(null); };
    tx.onerror = () => ko(tx.error);
  };
}), graine);
await page.reload();
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
// La graine relue (4 occurrences) ou, si le serveur répond par un conflit, son dialogue : la recette garde sa graine
// (« Garder la mienne », jamais celle du serveur, qui n'a pas ces objets), puis vérifie les 4 occurrences.
const quatre = () => !!window.fadiPlanche && Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 4;
await page.waitForFunction(quatre);
// Repos (écrit ici, envoi accepté) ou conflit : l'un des deux, jamais un délai fixe.
await page.waitForFunction(() => {
  if (document.querySelector("[data-planche-serveur-conflit]")) return true;
  const etat = document.querySelector("[data-planche-brouillon][data-sauvegarde]");
  // Envoi de la graine relue accepté (« enregistre »), jamais « inconnu » : sinon l'envoi peut partir après ce contrôle
  // et un conflit tardif recouvrirait le panneau Métrés (même règle que `envoiAccepte`).
  return etat?.getAttribute("data-sauvegarde") === "enregistre" && etat.getAttribute("data-serveur") === "enregistre";
});
const conflit = page.locator("[data-planche-serveur-conflit]");
if (await conflit.count()) {
  // Trace visible (relecture E-27) : un conflit ici signale une note de version perdue, à surveiller s'il revient.
  console.log("ℹ conflit au rechargement : note de version du serveur perdue ; la graine est gardée (« Garder la mienne »)");
  await conflit.locator("[data-planche-serveur-choix='mienne']").click();
  await conflit.waitFor({ state: "detached" });
}
await page.waitForFunction(quatre);

const panneau = page.locator("[data-planche-metres]");
const OBJETS = ["o28", "o39", "o67", "o68"];

// --- Ouverture par le menu par familles ----------------------------------------------------------------------------
await page.evaluate((ids) => window.fadiPlanche.choisir(ids), OBJETS);
await page.locator("[data-planche-vue]").focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+B");
await page.locator("[data-planche-deux-temps-commande='metres']").waitFor();
check("famille Bâtiment : « Z Métrés » listé", (await page.locator("[data-planche-deux-temps-commande='metres'] kbd").innerText()).trim() === "Z");
await page.keyboard.press("z");
await panneau.waitFor();
check("Ctrl+Maj+Espace, Maj+B, Z : panneau « Métrés »", (await page.evaluate(() => window.fadiPlanche.panneau())) === "metres");
check("icône « Métrés » dans la colonne de droite", (await page.locator("[data-planche-panneau-icone='metres']").count()) === 1);
check("en-tête : raccourci affiché", (await page.locator("[data-planche-panneau='metres'] [data-planche-panneau-raccourci]").innerText()).includes("Maj+B, Z"));

// --- Sélection de 4 objets -------------------------------------------------------------------------------------------
const lignes = async () => panneau.locator("tr[data-planche-metres-ligne]").evaluateAll((l) => l.map((e) => e.innerText.replace(/\s+/g, " ").trim()));
const attr = async (sel, a) => panneau.locator(sel).getAttribute(a);
let l = await lignes();
check("une ligne par définition : 3 lignes pour 4 objets", l.length === 3, l.join(" | "));
check("table posée deux fois : une ligne, nombre 2", l.some((x) => x.startsWith("Table composant 2 25,20 m 12,32 m² 1,92 m³")), l.join(" | "));
check("volume principal : 64,00 m, 158,00 m², 120,00 m³", l.some((x) => x.startsWith("Volume principal groupe 1 64,00 m 158,00 m² 120,00 m³")), l.join(" | "));
check("terrasse : volume non évalué", (await attr("tr[data-planche-metres-ligne] td[data-planche-metres-volume='non-evalue']", "data-planche-metres-volume")) === "non-evalue");
check("total des faces 182,32 m²", Math.abs(Number(await attr("[data-planche-metres-total-faces]", "data-planche-metres-total-faces")) - 182.32) < 1e-6);
check("total des volumes 121,92 m³ (partiel)", Math.abs(Number(await attr("[data-planche-metres-total-volume]", "data-planche-metres-total-volume")) - 121.92) < 1e-6);
const motifs = await panneau.locator("[data-planche-metres-motifs]").innerText();
check("motifs : terrasse non solide, 3 objets sur 4", motifs.includes("Terrasse : pas un solide fermé") && motifs.includes("3 objets sur 4"), motifs);
check("encombrement 12,50 × 5,00 × 3,00 m", (await panneau.locator("[data-planche-metres-encombrement]").innerText()).includes("12,50 × 5,00 × 3,00 m"));
await page.screenshot({ path: `${OUT}/1-selection.png` });

// --- Cliquer une ligne : ses objets choisis, l'ensemble mesuré gardé ----------------------------------------------------
await panneau.locator("tr[data-planche-metres-ligne]").filter({ hasText: "Table" }).click();
await page.waitForTimeout(200);
const choix = await page.evaluate(() => [...window.fadiPlanche.selection()].sort());
check("ligne Table : les deux tables choisies dans la vue", JSON.stringify(choix) === JSON.stringify(["o67", "o68"]), JSON.stringify(choix));
check("l'ensemble mesuré reste les 4 objets", (await lignes()).length === 3);

// --- CSV et copie ----------------------------------------------------------------------------------------------------
const [telechargement] = await Promise.all([page.waitForEvent("download"), panneau.locator("[data-planche-metres-csv]").click()]);
const csv = readFileSync(await telechargement.path(), "utf8");
check("CSV : BOM, en-têtes, « ; » et virgule décimale", csv.startsWith("﻿Objet;Genre;Nombre;Arêtes (m);Faces (m²);Volume (m³)"), csv.slice(0, 80));
check("CSV : table × 2, terrasse non évaluée, total", csv.includes("Table;composant;2;25,20;12,32;1,92") && csv.includes("Terrasse;groupe;1;14,00;12,00;non évalué") && csv.includes("Total;;4;103,20;182,32;121,92"), csv);
await panneau.locator("[data-planche-metres-copier]").click();
await panneau.locator("[data-planche-metres-note]").waitFor();
const copie = await page.evaluate(() => navigator.clipboard.readText()).catch(() => "");
check("Copier les valeurs : totaux tabulés, volume partiel explicite", copie.includes("Faces\t182,32 m²") && copie.includes("Volume\t121,92 m³") && copie.includes("Volume de 3 objets sur 4 ; non compté : Terrasse."), copie);

// --- Tout le modèle --------------------------------------------------------------------------------------------------
await panneau.locator("[data-planche-metres-portee]").selectOption("tout");
await page.waitForTimeout(200);
check("tout le modèle : mêmes totaux", Math.abs(Number(await attr("[data-planche-metres-total-faces]", "data-planche-metres-total-faces")) - 182.32) < 1e-6 && (await lignes()).length === 3);
await panneau.locator("[data-planche-metres-portee]").selectOption("selection");
await page.evaluate(() => window.fadiPlanche.choisir([]));
await page.waitForTimeout(200);
check("sélection vide : message, aucune ligne", (await panneau.locator("[data-planche-metres-vide]").count()) === 1);

// --- Commande à bascule : la rouvrir ferme le panneau ----------------------------------------------------------------
await page.locator("[data-planche-vue]").focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+B");
await page.keyboard.press("z");
await page.waitForTimeout(200);
check("Maj+B, Z de nouveau : panneau fermé", (await page.evaluate(() => window.fadiPlanche.panneau())) !== "metres");

// --- Téléphone : totaux puis cartes ----------------------------------------------------------------------------------
await page.setViewportSize({ width: 390, height: 844 });
await page.evaluate((ids) => window.fadiPlanche.choisir(ids), OBJETS);
await page.locator("[data-planche-panneau-icone='metres']").click({ force: true });
await panneau.waitFor();
check("téléphone : tableau masqué, cartes affichées", !(await panneau.locator(".planche-metres-table").isVisible()) && (await panneau.locator(".planche-metres-carte").count()) === 3 && (await panneau.locator(".planche-metres-carte").first().isVisible()));
await page.screenshot({ path: `${OUT}/2-telephone.png` });

// --- F11.2 : onglets natifs, surbrillance et même table en CSV ---------------------------------------------------
await page.setViewportSize({ width: 1440, height: 900 });
await page.locator("[data-planche-f11-onglet='matieres']").click();
const matieres = page.locator("[data-planche-f11-nomenclature='matieres']");
await matieres.locator("[data-planche-f11-portee]").selectOption("tout");
// La graine peint toutes ses faces : aucune ligne « Sans matière » ne doit apparaître (le cas inverse est couvert
// par panneau-nomenclatures.test.tsx). La surbrillance se vérifie sur la ligne Béton.
const beton = matieres.locator("tbody tr").filter({ hasText: "Béton" });
await beton.waitFor();
check("F11.2 : aucune ligne « Sans matière » quand toutes les faces sont peintes", await matieres.locator("[data-planche-f11-matiere='sans']").count() === 0);
const choixMatiere = beton.getByRole("button");
await choixMatiere.click();
check("F11.2 : ligne active sans changer la portée", await choixMatiere.getAttribute("aria-pressed") === "true" &&
  await matieres.locator("[data-planche-f11-portee]").inputValue() === "tout");
await matieres.locator("[data-planche-f11-visibles]").check();
const surbrillanceEffacee = await page.waitForFunction(() => [...document.querySelectorAll("[data-planche-f11-nomenclature='matieres'] tbody button")].every((b) => b.getAttribute("aria-pressed") !== "true"), null, { timeout: 5000 }).then(() => true, () => false);
check("F11.2 : le changement de filtre efface l’ancienne surbrillance", surbrillanceEffacee);
const [csvMat] = await Promise.all([page.waitForEvent("download"), matieres.locator("[data-planche-f11-csv]").click()]);
const texteMat = readFileSync(await csvMat.path(), "utf8");
check("F11.2 : CSV des matières et total", csvMat.suggestedFilename() === "matieres.csv"
  && texteMat.includes("Surface nette (m²)") && texteMat.includes("Béton") && texteMat.includes("Total"));

// --- F11 : les mêmes nomenclatures en HTML et en Markdown ------------------------------------------------------------
/** Télécharge un format et rend son nom et son texte. */
const exporter = async (section, format) => {
  const [f] = await Promise.all([page.waitForEvent("download"), section.locator(`[data-planche-f11-${format}]`).click()]);
  return { nom: f.suggestedFilename(), texte: readFileSync(await f.path(), "utf8") };
};
/** Cellules d'un document HTML exporté, lues sans l'ouvrir dans la page. */
const cellulesHtml = (texte) => page.evaluate((h) => {
  const d = new DOMParser().parseFromString(h, "text/html");
  return { langue: d.documentElement.lang, actif: d.querySelectorAll("script,link,img,iframe").length,
    lignes: [...d.querySelectorAll("tr")].map((r) => [...r.cells].map((c) => c.textContent)) };
}, texte);
const cellulesMarkdown = (texte) => texte.split("\n").filter((x) => x.startsWith("| ")).map((x) => x.slice(2, -2).split(" | "));
const cellulesCsv = (texte) => texte.replace(/^\uFEFF/, "").trim().split(/\r?\n/).map((x) => x.slice(1, -1).split('";"'));
const memes = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const htmlMat = await exporter(matieres, "html");
const mdMat = await exporter(matieres, "markdown");
const luMat = await cellulesHtml(htmlMat.texte);
const attenduMat = cellulesCsv(texteMat);
check("F11 : matières en HTML, mêmes lignes et mêmes nombres que le CSV", htmlMat.nom === "matieres.html" && luMat.langue === "fr"
  && luMat.actif === 0 && memes(luMat.lignes, attenduMat), JSON.stringify(luMat.lignes));
check("F11 : matières en Markdown, mêmes lignes et mêmes nombres que le CSV", mdMat.nom === "matieres.md"
  && memes(cellulesMarkdown(mdMat.texte), attenduMat), mdMat.texte);
await page.locator("[data-planche-f11-onglet='composants']").click();
const composants = page.locator("[data-planche-f11-nomenclature='composants']");
const tableLot = composants.locator("[data-planche-f11-composant]").filter({ hasText: "Table" });
check("F11.2 : la même définition de Table a deux occurrences", (await tableLot.locator("td").first().textContent()).trim() === "2");
await tableLot.locator("summary").click();
check("F11.2 : deux occurrences identifiables dans la ligne", await tableLot.locator("details li button").count() === 2);
const nomsEcran = [...new Set(await tableLot.locator("details li button").allTextContents())];
const csvComp = await exporter(composants, "csv");
const htmlComp = await exporter(composants, "html");
const mdComp = await exporter(composants, "markdown");
const ligneTable = (lignes) => lignes.find((x) => x[0] === "Table");
const occurrencesHtml = ligneTable((await cellulesHtml(htmlComp.texte)).lignes)?.[3];
const occurrencesMd = ligneTable(cellulesMarkdown(mdComp.texte))?.[3];
check("F11 : composants en HTML et en Markdown, les noms affichés à l'écran", nomsEcran.length > 0
  && occurrencesHtml === (nomsEcran.length === 1 ? `${nomsEcran[0]} × 2` : nomsEcran.join(", ")) && occurrencesMd === occurrencesHtml,
  JSON.stringify({ nomsEcran, occurrencesHtml, occurrencesMd }));
check("F11 : aucun code interne dans les documents lus", ![htmlComp.texte, mdComp.texte].some((x) => /\bo(28|39|67|68)\b/.test(x)));
check("F11 : le CSV des composants garde ses clés", csvComp.nom === "composants.csv" && csvComp.texte.includes("o67") && csvComp.texte.includes("o68"), csvComp.texte);
await composants.locator("[data-planche-f11-grouper]").selectOption("description");
check("F11.2 : description non renseignée explicitement", (await composants.innerText()).includes("Non renseigné"));

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs === 0 ? "Recette Métrés : tout est vert." : `Recette Métrés : ${echecs} échec(s).`);
process.exit(echecs === 0 ? 0 : 1);
