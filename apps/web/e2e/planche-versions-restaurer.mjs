/**
 * « Versions et jalons » : lire et restaurer un jalon, à 390 et 1280 px, en français et en anglais (visa du 22.12.2026).
 * - jours pliés, résumé entier (« 3 jalons, dernier : … »), version courante du compte, « Seuls les jalons sont conservés » ;
 * - ouvrir en lecture : le dessin du jalon, rien d'enregistré, retour au dessin actuel ;
 * - restaurer : le dessin actuel est gardé d'abord ; déjà gardé, le jalon qui le garde est nommé et aucun n'est ajouté ;
 *   le ±0,00 du projet ne bouge pas et son écart se dit ; la nouvelle version part au compte ; Annuler rend le dessin d'avant ;
 * - jalon qui ne peut pas être gardé (stockage plein) : rien n'est restauré, l'écran le dit ;
 * - version plus récente enregistrée ailleurs : le dialogue de conflit s'ouvre, celle du compte n'est pas écrasée ;
 * - session de dessin : bouton inactif avec sa raison chez l'hôte, absent chez l'invité (une fois, 1280 px, français) ;
 * - aucun débordement, cibles de 44 px, aucune erreur JavaScript.
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-versions-restaurer node apps/web/e2e/planche-versions-restaurer.mjs
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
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
  await page.waitForTimeout(200);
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
    // Le même jalon redemandé : rien à restaurer.
    await demander(page, B);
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
    await page.locator("[data-planche-restauration-confirmer]").click();
    await page.locator("[data-planche-serveur-conflit] [role=alertdialog]").waitFor();
    await page.waitForTimeout(800);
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
  if ((await invite.page.locator("[data-planche-versions-poser]").isEnabled())) {
    await poser(invite.page, "Jalon d'invité");
    await choisirJalon(invite.page, "Jalon d'invité");
  }
  assert.equal(await invite.page.locator("[data-planche-versions-restaurer]").count(), 0, "invité : bouton absent");
  await invite.page.screenshot({ path: `${OUT}/9-session-invite.png` });
  await hote.contexte.close();
  await invite.contexte.close();
  console.log("✓ session : hôte et invité");
}

try {
  const seul = process.env.SEUL?.split(",");
  for (const langue of ["fr", "en"]) for (const largeur of [1280, 390]) if (!seul || seul.includes(`${largeur}-${langue}`)) await parcours(langue, largeur);
  if (!seul || seul.includes("session")) await session();
  console.log("Recette « Restaurer un jalon » : tout est vert");
} finally {
  await browser.close();
}
