/**
 * Recette « Escalier droit » de la Planche (cas 4 du catalogue des extensions, lot C1, étape 4c ; maquette
 * `analyses/catalogue-extensions/cas-4/maquettes/c1-etape-4c-escalier.png`) :
 * - deux niveaux (RDC, R+1) et leur sol fini saisis dans le panneau Niveaux ; une dalle sur R+1 ;
 * - Ctrl+Maj+Espace, Maj+B, I choisit l'outil Escalier ; la famille Bâtiment le liste ;
 * - barre d'options : nom et raccourci, De RDC à R+1, largeur, marches, paillasse, Droit ; valeur invalide signalée ;
 * - deux clics posent la volée en un pas, du niveau fini de départ au niveau fini d'arrivée ;
 * - Info entité : niveaux, hauteur et giron calculés, contremarches modifiées en un pas, trémie proposée puis percée sur
 *   accord (Percer) ; sans sol fini, la hauteur est « non évaluée » et l'escalier n'est pas posé ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-escalier node apps/web/e2e/planche-escalier.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { attendreSynchroAuRepos } from "./lib-synchro-planche.mjs";
import { verifierRaccordEscaliersV2 } from "./planche-escaliers-v2-raccord.mjs";
import { deplierInfo } from "./lib-info-entite.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-escalier";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" }));
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `escalier-${Date.now()}@example.com`, "planche-escalier-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
// Dessin écrit et envoi au repos : la première commande ne croise pas l'enregistrement de l'ouverture.
await attendreSynchroAuRepos(page);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const escaliers = async () => Object.values((await modele()).annotations?.escaliers ?? {});
const vue = page.locator("[data-planche-vue]");
const panneau = page.locator("[data-planche-niveaux]");
const lignes = panneau.locator("[data-planche-niveau]");
const cliquer = async (p) => {
  const e = await pointVisiblePlanche(page, p);
  await page.mouse.move(e.x - 6, e.y - 4, { steps: 3 });
  await page.mouse.move(e.x, e.y, { steps: 3 });
  await page.mouse.click(e.x, e.y);
};
const commande = async (lettre, id) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+B");
  await page.locator(`[data-planche-deux-temps-commande='outil:${id}']`).waitFor();
  await page.keyboard.press(lettre);
};

// --- Deux niveaux, sans sol fini d'abord ------------------------------------------------------------------------------------
await page.locator("[data-planche-panneau-icone='niveaux']").click();
await panneau.waitFor();
await panneau.locator("[data-planche-niveau-champ='nom']").fill("RDC");
await panneau.locator("[data-planche-niveau-champ='altitude']").fill("0");
await panneau.locator("[data-planche-niveau-champ='hauteur']").fill("2,85");
await panneau.locator("[data-planche-commande='ajouter-niveau']").click();
await lignes.first().waitFor();
await panneau.locator("[data-planche-commande='ajouter-niveau']").click();
await page.waitForFunction(() => document.querySelectorAll("[data-planche-niveau]").length === 2);
const niveaux = Object.values((await modele()).annotations?.niveaux ?? {});
const rdc = niveaux.find((n) => n.nom === "RDC");
const r1 = niveaux.find((n) => n.nom === "R+1");
check("deux niveaux RDC (0,00) et R+1 (2,85)", !!rdc && !!r1 && rdc.altitude === 0 && Math.abs(r1.altitude - 2.85) < 1e-9, JSON.stringify(niveaux.map((n) => [n.nom, n.altitude])));

// --- Une dalle sur R+1 (niveau de travail R+1) -------------------------------------------------------------------------------
await panneau.locator(`[data-planche-niveau='${r1.id}']`).click();
await panneau.locator("[data-planche-commande='travailler-niveau']").click();
await commande("f", "dalle");
await page.locator("[data-planche-dalle-barre]").waitFor();
for (const p of [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 4 }, { x: 0, y: 4 }]) await cliquer({ ...p, z: 2.85 });
await vue.focus();
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.dalles ?? {}).length === 1);
await panneau.locator(`[data-planche-niveau='${rdc.id}']`).click();
await panneau.locator("[data-planche-commande='travailler-niveau']").click();

// --- Outil Escalier par le menu par familles ---------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+B");
await page.locator("[data-planche-deux-temps-commande='outil:escalier']").waitFor();
check("famille Bâtiment : l'outil Escalier est listé avec sa touche I", ((await page.locator("[data-planche-deux-temps-commande='outil:escalier']").textContent()) ?? "").includes("Escalier"));
await page.keyboard.press("i");
const barre = page.locator("[data-planche-escalier-barre]");
await barre.waitFor();
check("Ctrl+Maj+Espace, Maj+B, I choisit l'outil Escalier", (await page.evaluate(() => window.fadiPlanche.outil())) === "escalier");
const texteBarre = (await barre.textContent()) ?? "";
check(
  "barre d'options : nom et raccourci, De RDC à R+1, 1,00, 16 marches, 0,18, Droit",
  (await barre.locator('.planche-options-tete[title="Escalier (Ctrl+Maj+Espace, Maj+B, I)"]').count()) === 1 &&
    (await barre.locator("[data-planche-escalier-niveau='depart']").inputValue()) === rdc.id &&
    (await barre.locator("[data-planche-escalier-niveau='arrivee']").inputValue()) === r1.id &&
    (await barre.locator("[data-planche-escalier-champ='largeur']").inputValue()) === "1,00" &&
    (await barre.locator("[data-planche-escalier-champ='marches']").inputValue()) === "16" &&
    (await barre.locator("[data-planche-escalier-champ='paillasse']").inputValue()) === "0,18" &&
    (await barre.locator("[data-planche-option-valeur='type:droit']").getAttribute("aria-pressed")) === "true",
  texteBarre,
);
await barre.locator("[data-planche-escalier-champ='marches']").fill("1");
check("une seule marche : signalée", (await barre.locator("[data-planche-escalier-champ='marches'][aria-invalid='true']").count()) === 1);
await barre.locator("[data-planche-escalier-champ='marches']").fill("16");

// --- Sans sol fini : non évaluée, rien n'est posé ---------------------------------------------------------------------------
const pas0 = await pas();
await cliquer({ x: 1, y: 2, z: 0 });
await cliquer({ x: 5, y: 2, z: 0 });
await page.waitForFunction(() => document.body.textContent.includes("non évaluée"));
check("sans sol fini : « non évaluée », l'escalier n'est pas posé", (await pas()) === pas0 && (await escaliers()).length === 0);
await vue.focus();
await page.keyboard.press("Escape");

// --- Sol fini 0,08 sur les deux niveaux ------------------------------------------------------------------------------------
for (const n of [rdc, r1]) {
  const champ = panneau.locator(`[data-planche-niveau-sol-fini='${n.id}']`);
  await champ.fill("0,08");
  await champ.press("Enter");
  await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.niveaux[id].solFini === 0.08, n.id);
}
check("sol fini 0,08 saisi sur RDC et R+1", true);

// --- Deux clics : la volée est posée en un pas ----------------------------------------------------------------------------
await commande("i", "escalier");
await barre.waitFor();
const pas1 = await pas();
await cliquer({ x: 1, y: 2, z: 0 });
await cliquer({ x: 5, y: 2, z: 0 });
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.escaliers ?? {}).length === 1);
let [esc] = await escaliers();
check(
  "deux clics : escalier posé en un pas, RDC → R+1, 16 contremarches, sélectionné",
  (await pas()) === pas1 + 1 && esc.depart === rdc.id && esc.arrivee === r1.id && esc.contremarches === 16 && Math.abs(esc.a.z - 0.08) < 1e-9 && JSON.stringify(await page.evaluate(() => window.fadiPlanche.selection())).includes(esc.occurrence),
  JSON.stringify({ d: esc.depart, a: esc.arrivee, z: esc.a.z }),
);
await page.screenshot({ path: `${OUT}/1-escalier.png` });

// --- Info entité ----------------------------------------------------------------------------------------------------------
await page.locator("[data-planche-panneau-icone='info-entite']").click();
const info = page.locator("[data-planche-panneau='info-entite']");
await deplierInfo(page, "escalier");
await info.locator("[data-planche-info-escalier-contremarches]").waitFor();
const hauteur = Number(await info.locator("[data-planche-info-escalier-hauteur]").getAttribute("data-planche-info-escalier-hauteur"));
const giron = Number(await info.locator("[data-planche-info-escalier-giron]").getAttribute("data-planche-info-escalier-giron"));
check(
  "Info entité : RDC – R+1, hauteur 2,85 (niveaux finis), giron calculé, 1,00, 0,18",
  ((await info.locator("[data-planche-info-escalier-niveaux]").textContent()) ?? "").includes("RDC") &&
    Math.abs(hauteur - 2.85) < 1e-6 &&
    ((await info.locator("[data-planche-info-escalier-hauteur]").textContent()) ?? "").includes("niveaux finis") &&
    Math.abs(giron - Math.hypot(esc.b.x - esc.a.x, esc.b.y - esc.a.y) / 15) < 1e-6 &&
    (await info.locator("[data-planche-info-escalier-largeur]").inputValue()) === "1,00" &&
    (await info.locator("[data-planche-info-escalier-paillasse]").inputValue()) === "0,18",
  JSON.stringify({ hauteur, giron }),
);
check("trémie proposée dans la dalle de R+1, jamais percée sans accord", (await info.locator("[data-planche-info-escalier-tremie]").getAttribute("data-planche-info-escalier-tremie")) === "proposee" && Object.values((await modele()).annotations.dalles)[0].tremies.length === 0);
await info.screenshot({ path: `${OUT}/2-info-entite-escalier.png` });
const pas2 = await pas();
const cm = info.locator("[data-planche-info-escalier-contremarches]");
await cm.fill("17");
await cm.press("Enter");
await cm.blur();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.escaliers)[0].contremarches === 17);
check("Entrée puis blur : 17 contremarches, un seul pas et même occurrence", (await pas()) === pas2 + 1 && (await escaliers())[0].id === esc.id && (await escaliers())[0].occurrence === esc.occurrence);
const largeurInfo = info.locator("[data-planche-info-escalier-largeur]");
await largeurInfo.fill("1,10");
await largeurInfo.blur();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.escaliers)[0].largeur === 1.1);
check("blur historique : largeur modifiée en un pas, même occurrence", (await pas()) === pas2 + 2 && (await escaliers())[0].occurrence === esc.occurrence);
await largeurInfo.fill("1,100");
await largeurInfo.blur();
check("blur d’une valeur numérique équivalente : aucun pas", (await pas()) === pas2 + 2);
const paillasseInfo = info.locator("[data-planche-info-escalier-paillasse]");
await paillasseInfo.fill("0,22");
await paillasseInfo.press("Escape");
await paillasseInfo.blur();
check("Échap puis blur : paillasse restaurée, aucun pas", (await pas()) === pas2 + 2 && (await paillasseInfo.inputValue()) === "0,18");

const pas3 = await pas();
await info.locator("[data-planche-info-escalier-percer]").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.dalles)[0].tremies.length === 1);
await info.locator("[data-planche-info-escalier-tremie='percee']").waitFor();
check("Percer : trémie percée dans la dalle de R+1, en un pas", (await pas()) === pas3 + 1);
await page.screenshot({ path: `${OUT}/3-tremie-percee.png` });

// --- Annuler -------------------------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.dalles)[0].tremies.length === 0);
check("Annuler : la trémie disparaît", true);

try {
  await verifierRaccordEscaliersV2({ base: BASE, page });
} catch (e) {
  check("Escaliers V2 : raccord officiel", false, e instanceof Error ? e.stack ?? e.message : String(e));
} finally {
  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
  await browser.close();
}
console.log(echecs === 0 ? "\nRecette Escalier : tout est conforme." : `\nRecette Escalier : ${echecs} échec(s).`);
process.exit(echecs === 0 ? 0 : 1);
