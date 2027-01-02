// Depuis apps/web : NODE_OPTIONS=--import=tsx CHROMIUM_PATH=/usr/bin/chromium node e2e/geodata-champ-hors-fil.mjs
// Compute Engine, lot B8.1 (CE-08) : l'image d'un champ GeoData est coloriée par un Worker et rendue octet pour octet
// comme l'image directe ; une demande plus récente écarte la précédente ; le même pas ne recalcule pas. Sans API ni
// compte : le volet réel est monté par une page Vite autonome, la grille est synthétique (recette seulement).
import { chromium } from "playwright";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { echelleCommune } from "@parcours/geodata-model";

// Grille assez grande (≈ 1 million de cellules) pour que le pas 2 soit encore en calcul quand le pas 3 est demandé.
const L = 1200, H = 900;
const valeurs = (k) => Array.from({ length: L * H }, (_, i) => {
  const x = i % L, y = Math.floor(i / L);
  return (x * 7 + y * 3 + k * 11) % 97 === 0 ? null : Math.sin((x + k * 13) / 23) * Math.cos(y / 17) * 10 + k;
});
const grille = (k) => ({ x0: -7.6, y0: 33.5, dx: 0.001, dy: 0.001, width: L, height: H, values: valeurs(k) });
const resume = { id: "champ-recette", revision: "r1", sorte: "scalaire", unite: "K", crs: "EPSG:4326", niveau: "E3",
  capacites: {}, instants: ["2026-06-21T10:00:00Z", "2026-06-21T11:00:00Z", "2026-06-21T12:00:00Z"], chargeLe: "2026-12-20T00:00:00Z", courante: true,
  nature: "observed", grandeur: null, animation: false, origines: [] };
const champ = { ...resume, couche: { id: resume.id, revision: "r1", sorte: "scalaire", unite: "K", repere: { crs: "EPSG:4326", axes: "lon_lat" },
  pas: resume.instants.map((instant, k) => ({ instant, grille: grille(k) })),
  resultat: { id: "R", revision: "1", unit: "K", nature: "observed", value: null, inputs: [{ datasetId: "S", versionId: "V1", artifactId: "A", rightsDecisionIds: ["D"] }], methodologyRef: null, qualityReportId: null } } };

// Échelle commune à tous les pas, calculée par la fonction du modèle, comme celle que l'API sert.
champ.legende = { unite: resume.unite, pas: champ.couche.pas.length, ...echelleCommune(champ.couche.pas.map((p) => p.grille)) };

const serveur = await createServer({ appType: "custom", root: fileURLToPath(new URL("../", import.meta.url)), configFile: false,
  esbuild: { jsx: "automatic" }, server: { host: "127.0.0.1", port: 0, hmr: false }, optimizeDeps: { entries: ["e2e/geodata-champ-hors-fil-hote.tsx"] } });
await serveur.listen();
const origine = serveur.resolvedUrls.local[0];
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
let ok = 0;
const verifier = (nom, cond, detail = "") => { assert.ok(cond, `${nom} ${detail}`); ok++; console.log(`ok · ${nom}${detail ? ` (${detail})` : ""}`); };
try {
  const page = await navigateur.newPage({ viewport: { width: 1280, height: 900 } });
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  const workers = [];
  page.on("worker", (w) => workers.push(w.url()));
  await page.route(origine + "champs", (r) => r.fulfill({ contentType: "text/html", body:
    `<!doctype html><html lang="fr"><body><script type="module" src="/e2e/geodata-champ-hors-fil-hote.tsx"></script></body></html>` }));
  await page.route("**/geodata/api/**", (r) => {
    const chemin = new URL(r.request().url()).pathname.slice("/geodata/api/".length);
    if (chemin === "champs") return r.fulfill({ json: { champs: [resume] } });
    if (chemin === "recits") return r.fulfill({ json: { recits: [] } });
    if (chemin === `champs/${resume.id}`) return r.fulfill({ json: champ });
    return r.fulfill({ status: 404, json: {} });
  });
  await page.goto(origine + "champs");
  await page.locator(`[data-gd-champ="${resume.id}"]`).click();
  const derniere = () => page.evaluate(() => { const a = window.__affichages.at(-1); return a ? { image: a.image ? [a.image.largeur, a.image.hauteur] : null } : null; });
  await page.waitForFunction(() => window.__affichages.at(-1)?.image);
  verifier("image du pas 1 transmise à la carte", JSON.stringify(await derniere()) === JSON.stringify({ image: [2 * (L - 1), 2 * (H - 1)] }));
  verifier("calculée par le Worker du champ", workers.some((u) => u.includes("champ-image")), workers.join(" "));
  // Égalité octet pour octet avec l'image directe du même pas (échelle de toute la couche).
  const egale = (k) => page.evaluate(({ k, champ }) => {
    const { grilleDuPas, imageGrille, rampeSource } = window.__outils;
    const directe = imageGrille(grilleDuPas(champ.couche.pas[k]), champ.legende, rampeSource(champ));
    const a = window.__affichages.at(-1).image;
    return a.rgba.length === directe.rgba.length && a.rgba.every((v, i) => v === directe.rgba[i]);
  }, { k, champ });
  verifier("pas 1 : octets identiques à l'image directe", await egale(0));
  // Changements rapides de pas : le pas 3 est demandé une image après le pas 2 (React a déjà envoyé la demande du pas 2),
  // dans un même évaluateur ; seule la dernière image est affichée, le pas 2 jamais.
  const avant = await page.evaluate(() => window.__affichages.length);
  await page.evaluate(async () => {
    const choix = document.querySelector("[data-gd-champ-instant]");
    const poser = (v) => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(choix, v);
      choix.dispatchEvent(new Event("change", { bubbles: true }));
    };
    poser("1");
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    poser("2");
  });
  await page.waitForFunction((n) => window.__affichages.length > n, avant);
  await page.waitForTimeout(1000);
  const pas2Affiche = await page.evaluate(({ n, champ }) => {
    const { grilleDuPas, imageGrille, rampeSource } = window.__outils;
    const pas2 = imageGrille(grilleDuPas(champ.couche.pas[1]), champ.legende, rampeSource(champ)).rgba;
    return window.__affichages.slice(n).some((a) => a?.image && a.image.rgba.length === pas2.length && a.image.rgba.every((v, i) => v === pas2[i]));
  }, { n: avant, champ });
  verifier("le pas 2, remplacé, n'apparaît jamais dans les affichages", !pas2Affiche);
  verifier("pas 3 : octets identiques à l'image directe", await egale(2));
  const nouvelles = await page.evaluate((n) => window.__affichages.length - n, avant);
  verifier("la demande remplacée n'est jamais affichée", nouvelles === 1, `${nouvelles} affichage(s)`);
  // Retour au pas 2 : nouvelle clé, nouveau calcul sur le même Worker.
  const instant = page.locator("[data-gd-champ-instant]");
  await instant.selectOption("1");
  await page.waitForFunction((n) => window.__affichages.length > n + 1, avant);
  verifier("pas 2 : octets identiques à l'image directe", await egale(1));
  verifier("un seul Worker pour le volet", workers.filter((u) => u.includes("champ-image")).length === 1, String(workers.length));
  verifier("aucune erreur de page", erreurs.length === 0, erreurs.join(" | "));
  verifier("aucune image indisponible annoncée", (await page.locator("[data-gd-champ-image-indisponible]").count()) === 0);
} finally {
  await navigateur.close();
  await serveur.close();
}
console.log(`Recette B8.1 image de champ hors fil : ${ok} contrôles verts.`);
