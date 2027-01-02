#!/usr/bin/env node
/**
 * Recette « Panne de réseau pendant un calcul » (CPT-073, B0f C40) : application construite servie par l'API (WEB_DIST),
 * vrai service worker, vrais Workers de calcul, coupure par `context.setOffline`. Une seule réponse est posée : la panne 502 du point 2.
 * Témoin : les heures d'ensoleillement d'une boîte de 4 × 3 × 3 m, le 21 juin (Worker « fadi-planche-ensoleillement »).
 *
 * 1. coupure puis rechargement avant tout calcul : la Planche se rouvre avec son dessin, et le PREMIER calcul se fait sans
 *    réseau (le Worker vient du cache de ce build) ; aucune réponse de l'API n'est jamais dans ce cache ;
 * 2. retour du réseau, le serveur répondant d'abord 502 (seule réponse posée par la recette) : la table d'heure légale est relue au serveur, sans rechargement puis après rechargement, et le même
 *    calcul rend les mêmes valeurs ;
 * 3. coupure pendant un calcul : il va à son terme, avec les valeurs du même calcul fait en ligne, le dessin est inchangé ;
 * 4. rechargement pendant un calcul, sans réseau : aucun résultat partiel au retour, le calcul se refait à l'identique ;
 * 5. changement de compte sur le même navigateur : B ne voit ni dessin ni résultat de A, en ligne comme après un
 *    rechargement sans réseau, et l'appareil ne garde pas le fuseau du projet de A ; A retrouve ensuite son dessin.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/calcul-coupure-reseau node apps/web/e2e/calcul-coupure-reseau.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { attendreDansLaPage } from "./lib-attente.mjs";
import { inscrireAvecContexte, inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/calcul-coupure-reseau";
const MOT_DE_PASSE = "calcul-coupure-reseau-ci-123";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined }));
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-CH", timezoneId: "Europe/Zurich" }));
// Workers de calcul démarrés par la page : la recette attend un vrai départ, jamais une durée.
await context.addInitScript(() => {
  const Natif = window.Worker;
  window.fadiCalculsLances = 0;
  window.Worker = class extends Natif {
    constructor(url, options) {
      super(url, options);
      if (options?.name === "fadi-planche-ensoleillement") window.fadiCalculsLances++;
    }
  };
});
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));

const racine = page.locator("[data-sandbox-planche]");
const vue = page.locator("[data-planche-vue]");
const section = racine.locator("[data-planche-heures-ensoleillement]");
const tableau = section.locator("[data-planche-heures-tableau]");
const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const planchePrete = async () => {
  await page.locator("[data-planche-vue] canvas").waitFor({ timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
};
const ecran = async (q) => {
  const b = await page.locator("[data-planche-vue] canvas").boundingBox();
  const e = await page.evaluate((x) => window.fadiPlanche.versEcran(x), q);
  return [b.x + e.x, b.y + e.y];
};
const cliquer = async (q) => { const p = await ecran(q); await page.mouse.move(...p, { steps: 4 }); await page.mouse.click(...p); };
const saisir = async (t) => { await page.keyboard.type(t); await page.keyboard.press("Enter"); };
const ombres = async () => {
  if (!(await section.count())) await racine.locator('[data-planche-panneau-icone="ombres"]').click();
  await section.waitFor();
};
/** Le réseau est vraiment coupé pour la page : même l'API locale ne répond plus. */
const reseau = () => page.evaluate(() => fetch("/health", { cache: "no-store" }).then((r) => r.ok, () => false));
const couper = async () => { await context.setOffline(true); if (await reseau()) throw new Error("coupure du réseau sans effet"); };
/** Un premier appel peut encore échouer juste après la reprise (Chromium annonce le changement de réseau) : on attend la réponse. */
const retablir = async () => { await context.setOffline(false); await attendreDansLaPage(page, () => fetch("/health", { cache: "no-store" }).then((r) => r.ok, () => false), null, { timeout: 15000 }); };

