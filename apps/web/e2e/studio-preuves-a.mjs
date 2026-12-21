#!/usr/bin/env node
/**
 * Recette Studio — preuves du groupe A (point 2) : TEST-036, mise à jour du service worker pendant que des commandes
 * locales sont en attente, puis leur envoi sans perte. Application construite servie par l'API (WEB_DIST, service
 * worker actif), mode hors ligne de Playwright (`context.setOffline`) ; compte, projet et étude synthétiques.
 *
 *   1. hors ligne : un rectangle dessiné puis enregistré — l'enveloppe (requestId, baseRevisionId) attend dans IndexedDB ;
 *   2. réseau rétabli mais envoi des commandes bloqué : l'enveloppe reste en attente, rien n'atteint le serveur ;
 *   3. mise à jour du service worker pendant l'attente : un nouveau script est enregistré, installé et activé (changement
 *      de contrôleur de la page) ; la file locale est intacte (même requestId, même lot) ;
 *   4. envoi rétabli, page rouverte sous le nouveau service worker : l'enveloppe part avec le MÊME requestId, une seule
 *      révision est créée, le rectangle est dans la tête, plus rien n'est conservé sur l'appareil.
 *
 * Limite déclarée : la mise à jour enregistre un nouveau script (`/sw.js?maj=…`) du même build — même contrat de file
 * (`studioBrouillons`) ; une mise à jour vers un autre build (autre contrat) n'est pas jouée ici.
 *
 * BASE_URL=http://localhost:3001 node apps/web/e2e/studio-preuves-a.mjs
 */
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
let echecs = 0;
function check(nom, ok, detail = "") {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${String(detail).slice(0, 400)}` : ""}`);
  if (!ok) echecs += 1;
}
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });

/** Entrée IndexedDB du brouillon hors ligne de la variante (null si absente). */
const brouillonLocal = (page, cle) => page.evaluate((k) => new Promise((resolve, reject) => {
  const req = indexedDB.open("fadi-local");
  req.onerror = () => reject(req.error);
  req.onsuccess = () => {
    const db = req.result;
    if (!db.objectStoreNames.contains("studioBrouillons")) { db.close(); resolve(null); return; }
    const get = db.transaction("studioBrouillons").objectStore("studioBrouillons").get(k);
    get.onsuccess = () => { db.close(); resolve(get.result ? JSON.parse(get.result.donnees) : null); };
    get.onerror = () => { db.close(); reject(get.error); };
  };
}), cle);

