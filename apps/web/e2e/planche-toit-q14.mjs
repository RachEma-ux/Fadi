/**
 * Recette Q14 « Toit Planche » (LOD, lot Q14c) : une toiture native fait l'aller-retour complet, sans perdre son identité.
 * Témoin synthétique de la recette (pas P.118) : niveau « Combles (recette Q14) » à 2,85, toiture monopente 30°, 0,22.
 * - FR, 1280 × 800 : compte neuf, Planche (sandbox), niveau de travail, outil Toiture (Ctrl+Maj+Espace, Maj+B, O) ;
 *   la toiture part sur le serveur (brouillon) avec ses paramètres ; rechargement : même identifiant, même occurrence,
 *   même type, pente, épaisseur et niveau ;
 * - IFC (U, puis Maj+U) : le fichier téléchargé est relu par `admettreToitsQ14` (Q14a) : un IfcRoof admis, identifiant
 *   métier = identifiant Planche, GlobalId stable (celui de l'occurrence), niveau « Combles (recette Q14) », type, pente et
 *   épaisseur déclarés dans Fadi_Toiture, promotion possible ;
 * - EN, 390 × 844 : un autre compte reçoit la même Planche sur le serveur et la rouvre depuis son compte : mêmes valeurs ;
 *   Info entité de la toiture en anglais ; aucune erreur JavaScript. Captures et IFC dans OUT.
 *
 * Écrit dans la base (deux comptes de recette et leurs Planches) :
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-toit-q14 NODE_OPTIONS=--import=tsx node apps/web/e2e/planche-toit-q14.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { admettreToitsQ14, guidIfc } from "@parcours/sandbox-planche-model";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-toit-q14";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};
const NIVEAU = "Combles (recette Q14)";
const Z = 2.85;
/** Ce qui doit survivre à chaque pas : identité, occurrence, paramètres saisis, niveau. */
const empreinte = (m, id) => {
  const t = m.annotations?.toitures?.[id];
  if (!t) return null;
  const n = Object.values(m.annotations?.niveaux ?? {}).find((x) => x.nom === NIVEAU);
  return JSON.stringify({ id: t.id, occurrence: t.occurrence, type: t.type, pente: t.pente, epaisseur: t.epaisseur, niveau: n ? [n.id, n.altitude] : null, occ: !!m.racine.occurrences[t.occurrence] });
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const erreurs = [];
try {
  // ——— 1. FR, 1280 × 800 : niveau, toiture posée à l'outil.
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, locale: "fr-CH", acceptDownloads: true });
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => erreurs.push(`FR : ${e.message}`));
  const telechargements = [];
  page.on("download", (d) => telechargements.push(d));
  await inscrireDansLaPage(page, `toit-q14-${Date.now()}@example.com`, "planche-toit-q14-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.waitForTimeout(800);
  const vue = page.locator("[data-planche-vue]");
  const modele = () => page.evaluate(() => window.fadiPlanche.modele());
  const deuxTemps = async (touche) => {
    await vue.focus();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+Shift+Space");
    await page.locator("[data-planche-deux-temps]").waitFor();
    await page.keyboard.press(touche);
    await page.waitForTimeout(80);
  };

  const niveaux = page.locator("[data-planche-niveaux]");
  await page.locator("[data-planche-panneau-icone='niveaux']").click();
  await niveaux.waitFor();
  await niveaux.locator("[data-planche-niveau-champ='nom']").fill(NIVEAU);
  await niveaux.locator("[data-planche-niveau-champ='altitude']").fill("2,85");
  await niveaux.locator("[data-planche-niveau-champ='hauteur']").fill("2,50");
  await niveaux.locator("[data-planche-commande='ajouter-niveau']").click();
  await niveaux.locator("[data-planche-niveau]").first().waitFor();
  const niveau = Object.values((await modele()).annotations?.niveaux ?? {}).find((n) => n.nom === NIVEAU);
  check(`niveau « ${NIVEAU} » à 2,85`, !!niveau && Math.abs(niveau.altitude - Z) < 1e-9, JSON.stringify(niveau ?? null));
  await niveaux.locator(`[data-planche-niveau='${niveau?.id}']`).click();
  await niveaux.locator("[data-planche-commande='travailler-niveau']").click();

  await deuxTemps("Shift+B");
  await page.locator("[data-planche-deux-temps-commande='outil:toiture']").waitFor();
  await page.keyboard.press("o");
  const barre = page.locator("[data-planche-toiture-barre]");
  await barre.waitFor();
  await barre.locator("[data-planche-option-valeur='type:monopente']").click();
  await barre.locator("[data-planche-toiture-champ='pente']").fill("30");
  await barre.locator("[data-planche-toiture-champ='epaisseur']").fill("0,22");
  for (const p of [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 8 }, { x: 0, y: 8 }]) {
    const e = await pointVisiblePlanche(page, { ...p, z: Z });
    await page.mouse.move(e.x - 6, e.y - 4, { steps: 3 });
    await page.mouse.move(e.x, e.y, { steps: 3 });
    await page.mouse.click(e.x, e.y);
  }
  await vue.focus();
  await page.keyboard.press("Enter");
  // Monopente : le contour fermé demande l'arête d'égout ; Entrée prend le côté le plus long.
  await page.waitForTimeout(300);
  if (!Object.keys((await modele()).annotations?.toitures ?? {}).length) {
    await vue.focus();
    await page.keyboard.press("Enter");
  }
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.toitures ?? {}).length === 1);
  const m0 = await modele();
  const [toit] = Object.values(m0.annotations.toitures);
  const reference = empreinte(m0, toit.id);
  check(
    "toiture posée : monopente 30°, 0,22, au niveau de travail",
    toit.type === "monopente" && toit.pente === 30 && Math.abs(toit.epaisseur - 0.22) < 1e-9 && Math.abs(toit.contour[0].z - Z) < 1e-6,
    reference,
  );
  await page.screenshot({ path: `${OUT}/1-fr-toiture-posee.png` });

  // ——— 2. Enregistrée sur le serveur, puis rechargement.
  const brouillon = () => page.evaluate(async () => {
    const r = await fetch("/sandbox/planches/brouillon", { credentials: "include" });
    return r.ok ? (await r.json()).modele : null;
  });
  let serveur = null;
  for (const fin = Date.now() + 20000; Date.now() < fin; await page.waitForTimeout(250)) {
    const m = await brouillon();
    if (m && empreinte(m, toit.id) === reference) { serveur = m; break; }
  }
  check("serveur : la toiture est enregistrée avec le même identifiant et les mêmes paramètres", !!serveur, serveur ? "" : "absente ou différente");
  await page.reload();
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction((id) => !!window.fadiPlanche?.modele().annotations?.toitures?.[id], toit.id, { timeout: 20000 }).catch(() => undefined);
  const recharge = empreinte(await modele(), toit.id);
  check("rechargement : même toiture (identifiant, occurrence, type, pente, épaisseur, niveau)", recharge === reference, String(recharge));

  // ——— 3. Export IFC relu par l'admission Q14a.
  await deuxTemps("u");
  await page.locator("[data-planche-ifc]").waitFor();
  await deuxTemps("Shift+U");
  for (let i = 0; i < 100 && telechargements.length < 1; i++) await page.waitForTimeout(100);
  const ifc = telechargements.length ? readFileSync(await telechargements.shift().path(), "utf8") : "";
  if (ifc) writeFileSync(`${OUT}/recette-toit-q14.ifc`, ifc);
  check("Maj+U : un fichier IFC est téléchargé", ifc.startsWith("ISO-10303-21;"), String(ifc.length));
  const m1 = await modele();
  const occurrence = m1.racine.occurrences[toit.occurrence];
  const gidAttendu = occurrence?.ifc?.globalId ?? guidIfc(`objet|${toit.occurrence}`);
  const admission = admettreToitsQ14(ifc);
  const toits = admission.ok ? admission.toits : [];
  const lu = toits.find((x) => x.idMetier === toit.id);
  check("admission Q14 : un seul IfcRoof, admis", toits.length === 1 && lu?.etat === "admis", JSON.stringify(admission.ok ? toits : admission.erreur));
  check("admission Q14 : identifiant métier, occurrence et GlobalId stables", lu?.etat === "admis" && lu.occurrence === toit.occurrence && lu.globalId === gidAttendu, `${lu?.globalId} / ${gidAttendu}`);
  check(
    "admission Q14 : niveau, type, pente et épaisseur déclarés, promotion possible",
    lu?.etat === "admis" && lu.niveau.nom === NIVEAU && Math.abs(lu.niveau.altitude - Z) < 1e-6 && lu.type === "monopente" && lu.pente === 30 && lu.epaisseur === 0.22 && lu.promotion.etat === "possible",
    JSON.stringify(lu ?? null),
  );
  await page.screenshot({ path: `${OUT}/2-fr-ifc.png` });

  // ——— 4. EN, 390 × 844 : un autre compte rouvre la même Planche depuis le serveur.
  const tel = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: "en-GB" });
  const p2 = await tel.newPage();
  p2.setDefaultTimeout(30000);
  p2.on("pageerror", (e) => erreurs.push(`EN : ${e.message}`));
  await p2.goto(`${BASE}/inscription`);
  await p2.locator("[data-choix-langue]").selectOption("en");
  await p2.waitForFunction(() => document.documentElement.lang === "en");
  await inscrireDansLaPage(p2, `toit-q14-en-${Date.now()}@example.com`, "planche-toit-q14-en-123", BASE, { dejaSurLaPage: true });
  await p2.waitForURL(/\/(accueil|projets)/);
  const id = "recette-toit-q14";
  const envoi = await tel.request.put(`${BASE}/sandbox/planches/${id}`, { data: { nom: "Toit Q14", modele: serveur ?? m1, versionBase: 0, operations: [] } });
  check("EN : la Planche est enregistrée sur le second compte", envoi.ok(), String(envoi.status()));
  await p2.goto(`${BASE}/sandbox`);
  await p2.waitForFunction(() => !!window.fadiPlanche, undefined, { timeout: 60000 });
  await p2.locator("[data-planche-menu-ouvrir]").click();
  await p2.locator("[data-planche-menu-item='ouvrir']").click();
  await p2.locator(`[data-planche-ouvrir-compte='${id}']`).click();
  await p2.waitForFunction((t) => !!window.fadiPlanche?.modele().annotations?.toitures?.[t], toit.id, { timeout: 20000 }).catch(() => undefined);
  const rouvert = empreinte(await p2.evaluate(() => window.fadiPlanche.modele()), toit.id);
  check("EN 390 : rouverte depuis le compte, même toiture", rouvert === reference, String(rouvert));
  await p2.evaluate((o) => window.fadiPlanche.choisir([o]), toit.occurrence);
  await p2.locator("[data-planche-panneau-icone='info-entite']").click();
  const info = p2.locator("[data-planche-panneau='info-entite']");
  await info.locator("[data-planche-info-toiture-type]").waitFor();
  check(
    "EN 390 : Info entité en anglais, monopente 30°, 0.22",
    (await p2.evaluate(() => document.documentElement.lang)) === "en" &&
      (await info.locator("[data-planche-info-toiture-type]").inputValue()) === "monopente" &&
      (await info.locator("[data-planche-info-toiture-pente]").inputValue()) === "30" &&
      (await info.locator("[data-planche-info-toiture-epaisseur]").inputValue()) === "0.22",
    `${await info.locator("[data-planche-info-toiture-epaisseur]").inputValue()}`,
  );
  await p2.screenshot({ path: `${OUT}/3-en-390-rouverte.png` });
  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
} finally {
  await browser.close();
}
if (echecs) {
  console.log(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette toit Q14 : tout est vert");