const periode = async (du, au, pasJours, pasMinutes) => {
  await section.locator("[data-planche-heures-du]").fill(du);
  await section.locator("[data-planche-heures-au]").fill(au);
  await section.locator("[data-planche-heures-pas-jours]").selectOption(pasJours);
  await section.locator("[data-planche-heures-pas-minutes]").selectOption(pasMinutes);
};
const JUIN = ["2026-06-21", "2026-06-21", "1", "5"];
const LONGUE = ["2026-02-01", "2026-10-31", "2", "15"];
/** Pas de la grille, tapé dans Mesures : une grille fine fait durer le calcul au-delà de la coupure. */
const pasGrille = async (m) => { await section.locator("[data-planche-heures-pas]").click(); await vue.focus(); await saisir(m); await page.keyboard.press("Escape"); await choisirFaces(); };
const lancer = async () => {
  const avant = await page.evaluate(() => window.fadiCalculsLances);
  await section.locator('[data-planche-commande="heures-ensoleillement"]').click();
  await page.waitForFunction((n) => window.fadiCalculsLances > n, avant);
};
const valeurs = async () => { await tableau.waitFor({ timeout: 120000 }); return section.locator("[data-planche-heures-moyenne]").allTextContents(); };
/** Toit et façade sud, retrouvés par leur géométrie. */
const choisirFaces = async () => {
  const { racine: c } = await modele();
  const face = (test) => Object.values(c.faces).find((f) => f.exterieur.every((s) => test(c.sommets[s].position)))?.id;
  const ids = [face((p) => Math.abs(p.z - 3) < 1e-6), face((p) => Math.abs(p.y) < 1e-6)];
  if (ids.some((i) => !i)) throw new Error("toit ou façade sud introuvable");
  await page.evaluate((x) => window.fadiPlanche.choisir(x), ids);
  await section.locator("[data-planche-heures-faces] b").filter({ hasText: /^2 \(/ }).waitFor();
};
const calculerJuin = async () => { await ombres(); await choisirFaces(); await periode(...JUIN); await lancer(); return valeurs(); };
/** Le dessin (sommets et faces), clés triées : le serveur ne garde pas leur ordre. */
const trier = (v) => (Array.isArray(v) ? v.map(trier) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, trier(v[k])])) : v);
const dessin = async () => { const { racine: c } = await modele(); return JSON.stringify(trier([c.sommets, c.faces])); };
const vide = async () => { const { racine: c } = await modele(); return Object.keys(c.faces).length === 0; };

/** Réponse du serveur à la lecture de la table d'heure légale. */
const tableRecue = () => page.waitForResponse((r) => r.url().includes("/sandbox/preferences/fuseau-solaire?") && r.status() === 200, { timeout: 30000 });

/** Ce que gardent les caches du service worker. */
const caches_ = () => page.evaluate(async () => {
  const chemins = [];
  for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) chemins.push(new URL(r.url).pathname);
  return { worker: chemins.some((c) => /^\/assets\/ensoleillement\.worker/.test(c)), api: chemins.filter((c) => !/^\/(assets|parcelle)\/|^\/(index\.html|chargement\.json|favicon\.svg)$/.test(c)) };
});

