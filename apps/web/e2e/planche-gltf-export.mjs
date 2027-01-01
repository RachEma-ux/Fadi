/**
 * Recette « Exporter en glTF (.glb) » de la Planche (F15 Import/export, lot 4b ; maquettes
 * `analyses/familles/F15-Import-export/lot-4b-export-gltf/`) :
 * - deux tabourets (un composant posé deux fois, matière « Chêne ») importés par Formats des fabricants ;
 * - Planche > Exporter : entrée « Exporter en glTF (.glb) » ; le panneau Exporter passe au format glTF : repère tourné
 *   Y vers le haut, hiérarchie, composants, matières ; rapport prévu avec les lignes Matières et Composants ;
 * - Ctrl+Maj+Espace, Maj+I, B ouvre le même panneau au format glTF ; l'unité d'origine y est refusée (glTF en mètres) ;
 * - Exporter télécharge le .glb et son .rapport.txt : en-tête GLB valide, nœud racine tourné, deux nœuds qui partagent
 *   un maillage, matière « Chêne » ;
 * - le .glb réimporté par Formats des fabricants redonne un composant posé deux fois, à la même place ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-gltf-export node apps/web/e2e/planche-gltf-export.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { attendu } from "./lib-attente.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-gltf-export";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

// glTF reçu : un tabouret (boîte 0,4 × 0,45 × 0,4 m) posé deux fois, matière « Chêne » (même fichier que planche-fabricants).
const P = [0, 0, 0, 0.4, 0, 0, 0.4, 0.45, 0, 0, 0.45, 0, 0, 0, 0.4, 0.4, 0, 0.4, 0.4, 0.45, 0.4, 0, 0.45, 0.4];
const T = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
const tampon = Buffer.alloc(P.length * 4 + T.length * 2);
P.forEach((x, i) => tampon.writeFloatLE(x, i * 4));
T.forEach((x, i) => tampon.writeUInt16LE(x, P.length * 4 + i * 2));
const gltf = {
  asset: { version: "2.0", generator: "Recette Fadi" },
  buffers: [{ byteLength: tampon.length, uri: `data:application/octet-stream;base64,${tampon.toString("base64")}` }],
  bufferViews: [
    { buffer: 0, byteOffset: 0, byteLength: P.length * 4 },
    { buffer: 0, byteOffset: P.length * 4, byteLength: T.length * 2 },
  ],
  accessors: [
    { bufferView: 0, componentType: 5126, count: 8, type: "VEC3", min: [0, 0, 0], max: [0.4, 0.45, 0.4] },
    { bufferView: 1, componentType: 5123, count: 36, type: "SCALAR" },
  ],
  materials: [{ name: "Chêne", pbrMetallicRoughness: { baseColorFactor: [0.5, 0.25, 0.1, 1] } }],
  meshes: [{ name: "Tabouret", primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
  nodes: [
    { name: "Tabouret A", mesh: 0 },
    { name: "Tabouret B", mesh: 0, translation: [2, 0, 0], rotation: [0, 0.7071068, 0, 0.7071068] },
  ],
  scenes: [{ nodes: [0, 1] }],
  scene: 0,
};
writeFileSync(`${OUT}/tabourets.gltf`, JSON.stringify(gltf));

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", acceptDownloads: true });
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `gltf-export-${Date.now()}@example.com`, "planche-gltf-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const racine = page.locator("[data-sandbox-planche]");
const vue = page.locator("[data-planche-vue]");
const panneau = (id) => racine.locator(`[data-planche-panneau='${id}']`);
const temps = async (...touches) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.locator("[data-planche-deux-temps]").waitFor();
  for (const t of touches) {
    await page.keyboard.press(t);
    await page.waitForTimeout(80);
  }
};
const menu = async (item) => {
  if ((await racine.locator(".planche-menu-liste").count()) === 0) await racine.locator("[data-planche-menu-ouvrir]").click();
  await racine.locator(`[data-planche-menu-item="${item}"]`).click();
  await page.waitForTimeout(80);
};
const ligne = async (cle) => {
  const l = racine.locator(`[data-planche-rapport-export] [data-planche-rapport-ligne='${cle}']`);
  return Promise.all(["ecrits", "omis"].map((c) => l.locator(`[data-col='${c}']`).textContent()));
};
const importer = async (fichier, attendu) => {
  await temps("n");
  await page.locator("[data-planche-import-fabricant-entree]").setInputFiles(fichier);
  await page.waitForFunction((n) => document.querySelector("[data-planche-fabricant]")?.getAttribute("data-planche-fabricant") === n, String(attendu));
  await temps("Shift+N");
  await page.locator("[data-planche-fabricant-note]").waitFor();
};

// --- Planche de départ : deux tabourets, un composant -------------------------------------------------------------------
await importer(`${OUT}/tabourets.gltf`, 2);
const m0 = await modele();
check("départ : un composant posé deux fois, matière « Chêne »", Object.values(m0.definitions).length === 1 && Object.values(m0.racine.occurrences).length === 2);
await page.keyboard.press("Escape");

// --- Menu Planche > Exporter --------------------------------------------------------------------------------------------
await menu("exporter");
const titreExport = (await racine.locator('[data-planche-menu-item="exporter"]').textContent()) ?? "";
check("menu : « Exporter en IFC, OBJ, STL, glTF »", titreExport.includes("Exporter en IFC, OBJ, STL, glTF"), titreExport);
const entree = racine.locator('[data-planche-exporter="glb"]');
check("menu : entrée « Exporter en glTF (.glb) » après STL", ((await entree.textContent()) ?? "") === "Exporter en glTF (.glb)");
await page.screenshot({ path: `${OUT}/1-menu-exporter.png` });
await entree.click();
await panneau("echange-export").waitFor();
check("panneau Exporter au format glTF", (await racine.locator("[data-planche-echange-format]").inputValue()) === "glb");
check("repère écrit tourné Y vers le haut", ((await racine.locator("[data-planche-echange-repere]").textContent()) ?? "").includes("tourné Y vers le haut (règle du glTF)"));
const valeur = async (k) => (await racine.locator(`[data-planche-echange-gltf='${k}']`).textContent()) ?? "";
check("hiérarchie gardée avec les noms", (await valeur("hierarchie")).startsWith("groupes et composants gardés, avec leurs noms"), await valeur("hierarchie"));
check("composants : un maillage partagé (1)", (await valeur("composants")).endsWith("(1)"), await valeur("composants"));
check("matières : nom et couleur (1), textures non écrites", (await valeur("matieres")) === "nom et couleur (1) ; textures non écrites", await valeur("matieres"));
check("rapport prévu : 2 objets écrits", JSON.stringify(await ligne("objets")) === JSON.stringify(["2", "0"]), JSON.stringify(await ligne("objets")));
check("rapport prévu : Matières 1 écrite, 0 omise", JSON.stringify(await ligne("matieres")) === JSON.stringify(["1", "0"]), JSON.stringify(await ligne("matieres")));
check("rapport prévu : Composants 1", (await ligne("composants"))[0] === "1");
check("note : Blender, retour par Formats des fabricants, commande Maj+I, B", (await valeur("note")).includes("Blender") && (await valeur("note")).includes("Ctrl+Maj+Espace, Maj+I, B"), await valeur("note"));
const source = racine.locator("[data-planche-echange-coordonnees] option[value='source']");
const etatSource = await source.evaluate((o) => o.disabled);
check("unité d'origine indisponible en glTF (mètres par définition)", etatSource === true, String(etatSource));
await panneau("echange-export").screenshot({ path: `${OUT}/2-panneau-export.png` });

// --- Téléchargement -----------------------------------------------------------------------------------------------------
const recus = [];
const fin = new Promise((resolve) => {
  const surDl = (d) => {
    recus.push(d);
    if (recus.length === 2) {
      page.off("download", surDl);
      resolve();
    }
  };
  page.on("download", surDl);
});
await racine.locator("[data-planche-echange-exporter]").click();
await Promise.race([fin, page.waitForTimeout(15000)]);
const fichiers = await Promise.all(recus.map(async (d) => ({ nom: d.suggestedFilename(), chemin: await d.path() })));
const glb = fichiers.find((f) => f.nom.endsWith(".glb"));
const rapport = fichiers.find((f) => f.nom.endsWith(".rapport.txt"));
check("Exporter télécharge le .glb et son rapport", !!glb && !!rapport, fichiers.map((f) => f.nom).join(", "));
if (glb) {
  const o = readFileSync(glb.chemin);
  check("en-tête GLB : « glTF », version 2, longueur exacte", o.readUInt32LE(0) === 0x46546c67 && o.readUInt32LE(4) === 2 && o.readUInt32LE(8) === o.length);
  const j = JSON.parse(o.subarray(20, 20 + o.readUInt32LE(12)).toString("utf8"));
  const rac = j.nodes[j.scenes[0].nodes[0]];
  check("nœud racine tourné Z → Y", JSON.stringify(rac.matrix) === JSON.stringify([1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1]), JSON.stringify(rac.matrix));
  const enfants = rac.children.map((i) => j.nodes[i]);
  check("deux nœuds qui partagent un seul maillage", enfants.length === 2 && enfants[0].mesh === enfants[1].mesh && j.meshes.length === 1);
  check("matière « Chêne » écrite", j.materials?.[0]?.name === "Chêne");
  writeFileSync(`${OUT}/exporte.glb`, o);
}
if (rapport) check("rapport joint : lignes Matières et Composants", /Matières/.test(readFileSync(rapport.chemin, "utf8")) && /Composants/.test(readFileSync(rapport.chemin, "utf8")));
const message = (await page.locator("[data-planche-message], .planche-message").first().textContent().catch(() => "")) ?? "";
check("message final : Export GLB, 2 objets écrits", message.includes("Export GLB : 2 objets écrits"), message);

// --- Raccourci en trois temps -------------------------------------------------------------------------------------------
await racine.locator("[data-planche-echange-annuler]").click();
await page.waitForTimeout(100);
await temps("Shift+I", "b");
await attendu(panneau("echange-export").waitFor({ timeout: 5000 }), "panneau d'export ouvert");
check("Ctrl+Maj+Espace, Maj+I, B ouvre Exporter au format glTF", (await panneau("echange-export").count()) === 1 && (await racine.locator("[data-planche-echange-format]").inputValue()) === "glb");
await racine.locator("[data-planche-echange-annuler]").click();

// --- Aller-retour ------------------------------------------------------------------------------------------------------
if (glb) {
  await importer(`${OUT}/exporte.glb`, 2);
  const m1 = await modele();
  const defs = Object.values(m1.definitions);
  const occs = Object.values(m1.racine.occurrences);
  check("réimporté : un second composant posé deux fois", defs.length === 2 && occs.length === 4, `${defs.length} définitions, ${occs.length} occurrences`);
  const t0 = occs.slice(0, 2).map((o) => o.transformation.map((x) => Math.round(x * 1e5) / 1e5).join(",")).sort();
  const t1 = occs.slice(2).map((o) => o.transformation.map((x) => Math.round(x * 1e5) / 1e5).join(",")).sort();
  check("même place qu'au départ (poses identiques au 1/100 mm)", JSON.stringify(t0) === JSON.stringify(t1), `${t0} | ${t1}`);
  await page.screenshot({ path: `${OUT}/3-aller-retour.png` });
}

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.log(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette export glTF : tout est vert");
