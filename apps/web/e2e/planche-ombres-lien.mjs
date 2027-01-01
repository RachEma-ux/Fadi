/**
 * Ombres d'un lien de consultation (EXT-287). Exemple public du dépôt, lieu fictif.
 * La page est celle de l'application. La copie et les heures légales sortent des fonctions mêmes du serveur
 * (`copieDeConsultation`, `tableFuseauSolaire`) ; aucune donnée n'est écrite.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-ombres-lien node apps/web/e2e/planche-ombres-lien.mjs
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { tsImport } from "tsx/esm/api";
import { dessinerP118 } from "./lib-p118-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-ombres-lien";
mkdirSync(OUT, { recursive: true });
const { tableFuseauSolaire } = await tsImport("../../api/src/lib/fuseau-solaire.ts", import.meta.url);
const { modele, K } = dessinerP118();
const LIEU = { latitude: 46, longitude: 7, nord: 12, fuseau: "Europe/Zurich" };
const scene = (id, heure) => ({ id, nom: `Vue ${id}`, position: K.v3(60, -60, 50), cible: K.v3(8, 12, 6), champDeVision: 35, projection: "perspective", soleil: { annee: 2027, jour: 172, heure } });
const scenes = Object.fromEntries([9, 12, 15, 18].map((h, i) => [`s${i}`, scene(`s${i}`, h)]));

function copie({ emplacement = LIEU, rubriques = ["ombres"], position = true } = {}) {
  const m = { ...modele, annotations: { ...modele.annotations, scenes, reglages: { ...modele.annotations.reglages, emplacement } } };
  const r = K.copieDeConsultation(K.figerDossierConsultation(m, { revision: "essai", rubriques, ...(position ? { position: true } : {}) }), "Exemple", { accordee: position });
  assert.ok(r.ok, r.motif);
  return r.modele;
}
const CAS = { pret: copie(), sansNord: copie({ emplacement: { ...LIEU, nord: 0 } }), sansPosition: copie({ position: false }), sansRubrique: copie({ rubriques: [] }) };

const navigateur = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const erreurs = [];
async function ouvrir(cas, { langue = "fr", largeur = 1280, hauteur = 800, reduit = false, panne = false } = {}) {
  const contexte = await navigateur.newContext({ viewport: { width: largeur, height: hauteur }, deviceScaleFactor: 2, locale: "en-US", reducedMotion: reduit ? "reduce" : "no-preference", serviceWorkers: "block" });
  const page = await contexte.newPage(), etat = { panne, demandes: [], ecritures: 0 };
  page.setDefaultTimeout(60000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  page.on("request", (r) => { if (r.method() !== "GET") etat.ecritures++; });
  await page.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
  await page.route("**/consultation/api/**", (r) => {
    const u = new URL(r.request().url());
    if (!u.pathname.endsWith("/fuseau-solaire")) return r.fulfill({ json: { nom: "Exemple", creeLe: "2027-01-01T09:00:00Z", mesure: true, modele: CAS[cas] } });
    etat.demandes.push(u.search);
    return etat.panne ? r.fulfill({ status: 503, json: {} }) : r.fulfill({ json: tableFuseauSolaire(LIEU.fuseau, Number(u.searchParams.get("annee"))) });
  });
  await page.goto(`${BASE}/consultation/essai`);
  await page.waitForFunction(() => !!window.fadiConsultation);
  await page.locator("[data-consultation=pret] canvas").first().waitFor();
  return { page, etat, fermer: () => contexte.close() };
}
const panneau = (page) => page.locator("[data-consultation-ombres]");
const commande = (page, c) => page.locator(`[data-consultation-ombres-commande=${c}]`);
const etatOmbres = (page, e) => page.locator(`[data-consultation-ombres=${e}]`).waitFor();
const heure = (page) => page.locator("[data-consultation-ombres-heure]").inputValue().then(Number);
const image = (page) => page.locator("[data-planche-vue]").screenshot();
/** Pixels du sol à l'ombre : sa couleur (#e4e3de), assombrie d'une part fixe. */
const solALOmbre = async (page) => page.evaluate(async (png) => {
  const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob()), c = new OffscreenCanvas(i.width, i.height).getContext("2d");
  c.drawImage(i, 0, 0);
  const d = c.getImageData(0, 0, i.width, i.height).data;
  let n = 0;
  for (let k = 0; k < d.length; k += 4) if (Math.abs(d[k] - 174) < 4 && Math.abs(d[k + 1] - 173) < 4 && Math.abs(d[k + 2] - 169) < 4) n++;
  return n;
}, (await image(page)).toString("base64"));
const deborde = (page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);