try {
  const emailA = `calcul-coupure-a-${Date.now()}@example.com`, emailB = `calcul-coupure-b-${Date.now()}@example.com`;
  await inscrireDansLaPage(page, emailA, MOT_DE_PASSE, BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${BASE}/sandbox`);
  await planchePrete();
  // Installation finie (mise en cache comprise) et page prise en charge par le vrai service worker.
  await page.waitForFunction(() => navigator.serviceWorker?.controller?.state === "activated", null, { timeout: 60000 });

  // Boîte 4 × 3 × 3 m, Emplacement et fuseau.
  await vue.focus();
  await page.keyboard.press("r");
  await cliquer({ x: 0, y: 0, z: 0 });
  await page.mouse.move(...(await ecran({ x: 2, y: 1.5, z: 0 })), { steps: 4 });
  await saisir("4;3");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
  await page.keyboard.press("p");
  await cliquer({ x: 2, y: 1.5, z: 0 });
  await saisir("3");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 6);
  await page.keyboard.press("Escape");
  await racine.locator("[data-planche-menu-ouvrir]").click();
  await racine.locator('[data-planche-menu-item="extensions"]').click();
  await page.locator('[data-planche-extension-interrupteur="emplacement"]').click();
  const iconeLieu = racine.locator('[data-planche-panneau-icone="emplacement"]');
  await iconeLieu.waitFor({ state: "attached" });
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await iconeLieu.click();
  const lieu = racine.locator("[data-planche-lieu]");
  for (const [champ, valeur] of [["lieu", "Lieu d'essai"], ["latitude", "46,2"], ["longitude", "6,15"], ["nord", "0"]]) await lieu.locator(`[data-planche-lieu-champ="${champ}"]`).fill(valeur);
  await lieu.locator("[data-planche-lieu-enregistrer]").click();
  await ombres();
  // La coupure attend la table d'heure légale du fuseau choisi, reçue du serveur et gardée sur l'appareil.
  await Promise.all([tableRecue(), racine.locator("[data-planche-ombres-fuseau]").selectOption("Europe/Zurich")]);
  await page.waitForFunction(() => Object.keys(localStorage).some((c) => c.startsWith("fadi-fuseau-solaire:Europe/Zurich:")));
  const reference = await dessin();
  // Dessin reçu par le serveur avant la coupure : A doit le retrouver après le passage de B.
  await attendreDansLaPage(page, async () => {
    const { planches } = await (await fetch("/sandbox/planches")).json();
    if (!planches?.length) return false;
    const recu = JSON.stringify(await (await fetch(`/sandbox/planches/${planches[0].id}`)).json());
    return recu.includes("Lieu d'essai") && recu.includes("Europe/Zurich");
  }, null, { timeout: 60000 });

  // 1. Coupure et rechargement avant tout calcul.
  const cache = await caches_();
  check("service worker : le Worker de calcul est déjà dans le cache, aucune réponse de l'API n'y est", cache.worker && cache.api.length === 0, JSON.stringify(cache));
  await couper();
  await page.reload();
  await planchePrete();
  check("sans réseau, page rechargée : le dessin est là", (await dessin()) === reference);
  const sansReseau = await calculerJuin();
  check("sans réseau : le premier calcul aboutit, une valeur par face", sansReseau.length === 2 && sansReseau.every((v) => Number(v.replace(",", ".")) > 0), sansReseau.join(" ; "));
  await page.screenshot({ path: `${OUT}/1-calcul-sans-reseau.png` });

  // 2. Retour du réseau.
  // Le serveur répond d'abord 502 : la copie et le résultat restent ; la reprise suivante lit la vraie table.
  await context.route("**/sandbox/preferences/fuseau-solaire?**", (r) => r.fulfill({ status: 502, body: "" }));
  const panne = page.waitForResponse((r) => r.url().includes("/sandbox/preferences/fuseau-solaire?") && r.status() === 502, { timeout: 30000 }).then(() => true, () => false);
  await retablir();
  const recue502 = await panne;
  await page.waitForTimeout(500);
  check("réseau revenu, serveur en panne : la copie et le résultat restent", recue502 && (await tableau.count()) === 1 && JSON.stringify(await valeurs()) === JSON.stringify(sansReseau));
  await context.unroute("**/sandbox/preferences/fuseau-solaire?**");
  await couper();
  const relue = tableRecue().then(() => true, () => false);
  await retablir();
  check("réseau revenu, page non rechargée : la table d'heure légale est relue au serveur", await relue);
  check("même table relue : le résultat reste affiché", (await tableau.count()) === 1);
  await section.locator("[data-planche-heures-effacer]").click();
  await lancer();
  const enLigne = await valeurs();
  check("réseau revenu : mêmes valeurs", JSON.stringify(enLigne) === JSON.stringify(sansReseau), enLigne.join(" ; "));

  const rechargee = tableRecue().then(() => true, () => false);
  await page.reload();
  await planchePrete();
  await ombres();
  check("page rechargée en ligne : la table vient d'une nouvelle réponse du serveur", await rechargee);
  const apresRechargement = await calculerJuin();
  check("page rechargée en ligne : mêmes valeurs", JSON.stringify(apresRechargement) === JSON.stringify(sansReseau), apresRechargement.join(" ; "));

  // 3. Coupure pendant un calcul.
  await section.locator("[data-planche-heures-effacer]").click();
  await pasGrille("0,2");
  await periode(...LONGUE);
  await lancer();
  const enLigneLongue = await valeurs();
  await section.locator("[data-planche-heures-effacer]").click();
  await tableau.waitFor({ state: "detached" });
  await lancer();
  await couper();
  const enCours = (await tableau.count()) === 0;
  const t0 = Date.now();
  const coupe = await valeurs();
  console.log(`i calcul fini ${Date.now() - t0} ms après la coupure`);
  check("coupure pendant le calcul : mêmes valeurs que le même calcul en ligne, dessin inchangé",
    enCours && enLigneLongue.length === 2 && JSON.stringify(coupe) === JSON.stringify(enLigneLongue) && (await dessin()) === reference, `${coupe.join(" ; ")} (en ligne : ${enLigneLongue.join(" ; ")})`);

  // 4. Rechargement pendant un calcul, toujours sans réseau.
  await section.locator("[data-planche-heures-effacer]").click();
  await lancer();
  const interrompu = (await tableau.count()) === 0;
  await page.reload();
  await planchePrete();
  await ombres();
  check("rechargement pendant le calcul : aucun résultat partiel, dessin inchangé", interrompu && (await tableau.count()) === 0 && (await dessin()) === reference);
  const refait = await calculerJuin();
  check("après le rechargement : le calcul se refait à l'identique", JSON.stringify(refait) === JSON.stringify(sansReseau), refait.join(" ; "));

  // 5. Changement de compte sur le même navigateur.
  await retablir();
  const autre = await browser.newContext();
  if ((await inscrireAvecContexte(autre.request, BASE, { email: emailB, password: MOT_DE_PASSE })).status !== 201) throw new Error("inscription de B");
  await autre.close();
  const entrer = async (email) => {
    await page.goto(`${BASE}/accueil`);
    await page.getByRole("button", { name: "Compte", exact: true }).click();
    await page.getByRole("button", { name: "Se déconnecter", exact: true }).click();
    await page.waitForFunction(() => localStorage.getItem("fadi.lastUser") === null);
    await page.goto(`${BASE}/connexion`);
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="password"]', MOT_DE_PASSE);
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/(accueil|projets)$/);
    await page.goto(`${BASE}/sandbox`);
    await planchePrete();
  };
  const rienDeA = async () => (await vide()) && (await tableau.count()) === 0 && (await page.locator("[data-superposition]").count()) === 0;
  await entrer(emailB);
  check("autre compte : ni dessin ni résultat du premier", await rienDeA());
  check("autre compte : le fuseau du projet du premier n'est plus sur l'appareil", await page.evaluate(() => !Object.keys(localStorage).some((c) => c.startsWith("fadi-fuseau-solaire:"))));
  await couper();
  await page.reload();
  await planchePrete();
  check("autre compte, sans réseau et page rechargée : toujours rien du premier", await rienDeA());
  await page.screenshot({ path: `${OUT}/2-autre-compte-sans-reseau.png` });
  await retablir();
  await entrer(emailA);
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 6, null, { timeout: 20000 });
  check("premier compte revenu : son dessin est là", (await dessin()) === reference);
  const retour = await calculerJuin();
  check("premier compte revenu : même calcul, mêmes valeurs", JSON.stringify(retour) === JSON.stringify(sansReseau), retour.join(" ; "));
  check("service worker : toujours aucune réponse de l'API en cache", (await caches_()).api.length === 0);
  check("aucune erreur de page", erreurs.length === 0, erreurs.join(" | "));
} catch (e) {
  check("recette menée à son terme", false, e instanceof Error ? e.stack : String(e));
  await page.screenshot({ path: `${OUT}/echec.png` }).catch(() => {});
}
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette Panne de réseau pendant un calcul : tout est vert.");
process.exit(echecs ? 1 : 0);
