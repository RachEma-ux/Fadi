/**
 * Recette « Métrés » de la Planche (famille F11, lots 0 et 1, point 41 du 29.11.2026 ; maquettes
 * `analyses/familles/F11-Metres/maquettes/f11-lots-0-1-*.png`) :
 * - Ctrl+Maj+Espace, Maj+B, Z ouvre le panneau « Métrés », aussi dans la colonne de droite ;
 * - sélection de 4 objets (volume 8 × 5 × 3, terrasse en une face, table posée deux fois) : une ligne par définition,
 *   table × 2, totaux 103,20 m / 182,32 m² / 121,92 m³, volume de la terrasse « non évalué » avec son motif, total
 *   partiel annoncé, encombrement 12,50 × 5,00 × 3,00 m ;
 * - « Tout le modèle » donne les mêmes totaux ; cliquer une ligne choisit ses objets sans réduire l'ensemble mesuré ;
 * - CSV au format français ; copie des valeurs ; au téléphone, totaux et cartes ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-metres node apps/web/e2e/planche-metres.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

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
await page.waitForFunction(() => !!window.fadiPlanche && Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 4);
await page.waitForTimeout(500);
const conflit = page.locator("[data-planche-serveur-conflit]");
if (await conflit.count()) await page.getByText("Prendre celle du serveur").click();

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
await page.locator("[data-planche-f11-onglet='composants']").click();
const composants = page.locator("[data-planche-f11-nomenclature='composants']");
const tableLot = composants.locator("[data-planche-f11-composant]").filter({ hasText: "Table" });
check("F11.2 : la même définition de Table a deux occurrences", (await tableLot.locator("td").first().textContent()).trim() === "2");
await tableLot.locator("summary").click();
check("F11.2 : deux occurrences identifiables dans la ligne", await tableLot.locator("details li button").count() === 2);
await composants.locator("[data-planche-f11-grouper]").selectOption("description");
check("F11.2 : description non renseignée explicitement", (await composants.innerText()).includes("Non renseigné"));


// --- F11.4 : catégories saisies, règle, portée, CSV, coloration réversible ------------------------------
await page.locator("[data-planche-f11-onglet='classe']").click();
const classe = page.locator("[data-planche-metre-classe]");
await classe.waitFor();
check("F11.4 : aucun classement préfourni", (await classe.getByText("Non classés (4)",{exact:true}).count())===1);
await classe.getByText("Catégories de métré",{exact:true}).click();
const catMetre = classe.locator("details").filter({has:page.getByRole("button",{name:"Ajouter une catégorie",exact:true})}).first();
async function ajouterCategorie(code,nom,unite) {
  await catMetre.getByLabel("Lot",{exact:true}).fill("L-01");
  await catMetre.getByLabel("Code d’ouvrage",{exact:true}).fill(code);
  await catMetre.getByLabel("Libellé de l’ouvrage",{exact:true}).fill(nom);
  // Le libellé englobe la liste : son nom accessible contient aussi les options, on vise la liste dans le libellé.
  await catMetre.locator("label").filter({hasText:/^Unité/}).locator("select").selectOption(unite);
  await catMetre.getByRole("button",{name:"Ajouter une catégorie",exact:true}).click();
}
await ajouterCategorie("T-01","Mobilier étudié","m³");
await ajouterCategorie("T-02","Affectation imposée","u");
const cleA = await classe.locator("[data-planche-metre-classe-categorie]").filter({hasText:"T-01"}).getAttribute("data-planche-metre-classe-categorie");
const cleB = await classe.locator("[data-planche-metre-classe-categorie]").filter({hasText:"T-02"}).getAttribute("data-planche-metre-classe-categorie");
await classe.getByText("Règles de classement",{exact:true}).click();
const regleClasse = classe.locator("form").filter({has:page.getByRole("button",{name:"Ajouter une règle",exact:true})});
await regleClasse.getByLabel("Valeur",{exact:true}).fill("Table");
await regleClasse.locator("label").filter({hasText:/^Catégorie affectée/}).locator("select").selectOption(cleA);
await regleClasse.getByRole("button",{name:"Ajouter une règle",exact:true}).click();
const ligneClasse = classe.locator("tbody tr").filter({hasText:"Mobilier étudié"});
await ligneClasse.waitFor();
check("F11.4 : la règle classe les deux tables, au volume natif", (await ligneClasse.innerText()).includes("1,92"));
await ligneClasse.locator("summary").click();
await ligneClasse.locator("[data-planche-metre-classe-affectation]").first().selectOption(cleB);
// Compter les lignes de catégorie (3e cellule), pas les listes d'affectation qui citent aussi « Affectation imposée ».
const lignesImposees = await classe.locator("tbody tr").evaluateAll((trs) => trs.filter((tr) => tr.children[2]?.textContent?.trim() === "Affectation imposée").length);
check("F11.4 : priorité manuelle et sous-totaux séparés", lignesImposees === 1
  && await classe.locator("tfoot tr").count() === 2);
const choixAvant = await page.evaluate(() => window.fadiPlanche.selection());
await ligneClasse.getByRole("button",{name:"Mobilier étudié",exact:true}).click();
check("F11.4 : surbrillance de ligne sans changer la sélection de mesure", JSON.stringify(await page.evaluate(() => window.fadiPlanche.selection())) === JSON.stringify(choixAvant));
const avantCouleur = await page.evaluate(() => JSON.stringify(window.fadiPlanche.modele()));
await classe.locator("[data-planche-metre-classe-couleurs]").check();
await classe.locator("[data-planche-metre-classe-couleurs]").uncheck();
check("F11.4 : activer et retirer les couleurs ne repeint aucun objet", await page.evaluate(() => JSON.stringify(window.fadiPlanche.modele())) === avantCouleur);
const [csvClasse] = await Promise.all([page.waitForEvent("download"),classe.locator("[data-planche-metre-classe-csv]").click()]);
const texteClasse = readFileSync(await csvClasse.path(),"utf8");
check("F11.4 : même table en CSV français", csvClasse.suggestedFilename() === "metre-classe.csv"
  && texteClasse.includes('"m³";"0,96"') && texteClasse.includes('"Sous-total"') && texteClasse.includes('"Non classé"'), texteClasse);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs === 0 ? "Recette Métrés : tout est vert." : `Recette Métrés : ${echecs} échec(s).`);
process.exit(echecs === 0 ? 0 : 1);
