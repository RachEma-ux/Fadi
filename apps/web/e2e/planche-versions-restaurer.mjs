/**
 * « Versions et jalons » : lire et restaurer un jalon, à 390 et 1280 px, en français et en anglais (visa du 22.12.2026).
 * - jours pliés, résumé entier (« 3 jalons, dernier : … »), version courante du compte, « Seuls les jalons sont conservés » ;
 * - ouvrir en lecture : le dessin du jalon, rien d'enregistré, retour au dessin actuel ;
 * - la commande « Restaurer un jalon » (Ctrl+Maj+Espace, Maj+L, J) ouvre la question du jalon choisi ;
 * - restaurer : le dessin actuel est gardé d'abord ; déjà gardé, le jalon qui le garde est nommé et aucun n'est ajouté ;
 *   le ±0,00 du projet ne bouge pas et son écart se dit ; la nouvelle version part au compte ; Annuler rend le dessin d'avant ;
 * - jalon qui ne peut pas être gardé (stockage plein) : rien n'est restauré, l'écran le dit ;
 * - version plus récente enregistrée ailleurs : le dialogue de conflit s'ouvre, celle du compte n'est pas écrasée ;
 * - le dessin posé est exactement celui du jalon, sans rien reprendre du dessin actuel : variante supprimée puis dalle
 *   ajoutée, balise courante, niveau de travail (une fois, 1280 px, français) ; « Réessayer » deux fois : une restauration ;
 * - session de dessin : bouton inactif avec sa raison chez l'hôte, absent chez l'invité (une fois, 1280 px, français) ;
 * - aucun débordement, cibles de 44 px, aucune erreur JavaScript.
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-versions-restaurer node apps/web/e2e/planche-versions-restaurer.mjs
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { appelPlaywright, inviterEtAccepter } from "./lib-invitations.mjs";
import { attendreSynchroAuRepos } from "./lib-synchro-planche.mjs";
import { choisirJalon, deplierVersions, jalonsAffiches } from "./lib-versions.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(BASE).hostname)) throw Error("Serveur de recette local requis.");
const OUT = process.env.OUT ?? "atelier-captures/planche-versions-restaurer";
mkdirSync(OUT, { recursive: true });
const TEXTES = {
  fr: { noms: ["Esquisse nord", "Variante toiture", "Dépôt permis"], resume: "3 jalons, dernier : Dépôt permis", regle: "Seuls les jalons sont conservés. Un enregistrement remplace le précédent.", courante: /^N° \d+ · \d\d\.\d\d\.\d{4} \d\d:\d\d$/, taille: /^\d+(,\d+)? (o|Ko|Mo)$/,
    garde: "Avant restauration", neuf: "Le dessin actuel est gardé dans un jalon «\u00a0Avant restauration\u00a0».", deja: (n) => `Le dessin actuel est déjà gardé dans le jalon «\u00a0${n}\u00a0». Aucun autre jalon n'est posé.`,
    zero: "Le ±0,00 du projet ne change pas : il reste à 12,50 m. Il était non défini à la pose du jalon.", faite: (n) => `«\u00a0${n}\u00a0» est restauré.`, finNeuf: "Votre dessin d'avant est dans le jalon «\u00a0Avant restauration\u00a0».", finDeja: (n) => `Votre dessin d'avant était déjà gardé dans le jalon «\u00a0${n}\u00a0».`,
    echec: "Rien n'a été restauré.", echecGarde: "n'a pas pu être gardé dans un jalon", session: "Session de dessin ouverte : terminez-la pour restaurer un jalon." },
  en: { noms: ["North sketch", "Roof option", "Permit filing"], resume: "3 milestones, latest: Permit filing", regle: "Only milestones are kept. Each save replaces the previous one.", courante: /^No\. \d+ · \d\d\.\d\d\.\d{4} \d\d:\d\d$/, taille: /^\d+([.,]\d+)? (B|KB|MB|o|Ko|Mo)$/,
    garde: "Before restore", neuf: "The current drawing is kept in a milestone “Before restore”.", deja: (n) => `The current drawing is already kept in the milestone “${n}”. No other milestone is set.`,
    zero: "The project ±0.00 does not change: it stays at 12.50 m. It was not defined when the milestone was set.", faite: (n) => `“${n}” is restored.`, finNeuf: "Your earlier drawing is in the milestone “Before restore”.", finDeja: (n) => `Your earlier drawing was already kept in the milestone “${n}”.`,
    echec: "Nothing was restored.", echecGarde: "could not be kept in a milestone" },
};
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

const ouvrirPlanche = async (page) => {
  await page.goto(`${BASE}/sandbox`);
  await page.locator("[data-planche-vue] canvas").waitFor({ timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
};
const deuxTemps = async (page, ...touches) => {
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.locator("[data-planche-deux-temps]").waitFor();
  for (const t of touches) await page.keyboard.press(t);
  await page.locator("[data-planche-deux-temps]").waitFor({ state: "detached" });
};
const panneau = (page) => page.locator("[data-planche-panneau='versions-jalons']");
const versions = async (page, ouvert = true) => {
  if (((await panneau(page).count()) > 0) !== ouvert) await deuxTemps(page, "v");
  await panneau(page).waitFor({ state: ouvert ? "visible" : "detached" });
};
/** Texte d'un dessin, clés triées : un jalon est rangé sous sa forme canonique, l'ordre des clés n'est pas un écart. */
const canonique = (x) => JSON.stringify(x, (_, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
const dessin = async (page) => canonique(await page.evaluate(() => window.fadiPlanche.modele().racine));
const faces = (page) => page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.faces).length);
const compte = (page) => page.evaluate(async () => (await fetch("/sandbox/planches/brouillon", { credentials: "include" })).json());
/** Rectangle posé au point (fx, fy) de la vue, panneau fermé. */
const rectangle = async (page, fx, fy) => {
  await versions(page, false);
  const n = await faces(page);
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("r");
  const c = await page.locator("[data-planche-vue] canvas").boundingBox();
  const x = c.x + c.width * fx, y = c.y + c.height * fy;
  await page.mouse.move(x, y, { steps: 4 });
  await page.mouse.click(x, y);
  await page.mouse.move(x + 30, y + 15, { steps: 4 });
  await page.keyboard.type("2;1");
  await page.keyboard.press("Enter");
  await page.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().racine.faces).length > k, n);
  await page.keyboard.press("Space");
  await page.keyboard.press("Escape");
};
const poser = async (page, nom) => {
  await versions(page);
  const n = (await jalonsAffiches(page)).length;
  await page.locator("[data-planche-versions-poser]").click();
  await page.locator("[data-planche-mesures-jalon]").waitFor();
  await page.locator("[data-planche-mesures]").fill(nom);
  await page.locator("[data-planche-mesures]").press("Enter");
  await page.waitForFunction((k) => document.querySelectorAll("[data-planche-versions-jalon]").length === k, n + 1);
};
const demander = async (page, nom) => {
  await versions(page);
  await choisirJalon(page, nom);
  await page.locator("[data-planche-versions-restaurer]").click();
  await page.locator("[data-planche-restauration]:not([data-planche-restauration='faite'])").waitFor();
};
const texte = async (page, sel) => (await page.locator(sel).innerText()).replace(/[\n\r]+/g, " ");
/** Débordement, cibles trop petites, textes coupés du panneau. */
const mesurer = (page) => panneau(page).evaluate((r) => {
  const visible = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && (e.closest("summary") || !e.closest("details:not([open])")); };
  const v = r.querySelector("[data-planche-versions]"), b = r.getBoundingClientRect();
  return {
    deborde: v.scrollWidth > v.clientWidth + 1 || b.left < -1 || b.right > innerWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1,
    petites: [...v.querySelectorAll("button, input, summary")].filter(visible).filter((e) => e.getBoundingClientRect().height < 43.5).map((e) => `${e.tagName} ${e.textContent.slice(0, 30)} ${Math.round(e.getBoundingClientRect().height)}`),
    coupes: [...v.querySelectorAll(".planche-versions-resume, dt, dd, b, p, small, button")].filter(visible).filter((e) => e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.slice(0, 50)),
  };
});
const sain = async (page, etape) => assert.deepEqual(await mesurer(page), { deborde: false, petites: [], coupes: [] }, etape);

