// Depuis apps/web : CHROMIUM_PATH=/usr/bin/chromium node e2e/atelier-documents-hors-fil.mjs
// Compute Engine, lot B8.2c (CE-08, publication) : les vues et feuilles de l'Atelier sont générées par le Worker
// `fadi-documents` sur le protocole commun et rendues comme le code pur sur le fil principal ; une vue remplacée n'est
// jamais affichée ; un Worker qui ne se charge pas est dit en panne, puis indisponible au troisième échec, sans
// génération de repli sur le fil principal. Sans API ni compte : le volet réel est monté par une page Vite autonome sur
// le P.118 natif du dépôt.
import { chromium } from "playwright";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { interceptionStable } from "./lib-interception-stable.mjs";

const serveur = await createServer({ appType: "custom", root: fileURLToPath(new URL("../", import.meta.url)), configFile: false,
  esbuild: { jsx: "automatic" }, server: { host: "127.0.0.1", port: 0, hmr: false }, optimizeDeps: { entries: ["e2e/atelier-documents-hors-fil-hote.tsx"] } });
await serveur.listen();
const origine = serveur.resolvedUrls.local[0];
const navigateur = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }));
let ok = 0;
const verifier = (nom, cond, detail = "") => { assert.ok(cond, `${nom} ${detail}`); ok++; console.log(`ok · ${nom}${detail ? ` (${detail})` : ""}`); };

async function ouvrir({ bloquerWorker = false, version = null, autres = [] } = {}) {
  const servies = version ? [version, ...autres] : autres;
  const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  const workers = [];
  page.on("worker", (w) => workers.push(w.url()));
  await page.route(origine + "documents", (r) => r.fulfill({ contentType: "text/html", body:
    `<!doctype html><html lang="fr"><body><script type="module" src="/e2e/atelier-documents-hors-fil-hote.tsx"></script></body></html>` }));
  await page.route("**/projects/**", (r) => {
    const chemin = new URL(r.request().url()).pathname;
    if (chemin.endsWith("/documents")) return r.fulfill({ json: { modelRevision: 12, nativeHash: "recette", computedAt: "2026-12-21T00:00:00Z", documents: [] } });
    if (chemin.endsWith("/atelier/versions")) return r.fulfill({ json: { revision: 12, versions: servies.map(({ modele: _m, ...resume }) => resume) } });
    const servie = servies.find((v) => chemin.endsWith(`/atelier/versions/${v.id}`));
    if (servie) return r.fulfill({ json: servie });
    return r.fulfill({ status: 404, json: {} });
  });
  if (bloquerWorker) await page.route("**/generation.worker.ts**", (r) => r.abort());
  await page.goto(origine + "documents");
  return { page, erreurs, workers };
}
/** SVG tel que le navigateur le sérialise après insertion (comparaison du rendu, pas de la mise en forme du texte). */
const normaliser = (page, svg) => page.evaluate((s) => { const d = document.createElement("div"); d.innerHTML = s; return d.innerHTML; }, svg);
const affiche = (page) => page.locator(".docs-detail[data-detail='vue'] .docs-apercu .docs-svg").evaluate((e) => e.innerHTML);