try {
  for (const cas of ["sansPosition", "sansRubrique"]) {
    const { page, etat, fermer } = await ouvrir(cas);
    await page.keyboard.press("o");
    assert.deepEqual([await page.locator("[data-consultation-ombres-ouvrir]").count(), await panneau(page).count(), etat.demandes.length], [0, 0, 0], `${cas} : rien n'est proposé ni demandé`);
    await fermer();
    console.log(`✓ ${cas} : aucun bouton, aucune demande`);
  }

  for (const langue of ["fr", "en"]) for (const [largeur, hauteur] of [[390, 844], [1280, 800]]) {
    const nom = `${largeur}-${langue}`, { page, etat, fermer } = await ouvrir("pret", { langue, largeur, hauteur });
    const avant = await image(page);
    await page.locator("[data-consultation-ombres-ouvrir]").click();
    await etatOmbres(page, "montrees");
    assert.equal(await heure(page), 9, "La première heure de l'auteur est montrée d'abord");
    assert.equal(await page.locator("[data-consultation-ombres-jour]").innerText(), langue === "fr" ? "21 juin 2027" : "21 June 2027", "Date dans la langue de l'écran");
    const matin = await image(page);
    assert.notDeepEqual(matin, avant);
    await page.locator("[data-consultation-ombres-figee='15:00']").click();
    assert.equal(await heure(page), 15);
    assert.equal(await page.locator("[data-consultation-ombres-figee][aria-pressed=true]").innerText(), "15:00");
    await page.waitForTimeout(400);
    assert.notDeepEqual(await image(page), matin, "L'ombre suit l'heure");
    assert.ok(await solALOmbre(page) > 400, "Le bâtiment porte son ombre au sol");
    if (largeur === 1280) assert.equal(new Set(await page.locator("[data-consultation-ombres-figee]").evaluateAll((l) => l.map((b) => b.getBoundingClientRect().top))).size, 1, "Quatre heures sur une ligne");
    const [p, tr] = await Promise.all([panneau(page).boundingBox(), page.locator(".planche-triade").boundingBox()]);
    assert.ok(tr.x + tr.width <= p.x || tr.y + tr.height <= p.y, "Le repère des axes n'est pas sous le panneau");
    assert.equal(await page.locator("[data-consultation-ombres] details").evaluate((d) => d.open), largeur > 700, "Aide repliée au téléphone");
    assert.doesNotMatch(await panneau(page).innerText(), /46|azimut|latitude|longitude|°/i, "Aucune position écrite");
    assert.equal(await deborde(page), false);
    const vue = await page.locator("[data-planche-vue]").boundingBox();
    if (largeur < 700) assert.ok(p.height <= vue.height * 0.57, "Le bâtiment garde la place au-dessus du panneau");
    await page.screenshot({ path: `${OUT}/1-complete-${nom}.png` });

    await page.locator("[data-consultation-ombres-date]").fill("2027-12-21");
    await page.waitForFunction((t) => document.querySelector("[data-consultation-ombres-jour]")?.textContent === t, langue === "fr" ? "21 décembre 2027" : "21 December 2027");
    await page.locator("[data-consultation-ombres-heure]").fill("3");
    await etatOmbres(page, "nuit");
    await commande(page, "reduire").click();
    await commande(page, "rejouer").click();
    await page.waitForFunction(() => Number(document.querySelector("[data-consultation-ombres-heure]").value) > 9);
    await page.screenshot({ path: `${OUT}/2-allegee-rejeu-${nom}.png` });
    await commande(page, "rejouer").click();
    const arret = await heure(page);
    await page.waitForTimeout(700);
    assert.equal(await heure(page), arret, "La pause arrête le rejeu");
    await commande(page, "agrandir").click();
    // Nuit du changement d'heure : 2 h 30 n'existe pas.
    await page.locator("[data-consultation-ombres-date]").fill("2027-03-28");
    await page.locator("[data-consultation-ombres-heure]").fill("2.5");
    await etatOmbres(page, "non-evalue");
    await commande(page, "fermer").click();
    assert.equal(await panneau(page).count(), 0);
    assert.equal(await page.locator("[data-consultation-ombres-ouvrir]").evaluate((b) => b === document.activeElement), true, "Le bouton reprend le clavier");
    await page.keyboard.press("o");
    await panneau(page).waitFor();
    await page.keyboard.press("Escape");
    await panneau(page).waitFor({ state: "detached" });
    assert.equal(etat.ecritures, 0, "Aucune écriture");
    assert.deepEqual([...new Set(etat.demandes)], ["?annee=2027"], "Le lien ne demande que l'année");
    await fermer();

    const nord = await ouvrir("sansNord", { langue, largeur, hauteur });
    await nord.page.locator("[data-consultation-ombres-ouvrir]").click();
    await etatOmbres(nord.page, "non-evalue");
    assert.equal(await nord.page.locator("[data-consultation-ombres] input").count(), 0);
    await nord.page.screenshot({ path: `${OUT}/3-sans-nord-${nom}.png` });
    await nord.fermer();
    console.log(`✓ ${nom} : date, heure, rejeu, pause, nuit, heure absente, clavier, sans nord`);
  }

  const pas = await ouvrir("pret", { reduit: true });
  await pas.page.locator("[data-consultation-ombres-ouvrir]").click();
  await etatOmbres(pas.page, "montrees");
  assert.equal(await commande(pas.page, "rejouer").count(), 0, "Animations réduites : aucun rejeu automatique");
  await commande(pas.page, "apres").click();
  assert.equal(await heure(pas.page), 10);
  await pas.fermer();

  const panne = await ouvrir("pret", { panne: true });
  await panne.page.locator("[data-consultation-ombres-ouvrir]").click();
  await panne.page.locator("[data-consultation-ombres] [role=alert] button").waitFor();
  panne.etat.panne = false;
  await panne.page.locator("[data-consultation-ombres] [role=alert] button").click();
  await etatOmbres(panne.page, "montrees");
  await panne.fermer();
  console.log("✓ animations réduites, heures légales relues après une panne");
  assert.deepEqual(erreurs, []);
} finally {
  await navigateur.close();
}
