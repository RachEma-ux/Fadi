/**
 * Recette « Alléger à l'import » de la Planche (F15 Import/export, lot 2 ; maquettes
 * `analyses/familles/F15-Import-export/lot-2-alleger/`, point 46 validé le 29.11.2026) :
 * - un fauteuil reçu en PLY (sphère de 0,8 m, plus de 14 000 triangles) ouvert dans Formats des fabricants : case
 *   « Alléger à l'import » décochée, l'objet sera posé tel quel ;
 * - case cochée : garder 25 % des faces, écart admis 5 mm ; bilan calculé hors du fil principal (triangles « de … à … »,
 *   écart mesuré sous 5 mm, bords et arêtes vives gardés), note sur l'original non gardé ;
 * - Importer (Maj+N) pose le maillage allégé, en un seul pas, avec le bilan dans la note ; Annuler le retire ;
 * - écart admis très serré : l'objet est moins allégé (ou posé tel quel), jamais au-delà de l'écart ;
 * - case décochée : import tel quel ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-alleger-import node apps/web/e2e/planche-alleger-import.mjs
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-alleger-import";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

// Fauteuil reçu : sphère UV de rayon 0,4 m, 120 méridiens, 60 parallèles (PLY texte, sans unité ni axe).
const n = 120;
const p = 60;
const sommets = [];
for (let j = 0; j <= p; j++)
  for (let i = 0; i < n; i++) {
    const th = (Math.PI * j) / p;
    const ph = (2 * Math.PI * i) / n;
    sommets.push([0.4 * Math.sin(th) * Math.cos(ph), 0.4 * Math.sin(th) * Math.sin(ph), 0.4 + 0.4 * Math.cos(th)].map((x) => x.toFixed(6)).join(" "));
  }
const faces = [];
const k = (i, j) => j * n + (i % n);
for (let j = 0; j < p; j++)
  for (let i = 0; i < n; i++) {
    if (j > 0) faces.push(`3 ${k(i, j)} ${k(i + 1, j)} ${k(i + 1, j + 1)}`);
    if (j < p - 1) faces.push(`3 ${k(i, j)} ${k(i + 1, j + 1)} ${k(i, j + 1)}`);
  }
writeFileSync(`${OUT}/fauteuil.ply`, `ply\nformat ascii 1.0\nelement vertex ${sommets.length}\nproperty float x\nproperty float y\nproperty float z\nelement face ${faces.length}\nproperty list uchar int vertex_indices\nend_header\n${sommets.join("\n")}\n${faces.join("\n")}\n`);

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `alleger-${Date.now()}@example.com`, "planche-alleger-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const vue = page.locator("[data-planche-vue]");
const temps = async (touche) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.locator("[data-planche-deux-temps]").waitFor();
  await page.keyboard.press(touche);
  await page.waitForTimeout(80);
};
/** Triangles posés : faces des définitions (chaque contenu importé est triangulé puis fusionné par plans). */
const facesPosees = async () => Object.values((await modele()).definitions).reduce((s, d) => s + Object.keys(d.contenu.faces).length, 0);
const nombre = (t) => Number((t ?? "").replace(/[\s  ’']/g, ""));

await temps("n");
const pan = page.locator("[data-planche-fabricant]");
await pan.waitFor();
await page.locator("[data-planche-import-fabricant-entree]").setInputFiles(`${OUT}/fauteuil.ply`);
await page.waitForFunction(() => document.querySelector("[data-planche-fabricant]")?.getAttribute("data-planche-fabricant") === "1");
const lu = (await pan.locator("[data-planche-fabricant-lu]").textContent()) ?? "";
const total = nombre(/·\s*([\d\s  ’']+)\s*triangles/.exec(lu)?.[1]);
check("fauteuil lu : plus de 14 000 triangles", total > 14000, lu);
check("case « Alléger à l'import » décochée par défaut", !(await pan.locator("[data-planche-alleger-case]").isChecked()));
const aide = (await pan.locator("[data-planche-alleger-aide]").textContent()) ?? "";
check("décochée : « l'objet sera posé tel quel »", aide.includes("l'objet sera posé tel quel"), aide);
await pan.screenshot({ path: `${OUT}/1-decochee.png` });

// --- Case cochée : 25 %, 5 mm ------------------------------------------------------------------------------------------
await pan.locator("[data-planche-alleger-case]").check();
check("réglages par défaut : 25 % des faces, écart admis 5 mm", (await pan.locator("[data-planche-alleger-part]").inputValue()) === "25" && (await pan.locator("[data-planche-alleger-ecart]").inputValue()) === "5");
await pan.locator("[data-planche-alleger-bilan]").waitFor({ timeout: 60000 });
const bilan = (await pan.locator("[data-planche-alleger-triangles]").textContent()) ?? "";
const [avant, apres] = (/de (.+) à (.+)$/.exec(bilan) ?? []).slice(1).map(nombre);
check("bilan : triangles avant → après, environ le quart", avant > 14000 && apres > 0 && apres <= Math.ceil(avant * 0.25) + 2, bilan);
const ecart = (await pan.locator("[data-planche-alleger-ecart-mesure]").textContent()) ?? "";
check("écart mesuré sous 5 mm", /\(sous 5 mm\)$/.test(ecart) && Number(ecart.split(" ")[0].replace(",", ".")) <= 5, ecart);
check("bords et arêtes vives gardés", ((await pan.locator("[data-planche-alleger-vives]").textContent()) ?? "") === "gardés");
check("note : l'original n'est pas gardé, Maj+I, R pour réduire un objet posé", ((await pan.locator(".planche-alleger").textContent()) ?? "").includes("Ctrl+Maj+Espace, Maj+I, R"));
await pan.screenshot({ path: `${OUT}/2-cochee.png` });

// --- Importer -----------------------------------------------------------------------------------------------------------
const pas0 = await pas();
await temps("Shift+N");
await pan.locator("[data-planche-fabricant-note]").waitFor();
const note = (await pan.locator("[data-planche-fabricant-note]").textContent()) ?? "";
check("Importer : un seul pas d'historique", (await pas()) === pas0 + 1);
check("note : « Allégé : de … à … triangles, écart mesuré »", note.includes("Allégé :") && note.includes("écart mesuré"), note);
const posees = await facesPosees();
check("maillage allégé posé (bien moins de faces que de triangles reçus)", posees > 0 && posees <= apres, `${posees} faces`);
await page.screenshot({ path: `${OUT}/3-pose.png` });
await page.keyboard.press("Control+z");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 0);

// --- Écart très serré : moins allégé, jamais au-delà ----------------------------------------------------------------------
await pan.locator("[data-planche-alleger-ecart]").fill("0,05");
await page.waitForFunction(() => (document.querySelector("[data-planche-alleger-ecart-mesure]")?.textContent ?? "").endsWith("(sous 0,05 mm)"), null, { timeout: 60000 });
const serre = (/de (.+) à (.+)$/.exec((await pan.locator("[data-planche-alleger-triangles]").textContent()) ?? "") ?? []).slice(1).map(nombre);
const ecartSerre = Number(((await pan.locator("[data-planche-alleger-ecart-mesure]").textContent()) ?? "").split(" ")[0].replace(",", "."));
check("écart 0,05 mm : moins allégé qu'à 5 mm, écart mesuré tenu", serre[1] > apres && ecartSerre <= 0.05, `${serre.join(" → ")}, ${ecartSerre} mm`);

// --- Case décochée : tel quel -------------------------------------------------------------------------------------------
await pan.locator("[data-planche-alleger-case]").uncheck();
await temps("Shift+N");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 1);
const pleines = await facesPosees();
check("décochée : posé tel quel (plus de faces qu'allégé)", pleines > posees, `${pleines} faces`);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.log(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette alléger à l'import : tout est vert");