async function parcours(langue, largeur) {
  const T = TEXTES[langue], nom = `${largeur}-${langue}`, [A, B, C] = T.noms;
  const contexte = await browser.newContext({ locale: langue === "en" ? "en-GB" : "fr-CH", viewport: { width: largeur, height: largeur < 500 ? 844 : 900 }, hasTouch: largeur < 500, deviceScaleFactor: Number(process.env.ECHELLE ?? 1) });
  await contexte.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
  const page = await contexte.newPage();
  page.setDefaultTimeout(25000);
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(String(e)));
  const capture = (x) => page.screenshot({ path: `${OUT}/${nom}-${x}.png` });
  const repos = () => attendreSynchroAuRepos(page, { envoiAccepte: true });
  try {
    await inscrireDansLaPage(page, `restaurer-${randomUUID()}@example.com`, randomUUID(), BASE);
    await page.waitForURL(/\/(accueil|projets)$/);
    await ouvrirPlanche(page);
    await repos();

    // Trois jalons, trois dessins ; le ±0,00 du projet est fixé ensuite.
    const etats = {};
    for (const [i, [j, x, y]] of [[A, 0.3, 0.5], [B, 0.3, 0.65], [C, 0.4, 0.8]].entries()) {
      await rectangle(page, x, y);
      assert.ok((await faces(page)) > i);
      await poser(page, j);
      etats[j] = await dessin(page);
    }
    await repos();
    await page.evaluate(() => new Promise((ok, ko) => {
      const r = indexedDB.open("fadi-local");
      r.onerror = () => ko(r.error);
      r.onsuccess = () => {
        const s = r.result.transaction("keyValue", "readwrite").objectStore("keyValue"), g = s.get("sandbox-planches-index");
        g.onsuccess = () => {
          const v = g.result, idx = JSON.parse(v.value);
          for (const p of idx.planches) if (p.id === idx.courante) p.altitudeRef = 12.5;
          s.put({ ...v, value: JSON.stringify(idx) }).onsuccess = () => (r.result.close(), ok(null));
        };
      };
    }));
    await page.reload();
    await ouvrirPlanche(page);
    await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.faces).length >= n, 3);

    // Jours pliés, résumé entier, règle, version courante.
    await versions(page);
    await page.locator("[data-planche-versions-jalon]").nth(2).waitFor({ state: "attached" });
    assert.equal(await page.locator("[data-planche-versions] details[open]").count(), 0, "sections pliées par défaut");
    assert.equal(await texte(page, "[data-section-pliable^='jour-'] .planche-versions-resume"), T.resume);
    assert.ok((await texte(page, "[data-planche-versions]")).includes(T.regle));
    // Rouverte sans changement, la Planche n'a rien renvoyé : un trait, enregistré, donne le numéro de version.
    await rectangle(page, 0.55, 0.6);
    await repos();
    await versions(page);
    assert.match(await texte(page, "[data-planche-versions-courante]"), T.courante);
    await page.locator("[data-section-pliable='version-courante'] > summary").click();
    await page.waitForFunction(() => /\d/.test(document.querySelector("[data-planche-versions-taille]")?.textContent ?? ""));
    assert.match((await texte(page, "[data-planche-versions-taille]")).replace(/\s/g, " "), T.taille);
    await sain(page, "version courante");
    await page.locator("[data-section-pliable='version-courante'] > summary").click();
    await capture("1-jours-plies");

    // Ouvrir en lecture : rien d'enregistré, retour au dessin actuel.
    const actuel = await dessin(page), v0 = (await compte(page)).version;
    await choisirJalon(page, A);
    await deplierVersions(page, ["references-"]);
    assert.match(await texte(page, "[data-planche-versions-empreinte]"), /^[0-9a-f]{4}…[0-9a-f]{4}$/);
    await sain(page, "jour ouvert");
    await capture("2-jour-ouvert");
    await page.locator("[data-planche-versions-lire]").click();
    await page.locator("[data-planche-consultation]").waitFor();
    assert.equal(await dessin(page), etats[A], "dessin du jalon en lecture");
    await versions(page);
    await choisirJalon(page, A);
    await page.locator("[data-planche-versions-lire]").click();
    await page.locator("[data-planche-consultation]").waitFor({ state: "detached" });
    assert.equal(await dessin(page), actuel, "dessin actuel rendu");
    assert.equal((await compte(page)).version, v0, "lecture : rien d'enregistré");

    // Jalon impossible à garder : rien n'est restauré, l'écran le dit.
    await demander(page, A);
    await page.evaluate(() => { window.__put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = () => { throw new DOMException("plein", "QuotaExceededError"); }; });
    await page.locator("[data-planche-restauration-confirmer]").click();
    await page.locator("[data-planche-restauration='echec']").waitFor();
    const refus = await texte(page, "[data-planche-restauration='echec']");
    assert.ok(refus.includes(T.echec) && refus.includes(T.echecGarde), refus);
    await sain(page, "refus");
    await capture("3-refus");
    await page.evaluate(() => { IDBObjectStore.prototype.put = window.__put; });
    assert.equal(await dessin(page), actuel);
    assert.equal((await jalonsAffiches(page)).length, 3, "aucun jalon affiché sans avoir été gardé");
    await page.locator("[data-planche-restauration-annuler]").click();

    // Restaurer : dessin actuel gardé d'abord, ±0,00 dit, un pas annulable, enregistré sur le compte.
    await demander(page, A);
    assert.equal(await texte(page, "[data-planche-restauration-garde]"), T.neuf);
    assert.equal(await texte(page, "[data-planche-restauration-zero]"), T.zero);
    await sain(page, "confirmation");
    await capture("4-confirmation");
    await page.locator("[data-planche-restauration-confirmer]").click();
    await page.locator("[data-planche-restauration='faite']").waitFor();
    const fait = await texte(page, "[data-planche-restauration='faite']");
    assert.ok(fait.includes(T.faite(A)) && fait.includes(T.finNeuf), fait);
    assert.equal(await dessin(page), etats[A]);
    assert.deepEqual((await jalonsAffiches(page)).map((j) => j.nom), [T.garde, C, B, A], "aucun jalon effacé");
    const vu = await page.evaluate(() => { const m = document.querySelector("[data-planche-restauration='faite'] > b").getBoundingClientRect(), p = document.querySelector("[data-planche-panneau='versions-jalons']").getBoundingClientRect(); return m.top >= p.top && m.bottom <= p.bottom; });
    assert.ok(vu, "message final sous les yeux, à la place de la question");
    await sain(page, "restauré");
    await capture("5-restaure");
    await repos();
    const c1 = await compte(page);
    assert.ok(c1.version > v0);
    assert.equal(canonique(c1.modele.racine), etats[A], "la version restaurée est sur le compte");
    await page.locator("[data-planche-vue]").focus();
    await page.keyboard.press("Control+z");
    await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.faces).length === n, Object.keys(JSON.parse(actuel).faces).length);
    assert.equal(await dessin(page), actuel, "Annuler rend le dessin d'avant");
    assert.equal((await jalonsAffiches(page)).length, 4, "Annuler ne retire aucun jalon");

    // Dessin déjà gardé (« Avant restauration ») : le jalon est nommé, aucun n'est ajouté.
    await demander(page, B);
    assert.equal(await texte(page, "[data-planche-restauration-garde]"), T.deja(T.garde));
    await capture("6-deja-garde");
    await page.locator("[data-planche-restauration-confirmer]").click();
    await page.locator("[data-planche-restauration='faite']").waitFor();
    assert.ok((await texte(page, "[data-planche-restauration='faite']")).includes(T.finDeja(T.garde)));
    assert.equal(await dessin(page), etats[B]);
    assert.equal((await jalonsAffiches(page)).length, 4);
    const altitude = await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open("fadi-local"); r.onsuccess = () => { const g = r.result.transaction("keyValue").objectStore("keyValue").get("sandbox-planches-index"); g.onsuccess = () => { const i = JSON.parse(g.result.value); r.result.close(); ok(i.planches.find((p) => p.id === i.courante).altitudeRef); }; }; }));
    assert.equal(altitude, 12.5, "±0,00 du projet inchangé");
    // Le même jalon redemandé, par la commande de la famille Collaboration : rien à restaurer.
    await deuxTemps(page, "Shift+L", "j");
    await page.locator("[data-planche-restauration='identique']").waitFor();
    await page.locator("[data-planche-restauration-annuler]").click();
    await repos();

    // Une version plus récente enregistrée ailleurs : montrée, jamais écrasée.
    const ailleurs = await page.evaluate(async () => {
      const g = await (await fetch("/sandbox/planches/brouillon", { credentials: "include" })).json();
      const r = await fetch("/sandbox/planches/brouillon", { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nom: "Autre appareil", modele: g.modele, versionBase: g.version }) });
      return { status: r.status, version: (await r.json()).version };
    });
    assert.equal(ailleurs.status, 200);
    await demander(page, C);
    // Ce que le compte répond à l'envoi du dessin restauré : un conflit, et rien d'accepté.
    const reponses = [];
    page.on("response", (r) => { if (r.request().method() === "PUT" && /\/sandbox\/planches\/[^/]+$/.test(r.url())) reponses.push(r.status()); });
    const refusCompte = page.waitForResponse((r) => r.request().method() === "PUT" && /\/sandbox\/planches\/[^/]+$/.test(r.url()) && r.status() === 409);
    await page.locator("[data-planche-restauration-confirmer]").click();
    await refusCompte;
    await page.locator("[data-planche-serveur-conflit] [role=alertdialog]").waitFor();
    await page.waitForFunction(() => document.querySelector("[data-planche-brouillon][data-sauvegarde]")?.getAttribute("data-serveur") === "conflit");
    assert.deepEqual([...new Set(reponses)], [409], "aucun envoi accepté");
    const c2 = await compte(page);
    assert.equal(c2.version, ailleurs.version, "version du compte non écrasée");
    assert.equal(canonique(c2.modele.racine), etats[B]);
    await capture("7-conflit");
    assert.deepEqual(erreurs, []);
    console.log(`✓ ${nom}`);
  } catch (e) {
    await capture("echec").catch(() => undefined);
    throw new Error(`${nom} : ${e.message}`, { cause: e });
  } finally {
    await contexte.close();
  }
}

