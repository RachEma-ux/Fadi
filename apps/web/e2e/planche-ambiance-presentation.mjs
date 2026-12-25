/**
 * Recette « Ambiance et son » de la présentation (cas 4 du catalogue des extensions, lot C2, volet P, étape 4 ; maquette
 * `C2-Presentation/maquettes/p4/c2-p4a-ambiance-sons.png`, point 60 validé le 29.11.2026) :
 * - un sol de 6 × 4 m devenu local « Séjour » ; plan de vol accepté (trois plans) ;
 * - panneau Scène de présentation (Maj+M, G) : cinq interrupteurs allumés ; éteindre le halo = un pas, Annuler le rallume ;
 * - son par plan : un son de bibliothèque sans licence est refusé et dit ; un .wav de ses fichiers est déposé en un pas,
 *   puis retiré en un pas ;
 * - « Lire la présentation » depuis le panneau : ciel du soir et ombres, halo et grain en version complète (coupés en
 *   version allégée),
 *   bouton « Activer le son » coupé au premier affichage puis actif ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-ambiance-presentation node apps/web/e2e/planche-ambiance-presentation.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-ambiance-presentation";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" }));
const page = await context.newPage();
// Consigne de recette : un sélecteur de fichier éventuel est intercepté dès la création de la page.
page.on("filechooser", () => {});
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `ambiance-presentation-${Date.now()}@example.com`, "planche-ambiance-presentation-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const camera = () => page.evaluate(() => window.fadiPlanche.camera());
const vue = page.locator("[data-planche-vue]");
const canevas = page.locator("[data-planche-vue] canvas").first();

// --- Sol de 6 × 4 m, local « Séjour » --------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("r");
const boite = await canevas.boundingBox();
const cx = boite.x + boite.width * 0.35;
const cy = boite.y + boite.height * 0.55;
await page.mouse.move(cx, cy, { steps: 4 });
await page.mouse.click(cx, cy);
await page.mouse.move(cx + 60, cy + 30, { steps: 4 });
await page.keyboard.type("6;4");
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
await page.keyboard.press("Space");
await page.keyboard.press("Control+a");
await page.keyboard.press("Control+Shift+D");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.locaux ?? {}).length === 1);
const panneauLocaux = page.locator("[data-planche-locaux]");
await panneauLocaux.waitFor();
const local = Object.values((await modele()).annotations.locaux)[0];
await panneauLocaux.locator("[data-planche-local-champ='nom']").fill("Séjour");
await panneauLocaux.locator("[data-planche-local-champ='nom']").press("Enter");
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.locaux[id].nom === "Séjour", local.id);
check("sol de 6 × 4 m devenu local « Séjour »", true);

// --- Plan de vol accepté ---------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+M");
await page.locator("[data-planche-deux-temps-commande='plan-de-vol']").waitFor();
await page.keyboard.press("f");
const panneauVol = page.locator("[data-planche-panneau='plan-de-vol']");
await panneauVol.waitFor();
await page.waitForFunction(() => document.querySelectorAll("[data-planche-vol-plan]").length === 3);
await panneauVol.locator("[data-planche-commande='accepter-plan-de-vol']").click();
await page.waitForFunction(() => (window.fadiPlanche.modele().annotations?.planDeVol?.plans.length ?? 0) === 3);
check("plan de vol accepté : trois plans", true);

// --- Panneau : interrupteurs ----------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+M");
await page.locator("[data-planche-deux-temps-commande='scene-presentation']").waitFor();
await page.keyboard.press("g");
const panneau = page.locator("[data-planche-panneau='scene-presentation']");
await page.locator("[data-planche-scene-presentation='prete']").waitFor();
const interrupteurs = panneau.locator("[data-planche-ambiance-interrupteur]");
check("cinq interrupteurs d'ambiance, allumés", (await interrupteurs.count()) === 5 && (await panneau.locator("[data-planche-ambiance-interrupteur][aria-checked='true']").count()) === 5);
const pas0 = await pas();
await panneau.locator("[data-planche-ambiance-interrupteur='halo']").click();
await page.waitForFunction(() => window.fadiPlanche.modele().annotations?.presentation?.ambiance?.halo === false);
check("halo éteint : écrit dans la Planche en un pas", (await pas()) === pas0 + 1 && (await panneau.locator("[data-planche-ambiance-interrupteur='halo']").getAttribute("aria-checked")) === "false");
await page.locator("[data-planche-annuler]").click();
await page.waitForFunction(() => window.fadiPlanche.modele().annotations?.presentation === undefined);
check("Annuler : le halo revient", (await panneau.locator("[data-planche-ambiance-interrupteur='halo']").getAttribute("aria-checked")) === "true");

// --- Son par plan -----------------------------------------------------------------------------------------------------
check("une ligne de son par plan", (await panneau.locator("[data-planche-ambiance-son]").count()) === 3);
const wav = () => {
  const n = 800;
  const b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + n * 2, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24);
  b.writeUInt32LE(16000, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 5) * 3000), 44 + i * 2);
  return b;
};
await panneau.locator("[data-planche-ambiance-deposer='1']").click();
await panneau.locator("[data-planche-ambiance-origine]").selectOption("bibliotheque");
await panneau.locator("[data-planche-ambiance-source]").fill("https://exemple.org/vent");
await panneau.locator("[data-planche-ambiance-fichier]").setInputFiles({ name: "vent.wav", mimeType: "audio/wav", buffer: wav() });
await panneau.locator("[data-planche-ambiance-refus]").waitFor();
check("son de bibliothèque sans licence : refusé et dit", ((await panneau.locator("[data-planche-ambiance-refus]").textContent()) ?? "").includes("licence") && (await pas()) === pas0);
await panneau.locator("[data-planche-ambiance-deposer='1']").click();
await panneau.locator("[data-planche-ambiance-origine]").selectOption("fichiers");
await panneau.locator("[data-planche-ambiance-fichier]").setInputFiles({ name: "vent.wav", mimeType: "audio/wav", buffer: wav() });
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.presentation?.sons ?? {}).length === 1);
const sons = (await modele()).annotations.presentation.sons;
check("son de ses fichiers déposé sur le plan 1, en un pas", (await pas()) === pas0 + 1 && Object.keys(sons)[0] === "arrivee" && sons.arrivee.type === "audio/wav" && ((await panneau.locator("[data-planche-ambiance-son='1']").textContent()) ?? "").includes("vent.wav"), Object.keys(sons).join(","));
await panneau.locator("[data-planche-ambiance-son='1']").scrollIntoViewIfNeeded();
await page.screenshot({ path: `${OUT}/1-panneau.png` });

// --- Lecteur avec ambiance --------------------------------------------------------------------------------------------
await panneau.locator("[data-planche-commande='lire-presentation']").click();
const lecteur = page.locator("[data-planche-lecteur]");
await page.locator("[data-planche-lecteur='pret']").waitFor();
await page.waitForTimeout(900);
await page.screenshot({ path: `${OUT}/2-lecteur-premiere-image.png` });
// La version complète porte ciel, ombres, halo et grain ; la fluidité mesurée peut la faire passer à l'allégée (sans halo
// ni grain), selon la machine : le contrôle suit la version effectivement chargée.
await page.waitForTimeout(2500);
await page.locator("[data-planche-lecteur='pret']").waitFor();
const effets = ((await lecteur.getAttribute("data-planche-lecteur-effets")) ?? "").split(" ");
const versionLue = await lecteur.getAttribute("data-planche-lecteur-version");
// Le halo est celui des baies éclairées, le soir : de jour, il n'y en a pas.
const jour = effets.includes("jour");
const attendus = versionLue === "complete" ? ["ciel", "ombres", ...(jour ? [] : ["halo"]), "grain"] : ["ciel", "ombres"];
check("ambiance : ciel et ombres ; halo (le soir) et grain en version complète seulement", attendus.every((x) => effets.includes(x)) && !(jour && effets.includes("halo")) && (versionLue === "complete" || (!effets.includes("halo") && !effets.includes("grain"))), `${versionLue} : ${effets.join(", ")}`);
check("ciel calculé quand le soleil est levé ; reflets en version complète seulement", effets.includes("ciel-calcule") && effets.includes("reflets") === (versionLue === "complete"), effets.join(", "));
const son = lecteur.locator("[data-planche-lecteur-son]");
check("son coupé au premier affichage, bouton « Activer le son »", (await son.getAttribute("data-planche-lecteur-son")) === "coupe" && ((await son.textContent()) ?? "").includes("Activer le son"));
await son.click();
check("Activer le son : son actif", (await son.getAttribute("data-planche-lecteur-son")) === "actif");
await page.screenshot({ path: `${OUT}/2-lecteur-ambiance.png` });
await page.keyboard.press("Escape");
await lecteur.waitFor({ state: "detached" });
const pas1 = await pas();
await panneau.locator("[data-planche-ambiance-retirer='1']").click();
await page.waitForFunction(() => window.fadiPlanche.modele().annotations?.presentation === undefined);
check("Retirer : son retiré en un pas", (await pas()) === pas1 + 1);
check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
