#!/usr/bin/env node
/**
 * Studio 05 · droits au moment de l'export (QA-28), vraie API et vraie base, service worker actif. Une publication est lue,
 * exportée en HTML et imprimée ; les deux documents sont produits en PDF puis relus. Ses couches sont ensuite retirées,
 * page encore ouverte : lire, exporter et imprimer sont refusés avec leur motif, l'aperçu déjà affiché disparaît, et aucune
 * copie de la publication ne reste dans le navigateur, avec ou sans réseau. FR 1280 et EN 390.
 *
 * Données fictives au large dans l'Atlantique. La base (`DATABASE_URL`, locale et jetable) ne sert qu'à retirer les couches.
 *
 *   BASE_URL=http://localhost:3001 DATABASE_URL=postgresql://… OUT=atelier-captures/studio05-droits-export \
 *     node apps/web/e2e/studio05-droits-export.mjs
 */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import pg from "pg";
import { chromium } from "playwright";
import { appelant, creerEconomique, documentEconomique, etudeDeSitePubliee } from "./lib-envoi-mesures.mjs";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { lirePdf, serrer, texteSerre } from "./lib-pdf-texte.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/studio05-droits-export";
const BASE_DE_DONNEES = process.env.DATABASE_URL ?? "";
if (!["localhost", "127.0.0.1"].includes(new URL(BASE_DE_DONNEES).hostname)) throw new Error("DATABASE_URL doit désigner une base locale jetable");
mkdirSync(OUT, { recursive: true });

const NOM = "Étude de site fictive", CONCLUSION = "Conclusion SECRETE";
const TEXTES = {
  fr: { ouvrir: "Ouvrir", voir: "Voir", imprimer: "Imprimer", exporter: "Exporter en HTML", proposer: "Proposer au Parcours", economie: "Envoyer à Studio 06", refus: "Une référence de source n’est pas qualifiée pour cet usage", part: "Part du périmètre", limite: "Hors périmètre, trous et contacts de bord" },
  en: { ouvrir: "Open", voir: "View", imprimer: "Print", exporter: "Export HTML", proposer: "Propose to the Journey", economie: "Send to Studio 06", refus: "A source reference is not qualified for this use", part: "Share of the perimeter", limite: "Excluding outside the perimeter, holes and edge contacts" },
};

const sql = new pg.Client({ connectionString: BASE_DE_DONNEES });
await sql.connect();
const navigateur = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined }));