/**
 * Le dessin restauré est celui du jalon, à la donnée près, quel que soit l'état de travail : aucun suivi d'opération
 * (variante active, balise courante, niveau de travail) ne s'y ajoute. Un seul pas, qu'Annuler défait.
 */
async function exact() {
  const contexte = await browser.newContext({ locale: "fr-CH", viewport: { width: 1280, height: 900 } });
  const page = await contexte.newPage();
  page.setDefaultTimeout(25000);
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(String(e)));
  const vue = page.locator("[data-planche-vue]");
  const entier = async () => canonique(await page.evaluate(() => window.fadiPlanche.modele()));
  const pas = () => page.evaluate(() => window.fadiPlanche.pas());
  const annotations = (cle) => page.evaluate((k) => Object.values(window.fadiPlanche.modele().annotations?.[k] ?? {}), cle);
  const ouvrirIcone = async (id) => {
    if ((await page.evaluate(() => window.fadiPlanche.panneau())) !== id) await page.locator(`[data-planche-panneau-icone='${id}']`).click();
    await page.waitForFunction((x) => window.fadiPlanche.panneau() === x, id);
  };
  const dalle = async (x, y) => {
    await versions(page, false);
    const n = (await annotations("dalles")).length;
    await vue.focus();
    await page.keyboard.press("Control+Shift+Space");
    await page.keyboard.press("Shift+B");
    await page.locator("[data-planche-deux-temps-commande='outil:dalle']").waitFor();
    await page.keyboard.press("f");
    await page.locator("[data-planche-dalle-barre]").waitFor();
    for (const [px, py] of [[x, y], [x + 3, y], [x + 3, y + 3], [x, y + 3]]) {
      const e = await pointVisiblePlanche(page, { x: px, y: py, z: 0 });
      await page.mouse.move(e.x - 6, e.y - 4, { steps: 3 });
      await page.mouse.move(e.x, e.y, { steps: 3 });
      await page.mouse.click(e.x, e.y);
    }
    await vue.focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().annotations?.dalles ?? {}).length === k + 1, n);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Space");
  };
  const toutEffacer = async () => {
    await vue.focus();
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Delete");
    await page.waitForFunction(() => { const r = window.fadiPlanche.modele().racine; return !Object.keys(r.faces).length && !Object.keys(r.occurrences).length; });
  };
  /** Restaure `nom` : le modèle entier doit être `attendu`, en un pas ; Annuler rend le dessin d'avant. */
  const verifier = async (nom, attendu, quoi, confirmer = () => page.locator("[data-planche-restauration-confirmer]").click()) => {
    const avant = await entier(), n = await pas();
    assert.ok(avant !== attendu, `${quoi} : le dessin a changé depuis le jalon`);
    if ((await page.locator("[data-planche-restauration-confirmer]").count()) === 0) await demander(page, nom);
    await confirmer();
    await page.locator("[data-planche-restauration='faite']").waitFor();
    assert.ok((await entier()) === attendu, `${quoi} : le dessin posé est celui du jalon`);
    assert.equal(await pas(), n + 1, `${quoi} : un seul pas`);
    await demander(page, nom);
    await page.locator("[data-planche-restauration='identique']").waitFor();
    await page.locator("[data-planche-restauration-annuler]").click();
    await vue.focus();
    await page.keyboard.press("Control+z");
    await page.waitForFunction((k) => window.fadiPlanche.pas() === k, n);
    assert.ok((await entier()) === avant, `${quoi} : Annuler rend le dessin d'avant`);
  };
  try {
    await inscrireDansLaPage(page, `restaurer-exact-${randomUUID()}@example.com`, randomUUID(), BASE);
    await page.waitForURL(/\/(accueil|projets)$/);
    await ouvrirPlanche(page);
    await attendreSynchroAuRepos(page);

    // Variante A active à la pose ; supprimée depuis, puis une dalle ajoutée dans la base : elle ne revient pas.
    await dalle(0, 0);
    await deuxTemps(page, "Shift+B", "Shift+N");
    await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.variantes ?? {}).some((v) => v.active));
    await dalle(5, 0);
    await poser(page, "Variante A");
    const variante = await entier();
    const [a] = await annotations("variantes");
    if ((await page.locator("[data-planche-variantes]").count()) === 0) await deuxTemps(page, "Shift+B", "Shift+V");
    await page.locator(`[data-planche-variante-supprimer='${a.id}']`).click();
    await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.variantes ?? {}).length === 0);
    await dalle(0, 5);
    await verifier("Variante A", variante, "variante supprimée puis dalle ajoutée");
    await page.screenshot({ path: `${OUT}/10-exact-variante.png` });

    // Balise courante choisie depuis : les objets du jalon, effacés entre-temps, ne la reçoivent pas.
    await toutEffacer();
    await rectangle(page, 0.35, 0.6);
    await ouvrirIcone("balises");
    await page.locator("[data-section-pliable='nouvelle-balise'] > summary").click();
    await page.locator("[data-planche-balise-nom]").fill("Projeté");
    await page.locator("[data-planche-balise-creer]").click();
    await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.balises ?? {}).some((b) => b.nom === "Projeté"));
    await poser(page, "Sans balise");
    const sansBalise = await entier();
    await toutEffacer();
    await ouvrirIcone("balises");
    const projete = (await page.evaluate(() => Object.entries(window.fadiPlanche.modele().annotations.balises))).find(([, b]) => b.nom === "Projeté")[0];
    await page.locator("[data-planche-balise-courante]").selectOption(projete);
    await page.waitForFunction((b) => window.fadiPlanche.balise() === b, projete);
    await verifier("Sans balise", sansBalise, "balise courante");

    // Niveau de travail choisi depuis : le groupe du jalon ne lui est pas rattaché. « Réessayer » touché deux fois.
    await rectangle(page, 0.35, 0.6);
    await vue.focus();
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Control+g");
    await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 1);
    await ouvrirIcone("niveaux");
    for (const [champ, valeur] of [["nom", "RDC"], ["altitude", "0"], ["hauteur", "2,85"]]) await page.locator(`[data-planche-niveaux] [data-planche-niveau-champ='${champ}']`).fill(valeur);
    await page.locator("[data-planche-niveaux] [data-planche-commande='ajouter-niveau']").click();
    await page.locator("[data-planche-niveaux] [data-planche-niveau]").first().waitFor();
    await poser(page, "Sans niveau");
    const sansNiveau = await entier();
    assert.ok(!Object.values(JSON.parse(sansNiveau).racine.occurrences)[0].niveau, "groupe posé avant le niveau de travail");
    await toutEffacer();
    await ouvrirIcone("niveaux");
    await page.locator("[data-planche-niveaux] [data-planche-niveau]").first().click();
    await page.locator("[data-planche-niveaux] [data-planche-commande='travailler-niveau']").click();
    await page.locator("[data-planche-niveau-travail]").waitFor();
    await demander(page, "Sans niveau");
    await page.evaluate(() => { window.__put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = () => { throw new DOMException("plein", "QuotaExceededError"); }; });
    await page.locator("[data-planche-restauration-confirmer]").click();
    await page.locator("[data-planche-restauration='echec']").waitFor();
    await page.evaluate(() => { IDBObjectStore.prototype.put = window.__put; });
    const jalons = (await jalonsAffiches(page)).length;
    await verifier("Sans niveau", sansNiveau, "niveau de travail", () => page.evaluate(() => { const b = document.querySelector("[data-planche-restauration='echec'] [data-planche-restauration-confirmer]"); b.click(); b.click(); }));
    await versions(page);
    assert.equal((await jalonsAffiches(page)).length, jalons + 1, "« Réessayer » deux fois : un seul jalon gardé");
    assert.deepEqual(erreurs, []);
    console.log("✓ dessin posé exactement : variante, balise courante, niveau de travail");
  } catch (e) {
    await page.screenshot({ path: `${OUT}/exact-echec.png` }).catch(() => undefined);
    throw new Error(`exact : ${e.message}`, { cause: e });
  } finally {
    await contexte.close();
  }
}