async function atteindre(barre, selecteur) {
  const el = barre.locator(selecteur).first();
  await el.waitFor({ state: "attached" });
  for (let essai = 0; essai < 3 && !(await el.isVisible()); essai++) {
    const menu = await el.evaluate((n) => n.closest("[data-studio-menu-liste]")?.id ?? null);
    if (menu) {
      const bouton = barre.locator(`[aria-controls="${menu}"]`);
      if ((await bouton.getAttribute("aria-expanded")) !== "true") await bouton.click();
    }
    await el.waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
  }
  await el.waitFor({ state: "visible" });
  return el;
}

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  // E-16 TEST-036 (#859-R) : requêtes encore ouvertes (page et service workers), journalisées si l'activation du nouveau
  // service worker n'arrive pas : Chromium n'active un worker en attente qu'une fois les fetch de l'ancien terminés.
  const ouvertes = new Map();
  context.on("request", (r) => ouvertes.set(r, Date.now()));
  context.on("requestfinished", (r) => ouvertes.delete(r));
  context.on("requestfailed", (r) => ouvertes.delete(r));
  const requetesOuvertes = () => [...ouvertes].map(([r, t]) => ({ url: new URL(r.url()).pathname, methode: r.method(), type: r.resourceType(),
    sw: !!r.serviceWorker(), navigation: r.isNavigationRequest(), depuisMs: Date.now() - t }));
  page.setDefaultTimeout(20000);
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  page.on("dialog", (d) => void d.accept());
  await inscrireDansLaPage(page, `studio-preuves-a-${Date.now()}@example.com`, "studio-preuves-a-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  const api = async (method, path, data) => {
    const r = await context.request[method](`${BASE}${path}`, data === undefined ? undefined : { data });
    if (!r.ok()) throw new Error(`Préparation : ${method} ${path} → ${r.status()}`);
    return r.json();
  };
  const projet = await api("post", "/projects", { code: `P.STU.SW.${Date.now().toString(36).slice(-5)}`, name: "Studio — mise à jour du service worker" });
  const etude = await api("post", `/projects/${projet.id}/studio/studies`, { name: "Étude TEST-036" });
  const studyId = etude.study.id, variantId = etude.variant.id;
  const variantePath = `/projects/${projet.id}/studio/studies/${studyId}/variants/${variantId}`;
  const url = `${BASE}/studio/projets/${projet.id}/etudes/${studyId}/variantes/${variantId}`;
  const moi = await api("get", "/auth/me");
  const cle = `${moi.id}|${projet.id}|${studyId}|${variantId}`;
  const revisions = async () => (await api("get", `${variantePath}/revisions`)).revisions;
  const envois = [];
  page.on("request", (r) => { if (r.method() === "POST" && new URL(r.url()).pathname === `${variantePath}/commands`) envois.push(r.postDataJSON()); });
  const outils = page.getByRole("toolbar", { name: "Outils de dessin" });
  const proprietes = page.getByRole("complementary", { name: "Propriétés du dessin" });
  const rectangles = page.locator('svg [role="button"][aria-label^="Rectangle "]');
  const attendreEtat = (code) => page.locator(`[data-studio-hors-ligne="${code}"]`).waitFor({ timeout: 40000 });

  await page.goto(url);
  await outils.waitFor();
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 30000 });
  await page.reload();
  await outils.waitFor();
  await attendreEtat("en-ligne");
  const scriptAvant = await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL ?? null);
  const depart = (await revisions()).length;

  // 1. Hors ligne : dessin et enregistrement — l'enveloppe attend sur l'appareil.
  await context.setOffline(true);
  await attendreEtat("hors-ligne");
  await (await atteindre(outils, ':is(button,a)[aria-label="Rectangle"]')).click();
  for (const [nom, v] of [["X", 2], ["Y", 2], ["Largeur", 2], ["Hauteur", 1]]) await proprietes.getByLabel(nom, { exact: true }).fill(String(v));
  await proprietes.getByRole("button", { name: "Ajouter au dessin", exact: true }).click();
  await (await atteindre(page.getByRole("toolbar", { name: "Actions de l’espace" }), ':is(button)[aria-label="Enregistrer"]')).click();
  await page.locator('[data-studio-hors-ligne="en-attente"][data-studio-en-attente="1"]').waitFor();
  const conserve = await brouillonLocal(page, cle);
  const requestId = conserve?.plan?.requestIds?.[0];
  check("TEST-036 : hors ligne, commande locale en attente (enveloppe conservée avec requestId et baseRevisionId)", !!requestId && conserve.plan.base === etude.revision.id && conserve.plan.envoyes === 0, JSON.stringify(conserve?.plan));

  // 2. Réseau rétabli, envoi des commandes bloqué : l'enveloppe reste en attente.
  let bloque = true;
  await context.route("**/commands", (route) => (bloque ? route.abort("internetdisconnected") : route.continue()));
  await context.setOffline(false);
  await page.waitForTimeout(1500);
  check("TEST-036 : envoi bloqué — rien n'a atteint le serveur, l'enveloppe attend toujours", (await revisions()).length === depart && (await brouillonLocal(page, cle))?.plan?.requestIds?.[0] === requestId);

  // 3. Mise à jour du service worker pendant l'attente : nouveau script installé et activé, contrôleur changé.
  // L'installation du nouveau script remplit tout le précache (application, moteurs) : sur un runner chargé, elle dépasse
  // parfois 30 s (E-16, main f6601cbc, 21.12). On attend donc que la page soit contrôlée par le nouveau script, sans
  // course contre un délai fixe dans la page : l'attente est bornée côté recette à 120 s, l'état du worker est journalisé.
  await page.evaluate(() => navigator.serviceWorker.register(`/sw.js?maj=test-036-${Date.now()}`).then(() => true));
  const vu = await page.waitForFunction(() => navigator.serviceWorker.controller?.scriptURL?.includes("maj=test-036") ?? false,
    null, { timeout: 120000 }).then(() => true, () => false);
  const maj = await page.evaluate(async (changement) => {
    const reg = await navigator.serviceWorker.getRegistration();
    return { changement, script: navigator.serviceWorker.controller?.scriptURL ?? null, actif: reg?.active?.scriptURL ?? null,
      installation: reg?.installing?.state ?? reg?.waiting?.state ?? null,
      etats: { installing: reg?.installing?.state ?? null, waiting: reg?.waiting?.state ?? null, active: reg?.active?.state ?? null } };
  }, vu);
  if (!vu) console.log(`TEST-036 : activation non observée à l'échéance — requêtes encore ouvertes : ${JSON.stringify(requetesOuvertes())}`);
  const apresMaj = await brouillonLocal(page, cle);
  check("TEST-036 : service worker mis à jour pendant l'attente — nouveau script actif, contrôleur de la page changé",
    maj.changement === true && !!maj.script && maj.script !== scriptAvant && maj.script.includes("maj=test-036"), JSON.stringify({ scriptAvant, ...maj }));
  check("TEST-036 : file locale intacte après la mise à jour — même requestId, même lot, rien envoyé",
    apresMaj?.plan?.requestIds?.[0] === requestId && JSON.stringify(apresMaj.plan.lots) === JSON.stringify(conserve.plan.lots) && apresMaj.plan.envoyes === 0 && (await revisions()).length === depart,
    JSON.stringify(apresMaj?.plan));

  // 4. Envoi rétabli, page rouverte sous le nouveau service worker : l'enveloppe part, une seule fois.
  // L'envoi n'est rétabli qu'une fois l'ancienne page quittée : sans cela, la sonde de joignabilité de l'ancienne page
  // (3 s → 30 s) pouvait la réveiller entre le déblocage et le rechargement ; elle envoyait alors l'enveloppe elle-même,
  // et la page rouverte trouvait la file déjà vide (« Version serveur chargée ») — échec aléatoire, attente de 40 s.
  envois.length = 0;
  const rechargement = page.reload();
  await page.waitForEvent("framenavigated", { predicate: (f) => f === page.mainFrame() });
  bloque = false;
  await rechargement;
  await outils.waitFor();
  await page.getByRole("status").filter({ hasText: /^Enregistré sur le serveur$/ }).waitFor({ timeout: 40000 });
  await attendreEtat("en-ligne");
  const apres = await revisions();
  const tete = await api("get", variantePath);
  check("TEST-036 : après la mise à jour, la commande en attente est envoyée avec le même requestId — une seule révision, rectangle dans la tête",
    apres.length === depart + 1 && envois.length >= 1 && envois.every((e) => e.requestId === requestId) && tete.revision.document.objects.length === 1 && tete.revision.document.objects[0].type === "rectangle",
    `${apres.length - depart} révision(s), envois ${envois.map((e) => e.requestId).join()}`);
  check("TEST-036 : aucune file perdue ni rejouée en double — plus rien de conservé sur l'appareil, un rectangle affiché", (await brouillonLocal(page, cle)) === null && (await rectangles.count()) === 1);
  check("aucune erreur de page", erreurs.length === 0, erreurs.join(" | "));
} catch (e) {
  echecs += 1;
  console.log(`✗ recette interrompue — ${e instanceof Error ? e.stack ?? e.message : String(e)}`);
} finally {
  await browser.close();
}
console.log(echecs ? `\n${echecs} échec(s).` : "\nRecette des preuves Studio (groupe A) : tout est conforme.");
process.exit(echecs ? 1 : 0);
