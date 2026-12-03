/**
 * Recette de la famille F02 « Modification », lots 0 et 1 (maquettes `analyses/familles/F02-Modification/maquettes/`,
 * validées par le maître d'ouvrage le 29 novembre 2026, point 23) :
 * - lot 0 : Ctrl+Maj+Espace, Maj+Q ouvre la famille Modification ; P et R y sont listées ;
 * - lot 1a : Lire la pente (Maj+Q, P) : au survol d'un pan à 50 %, bulle, panneau (pente, angle), clic épinglé, Échap ;
 *   rien n'est modifié ;
 * - lot 1b : Ligne, Tab bascule le second champ sur la longueur : « 5 % ; 3 » trace 3 m le long de la ligne, note et aide ;
 * - lot 1c : Rendre coplanaire (Maj+Q, R) sur deux facettes voilées : panneau (plan moyen, aperçu), altitude saisie,
 *   bouton → un pas ; Annuler revient en arrière ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-f02-lots-0-1 node apps/web/e2e/planche-f02-lots-0-1.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-f02-lots-0-1";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `f02-${Date.now()}@example.com`, "planche-f02-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const vue = page.locator("[data-planche-vue]");
const mesures = page.locator("[data-planche-mesures]");
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const outil = () => page.evaluate(() => window.fadiPlanche.outil());
const nbFaces = () => page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.faces).length);
const taper = async (texte) => {
  await mesures.fill(texte);
  await mesures.press("Enter");
};
/** Choisit un outil par le menu par familles (porte puis touche). */
const parFamille = async (porte, touche, id) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press(porte);
  await page.locator(`[data-planche-deux-temps-commande='outil:${id}']`).waitFor();
  await page.keyboard.press(touche);
  await page.waitForFunction((x) => window.fadiPlanche.outil() === x, id);
};
/** Trace une boucle de points absolus avec l'outil Ligne ([x;y;z], en mètres). */
const boucle = async (points) => {
  await vue.focus();
  await page.keyboard.press("l");
  await page.waitForFunction(() => window.fadiPlanche.outil() === "ligne");
  for (const p of [...points, points[0]]) await taper(`[${p.map((x) => String(x).replace(".", ",")).join(";")}]`);
  await vue.focus();
  await page.keyboard.press("Escape");
};
const survoler = async (p) => {
  const e = await pointVisiblePlanche(page, p);
  await page.mouse.move(e.x - 5, e.y - 3, { steps: 3 });
  await page.mouse.move(e.x, e.y, { steps: 3 });
  return e;
};

// --- Lot 0 : porte Maj+Q -----------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
const encadre = page.locator("[data-planche-deux-temps]");
await encadre.waitFor();
check("encadré : la famille Modification (Maj+Q) est listée", ((await encadre.textContent()) ?? "").includes("Modification"), ((await encadre.textContent()) ?? "").slice(0, 300));
await page.screenshot({ path: `${OUT}/0a-familles.png` });
await page.keyboard.press("Shift+Q");
await page.locator("[data-planche-deux-temps-commande='outil:lire-pente']").waitFor();
check(
  "famille Modification : Lire la pente (P) et Rendre coplanaire (R)",
  ((await page.locator("[data-planche-deux-temps-commande='outil:lire-pente']").textContent()) ?? "").includes("Lire la pente") &&
    ((await page.locator("[data-planche-deux-temps-commande='outil:rendre-coplanaire']").textContent()) ?? "").includes("Rendre coplanaire"),
);
await page.screenshot({ path: `${OUT}/0b-famille-modification.png` });
await page.keyboard.press("Escape");

// --- Géométrie : pan à 50 % et deux facettes voilées ---------------------------------------------------------------------
await boucle([[0, 0, 0], [4, 0, 0], [4, 3, 1.5], [0, 3, 1.5]]);
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
// Deux facettes à côté : la diagonale (8 ; 0) → (12 ; 3) les sépare, le coin (12 ; 3) est relevé de 28 mm.
await boucle([[8, 0, 0], [12, 0, 0], [12, 3, 0.028]]);
await boucle([[8, 0, 0], [12, 3, 0.028], [8, 3, 0]]);
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 3);
check("géométrie d'essai : un pan et deux facettes", (await nbFaces()) === 3);

// --- Lot 1a : Lire la pente ----------------------------------------------------------------------------------------------
await parFamille("Shift+Q", "p", "lire-pente");
check("Ctrl+Maj+Espace, Maj+Q, P choisit Lire la pente", (await outil()) === "lire-pente");
const pasPente = await pas();
await survoler({ x: 2, y: 1.5, z: 0.75 });
const panneauPente = page.locator("[data-planche-panneau='lire-pente']");
await page.locator("[data-planche-pente-lecture='face-plane']").waitFor();
check(
  "survol du pan : panneau « 50,0 % · 26,6° », face plane",
  ((await panneauPente.locator("[data-planche-pente-valeur]").textContent()) ?? "") === "50,0 %" && ((await panneauPente.locator("[data-planche-pente-angle]").textContent()) ?? "") === "26,6°",
);
check("panneau : titre et raccourci", ((await panneauPente.textContent()) ?? "").includes("Lire la pente") && ((await panneauPente.textContent()) ?? "").includes("Q"));
const corps = async () => (await page.locator("body").textContent()) ?? "";
check("bulle dans la vue : « Pente 50,0 % · 26,6° · face plane »", (await corps()).includes("Pente 50,0 % · 26,6° · face plane"));
check("barre d'état : consigne de lecture", (await corps()).includes("Lire la pente : face plane, 50,0 % (26,6°)."));
await page.screenshot({ path: `${OUT}/1a-lire-la-pente.png` });
const e = await survoler({ x: 2, y: 1.5, z: 0.75 });
await page.mouse.click(e.x, e.y);
await survoler({ x: 6, y: 1.5, z: 0 });
await page.locator("[data-planche-pente-epinglee]").waitFor();
check("clic : la lecture reste épinglée hors du pan", true);
await vue.focus();
await page.keyboard.press("Escape");
await page.waitForFunction(() => !document.querySelector("[data-planche-pente-epinglee]"));
check("Échap : l'épingle est relâchée ; rien n'est modifié", (await pas()) === pasPente);