/** Tout ce que le navigateur garde pour ce site : caches du service worker, stockage local et IndexedDB. */
const copiesGardees = (page, traces) => page.evaluate(async (traces) => {
  const trouvees = [];
  const chercher = (ou, texte) => { for (const t of traces) if (texte.includes(t)) trouvees.push(`${ou} : ${t}`); };
  let lus = 0;
  for (const nom of await caches.keys()) {
    const cache = await caches.open(nom);
    for (const requete of await cache.keys()) {
      lus++;
      const { pathname } = new URL(requete.url);
      if (/^\/(studio05|geodata)\/api\//.test(pathname)) trouvees.push(`${nom} : ${pathname}`);
      if (!/\.(js|css|wasm|woff2?|png|svg)$/.test(pathname)) chercher(nom, await (await cache.match(requete)).text());
    }
  }
  for (const s of [localStorage, sessionStorage]) for (let i = 0; i < s.length; i++) chercher("stockage " + s.key(i), s.getItem(s.key(i)) ?? "");
  for (const { name } of await indexedDB.databases()) {
    const base = await new Promise((ok, ko) => { const d = indexedDB.open(name); d.onsuccess = () => ok(d.result); d.onerror = () => ko(d.error); });
    for (const magasin of base.objectStoreNames) {
      const valeurs = await new Promise((ok, ko) => { const d = base.transaction(magasin).objectStore(magasin).getAll(); d.onsuccess = () => ok(d.result); d.onerror = () => ko(d.error); });
      chercher(`${name}/${magasin}`, JSON.stringify(valeurs) ?? "");
    }
    base.close();
  }
  return { lus, trouvees };
}, traces);

/** Un compte neuf, son étude publiée, un destinataire de chaque sorte, et l'onglet Livrer ouvert. */
async function preparer(langue, largeur) {
  const T = TEXTES[langue];
  const essai = `${langue}-${largeur}-${randomUUID().slice(0, 8)}`;
  const contexte = await navigateur.newContext({ viewport: { width: largeur, height: 900 }, acceptDownloads: true });
  const email = `droits-export-${essai}@example.test`;
  assert.equal((await inscrireAvecContexte(contexte.request, BASE, { email, password: randomBytes(18).toString("hex") })).status, 201);
  await contexte.addInitScript((l) => {
    localStorage.setItem("fadi.langue", l);
    // L'impression réelle ouvrirait une boîte du système : elle est comptée, et la page reste dans son état imprimé.
    window.impressions = 0;
    window.print = () => { window.impressions++; };
  }, langue);
  const page = await contexte.newPage();
  const anomalies = [], telechargements = [];
  page.on("pageerror", (e) => anomalies.push(e.message));
  page.on("download", (d) => telechargements.push(d));
  const etude = await etudeDeSitePubliee(appelant({ request: contexte.request }, BASE), "DEX-" + essai.slice(-6));
  const publiee = await etude.publier(0);
  // Un destinataire de chaque sorte : étude économique, Planche du compte, dessin du projet.
  const api = appelant({ request: contexte.request }, BASE);
  await creerEconomique(api, documentEconomique(etude.projet.id));
  await api("POST", `/projects/${etude.projet.id}/studio/studies`, { name: "Dessin fictif" }, 201);
  await page.goto(BASE + "/sandbox");
  await page.waitForResponse((r) => r.request().method() === "PUT" && new URL(r.url()).pathname.startsWith("/sandbox/planches/") && r.ok());
  const chemin = `${etude.chemin}/publications/${publiee.id}`;

  const module05 = page.locator(".analyse-sites");
  const publications = module05.locator('details[data-livrer-section="publications"]');
  const apercu = module05.locator(".as-livrer-apercu");
  const destinataires = module05.locator('details[data-livrer-section="destinataires"]');
  const ouvrirLivrer = async () => {
    await page.goto(BASE + "/studio/analyse-sites?onglet=cadrer");
    const etudes = module05.locator("[data-etudes-section]");
    await etudes.locator(":scope > summary").click();
    await etudes.locator("select option").filter({ hasText: NOM }).waitFor({ state: "attached" });
    await etudes.locator("select").selectOption({ label: NOM });
    await etudes.getByRole("button", { name: T.ouvrir, exact: true }).first().click();
    await module05.locator("header").getByText(NOM, { exact: true }).waitFor();
    await module05.locator('nav a[href*="onglet=livrer"]').click();
    for (const s of [publications, destinataires]) {
      await s.waitFor();
      if (!await s.evaluate((d) => d.open)) await s.locator(":scope > summary").click();
    }
  };
  await ouvrirLivrer();
  const bouton = (nom) => publications.getByRole("button", { name: nom, exact: true });
  /** Le vrai retrait des couches de ce compte : une version retirée ne revient pas. */
  const retirer = async () => {
    const { rowCount } = await sql.query(`UPDATE geodata_versions v SET etat = 'retiree', retiree_le = now(), motif_retrait = 'Recette'
      FROM geodata_espaces e JOIN users u ON u.id = e.proprietaire_id WHERE v.espace_id = e.id AND v.etat = 'publiee' AND u.email = $1`, [email]);
    assert.equal(rowCount, 2, "deux couches retirées");
  };
  /** Ce qui n'est plus servi ne reste pas à l'écran. */
  const apercuParti = async (nom) => {
    await module05.getByText(CONCLUSION, { exact: true }).waitFor({ state: "detached" });
    assert.equal(await module05.locator("[data-livrer-mesure]").count(), 0, `${nom} : une mesure retirée reste affichée`);
  };
  return { T, contexte, page, anomalies, telechargements, publiee, chemin, module05, publications, apercu, destinataires, bouton, retirer, apercuParti };
}

async function jouer(langue, largeur) {
  const { T, contexte, page, anomalies, telechargements, publiee, chemin, module05, publications, apercu, bouton, retirer, apercuParti } = await preparer(langue, largeur);
  const capture = (nom) => page.screenshot({ path: `${OUT}/${nom}-${langue}-${largeur}.png`, fullPage: true });
  // Le service worker commande la page : ce qui suit vaut aussi pour ses caches.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));

  // --- La publication se lit, se télécharge et s'imprime.
  await bouton(T.voir).click();
  await apercu.getByText(CONCLUSION, { exact: true }).waitFor();
  const pourcentage = (await apercu.locator("[data-livrer-mesure] dd").first().innerText()).trim();
  assert.match(pourcentage, /^\d+([.,]\d+)?\s?%$/);
  await capture("1-lue");
  const [fichier] = await Promise.all([page.waitForEvent("download"), bouton(T.exporter).click()]);
  const morceaux = [];
  for await (const m of await fichier.createReadStream()) morceaux.push(m);
  const html = Buffer.concat(morceaux).toString("utf8");

  // PDF 1 : le fichier HTML, ouvert seul comme le ferait son destinataire, sans réseau. Il est en français (D-163).
  const lecteur = await navigateur.newContext({ offline: true });
  const seul = await lecteur.newPage();
  await seul.setContent(html);
  const pdfFichier = await seul.pdf({ format: "A4" });
  await lecteur.close();
  writeFileSync(`${OUT}/dossier-${langue}-${largeur}.pdf`, pdfFichier);
  const luFichier = texteSerre(lirePdf(pdfFichier));
  const pourcentageFr = pourcentage.replace(".", ",").replace(/\s?%$/, " %");
  for (const attendu of [NOM, "Question fictive ?", CONCLUSION, TEXTES.fr.part, pourcentageFr, TEXTES.fr.limite, "Couche SECRETE"]) assert.ok(luFichier.includes(serrer(attendu)), `PDF du fichier : « ${attendu} » absent de ${luFichier.slice(0, 1500)}`);

  // PDF 2 : « Imprimer » dans l'application : la publication seule, sans les panneaux ni le menu.
  await bouton(T.imprimer).click();
  await page.waitForFunction(() => window.impressions === 1);
  const pdfPage = await page.pdf({ format: "A4" });
  writeFileSync(`${OUT}/impression-${langue}-${largeur}.pdf`, pdfPage);
  const luPage = texteSerre(lirePdf(pdfPage));
  for (const attendu of [NOM, CONCLUSION, T.part, pourcentage.replace(/\s/g, " "), T.limite]) assert.ok(luPage.includes(serrer(attendu)), `PDF de l'impression : « ${attendu} » absent de ${luPage.slice(0, 1500)}`);
  for (const absent of [T.exporter, T.imprimer]) assert.ok(!luPage.includes(serrer(absent)), `PDF de l'impression : le bouton « ${absent} » y figure`);
  // Ni la forme ni la position de la parcelle ne sortent.
  for (const lu of [luFichier, luPage]) assert.doesNotMatch(lu, /-2[78]\.99|(?<!\d)-28(?!\d)|30\.00/);
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));

  // --- Ses couches sont retirées pendant que la page est ouverte.
  await retirer();
  const avant = telechargements.length;
  for (const nom of [T.exporter, T.imprimer, T.voir]) {
    const [reponse] = await Promise.all([page.waitForResponse((r) => new URL(r.url()).pathname === chemin), bouton(nom).click()]);
    assert.deepEqual([reponse.status(), (await reponse.json()).error, reponse.fromServiceWorker()], [422, "source_reference_unavailable", false], nom);
    await publications.getByRole("alert").getByText(T.refus, { exact: false }).waitFor();
    await apercuParti(nom);
  }
  assert.equal(telechargements.length, avant, "aucun fichier produit après le retrait");
  assert.equal(await page.evaluate(() => window.impressions), 1, "aucune impression après le retrait");
  await capture("2-refusee");

  // --- Aucune copie dans le navigateur : cache HTTP, caches du service worker, stockages.
  const depuisCache = await page.evaluate((u) => fetch(u, { cache: "only-if-cached", mode: "same-origin" }).then((r) => r.ok, () => false), chemin);
  assert.equal(depuisCache, false, "le cache HTTP rend encore la publication");
  const { lus, trouvees } = await copiesGardees(page, [CONCLUSION, publiee.id + '","publieLe']);
  assert.ok(lus > 10, `caches du service worker lus : ${lus} fichiers`);
  assert.deepEqual(trouvees, [], "copies de la publication dans le navigateur");
  await contexte.setOffline(true);
  await page.reload();
  await module05.waitFor();
  assert.equal(await page.evaluate((u) => fetch(u).then((r) => r.ok, () => false), chemin), false, "hors connexion, la publication est encore servie");
  assert.equal(await page.getByText(CONCLUSION).count(), 0, "hors connexion, la publication est encore affichée");
  assert.deepEqual(anomalies, []);
  await contexte.close();
  console.log(`${langue} ${largeur} : dossier et impression relus en PDF (${pourcentage}), refus après le retrait, aucune copie dans ${lus} fichiers gardés.`);
}

