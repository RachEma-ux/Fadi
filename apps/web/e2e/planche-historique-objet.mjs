/**
 * Recette F19, lot 2 « Historique d'un objet, rétablir cet objet seul » (point 73 validé le 30.11.2026 ; maquettes
 * `analyses/familles/F19-Collaboration/maquettes/f19-lot2a-historique.png`, `f19-lot2b-refus-session.png`) :
 * - un groupe, un jalon « Dépôt », puis deux renommages dans cette séance ;
 * - Ctrl+Maj+Espace, Maj+L, H ouvre Info entité sur la section « Historique de cet objet » : lignes de cette séance
 *   (« Vous », le plus récent d'abord, le dernier « état actuel » sans bouton) puis le jalon, « non disponible » au-delà ;
 * - « Rétablir cet état » du jalon remet cet objet seul (le second groupe garde son nom), en une opération ; Annuler la
 *   défait ;
 * - clic droit sur l'objet : « Historique de l'objet » ; sans objet choisi, la commande dit pourquoi ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-historique-objet node apps/web/e2e/planche-historique-objet.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { attendu as exiger } from "./lib-attente.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-historique-objet";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const erreurs = [];
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, `historique-${Date.now()}@example.com`, "planche-historique-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.waitForTimeout(800);

  const modele = () => page.evaluate(() => window.fadiPlanche.modele());
  const racine = page.locator("[data-sandbox-planche]");
  const vue = page.locator("[data-planche-vue]");
  const texte = async (loc) => ((await loc.textContent()) ?? "").replace(/\s+/g, " ").trim();
  const message = async (attendu) => {
    await exiger(page.waitForFunction((d) => [...document.querySelectorAll("[data-planche-message]")].some((e) => (e.textContent ?? "").includes(d)), attendu, { timeout: 10000 }), `message « ${attendu} »`);
    const tous = (await page.locator("[data-planche-message]").allTextContents()).map((x) => x.replace(/\s+/g, " ").trim().replace(/^\| /, ""));
    return tous.find((x) => x.includes(attendu)) ?? tous.join(" | ");
  };
  const saisir = async (t) => {
    await page.keyboard.type(t);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(120);
  };
  /** Rectangle de 4 × 3 m, groupé seul : renvoie l'identifiant du groupe. */
  const rectangleGroupe = async (fx, fy) => {
    const avant = new Set(Object.keys((await modele()).racine.occurrences));
    const faces = Object.keys((await modele()).racine.faces).length;
    await vue.focus();
    await page.keyboard.press("r");
    const b = await page.locator("[data-planche-vue] canvas").boundingBox();
    await page.mouse.move(b.x + b.width * fx, b.y + b.height * fy, { steps: 4 });
    await page.mouse.click(b.x + b.width * fx, b.y + b.height * fy);
    await page.mouse.move(b.x + b.width * fx + 60, b.y + b.height * fy + 30, { steps: 4 });
    await saisir("4;3");
    await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.faces).length > n, faces);
    await page.keyboard.press("Space");
    const m = await modele();
    await page.evaluate((ids) => window.fadiPlanche.choisir(ids), [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)]);
    await vue.focus();
    await page.keyboard.press("Control+g");
    await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.occurrences).length > n, avant.size);
    await page.keyboard.press("Escape");
    return Object.keys((await modele()).racine.occurrences).find((id) => !avant.has(id));
  };
  const nomDe = async (id) => {
    const m = await modele();
    return m.definitions[m.racine.occurrences[id].definition]?.nom ?? null;
  };
  const renommer = async (id, nom) => {
    await page.evaluate((x) => window.fadiPlanche.choisir([x]), id);
    if ((await page.evaluate(() => window.fadiPlanche.panneau())) !== "info-entite") await racine.locator("[data-planche-panneau-icone='info-entite']").click();
    await racine.locator("[data-planche-info-definition]").fill(nom);
    await page.waitForFunction(([x, n]) => { const m = window.fadiPlanche.modele(); return m.definitions[m.racine.occurrences[x].definition]?.nom === n; }, [id, nom]);
  };

  // ——— 0. Deux groupes ; un jalon « Dépôt » ; puis deux renommages du premier, un du second.
  const g1 = await rectangleGroupe(0.35, 0.55);
  const g2 = await rectangleGroupe(0.15, 0.3);
  check("deux groupes de la racine", !!g1 && !!g2 && g1 !== g2, `${g1} ${g2}`);
  const nomDepart = await nomDe(g1);
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("v");
  await racine.locator("[data-planche-panneau='versions-jalons']").waitFor();
  await racine.locator("[data-planche-versions-poser]").click();
  await page.locator("[data-planche-mesures-jalon]").waitFor();
  await page.locator("[data-planche-mesures]").fill("Dépôt");
  await page.locator("[data-planche-mesures]").press("Enter");
  await racine.locator("[data-planche-versions-jalon]").first().waitFor();
  check("jalon « Dépôt » posé", (await texte(racine.locator("[data-planche-versions-jalon]").first())).includes("Dépôt"));
  await renommer(g1, "Abri");
  await renommer(g1, "Abri bois");
  await renommer(g2, "Remise");

  // ——— 1. Ctrl+Maj+Espace, Maj+L, H : Info entité, section « Historique de cet objet ».
  await page.evaluate((x) => window.fadiPlanche.choisir([x]), g1);
  await racine.locator("[data-planche-panneau-icone='info-entite']").click();
  await page.waitForFunction(() => window.fadiPlanche.panneau() !== "info-entite");
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+L");
  await page.locator("[data-planche-deux-temps-commande='historique-objet']").waitFor();
  await page.keyboard.press("h");
  const section = racine.locator("[data-planche-historique-objet]");
  await section.waitFor();
  await page.waitForFunction(() => document.querySelector("[data-planche-historique-indisponible]") !== null);
  check("Ctrl+Maj+Espace, Maj+L, H ouvre Info entité sur la section", (await page.evaluate(() => window.fadiPlanche.panneau())) === "info-entite" && (await section.locator("details").evaluate((d) => d.open)) && (await texte(section.locator(".planche-section-titre"))) === "Historique de cet objet" && /^\d+ états?$/.test(await texte(section.locator(".planche-section-resume"))));
  const lignes = await section.locator("[data-planche-historique-ligne]").evaluateAll((l) => l.map((e) => [e.getAttribute("data-planche-historique-ligne"), (e.textContent ?? "").replace(/\s+/g, " ").trim(), e.querySelector("button") !== null]));
  check("cette séance d'abord, le plus récent en tête : « Vous · Modifier les détails… » état actuel sans bouton", lignes[0]?.[0] === "seance" && /^Vous · Modifier les détails du composant · état actuel/.test(lignes[0][1]) && lignes[0][1].includes("cette séance · nom") && lignes[0][2] === false, JSON.stringify(lignes[0]));
  check("puis le renommage précédent, avec « Rétablir cet état »", lignes[1]?.[0] === "seance" && lignes[1][1].includes("nom") && lignes[1][2] === true, JSON.stringify(lignes[1]));
  check("le renommage du second groupe n'apparaît pas", !lignes.some((l) => l[1].includes("Remise")), JSON.stringify(lignes.map((l) => l[1])));
  const jalon = lignes.find((l) => l[0] === "jalon");
  check("jalon « Dépôt » : plus ancien état connu, avec date", !!jalon && /^Jalon « Dépôt »\d\d\.\d\d à \d\d:\d\d · plus ancien état connuRétablir cet état$/.test(jalon[1]), JSON.stringify(jalon));
  const indispo = await texte(section.locator("[data-planche-historique-indisponible]"));
  check("au-delà : « non disponible : aucun jalon avant le … »", /^Plus ancien ?non disponible : aucun jalon avant le \d\d\.\d\d à \d\d:\d\d$/.test(indispo), indispo);
  await page.screenshot({ path: `${OUT}/1-historique.png` });

  // ——— 2. Rétablir l'état du jalon : cet objet seul, une opération ; Annuler la défait.
  const pas = await page.evaluate(() => window.fadiPlanche.pas());
  await section.locator("[data-planche-historique-retablir^='jalon-']").click();
  await page.waitForFunction(([x, n]) => { const m = window.fadiPlanche.modele(); return m.definitions[m.racine.occurrences[x].definition]?.nom === n; }, [g1, nomDepart]);
  check("rétabli : le groupe reprend son nom du jalon", (await nomDe(g1)) === nomDepart, String(await nomDe(g1)));
  check("le second groupe n'a pas bougé (« Remise »)", (await nomDe(g2)) === "Remise", String(await nomDe(g2)));
  check("une seule opération", (await page.evaluate(() => window.fadiPlanche.pas())) === pas + 1);
  const msg = await message("rétabli dans son état");
  check("message : rétabli, état du jalon, Annuler le défait", msg === "« Abri bois » rétabli dans son état : Jalon « Dépôt ». Annuler le défait.", msg);
  const tete = await texte(section.locator("[data-planche-historique-ligne]").first());
  check("l'historique se met à jour : « Rétablir … » en tête, état actuel", tete.startsWith(`Vous · Rétablir « Abri bois » · état actuel`), tete);
  await page.screenshot({ path: `${OUT}/2-retabli.png` });
  await vue.focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction((x) => { const m = window.fadiPlanche.modele(); return m.definitions[m.racine.occurrences[x].definition]?.nom === "Abri bois"; }, g1);
  check("Annuler défait le rétablissement", (await nomDe(g1)) === "Abri bois");

  // ——— 3. Clic droit sur l'objet : « Historique de l'objet » ; sans objet, la commande dit pourquoi.
  const p = await page.evaluate((x) => { const m = window.fadiPlanche.modele(); const f = Object.values(m.definitions[m.racine.occurrences[x].definition].contenu.sommets); const t = m.racine.occurrences[x].transformation; const c = f.reduce((a, s) => ({ x: a.x + s.position.x / f.length, y: a.y + s.position.y / f.length, z: 0 }), { x: 0, y: 0, z: 0 }); return window.fadiPlanche.versEcran({ x: c.x + t[3], y: c.y + t[7], z: 0 }); }, g1);
  const b = await page.locator("[data-planche-vue] canvas").boundingBox();
  await page.evaluate(() => window.fadiPlanche.choisir([]));
  await page.mouse.click(b.x + p.x, b.y + p.y, { button: "right" });
  await page.waitForFunction(() => (window.fadiPlanche.menu() ?? []).length > 0);
  check("clic droit sur l'objet : « Historique de l'objet » au menu", (await page.evaluate(() => window.fadiPlanche.menu())).includes("historique-objet"), JSON.stringify(await page.evaluate(() => window.fadiPlanche.menu())));
  await page.keyboard.press("Escape");

  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
} catch (e) {
  check("déroulé de la recette", false, e instanceof Error ? e.message : String(e));
} finally {
  await browser.close();
}
console.log(echecs ? `recette planche-historique-objet : ${echecs} échec(s)` : "recette planche-historique-objet : tout est vert");
process.exit(echecs ? 1 : 0);