try {
  // Version comparée (B8.2d) : modèle préparé par l'hôte (P.118 après une commande réelle), servi par l'API interceptée.
  const version = await (async () => {
    const { page } = await ouvrir();
    await page.waitForFunction(() => window.__outils);
    const v = await page.evaluate(() => window.__outils.version());
    await page.close();
    return v;
  })();
  // Seconde version, abîmée exprès : le calcul de sa vue échoue dans le Worker, sans l'arrêter.
  const illisible = { ...version, id: "version-illisible", nom: "Version illisible", revision: version.revision + 1, modele: { ...version.modele, objets: null } };
  // ── Worker réel : vues et feuille identiques au rendu direct ──
  {
    const { page, erreurs, workers } = await ouvrir({ version, autres: [illisible] });
    // Relevé de chaque aperçu de vue affiché (empreinte du dessin), pour prouver qu'une vue remplacée n'apparaît jamais.
    await page.evaluate(() => {
      window.__vus = [];
      new MutationObserver(() => {
        for (const s of document.querySelectorAll(".docs-svg svg[data-empreinte]")) {
          const e = s.getAttribute("data-empreinte");
          if (window.__vus.at(-1) !== e) window.__vus.push(e);
        }
      }).observe(document.body, { subtree: true, childList: true });
    });
    await page.locator("[data-vue='v-coupe']").click();
    await page.locator(".docs-detail[data-detail='vue'] .docs-apercu .docs-svg svg").waitFor();
    verifier("vue générée par le Worker des documents", workers.some((u) => u.includes("generation.worker")), workers.join(" "));
    const direct = (id) => page.evaluate((i) => window.__outils.svgVue(i), id);
    verifier("coupe : SVG identique au rendu direct", (await affiche(page)) === (await normaliser(page, await direct("v-coupe"))));
    // Changement rapide : façade puis plan, sans attendre ; la façade, remplacée, n'est jamais affichée.
    const n = await page.evaluate(() => window.__vus.length);
    await page.evaluate(() => { document.querySelector("[data-vue='v-facade']").click(); document.querySelector("[data-vue='v-plan']").click(); });
    const empreintePlan = await page.evaluate(() => window.__outils.empreinteVue("v-plan"));
    await page.waitForFunction((e) => document.querySelector(`.docs-svg svg[data-empreinte="${e}"]`), empreintePlan);
    await page.waitForTimeout(800);
    const facade = await page.evaluate(() => window.__outils.empreinteVue("v-facade"));
    const vus = await page.evaluate((k) => window.__vus.slice(k), n);
    verifier("la façade remplacée n'est jamais affichée", !vus.includes(facade), vus.join(","));
    verifier("plan : SVG identique au rendu direct", (await affiche(page)) === (await normaliser(page, await direct("v-plan"))));
    // B8.2d : comparaison avec une version, vue de la version générée par le même Worker, sur son propre canal.
    await page.locator("[data-comparer='version']").selectOption(version.id);
    const resultat = await page.locator("[data-comparaison-resultat]").getAttribute("data-comparaison-resultat", { timeout: 60_000 });
    verifier("comparaison identique à la comparaison directe", resultat === (await page.evaluate(() => window.__outils.comparaison("v-plan"))), resultat);
    verifier("aperçu courant toujours affiché pendant et après la comparaison", (await affiche(page)) === (await normaliser(page, await direct("v-plan"))));
    // E25 : une version dont la vue ne se génère pas ne montre jamais les traits de la version comparée juste avant.
    const comparaison = page.locator(".docs-comparaison");
    await page.locator("[data-comparer='version']").selectOption(illisible.id);
    await comparaison.locator("[data-generation-erreur='comparaison']").waitFor();
    verifier("échec de la version B : aucun trait de la version A sous son nom", (await comparaison.locator("[data-comparaison-resultat]").count()) === 0 && (await comparaison.locator(".docs-svg").count()) === 0, await comparaison.innerText());
    await page.locator("[data-comparer='version']").selectOption(version.id);
    await page.waitForFunction((r) => document.querySelector("[data-comparaison-resultat]")?.getAttribute("data-comparaison-resultat") === r, resultat);
    verifier("retour à la version A : sa comparaison revient, l'erreur de B disparaît", (await comparaison.locator("[data-generation-erreur]").count()) === 0);
    // Feuille : composition par le même Worker, empreinte identique à la composition directe.
    await page.locator("[data-feuille='f-a3']").click();
    const empreinteFeuille = await page.evaluate(() => window.__outils.empreinteFeuille("f-a3"));
    await page.waitForFunction((e) => document.querySelector(`.docs-apercu-feuille svg[data-empreinte="${e}"]`), empreinteFeuille);
    verifier("feuille : composition identique à la composition directe", true, empreinteFeuille);
    verifier("un seul Worker des documents", workers.filter((u) => u.includes("generation.worker")).length === 1, String(workers.length));
    verifier("aucune panne annoncée", (await page.locator("[data-generation-erreur]").count()) === 0);
    verifier("aucune erreur de page", erreurs.length === 0, erreurs.join(" | "));
    await page.close();
  }
  // ── Worker qui ne se charge pas : panne dite, aucun aperçu calculé sur le fil principal, indisponible au 3ᵉ échec ──
  {
    const { page } = await ouvrir({ bloquerWorker: true });
    const message = page.locator("[data-generation-erreur]");
    // La première vue (coupe) est choisie à l'ouverture : premier échec.
    await message.waitFor();
    verifier("panne dite dans l'aperçu", (await message.textContent()) === "Génération du document interrompue.");
    verifier("aucun aperçu de repli sur le fil principal", (await page.locator(".docs-svg").count()) === 0);
    verifier("bouton « Réessayer » proposé", await page.locator("[data-generation-reessayer='apercu']").isVisible());
    await page.locator("[data-vue='v-facade']").click();
    await page.waitForFunction(() => document.querySelector(".docs-detail[data-detail='vue'] h2")?.textContent === "Façade sud" && document.querySelector("[data-generation-erreur]"));
    await page.locator("[data-vue='v-plan']").click();
    await page.waitForFunction(() => document.querySelector(".docs-detail[data-detail='vue'] h2")?.textContent === "Plan du RDC" && document.querySelector("[data-generation-erreur]"));
    verifier("troisième échec encore dit « interrompu »", (await message.textContent()).startsWith("Génération du document interrompue"));
    // Après trois échecs consécutifs, le Worker n'est plus relancé : la demande suivante est « indisponible ».
    await page.locator("[data-vue='v-coupe']").click();
    await page.waitForFunction(() => document.querySelector(".docs-detail[data-detail='vue'] h2")?.textContent === "Coupe AA" && document.querySelector("[data-generation-erreur]")?.textContent?.startsWith("Génération des documents indisponible"));
    verifier("indisponible à la demande qui suit le troisième échec", true);
    verifier("toujours aucun aperçu calculé", (await page.locator(".docs-svg").count()) === 0);
    // « Réessayer » relance sur place : la page n'est pas rechargée, la section dépliée le reste.
    await page.locator("[data-section-docs='reglages'] > summary").click();
    await page.evaluate(() => { window.__memePage = true; });
    await page.unroute("**/generation.worker.ts**");
    await page.locator("[data-generation-reessayer='apercu']").click();
    await page.locator(".docs-detail[data-detail='vue'] .docs-apercu .docs-svg svg").waitFor();
    verifier("« Réessayer » affiche la vue sans recharger la page", (await page.evaluate(() => window.__memePage === true)) && (await message.count()) === 0);
    verifier("section dépliée gardée", await page.locator("[data-section-docs='reglages']").evaluate((d) => d.open));
    await page.close();
  }
} finally {
  await navigateur.close();
  await serveur.close();
}
console.log(`Recette B8.2c génération des documents hors fil : ${ok} contrôles verts.`);