/** Le refus reçu par un seul geste de l'onglet, pendant que l'aperçu est ouvert. */
async function jouerGeste(nom) {
  const { T, contexte, page, anomalies, chemin, publications, apercu, destinataires, bouton, retirer, apercuParti } = await preparer("fr", 1280);
  const commande = {
    voir: bouton(T.voir), imprimer: bouton(T.imprimer), exporter: bouton(T.exporter),
    parcours: destinataires.getByRole("button", { name: T.proposer, exact: true }),
    planche: destinataires.locator('[data-livrer-remise="00"] [data-livrer-remise-envoyer]'),
    dessin: destinataires.locator('[data-livrer-remise="01"] [data-livrer-remise-envoyer]'),
    economie: destinataires.getByRole("button", { name: T.economie, exact: true }),
  }[nom];
  await commande.waitFor();
  await bouton(T.voir).click();
  await apercu.getByText(CONCLUSION, { exact: true }).waitFor();
  if (nom === "voir") {
    // Un serveur occupé n'est pas un refus : l'aperçu reste.
    const adresse = (u) => u.pathname === chemin;
    await page.route(adresse, (route) => route.fulfill({ status: 429, json: { error: "rate_limited", message: "Trop de demandes." } }));
    await commande.click();
    await publications.getByRole("alert").waitFor();
    assert.equal(await apercu.getByText(CONCLUSION, { exact: true }).count(), 1, "l'aperçu part alors que le serveur est seulement occupé");
    await page.unroute(adresse);
  }
  await retirer();
  await commande.click();
  await apercuParti(nom);
  assert.deepEqual(anomalies, []);
  await contexte.close();
  console.log(`${nom} : l'aperçu se ferme au refus.`);
}

try {
  for (const nom of ["voir", "imprimer", "exporter", "parcours", "planche", "dessin", "economie"]) await jouerGeste(nom);
  for (const [langue, largeur] of [["fr", 1280], ["en", 390]]) await jouer(langue, largeur);
} finally {
  await navigateur.close();
  await sql.end();
}
console.log("Studio 05 QA-28 : droits relus au moment de l'export, PDF produits puis relus.");