// --- Lot 1b : Ligne, pente et longueur ------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("l");
await page.waitForFunction(() => window.fadiPlanche.outil() === "ligne");
await taper("[0;6;0]");
await survoler({ x: 5, y: 6, z: 0 });
await vue.focus();
await page.keyboard.press("Tab");
await page.locator("[data-planche-mesures-aide-tab]").waitFor();
check("Tab : Mesures « Pente ; longueur », aide « Tab : hauteur »", ((await page.locator("label[for='planche-mesures']").textContent()) ?? "") === "Pente ; longueur" && ((await page.locator("[data-planche-mesures-aide-tab]").textContent()) ?? "") === "Tab : hauteur");
const pasLigne = await pas();
await taper("5 % ; 3");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pasLigne);
const fin = await page.evaluate(() => Object.values(window.fadiPlanche.modele().racine.sommets).map((s) => s.position).find((p) => Math.abs(p.y - 6) < 1e-9 && p.x > 1));
check("« 5 % ; 3 » : 3,00 m le long de la ligne, à 5 %, un pas", !!fin && Math.abs(Math.hypot(fin.x, fin.z) - 3) < 1e-6 && Math.abs(fin.z / fin.x - 0.05) < 1e-6, JSON.stringify(fin));
check("barre d'état : « Ligne : pente 5 % sur 3,00 m (montée 0,15 m). »", (await corps()).includes("Ligne : pente 5 % sur 3,00 m (montée 0,15 m). Tab : saisir une hauteur au lieu d'une longueur."));
check("bulle : « 5,0 % · 2,9° · 3,00 m »", (await corps()).includes("5,0 % · 2,9° · 3,00 m"));
await page.screenshot({ path: `${OUT}/1b-ligne-pente-longueur.png` });
await vue.focus();
await page.keyboard.press("Escape");

// --- Lot 1c : Rendre coplanaire --------------------------------------------------------------------------------------------
const facettes = await page.evaluate(() => {
  const c = window.fadiPlanche.modele().racine;
  return Object.values(c.faces).filter((f) => f.exterieur.every((s) => c.sommets[s].position.x >= 8 - 1e-9)).map((f) => f.id);
});
await page.evaluate((ids) => window.fadiPlanche.choisir(ids), facettes);
await parFamille("Shift+Q", "r", "rendre-coplanaire");
check("Ctrl+Maj+Espace, Maj+Q, R choisit Rendre coplanaire", (await outil()) === "rendre-coplanaire");
const panneauCo = page.locator("[data-planche-panneau='rendre-coplanaire']");
await panneauCo.waitFor();
check(
  "panneau : plan moyen par défaut, 4 sommets sur 4, 7 mm au plus, bouton actif",
  (await panneauCo.locator("[data-planche-coplanaire-plan='moyen']").isChecked()) &&
    ((await panneauCo.locator("[data-planche-coplanaire-deplaces]").textContent()) ?? "") === "4 sur 4" &&
    ((await panneauCo.locator("[data-planche-coplanaire-maximum]").textContent()) ?? "") === "7 mm" &&
    (await panneauCo.locator("[data-planche-coplanaire-appliquer]").isEnabled()),
  `${await panneauCo.locator("[data-planche-coplanaire-deplaces]").textContent()} · ${await panneauCo.locator("[data-planche-coplanaire-maximum]").textContent()}`,
);
check("barre d'état : « 4 sommets déplacés (7 mm au plus) vers le plan moyen. Entrée : appliquer. »", (await corps()).includes("Rendre coplanaire : 4 sommets déplacés (7 mm au plus) vers le plan moyen. Entrée : appliquer."));
await survoler({ x: 10, y: 1.5, z: 0 });
await page.screenshot({ path: `${OUT}/1c-rendre-coplanaire-apercu.png` });
await panneauCo.locator("[data-planche-coplanaire-plan='altitude']").check();
await panneauCo.locator("[data-planche-coplanaire-altitude]").fill("0,10");
await page.waitForFunction(() => document.querySelector("[data-planche-coplanaire-maximum]")?.textContent === "100 mm");
check("altitude 0,10 m : plus grand déplacement 100 mm", true);
const pasCo = await pas();
await panneauCo.locator("[data-planche-coplanaire-appliquer]").click();
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pasCo);
const zs = await page.evaluate(() => {
  const c = window.fadiPlanche.modele().racine;
  return Object.values(c.sommets).filter((s) => s.position.x >= 8 - 1e-9).map((s) => s.position.z);
});
check("bouton : un pas, les quatre sommets à 0,10 m", zs.length === 4 && zs.every((z) => Math.abs(z - 0.1) < 1e-9), JSON.stringify(zs));
check("opération « Rendre coplanaire » à l'historique", (await page.evaluate(() => window.fadiPlanche.derniereOperation())) === "Rendre coplanaire");
await page.screenshot({ path: `${OUT}/1c-rendre-coplanaire-applique.png` });
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n, pasCo);
check("Annuler : la géométrie revient", true);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.log(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette F02 lots 0 et 1 : tout est vert");
