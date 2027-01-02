/**
 * Recette « Publier la présentation » (cas 4 du catalogue des extensions, lot C2, volet P, étape 5 ; maquettes
 * `C2-Presentation/maquettes/p5/`, point 61 validé le 30.11.2026) :
 * - un sol de 6 × 4 m devenu local « Séjour » ; plan de vol accepté ;
 * - panneau Publier (Maj+M, U) : contenu repris (plans, ambiance, sons, scène), sortie « lien » par défaut, avis « aucune
 *   organisation » ;
 * - Publier (lien) : publication active listée ; le propriétaire ouvre `/presentation/<jeton>` dans le lecteur ;
 * - sans compte : « Présentation réservée », rien du projet, connexion avec retour ; un autre compte hors des
 *   organisations du propriétaire : « Présentation indisponible » ;
 * - Révoquer : indisponible aussi pour le propriétaire ;
 * - sortie « fichier » : un .html téléchargé, ouvert sans réseau, lance le lecteur ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-publier-presentation node apps/web/e2e/planche-publier-presentation.mjs
 */
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, devices } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { libererLumiere, retenirLumiere } from "./lib-lumiere.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-publier-presentation";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined }));
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", acceptDownloads: true }));
await retenirLumiere(context);
const page = await context.newPage();
page.setDefaultTimeout(60000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
const suffixe = Date.now();
await inscrireDansLaPage(page, `publier-presentation-${suffixe}@example.com`, "planche-publier-presentation-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const vue = page.locator("[data-planche-vue]");
const canevas = page.locator("[data-planche-vue] canvas").first();

// --- Sol de 6 × 4 m, local « Séjour », plan de vol accepté ------------------------------------------------------------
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
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+M");
await page.locator("[data-planche-deux-temps-commande='plan-de-vol']").waitFor();
await page.keyboard.press("f");
await page.waitForFunction(() => document.querySelectorAll("[data-planche-vol-plan]").length === 3);
await page.locator("[data-planche-panneau='plan-de-vol'] [data-planche-commande='accepter-plan-de-vol']").click();
await page.waitForFunction(() => (window.fadiPlanche.modele().annotations?.planDeVol?.plans.length ?? 0) === 3);
check("sol « Séjour » et plan de vol accepté (trois plans)", true);

// --- Panneau Publier ----------------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+M");
await page.locator("[data-planche-deux-temps-commande='publier-presentation']").waitFor();
await page.keyboard.press("u");
const panneau = page.locator("[data-planche-panneau='publication']");
await panneau.locator("[data-planche-publication='prete']").waitFor();
const valeur = async (k) => ((await panneau.locator(`[data-planche-publication-valeur='${k}']`).textContent()) ?? "").trim();
check("contenu repris : 3 plans, 5 réglages sur 5, aucun son", (await valeur("plan")).startsWith("3 plans") && (await valeur("ambiance")).startsWith("5 réglages sur 5") && (await valeur("sons")) === "aucun son", `${await valeur("plan")} | ${await valeur("ambiance")} | ${await valeur("sons")}`);
await panneau.locator("[data-planche-publication-seul]").waitFor();
check("sortie « lien » par défaut ; sans organisation, le lien ne s'ouvrira que pour soi", (await panneau.locator("[data-planche-publication-sortie='lien']").getAttribute("aria-checked")) === "true");
const pasAvant = await page.evaluate(() => window.fadiPlanche.pas());

// --- Lumière des pièces (X-357) : annuler pendant le calcul ne publie rien ------------------------------------------------
await panneau.locator("[data-planche-commande='envoyer-publication']").click();
await panneau.locator("[data-planche-lumiere-annuler]").click();
await panneau.locator("[data-planche-publication='prete']").waitFor();
check("annulée pendant le calcul de la lumière : rien n'est publié, et c'est dit", (await panneau.locator("[data-planche-publication-item]").count()) === 0 && ((await page.locator("body").textContent()) ?? "").includes("Publication annulée : rien n'a été publié."));
await libererLumiere(page);

// --- Publier (lien) -----------------------------------------------------------------------------------------------------
check("lumière de la copie sans la position : annoncée sous un ciel uniforme, sans soleil", (await valeur("lumiere")).endsWith("sans la position du terrain : ciel uniforme, sans soleil"), await valeur("lumiere"));
const envoi = page.waitForRequest((r) => r.method() === "POST" && (r.postData() ?? "").includes('"allegee"'), { timeout: 120000 });
await panneau.locator("[data-planche-commande='envoyer-publication']").click();
const item = panneau.locator("[data-planche-publication-item][data-actif='oui']").first();
await item.waitFor({ timeout: 120000 });
const jeton = await item.getAttribute("data-planche-publication-item");
const corps = JSON.parse((await envoi).postData()), publie = corps.scenes ? corps : Object.values(corps).find((x) => x?.scenes);
const lumieres = ["complete", "allegee"].map((v) => {
  const glb = Buffer.from(publie.scenes[v], "base64"), { fadi } = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString()).scenes[0].extras;
  return `${fadi.lumiere?.cle.split(" ")[0]} puis ${fadi.lumiereSansPosition?.cle}`;
});
check("les deux versions publiées portent les deux lumières, celle de la copie à part", lumieres.every((x) => x === "jour puis ciel-uniforme"), lumieres.join(" | "));
check("publiée : une publication active listée, rien d'écrit dans la Planche", /^[A-Za-z0-9_-]{32}$/.test(jeton ?? "") && (await page.evaluate(() => window.fadiPlanche.pas())) === pasAvant, jeton ?? "");
await page.screenshot({ path: `${OUT}/1-panneau-publier.png` });

// --- Le propriétaire ouvre le lien ----------------------------------------------------------------------------------
const proprio = await context.newPage();
proprio.on("pageerror", (e) => erreurs.push(e.message));
await proprio.goto(`${BASE}/presentation/${jeton}`);
await proprio.locator("[data-presentation-page='pret'] [data-planche-lecteur='pret']").waitFor({ timeout: 120000 });
check("le propriétaire ouvre la présentation dans le lecteur", true);
// Lumière des pièces (X-357) : calculée à la publication, lue par le lecteur sans rien recalculer.
check("la présentation publiée porte la lumière des pièces", ((await proprio.locator("[data-planche-lecteur]").getAttribute("data-planche-lecteur-effets")) ?? "").split(" ").includes("lumiere"), (await proprio.locator("[data-planche-lecteur]").getAttribute("data-planche-lecteur-effets")) ?? "");
// Ciel selon l'heure (F4-011) et reflets par pièce (X-359), en version complète seulement. La fluidité mesurée peut faire
// passer le lecteur à l'allégée : les effets affichés la suivent quand sa scène est prête.
const ciel = await proprio.waitForFunction(() => {
  const e = document.querySelector("[data-planche-lecteur='pret']");
  const version = e?.getAttribute("data-planche-lecteur-version"), effets = (e?.getAttribute("data-planche-lecteur-effets") ?? "").split(" ");
  return effets.includes("ciel-calcule") && effets.includes("reflets") === (version === "complete") ? `${version} : ${effets.join(", ")}` : false;
}, null, { timeout: 30000 }).then((h) => h.jsonValue(), () => "");
check("ciel calculé d'après le soleil de la scène ; reflets en version complète seulement", ciel !== "", ciel);
// Copie sans la position du terrain : le serveur en retire le soleil, qui dirait le nord et la date. Le lecteur n'en montre donc rien.
const copie = await context.newPage();
copie.on("pageerror", (e) => erreurs.push(e.message));
await copie.route(`**/presentation/api/${jeton}*`, async (route) => {
  const reponse = await route.fetch(), corpsLu = await reponse.json();
  await route.fulfill({ response: reponse, json: { ...corpsLu, publication: { ...corpsLu.publication, soleil: null } } });
});
await copie.goto(`${BASE}/presentation/${jeton}`);
await copie.locator("[data-planche-lecteur='pret'][data-planche-lecteur-effets]").waitFor({ timeout: 120000 });
const effetsCopie = ((await copie.locator("[data-planche-lecteur]").getAttribute("data-planche-lecteur-effets")) ?? "").split(" ");
check("copie sans soleil : ni ciel calculé, ni reflets", effetsCopie.includes("ciel") && !effetsCopie.includes("ciel-calcule") && !effetsCopie.includes("reflets"), effetsCopie.join(", "));
await copie.close();
const place = await proprio.evaluate(() => {
  const r = (q) => document.querySelector(q).getBoundingClientRect();
  return { titre: r(".planche-lecteur-scene").right, points: r(".planche-lecteur-points").left };
});
check("à l'arrivée, le titre et la colonne des plans ne se touchent pas", place.titre < place.points);

// --- Sans compte, puis un autre compte hors des organisations --------------------------------------------------------
const tel = devices["iPhone 13"];
const anonyme = await browser.newContext({ ...tel, locale: "fr-CH" });
const pa = await anonyme.newPage();
pa.on("pageerror", (e) => erreurs.push(e.message));
await pa.goto(`${BASE}/presentation/${jeton}`);
await pa.locator("[data-presentation-page='connexion']").waitFor();
const texteAnonyme = (await pa.locator("body").textContent()) ?? "";
check("sans compte : « Présentation réservée », rien du projet", texteAnonyme.includes("Présentation réservée") && !texteAnonyme.includes("Séjour") && !texteAnonyme.includes("Planche"));
await pa.screenshot({ path: `${OUT}/2-telephone-reservee.png` });
check("« Se connecter » revient sur la présentation", ((await pa.locator(".presentation-page-bouton").getAttribute("href")) ?? "").includes(encodeURIComponent(`/presentation/${jeton}`)));
const autre = await browser.newContext({ ...tel, locale: "fr-CH" });
const pb = await autre.newPage();
pb.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(pb, `publier-presentation-autre-${suffixe}@example.com`, "planche-publier-presentation-ci-456", BASE);
await pb.waitForURL(/\/(accueil|projets)$/);
await pb.goto(`${BASE}/presentation/${jeton}`);
await pb.locator("[data-presentation-page='indisponible']").waitFor();
check("autre compte hors des organisations du propriétaire : indisponible", true);
await pb.screenshot({ path: `${OUT}/3-telephone-indisponible.png` });

// --- Révoquer -------------------------------------------------------------------------------------------------------------
await page.bringToFront();
await item.locator("[data-planche-commande='revoquer-presentation']").click();
const revocation = panneau.locator("[data-planche-revocation-confirmation]");
await revocation.waitFor();
check("Révoquer demande une confirmation, « Annuler » prend le focus", await revocation.locator("[data-planche-revocation-annuler]").evaluate((b) => b === b.ownerDocument.activeElement));
await page.keyboard.press("Escape");
await revocation.waitFor({ state: "detached" });
check("Échap annule : la publication reste active", (await item.getAttribute("data-actif")) === "oui");
await item.locator("[data-planche-commande='revoquer-presentation']").click();
await revocation.locator("[data-planche-revocation-confirmer]").click();
await panneau.locator(`[data-planche-publication-item='${jeton}'][data-actif='non']`).waitFor();
await proprio.reload();
await proprio.locator("[data-presentation-page='indisponible']").waitFor();
check("révoquée : indisponible, même pour le propriétaire", true);

// --- Fichier hors ligne ---------------------------------------------------------------------------------------------
await page.bringToFront();
await panneau.locator("[data-planche-publication-sortie='fichier']").click();
const [telechargement] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), panneau.locator("[data-planche-commande='envoyer-publication']").click()]);
const chemin = `${OUT}/presentation-hors-ligne.html`;
await telechargement.saveAs(chemin);
check("fichier hors ligne téléchargé (.html)", telechargement.suggestedFilename().endsWith("-presentation.html"), telechargement.suggestedFilename());
const horsLigne = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "fr-CH" });
await horsLigne.setOffline(true);
const ph = await horsLigne.newPage();
const requetes = [];
ph.on("request", (r) => { if (!r.url().startsWith("file:") && !r.url().startsWith("data:") && !r.url().startsWith("blob:")) requetes.push(r.url()); });
ph.on("pageerror", (e) => erreurs.push(e.message));
await ph.goto(pathToFileURL(resolve(chemin)).href);
await ph.locator("[data-planche-hors-ligne='pret'] [data-planche-lecteur='pret']").waitFor({ timeout: 120000 });
check("ouvert sans réseau : le lecteur démarre, aucune requête", requetes.length === 0, requetes.join(" "));
await ph.waitForTimeout(800);
await ph.screenshot({ path: `${OUT}/4-hors-ligne.png` });
check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