/** Session de dessin : l'hôte voit le bouton inactif et sa raison ; l'invité ne le voit pas. */
async function session() {
  const T = TEXTES.fr;
  const ouvrir = async (nom) => {
    const contexte = await browser.newContext({ locale: "fr-CH", viewport: { width: 1280, height: 900 } });
    const page = await contexte.newPage();
    page.setDefaultTimeout(25000);
    const email = `restaurer-${nom}-${randomUUID()}@example.com`;
    await inscrireDansLaPage(page, email, randomUUID(), BASE);
    await page.waitForURL(/\/(accueil|projets)$/);
    return { page, email, contexte, appel: appelPlaywright(contexte.request, BASE) };
  };
  const hote = await ouvrir("hote"), invite = await ouvrir("invite");
  const projet = await hote.appel("POST", "/projects", { code: `VJ-${Date.now().toString(36).slice(-5)}`, name: "Projet d'essai" });
  assert.equal(projet.status, 201);
  assert.ok((await inviterEtAccepter(hote.appel, invite.appel, projet.body.id, invite.email, "editeur")).ok);
  for (const q of [hote, invite]) { await ouvrirPlanche(q.page); await attendreSynchroAuRepos(q.page, { envoiAccepte: true }); }
  await rectangle(hote.page, 0.35, 0.5);
  await poser(hote.page, "Dépôt permis");
  await deuxTemps(hote.page, "Shift+B", "m");
  await hote.page.locator("[data-planche-session-projet]").selectOption(projet.body.id);
  await hote.page.locator("[data-planche-session-ouvrir]").click();
  await hote.page.locator("[data-planche-session-bandeau='connecte']").waitFor();
  const option = hote.page.locator("[data-planche-session-membre] option", { hasText: invite.email });
  await option.waitFor({ state: "attached" });
  await hote.page.locator("[data-planche-session-membre]").selectOption(await option.getAttribute("value"));
  await hote.page.locator("[data-planche-session-inviter]").click();
  await versions(hote.page);
  await choisirJalon(hote.page, "Dépôt permis");
  assert.ok(await hote.page.locator("[data-planche-versions-restaurer]").isDisabled(), "hôte : bouton inactif");
  assert.equal(await texte(hote.page, "[data-planche-versions-motif]"), T.session);
  await sain(hote.page, "session");
  await hote.page.screenshot({ path: `${OUT}/8-session-hote.png` });
  await deuxTemps(invite.page, "Shift+B", "m");
  await invite.page.locator("[data-planche-session-rejoindre]").first().click();
  await invite.page.locator("[data-planche-session-bandeau='connecte']").waitFor();
  await invite.page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length > 0);
  await versions(invite.page);
  // L'invité a un jalon, choisi : ses commandes sont à l'écran, « Restaurer » n'en fait pas partie.
  await poser(invite.page, "Jalon d'invité");
  await choisirJalon(invite.page, "Jalon d'invité");
  await invite.page.locator("[data-planche-versions-lire]").waitFor();
  assert.equal(await invite.page.locator("[data-planche-versions-restaurer]").count(), 0, "invité : bouton absent");
  await invite.page.screenshot({ path: `${OUT}/9-session-invite.png` });
  await hote.contexte.close();
  await invite.contexte.close();
  console.log("✓ session : hôte et invité");
}

try {
  const seul = process.env.SEUL?.split(",");
  for (const langue of ["fr", "en"]) for (const largeur of [1280, 390]) if (!seul || seul.includes(`${largeur}-${langue}`)) await parcours(langue, largeur);
  if (!seul || seul.includes("exact")) await exact();
  if (!seul || seul.includes("session")) await session();
  console.log("Recette « Restaurer un jalon » : tout est vert");
} finally {
  await browser.close();
}
